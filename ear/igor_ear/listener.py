"""What to do with each sentence heard.

Kept apart from the microphone and from Home Assistant so it can be tested
with fakes. For each utterance:

1. linux-voice-assistant busy (listening after its wake word, thinking,
   speaking)? Ignored: it is handling the request, or it is Igor's own voice.
2. Local transcription (Whisper small), only to find the name.
3. "Igor" anywhere in the sentence: taken. "Igor" alone ("Igor ?"): the
   next sentence, within a few seconds, is the order, and both are sent
   together. Right after Igor asked a question, the answer is taken without
   the name (follow-up). In the "smart" mode, a sentence without the name
   that looks like a request goes to a small local AI (judge.py) with the
   sentences heard just before; it decides, unless a television or radio is
   making sound (then the name is needed).
4. Taken, in act mode: if the speaker goes on after a short pause, the rest
   is joined first (`more`). Then the recorded audio (not Whisper's words)
   goes to the Assist pipeline, so Voxtral hears all of it properly, and the
   satellite says Igor's answer. In observation mode it is only noted.

A long sentence is not transcribed in full just to find the name: its first
8 and last 6 seconds are, where "Igor" is said in practice.
"""
from __future__ import annotations

import difflib
import logging
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

import numpy as np

from . import music as music_words
from .addressing import HALLUCINATIONS, Addressing, normalize
from .arret import mot_d_arret
from .spotter import Spot

log = logging.getLogger("igor-ear")

RATE = 16000
GAP = np.zeros(RATE // 5, dtype=np.float32)  # 0.2 s between "Igor" and the order

# Longer than this, only the head and the tail are transcribed for the name.
LONG_S = 16.0
HEAD_S = 8.0
TAIL_S = 6.0

# "Éteins la lumière… Igor": with a pause before the name, the order is the
# sentence before. It is joined in when it ended this short a time before.
PREVIOUS_GAP = 2.0
# While a television sounds, what Igor's listening window takes without the
# name: an order, a question, or an answer this short.
SHORT_ANSWER_WORDS = 3
# La musique ne s'écoute que si Igor est nommé (pas la fenêtre après une réponse, pas le juge).
MUSIC_REASONS = frozenset({"name", "after_name"})

# What the smart judge is shown of the conversation before a sentence.
CONTEXT_SENTENCES = 4
CONTEXT_SECONDS = 90.0

# A sentence this close to what Igor said this recently is its own voice,
# come back through the microphone.
OWN_VOICE_SECONDS = 30.0
OWN_VOICE_LIKENESS = 0.7
# The end of Igor's own words, heard alone when the ear reopened in a pause
# of its voice ("Oui, | que voulez-vous savoir ?" heard as "Vous savez ?").
# Stricter than the start: an answer may echo the end of a question.
OWN_VOICE_TAIL_LIKENESS = 0.75
# A stretch from the middle of what Igor said counts from this many words.
OWN_VOICE_MIDDLE_WORDS = 4

# Below these, Whisper is guessing words into noise.
MAX_NO_SPEECH = 0.6
MIN_LOGPROB = -1.0
# A word said alone ("Igor ?") is a very short sound, and Whisper doubts it
# is speech at all; the voice detector already heard a voice. With the
# name, only near certainty of no speech drops it.
MAX_NO_SPEECH_NAME = 0.9

# ----- le mode discussion (17 décembre 2026 ; naturel depuis le 21 décembre, croquis 160) -----
# Chaque phrase est pour Igor, sans le nom, dans la même conversation. Plus de mots-clés : c'est Igor qui
# comprend (l'outil `mode_discussion` du cœur) qu'on veut bavarder ou qu'on conclut, ou le mur (appui long sur
# « Demander à Igor », puis « Finir la discussion ») ; l'oreille reçoit l'ordre du cœur (__main__.discussion_coeur).
# Seule règle fixe : deux minutes sans phrase la terminent.
DISCUSSION_SECONDES = 120.0
# Après une réponse d'Igor qui n'est pas une question : pendant ces secondes, une phrase sans le nom est montrée
# au juge (mode « smart ») avec ce qu'Igor vient de dire ; s'il dit qu'elle lui répond, elle part à Igor.
SUITE_SECONDES = 15.0

# ----- lot « la maison qui écoute » (21 décembre 2026) -----
# La note du locuteur (locuteur.py) est calculée à côté de Whisper ; la demande ne l'attend jamais plus que ceci.
ATTENTE_LOCUTEUR_S = 0.15
MODELE_LOCUTEUR = "resnet34"
# Ordres sans le nom (réglage `ordres_sans_nom`, éteint par défaut) : la voix reconnue au moins à ce point.
SEUIL_ORDRES = 0.50


@dataclass

class Outcome:
    """What Igor did with a sentence sent to it."""

    heard: str = ""
    speech: str = ""
    conversation_id: str | None = None
    continue_conversation: bool = False
    error: str = ""


class Listener:
    def __init__(
        self,
        stt: Callable,
        rules: Addressing,
        act: Callable[[np.ndarray, str | None], Outcome] | None = None,
        busy: Callable[[], bool] = lambda: False,
        followup: bool = True,
        followup_seconds: float = 8.0,
        name_wait: float = 6.0,
        keep_rejected_text: bool = True,
        clock: Callable[[], float] = time.monotonic,
        on_heard: Callable[[bool, float | None], None] | None = None,
        on_name_alone: Callable[[Callable[[], None]], None] | None = None,
        name_alone: bool = True,
        judge: Callable[[list[tuple[float, str]], str], bool | None] | None = None,
        judge_allowed: Callable[[], bool] = lambda: True,
        judge_acts: bool = False,
        spotter: Callable[[np.ndarray], Spot] | None = None,
        strict: Callable[[], bool] = lambda: False,
        music: Callable[[str], Outcome] | None = None,
        on_stop: Callable[[], None] | None = None,
        nom_obligatoire: Callable[[], bool] = lambda: False,
        empreinte: Callable[[np.ndarray], object] | None = None,
        ordres_sans_nom: Callable[[], bool] = lambda: False,
        seuil_ordres: float = SEUIL_ORDRES,
    ) -> None:
        self.stt, self.rules, self.act, self.busy = stt, rules, act, busy
        self.followup, self.followup_seconds, self.name_wait = followup, followup_seconds, name_wait
        self.keep_rejected_text = keep_rejected_text
        self.clock = clock
        # Called the moment Igor is addressed, before the words are sent (the
        # tablet shows it at once): (False, None). And when Igor listens for
        # the request, after the name alone or a question of its own:
        # (True, how long it listens).
        self.on_heard = on_heard
        # "Igor" said alone: Igor answers aloud ("Oui ?"), then calls the
        # function it is given, once silent: the wait for the order starts.
        self.on_name_alone = on_name_alone
        # False : « Igor » seul n'arme rien ; seul le nom dans une phrase compte.
        self.name_alone = name_alone
        # Smart mode: the judge, whether it may judge now (no television
        # sounding), and whether its "yes" acts or is only noted.
        self.judge, self.judge_allowed, self.judge_acts = judge, judge_allowed, judge_acts
        # A second ear for the name (Vosk, on the CPU), run while Whisper
        # transcribes on the GPU.
        self.spotter = spotter
        # A television or radio sounds: its voices must not wake Igor. The
        # name then needs Whisper (not Vosk alone, not one letter off), and
        # without the name only an order, a question or a short answer
        # ("oui", "le salon") is taken.
        self.strict = strict
        # « C'est quoi cette chanson ? » (music.py), quand [music] enabled : la question
        # reconnue par la liste de phrases va à `music`, jamais au pipeline d'Assist.
        self.music = music
        self._spotting = ThreadPoolExecutor(1, "spotter") if spotter is not None else None
        self._recent: deque[tuple[float, str]] = deque(maxlen=CONTEXT_SENTENCES)
        # What Igor said aloud lately, to know its own voice if it comes back.
        self._said: deque[tuple[float, str]] = deque(maxlen=4)
        # The last sentence not taken, with its end on the stream clock, in
        # case the name comes right after it.
        self._previous: tuple[np.ndarray, str, float] | None = None
        self._armed: np.ndarray | None = None
        self._armed_until = float("-inf")
        self._followup_until = float("-inf")
        # 0.96.0 (coupure.py) : la phrase qui a coupé la parole à Igor est pour lui.
        self._take_until = float("-inf")
        self._conversation: str | None = None
        self._discussion_until = float("-inf")
        # Pourquoi la dernière discussion s'est finie (« voix », « mur », « silence ») : rapporté au cœur, pour le mur.
        self._discussion_fin: str | None = None
        # La dernière réponse d'Igor et la fin de la fenêtre où une phrase peut y répondre (le juge en décide).
        self._suite_until = float("-inf")
        self._igor_answer = ""
        # Lot « la maison qui écoute ». `on_stop` : un mot d'arrêt entendu dans une fenêtre (Igor se tait, le cœur est
        # prévenu) ; `nom_obligatoire` : le mode invité ; `empreinte(audio)` : un Future de la note du locuteur (ou
        # None : pas de voix apprise) ; `ordres_sans_nom` et `seuil_ordres` : les ordres sans le nom (O5).
        self.on_stop, self.nom_obligatoire = on_stop, nom_obligatoire
        self.empreinte, self.ordres_sans_nom, self.seuil_ordres = empreinte, ordres_sans_nom, seuil_ordres
        self._note = None
        self._arrets = 0
        # Ce que la prochaine demande au cœur porte en plus du texte (`locuteur`, `sans_nom`) : lu par l'appelant de `act`.
        self.extra_requete: dict = {}

    def arreter(self, fin: str = "voix") -> None:
        """Igor s'arrête (un mot d'arrêt, l'ordre `arreter` du cœur, la sourdine) : l'écoute en cours est abandonnée, la
        fenêtre de relance et le mode discussion se ferment ; une réponse en cours n'en rouvre aucune."""
        now = self.clock()
        self._arrets += 1
        if self._discussion_until > float("-inf") and now <= self._discussion_until:
            self._discussion_fin = fin
        self._armed, self._armed_until = None, float("-inf")
        self._followup_until = self._take_until = self._suite_until = self._discussion_until = float("-inf")
        self._igor_answer = ""
        self._conversation = None
        log.info("Stopped: listening dropped, no follow-up, no discussion")
        if self.on_heard is not None:
            self.on_heard(False, None)

    def _noter(self, audio: np.ndarray):
        """Lance la note du locuteur (à côté de Whisper) ; None sans empreinte."""
        if self.empreinte is None:
            return None
        try:
            return self.empreinte(audio)
        except Exception as err:  # noqa: BLE001 - la note n'est qu'une observation
            log.info("Speaker score not started: %s", err)
            return None

    def _score(self, attente: float = ATTENTE_LOCUTEUR_S) -> float | None:
        """La note de la phrase en cours, attendue `attente` secondes au plus ; None si elle n'est pas là."""
        note = self._note
        if note is None:
            return None
        try:
            v = note.result(timeout=attente)
        except Exception:  # noqa: BLE001 - trop lente, ou en panne : la demande part sans elle
            return None
        return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None

    def _hear(self, audio: np.ndarray):
        if len(audio) <= LONG_S * RATE:
            return self.stt(audio)
        head = self.stt(audio[: int(HEAD_S * RATE)])
        tail = self.stt(audio[-int(TAIL_S * RATE):])
        head.text = f"{head.text} … {tail.text}".strip(" …")
        head.seconds += tail.seconds
        head.no_speech = min(head.no_speech, tail.no_speech)
        head.logprob = max(head.logprob, tail.logprob)
        return head

    def rearm(self) -> None:
        """Igor has finished its "Oui ?": the order is waited for from now."""
        if self._armed is None:
            return
        self._armed_until = self.clock() + self.name_wait
        log.info("Listening for the order, without the name, for %.0f s", self.name_wait)
        if self.on_heard is not None:
            self.on_heard(True, self.name_wait)

    def listen_now(self, seconds: float) -> None:
        """« Parler » pressed on a wall: the next sentence, said within
        `seconds`, is the request, without the name (as after Igor's own
        question)."""
        self._armed, self._armed_until = None, float("-inf")
        self._followup_until = self.clock() + seconds
        # Un doigt l'a demandé : la phrase est prise même quand les relances sont éteintes (`followup`).
        self._take_until = self._followup_until
        self._conversation = None
        log.info("Asked to listen: the next sentence, for %.0f s, is for Igor", seconds)
        if self.on_heard is not None:
            self.on_heard(True, seconds)

    def start_discussion(self) -> None:
        """Le mode discussion : chaque phrase est pour Igor, sans le nom, jusqu'à l'ordre de fin ou 2 min de silence."""
        now = self.clock()
        # Loin de la dernière réponse d'Igor (hors de sa fenêtre de suite) : une conversation neuve, jamais celle
        # d'il y a des heures. Ouverte pendant un tour, la conversation de ce tour est reprise à sa fin.
        if now > self._suite_until:
            self._conversation = None
        self._discussion_until = now + DISCUSSION_SECONDES
        self._discussion_fin = None
        self._armed, self._armed_until = None, float("-inf")
        log.info("Discussion mode: every sentence is for Igor for %.0f s", DISCUSSION_SECONDES)
        if self.on_heard is not None:
            self.on_heard(True, DISCUSSION_SECONDES)

    def stop_discussion(self, fin: str = "voix") -> None:
        if self._discussion_until > float("-inf") and self.clock() <= self._discussion_until:
            self._discussion_fin = fin
        self._discussion_until = float("-inf")
        self._followup_until = float("-inf")
        self._conversation = None
        log.info("Discussion mode: ended")
        if self.on_heard is not None:
            self.on_heard(False, None)

    def en_discussion(self) -> bool:
        """Le mode discussion est ouvert (lecture seule : ne ferme rien, contrairement à `etat_discussion`)."""
        return self._discussion_until > float("-inf") and self.clock() <= self._discussion_until

    def etat_discussion(self) -> tuple[bool, float, str | None]:
        """(en discussion, secondes de silence qui restent, pourquoi la dernière s'est finie) : rapporté au cœur."""
        now = self.clock()
        if self._discussion_until > float("-inf") and now > self._discussion_until:
            # Deux minutes sans phrase : la discussion est finie.
            self._discussion_until = float("-inf")
            self._discussion_fin = "silence"
            self._conversation = None
            log.info("Discussion mode: two minutes of silence, ended")
        if self._discussion_until > float("-inf"):
            return True, round(self._discussion_until - now, 1), None
        return False, 0.0, self._discussion_fin

    def take_next(self, seconds: float = 30.0) -> None:
        """0.96.0 (coupure.py) : la prochaine phrase a coupé la parole à Igor ; elle est pour lui, sans le nom,
        même si la réponse coupée finit entre-temps (et ferme sa fenêtre)."""
        self._take_until = self.clock() + seconds

    def disarm(self) -> None:
        """The order will not be taken here (the satellite listens for it)."""
        self._armed, self._armed_until = None, float("-inf")

    def _with_spotted_name(self, text: str, spot: Spot | None, entry: dict, strict: bool = False) -> str:
        """Whisper missed the name Vosk heard: put it where Vosk heard it, so
        the rules (name alone, name at the end…) read the sentence right.
        Not while a television sounds: Vosk, told to expect only the name,
        takes many a voice for it."""
        if spot is None or not spot.found:
            return text
        entry["vosk"] = " ".join(spot.names)
        if self.rules.name.search(normalize(text)):
            return text
        if strict:
            entry["vosk_ignored"] = True
            return text
        entry["vosk_only"] = True
        name = self.rules.names[0].capitalize()
        # Alone: Whisper wrote at most a word or two for it ("Ma dot.").
        if spot.alone and len(normalize(text).split()) <= 2:
            return f"{name} ?"
        if spot.last and not spot.first:
            return f"{text} {name}"
        return f"{name}, {text}"

    def said(self, text: str) -> None:
        """Igor is about to say this aloud."""
        if normalize(text):
            self._said.append((self.clock(), normalize(text)))

    def own_voice(self, text: str) -> bool:
        """0.96.0 (coupure.py) : cette phrase n'est que la voix d'Igor revenue (rien n'est dit après elle)."""
        echo = self._own_voice(text)
        return echo is not None and len(echo[1].split()) <= 1

    def _own_voice(self, text: str) -> tuple[str, str] | None:
        """(what Igor said, what was heard after it), when this sentence
        starts with Igor's own words: its voice came back. An answer that
        only repeats some of them ("oui, tous les volets") starts otherwise.
        Or (what Igor said, "") when it is only the end of them."""
        heard = normalize(text).split()
        now = self.clock()
        for t, said in reversed(self._said):
            words = said.split()
            if now - t > OWN_VOICE_SECONDS or not heard or not words:
                continue
            head = " ".join(heard[: len(words)])
            if difflib.SequenceMatcher(None, head, " ".join(words)).ratio() >= OWN_VOICE_LIKENESS:
                return said, " ".join(heard[len(words):])
            # Word by word, "voulez-vous" as two words, as Whisper may hear it.
            heard_words, said_words = " ".join(heard).replace("-", " ").split(), said.replace("-", " ").split()
            # Any stretch of it, not only its end (15 déc. 2026) : the ear may open again while Igor is
            # still speaking (its question then a second sentence, a television making the speakers'
            # watch unsure) and hear the middle of its own answer as the person's answer.
            if 2 <= len(heard_words) < len(said_words):
                joined, n = " ".join(heard_words), len(heard_words)
                # Its end from 2 words; elsewhere from 4 only, so that a short answer taken from its question
                # (« le salon », to « Lequel, le salon ou la cuisine ? ») stays an answer.
                starts = range(len(said_words) - n, -1, -1) if n >= OWN_VOICE_MIDDLE_WORDS else [len(said_words) - n]
                for start in starts:
                    window = " ".join(said_words[start:start + n])
                    if difflib.SequenceMatcher(None, joined, window).ratio() >= OWN_VOICE_TAIL_LIKENESS:
                        return said, ""
        return None

    def _spot(self, audio: np.ndarray):
        if self._spotting is None:
            return None

        def timed():
            started = time.monotonic()
            return self.spotter(audio), time.monotonic() - started
        return self._spotting.submit(timed)

    def waiting(self, at: float | None = None) -> bool:
        """Igor waits for words: after the name alone, or after its question.
        `at`: when a sentence began; one begun in time is taken, however
        long it lasts."""
        now = self.clock() if at is None else at
        return ((self._armed is not None and now <= self._armed_until) or (self.followup and now <= self._followup_until)
                or now <= self._take_until)

    def _remember(self, now: float, text: str) -> None:
        self._recent.append((now, text))

    def _ask_judge(self, now: float, text: str, entry: dict, igor: str | None = None) -> tuple[bool, str]:
        """Smart mode, a sentence without the name: the local AI decides. `igor`: what Igor just answered, when the
        sentence comes in the window after it (SUITE_SECONDES); it is then judged even if it is no request."""
        if igor is None and not self.rules.looks_like_request(text):
            return False, "not_addressed"
        if not self.judge_allowed():
            return False, "media_playing"
        sans_nom = igor is None and bool(self.ordres_sans_nom())
        if sans_nom:
            # O5 : la voix est la clé. Sans empreinte, ou trop loin du seuil : le juge n'est même pas consulté.
            score = self._score()
            if score is None or score < self.seuil_ordres:
                return False, "voix_non_reconnue"
        context = [(now - t, said) for t, said in self._recent if now - t <= CONTEXT_SECONDS]
        started = self.clock()
        verdict = self.judge(context, text, igor=igor) if igor is not None else self.judge(context, text)
        if igor is not None:
            entry["suite"] = True
        entry["judge_s"] = round(self.clock() - started, 2)
        entry["judge"] = verdict
        if not verdict:
            return False, "judged_not_for_igor" if verdict is False else "judge_unavailable"
        if sans_nom:
            entry["sans_nom"] = True
            return True, "sans_nom"
        if not self.judge_acts:
            return False, "smart_would_act"
        return True, "suite" if igor is not None else "smart"

    def _answer_like(self, text: str) -> bool:
        """An order, a question, or a short answer to Igor ("oui", "le salon")."""
        return self.rules.looks_like_request(text) or 0 < len(normalize(text).split()) <= SHORT_ANSWER_WORDS

    def _before(self, start: float | None) -> tuple[np.ndarray, str] | None:
        """The sentence that ended just before this one, if any."""
        if self._previous is None or start is None:
            return None
        audio, text, end = self._previous
        return (audio, text) if 0 <= start - end <= PREVIOUS_GAP else None

    def handle(self, audio: np.ndarray, more: Callable[[], np.ndarray | None] | None = None,
               start: float | None = None, end: float | None = None) -> dict:
        """One utterance. `more()` returns the next part of the same speech,
        if the speaker went on after a short pause, else None. `start` and
        `end` are on the stream's clock (seconds of audio read)."""
        previous, self._previous = self._previous, None
        entry: dict = {
            "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "audio_s": round(len(audio) / RATE, 2),
        }
        # Igor waits for an order: whatever is said is for it. The satellite
        # may still report its own "Je vous écoute" for a moment; that voice
        # is already kept out (the ear was closed, and own_voice below).
        # When this sentence began: the windows below count from there, so
        # a long order started in time is not cut off by its own length.
        began = self.clock() - len(audio) / RATE
        waiting = self.waiting(began)
        if self.busy():
            if not waiting:
                entry.update(accepted=False, reason="satellite_busy")
                return entry
            entry["satellite_busy_ignored"] = True
        self._previous = previous
        arrets_au_debut = self._arrets
        self._note = self._noter(audio)
        spotting = self._spot(audio)
        heard = self._hear(audio)
        spot = None
        if spotting is not None:
            try:
                spot, seconds = spotting.result()
                entry["vosk_s"] = round(seconds, 2)
            except Exception as err:  # noqa: BLE001 - Whisper alone then
                entry["vosk_error"] = str(err)
        strict = self.strict()
        if strict:
            entry["media"] = True
        text = self._with_spotted_name(heard.text, spot, entry, strict)
        now = self.clock()
        entry["stt_s"] = round(heard.seconds, 2)
        # Silence or noise is dropped. A doubtful transcription (low log
        # probability, common with the small models) is dropped too, unless
        # it carries the name: that is all that matters here, Igor gets the
        # audio itself.
        named = bool(self.rules.name.search(normalize(text)))
        noise = not text or heard.no_speech > (MAX_NO_SPEECH_NAME if named else MAX_NO_SPEECH) or (
            heard.logprob < MIN_LOGPROB and not named
        )
        if spot is not None and spot.found and named:
            noise = False  # Vosk heard the name too: a voice, whatever Whisper thinks
        if waiting:
            # An order after "Je vous écoute": a short answer ("le salon")
            # often gets Whisper's doubt; only near certain noise is dropped.
            norm = normalize(text)
            noise = not norm or heard.no_speech > MAX_NO_SPEECH_NAME or any(h in norm for h in HALLUCINATIONS)
        entry.update(no_speech=round(heard.no_speech, 2), logprob=round(heard.logprob, 2))

        armed = self._armed is not None and began <= self._armed_until
        # Le mode invité : plus aucune phrase sans le nom (ni relance, ni discussion, ni suite, ni juge).
        invite = bool(self.nom_obligatoire())
        discussion = began <= self._discussion_until and not invite
        followup_open = ((self.followup and began <= self._followup_until) or began <= self._take_until
                         or discussion) and not invite
        suite_open = began <= self._suite_until and bool(self._igor_answer) and not invite
        self._take_until = float("-inf")
        send = audio
        echo = None if noise else self._own_voice(text)
        if echo is not None:
            entry["igor_said"] = echo[0]
            if len(echo[1].split()) <= 1:
                # Igor hearing itself: dropped, and whatever it waits for still is.
                entry.update(accepted=False, reason="own_voice", text=text)
                return entry
            # Its voice, then someone speaking: the rules read what came after.
            text = echo[1]
        if (self.on_stop is not None and not noise and (followup_open or suite_open)
                and mot_d_arret(text, noms=self.rules.names)):
            # « Stop », « c'est bon »… juste après une réponse ou en discussion : Igor s'arrête, rien ne part.
            self.arreter("voix")
            try:
                self.on_stop()
            except Exception as err:  # noqa: BLE001 - l'arrêt local est fait
                log.info("Stop not passed on: %s", err)
            self._remember(now, text)
            entry.update(accepted=False, reason="stop_word", text=text)
            return entry
        if noise:
            accepted, reason = False, "noise"
        elif (strict and (armed or (followup_open and not self.rules.name.search(normalize(text))))
              and not self._answer_like(text)):
            # Said without the name while a television sounds, in Igor's
            # listening window: most likely the television.
            accepted, reason = False, "media_not_request"
        elif armed:
            accepted, reason = True, "after_name"
            send = np.concatenate([self._armed, GAP, audio])
        else:
            decision = self.rules.decide(text, since_igor_spoke=0.0 if followup_open else None)
            accepted, reason = decision.accepted, decision.reason
            if discussion and reason == "followup":
                reason = "discussion"
            if reason == "near_name" and strict:
                accepted, reason = False, "near_name_media"
            elif reason == "near_name":
                reason = "name"
                entry["near_name"] = True
            before = self._before(start) if accepted and reason == "name" else None
            alone = self.rules.name_only(text)
            rest = self.rules.name.sub(" ", normalize(text))
            if (before is not None and self.rules.looks_like_request(before[1])
                    and not self.rules.looks_like_request(rest)):
                # "Éteins la lumière… Igor", "Éteins la lumière… du salon,
                # Igor": the order, or its start, was the sentence just before.
                send = np.concatenate([before[0], GAP, audio])
                entry["previous"] = before[1]
            elif accepted and reason == "name" and alone and not self.name_alone:
                # Le nom seul ne compte plus (15 décembre) : trop souvent un bruit de fond pris pour « Igor ».
                self._armed = None
                entry.update(accepted=False, reason="name_alone_ignored", text=text)
                self._remember(now, text)
                return entry
            elif accepted and reason == "name" and alone:
                self._armed, self._armed_until = audio, now + self.name_wait
                entry.update(accepted=False, reason="name_alone_waiting", text=text)
                if self.act is not None and self.on_name_alone is not None:
                    # Igor answers first; the wait starts once it is silent.
                    if self.on_heard is not None:
                        self.on_heard(False, None)
                    self.on_name_alone(self.rearm)
                elif self.act is not None and self.on_heard is not None:
                    self.on_heard(True, self.name_wait)
                self._remember(now, text)
                return entry
            if not accepted and reason == "not_addressed" and self.judge is not None and not invite:
                suite = began <= self._suite_until and bool(self._igor_answer)
                accepted, reason = self._ask_judge(now, text, entry, self._igor_answer if suite else None)
        if not noise:
            self._armed = None
            self._remember(now, text)
        self._previous = None if accepted or noise or end is None else (audio, text, end)

        entry.update(accepted=accepted, reason=reason)
        if accepted or self.keep_rejected_text:
            entry["text"] = text
        if accepted and self._arrets != arrets_au_debut:
            # Arrêté (mur, mot d'arrêt, sourdine) pendant que la phrase se transcrivait : elle est abandonnée.
            accepted, reason = False, "arrete"
            entry.update(accepted=False, reason="arrete")
        if not accepted or self.act is None:
            # Observation : la note, si elle est déjà là (rien n'est attendu pour une phrase qui ne part pas).
            score = self._score(0)
            if score is not None:
                entry["locuteur"] = round(score, 2)
        # Seulement si Igor est nommé : ni la fenêtre après une réponse, ni le juge ne déclenchent l'écoute.
        music = (accepted and reason in MUSIC_REASONS and self.music is not None
                 and music_words.asked(text, self.rules.names))
        if music:
            # Observation : rien n'est enregistré, le journal dit WOULD LISTEN (music).
            entry["music"] = True
        if not accepted or self.act is None:
            return entry

        if music:
            if self.on_heard is not None:
                self.on_heard(False, None)
            outcome = self.music(text)
            # Jamais le titre ni l'artiste ici : cette entrée va dans observations.jsonl.
            entry.update(sent=True, answer="(musique)")
            if outcome.error:
                entry["error"] = outcome.error[:200]
            self._followup_until = float("-inf")
            self._conversation = None
            return entry

        if self.on_heard is not None:
            self.on_heard(False, None)

        # The speaker may go on after a pause: join the rest first.
        joined = 0
        while more is not None and (part := more()) is not None:
            send = np.concatenate([send, GAP, part])
            joined += 1
        if joined:
            entry["joined"] = joined
        entry["sent_s"] = round(len(send) / RATE, 2)

        # La note du locuteur et le drapeau des ordres sans le nom vont avec la demande (le cœur revérifie).
        score = self._score()
        self.extra_requete = {}
        if score is not None:
            entry["locuteur"] = round(score, 2)
            self.extra_requete["locuteur"] = {"score": round(score, 4), "modele": MODELE_LOCUTEUR}
        if reason == "sans_nom":
            self.extra_requete["sans_nom"] = True
        arrets = self._arrets

        # Act: the audio itself goes to Igor through the Assist pipeline.
        conversation = self._conversation if reason in ("followup", "discussion", "suite") or (discussion and self._conversation) else None
        outcome = self.act(send, conversation)
        entry.update(sent=True, voxtral=outcome.heard, answer=outcome.speech)
        if outcome.error:
            entry["error"] = outcome.error
        self.extra_requete = {}
        if self._arrets != arrets:
            # Arrêté pendant le tour (mot d'arrêt, mur) : aucune fenêtre ne se rouvre.
            entry["arrete"] = True
            return entry
        # A short call ("Je m'appelle Igor": Whisper padding a lone name)
        # went to Igor as it was; the order may come next, without the name.
        called = reason == "name" and not strict and self.rules.short_call(text)
        if called:
            entry["short_call"] = True
        # Une réponse d'Igor : une phrase dite juste après sans le nom peut y répondre (le juge en décide).
        self._igor_answer = (outcome.speech or "").strip()[:600]
        self._suite_until = self.clock() + SUITE_SECONDES if self._igor_answer else float("-inf")
        # En discussion au début de la phrase, ou ouverte pendant le tour (l'outil d'Igor) ; fermée pendant le tour : -inf.
        if self._discussion_until >= began:
            # La discussion continue : la conversation est gardée, les deux minutes repartent après la réponse.
            self._discussion_until = self.clock() + DISCUSSION_SECONDES
            self._conversation = outcome.conversation_id or self._conversation
            if self.on_heard is not None:
                self.on_heard(True, DISCUSSION_SECONDES)
        elif self.followup and (outcome.continue_conversation or called):
            # Igor asked a question (and has finished saying it): the answer
            # is taken without the name, and the tablet shows it listens.
            if called and not outcome.continue_conversation:
                log.info("Listening for the order, without the name, for %.0f s", self.followup_seconds)
            self._followup_until = self.clock() + self.followup_seconds
            self._conversation = outcome.conversation_id
            if self.on_heard is not None:
                self.on_heard(True, self.followup_seconds)
        else:
            self._followup_until = float("-inf")
            # La conversation est gardée pour une suite comprise par le juge (SUITE_SECONDES).
            self._conversation = outcome.conversation_id if self._igor_answer else None
        return entry

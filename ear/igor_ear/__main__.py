"""igor-ear: listen without a wake word, observation mode.

  python -m igor_ear run      listen; note (or, in act mode, send) what is for Igor
  python -m igor_ear bench    record a few seconds and time the transcription
  python -m igor_ear report   summary of what was noted
  python -m igor_ear check "éteins le salon"   test the rules on a sentence
  python -m igor_ear apprendre-voix   apprendre votre voix (15 phrases ; sherpa-onnx, facultatif)
  python -m igor_ear effacer-voix     oublier la voix apprise

Observation mode (the default) never sends anything anywhere: it writes, on
this machine only, what it heard and what it would have done. Act mode
([mode] act = true) sends the sentences that name Igor to Home Assistant's
Assist pipeline, in the satellite's name, and the satellite says the answer.
"""
from __future__ import annotations

import argparse
import json
import logging
import queue
import sys
import threading
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

import numpy as np

from . import __version__
from .addressing import Addressing
from .config import CONFIG, Settings, load
from .replies import Deck

log = logging.getLogger("igor-ear")

def prune(settings: Settings) -> None:
    """Drop notes older than keep_days."""
    path = settings.log_file
    if not path.exists():
        return
    limit = datetime.now(timezone.utc) - timedelta(days=settings.keep_days)
    kept = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            if datetime.fromisoformat(json.loads(line)["time"]) >= limit:
                kept.append(line)
        except (ValueError, KeyError):
            continue
    path.write_text("".join(k + "\n" for k in kept), encoding="utf-8")


def note(settings: Settings, entry: dict) -> None:
    settings.log_file.parent.mkdir(parents=True, exist_ok=True)
    with settings.log_file.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def sent_summary(entry: dict) -> str:
    """What Home Assistant made of a sent sentence, for the journal."""
    heard = entry.get("voxtral") or ""
    if heard and not entry.get("error") and not entry.get("answer"):
        # Silence: an order carried out without a word ("ferme les volets"),
        # or a sentence Igor judged was said about it, not to it. Home
        # Assistant gives the same empty answer for both.
        return f" -> heard {heard!r}, no spoken answer (an order done in silence, or not said to Igor)"
    outcome = entry.get("error") or entry.get("answer") or "no answer"
    return f" -> heard {heard!r}, {'error' if entry.get('error') else 'answered'}: {outcome}" if heard or entry.get("error") \
        else f" -> Home Assistant transcribed nothing ({outcome})"


def make_spotter(settings: Settings):
    """Vosk for the names, or None (off, or not installed: Whisper alone)."""
    if settings.spotter != "vosk":
        return None
    try:
        from .spotter import Spotter

        return Spotter(settings.vosk_model, settings.names)
    except Exception as err:  # noqa: BLE001 - Whisper alone still works
        log.warning("Name spotter unavailable (%s); run install.sh again. Whisper alone hears the name", err)
        return None


# A sentence that takes longer than this to handle (transcription, Vosk,
# Igor's answer included) is stuck: every thread's stack goes to the journal.
STUCK_AFTER = 120


def run(settings: Settings) -> None:
    import faulthandler
    import signal

    from . import ha
    from .audio import frames
    from .listener import Listener, Outcome
    from collections import deque

    from .segmenter import Segmenter, Utterance
    from .speech import Diction, Sentences, Speaker
    from .stt import Transcriber
    from .vad import Vad

    # `systemctl --user kill -s USR1 igor-ear` writes where every thread is
    # to the journal, to see what igor-ear is doing when it seems deaf.
    faulthandler.register(signal.SIGUSR1, all_threads=True)
    mode = "act" if settings.act else "observation"
    log.info("igor-ear %s, %s mode, source %s", __version__, mode, settings.source)
    if settings.addressing == "smart":
        log.info("Smart addressing: %s at %s judges sentences without the name (%s); paused while sound comes from %s",
                 settings.smart_model, settings.smart_url, "acts" if settings.smart_act else "noted only",
                 settings.sound_from)
    if settings.when_media == "closed":
        log.info("Not listening while sound comes from %s", settings.sound_from)
    prune(settings)
    connected = bool(settings.ha_url and settings.ha_token)
    if connected and settings.presence_entity and settings.presence_entity.startswith("assist_satellite."):
        log.warning("presence_entity is a satellite (%s): did you mean [home_assistant] satellite?", settings.presence_entity)
    if settings.act and not (connected and settings.satellite):
        raise SystemExit("Act mode needs [home_assistant] url, token and satellite in the settings")

    from .gate import OwnVoice, SatelliteGate

    gate = SatelliteGate()

    def changed(entity: str, state: str) -> None:
        if entity == settings.satellite:
            log.info("Satellite: %s", state)
            gate.update(state)
        elif entity == settings.presence_entity:
            log.info("Presence: %s", state)

    # Sound in the house matters to the smart judge, to closing the ear while
    # it plays ([media] when_media = "closed"), and to a stricter ear while it
    # plays ("strict"), in either mode.
    watch_sound = settings.addressing == "smart" or settings.when_media in {"closed", "strict"}

    watcher = None
    if connected:
        watched = [settings.satellite, settings.presence_entity]
        if (watch_sound and settings.sound_from in {"players", "both"}) or settings.music:
            watched += settings.media_players
        watcher = ha.Watcher(settings.ha_url, settings.ha_token, watched, changed)
        watcher.start()
        if settings.stats:
            from .machine import Publisher

            Publisher(settings.ha_url, settings.ha_token, settings.stats_prefix, settings.stats_interval).start()

    def busy() -> bool:
        if watcher is None or not settings.satellite:
            return False
        gate.update(watcher.state(settings.satellite))
        # Right after Igor's own voice, the ear was closed until the speakers
        # fell quiet: the satellite's short tail is already covered.
        return gate.busy(tail=not voice.just_spoke())

    def home() -> bool:
        if watcher is None or not settings.presence_entity:
            return True
        state = watcher.state(settings.presence_entity)
        # Unknown or unavailable says nothing about the house: keep listening.
        if state is None or state.lower() in {"unknown", "unavailable", ""}:
            return True
        return state.lower() in {s.lower() for s in settings.home_states}

    from .media import audible

    speakers = None
    if watch_sound and settings.sound_from in {"speakers", "both"}:
        from .speakers import Speakers

        speakers = Speakers(settings.sink, settings.quiet_db, settings.sound_hold, source=settings.watch_source)
        speakers.start()
    # Igor's own voice is not heard: the ear closes while it speaks. Its voice
    # comes out of the speakers, never in on the television's input.
    own = speakers if not settings.watch_source else None
    if own is None and settings.act:
        from .speakers import Speakers

        own = Speakers(settings.sink, settings.quiet_db, settings.sound_hold)
        own.start()
    voice = OwnVoice(own)

    # The route of the voice ([igor] route, direct.py): "direct" sends the transcribed text to Igor's core and
    # plays its voice here; "home_assistant" (the default) goes through Assist and the satellite.
    direct = None
    if settings.route == "direct":
        from .direct import Direct, site_from

        try:
            direct = Direct(site_from(settings.igor_site, settings.igor_dir), settings.igor_player or None)
            log.info("Voice route: direct to Igor (%s); Home Assistant takes over a sentence the direct route cannot answer",
                     settings.igor_site)
        except (OSError, ValueError, KeyError) as err:
            log.error("[igor] route = \"direct\" but this ear is not paired (%s); staying on Home Assistant. "
                      "Pair it as README.md says", err)

    def announce(text: str) -> bool:
        """Say a text with the voice of the chosen route. True: heard to its end (played here)."""
        if direct is not None:
            try:
                direct.say(text)
                return True
            except Exception as err:  # noqa: BLE001
                if not (settings.ha_url and settings.satellite):
                    raise
                log.warning("Direct voice failed (%s); the satellite says it", err)
        ha.announce(settings.ha_url, settings.ha_token, settings.satellite, text)
        return False

    def say(text: str) -> None:
        listener.said(text)
        voice.say(lambda: announce(text))

    def say_one(text: str) -> bool:
        """One sentence of a longer answer, inside the Speaker's voice.say."""
        listener.said(text)
        return announce(text)

    def players_sounding(unknown: bool) -> bool:
        if settings.sound_from not in {"players", "both"} or not settings.media_players or watcher is None:
            return False
        if not watcher.connected:
            return unknown
        return any(audible(watcher.state(m), watcher.attributes(m)) for m in settings.media_players)

    def media_sounding(unknown: bool = True) -> bool:
        """Sound in the house (out of this machine's speakers, or from a
        listed media player): no sentence without the name is judged.
        Unknown (monitor unreadable, Home Assistant unreachable) gives
        `unknown`: for judging, sounding, since needing the name is better
        than acting on a film; for closing the ear, not, so the name still
        works."""
        if not watch_sound:
            return False
        # Igor's own voice comes out of the same speakers: while it speaks,
        # and for the few seconds the speakers' watch keeps a sound, that
        # sound is not a television.
        own_voice = voice.speaking() or (speakers is not None and voice.just_spoke(speakers.hold + 0.5))
        if speakers is not None and speakers.sounding(unknown) and not own_voice:
            return True
        return players_sounding(unknown)

    judge = None
    if settings.addressing == "smart":
        from .judge import Judge

        judge = Judge(settings.smart_url, settings.smart_model)

    device_id = None
    if settings.act and settings.ha_url:
        try:
            device_id = ha.device_of(settings.ha_url, settings.ha_token, settings.satellite)
        except Exception as err:  # noqa: BLE001
            log.warning("Satellite device not found (%s); Igor will answer in its written style", err)
        log.info("Acting for %s (device %s)", settings.satellite, device_id or "unknown")

    def act_ha(audio: np.ndarray, conversation: str | None) -> Outcome:
        pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16).tobytes()
        started = time.monotonic()
        # The answer is said a sentence at a time as it is written: the first
        # one does not wait for the rest, nor for the voice of the rest.
        sentences, streamed = Sentences(), []
        speaker = Speaker(say_one, voice)

        def on_text(text: str) -> None:
            streamed.append(text)
            for sentence in sentences.push(text):
                if not speaker.started:
                    log.info("First sentence said after %.1f s", time.monotonic() - started)
                speaker.add(sentence)

        try:
            r = ha.run_pipeline(settings.ha_url, settings.ha_token, pcm, settings.pipeline or None,
                                conversation, device_id, on_text=on_text)
        except Exception as err:  # noqa: BLE001
            speaker.finish()
            return Outcome(error=str(err))
        # From the sentence sent to Igor's answer in hand: Home Assistant's
        # transcription and Igor itself, before the satellite speaks.
        log.info("Igor answered in %.1f s (transcription %.1f s by Home Assistant, then Igor)",
                 time.monotonic() - started, r.stt_seconds)
        if speaker.started:
            # What was written but not yet said, and anything the final
            # answer adds to what was streamed.
            rest, written = sentences.rest(), "".join(streamed)
            if r.speech.startswith(written):
                rest = f"{rest} {r.speech[len(written):]}".strip()
            speaker.add(rest)
            speaker.finish()
            if speaker.errors:
                r.error = r.error or f"announce: {speaker.errors[0]}"
        elif r.speech:
            try:
                say(r.speech)
            except Exception as err:  # noqa: BLE001
                r.error = r.error or f"announce: {err}"
        return Outcome(r.heard, r.speech, r.conversation_id, r.continue_conversation, r.error)

    # 0.96.0 : couper la parole à Igor (coupure.py) ; créée plus bas, une fois l'écoute prête.
    coupure = None
    en_reponse = [False]

    # 0.103.0 : les deux signaux pour l'œil du mur (signaux.py) : une voix est détectée pendant qu'Igor attend un
    # ordre ; la réponse sort des enceintes. Chemin direct seulement ; des booléens, jamais le son.
    signaux = None
    if direct is not None and settings.act:
        from .signaux import Signaux

        signaux = Signaux(direct.site.signaler_voix).demarrer()
        direct.quand_dit = lambda: signaux.dit(True) if en_reponse[0] else None

    def speak_direct(text: str) -> None:
        """Igor's answer, said a sentence at a time (the voice is limited to 600 characters a call)."""
        from .direct import DirectError

        sentences, speaker = Sentences(), Speaker(say_one, voice, prepare=direct.prepare if direct is not None else None)
        for sentence in sentences.push(text):
            speaker.add(sentence)
        speaker.add(sentences.rest())
        speaker.finish()
        if speaker.errors:
            raise DirectError(speaker.errors[0])

    def act(audio: np.ndarray, conversation: str | None) -> Outcome:
        if direct is None:
            return act_ha(audio, conversation)
        from .direct import act_direct

        # The text Whisper hears here goes to Igor; a failure sends this sentence's audio to Home Assistant.
        # 0.96.0: the answer comes as it is written and each sentence is said as soon as it is whole; the voice
        # of the next one is asked for while the current one is said.
        started = time.monotonic()

        def diction() -> Diction:
            speaker = Speaker(say_one, voice, prepare=direct.prepare)
            vive = Diction(speaker, speak_direct, limite=lambda: direct.site.phrase_max)
            push = vive.push

            def push_logged(text: str) -> None:
                was = speaker.started
                push(text)
                if not was and speaker.started:
                    log.info("First sentence said after %.1f s (direct)", time.monotonic() - started)
            vive.push = push_logged
            return vive

        # 0.96.0 : pendant cette réponse, on peut couper la parole à Igor (coupure.py), si le cœur le permet.
        direct.nouvelle_reponse()
        if coupure is not None:
            coupure.nouvelle_reponse()
        en_reponse[0] = True
        try:
            return act_direct(direct, audio, stt, speak_direct, lambda a: act_ha(a, conversation), diction=diction,
                              extra=dict(listener.extra_requete))
        finally:
            en_reponse[0] = False
            direct.nouvelle_reponse()
            if signaux is not None:
                signaux.dit(False)

    # « C'est quoi cette chanson ? » (music.py) : l'extrait est pris au micro déjà lu, par la
    # boucle plus bas (capture.feed) ; jamais le titre ni l'artiste dans le journal.
    from .music import LISTENING, NO_MUSIC, NOT_HEARD, Capture, from_players, identify, level_db, phrase, to_wav

    capture = Capture()

    def music(text: str) -> Outcome:
        started = time.monotonic()
        found = from_players(watcher, settings.media_players)
        if found is not None:
            said, how = phrase(*found), "from a media player"
        else:
            try:
                voice.say(lambda: ha.announce(settings.ha_url, settings.ha_token, settings.satellite, LISTENING))
            except Exception as err:  # noqa: BLE001 - écouter compte davantage
                log.info("Could not say it listens: %s", err)
            capture.arm(settings.music_seconds)
            pcm = capture.take(settings.music_seconds + 5)
            if pcm is None:
                said, how = NOT_HEARD, "no sound from the microphone"
            elif level_db(pcm) < settings.quiet_db:
                said, how = NO_MUSIC, "too quiet, nothing sent"
            else:
                said, how = identify(settings.ha_url, settings.ha_token, to_wav(pcm)), "recognised by Igor"
        log.info("Music: answered in %.1f s (%s)", time.monotonic() - started, how)
        try:
            # Pas par say() : ces mots ne sont pas gardés pour reconnaître la voix d'Igor,
            # le titre n'atteint donc jamais les notes (observations.jsonl).
            voice.say(lambda: announce(said))
        except Exception as err:  # noqa: BLE001
            return Outcome(heard="(musique)", speech="(musique)", error=f"announce: {err}")
        return Outcome(heard="(musique)", speech="(musique)")

    heard_failed = [False]

    def on_heard(waiting: bool, seconds: float | None) -> None:
        """Show on the wall tablet at once that Igor was heard. In the
        background: the words must not wait for it."""
        if direct is not None:
            # The listening animation of the wall, by Igor's core (the sentence itself follows); only when waiting.
            direct.entendu(waiting)
        if not (settings.satellite and settings.ha_url):
            return

        def call() -> None:
            try:
                ha.heard(settings.ha_url, settings.ha_token, settings.satellite, waiting, seconds)
            except Exception as err:  # noqa: BLE001 - a display only
                if not heard_failed[0]:
                    heard_failed[0] = True
                    log.info("The tablet is not told when Igor is heard (%s); add-on 0.11.1 or later needed", err)
        threading.Thread(target=call, daemon=True).start()

    # The replies speak of Igor; under another name, of that one.
    called = settings.names[0].capitalize()
    replies = Deck([r.replace("Igor", called) for r in settings.name_reply])

    def on_name_alone(ready) -> None:
        """"Igor" alone: a short "Oui ?" in its own voice, in the background;
        `ready()` once it is silent, and the wait for the order starts."""
        if not replies:
            ready()
            return
        reply = replies.draw()

        def answer() -> None:
            if settings.name_alone == "satellite":
                # The satellite says it and listens itself, as after its own
                # wake word; its busy state then keeps this ear out.
                try:
                    listener.said(reply)
                    voice.say(lambda: ha.start_conversation(settings.ha_url, settings.ha_token,
                                                            settings.satellite, reply))
                    listener.disarm()
                    log.info("The satellite listens for the order")
                    return
                except Exception as err:  # noqa: BLE001 - this ear takes the order instead
                    log.warning("The satellite cannot listen for the order (%s); this ear does", err)
            try:
                say(reply)
            except Exception as err:  # noqa: BLE001 - a courtesy only
                log.info("Could not answer the name: %s", err)
            ready()
        threading.Thread(target=answer, daemon=True).start()

    # ----- lot « la maison qui écoute » (21 décembre 2026) -----
    # Les ordres du cœur (ordres.py) : arreter, sourdine, invite ; par le canal de la discussion, en attente longue.
    ecoute_abandonnee = threading.Event()

    def couper_voix() -> None:
        if direct is None:
            return
        direct.couper()
        if not en_reponse[0]:
            direct.nouvelle_reponse()  # rien en cours : la prochaine phrase d'Igor (« Très bien ») sera dite

    def abandonner_ecoute() -> None:
        """La phrase qui s'enregistre et celles en attente de Whisper sont jetées."""
        ecoute_abandonnee.set()
        while True:
            try:
                utterances.get_nowait()
            except queue.Empty:
                break
        pending.clear()

    def prevenir_coeur() -> None:
        """Un mot d'arrêt entendu ici : le cœur abandonne le tour (et le mur ferme la réponse). Un cœur d'avant ne
        connaît pas la route : « Tais-toi », qu'il reconnaît sans modèle, ferme la réponse du mur comme avant."""
        from igor_mur.client import SiteErreur

        def call() -> None:
            try:
                direct.site.arreter()
            except SiteErreur as err:
                if err.statut in (404, 405):
                    try:
                        direct.site.demander("Tais-toi")
                    except Exception as err2:  # noqa: BLE001 - un affichage seulement
                        log.info("The wall was not told Igor stopped (%s)", err2)
                else:
                    log.info("The core was not told Igor stopped (%s)", err)
            except Exception as err:  # noqa: BLE001
                log.info("The core was not told Igor stopped (%s)", err)
        if direct is not None:
            threading.Thread(target=call, daemon=True, name="arret").start()

    def arret_par_la_voix() -> None:
        """« Stop », « c'est bon »… dans une fenêtre (le listener s'est déjà arrêté) : Igor se tait, le cœur suit."""
        log.info("Stop word: Igor stops")
        couper_voix()
        abandonner_ecoute()
        prevenir_coeur()

    def arret_du_coeur() -> None:
        couper_voix()
        abandonner_ecoute()
        listener.arreter("mur")

    def sourdine(active: bool) -> None:
        # La dernière phrase d'Igor (« Je me mets en sourdine ») n'est pas coupée ; l'écoute, si.
        if active:
            listener.arreter("voix")
            abandonner_ecoute()

    def ecouter_au_bouton(actif: bool) -> None:
        """« Demander à Igor » touché sur le mur : comme son nom, sans le dire. S'il parlait, il se tait d'abord."""
        if en_reponse[0] or not actif:
            if en_reponse[0]:
                couper_voix()
            abandonner_ecoute()
            listener.arreter("mur")
        if actif:
            listener.listen_now(max(settings.followup_seconds, 8.0) + 2.0)

    ordres = None
    if settings.act and direct is not None:
        from .ordres import Ordres
        ordres = Ordres(arreter=arret_du_coeur, sourdine=sourdine, ecouter=ecouter_au_bouton)

    # L'empreinte de la voix (locuteur.py) : facultative ; sans sherpa-onnx ou sans voix apprise, rien ne change.
    noteur = None
    if settings.voix_empreinte:
        from pathlib import Path

        from .locuteur import Empreinte, Noteur
        empreinte = Empreinte(Path(settings.voix_dossier), Path(settings.voix_modele))
        noteur = Noteur(empreinte)
        if empreinte.apprise():
            log.info("Speaker score: %s", "on (resnet34), logged and sent with each request" if empreinte.disponible()
                     else "a voice is learned but sherpa-onnx or the model is missing")
    if settings.ordres_sans_nom:
        log.info("Orders without the name: on, if the voice scores %.2f or more and the judge agrees%s",
                 settings.seuil_ordres, "" if settings.addressing == "smart" else " ([addressing] mode = \"smart\" needed)")

    vad, segmenter = Vad(), Segmenter()
    stt = Transcriber(settings.model, settings.device, settings.language, settings.cpu_threads, settings.hotwords,
                      settings.beam_size, settings.stt_server)
    listener = Listener(
        stt,
        Addressing(extra_targets=settings.extra_targets, names=settings.names),
        act if settings.act else None,
        busy=busy,
        followup=settings.followup,
        name_wait=settings.name_wait,
        name_alone=settings.name_alone != "off",
        followup_seconds=settings.followup_seconds,
        keep_rejected_text=settings.rejected_text,
        on_heard=on_heard if settings.act and (settings.satellite or direct is not None) else None,
        on_name_alone=on_name_alone if settings.act and (settings.satellite or direct is not None) else None,
        judge=judge,
        judge_allowed=lambda: not media_sounding(),
        judge_acts=settings.smart_act,
        spotter=make_spotter(settings),
        # Unknown (monitor unreadable) is not taken as sounding: the name works.
        strict=lambda: settings.when_media == "strict" and media_sounding(False),
        music=music if settings.music else None,
        on_stop=arret_par_la_voix if settings.stop_words and settings.act else None,
        nom_obligatoire=lambda: ordres is not None and ordres.invite,
        empreinte=noteur,
        ordres_sans_nom=lambda: settings.ordres_sans_nom,
        seuil_ordres=settings.seuil_ordres,
    )
    utterances: queue.Queue[Utterance] = queue.Queue(maxsize=8)
    pending: deque[Utterance] = deque()

    if direct is not None and settings.act:
        from .addressing import normalize
        from .coupure import Coupure, trancher, trancher_arret

        def decider(texte: str) -> tuple[str, str]:
            return trancher(texte, sa_voix=listener.own_voice,
                            nomme=lambda t: bool(listener.rules.name.search(normalize(t))),
                            juge=(lambda t: judge([], t)) if judge is not None else None,
                            ressemble=listener.rules.looks_like_request)

        def taire_mur() -> None:
            # Lot « la maison qui écoute » : l'arrêt complet (écoute, relance, discussion), puis le cœur est prévenu.
            listener.arreter("voix")
            abandonner_ecoute()
            prevenir_coeur()

        def redemander(audio: np.ndarray) -> None:
            # La phrase qui a coupé Igor part comme une phrase pour lui, sans le nom, par le circuit habituel.
            listener.take_next()
            fin = segmenter.now
            try:
                utterances.put_nowait(Utterance(audio, fin - len(audio) / 16000, fin))
            except queue.Full:
                log.warning("Transcription behind; the interrupting sentence is lost")

        coupure = Coupure(direct, lambda a: getattr(stt(a), "text", ""), decider, taire_mur, redemander,
                          complet=lambda: direct.site.couper_parole,
                          arret_seul=lambda t: trancher_arret(t, sa_voix=listener.own_voice))

    if settings.act and settings.satellite and settings.ha_url and settings.ha_token:
        threading.Thread(target=wall_button, args=(settings, say, listener), daemon=True).start()

    if settings.act and direct is not None:
        # Le mode discussion (croquis 160) : l'état au cœur, l'ordre d'Igor ou du mur en retour (chemin direct seulement).
        from .discussion_coeur import RapportDiscussion
        threading.Thread(target=RapportDiscussion(direct.site, listener, say, ordres=ordres).boucle, daemon=True,
                         name="discussion").start()

    def worker() -> None:
        last_prune = time.monotonic()
        while True:
            u = pending.popleft() if pending else utterances.get()
            if ordres is not None and ordres.muet:
                continue  # en sourdine, rien ne part
            last_end = [u.end]
            # Igor waits for an order (after its name, or its question): the
            # speaker may pause longer, mid-sentence, before it is cut.
            gap = settings.order_gap if listener.waiting(time.monotonic() - len(u.audio) / 16000) else settings.join_gap

            def more() -> np.ndarray | None:
                """The next part, if the speaker went on within the gap."""
                # The stream clock stands still while nothing is heard (Igor
                # speaking, a television with the ear closed, nobody home):
                # never wait on it for longer than this.
                give_up = time.monotonic() + gap + 15
                while True:
                    try:
                        nxt = pending.popleft() if pending else utterances.get(timeout=0.1)
                    except queue.Empty:
                        if time.monotonic() > give_up:
                            return None
                        if segmenter.in_speech and segmenter.speech_start - last_end[0] <= gap:
                            continue  # still talking: wait for that part to end
                        if segmenter.now - last_end[0] >= gap:
                            return None
                        continue
                    if nxt.start - last_end[0] <= gap:
                        last_end[0] = nxt.end
                        return nxt.audio
                    pending.appendleft(nxt)  # a new sentence, handled next
                    return None

            faulthandler.dump_traceback_later(STUCK_AFTER)
            try:
                entry = listener.handle(u.audio, more, u.start, u.end)
            except Exception:  # noqa: BLE001 - one bad sentence must not stop the ear
                log.exception("A sentence could not be handled; listening on")
                continue
            finally:
                faulthandler.cancel_dump_traceback_later()
            note(settings, entry)
            if entry.get("vosk_error"):
                log.warning("Vosk failed on this sentence: %s", entry["vosk_error"])
            # Noise is shown too when Whisper made words of it: a name taken
            # for noise must be seen. Its doubt (no_speech) goes with it.
            if entry["reason"] == "satellite_busy":
                # Not transcribed, so no words to show; but a sentence lost
                # to a satellite stuck "responding" must be seen.
                log.info("ignored    satellite_busy     (a %.1f s sentence; satellite %s)", entry["audio_s"], gate.describe())
            shown = entry["reason"] != "satellite_busy" and (entry["reason"] != "noise" or entry.get("text"))
            if settings.journal_all and not (shown or entry.get("accepted")) and entry["reason"] != "satellite_busy":
                log.info("sound      %-18s %.1f s, peak %.2f; Whisper: %r (no_speech %s); Vosk: %s",
                         entry["reason"], entry["audio_s"], float(np.max(np.abs(u.audio))) if u.audio.size else 0.0,
                         entry.get("text", ""), entry.get("no_speech", "?"), entry.get("vosk", "nothing"))
            if shown or entry.get("accepted"):
                label = ("MUSIC" if entry.get("sent") else "WOULD LISTEN (music)") if entry.get("music") else \
                    "SENT" if entry.get("sent") else ("WOULD SEND" if entry["accepted"] else
                                                          ("WOULD ACT " if entry["reason"] == "smart_would_act" else "ignored   "))
                doubt = f"  (no_speech {entry['no_speech']}, logprob {entry['logprob']})" if entry["reason"] == "noise" else ""
                vosk = " (name heard by Vosk only)" if entry.get("vosk_only") else ""
                log.info("%s %-18s %s%s%s%s", label,
                         entry["reason"], entry.get("text", ""), vosk,
                         sent_summary(entry) if entry.get("sent") and not entry.get("music") else "", doubt)
            if time.monotonic() - last_prune > 86400:
                prune(settings)
                last_prune = time.monotonic()

    threading.Thread(target=worker, daemon=True).start()
    away = False
    closed = False
    deaf = False
    capturing = False
    def mic_back() -> None:
        # The satellite read the old source too: it starts again on the new one.
        import subprocess
        for unit in settings.restart_with_mic:
            subprocess.run(["systemctl", "--user", "restart", unit], timeout=30, check=False)
            print(f"Microphone back: {unit} restarted", flush=True)

    for frame in frames(settings.source, mic_back, ferme=(lambda: ordres.muet) if ordres is not None else None):
        if ecoute_abandonnee.is_set():
            # Arrêt ou sourdine : la phrase qui s'enregistrait est jetée.
            ecoute_abandonnee.clear()
            segmenter.reset()
            vad.reset()
        # Igor is speaking: its own voice is not a sentence.
        if voice.speaking():
            if signaux is not None:
                signaux.entend(False)
            if not deaf:
                segmenter.reset()
                vad.reset()
                log.info("Ear closed: Igor speaks")
            deaf = True
            # 0.96.0 : sauf pour lui couper la parole (route directe, réglage du cœur, écho annulé).
            # Lot « la maison qui écoute » : sinon, les mots d'arrêt seuls ([igor] mots_arret), sans mettre Igor en pause.
            if (coupure is not None and en_reponse[0] and (direct.site.couper_parole or settings.stop_words)
                    and coupure.active):
                coupure.guet.feed(frame, vad(frame))
            continue
        if deaf:
            vad.reset()
            if coupure is not None:
                coupure.guet.reset()
        deaf = False
        # « C'est quoi cette chanson ? » : l'extrait n'est pas une phrase ; Whisper et le
        # détecteur de voix ne le voient pas, puis repartent de zéro.
        if capture.feed(frame):
            capturing = True
            if signaux is not None:
                signaux.entend(False)
            continue
        if capturing:
            capturing = False
            segmenter.reset()
            vad.reset()
        # [media] when_media = "closed": nothing at all is heard while a
        # television or radio makes sound, not even the name. Except while
        # Igor waits for an answer: its own voice has just played.
        if settings.when_media == "closed" and media_sounding(unknown=False) and not listener.waiting():
            if not closed:
                segmenter.reset()
                vad.reset()
                log.info("A television or radio is sounding: not listening")
            closed = True
            if signaux is not None:
                signaux.entend(False)
            continue
        if closed:
            log.info("Quiet again: listening")
        closed = False
        if not home():
            if not away:
                segmenter.reset()
                vad.reset()
                log.info("Nobody home: not listening")
            away = True
            if signaux is not None:
                signaux.entend(False)
            continue
        if away:
            log.info("Someone home: listening")
        away = False
        dropped = segmenter.too_short
        utterance = segmenter.push(frame, vad(frame))
        if signaux is not None:
            # Une voix pendant qu'Igor attend un ordre (après son nom, sa question, en discussion) : la pupille du mur.
            signaux.entend(segmenter.in_speech and (listener.waiting() or listener.en_discussion()))
        # Keep the voice detector fresh: cleared after each sentence and
        # every few seconds of silence (vad.FRESH_AFTER_S).
        if utterance is not None:
            vad.reset()
        elif not segmenter.in_speech:
            vad.quiet()
        if settings.journal_all and segmenter.too_short != dropped:
            log.info("sound      too short          %d ms of voice: not speech (250 ms needed)", segmenter.too_short_ms)
        if utterance is not None:
            try:
                utterances.put_nowait(utterance)
            except queue.Full:
                log.warning("Transcription behind; one sentence skipped")


def bench(settings: Settings, seconds: float) -> None:
    from .audio import frames
    from .stt import Transcriber
    from .vad import Vad

    print(f"Loading the model ({settings.model}, {settings.device})…", flush=True)
    t0 = time.monotonic()
    stt = Transcriber(settings.model, settings.device, settings.language, settings.cpu_threads, settings.hotwords,
                      settings.beam_size, settings.stt_server)
    print(f"Ready on {stt.device} (beam {stt.beam_size}) in {time.monotonic() - t0:.1f}s")
    print(f"Speak now: recording {seconds:.0f}s from {settings.source}…", flush=True)
    vad, chunks, probs = Vad(), [], []
    for frame in frames(settings.source):
        chunks.append(frame)
        probs.append(vad(frame))
        if len(chunks) * 512 >= seconds * 16000:
            break
    audio = np.concatenate(chunks)
    print(f"Level: peak {np.abs(audio).max():.2f}; voice in {sum(p >= 0.5 for p in probs) * 32 / 1000:.1f}s of {seconds:.0f}s")
    heard = stt(audio)
    print(f"Transcribed in {heard.seconds:.2f}s on {stt.device}: {heard.text!r}")
    print(f"(no_speech {heard.no_speech:.2f}, logprob {heard.logprob:.2f})")
    spotter = make_spotter(settings)
    if spotter is not None:
        t0 = time.monotonic()
        spot = spotter(audio)
        found = " ".join(spot.names) or "no name"
        alone = " (alone)" if spot.alone else ""
        print(f"Vosk in {time.monotonic() - t0:.2f}s: {found}{alone}, {spot.others} other word(s)")


def sound(settings: Settings, seconds: float) -> None:
    """What the speakers' watch sees, every half second, to set quiet_db."""
    from .speakers import Speakers

    speakers = Speakers(settings.sink, settings.quiet_db, settings.sound_hold, source=settings.watch_source)
    speakers.start()
    print(f"Watching {speakers.monitor} for {seconds:.0f}s; sound above {settings.quiet_db:.0f} dB counts as playing.")
    end = time.monotonic() + seconds
    time.sleep(1)
    while time.monotonic() < end:
        level = "silence" if speakers.level == float("-inf") else f"{speakers.level:6.1f} dB"
        state = "SOUND" if speakers.sounding(unknown=False) else "quiet"
        print(f"  {level:>10}  mute={speakers.muted}  volume={speakers.volume}%  -> {state}", flush=True)
        time.sleep(0.5)


def report(settings: Settings) -> None:
    path = settings.log_file
    entries = [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()] if path.exists() else []
    if not entries:
        print("Nothing noted yet.")
        return
    reasons = Counter(e["reason"] for e in entries)
    # A sentence dropped before transcription (satellite busy) has no time.
    stt = [e["stt_s"] for e in entries if "stt_s" in e] or [0.0]
    print(f"{len(entries)} sentences since {entries[0]['time']}; transcription {np.mean(stt):.2f}s on average, {max(stt):.2f}s at worst")
    for reason, count in reasons.most_common():
        print(f"  {reason:14} {count}")
    print("\nFor Igor:")
    for e in entries:
        if e["accepted"]:
            sent = f"  -> heard {e.get('voxtral', '')!r}, answered {e.get('answer') or e.get('error', '')!r}" if e.get("sent") else ""
            print(f"  {e['time']}  [{e['reason']}]  {e.get('text', '')}{sent}")


EAR_LISTEN = "igor_ear_listen"
EAR_SENSOR = "sensor.igor_ear"


def wall_button(settings: Settings, say, listener) -> None:
    """The wall's « parler » button (Igor's `nives.listen`): this ear says
    « Je vous écoute » and takes the next sentence through its own
    microphone, the one that hears the room. The wall knows this ear is here
    by `sensor.igor_ear`, sent every minute."""
    import json

    from . import ha
    from .machine import post

    def beat() -> None:
        while True:
            try:
                post(settings.ha_url, settings.ha_token, EAR_SENSOR,
                     {"state": "on", "attributes": {"friendly_name": "Igor ear", "icon": "mdi:ear-hearing",
                                                    "satellite": settings.satellite}})
            except Exception as err:  # noqa: BLE001 - the wall then uses the satellite
                log.debug("igor-ear sensor not sent: %s", err)
            time.sleep(60)

    threading.Thread(target=beat, daemon=True).start()

    def answer(data: dict) -> None:
        discussion = data.get("discussion") is True
        defaut = "Je vous écoute, on discute" if discussion else "Je vous écoute"
        message = str(data.get("message") or defaut).strip()
        try:
            say(message)
        except Exception as err:  # noqa: BLE001 - it listens all the same
            log.info("Could not say %r: %s", message, err)
        if discussion:
            # Le mode discussion : plus de nom à dire, jusqu'à ce qu'Igor comprenne qu'on conclut, ou 2 min de silence.
            listener.start_discussion()
        else:
            listener.listen_now(max(settings.followup_seconds, 8.0) + 2.0)

    delay = 5
    while True:
        try:
            conn = ha.connect(settings.ha_url, settings.ha_token)
            conn.send(json.dumps({"id": 1, "type": "subscribe_events", "event_type": EAR_LISTEN}))
            log.info("Listening to the wall's « parler » button (%s)", EAR_LISTEN)
            delay = 5
            for raw in conn:
                msg = json.loads(raw)
                if msg.get("type") != "event":
                    continue
                data = (msg.get("event") or {}).get("data") or {}
                if data.get("satellite") and data.get("satellite") != settings.satellite:
                    continue
                threading.Thread(target=answer, args=(data,), daemon=True).start()
        except Exception as err:  # noqa: BLE001
            log.warning("The wall's button: Home Assistant unreachable (%s); retrying in %ss", err, delay)
        time.sleep(delay)
        delay = min(delay * 2, 120)


def screen(settings: Settings, check: bool = False) -> int:
    from .screen import Screen, ScreenSettings, read_keyboard

    s = ScreenSettings(output=settings.screen_output, here=settings.screen_here, pc=settings.screen_pc,
                       bus=settings.screen_bus, keyboard=settings.screen_keyboard,
                       pc_entity=settings.screen_pc_entity)
    from .guard import Guard

    guard = Guard(settings.screen_key_entity, settings.screen_alarm_entity, settings.screen_camera,
                  settings.ha_url, settings.ha_token)
    sc = Screen(s, settings.ha_url, settings.ha_token, guard=guard if guard.enabled else None)
    if check:
        print(f"Guard:      key {guard.key_entity or '—'}, alarm {guard.alarm_entity or '—'}, camera {guard.camera or '—'}")
        print(f"Output:     {s.output}")
        print(f"DDC bus:    {sc.bus if sc.bus is not None else 'NOT FOUND (is the monitor plugged in, DDC/CI on?)'}")
        print(f"Inputs:     here 0x{s.here:02x}, PC 0x{s.pc:02x}")
        print(f"Keyboard:   {'here' if read_keyboard(s.keyboard) else 'not here'} ({s.keyboard or 'any USB keyboard'})")
        print(f"Home Assistant: {'yes' if settings.ha_url and settings.ha_token else 'NO ([home_assistant] url and token)'}")
        if sc.bus is not None:
            import subprocess

            r = subprocess.run(["ddcutil", "--bus", str(sc.bus), "getvcp", "60"], capture_output=True, text=True)
            print("Monitor:    " + ((r.stdout or r.stderr).strip() or "no answer"))
        return 0
    sc.serve()
    return 0


def sound_controls(settings: Settings, check: bool = False) -> int:
    from .sound import Sound, SoundSettings

    s = SoundSettings(volume_entity=settings.sound_volume_entity, bluetooth_entity=settings.sound_bluetooth_entity,
                      pair_entity=settings.sound_pair_entity, disconnect_entity=settings.sound_disconnect_entity,
                      device_entity=settings.sound_device_entity, loopback_source=settings.sound_loopback_source,
                      pair_seconds=settings.sound_pair_seconds, poll=settings.sound_poll,
                      adaptateur_casques=settings.sound_adaptateur_casques)
    so = Sound(s, settings.ha_url, settings.ha_token)
    if check:
        stream = so.stream()
        print(f"Loopback:   {'sink input %s' % stream['index'] if stream else 'NOT FOUND (pactl list short modules)'}")
        print(f"Volume:     {so.read_volume() if stream else '—'} %")
        powered = so.read_powered()
        print(f"Bluetooth:  {'on' if powered else 'off' if powered is False else 'NO CONTROLLER (bluetoothctl show)'}")
        print(f"Connected:  {', '.join(name for _, name in so.connected_audio()) or 'aucun'}")
        print(f"Entities:   {s.volume_entity}, {s.bluetooth_entity}, {s.pair_entity}, {s.disconnect_entity}, {s.device_entity}")
        print(f"Home Assistant: {'yes' if settings.ha_url and settings.ha_token else 'NO ([home_assistant] url and token)'}")
        return 0
    from . import sound_api

    sound_api.start(so, settings.son_api_listen, settings.son_api_token_file, settings.son_api_allow)
    so.serve()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="igor-ear", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("run")
    b = sub.add_parser("bench")
    b.add_argument("--seconds", type=float, default=5)
    b.add_argument("--device", choices=["auto", "cuda", "cpu"])
    sub.add_parser("report")
    so = sub.add_parser("sound", help="watch the speakers' level, to set [media] quiet_db")
    so.add_argument("--seconds", type=float, default=15)
    c = sub.add_parser("check")
    c.add_argument("text")
    sc = sub.add_parser("screen", help="the desk screen shared with a PC (started by the kiosk session)")
    sc.add_argument("--check", action="store_true", help="show what the screen service sees, change nothing")
    sn = sub.add_parser("son", help="the television's volume and Bluetooth, from Home Assistant ([sound])")
    sn.add_argument("--check", action="store_true", help="show what the sound service sees, change nothing")
    av = sub.add_parser("apprendre-voix", help="apprendre votre voix (empreinte gardée sur cette machine seulement)")
    av.add_argument("--phrases", type=int, default=15)
    sub.add_parser("effacer-voix", help="oublier la voix apprise")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
    # faster-whisper announces every clip it processes; only its problems matter here.
    logging.getLogger("faster_whisper").setLevel(logging.WARNING)
    logging.getLogger("websockets").setLevel(logging.WARNING)
    try:
        settings = load()
    except ValueError as err:  # tomllib.TOMLDecodeError
        print(f"Error in {CONFIG}: {err}\n"
              "Check that every value is on one line, between double quotes, and closed.", file=sys.stderr)
        return 2
    if args.command == "run":
        if not CONFIG.exists():
            log.warning("No %s; using defaults", CONFIG)
        run(settings)
    elif args.command == "bench":
        if args.device:
            settings.device = args.device
        bench(settings, args.seconds)
    elif args.command == "sound":
        sound(settings, args.seconds)
    elif args.command == "report":
        report(settings)
    elif args.command == "screen":
        return screen(settings, args.check)
    elif args.command == "son":
        return sound_controls(settings, args.check)
    elif args.command == "apprendre-voix":
        from .voix_cli import apprendre_voix
        return apprendre_voix(settings, max(5, min(50, args.phrases)))
    elif args.command == "effacer-voix":
        from .voix_cli import effacer_voix
        return effacer_voix(settings)
    elif args.command == "check":
        d = Addressing(extra_targets=settings.extra_targets, names=settings.names).decide(args.text)
        print(f"{'WOULD SEND' if d.accepted else 'ignored'} ({d.reason})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

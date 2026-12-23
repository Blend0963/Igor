"""Le chemin direct : l'oreille parle au cœur d'Igor sans passer par Home Assistant.

L'oreille envoie le TEXTE déjà transcrit par Whisper (jamais le son) par une route signée d'appareil
(`POST /site/app/igor/ask`), demande la voix (`/igor/tts`) et la joue ici, sur la machine du son. La clé et la
signature sont celles du mur (`igor_mur`, le même appairage : `python3 -m igor_mur appairer`), avec un appareil
de rôle `oreille` côté site. Réglage : `[igor] route = "direct"` (`"home_assistant"` par défaut : rien ne change).
"""
from __future__ import annotations

import json
import logging
import os
import signal
import subprocess
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Callable

from .voix_volume import avec_volume, lire_volume_igor
from igor_mur.client import Site, SiteErreur, hote_valide
from igor_mur.signature import Cle

log = logging.getLogger("igor-ear")

# Lit un MP3 sur l'entrée standard (ffmpeg) vers la sortie par défaut de la machine du son.
# Un court silence est ajouté à la fin : le lecteur qui se ferme ne mange jamais le dernier mot.
DEFAULT_PLAYER = ["ffplay", "-nodisp", "-autoexit", "-loglevel", "error", "-af", "apad=pad_dur=0.2", "-i", "-"]


class DirectError(Exception):
    """Le chemin direct a échoué (réseau, 5xx, refus) : l'appelant retombe sur Home Assistant."""


def site_from(url: str, state_dir: str, make_site=Site) -> Site:
    """Le site d'Igor et la clé de cet appareil, lus dans le dossier de l'appairage (`etat.json`, `cle.pem`)."""
    host = hote_valide(url.strip().removeprefix("https://").rstrip("/"))
    folder = Path(state_dir).expanduser()
    state = json.loads((folder / "etat.json").read_text())
    site = make_site(host)
    site.cle = Cle.lire(folder / "cle.pem")
    site.device_id = state["deviceId"]
    return site


def play_mp3(command: list[str], audio: bytes, run=subprocess.run, timeout: float = 120,
             volume: Callable[[], int] = lire_volume_igor) -> None:
    """Joue le son et attend la fin : la machine n'écoute pas pendant que sa propre voix sort."""
    command = avec_volume(command, volume())
    done = run(command, input=audio, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=timeout)
    if done.returncode != 0:
        raise DirectError(f"le lecteur a échoué ({done.returncode}) : {(done.stderr or b'').decode(errors='replace')[:200]}")


class Direct:
    def __init__(self, site: Site, player: list[str] | None = None, play: Callable[[bytes], None] | None = None,
                 popen=subprocess.Popen, volume: Callable[[], int] = lire_volume_igor, delai: float = 120):
        self.site = site
        self._player, self._popen, self._volume, self._delai = player or DEFAULT_PLAYER, popen, volume, delai
        self._play = play or self._jouer
        self._warned = False
        # 0.96.0 : couper la parole (coupure.py). Le lecteur en cours peut être suspendu, repris ou arrêté ; en pause,
        # la phrase suivante attend ; coupée, le reste de la réponse n'est plus dit (jusqu'à `nouvelle_reponse`).
        self._proc = None
        self._lecture = threading.Event()
        self._lecture.set()
        self._coupe = False
        # 0.96.0 : la voix de chaque phrase est demandée dès qu'elle arrive, une à la fois et dans l'ordre (la
        # synthèse de la maison tourne sur peu de cœurs), pendant que la précédente se dit.
        self._voix = ThreadPoolExecutor(max_workers=1, thread_name_prefix="igor-voix")
        self._prets: dict[str, Future] = {}
        self._verrou = threading.Lock()
        # 0.103.0 : appelé juste avant que le son d'une phrase sorte (signaux.py, l'œil du mur).
        self.quand_dit: Callable[[], None] | None = None

    def listening(self) -> None:
        """Le mur passe en écoute (en arrière-plan : les mots n'attendent pas)."""
        def call() -> None:
            try:
                self.site.ecoute()
            except Exception as err:  # noqa: BLE001 - un affichage seulement
                if not self._warned:
                    self._warned = True
                    log.info("Le mur n'est pas prévenu de l'écoute (%s)", err)
        threading.Thread(target=call, daemon=True).start()

    def entendu(self, waiting: bool) -> None:
        """L'oreille attend (True) ou n'attend plus (False). Seul True passe le mur en écoute : la fin d'une écoute
        (× sur le mur, un mot d'arrêt, la sourdine) ne doit pas rouvrir la zone (retours du 21 décembre 2026)."""
        if waiting:
            self.listening()

    def ask(self, text: str, extra: dict | None = None) -> str:
        """La réponse d'Igor à la phrase entendue ; DirectError si le cœur ne répond pas. `extra` : `locuteur`, `sans_nom`."""
        try:
            return self.site.demander(text, extra=extra) if extra else self.site.demander(text)
        except SiteErreur as err:
            raise DirectError(f"{err} (statut {err.statut})") from err

    def ask_flux(self, text: str, au_fil: Callable[[str], None], extra: dict | None = None) -> str:
        """0.96.0 : la réponse au fil de l'écriture (`au_fil` pour chaque morceau) ; DirectError si le cœur ne répond pas."""
        try:
            return self.site.demander_flux(text, au_fil, extra=extra) if extra else self.site.demander_flux(text, au_fil)
        except SiteErreur as err:
            raise DirectError(f"{err} (statut {err.statut})") from err

    def prepare(self, text: str) -> None:
        """Demande déjà la voix de cette phrase (elle sera dite après celles d'avant)."""
        with self._verrou:
            if self._coupe or text in self._prets:
                return
            if len(self._prets) >= 20:  # des phrases jamais dites (une voix en panne) : on oublie les plus vieilles
                self._prets.pop(next(iter(self._prets)))
            self._prets[text] = self._voix.submit(self.site.voix, text)

    def say(self, text: str) -> None:
        """Dit le texte avec la voix du cœur, ici."""
        with self._verrou:
            pret = self._prets.pop(text, None)
            if self._coupe:
                return
        debut = time.monotonic()
        try:
            audio = pret.result() if pret is not None else self.site.voix(text)
        except Exception as premier:  # noqa: BLE001 - une synthèse ratée est redemandée une fois : sa phrase ne se perd pas
            if self._coupe:
                return
            log.info("La voix d'une phrase a manqué (%s) : redemandée", premier)
            try:
                audio = self.site.voix(text)
            except SiteErreur as err:
                raise DirectError(f"voix : {err} (statut {err.statut})") from err
        attente = time.monotonic() - debut
        if attente >= 1.0:  # la synthèse est plus lente que la parole : un trou s'entend entre deux phrases
            log.info("Voix attendue %.1f s avant une phrase", attente)
        # En pause (quelqu'un parle) : la phrase attend la décision (30 s au plus, puis elle est dite).
        self._lecture.wait(30)
        if self._coupe:
            return
        if self.quand_dit is not None:
            self.quand_dit()
        self._play(audio)

    def _jouer(self, audio: bytes) -> None:
        """Joue le MP3 dans un lecteur que l'on peut suspendre (SIGSTOP), reprendre (SIGCONT) ou arrêter."""
        command = avec_volume(self._player, self._volume())
        proc = self._popen(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        with self._verrou:
            self._proc = proc
            coupe = self._coupe
        try:
            if coupe:
                proc.terminate()
            _, err = proc.communicate(input=audio, timeout=self._delai)
        except subprocess.TimeoutExpired:
            proc.kill()
            raise DirectError("le lecteur ne finit pas")
        finally:
            with self._verrou:
                self._proc = None
        if proc.returncode != 0 and not self._coupe:
            raise DirectError(f"le lecteur a échoué ({proc.returncode}) : {(err or b'').decode(errors='replace')[:200]}")

    def _signal(self, sig) -> None:
        proc = self._proc
        if proc is not None and proc.poll() is None:
            try:
                proc.send_signal(sig)
            except (OSError, ProcessLookupError):
                pass

    def pause(self) -> None:
        """Quelqu'un parle : la voix s'arrête là où elle en est."""
        with self._verrou:
            self._lecture.clear()
            self._signal(signal.SIGSTOP)

    def reprendre(self) -> None:
        """Ce n'était pas pour Igor : la voix reprend."""
        with self._verrou:
            self._signal(signal.SIGCONT)
            self._lecture.set()

    def couper(self) -> None:
        """Igor se tait : la phrase en cours s'arrête, le reste de la réponse n'est pas dit."""
        with self._verrou:
            self._coupe = True
            for pret in self._prets.values():
                pret.cancel()
            self._prets.clear()
            proc = self._proc
            self._signal(signal.SIGCONT)
            if proc is not None and proc.poll() is None:
                proc.terminate()
            self._lecture.set()

    def nouvelle_reponse(self) -> None:
        """Une nouvelle réponse commence : elle est dite en entier, sauf nouvelle coupure."""
        with self._verrou:
            self._coupe = False
            self._lecture.set()


def act_direct(direct: Direct, audio, transcribe: Callable, speak: Callable[[str], None], fallback: Callable,
               clock: Callable[[], float] = time.monotonic, diction: Callable[[], object] | None = None,
               extra: dict | None = None):
    """Une phrase pour Igor par le chemin direct. `transcribe(audio)` : le texte (Whisper, ici) ; `speak(texte)` : la dit ;
    `fallback(audio)` : le chemin de Home Assistant, pris pour CETTE phrase si le direct échoue avant la réponse
    (réseau, 5xx, refus, rien entendu). Une fois la réponse reçue, on ne redemande rien (une action ne se fait pas deux fois)."""
    from .listener import Outcome

    started = clock()
    if diction is not None:
        return _act_direct_flux(direct, audio, transcribe, fallback, clock, diction(), started, extra)
    try:
        text = str(getattr(transcribe(audio), "text", "") or "").strip()
        if not text:
            raise DirectError("rien transcrit")
        answer = direct.ask(text, extra=extra) if extra else direct.ask(text)
    except Exception as err:  # noqa: BLE001 - la phrase n'est pas perdue : Home Assistant la prend
        log.warning("Direct route failed (%s); this sentence goes through Home Assistant", err)
        return fallback(audio)
    log.info("Igor answered in %.1f s (direct: transcription here, then Igor)", clock() - started)
    error = ""
    if answer.strip():
        try:
            speak(answer)
        except Exception as err:  # noqa: BLE001
            error = f"voice: {err}"
    # Une question d'Igor se termine par « ? » : la réponse suivante se prend sans le nom.
    return Outcome(text, answer, None, answer.rstrip().endswith("?"), error)


def _act_direct_flux(direct: Direct, audio, transcribe: Callable, fallback: Callable, clock: Callable[[], float],
                     vive, started: float, extra: dict | None = None):
    """0.96.0 : la réponse est dite pendant qu'elle s'écrit (`vive` : speech.Diction). Une coupure AVANT le moindre
    texte repasse par Home Assistant ; après, jamais (l'ordre est peut-être déjà fait : on ne le redemande pas)."""
    from .listener import Outcome

    text = ""
    try:
        text = str(getattr(transcribe(audio), "text", "") or "").strip()
        if not text:
            raise DirectError("rien transcrit")
        answer = direct.ask_flux(text, vive.push, extra=extra) if extra else direct.ask_flux(text, vive.push)
    except Exception as err:  # noqa: BLE001
        if not vive.started:
            log.warning("Direct route failed (%s); this sentence goes through Home Assistant", err)
            return fallback(audio)
        log.warning("Direct route cut after Igor began to speak (%s)", err)
        vive.finish("")
        return Outcome(text, getattr(vive, "written", ""), None, False, f"direct: {err}")
    log.info("Igor finished in %.1f s (direct, said while written)", clock() - started)
    errors = vive.finish(answer)
    return Outcome(text, answer, None, answer.rstrip().endswith("?"), f"voice: {errors[0]}" if errors else "")

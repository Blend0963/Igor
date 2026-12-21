"""Qui parle ? L'empreinte de la voix (lot « la maison qui écoute », croquis 169).

Facultatif : il faut `sherpa-onnx` (requirements-voix.txt) et le modèle ResNet34 de WeSpeaker
(`wespeaker_en_voxceleb_resnet34_LM.onnx`, sur le processeur). Sans eux, ou sans voix apprise, l'oreille marche
exactement comme avant et aucune note ne part.

- `python -m igor_ear apprendre-voix` : 15 phrases dites en direct, sans « Igor » ; on garde seulement leurs empreintes
  (des listes de nombres), jamais le son, dans le dossier de l'oreille (fichier lisible par elle seule).
  Rien ne quitte cette machine.
- `python -m igor_ear effacer-voix` : l'empreinte est effacée ; toute voix redevient inconnue.
- À l'écoute : la note d'une phrase est la moyenne des 3 meilleures ressemblances (cosinus) avec les phrases apprises.
  Elle est calculée à côté de Whisper (Noteur) et part avec la demande (`locuteur: {score, modele: "resnet34"}`).
  Mesuré sur la vraie machine : le propriétaire 0,45 à 0,61, d'autres voix 0,30 à 0,33.
"""
from __future__ import annotations

import logging
import os
import threading
import urllib.request
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Callable, Iterable

import numpy as np

log = logging.getLogger("igor-ear")

RATE = 16000
MODELE = "resnet34"
MODELE_FICHIER = "wespeaker_en_voxceleb_resnet34_LM.onnx"
MODELE_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/" + MODELE_FICHIER
N_PHRASES = 15
MEILLEURES = 3
APPRENDRE_MIN_S = 0.8   # une phrase d'apprentissage dure au moins ceci
NOTER_MIN_S = 0.5       # plus court, la note ne veut rien dire
NOTER_MAX_S = 10.0      # au-delà, seule la fin est notée (le calcul reste court)
EN_COURS_MAX = 2


def _sherpa():
    try:
        import sherpa_onnx  # noqa: PLC0415 - dépendance facultative
    except Exception:  # noqa: BLE001
        return None
    return sherpa_onnx


def _normer(v) -> np.ndarray:
    v = np.asarray(v, dtype=np.float32).ravel()
    n = float(np.linalg.norm(v))
    return v / n if n > 0 else v


def note(empreintes: np.ndarray, vecteur: np.ndarray) -> float:
    """La moyenne des `MEILLEURES` plus grandes ressemblances (vecteurs déjà normés)."""
    sims = np.sort(np.asarray(empreintes) @ _normer(vecteur))[::-1]
    return float(sims[:MEILLEURES].mean())


class Empreinte:
    def __init__(self, dossier: Path, modele: Path | None = None, calcul: Callable[[np.ndarray], np.ndarray] | None = None,
                 threads: int = 1) -> None:
        self.dossier = Path(dossier).expanduser()
        self.fichier = self.dossier / f"empreintes-{MODELE}.npy"
        self.modele = Path(modele).expanduser() if modele else None
        self._calcul, self._threads = calcul, threads
        self._extracteur = None
        self._refs: np.ndarray | None = None
        self._lu: float | None = None
        self._verrou = threading.Lock()

    # --- le modèle -------------------------------------------------------------

    def disponible(self) -> bool:
        """Le calcul est possible (sherpa-onnx installé et le modèle présent)."""
        if self._calcul is not None:
            return True
        return _sherpa() is not None and self.modele is not None and self.modele.is_file()

    def _vecteur_brut(self, audio: np.ndarray) -> np.ndarray:
        if self._calcul is not None:
            return self._calcul(audio)
        with self._verrou:
            if self._extracteur is None:
                sherpa = _sherpa()
                if sherpa is None or self.modele is None or not self.modele.is_file():
                    raise RuntimeError("sherpa-onnx ou le modèle manque")
                self._extracteur = sherpa.SpeakerEmbeddingExtractor(sherpa.SpeakerEmbeddingExtractorConfig(
                    model=str(self.modele), num_threads=self._threads))
            ex = self._extracteur
            flux = ex.create_stream()
            flux.accept_waveform(sample_rate=RATE, waveform=np.asarray(audio, dtype=np.float32))
            flux.input_finished()
            return np.array(ex.compute(flux))

    def vecteur(self, audio: np.ndarray) -> np.ndarray:
        return _normer(self._vecteur_brut(audio))

    # --- la voix apprise ---------------------------------------------------------

    def apprise(self) -> bool:
        return self.fichier.is_file()

    def _references(self) -> np.ndarray | None:
        try:
            lu = self.fichier.stat().st_mtime
        except OSError:
            self._refs, self._lu = None, None
            return None
        if self._refs is None or lu != self._lu:
            refs = np.load(self.fichier)
            self._refs, self._lu = (refs if refs.ndim == 2 and len(refs) else None), lu
        return self._refs

    def score(self, audio: np.ndarray) -> float | None:
        refs = self._references()
        if refs is None:
            return None
        return note(refs, self.vecteur(audio))

    def apprendre(self, phrases: Iterable[np.ndarray], n: int = N_PHRASES, dire: Callable[[str], None] = print) -> int:
        """Retient les `n` premières phrases assez longues ; rend leur nombre (0 : rien de gardé, interrompu)."""
        vecteurs = []
        for audio in phrases:
            if len(audio) < APPRENDRE_MIN_S * RATE:
                dire(f"  phrase trop courte ({len(audio) / RATE:.1f} s), ignorée")
                continue
            vecteurs.append(self.vecteur(audio))
            dire(f"  phrase {len(vecteurs)}/{n} retenue ({len(audio) / RATE:.1f} s)")
            if len(vecteurs) >= n:
                break
        if len(vecteurs) < n:
            return 0
        self.dossier.mkdir(parents=True, exist_ok=True)
        os.chmod(self.dossier, 0o700)
        provisoire = self.fichier.with_suffix(".tmp")
        fd = os.open(provisoire, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as f:
            np.save(f, np.array(vecteurs, dtype=np.float32))
        os.chmod(provisoire, 0o600)
        os.replace(provisoire, self.fichier)
        return len(vecteurs)

    def effacer(self) -> bool:
        try:
            self.fichier.unlink()
        except FileNotFoundError:
            return False
        self._refs = self._lu = None
        return True


class Noteur:
    """Note les phrases à côté du chemin chaud : `noteur(audio)` rend un Future (la note) ou None (pas de voix
    apprise, calcul impossible, son trop court, ou déjà deux notes en cours)."""

    def __init__(self, empreinte: Empreinte) -> None:
        self.empreinte = empreinte
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="igor-locuteur")
        self._en_cours: list[Future] = []
        self._absent_dit = False

    def __call__(self, audio: np.ndarray) -> Future | None:
        if len(audio) < NOTER_MIN_S * RATE or not self.empreinte.apprise():
            return None
        if not self.empreinte.disponible():
            if not self._absent_dit:
                self._absent_dit = True
                log.info("Speaker score off: sherpa-onnx or the model %s is missing", MODELE_FICHIER)
            return None
        self._en_cours = [f for f in self._en_cours if not f.done()]
        if len(self._en_cours) >= EN_COURS_MAX:
            return None
        f = self._pool.submit(self.empreinte.score, audio[-int(NOTER_MAX_S * RATE):])
        self._en_cours.append(f)
        return f


def telecharger_modele(chemin: Path, dire: Callable[[str], None] = print, ouvrir=urllib.request.urlopen) -> None:
    """Télécharge le modèle public (GitHub de sherpa-onnx) une fois ; rien n'est envoyé."""
    chemin = Path(chemin).expanduser()
    if chemin.is_file() and chemin.stat().st_size > 0:
        return
    chemin.parent.mkdir(parents=True, exist_ok=True)
    dire(f"Téléchargement du modèle {MODELE_FICHIER} (une fois)…")
    provisoire = chemin.with_suffix(".part")
    with ouvrir(MODELE_URL, timeout=120) as r, open(provisoire, "wb") as f:
        while bloc := r.read(1 << 16):
            f.write(bloc)
    os.replace(provisoire, chemin)


def phrases_du_micro(source: str, frames=None) -> Iterable[np.ndarray]:
    """Les phrases dites au micro, découpées comme à l'écoute (détecteur de voix et segmenteur de l'oreille)."""
    from .audio import frames as lire
    from .segmenter import Segmenter
    from .vad import Vad

    vad, seg = Vad(), Segmenter()
    for trame in (frames or lire)(source):
        u = seg.push(trame, vad(trame))
        if u is not None:
            vad.reset()
            yield u.audio

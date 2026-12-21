"""0.96.0 : couper la parole à Igor.

Pendant qu'Igor dit une réponse par la route directe, le micro reste ouvert (l'annulation d'écho de la carte son
retire sa propre voix). Dès qu'une voix dure environ 0,3 s, Igor se met en pause ; la phrase est prise jusqu'au
silence, transcrite, puis :

- « Tais-toi », « stop », « chut »… (la même liste que le cœur, llm/silence.ts) : Igor se tait pour de bon et le mur
  ferme sa réponse ;
- une demande pour Igor (son nom, l'avis du juge, ou une phrase qui a l'air d'une demande) : le reste de la réponse
  est abandonné et la phrase part comme une nouvelle demande, sans le nom ;
- rien d'entendu, sa propre voix revenue, ou une phrase pour quelqu'un d'autre : Igor reprend où il en était.

Deux fausses alertes (rien, ou sa propre voix) dans une même réponse : l'écho passe, la coupure s'éteint jusqu'à la
réponse suivante. Réglage : « Couper la parole à Igor » dans les réglages du cœur (en-tête X-Igor-Couper-Parole).
"""
from __future__ import annotations

import difflib
import logging
import re
import threading
import unicodedata
from collections import deque
from typing import Callable

import numpy as np

from .arret import mot_d_arret

log = logging.getLogger("igor-ear")

TAIRE, DEMANDE, REPRENDRE = "taire", "demande", "reprendre"
FAUSSES = {"vide", "sa_voix"}

FRAME, RATE = 512, 16000

# La même liste que le cœur (server/…/llm/silence.ts) : la phrase ENTIÈRE demande le silence.
_POLITESSES = re.compile(r"\b(igor|dis|ecoute|ecoutez|hey|he|eh|ok|okay|bon|allez|s il te plait|s il vous plait|stp|svp|"
                         r"maintenant|merci|un peu|deja|c est bon)\b")
_SILENCES = {
    "tais toi", "taisez vous", "chut", "stop", "silence", "ca suffit", "tu peux te taire", "vous pouvez vous taire",
    "arrete de parler", "arretez de parler", "ferme la", "la ferme", "laisse tomber", "laissez tomber", "tais toi stop",
    "stop stop", "chut chut",
}


def _plier(texte: str) -> str:
    t = unicodedata.normalize("NFD", texte.lower())
    t = "".join(ch for ch in t if not unicodedata.combining(ch))
    t = re.sub(r"['’\-]", " ", t)
    t = re.sub(r"[^a-z ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def _coeur(texte: str) -> str:
    """La phrase pliée, sans les politesses (« Igor », « écoute », « s'il te plaît »…)."""
    return re.sub(r"\s+", " ", _POLITESSES.sub(" ", _plier(texte or ""))).strip()


def demande_de_silence(texte: str) -> bool:
    return bool(_plier(texte or "")) and _coeur(texte) in _SILENCES


# 0.96.1 : pendant qu'Igor parle, « arrête » seul le fait taire aussi, et Whisper écrit souvent « tais-toi » de
# travers (« t'es toi », « tait toi ») : une phrase de deux mots au plus qui ressemble à 80 % à l'une d'elles suffit.
_SILENCES_EN_PAROLE = _SILENCES | {"arrete", "arretez", "arrete toi", "arretez vous", "arrete ca", "arretez ca",
                                   "t es toi", "tes toi", "tait toi", "taie toi", "tu es toi"}
RESSEMBLANCE = 0.8


def silence_en_parole(texte: str) -> bool:
    """Vrai pour une demande de silence dite pendant qu'Igor parle (plus tolérant que `demande_de_silence`)."""
    if demande_de_silence(texte):
        return True
    reste = _coeur(texte)
    if not reste:
        return False
    if reste in _SILENCES_EN_PAROLE:
        return True
    return len(reste.split()) <= 2 and any(difflib.SequenceMatcher(None, reste, s).ratio() >= RESSEMBLANCE
                                           for s in _SILENCES_EN_PAROLE)


def trancher(texte: str, sa_voix: Callable[[str], bool], nomme: Callable[[str], bool],
             juge: Callable[[str], bool | None] | None, ressemble: Callable[[str], bool]) -> tuple[str, str]:
    """(ce qu'on fait, pourquoi) de la phrase entendue pendant qu'Igor parle."""
    if not _plier(texte or ""):
        return REPRENDRE, "vide"
    # Un « tais-toi » net gagne toujours ; la forme tolérante (« arrête », « t'es toi ») seulement si ce n'est pas
    # l'écho de sa propre voix : Igor qui dit « arrête » ne se fait jamais taire lui-même (relecture 0.96.1).
    if demande_de_silence(texte):
        return TAIRE, "silence"
    if sa_voix(texte):
        return REPRENDRE, "sa_voix"
    # Lot « la maison qui écoute » : « merci », « c'est bon »… pendant qu'Igor parle le font taire aussi.
    if silence_en_parole(texte) or mot_d_arret(texte, en_parole=True):
        return TAIRE, "silence"
    if nomme(texte):
        return DEMANDE, "nom"
    if juge is not None:
        try:
            avis = juge(texte)
        except Exception:  # noqa: BLE001 - sans juge, la règle simple
            avis = None
        if avis is not None:
            return (DEMANDE, "juge") if avis else (REPRENDRE, "pas_pour_igor")
    return (DEMANDE, "demande") if ressemble(texte) else (REPRENDRE, "pas_pour_igor")


def trancher_arret(texte: str, sa_voix: Callable[[str], bool]) -> tuple[str, str]:
    """Le réglage « Couper la parole » est éteint : seuls les mots d'arrêt comptent pendant qu'Igor parle ; toute
    autre phrase le laisse continuer (il n'a pas été mis en pause)."""
    if not _plier(texte or ""):
        return REPRENDRE, "vide"
    if demande_de_silence(texte):
        return TAIRE, "silence"
    if sa_voix(texte):
        return REPRENDRE, "sa_voix"
    if silence_en_parole(texte) or mot_d_arret(texte, en_parole=True):
        return TAIRE, "silence"
    return REPRENDRE, "pas_pour_igor"


class Guet:
    """Écoute pendant qu'Igor parle. `pause()` dès qu'une voix dure (`debut` trames voisées sur les `fenetre`
    dernières), puis `pris(audio)` quand la phrase finit (`fin_ms` de silence) ou atteint `max_s`. Rien d'autre
    n'est pris avant `libre()` (la décision est prise ailleurs)."""

    def __init__(self, pause: Callable[[], None], pris: Callable[[np.ndarray], None], debut: int = 10,
                 fenetre: int = 15, seuil: float = 0.5, seuil_fin: float = 0.35, fin_ms: int = 700,
                 max_s: float = 12.0, preroll_ms: int = 700) -> None:
        ms = FRAME * 1000 / RATE
        self.pause, self.pris = pause, pris
        self.debut, self.seuil, self.seuil_fin = debut, seuil, seuil_fin
        self.fin = max(1, round(fin_ms / ms))
        self.max = max(1, round(max_s * 1000 / ms))
        self._fenetre: deque[bool] = deque(maxlen=fenetre)
        self._preroll: deque[np.ndarray] = deque(maxlen=max(1, round(preroll_ms / ms)))
        self._etat = "guet"
        self._trames: list[np.ndarray] = []
        self._silence = 0

    def reset(self) -> None:
        self._etat, self._trames, self._silence = "guet", [], 0
        self._fenetre.clear()
        self._preroll.clear()

    def libre(self) -> None:
        """La décision est prise : on guette de nouveau."""
        self.reset()

    def feed(self, frame: np.ndarray, prob: float) -> None:
        if self._etat == "attente":
            return
        if self._etat == "guet":
            self._preroll.append(frame)
            self._fenetre.append(prob >= self.seuil)
            if sum(self._fenetre) >= self.debut:
                self._etat, self._trames, self._silence = "prise", list(self._preroll), 0
                self._preroll.clear()
                self.pause()
            return
        self._trames.append(frame)
        self._silence = 0 if prob >= self.seuil_fin else self._silence + 1
        if self._silence >= self.fin or len(self._trames) >= self.max:
            audio = np.concatenate(self._trames).astype(np.float32)
            self._etat, self._trames = "attente", []
            self.pris(audio)


class Coupure:
    """Ce que l'on fait de la phrase prise. `lecteur` : reprendre() et couper() (direct.Direct) ;
    `transcrire(audio)` → texte ; `decider(texte)` → (TAIRE|DEMANDE|REPRENDRE, raison) ; `taire()` prévient le mur ;
    `redemander(audio)` fait de la phrase une nouvelle demande pour Igor."""

    def __init__(self, lecteur, transcrire: Callable[[np.ndarray], str], decider: Callable[[str], tuple[str, str]],
                 taire: Callable[[], None], redemander: Callable[[np.ndarray], None], fausses_max: int = 2,
                 complet: Callable[[], bool] = lambda: True,
                 arret_seul: Callable[[str], tuple[str, str]] | None = None) -> None:
        self.lecteur, self.transcrire, self.decider = lecteur, transcrire, decider
        self.taire, self.redemander, self.fausses_max = taire, redemander, fausses_max
        # Lot « la maison qui écoute » : `complet()` faux (réglage « Couper la parole » éteint), Igor n'est jamais mis
        # en pause et seuls les mots d'arrêt comptent (`arret_seul`, par défaut trancher_arret sans écho connu).
        self.complet = complet
        self.arret_seul = arret_seul or (lambda t: trancher_arret(t, sa_voix=lambda x: False))
        self._fausses = 0
        self.guet = Guet(self._pause, self._en_fond) if hasattr(lecteur, "pause") else None

    def _pause(self) -> None:
        if self.complet():
            self.lecteur.pause()

    @property
    def active(self) -> bool:
        return self._fausses < self.fausses_max

    def nouvelle_reponse(self) -> None:
        self._fausses = 0
        if self.guet is not None:
            self.guet.reset()

    def _en_fond(self, audio: np.ndarray) -> None:
        threading.Thread(target=self._puis_libre, args=(audio,), daemon=True, name="igor-coupure").start()

    def _puis_libre(self, audio: np.ndarray) -> None:
        try:
            self.trancher(audio)
        finally:
            if self.guet is not None:
                self.guet.libre()

    def trancher(self, audio: np.ndarray) -> str:
        try:
            texte = str(self.transcrire(audio) or "").strip()
            verdict, raison = self.decider(texte) if self.complet() else self.arret_seul(texte)
        except Exception as err:  # noqa: BLE001 - dans le doute, Igor reprend
            log.warning("Interruption not understood (%s): Igor goes on", err)
            verdict, raison, texte = REPRENDRE, "erreur", ""
        if verdict == REPRENDRE:
            if raison in FAUSSES:
                self._fausses += 1
                if not self.active:
                    log.warning("Igor heard itself %d times: no more pauses for this answer (is the echo cancelled?)",
                                self._fausses)
            # Une phrase qui ne lui est pas adressée (la conversation de la pièce) n'est jamais écrite : sa longueur seulement.
            log.info("Interrupted (%s): Igor goes on; heard %d characters", raison, len(texte or ""))
            self.lecteur.reprendre()
            return verdict
        self.lecteur.couper()
        if verdict == TAIRE:
            log.info("Interrupted: « tais-toi », Igor stops; heard %r", texte)
            try:
                self.taire()
            except Exception as err:  # noqa: BLE001 - le mur seulement
                log.info("The wall was not told (%s)", err)
        else:
            log.info("Interrupted (%s): a new request replaces the answer; heard %r", raison, texte)
            self.redemander(audio)
        return verdict

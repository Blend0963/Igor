"""Igor répond à voix haute, quand la question a été posée à voix haute.

La surcouche redonne au service la réponse qu'elle vient d'afficher ; il en fait des phrases à dire, demande leur son au
site (la route du téléphone, `/site/app/igor/tts`) et les joue l'une après l'autre, la suivante étant préparée pendant que
l'on entend la précédente. Le son n'est jamais écrit sur le disque : il passe en mémoire à `pw-play`, lancé par des
arguments fixes, dans l'enfermement du service. Rien n'est gardé ni journalisé.
Écran verrouillé, il se tait : une réponse peut être personnelle.
"""
import os
import re
import subprocess
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

from .texte import texte_net

TEXTE_LU_MAX = 6000         # ce que l'on accepte de la prise
A_DIRE_MAX = 1800           # ce que l'on dit (deux minutes environ) ; le reste se lit
PREMIERE_MAX = 200          # le premier morceau est court : la voix part plus vite
MORCEAU_MAX = 500           # la borne du site est à 600
MORCEAU_DUREE_S = 90        # un morceau ne joue pas plus longtemps (sans sortie son, pw-play attendrait sans fin)
SUITE = "La suite est à l'écran."
LECTEUR = "pw-play"


def texte_a_dire(texte) -> str:
    """La réponse écrite, sans ce qui ne se dit pas : code, adresses, marques de mise en forme, pictogrammes."""
    t = texte_net(texte, TEXTE_LU_MAX)
    t = re.sub(r"```.*?(```|\Z)", "\n", t, flags=re.S)
    t = re.sub(r"!?\[([^\]\n]{0,300})\]\([^)\s]{0,2000}\)", r"\1", t)
    t = re.sub(r"\bhttps?://\S+", "", t)
    lignes = []
    for ligne in t.split("\n"):
        ligne = re.sub(r"^\s*(#{1,6}\s+|>\s?|[-*+•]\s+)+", "", ligne)
        if re.fullmatch(r"[\s|:_*=-]*", ligne):
            continue                                    # une ligne vide, un trait, le trait d'un tableau
        ligne = re.sub(r"\s*\|\s*", ", ", ligne.strip().strip("|").strip())
        ligne = re.sub(r"[*`~]+|(?<!\w)_+|_+(?!\w)", "", ligne)
        ligne = "".join(c for c in ligne if c == "°" or unicodedata.category(c) not in ("So", "Cf", "Cs", "Co") and c not in "\ufe0f\u20e3")
        ligne = re.sub(r"\s+", " ", ligne).strip()
        if ligne:
            lignes.append(ligne if ligne[-1] in ".!?:;,…" else ligne + ".")
    return " ".join(lignes)


def morceaux(texte: str) -> list[str]:
    """Le texte à dire, découpé aux fins de phrases ; une phrase trop longue l'est aux espaces."""
    faits, courant, total = [], "", 0
    for phrase in re.split(r"(?<=[.!?…])\s+", texte):
        while phrase:
            maxi = PREMIERE_MAX if not faits else MORCEAU_MAX
            if len(phrase) > MORCEAU_MAX:
                coupe = phrase.rfind(" ", 0, MORCEAU_MAX)
                coupe = coupe if coupe > 0 else MORCEAU_MAX
                bout, phrase = phrase[:coupe], phrase[coupe:].strip()
            else:
                bout, phrase = phrase, ""
            if total + len(bout) > A_DIRE_MAX:
                return [m for m in [*faits, courant] if m] + [SUITE]
            total += len(bout)
            if courant and len(courant) + 1 + len(bout) > maxi:
                faits.append(courant)
                courant = bout
            else:
                courant = f"{courant} {bout}".strip()
    return [m for m in [*faits, courant] if m]


def jouer(son: bytes, arret: threading.Event, lancer=subprocess.Popen, duree: float = MORCEAU_DUREE_S) -> bool:
    """Joue un son MP3 jusqu'au bout ; faux s'il n'a pas pu l'être. `arret` le coupe aussitôt."""
    fd = os.memfd_create("igor-voix", os.MFD_CLOEXEC)
    try:
        with os.fdopen(os.dup(fd), "wb") as f:
            f.write(son)
        p = lancer([LECTEUR, "--media-role", "Communication", "--", f"/proc/self/fd/{fd}"], pass_fds=(fd,),
                   stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        return False
    finally:
        os.close(fd)
    fin = time.monotonic() + duree
    while p.poll() is None:
        if arret.wait(0.05) or time.monotonic() > fin:
            p.kill()
            p.wait()
            return arret.is_set()
    return p.returncode == 0


class Parole:
    """Une seule voix à la fois : une nouvelle réponse fait taire la précédente."""

    def __init__(self, synthese, muet, jouer=jouer, guet_s: float = 1.0):
        self._synthese = synthese       # (texte) -> son ; lève si le site refuse
        self._muet = muet               # () -> vrai si l'écran est verrouillé (ou la session en veille)
        self._jouer = jouer
        self._guet_s = guet_s
        self._verrou = threading.Lock()
        self._tour = threading.Lock()
        self._arret = threading.Event()

    def taire(self) -> None:
        with self._verrou:
            self._arret.set()

    def reserver(self) -> threading.Event:
        """Le tour de parole commence : la voix d'avant se tait, et un `taire` reçu dès maintenant arrêtera celle-ci."""
        with self._verrou:
            self._arret.set()
            self._arret = threading.Event()
            return self._arret

    @staticmethod
    def _attendre(travail, arret):
        """Le son demandé, ou None si l'on fait taire Igor avant qu'il arrive."""
        while not travail.done():
            if arret.wait(0.05):
                return None
        return travail.result()

    def dire(self, texte, debut=lambda: None, arret=None) -> str:
        """« dit », « coupe » (fait taire, ou écran verrouillé), « rien » (rien à dire) ou « son » (pas de sortie son)."""
        arret = arret or self.reserver()
        with self._tour:                # la voix d'avant, coupée, a fini de se taire
            if arret.is_set() or self._muet():
                return "coupe"
            liste = morceaux(texte_a_dire(texte))
            if not liste:
                return "rien"
            threading.Thread(target=self._guetter, args=(arret,), daemon=True, name="igor-voix-guet").start()
            atelier = ThreadPoolExecutor(1, thread_name_prefix="igor-voix")
            try:
                suivant = atelier.submit(self._synthese, liste[0])
                for rang in range(len(liste)):
                    son = self._attendre(suivant, arret)
                    if son is None or arret.is_set():
                        return "coupe"
                    if rang + 1 < len(liste):
                        suivant = atelier.submit(self._synthese, liste[rang + 1])
                    if rang == 0 and debut() is False:
                        return "coupe"          # celui qui a demandé n'écoute plus : personne ne pourrait faire taire Igor
                    if not self._jouer(son, arret):
                        return "son"
                    if arret.is_set():
                        return "coupe"
                return "dit"
            finally:
                arret.set()
                atelier.shutdown(wait=False, cancel_futures=True)

    def _guetter(self, arret: threading.Event) -> None:
        while not arret.wait(self._guet_s):
            if self._muet():
                arret.set()

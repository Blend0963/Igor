"""Le mode discussion entre l'oreille et le cœur (21 décembre 2026, croquis 160).

Toutes les `PAS_S` secondes, l'oreille dit au cœur où en est sa discussion (`POST /site/app/igor/discussion` :
en cours ou non, le silence qui reste, pourquoi la dernière s'est finie) ; le cœur rend l'ordre en attente,
d'Igor (l'outil `mode_discussion`, quand la personne veut bavarder ou conclut) ou du mur (l'appui long sur
« Demander à Igor », « Finir la discussion »). Un ordre du mur se dit (« Je vous écoute, on discute »,
« Très bien ») ; celui d'Igor non : sa réponse le dit déjà. Seulement par le chemin direct (l'appairage du mur,
`[igor] route = "direct"`). Rien d'entendu ne part ici : des booléens et des durées.

Depuis le lot « la maison qui écoute » (21 décembre 2026), la demande est tenue par le cœur jusqu'à 25 s
(`?attendre=25`) : un ordre (`arreter`, `sourdine`, `invite`, voir ordres.py) arrive en moins d'une seconde. Un cœur
d'avant répond aussitôt : l'oreille revient alors au relevé toutes les 2 s.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Callable

log = logging.getLogger("igor-ear")

PAS_S = 2.0
# Lot « la maison qui écoute » : le cœur garde la demande jusqu'à 25 s et répond dès qu'un ordre est en file
# (`arreter`, `sourdine`, `invite` : ordres.py). Un cœur d'avant répond aussitôt : l'oreille attend alors PAS_S.
ATTENDRE_S = 25
REPONSE_VITE_S = 1.0
# Pendant une attente longue, un changement de la discussion (ouverte, finie) part tout de suite, par un rapport court.
VEILLE_S = 0.5
OUVERTURE = "Je vous écoute, on discute"
FERMETURE = "Très bien"


def _ordre_valide(o) -> bool:
    return (isinstance(o, dict) and isinstance(o.get("id"), int) and not isinstance(o.get("id"), bool)
            and isinstance(o.get("actif"), bool) and o.get("source") in ("igor", "mur"))


class RapportDiscussion:
    def __init__(self, site, listener, say: Callable[[str], None], ordres=None, attendre: int = ATTENDRE_S,
                 horloge: Callable[[], float] = time.monotonic) -> None:
        self.site, self.listener, self.say = site, listener, say
        self.ordres, self.attendre, self.horloge = ordres, attendre, horloge
        self.vu = 0
        self._panne = False
        self._verrou = threading.Lock()
        self._rapporte: tuple[bool, str | None] | None = None
        self._pause = PAS_S

    def une_fois(self, attendre: int | None = None) -> bool:
        """Un rapport ; rend False si le cœur n'a pas répondu. `attendre` donné (le rapport court de la veille) : la
        boucle principale n'en tire pas sa pause."""
        principal = attendre is None
        attendre = self.attendre if attendre is None else attendre
        actif, reste, fin = self.listener.etat_discussion()
        self._rapporte = (actif, fin)
        debut = self.horloge()
        try:
            if hasattr(self.site, "ordres_oreille"):
                ordre, neufs = self.site.ordres_oreille(actif, reste, fin, self.vu, attendre=attendre)
            else:
                ordre, neufs = self.site.discussion(actif, reste, fin, self.vu), []
        except Exception as err:  # noqa: BLE001 - le mode discussion attend, rien d'autre ne change
            if not self._panne:
                self._panne = True
                log.info("Discussion mode: the core is not answering (%s)", err)
            if principal:
                self._pause = PAS_S
            return False
        self._panne = False
        with self._verrou:
            if _ordre_valide(ordre) and ordre["id"] > self.vu:
                self.vu = ordre["id"]
                self._appliquer(ordre["actif"], ordre["source"], actif)
            for o in neufs:
                if self.ordres is not None:
                    self.ordres.appliquer(o)
        # Une réponse sans ordre, aussitôt : le cœur ne tient pas l'attente longue (ou ne l'a pas demandée).
        vite = self.horloge() - debut < REPONSE_VITE_S
        if principal:
            self._pause = PAS_S if vite and ordre is None and not neufs else 0
        return True

    def pause_avant_suivant(self) -> float:
        return self._pause

    def rapporter_si_change(self) -> bool:
        """La discussion s'est ouverte ou fermée depuis le dernier rapport : un rapport court, tout de suite."""
        actif, _, fin = self.listener.etat_discussion()
        if self._rapporte is None or self._rapporte == (actif, fin):
            return False
        self.une_fois(attendre=0)
        return True

    def _appliquer(self, ouvrir: bool, source: str, deja: bool) -> None:
        if ouvrir:
            if source == "mur" and not deja:
                self._dire(OUVERTURE)
            self.listener.start_discussion()
            log.info("Discussion mode opened (%s)", "the wall" if source == "mur" else "Igor")
        elif deja:
            self.listener.stop_discussion("mur" if source == "mur" else "voix")
            if source == "mur":
                self._dire(FERMETURE)
            log.info("Discussion mode closed (%s)", "the wall" if source == "mur" else "Igor")

    def _dire(self, texte: str) -> None:
        try:
            self.say(texte)
        except Exception as err:  # noqa: BLE001 - la discussion s'ouvre ou se ferme quand même
            log.info("Could not say %r: %s", texte, err)

    def boucle(self, arret: threading.Event | None = None) -> None:
        arret = arret or threading.Event()
        if self.attendre:
            threading.Thread(target=self._veille, args=(arret,), daemon=True, name="discussion-veille").start()
        while not arret.is_set():
            self.une_fois()
            if self._pause:
                arret.wait(self._pause)

    def _veille(self, arret: threading.Event) -> None:
        while not arret.wait(VEILLE_S):
            try:
                self.rapporter_si_change()
            except Exception as err:  # noqa: BLE001 - la veille ne s'arrête jamais
                log.info("Discussion report failed: %s", err)

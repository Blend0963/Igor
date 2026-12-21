"""Le mode discussion entre l'oreille et le cœur (21 décembre 2026, croquis 160).

Toutes les `PAS_S` secondes, l'oreille dit au cœur où en est sa discussion (`POST /site/app/igor/discussion` :
en cours ou non, le silence qui reste, pourquoi la dernière s'est finie) ; le cœur rend l'ordre en attente,
d'Igor (l'outil `mode_discussion`, quand la personne veut bavarder ou conclut) ou du mur (l'appui long sur
« Demander à Igor », « Finir la discussion »). Un ordre du mur se dit (« Je vous écoute, on discute »,
« Très bien ») ; celui d'Igor non : sa réponse le dit déjà. Seulement par le chemin direct (l'appairage du mur,
`[igor] route = "direct"`). Rien d'entendu ne part ici : des booléens et des durées.
"""
from __future__ import annotations

import logging
import threading
from typing import Callable

log = logging.getLogger("igor-ear")

PAS_S = 2.0
OUVERTURE = "Je vous écoute, on discute"
FERMETURE = "Très bien"


def _ordre_valide(o) -> bool:
    return (isinstance(o, dict) and isinstance(o.get("id"), int) and not isinstance(o.get("id"), bool)
            and isinstance(o.get("actif"), bool) and o.get("source") in ("igor", "mur"))


class RapportDiscussion:
    def __init__(self, site, listener, say: Callable[[str], None]) -> None:
        self.site, self.listener, self.say = site, listener, say
        self.vu = 0
        self._panne = False

    def une_fois(self) -> bool:
        """Un rapport ; rend False si le cœur n'a pas répondu."""
        actif, reste, fin = self.listener.etat_discussion()
        try:
            ordre = self.site.discussion(actif, reste, fin, self.vu)
        except Exception as err:  # noqa: BLE001 - le mode discussion attend, rien d'autre ne change
            if not self._panne:
                self._panne = True
                log.info("Discussion mode: the core is not answering (%s)", err)
            return False
        self._panne = False
        if _ordre_valide(ordre) and ordre["id"] > self.vu:
            self.vu = ordre["id"]
            self._appliquer(ordre["actif"], ordre["source"], actif)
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
        while not arret.is_set():
            self.une_fois()
            arret.wait(PAS_S)

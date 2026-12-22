"""Les deux signaux de l'oreille pour l'œil du mur (croquis 171, planche E).

Le mur n'a pas de micro : il ne sait de la voix que ce que l'oreille lui en dit. Elle dit deux choses vraies, en
booléens, jamais le son ni un niveau : `entend` (une voix est détectée pendant qu'Igor attend un ordre) et `dit`
(la réponse sort des enceintes). Un seul fil les envoie, dans l'ordre et sans retarder l'écoute : seul ce qui a
changé part ; un aller-retour plus rapide que l'envoi ne part pas. Un cœur d'avant (404) ou sans mur (503) met les
signaux au repos dix minutes. Un début perdu n'est pas rejoué (le cœur fait retomber chaque valeur seul) ; une fin
perdue (« je n'entends plus », « je ne parle plus ») est redite, trois fois au plus : sans elle le mur attendrait.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Callable

log = logging.getLogger("igor-ear")

REPOS_S = 600.0
PAUSE_S = 0.25  # 240 envois par minute au plus : le plafond de la route
REDITES = 3


class Signaux:
    def __init__(self, envoyer: Callable[[dict], object], clock: Callable[[], float] = time.monotonic):
        self._envoyer, self._clock = envoyer, clock
        self._voulu = {"entend": False, "dit": False}
        self._envoye = {"entend": False, "dit": False}
        self._verrou = threading.Lock()
        self._change = threading.Event()
        self._repos_jusqua = float("-inf")
        self._prevenu = False
        self._redites = 0

    def entend(self, valeur: bool) -> None:
        self._vouloir("entend", valeur)

    def dit(self, valeur: bool) -> None:
        self._vouloir("dit", valeur)

    def _vouloir(self, nom: str, valeur: bool) -> None:
        valeur = bool(valeur)
        if self._voulu[nom] == valeur:  # le cas de presque chaque trame du micro : rien à faire
            return
        with self._verrou:
            self._voulu[nom] = valeur
        self._change.set()

    def tour(self) -> bool:
        """Envoie ce qui a changé depuis le dernier envoi ; vrai si quelque chose est parti."""
        with self._verrou:
            ecart = {nom: v for nom, v in self._voulu.items() if v != self._envoye[nom]}
            self._envoye.update(ecart)  # réussi ou non : jamais rejoué
        if not ecart or self._clock() < self._repos_jusqua:
            return False
        try:
            self._envoyer(ecart)
            self._redites = 0
            return True
        except Exception as err:  # noqa: BLE001 - un affichage seulement, jamais l'écoute
            if getattr(err, "statut", None) in (404, 503):
                self._repos_jusqua = self._clock() + REPOS_S
            elif self._redites < REDITES and any(v is False for v in ecart.values()):
                # Une fin perdue : à redire au prochain tour (si la valeur voulue n'a pas changé entre-temps).
                self._redites += 1
                with self._verrou:
                    for nom, v in ecart.items():
                        if v is False:
                            self._envoye[nom] = True
                self._change.set()
            if not self._prevenu:
                self._prevenu = True
                log.info("Le mur n'est pas prévenu de la voix (%s)", err)
            return False

    def boucle(self) -> None:
        while True:
            self._change.wait()
            self._change.clear()
            self.tour()
            time.sleep(PAUSE_S)

    def demarrer(self) -> "Signaux":
        threading.Thread(target=self.boucle, daemon=True, name="signaux-voix").start()
        return self

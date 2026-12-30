"""D'une fenêtre d'Igor à l'autre : celle qu'on quitte par sa colonne laisse la place à celle qu'on demande.

Maison, les pages, Explorer et Homelab sont des programmes cloisonnés à part : aucun ne peut montrer la page d'un autre.
Pour qu'un clic dans la colonne change toujours de page au lieu d'ajouter parfois une fenêtre, l'ancienne se ferme dès
que la nouvelle est devant (l'ancienne perd alors le clavier). La nouvelle n'arrive pas : l'ancienne reste.
Sans Qt : cela s'essaie seul. `noter` vient d'un autre fil que `quitter`.
"""
import json
import threading
import time

ATTENTE_S = 10.0        # le temps qu'un moteur web s'ouvre


class Passage:
    def __init__(self, horloge=time.monotonic):
        self._horloge, self._verrou, self._jusqu_a = horloge, threading.Lock(), None

    def noter(self, texte, reponse) -> None:
        """Une demande de la page et la réponse du service. « garder » : une saisie est en cours, la fenêtre reste."""
        try:
            d, r = json.loads(texte), json.loads(reponse)
        except (TypeError, ValueError, RecursionError):
            return
        if not isinstance(d, dict) or not isinstance(r, dict) or d.get("commande") != "ouvrir_page" or r.get("ok") is not True:
            return
        with self._verrou:
            self._jusqu_a = None if d.get("garder") is True else self._horloge() + ATTENTE_S

    def quitter(self) -> bool:
        """La fenêtre n'est plus devant : est-ce la page demandée qui a pris sa place ? Vrai une seule fois."""
        with self._verrou:
            a, self._jusqu_a = self._jusqu_a, None
        return a is not None and self._horloge() <= a

    def changement(self, fenetre, e) -> None:
        """Le `changeEvent` d'une fenêtre de Qt."""
        from PySide6.QtCore import QEvent, QTimer
        if e.type() == QEvent.Type.ActivationChange and not fenetre.isActiveWindow() and self.quitter():
            QTimer.singleShot(0, fenetre.close)

"""Lecture d'un flux SSE (text/event-stream) ligne à ligne (copie de `ear/igor_mur/sse.py`)."""
import json


class Lecteur:
    """Alimenté ligne à ligne ; rend (nom, données) à chaque ligne vide qui clôt un événement.

    Les commentaires (lignes commençant par « : ») ne rendent rien : ils servent de maintien en vie.
    Une donnée qui n'est pas un objet JSON est ignorée.
    """

    def __init__(self):
        self._nom = None
        self._donnees = []

    def lignes(self, ligne: str):
        ligne = ligne.rstrip("\r\n")
        if ligne == "":
            nom, donnees = self._nom, self._donnees
            self._nom, self._donnees = None, []
            if not donnees:
                return
            try:
                valeur = json.loads("\n".join(donnees))
            except ValueError:
                return
            if isinstance(valeur, dict):
                yield (nom or "message", valeur)
            return
        if ligne.startswith(":"):
            return
        champ, _, valeur = ligne.partition(":")
        if valeur.startswith(" "):
            valeur = valeur[1:]
        if champ == "event":
            self._nom = valeur
        elif champ == "data":
            self._donnees.append(valeur)

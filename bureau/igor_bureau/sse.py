"""Lecture d'un flux SSE (text/event-stream) ligne à ligne (copie de `ear/igor_mur/sse.py`)."""
import json

EVENEMENT_MAX = 32 * 1024     # les données d'un événement, en caractères ; au-delà il est ignoré en entier


class Lecteur:
    """Alimenté ligne à ligne ; rend (nom, données) à chaque ligne vide qui clôt un événement.

    Les commentaires (lignes commençant par « : ») ne rendent rien : ils servent de maintien en vie.
    Une donnée qui n'est pas un objet JSON est ignorée. Un événement dont les données dépassent `EVENEMENT_MAX` est
    ignoré en entier, et rien de lui n'est gardé en mémoire au-delà de la borne.
    """

    def __init__(self):
        self._nom = None
        self._donnees = []
        self._taille = 0
        self._trop = False

    def lignes(self, ligne: str):
        ligne = ligne.rstrip("\r\n")
        if ligne == "":
            nom, donnees, trop = self._nom, self._donnees, self._trop
            self._nom, self._donnees, self._taille, self._trop = None, [], 0, False
            if not donnees or trop:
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
            self._nom = valeur[:64]
        elif champ == "data" and not self._trop:
            self._taille += len(valeur) + 1
            if self._taille > EVENEMENT_MAX:
                self._trop, self._donnees = True, []
            else:
                self._donnees.append(valeur)

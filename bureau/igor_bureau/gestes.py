"""Les gestes qu'une fenêtre cloisonnée (« Conversations ») ne peut pas faire elle-même et que la SURCOUCHE fait pour
elle, au grand jour : ouvrir le choix d'un fichier, ouvrir le micro pour dicter.

La fenêtre n'a ni micro, ni dossier personnel, et ce service non plus : il n'ouvre jamais le micro et ne voit pas vos
fichiers. Il pose un MOT de sa liste fermée et un jeton dans le fichier d'état ; la surcouche, qui a sa propre liste,
fait le geste (le micro avec son témoin à l'écran, trente secondes au plus ; le choix d'un fichier dans une fenêtre du
système) et rend le résultat par la prise entière, que la fenêtre n'a pas. Un seul geste à la fois. Écran verrouillé :
aucun, et celui en cours est abandonné. L'hôte de la fenêtre n'accepte ces
demandes que juste après un vrai clic ou une vraie touche. Limite, dite franchement : une page prise pourrait détourner un
de vos clics pour DEMANDER une dictée ; elle serait visible à l'écran, et bornée.
"""
import re
import secrets
import threading
import time

GENRES = {"joindre": 300, "dicter": 80}         # et combien de secondes on l'attend
JETON = re.compile(r"\A[0-9a-f]{32}\Z")
PAS_S = 0.25
ECART_S = 1                                     # entre deux gestes : une page prise ne les enchaîne pas


class Gestes:
    def __init__(self, ecrire, verrouille, horloge=time.monotonic, mur=time.time):
        self._ecrire, self._verrouille = ecrire, verrouille       # () -> None : récrit le fichier d'état ; () -> vrai si l'écran est fermé
        self._horloge, self._mur = horloge, mur
        self._verrou = threading.Lock()
        self._attendu = None            # {"genre", "jeton", "fini": Event, "rendu"}
        self._pas_avant = None
        self.pose = None                # ce que lit la surcouche : {"genre", "jeton", "a"}

    def _poser(self, genre: str, jeton: str) -> None:
        self.pose = {"genre": genre, "jeton": jeton, "a": int(self._mur() * 1000)}
        self._ecrire()

    def demander(self, genre: str) -> dict:
        """Demande le geste et attend : ce que la surcouche a rendu, ou `{"ok": False, "erreur": …}`."""
        if self._verrouille():
            return {"ok": False, "erreur": "verrouille"}
        with self._verrou:
            maintenant = self._horloge()
            if self._attendu is not None or (self._pas_avant is not None and 0 <= self._pas_avant - maintenant <= ECART_S):
                return {"ok": False, "erreur": "occupe"}
            a = self._attendu = {"genre": genre, "jeton": secrets.token_hex(16), "fini": threading.Event(), "rendu": None}
        try:
            self._poser(genre, a["jeton"])
            fin = self._horloge() + GENRES[genre]
            while not a["fini"].wait(PAS_S):
                if self._verrouille():
                    return {"ok": False, "erreur": "verrouille"}
                if self._horloge() >= fin:
                    return {"ok": False, "erreur": "annule"}
            return a["rendu"]
        finally:
            with self._verrou:
                self._attendu = None
                self._pas_avant = self._horloge() + ECART_S
            self.pose = None
            self._ecrire()

    def finir(self, genre: str) -> bool:
        """La fenêtre a fini (elle ne dicte plus) : dit à la surcouche, qui rendra ce qu'elle a."""
        with self._verrou:
            a = self._attendu
        if a is None or a["genre"] != genre:
            return False
        self._poser(genre + "_fin", a["jeton"])
        return True

    def attend(self, genre: str, jeton) -> bool:
        with self._verrou:
            a = self._attendu
            return a is not None and a["genre"] == genre and isinstance(jeton, str) and secrets.compare_digest(a["jeton"].encode(), jeton.encode("utf-8", "replace"))

    def rendre(self, genre: str, jeton, rendu: dict) -> bool:
        if not self.attend(genre, jeton):
            return False
        with self._verrou:
            a = self._attendu
            if a is None or a["fini"].is_set():
                return False
            a["rendu"] = rendu
            a["fini"].set()
        return True

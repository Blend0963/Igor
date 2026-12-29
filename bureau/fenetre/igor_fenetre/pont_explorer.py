"""Le pont de la fenêtre « Explorer » (sans Qt : tout ici s'essaie seul) : sa liste fermée de commandes, celles que le
service sert sur sa prise réservée (igor_bureau/explorer.py), et le petit relais vers la porte de Mapbox.

La réponse d'`explorer_carte` porte `adresse`, l'adresse du site d'Igor : l'hôte seul s'en sert (en-tête `Referer`, que
la restriction du jeton public demande) ; la page ne la reçoit pas.
"""
import json
import re
import socket
import threading

from .pont import ABSENT, Pont, _NOMBRE

_COURT = lambda v: isinstance(v, str) and len(v) <= 120           # noqa: E731
_LIEU = {"lat": _NOMBRE, "lon": _NOMBRE}
COMMANDES = {
    "explorer_carte": {}, "explorer_position": {}, "explorer_reperes": {},
    "explorer_chercher": {"q": _COURT, **_LIEU},
    "explorer_autour": {"famille": lambda v: isinstance(v, str) and len(v) <= 12, "rayon": _NOMBRE, **_LIEU},
    "explorer_fiche": {"id": _COURT},
    "explorer_trajet": {"nom": _COURT, **_LIEU},
    "explorer_telephone": {"nom": _COURT, "mode": lambda v: v in ("car", "transit", "pedestrian", "bicycle"), **_LIEU},
}
ADRESSE = re.compile(r"\Ahttps://[a-z0-9.-]{1,253}/\Z")
CONNEXIONS_MAX = 24


class PontExplorer(Pont):
    commandes = COMMANDES

    def __init__(self, prise: str, adresse, **kw):
        """`adresse(url)` : l'hôte retient l'adresse du site pour l'en-tête `Referer`."""
        super().__init__(prise, **kw)
        self._adresse = adresse

    def demander(self, texte) -> str:
        return sans_adresse(super().demander(texte), self._adresse)


def sans_adresse(reponse: str, retenir) -> str:
    """La réponse sans l'adresse du site, que `retenir(url)` garde pour l'en-tête `Referer`."""
    try:
        d = json.loads(reponse)
    except ValueError:
        return ABSENT
    if "adresse" in d and "token" in d:
        a = d.pop("adresse")
        if isinstance(a, str) and ADRESSE.match(a):
            retenir(a)
        return json.dumps(d, ensure_ascii=False, separators=(",", ":"))
    return reponse


def _tuyau(de, vers) -> None:
    try:
        while (morceau := de.recv(65536)):
            vers.sendall(morceau)
    except OSError:
        pass
    for s, sens in ((vers, socket.SHUT_WR), (de, socket.SHUT_RD)):
        try:
            s.shutdown(sens)
        except OSError:
            pass


class Mandataire:
    """Sur la boucle locale DE LA CLOISON (la fenêtre y est seule) : chaque connexion du moteur web va, telle quelle, à la
    porte du service. Il ne choisit rien : c'est la porte, hors de la cloison, qui trie."""

    def __init__(self, porte: str):
        self._porte = porte
        self._places = threading.BoundedSemaphore(CONNEXIONS_MAX)
        self._serveur = socket.create_server(("127.0.0.1", 0), backlog=CONNEXIONS_MAX)
        self.port = self._serveur.getsockname()[1]
        threading.Thread(target=self._accepter, daemon=True).start()

    def _accepter(self) -> None:
        while True:
            try:
                c, _ = self._serveur.accept()
            except OSError:
                return
            if not self._places.acquire(blocking=False):
                c.close()
                continue
            threading.Thread(target=self._relier, args=(c,), daemon=True).start()

    def _relier(self, c) -> None:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            s.connect(self._porte)
            retour = threading.Thread(target=_tuyau, args=(s, c), daemon=True)
            retour.start()
            _tuyau(c, s)
            retour.join()
        except OSError:
            pass
        finally:
            s.close()
            c.close()
            self._places.release()

    def fermer(self) -> None:
        self._serveur.close()

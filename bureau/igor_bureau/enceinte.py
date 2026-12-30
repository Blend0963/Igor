"""Le PC, enceinte de la maison : la logique, sans lecteur ni réseau (essayée seule, voir tests/test_enceinte.py).

La même que dans la voiture (EnceinteVoiture.kt et SonRepris.kt) : le cœur d'Igor donne des ordres (`GET …/enceinte/ordres`), le son
(`GET …/enceinte/flux/:id/:octet`), et demande qu'on lui dise ce qui joue vraiment (`POST …/enceinte/etat`).
Une coupure ne s'entend pas : le lecteur joue sa réserve, et ce qui n'a pas pu être dit l'est à la réouverture du flux.
Le lecteur lui-même (mpv) est dans enceinte_mpv.py.
"""
import math
import re
import threading
from http.client import HTTPException as http_casse

from .client import Refuse, Silence, SiteErreur

ID = re.compile(r"\A[a-z0-9]{1,12}-[0-9]{1,9}\Z")
ATTENTE_MAX_S = 5.0
ESSAIS_MAX = 120        # sans recevoir un octet : dix minutes environ, plus que la réserve
MORCEAU = 32 * 1024


class SonPerdu(Exception):
    """Le morceau n'est plus là, ou le site ne le donne plus."""


class Arrete(Exception):
    """Ce morceau n'est plus voulu : la lecture s'interrompt."""


def _id(v):
    return v if isinstance(v, str) and ID.match(v) else None


def _gain(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return min(1.0, max(0.0, float(v)))


def lire_ordre(o):
    """Un ordre du cœur, réduit à un tuple ; None : rien de connu."""
    if not isinstance(o, dict):
        return None
    t = o.get("t")
    if t == "jouer":
        i = _id(o.get("id"))
        return ("jouer", i, o.get("auto") is True, o.get("suite") is True) if i else None
    if t in ("pause", "lecture", "stop"):
        return (t,)
    if t == "volume":
        v = _gain(o.get("v"))
        return None if v is None else ("volume", v)
    if t == "relie":
        return ("relie", o.get("oui") is True)
    if t == "reprise":
        ids = o.get("ids") if isinstance(o.get("ids"), list) else []
        v = _gain(o.get("volume"))
        return ("reprise", tuple(i for i in ids if _id(i))[:2], o.get("lecture") is True, 1.0 if v is None else v, o.get("relie") is True)
    return None


class Enceinte:
    """Les ordres du cœur vers la platine, ce qu'elle joue vraiment vers le cœur (`dit`). Tout s'appelle d'un même fil.

    La platine : `ids` (celui qui joue d'abord), `lance`, `finie`, `position()` en ms, `remplace(id, lance)`,
    `enfile(id)` (à la place de ce qui attendait), `lancer()`, `pause()`, `vide()`, `volume(0..1)`."""

    def __init__(self, platine, dit):
        self._p, self._dit = platine, dit
        self.relie = False
        self._attendu = None       # chargé sans partir seul : le cœur attend « prêt », puis dit « lecture »
        self._charges = set()

    def ordre(self, o) -> None:
        genre = o[0]
        if genre == "jouer":
            if o[3] and self._p.ids:
                self._p.enfile(o[1])
            else:
                self._neuf(o[1], o[2])
        elif genre == "pause":
            if self._p.lance:
                self._p.pause()
        elif genre == "lecture":
            self._attendu = None
            if self._p.ids and not self._p.lance:
                self._p.lancer()
        elif genre == "stop":
            self._vide()
        elif genre == "volume":
            self._p.volume(o[1])
        elif genre == "relie":
            self.relie = o[1]
        elif genre == "reprise":
            self._reprise(*o[1:])

    def _neuf(self, i, auto) -> None:
        self._charges.clear()
        self._attendu = None if auto else i
        self._p.remplace(i, auto)

    def _vide(self) -> None:
        self._attendu = None
        self._charges.clear()
        self._p.vide()

    def _reprise(self, ids, lecture, volume, relie) -> None:
        p = self._p
        self.relie = relie
        p.volume(volume)
        ici = p.ids[0] if p.ids else None
        if not ids:
            # Le cœur a oublié (redémarré, coupure longue) : le morceau en cours finit, il n'est pas arraché. Mais relié à
            # Music Assistant, il sait ce qu'il dit : la musique est arrêtée, ou elle joue ailleurs.
            if ici and (relie or not p.lance or p.finie):
                self._vide()
            return
        if ici not in ids:
            self._neuf(ids[0], lecture)
            return
        rang = ids.index(ici)
        if rang > 0:                                   # le suivant a commencé pendant la coupure
            self._dit(ici, "joue", p.position())
        for i in list(p.ids):
            if i in self._charges and i in ids:
                self._dit(i, "charge", None)
        suivant = next((i for i in ids[rang + 1:] if i not in p.ids), None)
        if suivant:
            p.enfile(suivant)
        if p.finie and len(p.ids) == 1:
            self._dit(ici, "fin", None)
        elif p.lance and not lecture:
            self._dit(ici, "reprise", p.position())
        elif not p.lance and lecture and self._attendu is None:
            self._dit(ici, "pause", p.position())
        else:
            self._dit(ici, "position", p.position())

    # --- ce que dit la platine ---

    def pret(self, i) -> None:
        if i == self._attendu:
            self._dit(i, "pret", None)

    def debute(self, i) -> None:
        self._dit(i, "joue", 0)

    def charge(self, i) -> None:
        if i in self._p.ids and i not in self._charges:
            self._charges.add(i)
            self._dit(i, "charge", None)

    def en_pause(self) -> None:
        if self._p.ids and self._attendu is None:
            self._dit(self._p.ids[0], "pause", self._p.position())

    def repart(self) -> None:
        if self._p.ids:
            self._dit(self._p.ids[0], "reprise", self._p.position())

    def fini(self) -> None:
        if self._p.ids:
            self._dit(self._p.ids[-1], "fin", None)

    def erreur(self, i) -> None:
        self._dit(i, "erreur", None)

    def ou_en_est(self) -> None:
        if self._p.ids and self._p.lance and not self._p.finie:
            self._dit(self._p.ids[0], "position", self._p.position())


class SonRepris:
    """Le son d'un morceau, lu d'un trait : une coupure rouvre la lecture à l'octet où elle s'était arrêtée.

    `ouvre(octet)` rend une réponse à lire (`read1`, `close`) ou lève `SiteErreur` : 429, 5xx et réseau absent se redemandent,
    tout autre refus perd le morceau. Une réponse cassée est une coupure, jamais une fin."""

    def __init__(self, ouvre, arret=None, attends=None):
        self._ouvre, self._arret = ouvre, arret or threading.Event()
        self._attends = attends or self._arret.wait
        self._octet, self._echecs, self._flux = 0, 0, None

    def lire(self) -> bytes:
        """Un bout de son ; `b""` : le morceau est lu en entier."""
        while True:
            if self._arret.is_set():
                raise Arrete()
            try:
                if self._flux is None:
                    self._flux = self._ouvre(self._octet)
                d = self._flux.read1(MORCEAU)
                if not d and getattr(self._flux, "length", None):
                    raise OSError("réponse plus courte qu'annoncée")
            except Refuse as e:
                raise SonPerdu() from e
            except (SiteErreur, Silence, OSError, ValueError, http_casse) as e:
                self.fermer()
                statut = getattr(e, "statut", 0) if isinstance(e, SiteErreur) else 0
                if 200 < statut < 500 and statut != 429:
                    raise SonPerdu() from e
                self._echecs += 1
                if self._echecs > ESSAIS_MAX:
                    raise SonPerdu() from e
                self._attends(min(0.5 * 2 ** min(self._echecs - 1, 4), ATTENTE_MAX_S))
                continue
            if d:
                self._octet += len(d)
                self._echecs = 0
            return d

    def fermer(self) -> None:
        flux, self._flux = self._flux, None
        if flux is not None:
            try:
                flux.close()
            except OSError:
                pass

"""Le PC, enceinte de la maison : la même logique que dans la voiture (enceinte.py), sans lecteur ni réseau."""
import io
import threading

import pytest

from igor_bureau import enceinte as E
from igor_bureau.client import SiteErreur
from igor_bureau.enceinte import Enceinte, SonPerdu, SonRepris, lire_ordre


class Platine:
    def __init__(self):
        self.ids, self.lance, self.finie, self.pos, self.gestes = [], False, False, 1200, []

    def position(self):
        return self.pos

    def remplace(self, i, lance):
        self.ids, self.lance, self.finie = [i], lance, False
        self.gestes.append(("remplace", i, lance))

    def enfile(self, i):
        self.ids = self.ids[:1] + [i]
        self.gestes.append(("enfile", i))

    def lancer(self):
        self.lance = True
        self.gestes.append(("lancer",))

    def pause(self):
        self.lance = False
        self.gestes.append(("pause",))

    def vide(self):
        self.ids, self.lance = [], False
        self.gestes.append(("vide",))

    def volume(self, v):
        self.gestes.append(("volume", v))


@pytest.fixture
def e():
    p, dits = Platine(), []
    x = Enceinte(p, lambda i, quoi, ms=None: dits.append((i, quoi, ms)))
    x.p, x.dits = p, dits
    return x


def o(**c):
    return lire_ordre(c)


def reprise(ids=(), lecture=True, volume=0.5):
    return o(t="reprise", ids=list(ids), lecture=lecture, ms=0, volume=volume, relie=True)


def test_lire_ordre_n_admet_que_le_contrat():
    assert o(t="jouer", id="abc-1", auto=True, suite=False) == ("jouer", "abc-1", True, False)
    assert o(t="jouer", id="abc-1") == ("jouer", "abc-1", False, False)
    for faux in ("../x", "abc", "ABC-1", "abc-1\n", 4, None):
        assert o(t="jouer", id=faux, auto=True) is None
    assert o(t="jouer", id="a-1", auto="true") == ("jouer", "a-1", False, False)
    assert o(t="volume", v=7) == ("volume", 1.0)
    assert o(t="volume", v=float("nan")) is None and o(t="volume", v="1") is None and o(t="volume", v=True) is None
    assert o(t="relie", oui=True) == ("relie", True)
    assert o(t="reprise", ids=["a-1", "!", "a-2", "a-3"], lecture=True) == ("reprise", ("a-1", "a-2"), True, 1.0, False)
    assert o(t="autre") is None and lire_ordre([]) is None


def test_un_morceau_qui_part_seul_puis_le_suivant(e):
    e.ordre(o(t="jouer", id="a-1", auto=True, suite=False))
    e.pret("a-1")
    e.debute("a-1")
    e.charge("a-1")
    e.charge("a-1")
    e.ordre(o(t="jouer", id="a-2", auto=True, suite=True))
    assert e.p.gestes == [("remplace", "a-1", True), ("enfile", "a-2")]
    assert e.dits == [("a-1", "joue", 0), ("a-1", "charge", None)]


def test_un_morceau_qui_attend_lecture(e):
    e.ordre(o(t="jouer", id="a-1", auto=False, suite=False))
    e.en_pause()
    e.pret("a-1")
    e.ordre(o(t="lecture"))
    assert e.dits == [("a-1", "pret", None)]
    assert e.p.gestes[-1] == ("lancer",)


def test_pause_reprise_et_arret(e):
    e.ordre(o(t="jouer", id="a-1", auto=True, suite=False))
    e.ordre(o(t="pause"))
    e.ordre(o(t="pause"))
    e.en_pause()
    e.ordre(o(t="lecture"))
    e.repart()
    e.ordre(o(t="stop"))
    e.en_pause()
    assert e.p.gestes == [("remplace", "a-1", True), ("pause",), ("lancer",), ("vide",)]
    assert e.dits == [("a-1", "pause", 1200), ("a-1", "reprise", 1200)]


def test_suite_sans_morceau_en_main_part_comme_un_neuf(e):
    e.ordre(o(t="jouer", id="a-2", auto=True, suite=True))
    assert e.p.gestes == [("remplace", "a-2", True)]


def test_reprise_le_coeur_a_oublie(e):
    e.ordre(o(t="jouer", id="a-1", auto=True))
    e.ordre(("reprise", (), True, 0.5, False))
    assert e.p.ids == ["a-1"]             # le morceau en cours finit, il n'est pas coupé
    e.ordre(("reprise", (), True, 0.5, True))
    assert e.p.ids == []                  # le cœur est relié à Music Assistant, et ne joue rien ici : il a raison
    e.ordre(o(t="jouer", id="a-1", auto=True))
    e.p.finie = True
    e.ordre(("reprise", (), True, 0.5, False))
    assert e.p.ids == []


def test_reprise_un_autre_morceau(e):
    e.ordre(reprise(["b-1", "b-2"], lecture=False))
    assert e.p.gestes == [("volume", 0.5), ("remplace", "b-1", False)]


def test_reprise_le_suivant_a_commence_pendant_la_coupure(e):
    e.p.ids, e.p.lance = ["a-2"], True
    e.charge("a-2")
    e.dits.clear()
    e.ordre(reprise(["a-1", "a-2"]))
    assert e.dits == [("a-2", "joue", 1200), ("a-2", "charge", None), ("a-2", "position", 1200)]


def test_reprise_le_suivant_attendait(e):
    e.p.ids, e.p.lance = ["a-1"], True
    e.ordre(reprise(["a-1", "a-2"]))
    assert ("enfile", "a-2") in e.p.gestes


@pytest.mark.parametrize("lance,finie,lecture,dit", [
    (True, True, True, ("a-1", "fin", None)), (True, False, False, ("a-1", "reprise", 1200)),
    (False, False, True, ("a-1", "pause", 1200)), (True, False, True, ("a-1", "position", 1200)),
])
def test_reprise_dit_ce_qui_est_vrai(e, lance, finie, lecture, dit):
    e.p.ids, e.p.lance, e.p.finie = ["a-1"], lance, finie
    e.ordre(reprise(["a-1"], lecture))
    assert e.dits == [dit]


def test_fin_erreur_et_position(e):
    e.fini()
    e.ou_en_est()
    assert e.dits == []
    e.p.ids, e.p.lance = ["a-1"], True
    e.ou_en_est()
    e.erreur("a-1")
    e.fini()
    assert e.dits == [("a-1", "position", 1200), ("a-1", "erreur", None), ("a-1", "fin", None)]


# --- le son, repris à l'octet ---


class Coupe(io.BytesIO):
    """Rend tout, puis casse."""

    def read1(self, n=-1):
        d = super().read1(n)
        if not d:
            raise OSError("coupée")
        return d


def lire_tout(s):
    d = b""
    while True:
        m = s.lire()
        if not m:
            return d
        d += m


def test_son_repris_a_l_octet_pres():
    demandes, attentes = [], []

    def ouvre(octet):
        demandes.append(octet)
        n = len(demandes)
        if n == 1:
            return Coupe(b"abc")
        if n == 2:
            raise SiteErreur(429)
        if n == 3:
            raise SiteErreur(502)
        if n == 4:
            raise SiteErreur(0)
        return io.BytesIO(b"defgh"[octet - 3:])

    assert lire_tout(SonRepris(ouvre, attends=lambda s: attentes.append(s))) == b"abcdefgh"
    assert demandes == [0, 3, 3, 3, 3]
    assert attentes == [0.5, 1.0, 2.0, 4.0]


@pytest.mark.parametrize("statut", [400, 403, 404, 416])
def test_son_perdu(statut):
    def ouvre(_):
        raise SiteErreur(statut)

    with pytest.raises(SonPerdu):
        SonRepris(ouvre, attends=lambda s: None).lire()


def test_son_injoignable_finit_par_renoncer_et_l_arret_est_immediat():
    n, attentes = [], []

    def ouvre(_):
        n.append(1)
        raise SiteErreur(0)

    with pytest.raises(SonPerdu):
        SonRepris(ouvre, attends=lambda s: attentes.append(s)).lire()
    assert len(n) == E.ESSAIS_MAX + 1 and max(attentes) == 5.0
    arret = threading.Event()
    arret.set()
    with pytest.raises(E.Arrete):
        SonRepris(ouvre, arret=arret).lire()

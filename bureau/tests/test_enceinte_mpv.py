"""Le PC, enceinte de la maison, avec le VRAI mpv (sortie audio factice) et un faux site. Sans mpv ici : sautés, et dits."""
import io
import shutil
import subprocess
import threading
import time

import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.enceinte_mpv import APRES_ANCIEN_S, APRES_OCCUPE_S, APRES_REFUS_S, EnceintePC, commande_mpv

avec_mpv = pytest.mark.skipif(not (shutil.which("mpv") and shutil.which("ffmpeg")), reason="mpv ou ffmpeg absent")


@pytest.fixture(scope="session")
def son(tmp_path_factory):
    def f(s):
        c = tmp_path_factory.mktemp("son") / "a.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"sine=440:d={s}", "-b:a", "128k", str(c)], check=True)
        return c.read_bytes()
    return f


class Site:
    def __init__(self, sons):
        self.sons, self.dits, self.demandes, self.coupe = sons, [], [], {}
        self.ouvert = threading.Event()

    def enceinte_flux(self, i, octet):
        self.demandes.append((i, octet))
        if i not in self.sons:
            raise SiteErreur(404)
        d, c = self.sons[i][octet:], self.coupe.pop(i, None)
        return Coupee(d[:c]) if c else io.BytesIO(d)

    def enceinte_etat(self, i, quoi, ms=None):
        self.dits.append((i, quoi, ms))

    def attend(self, i, quoi, s=8):
        fin = time.monotonic() + s
        while time.monotonic() < fin:
            for d in self.dits:
                if d[:2] == (i, quoi):
                    return d
            time.sleep(0.02)
        raise AssertionError(f"{i} {quoi} jamais dit : {self.dits}")


class Coupee(io.BytesIO):
    def read1(self, n=-1):
        d = super().read1(n)
        if not d:
            raise OSError()
        return d


@pytest.fixture
def pc(tmp_path):
    faits = []

    def f(sons, **k):
        s = Site(sons)
        x = EnceintePC(s, tmp_path, ao="null", tic=0.3, **k)
        for b in (x.boucle, x.boucle_dire):
            threading.Thread(target=b, daemon=True).start()
        faits.append(x)
        return s, x
    yield f
    for x in faits:
        x.fermer()


@avec_mpv
def test_deux_morceaux_s_enchainent_et_la_coupure_ne_se_dit_pas(pc, son, tmp_path):
    s, x = pc({"a-1": son(2), "a-2": son(1)})
    s.coupe["a-1"] = 9000
    x._poser("ordre", ("jouer", "a-1", True, False))
    assert s.attend("a-1", "joue")[2] == 0
    s.attend("a-1", "charge")
    x._poser("ordre", ("jouer", "a-2", True, True))
    s.attend("a-2", "joue")
    assert not any(d[1] == "fin" for d in s.dits)
    s.attend("a-2", "fin")
    assert ("a-1", 9000) in s.demandes
    assert any(q == "position" and 100 < ms < 2000 for i, q, ms in s.dits if i == "a-1")
    assert [d[:2] for d in s.dits if d[1] in ("joue", "fin", "erreur")] == [("a-1", "joue"), ("a-2", "joue"), ("a-2", "fin")]
    assert x.joue is False


@avec_mpv
def test_attendre_lecture_puis_pause_et_reprise(pc, son):
    s, x = pc({"a-1": son(4)})
    x._poser("ordre", ("volume", 0.5))
    x._poser("ordre", ("jouer", "a-1", False, False))
    s.attend("a-1", "pret")
    time.sleep(0.3)
    assert not any(d[1] in ("joue", "pause") for d in s.dits)
    x._poser("ordre", ("lecture",))
    s.attend("a-1", "joue")
    assert x.platine._demander("get_property", "volume") == pytest.approx(79.37)
    time.sleep(0.4)
    x._poser("ordre", ("pause",))
    assert s.attend("a-1", "pause")[2] > 100
    x._poser("ordre", ("lecture",))
    s.attend("a-1", "reprise")
    # Une touche multimédia (MPRIS) met mpv en pause sans passer par nous : c'est dit aussi.
    s.dits.clear()
    x.platine._demander("set_property", "pause", True)
    s.attend("a-1", "pause")
    assert x.platine.lance is False


@avec_mpv
def test_perdu_mpv_mort_et_repos(pc, son, tmp_path):
    s, x = pc({"a-1": son(5)}, repos=0.5)
    x._poser("ordre", ("jouer", "zz-9", True, False))
    s.attend("zz-9", "erreur")
    x._poser("ordre", ("jouer", "a-1", True, False))
    s.attend("a-1", "joue")
    x.platine._proc.kill()
    s.attend("a-1", "erreur")
    x._poser("ordre", ("jouer", "a-1", True, False))
    time.sleep(0.8)
    assert x.platine.vivante
    x._poser("ordre", ("stop",))
    time.sleep(1.5)
    assert not x.platine.vivante                     # sans musique : aucun programme ne reste
    assert [f.name for f in tmp_path.iterdir() if f.name.startswith("son-")] == []


def test_mpv_ne_recoit_ni_cle_ni_adresse():
    c = " ".join(commande_mpv("/x/mpv", "/nix/store/m.so"))
    assert "http" not in c and "--no-config" in c and "--load-scripts=no" in c and "--script=/nix/store/m.so" in c


@pytest.mark.parametrize("statut,attente", [(403, APRES_REFUS_S), (401, APRES_REFUS_S), (404, APRES_ANCIEN_S), (409, APRES_OCCUPE_S), (502, 1)])
def test_les_refus_du_site(tmp_path, statut, attente):
    attentes, prises, journal = [], [], []

    class S:
        enceinte_flux = None

        def enceinte_ordres(self, prendre=False):
            prises.append(prendre)
            raise SiteErreur(statut)
            yield

    def attendre(s):
        attentes.append(s)
        if len(attentes) == 1:
            x.prendre()
        elif len(attentes) == 3:
            x.fermer()

    x = EnceintePC(S(), tmp_path, log=journal.append, attendre=attendre)
    x.boucle_ordres()
    assert attentes[0] == attente
    assert prises == [False, True, False]            # « prendre » : une fois, sur un geste
    assert len(journal) == 1

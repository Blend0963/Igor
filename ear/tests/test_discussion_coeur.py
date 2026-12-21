"""L'oreille rapporte son mode discussion au cœur et applique l'ordre qu'il rend (Igor ou le mur, croquis 160)."""
import json

from fauxsite import FauxOuvrir, Reponse
from igor_ear.discussion_coeur import RapportDiscussion
from igor_mur.client import Site, SiteErreur
from igor_mur.signature import Cle


class FauxSite:
    def __init__(self, *ordres):
        self.ordres = list(ordres)
        self.vus = []

    def discussion(self, actif, reste_s, fin, vu):
        self.vus.append((actif, reste_s, fin, vu))
        o = self.ordres.pop(0) if self.ordres else None
        if isinstance(o, Exception):
            raise o
        return o


class FauxEcoute:
    def __init__(self):
        self.actif, self.fin, self.gestes = False, None, []

    def etat_discussion(self):
        return (self.actif, 120.0 if self.actif else 0.0, self.fin)

    def start_discussion(self):
        self.actif = True
        self.gestes.append("start")

    def stop_discussion(self, fin="voix"):
        self.actif, self.fin = False, fin
        self.gestes.append(f"stop:{fin}")


def monter(*ordres):
    dits = []
    site, ecoute = FauxSite(*ordres), FauxEcoute()
    return RapportDiscussion(site, ecoute, dits.append), site, ecoute, dits


def test_l_appui_long_du_mur_ouvre_et_igor_le_dit():
    r, site, ecoute, dits = monter({"id": 3, "actif": True, "source": "mur"})
    r.une_fois()
    assert ecoute.gestes == ["start"] and dits == ["Je vous écoute, on discute"]
    r.une_fois()
    assert site.vus[-1] == (True, 120.0, None, 3)


def test_finir_au_mur_dit_tres_bien_et_rapporte_la_cause():
    r, site, ecoute, dits = monter({"id": 1, "actif": False, "source": "mur"})
    ecoute.actif = True
    r.une_fois()
    assert ecoute.gestes == ["stop:mur"] and dits == ["Très bien"]
    r.une_fois()
    assert site.vus[-1] == (False, 0.0, "mur", 1)


def test_l_ordre_d_igor_s_applique_sans_rien_dire():
    r, site, ecoute, dits = monter({"id": 1, "actif": True, "source": "igor"}, {"id": 2, "actif": False, "source": "igor"})
    r.une_fois()
    r.une_fois()
    assert ecoute.gestes == ["start", "stop:voix"] and dits == []


def test_un_ordre_deja_pris_n_est_pas_rejoue():
    o = {"id": 5, "actif": True, "source": "mur"}
    r, site, ecoute, dits = monter(o, o)
    r.une_fois()
    r.une_fois()
    assert ecoute.gestes == ["start"] and len(dits) == 1


def test_fermer_ce_qui_n_est_pas_ouvert_ne_dit_rien():
    r, site, ecoute, dits = monter({"id": 1, "actif": False, "source": "mur"})
    r.une_fois()
    assert ecoute.gestes == [] and dits == []


def test_une_panne_du_site_ne_casse_rien():
    r, site, ecoute, dits = monter(SiteErreur(0, None, "coupé"), {"id": 1, "actif": True, "source": "igor"})
    assert r.une_fois() is False
    assert r.une_fois() is True and ecoute.gestes == ["start"]


def test_un_ordre_mal_forme_est_ignore():
    r, site, ecoute, dits = monter({"id": "x", "actif": True, "source": "mur"}, {"id": 1, "actif": "oui", "source": "mur"})
    r.une_fois()
    r.une_fois()
    assert ecoute.gestes == []


def test_le_client_signe_et_lit_l_ordre():
    o = FauxOuvrir(Reponse(200, {"ordre": {"id": 2, "actif": True, "source": "mur"}}), Reponse(200, {"ordre": None}))
    s = Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000.0)
    s.cle, s.device_id = Cle.creer(), "0123456789abcdef01234567"
    assert s.discussion(False, 0.0, None, 0) == {"id": 2, "actif": True, "source": "mur"}
    d = o.demandes[0]
    assert d["url"].endswith("/site/app/igor/discussion") and d["methode"] == "POST"
    assert json.loads(d["corps"]) == {"actif": False, "reste_s": 0.0, "vu": 0}
    assert s.discussion(True, 99.5, "silence", 2) is None
    assert json.loads(o.demandes[1]["corps"]) == {"actif": True, "reste_s": 99.5, "fin": "silence", "vu": 2}

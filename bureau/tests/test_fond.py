"""Le fond de carte (page « Maison », position du téléphone) : le dessin du site réduit à sa forme, les deux commandes,
et le fichier de dessin, le même dans les deux dossiers de pages."""
import copy
import os
import re

import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.fond import CHEMIN, ETENDUE, FORMES_MAX, NOM_MAX, POINTS_MAX, fond_propre
from pages_banc import HOSTILE, Banc as BancPages
from test_maison_fenetre import Banc

PAGE = os.path.join(os.path.dirname(__file__), "..", "fenetre", "page")
CARRE = [0, 0, 9, 0, 9, 9]
D = {"rayon": 450, "eau": [[CARRE]], "vert": [], "bati": [[CARRE, [2, 2, 4, 2, 4, 4]]], "routes": [{"c": 1, "p": [0, 0, 50, 50], "n": "Rue Inventée"}, {"c": 3, "p": [0, 0, 1, 1]}]}


def test_un_dessin_juste_passe_tel_quel():
    assert fond_propre(copy.deepcopy(D)) == D


@pytest.mark.parametrize("faux", [None, "x", [], {}, {**D, "rayon": True}, {**D, "rayon": 1e9}, {**D, "rayon": "450"}])
def test_un_dessin_faux_n_est_rien(faux):
    assert fond_propre(faux) is None


@pytest.mark.parametrize("suite", [[0, 0, 1], [0, 0], "0000", [0, 0, 1.5, 1], [0, 0, True, 1], [0, 0, ETENDUE + 1, 1], [0, 0, None, 1], [0, 0, float("nan"), 1]])
def test_une_forme_douteuse_disparait_seule(suite):
    r = fond_propre({**D, "routes": [{"c": 1, "p": suite}, {"c": 9, "p": [0, 0, 1, 1]}, {"c": True, "p": [0, 0, 1, 1]}, {"c": 2, "p": [0, 0, 1, 1]}, 7], "bati": [[suite], suite, 3]})
    assert r["routes"] == [{"c": 2, "p": [0, 0, 1, 1]}] and r["bati"] == [] and r["eau"] == D["eau"]


def test_seuls_les_champs_connus_et_des_noms_nettoyes():
    r = fond_propre({**D, "lat": 47.9, "url": "http://x", "routes": [{"c": 1, "p": [0, 0, 1, 1], "n": HOSTILE + "x" * 200, "id": "way/3", "href": "x"}]})
    assert set(r) == set(D) and set(r["routes"][0]) == {"c", "p", "n"}
    n = r["routes"][0]["n"]
    assert len(n) <= NOM_MAX and not re.search(r"[<>\x00-\x1f\u202e]", n)


def test_les_comptes_sont_bornes():
    r = fond_propre({**D, "bati": [[CARRE]] * (FORMES_MAX + 50)})
    assert sum(len(r[k]) for k in ("eau", "vert", "bati", "routes")) <= FORMES_MAX
    gros = [0, 0] * 5000
    r = fond_propre({**D, "routes": [{"c": 1, "p": gros}] * 50})
    assert sum(len(x["p"]) // 2 for x in r["routes"]) <= POINTS_MAX


def test_maison_fond(tmp_path):
    b = Banc(tmp_path)
    b.site.reponses["maison_fond"] = {"dessin": {**D, "lat": 1}, "a": None}
    assert b.c(commande="maison_fond") == {"ok": True, "fond": D}
    b.site.reponses["maison_fond"] = {"dessin": "x"}
    assert b.c(commande="maison_fond") == {"ok": True, "fond": None}
    b.site.reponses["maison_fond"] = SiteErreur(503, {})
    assert b.c(commande="maison_fond")["ok"] is False


def test_telephone_fond_ne_dit_jamais_ou_regarder(tmp_path):
    b = BancPages(tmp_path)
    b.pose("GET", CHEMIN, {"dessin": D, "a": 1700000000000, "lat": 47.9})
    assert b.c("telephone", "telephone_fond") == {"ok": True, "fond": D, "a": 1700000000000}
    assert b.parti() == [("GET", CHEMIN + "?lieu=telephone", None)]
    for plus in ({"lat": 1, "lon": 2}, {"lieu": "maison"}, {"rayon": 9}):
        assert b.c("telephone", "telephone_fond", **plus) == {"ok": False, "erreur": "requete_invalide"}
    assert b.c("bourse", "telephone_fond")["ok"] is False
    assert len(b.parti()) == 1


def test_le_fichier_de_dessin_est_le_meme_et_ne_touche_a_rien():
    lus = [open(os.path.join(PAGE, d, "fond.js"), encoding="utf-8").read() for d in (".", "pages")]
    assert lus[0] == lus[1]
    assert not re.search(r"innerHTML|fetch\(|XMLHttpRequest|WebSocket|localStorage|eval\(|new Image|\.src\b|https?:", lus[0])

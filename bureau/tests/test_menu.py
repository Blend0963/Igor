"""Le lanceur vide, qui montre tout (surcouche/services/menu.js, croquis 225)."""
import json
import re
from pathlib import Path

import pytest

from test_surcouche_js import NODE, js

SURCOUCHE = Path(__file__).resolve().parent.parent / "surcouche"
pytestmark = pytest.mark.skipif(NODE is None, reason="node absent")
R = [{"id": "wifi", "nom": "Wi-Fi", "mots": ["réseau"]}, {"id": "ecrans", "nom": "Écrans", "mots": ["affichage"]}, {"id": "energie", "nom": "Énergie et arrêt", "mots": ["éteindre"]}]


@pytest.mark.parametrize("texte,ids", [("wifi", ["wifi"]), ("Wi-Fi", ["wifi"]), ("wi fi", ["wifi"]), ("ecr", ["ecrans"]), ("arrêt", ["energie"]), ("eteindre", ["energie"]),
                                       ("RESEAU", ["wifi"]), ("w", []), ("", []), ("  ", []), ("--", []), ("crans", []), ("firefox", [])])
def test_on_trouve_un_reglage_par_son_nom_ou_un_mot(texte, ids):
    assert [r["id"] for r in js("menu.js", "reglages", texte, R)] == ids


def test_les_plus_utilisees():
    assert js("menu.js", "frequents", {}, ["a", "b"]) == []
    assert js("menu.js", "frequents", {"b": 3, "a": 3, "c": 9, "partie": 40}, ["a", "b", "c", "d"]) == ["c", "a", "b"]
    assert len(js("menu.js", "frequents", {str(i): 1 for i in range(9)}, [str(i) for i in range(9)])) == 6


def test_le_compte_reste_borne():
    assert js("menu.js", "compter", {"a": 1}, "a") == {"a": 2} and js("menu.js", "compter", {}, "a") == {"a": 1}
    assert js("menu.js", "compter", {"a": 49, "b": 3, "c": 1}, "a") == {"a": 25, "b": 1}
    plein = js("menu.js", "compter", {f"x{i}": 2 if i else 1 for i in range(100)}, "neuve")
    assert len(plein) == 100 and "x0" not in plein and plein["neuve"] == 1
    assert js("menu.js", "compter", {"a": 1}, "") == {"a": 1} == js("menu.js", "compter", {"a": 1}, None)


@pytest.mark.parametrize("texte", ["", "[]", "null", "3", "{", json.dumps({"a": "2", "b": -1, "": 3, "x" * 201: 2, "c": 1e9, "d": None})])
def test_un_fichier_abime_n_a_aucun_effet(texte):
    assert js("menu.js", "lireUsages", texte) == {}


def test_les_fleches():
    s = [{"genre": "grille", "lignes": [{"cle": c} for c in "abcdefgh"]}, {"genre": "liste", "lignes": [{"cle": "y"}, {"cle": "z"}]}]
    def va(cle, dx, dy):
        return js("menu.js", "voisine", s, cle, dx, dy)
    assert [va("a", 1, 0), va("a", -1, 0), va("f", 1, 0), va("z", 1, 0)] == ["b", "a", "g", "z"]
    assert [va("b", 0, 1), va("f", 0, 1), va("h", 0, 1), va("y", 0, -1), va("a", 0, -1), va("z", 0, 1)] == ["h", "h", "y", "g", "a", "z"]
    assert va("perdue", 1, 0) == "a" and js("menu.js", "voisine", [], "a", 1, 0) == ""


def test_choisir_un_reglage_ne_change_rien():
    t = (SURCOUCHE / "services/Reglages.qml").read_text()
    assert not re.search(r"basculer|suspendre|reprendre|regler\(|execDetached|mettreAJour|eteindre\(", t)
    ids, pages = set(re.findall(r'\{ id: "(\w+)"', t)), (SURCOUCHE / "panneaux/Rapide.qml").read_text()
    for p in re.findall(r'(\w+): "\1"', t):
        assert p in ids and f'rapide.page === "{p}" ?' in pages

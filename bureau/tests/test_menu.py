"""Le lanceur par catégories (surcouche/services/menu.js, croquis 226, planche 5)."""
import json
import time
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
    assert len(js("menu.js", "frequents", {str(i): 1 for i in range(9)}, [str(i) for i in range(9)])) == 4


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
    s = [{"genre": "grille", "lignes": [{"cle": c} for c in "abcdef"]}, {"genre": "liste", "lignes": [{"cle": "y"}, {"cle": "z"}]}]
    def va(cle, dx, dy):
        return js("menu.js", "voisine", s, cle, dx, dy)
    assert [va("a", 1, 0), va("a", -1, 0), va("d", 1, 0), va("z", 1, 0)] == ["b", "a", "e", "z"]
    assert [va("b", 0, 1), va("d", 0, 1), va("f", 0, 1), va("y", 0, -1), va("a", 0, -1), va("z", 0, 1)] == ["f", "f", "y", "e", "a", "z"]
    assert va("perdue", 1, 0) == "a" and js("menu.js", "voisine", [], "a", 1, 0) == ""


def test_choisir_un_reglage_ne_change_rien():
    t = (SURCOUCHE / "services/Reglages.qml").read_text()
    assert not re.search(r"basculer|suspendre|reprendre|regler\(|execDetached|mettreAJour|eteindre\(", t)
    ids, pages = set(re.findall(r'\{ id: "(\w+)"', t)), (SURCOUCHE / "panneaux/Rapide.qml").read_text()
    for p in re.findall(r'(\w+): "\1"', t):
        assert p in ids and f'rapide.page === "{p}" ?' in pages


def test_les_cartes_de_l_accueil_vont_par_trois():
    s = [{"genre": "cartes", "lignes": [{"cle": c} for c in "abcdef"]}]
    assert js("menu.js", "voisine", s, "b", 0, 1) == "e" and js("menu.js", "voisine", s, "f", 0, -1) == "c"


def _t(nom, genre="lampe"):
    return {"id": nom, "nom": nom, "type": genre}


MAISON = [{"nom": "Salon", "tuiles": [_t("Plafonnier"), _t("Volet", "volet")]}, {"nom": "Séjour", "tuiles": [_t("Prise télé", "prise"), _t("Radiateur", "thermo"), _t("Robot", "aspirateur")]}]
AMBIANCES = [{"id": "scene.a", "nom": "Soirée", "piece": "Salon"}, {"id": "scene.b", "nom": "Départ", "piece": ""}]


@pytest.mark.parametrize("filtre,q,attendu", [
    (0, "", {"Salon": 2, "Séjour": 3}), (1, "", {"Salon": 1}), (2, "", {"Salon": 1}), (3, "", {"Séjour": 1}), (4, "", {"Séjour": 1}), (5, "", {"": 2}),
    (0, "sejour", {"Séjour": 3}), (0, "PLAF", {"Salon": 1}), (0, "tele", {"Séjour": 1}), (1, "sejour", {}), (5, "soir", {"": 1}), (0, "xyz", {})])
def test_la_maison_se_trie_par_sorte_et_par_mot(filtre, q, attendu):
    assert {g["titre"]: len(g["lignes"]) for g in js("menu.js", "maison", MAISON, AMBIANCES, filtre, q)} == attendu


def test_une_entree_de_la_maison_n_est_jamais_choisie_d_avance():
    t = (SURCOUCHE / "panneaux/Lanceur.qml").read_text()
    assert re.search(r'page === "maison"\) return "";', t)


def test_les_fichiers_recents_restent_dans_le_dossier_personnel():
    def b(uri, quand):
        return f'<bookmark href="{uri}" added="2026-01-01T00:00:00Z" modified="{quand}" visited="{quand}">'
    xml = "".join([b("file:///home/user/Documents/a%20%C3%A9.pdf", "2026-12-01T10:00:00Z"), b("file:///home/user/plan.odt", "2026-12-05T10:00:00.5Z"), b("file:///etc/passwd", "2026-12-09T10:00:00Z"),
                   b("file:///home/user/../y/z", "2026-12-09T10:00:00Z"), b("file:///home/user/.ssh/id", "2026-12-09T10:00:00Z"), b("file:///home/user/a%00b", "2026-12-09T10:00:00Z"),
                   b("file:///home/user/a%0Ab", "2026-12-09T10:00:00Z"), b("https://exemple.example/", "2026-12-09T10:00:00Z"), b("file:///home/xy/z", "2026-12-09T10:00:00Z"), b("file:///home/user/%E9", "2026-12-09T10:00:00Z"),
                   b("file:///home/user/r&amp;d.txt", "2026-11-01T10:00:00Z")])
    assert js("ouvrir.js", "recents", xml, "/home/user", 8) == ["/home/user/plan.odt", "/home/user/Documents/a é.pdf", "/home/user/r&d.txt"]
    assert js("ouvrir.js", "recents", xml, "/home/user", 1) == ["/home/user/plan.odt"]
    for faux in ("", "<x", None):
        assert js("ouvrir.js", "recents", faux, "/home/user", 8) == []
    assert js("ouvrir.js", "recents", xml, "", 8) == []


def test_les_recents_lisent_les_microsecondes_et_restent_rapides_sur_un_fichier_casse():
    def marque(nom, quand):
        return f'<bookmark href="file:///home/user/{nom}" modified="{quand}">'
    xml = marque("vieux", "2026-12-01T10:00:00.123456Z") + marque("neuf", "2026-12-20T10:00:00.654321Z")
    assert js("ouvrir.js", "recents", xml, "/home/user", 8) == ["/home/user/neuf", "/home/user/vieux"]
    debut = time.monotonic()
    assert js("ouvrir.js", "recents", "<bookmark " * 80000, "/home/user", 8) == []
    assert time.monotonic() - debut < 3

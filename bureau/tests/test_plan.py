"""Le plan de la maison, revalidé sur le PC : la forme de `site/mur/plan.ts`, rien de plus ; et « Placer »."""
import json
from pathlib import Path

import pytest

from maison_fictive import plan
from igor_bureau.plan import PlanFaux, appliquer, changements_propres, plan_propre


def test_un_plan_valide_est_garde_tel_quel():
    assert plan_propre(plan()) == plan()


def test_un_plan_minimal_passe():
    p = {"v": 1, "cadre": [0, 0, 400, 400], "hauteur": 100, "murs": [], "meubles": [], "emplacements": {}}
    assert plan_propre(p) == p


def _avec(**change):
    p = plan()
    p.update(change)
    return p


@pytest.mark.parametrize("faux", [
    _avec(commande="rm -rf ~"),                                         # un champ inconnu
    _avec(v=2), _avec(v=True),
    _avec(hauteur=9999), _avec(hauteur=float("nan")), _avec(hauteur="118"),
    _avec(cadre=[100, 100, 90000, 1300]), _avec(cadre=[100, 100, 200, 1300]), _avec(cadre=[900, 100, 100, 1300]),
    _avec(murs=[[100, 100, 146, 1300]] * 81),                           # 81 murs
    _avec(murs=[[100, 100, 146]]), _avec(murs="murs"), _avec(murs=[[0, 0, 50, 50]]),   # hors du cadre
    _avec(ombres=[[100, 100, 146, 1300]] * 21),
    _avec(fenetre=[400, 400, 500, 500]),                                # pas sur le tour
    _avec(plante=[5000, 220]), _avec(plante=[10, 10]),
    _avec(meubles=[{"nom": "Lit\x1b[2J", "boites": [[330, 330, 390, 610, 0, 74, 1]]}]),   # caractère de contrôle
    _avec(meubles=[{"nom": "Lit", "boites": [[330, 330, 390, 610, 0, 74, 1]], "script": "x"}]),
    _avec(meubles=[{"nom": "Lit", "boites": []}]),
    _avec(meubles=[{"nom": "Lit", "fixe": "oui", "boites": [[330, 330, 390, 610, 0, 74, 1]]}]),
    _avec(meubles=[{"nom": "x" * 41, "boites": [[330, 330, 390, 610, 0, 74, 1]]}]),
    _avec(meubles=[{"nom": "Lit", "boites": [[330, 330, 390, 610, 80, 74, 1]]}]),
    _avec(meubles=[{"nom": "Lit", "boites": [[330, 330, 390, 610, 0, 74, 1]]}] * 61),
    _avec(pieces=[{"nom": "A\u202eB", "boite": [146, 146, 854, 740]}]),
    _avec(pieces=[{"nom": "A", "boite": [146, 146, 854, 740], "url": "x"}]),
    _avec(emplacements={"light.Mal Formée": {"x": 300, "y": 300, "z": 150}}),          # entité mal formée
    _avec(emplacements={"lock.porte": {"x": 300, "y": 300, "z": 150}}),
    _avec(emplacements={"light.a": {"x": 300, "y": 300, "z": 150, "html": "<b>"}}),
    _avec(emplacements={"light.a": {"x": 3000, "y": 300, "z": 150}}),
    _avec(emplacements={"light.l%d" % i: {"x": 300, "y": 300, "z": 150} for i in range(121)}),
    None, [], "plan", 3,
])
def test_un_plan_de_mauvaise_forme_est_refuse_en_entier(faux):
    assert plan_propre(faux) is None


def test_rien_du_plan_ne_peut_porter_autre_chose_que_des_nombres_et_des_noms():
    p = plan_propre(plan())
    assert set(p) <= {"v", "cadre", "hauteur", "murs", "ombres", "fenetre", "plante", "meubles", "pieces", "emplacements"}
    assert all(set(m) <= {"nom", "fixe", "boites"} for m in p["meubles"])


# --- « Placer » -------------------------------------------------------------------------------------------------

def test_les_changements_sont_poses_sur_le_plan_lu_et_le_corps_part_entier():
    c = changements_propres({"rev": "abc123", "emplacements": {"light.essai_un": {"x": 400, "y": 420, "z": 150}, "fan.essai": None, "light.neuve": {"x": 200, "y": 200, "z": 100}},
                             "meubles": [{"m": 0, "b": 1, "boite": [400, 350, 500, 610]}]})
    corps = appliquer(plan(), c)
    assert corps == {"rev": "abc123",
                     "emplacements": {"light.essai_un": {"x": 400, "y": 420, "z": 150}, "light.neuve": {"x": 200, "y": 200, "z": 100}},
                     "meubles": [[[330, 330, 390, 610], [400, 350, 500, 610]], [[150, 744, 300, 830]]]}
    assert len(json.dumps(corps)) < 64 * 1024


def test_sans_changement_le_corps_reprend_le_plan():
    corps = appliquer(plan(), changements_propres({"rev": "r1"}))
    assert corps["emplacements"] == plan()["emplacements"] and len(corps["meubles"]) == 2


@pytest.mark.parametrize("requete", [
    {"emplacements": {}},                                               # pas de rev
    {"rev": "x" * 65}, {"rev": "a b"}, {"rev": 3},
    {"rev": "r", "emplacements": {"lock.porte": {"x": 1, "y": 1, "z": 1}}},
    {"rev": "r", "emplacements": {"light.a": {"x": 1, "y": 1}}},
    {"rev": "r", "emplacements": {"light.a": {"x": 1, "y": 1, "z": 1, "w": 1}}},
    {"rev": "r", "emplacements": {"light.a": {"x": 99999, "y": 1, "z": 1}}},
    {"rev": "r", "emplacements": []},
    {"rev": "r", "meubles": [{"m": 0, "b": 0}]},
    {"rev": "r", "meubles": [{"m": -1, "b": 0, "boite": [1, 1, 2, 2]}]},
    {"rev": "r", "meubles": [{"m": True, "b": 0, "boite": [1, 1, 2, 2]}]},
    {"rev": "r", "meubles": [{"m": 0, "b": 0, "boite": [1, 1, 2, 2], "nom": "x"}]},
    {"rev": "r", "meubles": [{"m": 0, "b": 0, "boite": [1, 1, 2, 2]}, {"m": 0, "b": 0, "boite": [1, 1, 3, 3]}]},
    {"rev": "r", "meubles": [{"m": 0, "b": 0, "boite": [5, 5, 2, 2]}]},
    "x", None,
])
def test_un_changement_de_mauvaise_forme_est_refuse(requete):
    with pytest.raises(PlanFaux):
        changements_propres(requete)


@pytest.mark.parametrize("change", [
    {"meubles": [{"m": 1, "b": 0, "boite": [200, 744, 350, 830]}]},     # l'évier est fixe
    {"meubles": [{"m": 5, "b": 0, "boite": [200, 744, 350, 830]}]},     # ce meuble n'existe pas
    {"meubles": [{"m": 0, "b": 7, "boite": [200, 744, 350, 830]}]},
    {"meubles": [{"m": 0, "b": 0, "boite": [0, 0, 60, 60]}]},           # hors du cadre
    {"emplacements": {"light.essai_un": {"x": 50, "y": 300, "z": 150}}},
])
def test_un_changement_impossible_ne_part_pas(change):
    with pytest.raises(PlanFaux):
        appliquer(plan(), changements_propres({"rev": "r", **change}))


def test_aucun_plan_reel_dans_le_depot():
    """Le plan décrit un logement : il n'est jamais versionné. Seul le plan inventé des essais existe."""
    racine = Path(__file__).resolve().parents[2]
    assert not [p for p in racine.rglob("mur_plan*.json") if ".git" not in p.parts and "node_modules" not in p.parts]

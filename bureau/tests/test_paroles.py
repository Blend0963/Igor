"""Ce qu'Igor dit dans la barre (surcouche/services/paroles.js, croquis 224)."""
import re
from pathlib import Path

import pytest

from test_surcouche_js import NODE, js

RACINE = Path(__file__).resolve().parent.parent
MIN = 60000
T = 1798387200000
pytestmark = pytest.mark.skipif(NODE is None, reason="node absent")


def choses(**v):
    return js("paroles.js", "choses", {"maintenant": T, **v})


def test_il_ne_dit_rien_de_ce_qu_il_ignore():
    assert choses() == [] and choses(pile=-1, telephone=None, disque=-1, majJours=-1, lampe="", reponse=0) == []
    assert choses(telephone={"batterie": None, "enCharge": None}) == [] and choses(pile=5, enCharge=True) == []


@pytest.mark.parametrize("v,ton,mots", [
    ({"pile": 9}, "ambre", "Batterie à 9 %"), ({"securite": {"alarme": {"etat": "declenchee"}}}, "rouge", "Alarme déclenchée"),
    ({"securite": {"alarme": None, "alertes": [{"genre": "fumee", "nom": "Cuisine"}]}}, "rouge", "Fumée détectée : Cuisine"), ({"pile": 18}, "ambre", "Batterie à 18 %"), ({"reponse": 1}, "vert", "Réponse d'Igor"),
    ({"telephone": {"batterie": 12, "enCharge": False}}, "ambre", "12 %"), ({"majJours": 3}, "", "Mises à jour disponibles"),
    ({"lampe": "Lampe du bureau"}, "", "Lampe du bureau"), ({"disque": 0.02}, "ambre", "presque plein"),
    ({"occurrences": [{"debut": T + 20 * MIN}]}, "", "dans 20 minutes"), ({"occurrences": [{"debut": T + 4 * MIN}]}, "ambre", "dans 4 minutes"),
])
def test_la_couleur_dit_l_urgence(v, ton, mots):
    [c] = choses(**v)
    assert mots in c["texte"] and js("paroles.js", "ton", c) == ton
    assert len(c["texte"]) <= 60 and c["geste"] in ("volet", "rapide", "heure", "maison")


def test_un_rendez_vous_lointain_passe_ou_d_une_journee_ne_se_dit_pas():
    assert choses(occurrences=[{"debut": T + 21 * MIN}, {"debut": T}, {"debut": T - MIN}, {"debut": T + MIN, "journee": True}]) == []
    # Le titre d'un rendez-vous ne s'affiche pas de lui-même : il est dans le panneau, au clic.
    assert "Secret" not in str(choses(occurrences=[{"debut": T + 9 * MIN, "titre": "Secret"}]))


def choisir(liste, dites=None, dernier=0, calme=False):
    c = js("paroles.js", "choisir", liste, dites or {}, dernier, T, calme)
    return c and c["cle"]


def test_rare_et_jamais_deux_fois():
    maj = choses(majJours=3)
    assert choisir(maj) == "maj" and choisir(maj, {"maj": T - 19 * 3600000}) is None
    assert choisir(maj, dernier=T - 9 * MIN) is None and choisir(maj, dernier=T - 10 * MIN) == "maj"
    assert choisir(choses(reponse=5), dernier=T - MIN) == "reponse-5"


def test_le_rouge_est_reserve_au_danger():
    A = 'danger-["alarme"]'
    for etat in ("desarmee", "armee", "en_cours", "inconnue"):
        assert choses(securite={"alarme": {"etat": etat}, "alertes": []}) == []
    assert choses(securite={"alertes": [{"genre": "constructor", "nom": "x"}]}) == []
    tout = choses(securite={"alarme": {"etat": "declenchee"}}, pile=4, reponse=1, occurrences=[{"debut": T + MIN}])
    assert [c["cle"] for c in tout if c["urgence"] == 2] == [A] and choisir(tout, dernier=T, calme=True) == A
    # Cliquée, elle se tait dix minutes, puis revient si le danger dure.
    assert choisir(tout, {A: T - 9 * MIN}, calme=True) == "pile-10" and choisir(tout, {A: T - 10 * MIN}) == A


def test_un_second_danger_se_dit_et_le_plus_grave_est_nomme():
    eau, fumee = {"genre": "eau", "nom": "Cave"}, {"genre": "fumee", "nom": "Cuisine"}
    def dit(alertes, sonne=False):
        [c] = choses(securite={"alarme": {"etat": "declenchee" if sonne else "armee"}, "alertes": alertes})
        return c
    seule, deux = dit([eau]), dit([eau, fumee])
    assert deux["texte"] == "Fumée détectée, et 1 autre alerte" and deux["cle"] == dit([fumee, eau])["cle"] != seule["cle"]
    assert choisir([deux], {seule["cle"]: T}) == deux["cle"]           # la fuite déjà dite ne cache pas la fumée
    assert dit([eau, fumee], True)["texte"] == "Alarme déclenchée, et 2 autres alertes"
    assert js("paroles.js", "danger", None) is None and js("paroles.js", "danger", {"alertes": "x"}) is None


def test_la_batterie_presque_vide_passe_malgre_le_calme():
    tout = choses(majJours=3, pile=8, reponse=1)
    assert choisir(tout, dernier=T, calme=True) == "pile-10" and choisir(choses(reponse=1), calme=True) is None
    assert choisir(tout, {"pile-10": T - 29 * MIN}, calme=True) is None and choisir(tout, {"pile-10": T - 30 * MIN}, calme=True) == "pile-10"


def test_rebrancher_remet_la_batterie_a_zero():
    d = {"pile-20": T - MIN, "maj": T - MIN, "vieux": T - 21 * 3600000}
    assert js("paroles.js", "noter", d, "", T, False) == {"pile-20": T - MIN, "maj": T - MIN}
    assert js("paroles.js", "noter", d, "x", T, True) == {"maj": T - MIN, "x": T}


def test_il_se_tait_et_n_execute_rien():
    q = (RACINE / "surcouche" / "services" / "Paroles.qml").read_text()
    muet = re.search(r"bool muet: (.*)", q).group(1)
    for m in ("verrouille", "pleinEcran", "visio", "Voix.visible_", "Bureau.panneau"):
        assert m in muet
    assert "Process" not in q and "execDetached" not in q and "maison_action" not in q


def test_une_notification_locale_reste_reconnue():
    # Quickshell recopie un objet donné à createObject : `retirer` ne la retrouvait pas (banc : elle restait à l'écran).
    q = (RACINE / "surcouche" / "services" / "Notifs.qml").read_text()
    assert "createObject(notifs, {" not in q and "c.n = n;" in q


def test_le_micro_marche_d_un_simple_clic():
    volet = (RACINE / "surcouche" / "panneaux" / "Volet.qml").read_text()
    voix = (RACINE / "surcouche" / "services" / "Voix.qml").read_text()
    assert volet.count("onVoixDebut: Voix.appui()") == volet.count("onVoixFin: { Voix.relache()") == 2
    assert 'if (libre && _pour === "" && panneau !== "volet"' in voix          # refermé : le micro aussi
    assert volet.count('onValide: t => { Voix.couper("")') == 2         # on écrit : le micro se ferme
    assert "onTriggered: voix.tropLong()" in voix and 'if (libre && _pour === "") couper(' in voix      # oublié ouvert : rien ne part


def test_pas_de_wayland_force_sur_les_flatpak():
    # 0.119.1 : cette variable empêchait de s'ouvrir ceux qui n'ont pas droit à Wayland.
    nix = (RACINE / "nixos" / "bureau.nix").read_text()
    assert "sessionVariables.ELECTRON_OZONE_PLATFORM_HINT" not in nix

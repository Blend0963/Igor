"""Le format du thème de carte, sa vérification stricte (bornes d'import),
la traduction d'un style d'Igor et le contrôle de lisibilité (pour avertir)."""
from __future__ import annotations

import pytest

from igor_geo import themes as T


def theme_igor(**over):
    """Un thème d'Igor minimal mais complet (les deux variantes)."""
    nuit = {
        "couleurs": {"bg": "#131211", "earth": "#1f3a3d", "major": "#8c90c2", "city": "#e2e4ff",
                     "halo": "#11122a", "trace": "#6CC4F5", "trace_case": "#0c1733",
                     "position": "#E0372F", "radar": "#E0372F"},
        "tailles": {"trace_px": 8, "batiments_opacite": 0.9},
        "polices": {"noms_villes": {"famille": "barlow", "graisse": 700}},
    }
    jour = {
        "couleurs": {"bg": "#a9c6a2", "earth": "#a9c6a2", "major": "#ffffff", "city": "#20303f",
                     "halo": "#ffffff", "trace": "#1c6fb0", "position": "#c21f17", "radar": "#c21f17"},
        "tailles": {"trace_px": 8, "batiments_opacite": 0.9},
        "polices": {"noms_villes": {"famille": "barlow", "graisse": 700}},
    }
    base = {"v": 1, "nom": "Mon thème", "base": "igor", "variantes": {"nuit": nuit, "jour": jour}}
    base.update(over)
    return base


# ----- vérification : ce qui passe -----
def test_theme_valide():
    clean, notices = T.verifier_theme(theme_igor())
    assert clean["nom"] == "Mon thème" and clean["base"] == "igor"
    assert set(clean["variantes"]) == {"nuit", "jour"}
    assert clean["variantes"]["nuit"]["couleurs"]["trace"] == "#6CC4F5"
    assert notices == []


def test_usage_facultatif_et_ferme():
    """L'usage (conduite, ville, randonnée, transports) : facultatif, dans une liste fermée."""
    clean, _ = T.verifier_theme(theme_igor())
    assert "usage" not in clean
    clean, _ = T.verifier_theme(theme_igor(usage="randonnee"))
    assert clean["usage"] == "randonnee"
    for mauvais in ("javascript", "", 3, None, "Randonnee"):
        with pytest.raises(T.ThemeRefused):
            T.verifier_theme(theme_igor(usage=mauvais))


def test_rgba_accepte():
    th = theme_igor()
    th["variantes"]["nuit"]["couleurs"]["trace"] = "rgba(108, 196, 245, 0.8)"
    clean, _ = T.verifier_theme(th)
    assert clean["variantes"]["nuit"]["couleurs"]["trace"].startswith("rgba(")


def test_couche_inconnue_ignoree_en_le_disant():
    th = theme_igor()
    th["variantes"]["nuit"]["couleurs"]["une_couche_de_demain"] = "#123456"
    clean, notices = T.verifier_theme(th)
    assert "une_couche_de_demain" not in clean["variantes"]["nuit"]["couleurs"]
    assert any("une_couche_de_demain" in n for n in notices)


# ----- vérification : ce qui est refusé (la surface d'attaque) -----
@pytest.mark.parametrize("mauvaise", [
    "url(https://exemple/x.png)",
    "javascript:alert(1)",
    "expression(1)",
    "<script>",
    "#12",                       # trop court
    "#1234567",                  # longueur impossible
    "rgba(300, 0, 0, 1)",        # hors bornes
    ["interpolate", 0],          # une expression
    {"stops": []},               # un objet
    "red",                       # un mot n'est pas accepté (liste fermée)
])
def test_couleur_refusee(mauvaise):
    th = theme_igor()
    th["variantes"]["nuit"]["couleurs"]["trace"] = mauvaise
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(th)


def test_section_inconnue_refusee():
    th = theme_igor()
    th["variantes"]["nuit"]["script"] = "rm -rf"
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(th)


def test_cle_racine_inconnue_refusee():
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(theme_igor(sources={"x": 1}))


def test_nombre_hors_bornes_refuse():
    th = theme_igor()
    th["variantes"]["nuit"]["tailles"]["trace_px"] = 999
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(th)


def test_police_inconnue_refusee():
    th = theme_igor()
    th["variantes"]["nuit"]["polices"]["noms_villes"] = {"famille": "comic", "graisse": 400}
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(th)


def test_base_inconnue_refusee():
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(theme_igor(base="google"))


def test_il_faut_les_deux_variantes():
    th = theme_igor()
    del th["variantes"]["jour"]
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(th)


# ----- base Standard : propriétés seulement + repères d'Igor -----
def theme_standard():
    var = {
        "standard": {"lightPreset": "night", "theme": "faded", "show3dObjects": True, "colorRoads": "#8c90c2"},
        "igor": {"couleurs": {"trace": "#6CC4F5", "position": "#E0372F"}, "tailles": {"trace_px": 8}},
    }
    return {"v": 1, "nom": "Standard à moi", "base": "standard", "variantes": {"nuit": var, "jour": dict(var)}}


def test_standard_valide():
    clean, _ = T.verifier_theme(theme_standard())
    assert clean["variantes"]["nuit"]["standard"]["lightPreset"] == "night"
    assert clean["variantes"]["nuit"]["igor"]["couleurs"]["trace"] == "#6CC4F5"


def test_standard_refuse_une_couche_de_fond():
    th = theme_standard()
    th["variantes"]["nuit"]["igor"]["couleurs"]["water"] = "#000000"  # le fond n'est pas réglable sous Standard
    clean, notices = T.verifier_theme(th)
    assert "water" not in clean["variantes"]["nuit"]["igor"]["couleurs"]
    assert any("water" in n for n in notices)


def test_standard_bool_strict():
    th = theme_standard()
    th["variantes"]["nuit"]["standard"]["show3dObjects"] = "oui"
    with pytest.raises(T.ThemeRefused):
        T.verifier_theme(th)


def test_standard_ne_se_traduit_pas_en_tuiles():
    clean, _ = T.verifier_theme(theme_standard())
    with pytest.raises(T.ThemeRefused):
        T.palette_pour(clean, "nuit")


# ----- traduction -----
def test_palette_pour_ne_garde_que_le_fond():
    clean, _ = T.verifier_theme(theme_igor())
    pal = T.palette_pour(clean, "nuit")
    assert pal["bg"] == "#131211" and pal["major"] == "#8c90c2"
    assert "trace" not in pal and "position" not in pal  # dessinés par l'application


def test_overlay_pour_rend_le_trace_et_les_repères():
    clean, _ = T.verifier_theme(theme_igor())
    ov = T.overlay_pour(clean, "nuit")
    assert ov["couleurs"]["trace"] == "#6CC4F5" and ov["couleurs"]["position"] == "#E0372F"
    assert ov["tailles"]["trace_px"] == 8


def test_overlay_pour_standard():
    clean, _ = T.verifier_theme(theme_standard())
    ov = T.overlay_pour(clean, "nuit")
    assert ov["couleurs"]["trace"] == "#6CC4F5"


# ----- lisibilité -----
def test_contraste_et_teinte():
    assert T.contraste("#000000", "#ffffff") == 21.0
    assert T.contraste("#ffffff", "#ffffff") == 1.0
    assert T.ecart_teinte("#ff0000", "#0000ff") > 0.3
    assert T.ecart_teinte("#808080", "#808080") == 0.0


def test_controle_un_theme_lisible():
    clean, _ = T.verifier_theme(theme_igor())
    r = T.controle_theme(clean)
    assert r["lisible"] is True
    nuit = r["variantes"]["nuit"]
    assert nuit["limites"] == []


def test_controle_avertit_un_trace_illisible():
    th = theme_igor()
    # Un tracé de la même couleur que les routes et le sol : illisible, et trop fin.
    th["variantes"]["nuit"]["couleurs"]["trace"] = "#8c90c2"
    th["variantes"]["nuit"]["couleurs"]["trace_case"] = "#8c90c2"
    th["variantes"]["nuit"]["couleurs"]["major"] = "#8c90c2"
    th["variantes"]["nuit"]["couleurs"]["earth"] = "#8c90c2"
    th["variantes"]["nuit"]["couleurs"]["bg"] = "#8c90c2"
    th["variantes"]["nuit"]["tailles"]["trace_px"] = 3
    clean, _ = T.verifier_theme(th)
    r = T.controle_lisibilite(clean, "nuit")
    assert r["lisible"] is False
    assert "tracé / routes" in r["limites"]
    assert "épaisseur du tracé" in r["limites"]


def test_lisere_rattrape_un_trace_juste():
    th = theme_igor()
    th["variantes"]["nuit"]["couleurs"]["trace"] = "#8c90c2"
    th["variantes"]["nuit"]["couleurs"]["major"] = "#8c90c2"
    th["variantes"]["nuit"]["couleurs"]["trace_case"] = "#000000"  # un liseré noir sauve la lecture
    clean, _ = T.verifier_theme(th)
    r = T.controle_lisibilite(clean, "nuit")
    trace_routes = next(c for c in r["controles"] if c["nom"] == "tracé / routes")
    assert trace_routes["ok"] is True and trace_routes.get("par_lisere") is True

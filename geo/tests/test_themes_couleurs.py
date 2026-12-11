"""Les couleurs des thèmes par usage (croquis 94) : la table, et les contrastes mesurés.

Les seuils : les noms ≥ 4,5:1 sur leur halo (WCAG AA) ; l'itinéraire se distingue des routes
par la CLARTÉ (≥ 2:1) ou par son liseré (≥ 3:1), jamais par la seule teinte (daltonisme) ; le
contrôle de lisibilité d'Igor dit « lisible » de nuit ET de jour."""
from __future__ import annotations

import re

import pytest

from igor_geo import themes as T
from igor_geo import themes_defauts as D

USAGES = ("conduite", "ville", "randonnee", "transports")
HEX = re.compile(r"^#[0-9a-f]{6}$")


def _par_id():
    return {d["id"]: d["theme"] for d in D.defauts()}


def test_la_table_est_entiere_et_fermee():
    """Chaque usage, chaque variante : exactement les 34 couleurs connues, en #rrggbb (rgba pour la région)."""
    assert set(D.PALETTES_USAGE) == set(USAGES)
    for u in USAGES:
        assert set(D.PALETTES_USAGE[u]) == {"nuit", "jour"}
        for v, c in D.PALETTES_USAGE[u].items():
            assert set(c) == T.COULEURS_IGOR, (u, v)
            for k, val in c.items():
                if k == "region":
                    assert val.startswith("rgba("), (u, v)
                else:
                    assert HEX.match(val), (u, v, k, val)


def test_les_themes_servis_sont_la_table():
    th = _par_id()
    for u in USAGES:
        t = th[f"depart:{u}"]
        assert t["usage"] == u
        for v in ("nuit", "jour"):
            assert t["variantes"][v]["couleurs"] == D.PALETTES_USAGE[u][v]


def test_quelques_valeurs_de_la_table():
    """Les repères gardent les couleurs d'Igor ; ce qui fait l'usage est à sa place."""
    P = D.PALETTES_USAGE
    for u in USAGES:
        assert P[u]["nuit"]["position"] == "#e0372f" and P[u]["nuit"]["radar"] == "#e2a94a" and P[u]["nuit"]["pin"] == "#59d0e0"
        assert P[u]["nuit"]["city"] == "#ece7de" and P[u]["jour"]["city"] == "#131211"
    assert P["ville"]["nuit"]["trace"] == "#6cc4f5" and P["randonnee"]["nuit"]["trace"] == "#6cc4f5"
    assert P["conduite"]["nuit"]["trace"] == "#8fd3fa"           # le bleu d'Igor éclairci : l'itinéraire le plus clair
    assert P["transports"]["nuit"]["rail"] == "#9b73d6"          # le violet d'Igor
    assert P["randonnee"]["nuit"]["path"] == "#8f8470"           # sable, plus l'ambre des radars
    assert D.COURBES_USAGE == {"nuit": {"couleur": "#8c7a5b", "opacite": 0.5}, "jour": {"couleur": "#9a7b4f", "opacite": 0.45}}


@pytest.mark.parametrize("u", USAGES)
@pytest.mark.parametrize("v", ("nuit", "jour"))
def test_les_noms_se_lisent(u, v):
    c = D.PALETTES_USAGE[u][v]
    for texte, fond in (("city", "cityhalo"), ("quarter", "halo"), ("wlabel", "halo"), ("glabel", "halo")):
        assert T.contraste(c[texte], c[fond]) >= 4.5, (u, v, texte)
    # Le halo est le sol : le nom se lit aussi là où le halo est mince.
    assert T.contraste(c["city"], c["earth"]) >= 4.5 and T.contraste(c["quarter"], c["earth"]) >= 4.5


@pytest.mark.parametrize("u", USAGES)
@pytest.mark.parametrize("v", ("nuit", "jour"))
def test_l_itineraire_se_distingue_sans_la_teinte(u, v):
    c = D.PALETTES_USAGE[u][v]
    for route in ("major", "hw"):
        assert T.contraste(c["trace"], c[route]) >= 2.0 or T.contraste(c["trace_case"], c[route]) >= 3.0, (u, v, route)
    assert T.contraste(c["trace"], c["earth"]) >= 3.0, (u, v)


@pytest.mark.parametrize("u", USAGES)
def test_le_controle_d_igor_dit_lisible(u):
    clean, _ = T.verifier_theme(_par_id()[f"depart:{u}"])
    ctl = T.controle_theme(clean)
    assert ctl["variantes"]["nuit"]["niveau"] == 2 and ctl["variantes"]["jour"]["niveau"] == 2, ctl


def test_ce_que_chaque_usage_met_en_avant():
    P = D.PALETTES_USAGE
    # Conduite : les routes se voient de loin, les bâtiments presque pas ; l'itinéraire plus clair que les routes.
    n = P["conduite"]["nuit"]
    assert T.contraste(n["major"], n["earth"]) >= 4.0 and T.contraste(n["hw"], n["earth"]) >= 4.5
    assert T.contraste(n["bld"], n["earth"]) < 1.2
    assert T.luminance(n["trace"]) > T.luminance(n["major"]) and T.luminance(n["trace"]) > T.luminance(n["hw"])
    # Ville : les bâtiments ressortent plus qu'en Conduite.
    assert T.contraste(P["ville"]["nuit"]["bld"], P["ville"]["nuit"]["earth"]) > 1.4
    # Randonnée : les chemins se voient, la forêt et l'eau aussi, les routes restent en retrait.
    for v in ("nuit", "jour"):
        r = P["randonnee"][v]
        assert T.contraste(r["path"], r["earth"]) >= 3.0
        assert T.contraste(r["wood"], r["earth"]) >= 1.3 and T.contraste(r["water"], r["earth"]) >= 1.4
    assert T.contraste(P["randonnee"]["nuit"]["major"], P["randonnee"]["nuit"]["earth"]) < T.contraste(P["ville"]["nuit"]["major"], P["ville"]["nuit"]["earth"])
    # Transports : les rails ressortent, les routes s'effacent, et le rail ne se confond pas avec l'itinéraire.
    for v in ("nuit", "jour"):
        t = P["transports"][v]
        assert T.contraste(t["rail"], t["earth"]) >= 3.0
        assert T.contraste(t["major"], t["earth"]) < 1.6
        assert T.contraste(t["rail"], t["trace"]) >= 2.0


def test_la_lumiere_des_batiments_suit_le_theme():
    """De nuit, la lumière des bâtiments en relief prend la couleur des noms du thème (un thème chaud
    n'est plus teinté de lavande) ; la carte de secours seule garde sa lumière lavande, le jour reste blanc."""
    import fallback as F

    assert F.style("t", "g", "nuit")["light"]["color"] == "#b9bdf0"
    assert F.style("t", "g", "jour", palette=D.PALETTES_USAGE["ville"]["jour"])["light"]["color"] == "#ffffff"
    for u in USAGES:
        pal = T.palette_pour(_par_id()[f"depart:{u}"], "nuit")
        assert F.style("t", "g", "nuit", palette=pal)["light"]["color"] == "#ece7de"

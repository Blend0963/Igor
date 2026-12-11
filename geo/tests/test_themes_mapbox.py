"""Thèmes de carte Lagune et Ardoise : le style Mapbox GL fabriqué par igor-geo
(themes_mapbox.style), sur les données Mapbox Streets v8, sans jeton."""
from __future__ import annotations

import json

import pytest

from igor_geo.themes_mapbox import ETIQUETTES, PALETTES, POLICES, style

BASE = "https://igor.exemple/geo/styles"


@pytest.mark.parametrize("th,v", [("lagune", "jour"), ("lagune", "nuit"), ("ardoise", "jour"), ("ardoise", "nuit")])
def test_couleurs_des_planches(th, v):
    s = style(th, v, "oswald", True, BASE); L = {l["id"]: l for l in s["layers"]}; P = PALETTES[th][v]
    assert L["igor-fond"]["paint"]["background-color"] == P["terre"]
    assert L["igor-eau"]["paint"]["fill-color"] == P["large"]
    assert L["igor-hauts-fonds"]["paint"]["line-color"] == P["hautfond"]
    assert L["igor-axes"]["paint"]["line-color"] == P["axe"]
    assert L["igor-vegetation"]["paint"]["fill-color"] == P["veget"]
    assert ("igor-zone" in L) == (P["zone"] is not None)


def test_palettes_identiques_aux_planches():
    assert PALETTES["lagune"]["jour"]["large"] == "#47AAC1" and PALETTES["lagune"]["nuit"]["terre"] == "#141631"
    assert PALETTES["ardoise"]["jour"]["axe"] == "#F3D9A4" and PALETTES["ardoise"]["nuit"]["large"] == "#1C4650"


def test_aucun_jeton():
    t = json.dumps(style("lagune", "nuit", "oswald", True, BASE))
    assert "access_token" not in t and "pk." not in t and "sk." not in t
    assert json.loads(t)["sources"]["mapbox"]["url"] == "mapbox://mapbox.mapbox-streets-v8"


def test_glyphes_par_la_porte_avec_la_police():
    assert style("ardoise", "jour", "barlow", True, BASE)["glyphs"] == BASE + "/fonts/barlow/{fontstack}/{range}.pbf"


def test_polices_par_niveau():
    L = {l["id"]: l for l in style("lagune", "jour", "oswald", True, BASE)["layers"]}
    assert L["igor-nom-villes"]["layout"]["text-font"] == ["Oswald SemiBold"]
    assert L["igor-nom-quartiers"]["layout"]["text-font"] == ["Oswald Medium"]
    assert L["igor-nom-rues"]["layout"]["text-font"] == ["Oswald Regular"]
    assert L["igor-nom-eau"]["layout"]["text-font"] == ["Crimson Pro Medium Italic"]
    assert L["igor-nom-villes"]["layout"]["text-transform"] == "uppercase"


def test_b3():
    ids = lambda b: [l["id"] for l in style("lagune", "nuit", "oswald", b, BASE)["layers"]]
    assert "igor-batiments-3d" in ids(True) and "igor-batiments-3d" not in ids(False)


def test_point_insertion_sous_les_noms():
    ids = [l["id"] for l in style("lagune", "nuit", "oswald", True, BASE)["layers"]]
    assert ids.index("igor-repere-calques") < min(i for i, x in enumerate(ids) if x.startswith("igor-nom-"))


def test_aucun_sprite_description_lagon():
    s = style("lagune", "jour", "oswald", True, BASE); assert "sprite" not in s
    assert "lagon" in s["metadata"]["igor:description"]


def test_theme_inconnu():
    with pytest.raises(ValueError):
        style("autre", "jour", "oswald", True, BASE)


# ----- en plus du brief : la structure du style -----

def test_identifiants_et_unicite():
    ids = [l["id"] for l in style("lagune", "nuit", "oswald", True, BASE)["layers"]]
    attendus = ["igor-fond", "igor-vegetation", "igor-plage", "igor-zone", "igor-eau", "igor-hauts-fonds",
                "igor-cours-eau", "igor-batiments", "igor-batiments-3d", "igor-rail", "igor-chemins",
                "igor-mineures-lisere", "igor-majeures-lisere", "igor-axes-lisere", "igor-mineures",
                "igor-majeures", "igor-axes", "igor-repere-calques", "igor-nom-rues", "igor-nom-quartiers",
                "igor-nom-villes", "igor-nom-regions", "igor-nom-pays", "igor-nom-eau", "igor-nom-cours-eau"]
    assert set(attendus) <= set(ids) and len(ids) == len(set(ids))
    assert all(i.startswith("igor-") for i in ids)


def test_repere_calques_invisible():
    L = {l["id"]: l for l in style("ardoise", "jour", "oswald", False, BASE)["layers"]}
    r = L["igor-repere-calques"]
    assert r["type"] == "background" and r["paint"]["background-opacity"] == 0


def test_toutes_les_polices_existent_en_glyphes():
    from pathlib import Path
    gl = Path(__file__).resolve().parent.parent / "igor_geo" / "glyphes"
    for p in POLICES:
        s = style("lagune", "jour", p, True, BASE)
        for l in s["layers"]:
            for f in l.get("layout", {}).get("text-font", []):
                assert (gl / f / "0-255.pbf").is_file(), f


def test_etiquettes_recopiees():
    assert ETIQUETTES["lagune"]["nuit"]["loin"] == {"c": "#FFFFFF", "h": "rgba(8,9,30,.85)"}
    assert ETIQUETTES["ardoise"]["jour"]["pres"] == {"c": "#2C2A27", "h": "rgba(248,245,239,.95)"}
    L = {l["id"]: l for l in style("ardoise", "nuit", "barlow", True, BASE)["layers"]}
    assert L["igor-nom-eau"]["paint"]["text-color"] == "#9FE3EC"
    assert L["igor-nom-villes"]["paint"]["text-halo-color"] == "rgba(10,9,8,.88)"


def test_noms_en_francais_dabord():
    L = {l["id"]: l for l in style("lagune", "jour", "oswald", True, BASE)["layers"]}
    for i in ("igor-nom-rues", "igor-nom-villes", "igor-nom-eau"):
        assert L[i]["layout"]["text-field"] == ["coalesce", ["get", "name_fr"], ["get", "name"]]


def test_variante_ou_police_inconnue():
    with pytest.raises(ValueError):
        style("lagune", "aube", "oswald", True, BASE)
    with pytest.raises(ValueError):
        style("lagune", "jour", "din", True, BASE)


def test_toutes_les_couches_sur_streets_v8():
    for l in style("ardoise", "nuit", "oswald", True, BASE)["layers"]:
        if l["type"] != "background":
            assert l["source"] == "mapbox" and l["source-layer"] in {
                "landuse", "landcover", "water", "waterway", "building", "road", "place_label", "natural_label"}

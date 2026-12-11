"""Les thèmes de départ (croquis 75, §3), dans le format vérifié par themes.py.

Depuis le 10 décembre 2026, les premiers sont les thèmes PAR USAGE, dans la palette
d'Igor : Conduite, Ville, Randonnée, Transports ; depuis le 11 décembre (croquis 94),
chacun a sa palette entière (PALETTES_USAGE), réglée pour son usage. Ils portent leur `usage`, que
la carte lit pour allumer ce qui va avec (Randonnée : les sentiers balisés, le relief
et les courbes de niveau). « Contraste de nuit » est devenu Conduite, « Relief » est
devenu Randonnée.

Ils ne se modifient ni ne se suppriment : on les COPIE pour partir d'eux. Ils sont
donnés par igor-geo (`GET /geo/themes/defauts`) pour que le site, l'application et
l'autoradio partent des mêmes. Chaque thème porte deux variantes réglées à la main
(nuit, jour). La base « igor » part de la palette de la carte de secours
(`fallback.PAL`, dont les clés sont justement celles du fond d'un thème d'Igor) ;
« Mapbox Standard » est une base « standard » réglée par ses propriétés.

Pur : aucun réseau. Chaque thème est revérifié par `verifier_theme` dans les essais."""
from __future__ import annotations

from typing import Any

from . import themes as TH


def _pal(variante: str) -> dict[str, str]:
    """La palette du fond de la carte de secours (fallback) pour une variante, copiée."""
    import fallback as F

    return dict(F.PAL["jour" if variante == "jour" else "nuit"])


# Les repères d'Igor (dessinés par l'application), par variante : le tracé bleu à
# liseré sombre, la position rouge (l'œil), les radars ambre.
_OVERLAY = {
    "nuit": {"trace": "#6cc4f5", "trace_case": "#0c1733", "position": "#e0372f", "position_halo": "#131211", "radar": "#e2a94a", "pin": "#59d0e0"},
    "jour": {"trace": "#1c6fb0", "trace_case": "#ffffff", "position": "#c21f17", "position_halo": "#ffffff", "radar": "#b07a1a", "pin": "#2b8fb0"},
}
_TAILLES = {"trace_px": 7.0, "position_px": 22.0, "radar_px": 13.0, "batiments_opacite": 0.9, "batiments_hauteur": 1.0,
            "nom_ville": 22.0, "nom_quartier": 13.0, "nom_eau": 13.0, "nom_region": 20.0, "halo_px": 1.4}
_POLICES = {"noms_villes": {"famille": "barlow", "graisse": 700}, "noms_quartiers": {"famille": "rubik", "graisse": 500},
            "noms_eau": {"famille": "rubik", "graisse": 300}, "noms_vert": {"famille": "rubik", "graisse": 400},
            "noms_region": {"famille": "rubik", "graisse": 300}}


def _variante_igor(variante: str, overrides: dict[str, str] | None = None, tailles: dict[str, float] | None = None) -> dict[str, Any]:
    couleurs = {**_pal(variante), **_OVERLAY[variante]}
    if overrides:
        couleurs.update(overrides)
    return {"couleurs": couleurs, "tailles": {**_TAILLES, **(tailles or {})}, "polices": dict(_POLICES)}


def _theme_igor(nom: str, nuit_over: dict[str, str] | None = None, jour_over: dict[str, str] | None = None,
                tailles: dict[str, float] | None = None) -> dict[str, Any]:
    return {"v": 1, "nom": nom, "base": "igor",
            "variantes": {"nuit": _variante_igor("nuit", nuit_over, tailles), "jour": _variante_igor("jour", jour_over, tailles)}}


# Sobre : gris, peu de couleur (on ternit routes et verdure).
_SOBRE_NUIT = {"water": "#1c2a33", "water2": "#17222a", "park": "#1a1f1b", "grass": "#1d241e", "wood": "#181c19",
               "hw": "#8f8a82", "hwcase": "#2b2926", "major": "#6f6b65", "minor": "#55514c", "border": "#3a3733"}
_SOBRE_JOUR = {"water": "#c9d4da", "park": "#dfe3d8", "grass": "#e3e6dd", "wood": "#d6dccd", "hw": "#d0cbc2",
               "major": "#ffffff", "minor": "#ffffff", "border": "#cfc8bc"}

# Papier : clair et chaud (la nuit en est tirée, assombrie).
_PAPIER_NUIT = {"bg": "#1d1a15", "earth": "#1d1a15", "urban": "#221e18", "water": "#1e3440", "hw": "#c9925a",
                "major": "#9c8f78", "minor": "#5d5446", "city": "#e8dcc6", "quarter": "#bfb19a", "halo": "#1d1a15",
                "trace": "#e07a52", "trace_case": "#3a1a10"}
_PAPIER_JOUR = {"bg": "#f3ead6", "earth": "#f3ead6", "urban": "#efe3cb", "water": "#a8c6c7", "hw": "#d9874a",
                "hwcase": "#9b5a2a", "major": "#f2c98a", "minor": "#fffaf0", "city": "#4a3b2a", "cityhalo": "#f3ead6",
                "quarter": "#7a6650", "halo": "#f3ead6", "trace": "#c0442a", "trace_case": "#fff6e6"}

# Les palettes des thèmes PAR USAGE (croquis 94, 11 décembre 2026) : la table qui fait foi, une
# palette ENTIÈRE par usage et par variante (les 28 couleurs du fond et les 6 repères d'Igor), toutes
# tirées de la palette d'Igor (sol brun-noir chaud #131211 → #181715, texte crème #ece7de, itinéraire
# bleu #6cc4f5, position rouge #e0372f, radars ambre #e2a94a, gares cyan #59d0e0, rails violets #b48ce0).
# Elles ne partent plus de la palette bleu-vert de la carte de secours. Le but de chacune :
# - conduite : routes et itinéraire lisibles de loin, peu de détails, itinéraire le plus clair, nuit douce ;
# - ville : bâtiments, rues, quartiers et lieux lisibles, plus de détails ;
# - randonnee : fond peu saturé pour que les sentiers balisés (leurs couleurs), le relief, les courbes, l'eau
#   et les forêts ressortent ; chemins en sable (plus l'ambre des radars) ;
# - transports : tout estompé, les voies ferrées en violet d'Igor.
# Mesures (essais : tests/test_themes_couleurs.py) : noms ≥ 4,5:1 sur leur halo ; itinéraire distinct des
# routes par la clarté (≥ 2:1) ou par son liseré (≥ 3:1), pas seulement par la teinte (daltonisme).
# Le miroir côté application : `PaletteUsages` (igor-android, commun) ; changer les deux ensemble.
PALETTES_USAGE: dict[str, dict[str, dict[str, str]]] = {
    "conduite": {
        "nuit": {
            "bg": "#0e0d0c", "earth": "#0e0d0c", "urban": "#141312", "field": "#11120f", "grass": "#121510", "park": "#111712",
            "wood": "#101611", "sand": "#1a1812", "water": "#13242e", "water2": "#101e26", "bld": "#1a1917", "bld2": "#1f1d1b",
            "hw": "#b0833a", "hwfar": "#8f7346", "hwcase": "#2e220f", "major": "#7a746b", "minor": "#4a4640", "path": "#35322e",
            "case": "#050505", "rail": "#2e2b28", "city": "#ece7de", "cityhalo": "#0e0d0c", "region": "rgba(236,231,222,0.5)", "quarter": "#b8b1a6",
            "wlabel": "#7fb8d0", "glabel": "#86bf9c", "halo": "#0e0d0c", "border": "#4a463f", "trace": "#8fd3fa", "trace_case": "#06202e",
            "position": "#e0372f", "position_halo": "#0e0d0c", "radar": "#e2a94a", "pin": "#59d0e0",
        },
        "jour": {
            "bg": "#e4dfd5", "earth": "#e4dfd5", "urban": "#ddd7cc", "field": "#e0dccd", "grass": "#dbdccb", "park": "#d3dcc6",
            "wood": "#cdd6bf", "sand": "#e9dfc6", "water": "#b3c8d0", "water2": "#a7bfc9", "bld": "#d6cfc3", "bld2": "#cdc5b8",
            "hw": "#eab95e", "hwfar": "#d9a54a", "hwcase": "#8a6420", "major": "#ffffff", "minor": "#f6f3ee", "path": "#cfc8bb",
            "case": "#a39b8e", "rail": "#bdb6aa", "city": "#131211", "cityhalo": "#f4f0e8", "region": "rgba(19,18,17,0.55)", "quarter": "#45403a",
            "wlabel": "#1f5f7d", "glabel": "#2f5d3c", "halo": "#f4f0e8", "border": "#9a8f7f", "trace": "#1c6fb0", "trace_case": "#ffffff",
            "position": "#c21f17", "position_halo": "#ffffff", "radar": "#9a6510", "pin": "#1d7f8f",
        },
    },
    "ville": {
        "nuit": {
            "bg": "#181715", "earth": "#181715", "urban": "#1d1c1a", "field": "#1b1c17", "grass": "#1a1f1a", "park": "#1a2a20",
            "wood": "#182619", "sand": "#26221a", "water": "#17303b", "water2": "#142a34", "bld": "#38342f", "bld2": "#45403a",
            "hw": "#9a7639", "hwfar": "#7a6038", "hwcase": "#2b2113", "major": "#67625a", "minor": "#4a4640", "path": "#5a554e",
            "case": "#100f0e", "rail": "#4e4a44", "city": "#ece7de", "cityhalo": "#181715", "region": "rgba(236,231,222,0.5)", "quarter": "#d6cfc3",
            "wlabel": "#82c3dd", "glabel": "#86cba0", "halo": "#181715", "border": "#56514a", "trace": "#6cc4f5", "trace_case": "#0c1f2e",
            "position": "#e0372f", "position_halo": "#181715", "radar": "#e2a94a", "pin": "#59d0e0",
        },
        "jour": {
            "bg": "#eeeae2", "earth": "#eeeae2", "urban": "#e8e3d9", "field": "#e6e3d3", "grass": "#dde5d0", "park": "#cfe0c2",
            "wood": "#c3d6b3", "sand": "#ece0c4", "water": "#b0cbd6", "water2": "#a3c2cf", "bld": "#d3cbbe", "bld2": "#c2b9aa",
            "hw": "#eac27a", "hwfar": "#e3b765", "hwcase": "#a77d32", "major": "#ffffff", "minor": "#ffffff", "path": "#d9d1c3",
            "case": "#c4bcae", "rail": "#a8a094", "city": "#131211", "cityhalo": "#f4f0e8", "region": "rgba(19,18,17,0.55)", "quarter": "#3d3934",
            "wlabel": "#1d5e7c", "glabel": "#2c5b39", "halo": "#f4f0e8", "border": "#9a8f7f", "trace": "#1c6fb0", "trace_case": "#ffffff",
            "position": "#c21f17", "position_halo": "#ffffff", "radar": "#9a6510", "pin": "#1d7f8f",
        },
    },
    "randonnee": {
        "nuit": {
            "bg": "#171614", "earth": "#171614", "urban": "#1d1c1a", "field": "#1c1c17", "grass": "#1d241c", "park": "#1d2e22",
            "wood": "#1c3324", "sand": "#2a2519", "water": "#1a3d50", "water2": "#163445", "bld": "#2a2724", "bld2": "#302d29",
            "hw": "#6b5530", "hwfar": "#5a4b33", "hwcase": "#231c11", "major": "#4f4a43", "minor": "#3b3833", "path": "#8f8470",
            "case": "#0f0e0d", "rail": "#3e3a35", "city": "#ece7de", "cityhalo": "#171614", "region": "rgba(236,231,222,0.5)", "quarter": "#b8b1a6",
            "wlabel": "#86c8e2", "glabel": "#8fcfa6", "halo": "#171614", "border": "#4f4a43", "trace": "#6cc4f5", "trace_case": "#06202e",
            "position": "#e0372f", "position_halo": "#171614", "radar": "#e2a94a", "pin": "#59d0e0",
        },
        "jour": {
            "bg": "#ece8df", "earth": "#ece8df", "urban": "#e4dfd5", "field": "#e6e2d0", "grass": "#dce3cf", "park": "#cddcbe",
            "wood": "#bccfa9", "sand": "#eadcbc", "water": "#a3c7d6", "water2": "#94bccd", "bld": "#d8d1c5", "bld2": "#cdc5b8",
            "hw": "#e6c88f", "hwfar": "#dcbd84", "hwcase": "#b39556", "major": "#fbf8f2", "minor": "#f4f0e8", "path": "#9a7d52",
            "case": "#c9c1b4", "rail": "#b0a99d", "city": "#131211", "cityhalo": "#f4f0e8", "region": "rgba(19,18,17,0.55)", "quarter": "#45403a",
            "wlabel": "#1a5a78", "glabel": "#2b5a37", "halo": "#f4f0e8", "border": "#a0968a", "trace": "#1c6fb0", "trace_case": "#ffffff",
            "position": "#c21f17", "position_halo": "#ffffff", "radar": "#9a6510", "pin": "#1d7f8f",
        },
    },
    "transports": {
        "nuit": {
            "bg": "#161514", "earth": "#161514", "urban": "#191817", "field": "#171715", "grass": "#171816", "park": "#171a17",
            "wood": "#161916", "sand": "#1c1a17", "water": "#161d21", "water2": "#13191d", "bld": "#1f1e1c", "bld2": "#242220",
            "hw": "#4d4842", "hwfar": "#423e39", "hwcase": "#1c1b19", "major": "#3b3834", "minor": "#2c2a27", "path": "#262422",
            "case": "#121110", "rail": "#9b73d6", "city": "#ece7de", "cityhalo": "#161514", "region": "rgba(236,231,222,0.45)", "quarter": "#a9a296",
            "wlabel": "#8fb1c0", "glabel": "#93b59f", "halo": "#161514", "border": "#3e3b36", "trace": "#8fd3fa", "trace_case": "#06202e",
            "position": "#e0372f", "position_halo": "#161514", "radar": "#e2a94a", "pin": "#59d0e0",
        },
        "jour": {
            "bg": "#efedea", "earth": "#efedea", "urban": "#ebe9e5", "field": "#ecebe6", "grass": "#e7e9e2", "park": "#e2e7dd",
            "wood": "#dde3d7", "sand": "#efe9dd", "water": "#cdd8dd", "water2": "#c4d1d7", "bld": "#e2dfda", "bld2": "#d9d5cf",
            "hw": "#f6f4f0", "hwfar": "#f6f4f0", "hwcase": "#d4d0c9", "major": "#fbfaf8", "minor": "#fbfaf8", "path": "#e3e0da",
            "case": "#dad6cf", "rail": "#9a78cf", "city": "#131211", "cityhalo": "#f4f2ee", "region": "rgba(19,18,17,0.5)", "quarter": "#4a4640",
            "wlabel": "#3d6070", "glabel": "#3c5c45", "halo": "#f4f2ee", "border": "#b5aea3", "trace": "#0f4f86", "trace_case": "#ffffff",
            "position": "#c21f17", "position_halo": "#ffffff", "radar": "#9a6510", "pin": "#1d7f8f",
        },
    },
}

# Les courbes de niveau du thème Randonnée, que l'application dessine elle-même (mapbox-terrain-v2) :
# brun sable, discrètes, pour ne pas lutter avec les sentiers balisés. Pour mémoire (le miroir de l'application).
COURBES_USAGE = {"nuit": {"couleur": "#8c7a5b", "opacite": 0.5}, "jour": {"couleur": "#9a7b4f", "opacite": 0.45}}


# Les tailles propres à chaque usage (le reste : celles d'Igor). Conduite : un itinéraire épais, des
# bâtiments discrets ; Ville : les quartiers plus grands, les bâtiments pleins ; Transports : bâtiments discrets.
_TAILLES_USAGE: dict[str, dict[str, float]] = {
    "conduite": {"trace_px": 10.0, "batiments_opacite": 0.6},
    "ville": {"nom_quartier": 15.0, "batiments_hauteur": 1.2, "batiments_opacite": 1.0},
    "randonnee": {},
    "transports": {"batiments_opacite": 0.6},
}


def _theme_usage(nom: str, usage: str) -> dict[str, Any]:
    """Un thème par usage : sa palette entière (PALETTES_USAGE), copiée, pour chaque variante."""
    variantes = {v: {"couleurs": dict(PALETTES_USAGE[usage][v]), "tailles": {**_TAILLES, **_TAILLES_USAGE[usage]},
                     "polices": dict(_POLICES)} for v in ("nuit", "jour")}
    return {"v": 1, "nom": nom, "base": "igor", "variantes": variantes, "usage": usage}


def _theme_standard() -> dict[str, Any]:
    var = {
        "standard": {"lightPreset": "night", "theme": "default", "show3dObjects": True,
                     "showPlaceLabels": True, "showRoadLabels": True,
                     "showPointOfInterestLabels": False, "showTransitLabels": False},
        "igor": {"couleurs": {"trace": "#6cc4f5", "trace_case": "#0c1733", "position": "#e0372f", "radar": "#e2a94a"},
                 "tailles": {"trace_px": 7.0, "position_px": 22.0, "radar_px": 13.0}},
    }
    jour = {"standard": {**var["standard"], "lightPreset": "day"},
            "igor": {"couleurs": {"trace": "#1c6fb0", "trace_case": "#ffffff", "position": "#c21f17", "radar": "#b07a1a"},
                     "tailles": {"trace_px": 7.0, "position_px": 22.0, "radar_px": 13.0}}}
    return {"v": 1, "nom": "Mapbox Standard", "base": "standard", "variantes": {"nuit": var, "jour": jour}}


def defauts() -> list[dict[str, Any]]:
    """Les thèmes de départ, chacun avec un identifiant « depart:<clé> » (ni modifiable ni supprimable) :
    d'abord les quatre par usage, puis les autres."""
    return [
        {"id": "depart:conduite", "ligne": "pour conduire : routes et itinéraire lisibles de loin, peu de détails",
         "theme": _theme_usage("Conduite", "conduite")},
        {"id": "depart:ville", "ligne": "pour la ville : bâtiments, rues et quartiers en avant",
         "theme": _theme_usage("Ville", "ville")},
        {"id": "depart:randonnee", "ligne": "pour marcher : sentiers balisés, relief et courbes de niveau",
         "theme": _theme_usage("Randonnée", "randonnee")},
        {"id": "depart:transports", "ligne": "pour le train et le métro : voies ferrées en avant, le reste estompé",
         "theme": _theme_usage("Transports", "transports")},
        {"id": "depart:igor", "ligne": "la palette « Atelier » d'Explorer, nuit et jour", "theme": _theme_igor("Igor")},
        {"id": "depart:sobre", "ligne": "gris, peu de couleur", "theme": _theme_igor("Sobre", _SOBRE_NUIT, _SOBRE_JOUR)},
        {"id": "depart:papier", "ligne": "clair et chaud, comme une carte imprimée", "theme": _theme_igor("Papier", _PAPIER_NUIT, _PAPIER_JOUR)},
        {"id": "depart:standard", "ligne": "le style 3D éclairé de Mapbox, réglé par ses propriétés", "theme": _theme_standard()},
    ]

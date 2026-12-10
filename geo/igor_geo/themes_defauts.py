"""Les thèmes de départ (croquis 75, §3), dans le format vérifié par themes.py.

Depuis le 10 décembre 2026, les premiers sont les thèmes PAR USAGE, dans la palette
d'Igor : Conduite (nuit), Ville, Randonnée, Transports. Ils portent leur `usage`, que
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
                tailles: dict[str, float] | None = None, usage: str | None = None) -> dict[str, Any]:
    th: dict[str, Any] = {"v": 1, "nom": nom, "base": "igor",
                          "variantes": {"nuit": _variante_igor("nuit", nuit_over, tailles), "jour": _variante_igor("jour", jour_over, tailles)}}
    if usage:
        th["usage"] = usage
    return th


# Sobre : gris, peu de couleur (on ternit routes et verdure).
_SOBRE_NUIT = {"water": "#1c2a33", "water2": "#17222a", "park": "#1a1f1b", "grass": "#1d241e", "wood": "#181c19",
               "hw": "#8f8a82", "hwcase": "#2b2926", "major": "#6f6b65", "minor": "#55514c", "border": "#3a3733"}
_SOBRE_JOUR = {"water": "#c9d4da", "park": "#dfe3d8", "grass": "#e3e6dd", "wood": "#d6dccd", "hw": "#d0cbc2",
               "major": "#ffffff", "minor": "#ffffff", "border": "#cfc8bc"}

# Contraste de nuit : sol noir, routes claires, tracé épais et vif (pour conduire).
_CONTRASTE_NUIT = {"bg": "#000000", "earth": "#000000", "urban": "#050505", "water": "#06243b",
                   "hw": "#ffd27a", "major": "#e8e2d6", "minor": "#bdb6aa", "city": "#ffffff", "quarter": "#f0ebe2",
                   "halo": "#000000", "trace": "#59d0e0", "trace_case": "#003038"}
_CONTRASTE_JOUR = {"major": "#ffffff", "minor": "#ffffff", "city": "#000000", "cityhalo": "#f4f0e8", "quarter": "#2a2722",
                   "trace": "#0067b0", "trace_case": "#ffffff"}

# Papier : clair et chaud (la nuit en est tirée, assombrie).
_PAPIER_NUIT = {"bg": "#1d1a15", "earth": "#1d1a15", "urban": "#221e18", "water": "#1e3440", "hw": "#c9925a",
                "major": "#9c8f78", "minor": "#5d5446", "city": "#e8dcc6", "quarter": "#bfb19a", "halo": "#1d1a15",
                "trace": "#e07a52", "trace_case": "#3a1a10"}
_PAPIER_JOUR = {"bg": "#f3ead6", "earth": "#f3ead6", "urban": "#efe3cb", "water": "#a8c6c7", "hw": "#d9874a",
                "hwcase": "#9b5a2a", "major": "#f2c98a", "minor": "#fffaf0", "city": "#4a3b2a", "cityhalo": "#f3ead6",
                "quarter": "#7a6650", "halo": "#f3ead6", "trace": "#c0442a", "trace_case": "#fff6e6"}

# Randonnée : verdure franche, chemins en ambre d'Igor (les sentiers balisés, le relief
# et les courbes de niveau sont allumés par la carte, d'après l'usage).
_RANDO_NUIT = {"wood": "#1b4a28", "park": "#1d4a2a", "grass": "#1f3a24", "path": "#e2a94a"}
_RANDO_JOUR = {"wood": "#9fc286", "park": "#bcd6a4", "grass": "#cfe0bd", "path": "#b07a1a"}

# Ville : les bâtiments et les noms des quartiers en avant, le reste sobre.
_VILLE_NUIT = {"bld": "#34312d", "bld2": "#25231f", "quarter": "#ece7de", "city": "#ece7de", "park": "#1a2a1e"}
_VILLE_JOUR = {"bld": "#d9d2c6", "bld2": "#c4bcae", "quarter": "#2a2722", "city": "#131211", "cityhalo": "#f4f0e8"}

# Transports : les voies ferrées en violet d'Igor, les routes ternies (comme Sobre).
_TRANSPORTS_NUIT = {**_SOBRE_NUIT, "rail": "#b48ce0"}
_TRANSPORTS_JOUR = {**_SOBRE_JOUR, "rail": "#7a52b0"}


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
        {"id": "depart:conduite", "ligne": "pour conduire de nuit : sol noir, routes claires, tracé épais",
         "theme": _theme_igor("Conduite", _CONTRASTE_NUIT, _CONTRASTE_JOUR, {"trace_px": 10.0}, usage="conduite")},
        {"id": "depart:ville", "ligne": "pour la ville : bâtiments et quartiers en avant",
         "theme": _theme_igor("Ville", _VILLE_NUIT, _VILLE_JOUR, {"nom_quartier": 15.0, "batiments_hauteur": 1.2}, usage="ville")},
        {"id": "depart:randonnee", "ligne": "pour marcher : sentiers balisés, relief et courbes de niveau",
         "theme": _theme_igor("Randonnée", _RANDO_NUIT, _RANDO_JOUR, usage="randonnee")},
        {"id": "depart:transports", "ligne": "pour le train et le métro : voies ferrées en avant, routes ternies",
         "theme": _theme_igor("Transports", _TRANSPORTS_NUIT, _TRANSPORTS_JOUR, usage="transports")},
        {"id": "depart:igor", "ligne": "la palette « Atelier » d'Explorer, nuit et jour", "theme": _theme_igor("Igor")},
        {"id": "depart:sobre", "ligne": "gris, peu de couleur", "theme": _theme_igor("Sobre", _SOBRE_NUIT, _SOBRE_JOUR)},
        {"id": "depart:papier", "ligne": "clair et chaud, comme une carte imprimée", "theme": _theme_igor("Papier", _PAPIER_NUIT, _PAPIER_JOUR)},
        {"id": "depart:standard", "ligne": "le style 3D éclairé de Mapbox, réglé par ses propriétés", "theme": _theme_standard()},
    ]

"""Le thème de la carte d'Igor : le format du fichier, sa vérification stricte,
la traduction d'un style d'Igor en palette de la carte de secours / des tuiles,
et le contrôle de lisibilité (pour AVERTIR, jamais pour basculer d'office).

Un thème ne contient QUE des couleurs, des nombres (tailles) et deux polices
connues (Barlow, Rubik), en deux variantes réglées à la main (« nuit », « jour »).
Deux bases :
- « igor » : réglable couche par couche ; igor-geo le traduit en style complet
  pour la carte de secours et pour les tuiles de Mapbox ;
- « standard » : Mapbox Standard réglé par ses seules propriétés, avec le tracé,
  la position et les repères d'Igor par-dessus.

Vie privée et sécurité : la vérification est une liste fermée. Toute URL, tout
script, toute expression (liste/objet là où l'on attend une couleur ou un
nombre), toute valeur hors bornes est REFUSÉE. Les couches inconnues (des clés
de couleur/taille qu'une version future ajouterait) sont ignorées en le disant ;
toute section inconnue est refusée. Ce module est pur (aucun aiohttp, aucun
réseau, aucun fichier) : il se teste seul."""
from __future__ import annotations

import math
import re
import unicodedata
from typing import Any

V = 1
NOM_MAX = 60
MAX_VARIANTES = ("nuit", "jour")
# L'usage d'un thème (facultatif) : ce que la carte allume avec lui (Randonnée : sentiers,
# relief, courbes de niveau). Une liste fermée, comme le reste.
USAGES = ("conduite", "ville", "randonnee", "transports")

# ----- les emplacements de couleur (liste fermée) -----
# Les couches d'Igor, rangées par familles ; les mêmes clés que la palette de la
# carte de secours (fallback.PAL), pour que la traduction soit une simple fusion.
FOND_COULEURS = {
    # eau / terre / végétation / relief
    "bg", "earth", "water", "water2", "park", "grass", "wood", "field", "sand",
    # ville et bâtiments
    "urban", "bld", "bld2",
    # routes par classe
    "hw", "hwcase", "hwfar", "major", "minor", "path", "case", "rail",
    # noms et frontières
    "city", "cityhalo", "region", "quarter", "wlabel", "glabel", "halo", "border",
}
# Le tracé, la position et les repères d'Igor : dessinés par l'application
# PAR-DESSUS le fond (jamais dans les tuiles), communs aux deux bases.
OVERLAY_COULEURS = {"trace", "trace_case", "position", "position_halo", "radar", "pin"}
COULEURS_IGOR = FOND_COULEURS | OVERLAY_COULEURS

# ----- les tailles (nombres bornés) -----
TAILLES_FOND = {
    "batiments_opacite": (0.3, 1.0),
    "batiments_hauteur": (0.0, 3.0),   # facteur sur la hauteur des volumes
    "nom_ville": (8.0, 32.0),
    "nom_quartier": (6.0, 24.0),
    "nom_eau": (6.0, 24.0),
    "nom_region": (8.0, 40.0),
    "halo_px": (0.0, 4.0),
}
TAILLES_OVERLAY = {
    "trace_px": (2.0, 16.0),           # épaisseur du tracé au zoom 16
    "position_px": (6.0, 40.0),
    "radar_px": (6.0, 40.0),
}
TAILLES_IGOR = {**TAILLES_FOND, **TAILLES_OVERLAY}

# ----- les polices (deux familles connues, une graisse de la liste) -----
FAMILLES = ("barlow", "rubik")
GRAISSES = (300, 400, 500, 600, 700)
POLICES_SLOTS = {"noms_villes", "noms_quartiers", "noms_eau", "noms_vert", "noms_region"}

# ----- Mapbox Standard : ses seules propriétés (sous-ensemble sûr) -----
# « La liste exacte dépend de la version du style » : on n'accepte qu'un
# sous-ensemble fermé et borné. L'éditeur ferme ces familles (cadenas).
STANDARD_ENUMS = {
    "lightPreset": ("dawn", "day", "dusk", "night"),
    "theme": ("default", "faded", "monochrome"),
}
STANDARD_BOOLS = {
    "show3dObjects", "showPlaceLabels", "showRoadLabels",
    "showPointOfInterestLabels", "showTransitLabels", "showPedestrianRoads",
}
STANDARD_COULEURS = {
    "colorMotorways", "colorRoads", "colorTrunks", "colorPlaceLabels",
    "colorRoadLabels", "colorWater", "colorGreenspace", "colorAdminBoundaries",
    "colorBuildingHighlight", "colorBuildingSelect",
}

COULEUR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
RGBA_RE = re.compile(r"^rgba?\(([^()]{1,64})\)$")


class ThemeRefused(ValueError):
    """Un thème refusé : le message (en français) ne cite jamais une valeur dangereuse."""


# ----- vérification stricte des valeurs -----
def _is_num(v: Any) -> bool:
    return not isinstance(v, bool) and isinstance(v, (int, float)) and math.isfinite(v)


def verifier_couleur(v: Any, quoi: str) -> str:
    """Une couleur : #hex (3/4/6/8) ou rgb()/rgba() à composantes bornées. Rien d'autre.
    Pas d'URL, pas d'expression, pas de liste ni d'objet : la seule surface d'attaque."""
    if not isinstance(v, str) or len(v) > 64:
        raise ThemeRefused(f"{quoi} : une couleur doit être un texte court")
    s = v.strip()
    if COULEUR_RE.match(s):
        return s
    m = RGBA_RE.match(s)
    if m:
        parts = [p.strip() for p in m.group(1).split(",")]
        if len(parts) in (3, 4):
            try:
                nums = [float(p) for p in parts]
            except ValueError:
                nums = None
            if nums and all(math.isfinite(n) for n in nums):
                rgb_ok = all(0 <= n <= 255 for n in nums[:3])
                a_ok = len(nums) == 3 or 0 <= nums[3] <= 1
                if rgb_ok and a_ok:
                    return s
    raise ThemeRefused(f"{quoi} : couleur non reconnue (seuls #hex et rgb()/rgba() sont acceptés)")


def verifier_nombre(v: Any, bornes: tuple[float, float], quoi: str) -> float:
    if not _is_num(v):
        raise ThemeRefused(f"{quoi} : un nombre est attendu")
    lo, hi = bornes
    if not lo <= float(v) <= hi:
        raise ThemeRefused(f"{quoi} : hors bornes ({lo} à {hi})")
    return round(float(v), 4)


def verifier_police(v: Any, quoi: str) -> dict[str, Any]:
    """{famille: barlow|rubik, graisse: 300..700}. Objet strict (exactement ces deux clés)."""
    if not isinstance(v, dict) or set(v.keys()) - {"famille", "graisse"}:
        raise ThemeRefused(f"{quoi} : une police s'écrit {{famille, graisse}}")
    fam = v.get("famille")
    if fam not in FAMILLES:
        raise ThemeRefused(f"{quoi} : famille inconnue (barlow ou rubik)")
    gr = v.get("graisse", 400)
    if isinstance(gr, bool) or gr not in GRAISSES:
        raise ThemeRefused(f"{quoi} : graisse hors de la liste (300 à 700)")
    return {"famille": fam, "graisse": int(gr)}


def _texte_sur_une_ligne(v: Any, most: int, quoi: str) -> str:
    if not isinstance(v, str):
        raise ThemeRefused(f"{quoi} : un texte est attendu")
    s = " ".join(v.split())
    if not s or len(s) > most or any(unicodedata.category(ch)[0] in "C" for ch in s):
        raise ThemeRefused(f"{quoi} : texte refusé")
    return s


def _couleurs(brut: Any, permis: set[str], quoi: str, notices: list[str]) -> dict[str, str]:
    if not isinstance(brut, dict):
        raise ThemeRefused(f"{quoi} : les couleurs forment un objet")
    out: dict[str, str] = {}
    for k, val in brut.items():
        if not isinstance(k, str):
            raise ThemeRefused(f"{quoi} : nom de couche illisible")
        if k not in permis:
            # Une couche inconnue (version future) : ignorée, mais on le dit.
            notices.append(f"couche de couleur inconnue ignorée : {quoi}.{k}")
            continue
        out[k] = verifier_couleur(val, f"{quoi}.{k}")
    return out


def _tailles(brut: Any, permis: dict[str, tuple[float, float]], quoi: str, notices: list[str]) -> dict[str, float]:
    if not isinstance(brut, dict):
        raise ThemeRefused(f"{quoi} : les tailles forment un objet")
    out: dict[str, float] = {}
    for k, val in brut.items():
        if not isinstance(k, str):
            raise ThemeRefused(f"{quoi} : nom de taille illisible")
        if k not in permis:
            notices.append(f"taille inconnue ignorée : {quoi}.{k}")
            continue
        out[k] = verifier_nombre(val, permis[k], f"{quoi}.{k}")
    return out


def _polices(brut: Any, quoi: str, notices: list[str]) -> dict[str, Any]:
    if not isinstance(brut, dict):
        raise ThemeRefused(f"{quoi} : les polices forment un objet")
    out: dict[str, Any] = {}
    for k, val in brut.items():
        if not isinstance(k, str):
            raise ThemeRefused(f"{quoi} : nom de police illisible")
        if k not in POLICES_SLOTS:
            notices.append(f"police inconnue ignorée : {quoi}.{k}")
            continue
        out[k] = verifier_police(val, f"{quoi}.{k}")
    return out


def _standard(brut: Any, quoi: str, notices: list[str]) -> dict[str, Any]:
    if not isinstance(brut, dict):
        raise ThemeRefused(f"{quoi} : les propriétés de Standard forment un objet")
    out: dict[str, Any] = {}
    for k, val in brut.items():
        if not isinstance(k, str):
            raise ThemeRefused(f"{quoi} : propriété illisible")
        if k in STANDARD_ENUMS:
            if val not in STANDARD_ENUMS[k]:
                raise ThemeRefused(f"{quoi}.{k} : valeur hors de la liste")
            out[k] = val
        elif k in STANDARD_BOOLS:
            if not isinstance(val, bool):
                raise ThemeRefused(f"{quoi}.{k} : vrai ou faux")
            out[k] = val
        elif k in STANDARD_COULEURS:
            out[k] = verifier_couleur(val, f"{quoi}.{k}")
        else:
            notices.append(f"propriété Standard inconnue ignorée : {quoi}.{k}")
    return out


def _variante_igor(brut: Any, quoi: str, notices: list[str]) -> dict[str, Any]:
    if not isinstance(brut, dict) or set(brut.keys()) - {"couleurs", "tailles", "polices"}:
        raise ThemeRefused(f"{quoi} : une variante d'un thème d'Igor n'a que couleurs, tailles, polices")
    return {
        "couleurs": _couleurs(brut.get("couleurs", {}), COULEURS_IGOR, f"{quoi}.couleurs", notices),
        "tailles": _tailles(brut.get("tailles", {}), TAILLES_IGOR, f"{quoi}.tailles", notices),
        "polices": _polices(brut.get("polices", {}), f"{quoi}.polices", notices),
    }


def _variante_standard(brut: Any, quoi: str, notices: list[str]) -> dict[str, Any]:
    if not isinstance(brut, dict) or set(brut.keys()) - {"standard", "igor"}:
        raise ThemeRefused(f"{quoi} : une variante Standard n'a que « standard » et « igor »")
    igor = brut.get("igor", {})
    if not isinstance(igor, dict) or set(igor.keys()) - {"couleurs", "tailles"}:
        raise ThemeRefused(f"{quoi}.igor : seulement couleurs et tailles (le tracé et les repères)")
    return {
        "standard": _standard(brut.get("standard", {}), f"{quoi}.standard", notices),
        "igor": {
            "couleurs": _couleurs(igor.get("couleurs", {}), OVERLAY_COULEURS, f"{quoi}.igor.couleurs", notices),
            "tailles": _tailles(igor.get("tailles", {}), TAILLES_OVERLAY, f"{quoi}.igor.tailles", notices),
        },
    }


def verifier_theme(brut: Any) -> tuple[dict[str, Any], list[str]]:
    """Le thème vérifié (nettoyé, sans rien d'inconnu) et la liste des couches ignorées.
    ThemeRefused si une valeur sort de la liste fermée ou des bornes."""
    notices: list[str] = []
    if not isinstance(brut, dict):
        raise ThemeRefused("thème refusé : un objet est attendu")
    inconnues = set(brut.keys()) - {"v", "nom", "base", "variantes", "usage"}
    if inconnues:
        raise ThemeRefused(f"thème refusé : clés inconnues ({', '.join(sorted(inconnues))})")
    if brut.get("v") != V:
        raise ThemeRefused("thème refusé : version du format inconnue")
    base = brut.get("base")
    if base not in ("igor", "standard"):
        raise ThemeRefused("thème refusé : base inconnue (igor ou standard)")
    nom = _texte_sur_une_ligne(brut.get("nom"), NOM_MAX, "nom")
    variantes = brut.get("variantes")
    if not isinstance(variantes, dict) or set(variantes.keys()) != set(MAX_VARIANTES):
        raise ThemeRefused("thème refusé : il faut exactement deux variantes (nuit, jour)")
    une = _variante_igor if base == "igor" else _variante_standard
    out_var = {nom_v: une(variantes[nom_v], f"variantes.{nom_v}", notices) for nom_v in MAX_VARIANTES}
    out: dict[str, Any] = {"v": V, "nom": nom, "base": base, "variantes": out_var}
    if "usage" in brut:
        if not isinstance(brut["usage"], str) or brut["usage"] not in USAGES:
            raise ThemeRefused("thème refusé : usage inconnu (conduite, ville, randonnee ou transports)")
        out["usage"] = brut["usage"]
    return out, notices


# ----- traduction d'un style d'Igor en palette de la carte -----
def palette_pour(theme: dict[str, Any], variante: str) -> dict[str, str]:
    """Les couleurs de fond d'une variante (igor base) comme fallback.PAL les attend :
    seulement les couches du fond (le tracé et les repères sont dessinés par l'application)."""
    if theme.get("base") != "igor":
        raise ThemeRefused("seul un thème d'Igor se traduit en style complet de tuiles")
    v = theme["variantes"][variante]
    return {k: val for k, val in v["couleurs"].items() if k in FOND_COULEURS}


def overlay_pour(theme: dict[str, Any], variante: str) -> dict[str, Any]:
    """Ce que l'application dessine par-dessus (tracé, position, repères, radars) :
    les couleurs et les tailles, quelle que soit la base."""
    v = theme["variantes"][variante]
    if theme["base"] == "igor":
        cols = {k: val for k, val in v["couleurs"].items() if k in OVERLAY_COULEURS}
        tails = {k: val for k, val in v["tailles"].items() if k in TAILLES_OVERLAY}
    else:
        cols = dict(v["igor"]["couleurs"])
        tails = dict(v["igor"]["tailles"])
    return {"couleurs": cols, "tailles": tails}


# ----- contrôle de lisibilité (WCAG + OKLab), pour AVERTIR -----
def _rgb(couleur: str) -> tuple[float, float, float]:
    s = couleur.strip()
    m = RGBA_RE.match(s)
    if m:
        parts = [float(p.strip()) for p in m.group(1).split(",")[:3]]
        return parts[0], parts[1], parts[2]
    h = s.lstrip("#")
    if len(h) in (3, 4):
        h = "".join(ch * 2 for ch in h[:3])
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _lin(c: float) -> float:
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(couleur: str) -> float:
    r, g, b = (_lin(x) for x in _rgb(couleur))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contraste(a: str, b: str) -> float:
    """Le rapport de clarté WCAG (1 à 21)."""
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return round((hi + 0.05) / (lo + 0.05), 3)


def _oklab(couleur: str) -> tuple[float, float, float]:
    r, g, b = (_lin(x) for x in _rgb(couleur))
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l_, m_, s_ = l ** (1 / 3), m ** (1 / 3), s ** (1 / 3)
    return (
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    )


def ecart_teinte(a: str, b: str) -> float:
    """L'écart dans le plan (a,b) d'OKLab : une teinte vive se voit même à clarté égale (croquis 65)."""
    _, a1, b1 = _oklab(a)
    _, a2, b2 = _oklab(b)
    return round(math.hypot(a1 - a2, b1 - b2), 3)


# Trois niveaux, comme la maquette du croquis 75 : 2 « lisible », 1 « limite »
# (on avertit), 0 « illisible en roulant » (on avertit fort). On n'agit jamais.
MOTS = ("illisible en roulant", "limite", "lisible")


def _niveau_ligne(clarte: float, teinte: float) -> int:
    if clarte >= 3.0 or teinte >= 0.15:
        return 2
    if clarte >= 1.8 or teinte >= 0.08:
        return 1
    return 0


def _niveau_texte(clarte: float) -> int:
    return 2 if clarte >= 4.5 else (1 if clarte >= 3.0 else 0)


def _distingue(avant: str, fond: str, clarte_min: float = 3.0) -> dict[str, Any]:
    c = contraste(avant, fond)
    t = ecart_teinte(avant, fond)
    n = _niveau_ligne(c, t)
    return {"clarte": c, "teinte": t, "niveau": n, "ok": n == 2, "seuil": clarte_min}


def controle_lisibilite(theme: dict[str, Any], variante: str) -> dict[str, Any]:
    """Pour chaque variante, on calcule si le tracé, la position, les noms et les radars
    se distinguent assez. On ne BASCULE jamais : on rend de quoi AVERTIR (croquis 75, §4).

    - tracé / routes, tracé / sol, position / routes : clarté ≥ 3, ou (clarté ≥ 1 et
      écart de teinte ≥ 0,15) — le liseré compte ;
    - noms des rues et des lieux : clarté ≥ 4,5 ;
    - radars : clarté ≥ 3 ;
    - épaisseur du tracé : ≥ 6 px au zoom 16."""
    v = theme["variantes"][variante]
    if theme["base"] == "igor":
        c = dict(v["couleurs"])
        tails = dict(v["tailles"])
    else:
        c = {**v["igor"]["couleurs"]}
        tails = dict(v["igor"]["tailles"])
        # Standard : on juge sur ses couleurs déclarées quand elles sont là, sinon un fond neutre.
        std = v["standard"]
        c.setdefault("major", std.get("colorRoads", "#808080"))
        c.setdefault("earth", std.get("colorGreenspace", std.get("colorWater", "#404040")))
        c.setdefault("city", std.get("colorPlaceLabels", "#ffffff"))
        c.setdefault("halo", "#000000")

    route = c.get("major") or c.get("minor") or "#808080"
    sol = c.get("earth") or c.get("bg") or "#404040"
    trace = c.get("trace", "#6CC4F5")
    trace_bord = c.get("trace_case")
    position = c.get("position", "#E0372F")
    radar = c.get("radar", "#E0372F")

    controles: list[dict[str, Any]] = []

    def ajoute(nom: str, avant: str, fond: str, seuil: float) -> None:
        d = _distingue(avant, fond, seuil)
        d["nom"] = nom
        # Le liseré compte : si le tracé passe mieux avec son bord, on le prend.
        if nom.startswith("tracé") and trace_bord:
            d2 = _distingue(trace_bord, fond, seuil)
            if d2["niveau"] > d["niveau"]:
                d = {**d2, "nom": nom, "par_lisere": True}
        controles.append(d)

    ajoute("tracé / routes", trace, route, 3.0)
    ajoute("tracé / sol", trace, sol, 3.0)
    ajoute("position / routes", position, route, 3.0)
    # Les radars sont des repères posés sur le fond : on les juge sur le sol (comme la maquette).
    ajoute("radars", radar, sol, 3.0)
    # Les noms : chacun contre son halo (le halo porte la lisibilité des symboles) ;
    # les noms de villes ont leur propre halo (cityhalo).
    halo = c.get("halo", "#000000")
    for nom_c, cle, cle_halo in (("noms des lieux", "city", "cityhalo"), ("noms de l'eau", "wlabel", "halo"), ("noms de la nature", "glabel", "halo")):
        if cle in c:
            clarte = contraste(c[cle], c.get(cle_halo, halo))
            n = _niveau_texte(clarte)
            controles.append({"nom": nom_c, "clarte": clarte, "niveau": n, "ok": n == 2, "seuil": 4.5, "texte": True})

    # L'épaisseur du tracé : une règle de taille, pas de couleur (≥ 6 px lisible, ≥ 4 limite).
    trace_px = tails.get("trace_px")
    if trace_px is not None:
        n = 2 if trace_px >= 6.0 else (1 if trace_px >= 4.0 else 0)
        controles.append({"nom": "épaisseur du tracé", "niveau": n, "ok": n == 2, "px": trace_px, "seuil": 6.0})

    niveau = min((co["niveau"] for co in controles), default=2)
    limites = [co["nom"] for co in controles if co["niveau"] < 2]
    return {"lisible": niveau == 2, "niveau": niveau, "mot": MOTS[niveau], "variante": variante,
            "controles": controles, "limites": limites}


def controle_theme(theme: dict[str, Any]) -> dict[str, Any]:
    """Les deux variantes d'un coup : le niveau d'ensemble est le plus bas des deux."""
    par_variante = {nom_v: controle_lisibilite(theme, nom_v) for nom_v in MAX_VARIANTES}
    niveau = min(r["niveau"] for r in par_variante.values())
    return {"lisible": niveau == 2, "niveau": niveau, "mot": MOTS[niveau], "variantes": par_variante}

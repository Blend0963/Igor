"""Créer un parcours (Igor Sport, croquis 212, 25 décembre 2026), partie pure : une réponse de BRouter (GeoJSON) devient
une boucle avec ses terrains, son profil et sa montée ; et la note qui choisit les meilleures. Rien ici ne touche au réseau.

Le terrain vient d'OpenStreetMap : le revêtement (`surface`, `tracktype`) quand il est écrit, sinon le genre de voie.
`connu` dit la part où il est vraiment écrit : le reste est une supposition, et l'application le dit.
"""
from __future__ import annotations

import hashlib
import math
from typing import Any

from .sorties import dist_m

POINTS_MAX = 1200
PROFIL = 150
# Le numéro de `terrain` du profil igor-pied (geo/brouter/igor-pied.brf).
TERRAINS = {"tous": 0, "goudron": 1, "chemins": 2, "sentiers": 3}
SPORTS = ("course", "trail", "randonnee")
_DUR = {"asphalt", "paved", "concrete", "paving_stones", "sett", "cobblestone"}
_ROUTES = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "pedestrian", "footway", "cycleway", "road"}
_SENTIERS = {"path", "steps", "bridleway"}
_NOMS = ("Par le nord", "Par le nord-est", "Par l'est", "Par le sud-est", "Par le sud", "Par le sud-ouest", "Par l'ouest", "Par le nord-ouest")


def sol(tags: dict) -> tuple[str, bool]:
    """(« g » goudron, « c » chemin ou « s » sentier ; le revêtement est-il écrit dans OpenStreetMap)."""
    surface, voie, trace = tags.get("surface"), str(tags.get("highway", "")).replace("_link", ""), tags.get("tracktype")
    connu = bool(surface or trace)
    if surface in _DUR or (not surface and trace == "grade1") or (not connu and voie in _ROUTES):
        return "g", connu
    return ("s" if voie in _SENTIERS else "c"), connu


def _troncons(messages: Any) -> list[tuple[float, str, bool]]:
    if not isinstance(messages, list) or len(messages) < 2 or not isinstance(messages[0], list):
        return []
    try:
        d, w = messages[0].index("Distance"), messages[0].index("WayTags")
    except ValueError:
        return []
    out = []
    for m in messages[1:]:
        try:
            m_, tags = float(m[d]), dict(x.split("=", 1) for x in str(m[w]).split() if "=" in x)
        except (TypeError, ValueError, IndexError):
            continue
        if math.isfinite(m_) and m_ > 0:
            out.append((m_, *sol(tags)))
    return out


def _parts(troncons: list[tuple[float, str, bool]]) -> dict[str, int]:
    """Les trois parts en pourcents entiers, dont la somme fait 100."""
    total = sum(t[0] for t in troncons)
    if not total:
        return {}
    brut = {k: 100 * sum(t[0] for t in troncons if t[1] == k) / total for k in "gcs"}
    ent = {k: int(v) for k, v in brut.items()}
    for k in sorted(brut, key=lambda k: ent[k] - brut[k])[:100 - sum(ent.values())]:
        ent[k] += 1
    return {"goudron": ent["g"], "chemin": ent["c"], "sentier": ent["s"]}


def _altitudes(cumul: list[float], zs: list[float | None]) -> list[float | None]:
    """Le profil : PROFIL altitudes à égale distance."""
    total, out, j = cumul[-1], [], 0
    for k in range(PROFIL):
        x = total * k / (PROFIL - 1)
        while j < len(cumul) - 2 and cumul[j + 1] < x:
            j += 1
        a, b, l = zs[j], zs[j + 1], cumul[j + 1] - cumul[j]
        out.append(None if a is None or b is None else round(a + (b - a) * (min(1.0, max(0.0, (x - cumul[j]) / l)) if l else 0), 1))
    return out


def analyser(corps: Any) -> dict | None:
    """La réponse de BRouter → une boucle ; None si elle n'est pas lisible."""
    try:
        f = corps["features"][0]
        coords, props = f["geometry"]["coordinates"], f["properties"]
        pts = [[round(float(c[1]), 6), round(float(c[0]), 6)] for c in coords]
        zs = [float(c[2]) if len(c) > 2 and c[2] is not None and math.isfinite(float(c[2])) else None for c in coords]
        montee = max(0, round(float(props.get("filtered ascend", 0))))
    except (TypeError, KeyError, ValueError, IndexError, AttributeError):
        return None
    if len(pts) < 3 or any(not (-90 <= a <= 90 and -180 <= b <= 180) for a, b in pts):
        return None
    cumul = [0.0]
    repasse, vues = 0.0, set()
    for a, b in zip(pts, pts[1:]):
        d = dist_m(a, b)
        cumul.append(cumul[-1] + d)
        cote = tuple(sorted(((round(a[0], 5), round(a[1], 5)), (round(b[0], 5), round(b[1], 5)))))
        if cote in vues:
            repasse += d
        vues.add(cote)
    total = cumul[-1]
    if total < 100:
        return None
    troncons = _troncons(props.get("messages"))
    # Le sol de chaque point : le tronçon où il tombe, à la même part de la longueur.
    bornes, somme = [], 0.0
    for m, s, _c in troncons:
        somme += m
        bornes.append((somme, s))
    sols, j = [], 0
    for x in cumul:
        while j < len(bornes) - 1 and bornes[j][0] < x / total * somme - 1e-6:
            j += 1
        sols.append(bornes[j][1] if bornes else "c")
    profil = _altitudes(cumul, zs)
    if len(pts) > POINTS_MAX:
        pas = (len(pts) - 1) / (POINTS_MAX - 1)
        garde = [round(i * pas) for i in range(POINTS_MAX)]
        pts, sols = [pts[i] for i in garde], [sols[i] for i in garde]
    if all(z is None for z in zs):
        montee = None  # sans relief, la montée ne se sait pas : elle ne vaut pas zéro
    terrain = _parts(troncons)
    dit = sum(t[0] for t in troncons)
    return {"distance_km": round(total / 1000, 2), "montee_m": montee, "terrain": terrain,
            "hors_route": 100 - terrain["goudron"] if terrain else None,
            "connu": round(100 * sum(t[0] for t in troncons if t[2]) / dit) if dit else 0,
            "points": pts, "sols": "".join(sols), "profil": profil, "repasse": round(repasse / total, 3)}


def cap(b: dict) -> float:
    """La direction de la boucle vue du départ, en degrés (0 : nord, 90 : est)."""
    pts = b["points"]
    lat, lon = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    return math.degrees(math.atan2((lon - pts[0][1]) * math.cos(math.radians(pts[0][0])), lat - pts[0][0])) % 360


def nom(b: dict) -> str:
    return _NOMS[round(cap(b) / 45) % 8]


def ident(b: dict) -> str:
    return "bo-" + hashlib.sha256(repr(b["points"]).encode()).hexdigest()[:12]


def note(b: dict, km: float, montee: float | None, terrain: str) -> float:
    """Plus c'est petit, mieux c'est. La montée est ramenée à la distance voulue : la longueur s'ajuste ensuite."""
    n = 1.5 * b["repasse"]
    if montee is not None and b["montee_m"] is not None:
        attendue = b["montee_m"] * km / max(.1, b["distance_km"])
        n += min(2.0, abs(attendue - montee) / max(100.0, montee))
    t = b["terrain"]
    if t:
        if terrain == "goudron":
            n += (t["chemin"] + t["sentier"]) / 100
        elif terrain == "chemins":
            n += (t["goudron"] + .3 * t["sentier"]) / 100
        elif terrain == "sentiers":
            n += (t["goudron"] + .3 * t["chemin"]) / 100
    return n

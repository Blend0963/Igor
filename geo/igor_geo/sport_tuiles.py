"""Les tuiles d'Igor Sport (conception « carte Igor Sport façon jeu » du 20 décembre 2026, croquis 156), partie pure :
la France découpée en cases pour l'Overpass de la maison, la famille de chaque parcours, le départ et le tracé
écrits en GeoJSON pour tippecanoe, et les commandes de fabrication. Rien ici ne touche au réseau ni ne lance de
programme (areas/sport_tuiles.py s'en charge).

Les tuiles ne contiennent que des données publiques d'OpenStreetMap : jamais une séance ni une position de quelqu'un.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from . import sorties as S

# Les valeurs de `route=` d'OSM, par famille de la carte (les couleurs du croquis 156 sont côté application).
FAMILLES = {"hiking": "rando", "foot": "rando", "running": "course", "mtb": "velo", "bicycle": "velo",
            "canoe": "kayak", "ski": "ski", "piste": "ski"}
LES_FAMILLES = ("course", "rando", "velo", "ski", "kayak")
# Le ski de piste (downhill) n'est pas un départ : il reste dans les pistes de la carte (Igor Sport, croquis 148).
PISTES_GARDEES = {"nordic", "skitour"}

# La France métropolitaine (sud, ouest, nord, est) et le pas des cases d'extraction (en degrés).
FRANCE = (41.3, -5.2, 51.1, 9.6)
PAS_CASE = 0.5
POINTS_TRACE = 500


def cases(boite: tuple[float, float, float, float] = FRANCE, pas: float = PAS_CASE) -> list[tuple[float, float, float, float]]:
    """Les cases (sud, ouest, nord, est) qui couvrent la boîte, ligne par ligne du sud au nord."""
    s, w, n, e = boite
    lignes = int(-(-round((n - s) / pas, 6) // 1))
    colonnes = int(-(-round((e - w) / pas, 6) // 1))
    return [(round(s + i * pas, 4), round(w + j * pas, 4), round(s + (i + 1) * pas, 4), round(w + (j + 1) * pas, 4))
            for i in range(lignes) for j in range(colonnes)]


def requete_case(b: tuple[float, float, float, float]) -> str:
    s, w, n, e = b
    valeurs = "|".join(FAMILLES)
    return (f'[out:json][timeout:900];relation["type"="route"]["route"~"^({valeurs})$"]'
            f"({s:.4f},{w:.4f},{n:.4f},{e:.4f});out geom;")


def famille(tags: Any) -> str | None:
    if not isinstance(tags, dict):
        return None
    f = FAMILLES.get(tags.get("route"))
    if tags.get("route") == "piste" and tags.get("piste:type") not in PISTES_GARDEES:
        return None
    return f


def _montee(tags: dict) -> int | None:
    v = tags.get("ascent")
    if not isinstance(v, str):
        return None
    v = v.strip().removesuffix("m").strip().replace(",", ".")
    try:
        x = float(v)
    except ValueError:
        return None
    return int(round(x)) if 0 < x < 20000 else None


def depart(s: dict, tags: dict) -> dict:
    """Le départ d'un parcours, pour la couche `departs` : un point, ses attributs, et un compte par famille (1 pour la
    sienne) que le regroupement de tippecanoe additionne."""
    d = famille(tags) or "rando"
    p: dict[str, Any] = {"id": s["id"], "d": d, "nom": s["nom"], "km": round(s["distance_km"], 1)}
    m = _montee(tags)
    if m is not None:
        p["dp"] = m
    if s.get("balise"):
        p["bal"] = s["balise"]
    p.update({"boucle": 1 if s["boucle"] else 0, "src": s.get("source", "osm")})
    p.update({f"n_{f}": 1 if f == d else 0 for f in LES_FAMILLES})
    lat, lon = s["depart"]
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": p}


def trace(s: dict, d: str) -> dict | None:
    """Le tracé d'un parcours complet (couche `traces`), POINTS_TRACE points au plus ; None s'il est incomplet."""
    if not s.get("complet") or len(s.get("points") or []) < 2:
        return None
    pts = S._reduire(s["points"], POINTS_TRACE)
    return {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[p[1], p[0]] for p in pts]},
            "properties": {"id": s["id"], "d": d, "boucle": 1 if s["boucle"] else 0}}


def ajoute(vus: dict[str, dict], element: Any) -> None:
    """Range une relation d'Overpass dans `vus` (par id : un parcours à cheval sur deux cases n'y est qu'une fois) :
    {depart, trace, d, points}. Ce qui n'est pas un parcours d'une famille connue est ignoré."""
    if not isinstance(element, dict):
        return
    d = famille(element.get("tags"))
    if d is None:
        return
    s = S.analyser(element)
    if s is None or s["id"] in vus:
        return
    vus[s["id"]] = {"depart": depart(s, element["tags"]), "trace": trace(s, d), "d": d,
                    "points": S._reduire(s["points"], 300) if s["complet"] else []}


def commandes(dossier: Path) -> list[list[str]]:
    """Les trois commandes de fabrication, dans l'ordre, lancées dans `dossier` (fichiers d'entrée :
    departs.geojsonl, traces.geojsonl ; sortie : sport.mbtiles.neuf, basculé ensuite)."""
    d = Path(dossier)
    somme = [f"--accumulate-attribute=n_{f}:sum" for f in LES_FAMILLES]
    return [
        ["tippecanoe", "-o", str(d / "departs.mbtiles"), "-l", "departs", "-Z4", "-z14", "-r1",
         "--cluster-distance=40", "--cluster-maxzoom=11", *somme, "--force", "-q", str(d / "departs.geojsonl")],
        ["tippecanoe", "-o", str(d / "traces.mbtiles"), "-l", "traces", "-Z11", "-z14", "-S4",
         "--no-feature-limit", "--no-tile-size-limit", "--force", "-q", str(d / "traces.geojsonl")],
        ["tile-join", "-o", str(d / "sport.mbtiles.neuf"), "--force", "-q", "--no-tile-size-limit",
         str(d / "departs.mbtiles"), str(d / "traces.mbtiles")],
    ]

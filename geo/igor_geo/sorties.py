"""Les Sorties (croquis 145 D, 19 décembre 2026), partie pure : la requête Overpass d'un sport, l'analyse d'une
relation `route=*` d'OpenStreetMap (distance, boucle, tracé complet), le temps estimé, le découpage d'un trekking
en étapes, le GPX, les abris et points d'eau de refuges.info près du tracé, et les randonnées d'une instance
Geotrek. Rien ici ne touche au réseau (areas/sorties.py s'en charge).

Les données du web (noms, liens) sont des données non fiables : nettoyées (contrôles, marques bidi), coupées, et
les liens de refuges.info gardés seulement s'ils pointent chez lui en https.
"""
from __future__ import annotations

import math
import re
from typing import Any
from xml.sax.saxutils import escape

# Les valeurs de `route=` d'OSM, par sport d'Igor.
SPORTS: dict[str, list[str]] = {
    "randonnee": ["hiking", "foot"],
    "trail": ["hiking", "foot", "running"],
    "course": ["running", "foot"],
    "trekking": ["hiking"],
    "vtt": ["mtb"],
    "velo": ["bicycle"],
    "kayak": ["canoe"],
    # Le ski : relations `route=ski` ou `route=piste`, triées par `piste:type` (PISTE_TYPE).
    "ski_rando": ["ski", "piste"],
    "ski_fond": ["ski", "piste"],
    "ski": ["piste"],
}
PISTE_TYPE = {"ski_rando": "skitour", "ski_fond": "nordic", "ski": "downhill"}
# Les allures par défaut (min/km), sans l'allure de la personne.
ALLURES = {"randonnee": 15.0, "trekking": 15.0, "trail": 8.0, "course": 6.0, "vtt": 4.0, "velo": 2.5, "kayak": 10.0,
           "ski_rando": 12.0, "ski_fond": 6.0, "ski": 3.0}
# La montée comptée à part (10 min par 100 m) pour la marche.
AVEC_MONTEE = {"randonnee", "trekking", "ski_rando"}

POINTS_MAX = 2000
NOM_MAX = 80
BOUCLE_M = 200
JOINT_M = 60
REFUGE_PRES_M = 1000
_CONTROLE = re.compile("[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]")
_REFUGES_LIEN = re.compile(r"^https://www\.refuges\.info/[A-Za-z0-9/_.?=&%-]{0,200}$")


def texte(v: Any, n: int = NOM_MAX) -> str:
    if not isinstance(v, str):
        return ""
    return " ".join(_CONTROLE.sub("", v).split())[:n]


def dist_m(a, b) -> float:
    """Haversine, a et b en [lat, lon]."""
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6_371_000 * math.asin(min(1.0, math.sqrt(h)))


def requete(sport: str, bbox: tuple[float, float, float, float]) -> str:
    s, w, n, e = bbox
    valeurs = "|".join(SPORTS[sport])
    piste = f'["piste:type"="{PISTE_TYPE[sport]}"]' if sport in PISTE_TYPE else ""
    return (f'[out:json][timeout:60];relation["type"="route"]["route"~"^({valeurs})$"]{piste}'
            f"({s:.4f},{w:.4f},{n:.4f},{e:.4f});out geom;")


def requete_id(n: int) -> str:
    return f"[out:json][timeout:60];relation({int(n)});out geom;"


def _chemins(element: dict) -> list[list[list[float]]]:
    out = []
    for m in element.get("members") or []:
        if not isinstance(m, dict) or m.get("type") != "way":
            continue
        g = m.get("geometry")
        if not isinstance(g, list):
            continue
        pts = []
        for p in g:
            if isinstance(p, dict) and isinstance(p.get("lat"), (int, float)) and isinstance(p.get("lon"), (int, float)):
                if -90 <= p["lat"] <= 90 and -180 <= p["lon"] <= 180:
                    pts.append([round(float(p["lat"]), 6), round(float(p["lon"]), 6)])
        if len(pts) >= 2:
            out.append(pts)
    return out


def _enchainer(chemins: list[list[list[float]]]) -> list[list[float]] | None:
    """Les chemins mis bout à bout dans l'ordre des membres (retournés au besoin) ; None s'ils ne se suivent pas."""
    if not chemins:
        return None
    a, b = chemins[0], chemins[1] if len(chemins) > 1 else None
    tout = list(a)
    if b is not None and min(dist_m(a[0], b[0]), dist_m(a[0], b[-1])) < min(dist_m(a[-1], b[0]), dist_m(a[-1], b[-1])):
        tout.reverse()
    for c in chemins[1:]:
        if dist_m(tout[-1], c[0]) <= JOINT_M:
            tout += c[1:]
        elif dist_m(tout[-1], c[-1]) <= JOINT_M:
            tout += list(reversed(c))[1:]
        else:
            return None
    return tout


def longueur_km(pts: list[list[float]]) -> float:
    return sum(dist_m(pts[i - 1], pts[i]) for i in range(1, len(pts))) / 1000


def _reduire(pts: list[list[float]], n: int = POINTS_MAX) -> list[list[float]]:
    if len(pts) <= n:
        return pts
    pas = (len(pts) - 1) / (n - 1)
    return [pts[round(i * pas)] for i in range(n)]


# Le balisage d'une randonnée d'après `osmc:symbol` (« couleur du chemin:fond:dessin… ») : une liste fermée de couleurs.
COULEURS_BALISE = {"red": "rouge", "blue": "bleu", "green": "vert", "orange": "orange", "purple": "violet", "white": "blanc",
                   "black": "noir", "brown": "marron"}
NIVEAUX_PISTE = {"novice": "vert", "easy": "bleu", "intermediate": "rouge", "advanced": "noir", "expert": "noir",
                 "freeride": "noir", "extreme": "noir"}
_GRP = re.compile(r"\bGRP\b|\bGR\s?de\s?pays\b", re.I)
_GR = re.compile(r"\bGR\s?\d")
_PR = re.compile(r"\bPR\b")


def balise(tags: Any) -> str:
    """Le type d'un parcours, qui donne sa couleur sur la carte (croquis 178, planche C) ; "" quand OpenStreetMap ne le dit
    pas. Randonnée : gr, grp, pr, ou la couleur de son balisage ; ski : fond, fond-<couleur de piste>, rando ; vélo : vtt, route."""
    if not isinstance(tags, dict):
        return ""
    route = tags.get("route")
    if route in ("piste", "ski"):
        sorte = tags.get("piste:type")
        if sorte == "skitour":
            return "rando"
        if sorte != "nordic":
            return ""
        niveau = NIVEAUX_PISTE.get(str(tags.get("piste:difficulty") or "").strip().lower(), "")
        return f"fond-{niveau}" if niveau else "fond"
    if route == "mtb":
        return "vtt"
    if route == "bicycle":
        return "route"
    if route not in ("hiking", "foot"):
        return ""
    noms = f"{texte(tags.get('ref'))} {texte(tags.get('name'))}"
    if _GRP.search(noms):
        return "grp"
    if _GR.search(noms):
        return "gr"
    symbole = tags.get("osmc:symbol")
    parts = [x.strip().lower() for x in symbole.split(":")] if isinstance(symbole, str) else []
    chemin, fond = (parts + ["", ""])[:2]
    dessin = parts[2].split("_")[0] if len(parts) > 2 else ""
    if {fond, dessin} == {"white", "red"}:
        return "gr"
    if {fond, dessin} == {"yellow", "red"}:
        return "grp"
    if _PR.search(noms) or chemin == "yellow":
        return "pr"
    if chemin in COULEURS_BALISE:
        return COULEURS_BALISE[chemin]
    return "gr" if tags.get("network") in ("nwn", "iwn") else ""


def analyser(element: Any) -> dict | None:
    """Une relation d'Overpass → une sortie ; None si ce n'en est pas une lisible."""
    if not isinstance(element, dict) or element.get("type") != "relation" or not isinstance(element.get("id"), int):
        return None
    tags = element.get("tags") if isinstance(element.get("tags"), dict) else {}
    chemins = _chemins(element)
    if not chemins:
        return None
    suite = _enchainer(chemins)
    complet = suite is not None
    distance = longueur_km(suite) if complet else sum(longueur_km(c) for c in chemins)
    boucle = complet and dist_m(suite[0], suite[-1]) <= BOUCLE_M
    tous = [p for c in chemins for p in c]
    lats, lons = [p[0] for p in tous], [p[1] for p in tous]
    return {
        "id": f"osm-r{element['id']}",
        "nom": texte(tags.get("name")) or texte(tags.get("ref")) or "Sans nom",
        "reseau": texte(tags.get("network"), 10),
        "route": texte(tags.get("route"), 20),
        "balise": balise(tags),
        "distance_km": round(distance, 2),
        "boucle": boucle,
        "complet": complet,
        "depart": suite[0] if complet else tous[0],
        "boite": [min(lats), min(lons), max(lats), max(lons)],
        "points": _reduire(suite) if complet else [],
        "source": "osm",
    }


def temps_estime(distance_km: float, montee_m: float, allure_min_km: float | None, sport: str) -> int:
    allure = allure_min_km if allure_min_km and allure_min_km > 0 else ALLURES.get(sport, 15.0)
    t = distance_km * allure
    if sport in AVEC_MONTEE:
        t += max(0.0, montee_m) / 100 * 10
    return round(t)


def etapes(sortie: dict, minutes_jour: int = 330, jours: int | None = None, allure: float | None = None, sport: str = "trekking") -> list[dict]:
    """Le trekking en jours : coupé au point du tracé le plus proche de chaque part égale (temps ∝ distance)."""
    pts = sortie.get("points") or []
    if len(pts) < 2:
        return []
    cumul = [0.0]
    for i in range(1, len(pts)):
        cumul.append(cumul[-1] + dist_m(pts[i - 1], pts[i]) / 1000)
    total = cumul[-1]
    total_min = temps_estime(total, sortie.get("montee_m") or 0, allure, sport)
    if not jours:
        jours = max(1, math.ceil(total_min / max(60, minutes_jour)))
    jours = max(1, min(30, jours))
    coupes = [0]
    for k in range(1, jours):
        cible = total * k / jours
        i = min(range(coupes[-1] + 1, len(pts)), key=lambda j: abs(cumul[j] - cible), default=len(pts) - 1)
        coupes.append(i)
    coupes.append(len(pts) - 1)
    out = []
    for k in range(jours):
        a, b = coupes[k], coupes[k + 1]
        km = cumul[b] - cumul[a]
        out.append({"jour": k + 1, "debut_km": round(cumul[a], 1), "fin_km": round(cumul[b], 1), "km": round(km, 1),
                    "minutes": round(total_min * km / total) if total else 0, "fin": pts[b]})
    return out


def gpx(sortie: dict) -> str | None:
    """Le GPX d'une sortie complète ; None pour un tracé incomplet."""
    pts = sortie.get("points") or []
    if not sortie.get("complet") or len(pts) < 2:
        return None
    nom = escape(sortie.get("nom") or "Sortie")
    trk = "".join(f'<trkpt lat="{p[0]:.6f}" lon="{p[1]:.6f}"/>' for p in pts)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<gpx version="1.1" creator="Igor" xmlns="http://www.topografix.com/GPX/1/1">'
            f"<metadata><name>{nom}</name></metadata><trk><name>{nom}</name><trkseg>{trk}</trkseg></trk></gpx>")


def _sorte(valeur: str) -> str | None:
    v = valeur.lower()
    if "eau" in v or "source" in v:
        return "eau"
    if "bivouac" in v:
        return "bivouac"
    if "gardé" in v or "refuge" in v or "gîte" in v or "gite" in v:
        return "refuge"
    if "cabane" in v or "abri" in v:
        return "abri"
    return None


def refuges(body: Any, points: list[list[float]], pres_m: float = REFUGE_PRES_M) -> list[dict]:
    """Les points de refuges.info (GeoJSON) à moins de `pres_m` du tracé ; illisible : []."""
    if not isinstance(body, dict) or not isinstance(body.get("features"), list) or not points:
        return []
    echantillon = points[:: max(1, len(points) // 400)]
    out = []
    for f in body["features"][:500]:
        try:
            lon, lat = f["geometry"]["coordinates"][:2]
            lon, lat = float(lon), float(lat)
            props = f.get("properties") or {}
            typ = props.get("type")
            sorte = _sorte(texte(typ.get("valeur") if isinstance(typ, dict) else typ, 40))
        except (TypeError, KeyError, ValueError, AttributeError):
            continue
        if sorte is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        d = min(dist_m([lat, lon], p) for p in echantillon)
        if d > pres_m:
            continue
        lien = props.get("lien")
        out.append({"nom": texte(props.get("nom")) or "Sans nom", "sorte": sorte, "lat": round(lat, 5), "lon": round(lon, 5),
                    "distance_m": round(d), "lien": lien if isinstance(lien, str) and _REFUGES_LIEN.match(lien) else None})
        if len(out) >= 30:
            break
    return sorted(out, key=lambda x: x["distance_m"])


def geotrek(body: Any, instance: int, nom_instance: str) -> list[dict]:
    """Les randonnées d'une instance Geotrek (`/api/v2/trek/`) ; illisible : []."""
    rows = body.get("results") if isinstance(body, dict) else None
    out = []
    for r in rows if isinstance(rows, list) else []:
        try:
            geom = r["geometry"]
            coords = geom["coordinates"] if geom.get("type") == "LineString" else [c for part in geom["coordinates"] for c in part]
            pts = [[round(float(c[1]), 6), round(float(c[0]), 6)] for c in coords if -90 <= float(c[1]) <= 90]
            tid = int(r["id"])
        except (TypeError, KeyError, ValueError, AttributeError, IndexError):
            continue
        if len(pts) < 2:
            continue
        nom = r.get("name")
        nom = texte(nom.get("fr") or next(iter(nom.values()), "") if isinstance(nom, dict) else nom) or "Sans nom"
        montee = r.get("ascent")
        lats, lons = [p[0] for p in pts], [p[1] for p in pts]
        out.append({"id": f"gt-{instance}-{tid}", "nom": nom, "reseau": "", "route": "", "distance_km": round(longueur_km(pts), 2),
                    "boucle": dist_m(pts[0], pts[-1]) <= BOUCLE_M, "complet": True, "depart": pts[0],
                    "boite": [min(lats), min(lons), max(lats), max(lons)], "points": _reduire(pts),
                    "montee_m": montee if isinstance(montee, (int, float)) and 0 <= montee < 20000 else None,
                    "source": f"Geotrek · {texte(nom_instance, 40)}"})
    return out

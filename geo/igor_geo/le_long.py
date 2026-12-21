"""Le long du trajet (croquis 157, conception `architecture/2026-12-21-le-long-du-trajet.md`, § 4.1) : la partie
pure. Les lieux d'un genre devant la voiture, sur la route que le téléphone guide vraiment : à quelle distance sur la
route, à quel écart, le détour estimé, s'ils seront ouverts à l'heure de passage, le prix du carburant.

Les demandes au réseau (l'Overpass de la maison d'abord, les miroirs, TomTom en dernier) sont dans
`areas/le_long.py`. Une requête Overpass est fabriquée ici, jamais avec un texte de la personne tel quel : l'enseigne
cherchée (`q`) est réduite à des lettres, des chiffres, des espaces, des apostrophes et des traits d'union."""
from __future__ import annotations

import math
import re
import unicodedata
from typing import Any, Sequence

import car as C

from . import horaires as H

# Les genres (liste fermée) → le genre de car.KINDS, qui donne le filtre d'Overpass et le genre de TomTom.
GENRES: dict[str, str] = {
    "carburant": "fuel", "bornes": "charging", "aires": "rest", "boulangeries": "bakery", "toilettes": "toilets",
    "restos": "restaurant", "cafes": "cafe", "pharmacies": "pharmacy", "hopitaux": "hospital", "distributeurs": "atm",
    "supermarches": "supermarket", "parkings": "parking", "lavage": "car_wash", "garages": "car_repair",
}
LIBELLES = {g: C.KINDS[k][0] for g, k in GENRES.items()}

MAX_ROUTE_M = 150_000      # on regarde les 150 premiers kilomètres
PAS_M = 25_000             # en tronçons de 25 km (une demande à Overpass chacun, gardée 10 min)
CHEVAUCHE_M = 1_500        # chaque tronçon déborde un peu sur le suivant
RAYON_M = 1_000            # les lieux à 1 km de la route au plus
DERRIERE_M = 200           # déjà passé, ou juste là
POINTS_TRONCON = 60
VITESSE_DETOUR_MS = 40 / 3.6   # le petit bout hors de la route se fait à 40 km/h
PRIX_M = 100               # une station du ministère est celle d'OSM à moins de 100 m
SANS_DETOUR_MIN = 2

# Les enseignes que l'on dit autrement qu'elles s'écrivent dans OpenStreetMap.
ENSEIGNES = {"mcdo": "mcdonald", "macdo": "mcdonald", "mac do": "mcdonald", "mc do": "mcdonald", "mcdonalds": "mcdonald",
             "bk": "burger king", "kfc": "kfc", "total": "total", "intermarche": "intermarch"}


def _plie(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def nettoie_q(q: Any) -> str | None:
    """L'enseigne demandée, sans rien qui puisse sortir de l'expression d'Overpass ; None si vide."""
    if not isinstance(q, str):
        return None
    s = re.sub(r"[^\w' -]+", " ", _plie(q), flags=re.UNICODE).replace("_", " ")
    s = re.sub(r"\s+", " ", s).strip()[:40].strip()
    if not s:
        return None
    return ENSEIGNES.get(s, s)


def cumul(points: Sequence[Sequence[float]]) -> list[float]:
    out = [0.0]
    for i in range(1, len(points)):
        out.append(out[-1] + C.haversine_m(points[i - 1], points[i]))
    return out


def _amincie(part: list, n: int) -> list:
    step = max(1, math.ceil(len(part) / n))
    out = part[::step]
    if out[-1] != part[-1]:
        out.append(part[-1])
    return out[:n] if len(out) > n else out


def troncons(points: list, cum: list[float], max_m: float = MAX_ROUTE_M, pas_m: float = PAS_M) -> list[tuple[float, float, list]]:
    """[(début m, fin m, ligne ≤ 60 points)], les `max_m` premiers mètres en tronçons de `pas_m`."""
    total = min(cum[-1] if cum else 0.0, max_m)
    out = []
    debut = 0.0
    while debut < total:
        fin = min(debut + pas_m, total)
        part = [p for p, d in zip(points, cum) if debut - CHEVAUCHE_M <= d <= fin + CHEVAUCHE_M]
        if len(part) < 2:
            # Un long segment sans point dedans : ses deux bouts.
            i = max(0, next((k for k, d in enumerate(cum) if d > debut), len(cum) - 1) - 1)
            part = [points[i], points[min(i + 1, len(points) - 1)]]
        out.append((debut, fin, _amincie(part, POINTS_TRONCON)))
        debut = fin
    return out


def requete(genres: list[str], ligne: list, q: str | None, rayon: int = RAYON_M) -> str:
    """La requête Overpass d'un tronçon (KeyError pour un genre inconnu)."""
    where = "(around:%d,%s)" % (rayon, ",".join(f"{p[1]:.5f},{p[0]:.5f}" for p in ligne))
    stmts = []
    for g in genres:
        for s in C.KINDS[GENRES[g]][1]:
            if q:
                stmts.append(f'{s}["name"~"{q}",i]{where};')
                stmts.append(f'{s}["brand"~"{q}",i]{where};')
            else:
                stmts.append(f"{s}{where};")
    aires = f'way["highway"~"^(services|rest_area)$"]{where};'
    return f"[out:json][timeout:20];({''.join(stmts)});out center tags 300;({aires});out center tags bb 100;"


def lire(body: Any, genres: list[str], q: str | None) -> tuple[list[dict], list[dict]]:
    """La réponse d'Overpass → (lieux {id, genre, nom, marque, lat, lon, horaires}, aires de service)."""
    vus: dict[str, dict] = {}
    aires: list[dict] = []
    for g in genres:
        places, a = C.parse_places(body, GENRES[g])
        aires = aires or a
        for p in places:
            if q and q not in _plie(p["name"]) and q not in _plie(p["brand"]):
                continue
            vus.setdefault(p["id"], {"id": p["id"], "genre": g, "nom": p["name"], "marque": p["brand"],
                                     "lat": p["lat"], "lon": p["lon"], "horaires": p["opening_hours"]})
    return list(vus.values()), aires


def placer(lieux: list[dict], aires: list[dict], points: list, cum: list[float], *, depart_ms: int,
           vitesse_kmh: float, fuseau: str, rayon: float = RAYON_M) -> list[dict]:
    """Chaque lieu sur la route : distance (`along_m`), écart (`off_m`), détour estimé, heure de passage et ses
    horaires à cette heure-là. Ce qui est derrière ou trop loin de la route est laissé ; trié dans l'ordre de la route."""
    v = max(5.0, min(vitesse_kmh or 80.0, 140.0)) / 3.6
    out = []
    for l in lieux:
        along, off = C.locate((l["lon"], l["lat"]), points, cum)
        if along < DERRIERE_M or off > rayon or along > MAX_ROUTE_M + CHEVAUCHE_M:
            continue
        aire = C.in_area({"lat": l["lat"], "lon": l["lon"]}, aires)
        detour = l.get("detour_min")
        estime = detour is None
        if estime:
            detour = round(2 * off / VITESSE_DETOUR_MS / 60, 1) if off > 60 else 0.0
        passage = int(depart_ms + along / v * 1000)
        h = H.a_l_heure(l.get("horaires") or "", passage, fuseau)
        out.append({
            "id": l["id"], "genre": l["genre"], "nom": l["nom"], "marque": l.get("marque") or None,
            "lat": round(l["lat"], 6), "lon": round(l["lon"], 6),
            "along_m": round(along), "off_m": round(off), "detour_min": detour, "estime": estime,
            "autoroute": bool(aire), "aire": (aire or {}).get("name") or None,
            "passage_ms": passage, "ouvert": h["ouvert"], "ferme_a": h.get("ferme_a"), "ouvre_a": h.get("ouvre_a"),
            "horaires": l.get("horaires") or None, "prix": l.get("prix"), "source": l.get("source") or "osm",
        })
    out.sort(key=lambda p: p["along_m"])
    return out


def avec_prix(lieux: list[dict], stations: list[dict], points: list) -> list[dict]:
    """Le prix du ministère sur chaque station d'OSM à moins de 100 m ; une station du ministère sans équivalent,
    à 1 km de la route au plus, est ajoutée telle quelle (id `mef<id>`)."""
    out = [dict(l) for l in lieux]
    pris: set[int] = set()
    for l in out:
        if l.get("genre") != "carburant":
            continue
        best = None
        for i, s in enumerate(stations):
            d = C.haversine_m((l["lon"], l["lat"]), (s["lon"], s["lat"]))
            if d <= PRIX_M and (best is None or d < best[0]):
                best = (d, i)
        if best:
            s = stations[best[1]]
            pris.add(best[1])
            l["prix"] = {**{k: v for k, v in (s.get("prices") or {}).items()}, **({"maj": s["maj"]} if s.get("maj") else {})}
    cum = cumul(points)
    for i, s in enumerate(stations):
        if i in pris or not s.get("prices"):
            continue
        _, off = C.locate((s["lon"], s["lat"]), points, cum)
        if off > RAYON_M:
            continue
        nom = str(s.get("brand") or "Station-service")[:60]
        out.append({"id": f"mef{s.get('id') or i}", "genre": "carburant", "nom": nom, "marque": s.get("brand") or "",
                    "lat": s["lat"], "lon": s["lon"], "horaires": "",
                    "prix": {**s["prices"], **({"maj": s["maj"]} if s.get("maj") else {})}, "source": "ministere"})
    return out


def filtrer(lieux: list[dict], *, ouvert_au_passage: bool, sans_detour: bool, max_: int) -> list[dict]:
    """« Ouvert à mon passage » garde aussi l'inconnu (l'écran dit « peut-être fermé ») ; « sans détour » : 2 min au
    plus ; `max_` au plus."""
    out = [l for l in lieux
           if (not ouvert_au_passage or l.get("ouvert") is not False)
           and (not sans_detour or (l.get("detour_min") is not None and l["detour_min"] <= SANS_DETOUR_MIN))]
    return out[:max_]


def depuis(points: list, position: Sequence[float] | None) -> list:
    """La route à partir de la position de la voiture (ce qui est derrière est retiré) ; telle quelle sans position."""
    if not position:
        return points
    cum = cumul(points)
    along, _ = C.locate(position, points, cum)
    reste = [p for p, d in zip(points, cum) if d > along + 1]
    return [list(position)] + reste if reste else points[-2:]


def de_tomtom(trouves: list[dict], genre: str) -> list[dict]:
    """Les lieux de `searchAlongRoute` de TomTom → la forme de `lire` (détour donné par TomTom, en minutes)."""
    out = []
    for p in trouves if isinstance(trouves, list) else []:
        try:
            lat, lon = float(p["lat"]), float(p["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        d = p.get("detour_s")
        detour = round(float(d) / 60, 1) if isinstance(d, (int, float)) and math.isfinite(d) and d >= 0 else None
        out.append({"id": "tt" + str(p.get("id") or f"{lat:.5f},{lon:.5f}")[:60], "genre": genre,
                    "nom": str(p.get("name") or p.get("brand") or "")[:60], "marque": str(p.get("brand") or "")[:40],
                    "lat": lat, "lon": lon, "horaires": "", "detour_min": detour, "source": "tomtom"})
    return out

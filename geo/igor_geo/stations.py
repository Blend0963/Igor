"""Les stations de ski d'Igor Sport (croquis 188, 23 décembre 2026), partie pure : ni réseau, ni disque.

Une station est un domaine NOMMÉ d'OpenStreetMap : `landuse=winter_sports` (son contour), sinon une relation
`site=piste` (ses membres) quand aucun contour ne couvre déjà la moitié de ses pistes (« Les Trois Combes », qui réunit
plusieurs stations, ne double pas chacune d'elles). Une station sans aucune piste connue n'est pas montrée. Une piste est
dans une station quand elle est un de ses membres, ou que son début, son milieu ou sa fin tombe dans le contour.

OpenStreetMap ne dit pas si une piste est ouverte : rien ici ne le prétend.
"""
from __future__ import annotations

import re
from typing import Any, Iterable

from .sorties import texte
from .sport import niveau

IDENT = re.compile(r"^[wr][0-9]{1,12}$")
MARGE = 0.004  # degrés (environ 400 m) : le bas d'une remontée ou d'une piste dépasse souvent du contour
BOITE_MAX = 0.8  # degrés : au-delà, ce n'est pas une station (un massif entier)
ANNEAU_MAX = 300
_VAGUES = {"villages", "village", "ski", "montagne", "station"}
_DOMAINE = re.compile(r"^(?:domaine|espace|station)\s+(?:skiable|nordique|de ski)\s+(?:de\s+|d['’]\s*)(?=\S)", re.I)


def nom_station(tags: dict) -> str:
    n = texte(tags.get("piste:name") or tags.get("name"), 60)
    court = _DOMAINE.sub("", n)
    # (« Domaine skiable de Villages » : « Villages » seul ne dirait rien.)
    return court[:1].upper() + court[1:] if len(court) >= 3 and court.lower() not in _VAGUES else n


def compte(cles: Iterable[str]) -> int:
    """Combien de pistes : les noms différents. Les morceaux sans nom (liaisons, variantes) n'en sont pas, sauf si presque
    rien ne porte de nom ici (moins d'un quart) : alors tout compte. La même règle que l'application (StationsSki.kt)."""
    c = set(cles)
    nommees = sum(not k.startswith("#") for k in c)
    return nommees if 4 * nommees >= len(c) else len(c)


def requete_stations(boite: tuple[float, float, float, float]) -> str:
    """Les contours et les réunions de pistes, puis le centre de chaque piste ; [boite] : sud, ouest, nord, est."""
    s, w, n, e = boite
    bb = f"({s},{w},{n},{e})"
    return ('[out:json][timeout:300];('
            f'way["landuse"="winter_sports"]["name"]{bb};relation["landuse"="winter_sports"]["name"]{bb};);out geom;'
            f'relation["site"="piste"]["name"]{bb};out body;'
            f'way["piste:type"~"^(downhill|nordic)$"]{bb};out tags center;')


def _points(geom: Any) -> list[tuple[float, float]]:
    return [(float(g["lon"]), float(g["lat"])) for g in geom or []
            if isinstance(g, dict) and isinstance(g.get("lat"), (int, float)) and isinstance(g.get("lon"), (int, float))]


def _anneaux(morceaux: list[list[tuple[float, float]]]) -> list[list[tuple[float, float]]]:
    """Les bouts de contour d'une relation, mis bout à bout ; un anneau resté ouvert est oublié."""
    reste = [m for m in morceaux if len(m) >= 2]
    faits: list[list[tuple[float, float]]] = []
    while reste:
        a = list(reste.pop())
        while a[0] != a[-1]:
            for i, m in enumerate(reste):
                if m[0] == a[-1]:
                    a += m[1:]
                elif m[-1] == a[-1]:
                    a += m[-2::-1]
                else:
                    continue
                reste.pop(i)
                break
            else:
                break
        if a[0] == a[-1] and len(a) >= 4:
            faits.append(a)
    return faits


def _allege(a: list[tuple[float, float]]) -> list[list[float]]:
    pas = max(1, -(-len(a) // ANNEAU_MAX))
    pts = a[::pas]
    if pts[-1] != a[-1]:
        pts.append(a[-1])
    return [[round(x, 5), round(y, 5)] for x, y in pts]


def dans(anneaux: list, lon: float, lat: float) -> bool:
    """Le point est dans un nombre impair d'anneaux (un trou dans le contour compte donc)."""
    dedans = False
    for a in anneaux:
        j = len(a) - 1
        for i in range(len(a)):
            (xi, yi), (xj, yj) = a[i], a[j]
            if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                dedans = not dedans
            j = i
    return dedans


def _boite(pts: list) -> list[float]:
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return [round(min(xs), 5), round(min(ys), 5), round(max(xs), 5), round(max(ys), 5)]


def parse_stations(elements: list) -> list[dict]:
    """Overpass → [{id, nom, lat, lon, alpin, fond, boite, contour | membres}], par nom."""
    # Une piste est souvent coupée en plusieurs chemins : le même nom, la même sorte et la même couleur n'en font qu'une.
    pistes: dict[int, tuple[float, float, str, str]] = {}
    contours: list[dict] = []
    sites: list[dict] = []
    for el in elements or []:
        if not isinstance(el, dict) or not isinstance(el.get("id"), int):
            continue
        t = el.get("tags") or {}
        c = el.get("center")
        if el.get("type") == "way" and t.get("piste:type") in ("downhill", "nordic") and isinstance(c, dict) and t.get("landuse") != "winter_sports":
            if isinstance(c.get("lon"), (int, float)) and isinstance(c.get("lat"), (int, float)):
                n = texte(t.get("piste:name") or t.get("name") or t.get("ref"), 60).lower()
                cle = f"{n}|{niveau(t.get('piste:difficulty'))}" if n else f"#{el['id']}"
                pistes[el["id"]] = (float(c["lon"]), float(c["lat"]), t["piste:type"], cle)
            continue
        nom = nom_station(t)
        if not nom:
            continue
        if t.get("landuse") == "winter_sports":
            if el.get("type") == "way":
                a = _anneaux([_points(el.get("geometry"))])
            else:
                a = _anneaux([_points(m.get("geometry")) for m in el.get("members") or [] if isinstance(m, dict) and m.get("type") == "way"])
            if a:
                contours.append({"id": f"{el['type'][0]}{el['id']}", "nom": nom, "contour": [_allege(x) for x in a]})
        elif t.get("site") == "piste" and el.get("type") == "relation":
            sites.append({"id": f"r{el['id']}", "nom": nom,
                          "membres": [m["ref"] for m in el.get("members") or [] if isinstance(m, dict) and m.get("type") == "way" and isinstance(m.get("ref"), int)]})
    out: list[dict] = []
    prises: set[int] = set()
    a_elle: dict[str, set[int]] = {}

    def pose(s: dict, siennes: list[int]) -> None:
        pts = [p for a in s.get("contour") or [] for p in a] or [pistes[i][:2] for i in siennes]
        b = _boite(pts)
        if not siennes or b[2] - b[0] > BOITE_MAX or b[3] - b[1] > BOITE_MAX:
            return
        # L'épingle au milieu des pistes, pas du contour : là où l'on skie.
        lon = sum(pistes[i][0] for i in siennes) / len(siennes)
        lat = sum(pistes[i][1] for i in siennes) / len(siennes)
        out.append({**s, "lat": round(lat, 5), "lon": round(lon, 5), "boite": b,
                    "alpin": compte(pistes[i][3] for i in siennes if pistes[i][2] == "downhill"),
                    "fond": compte(pistes[i][3] for i in siennes if pistes[i][2] == "nordic")})
        a_elle[s["id"]] = set(siennes)
        prises.update(siennes)
    for s in contours:
        w, sud, e, n = _boite([p for a in s["contour"] for p in a])
        pose(s, [i for i, (x, y, _t, _c) in pistes.items() if w <= x <= e and sud <= y <= n and dans(s["contour"], x, y)])
    for s in sites:
        siennes = [i for i in s["membres"] if i in pistes]
        if siennes and 2 * sum(i in prises for i in siennes) < len(siennes):
            pose(s, siennes)
    return sorted(_sans_doublon(out, a_elle), key=lambda s: (s["nom"].lower(), s["id"]))


def _sans_doublon(l: list[dict], a_elle: dict[str, set[int]]) -> list[dict]:
    """La même station dessinée deux fois : presque les mêmes pistes (le nom le plus court reste), ou le même nom et
    la moitié des pistes de l'une dans l'autre (la plus grande reste)."""
    garde: list[dict] = []
    for s in sorted(l, key=lambda s: (-len(a_elle[s["id"]]), len(s["nom"]), s["id"])):
        mien = a_elle[s["id"]]
        for i, g in enumerate(garde):
            autre = a_elle[g["id"]]
            commun = len(mien & autre)
            if 10 * commun >= 9 * len(mien | autre):
                if len(s["nom"]) < len(g["nom"]):
                    garde[i] = s
                break
            if s["nom"].lower().replace("-", " ") == g["nom"].lower().replace("-", " ") and 2 * commun >= len(mien):
                break
        else:
            garde.append(s)
    return garde


def publique(s: dict) -> dict:
    """Ce que la carte reçoit : ni le contour ni les membres."""
    return {k: s[k] for k in ("id", "nom", "lat", "lon", "alpin", "fond", "boite")}


def boite_large(s: dict) -> tuple[float, float, float, float]:
    """La boîte où chercher ses pistes (ouest, sud, est, nord), une marge autour."""
    w, sud, e, n = s["boite"]
    return round(w - MARGE, 5), round(sud - MARGE, 5), round(e + MARGE, 5), round(n + MARGE, 5)


def _touche(s: dict, x: float, y: float) -> bool:
    c = s["contour"]
    return dans(c, x, y) or any(dans(c, x + dx, y + dy) for dx, dy in ((MARGE, 0), (-MARGE, 0), (0, MARGE), (0, -MARGE)))


def de_la_station(s: dict, feats: list[dict]) -> list[dict]:
    """Les pistes et remontées de la station parmi celles de sa boîte ([sport.parse_pistes])."""
    membres = {f"w{i}" for i in s.get("membres") or []}
    remontees_libres = not s.get("contour")
    out = []
    for f in feats:
        if remontees_libres:
            # Sans contour : ses membres, et les remontées de sa boîte (les réunions de pistes les oublient souvent).
            garde = f["id"] in membres or f["props"]["sorte"] == "remontee"
        elif f["props"]["sorte"] == "remontee":
            garde = any(_touche(s, *p) for l in f["lines"] for p in (l[0], l[-1]))
        else:
            garde = any(dans(s["contour"], *p) for l in f["lines"] for p in (l[0], l[len(l) // 2], l[-1]))
        if garde:
            out.append(f)
    return out

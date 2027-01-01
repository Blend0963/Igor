"""Les alertes et les aires le long du trajet (croquis 247) : la partie pure.

Un incident n'est gardé que s'il est SUR la route suivie et dans le sens où l'on roule : TomTom et HERE décrivent sa
ligne dans le sens de la circulation. Une aire n'est gardée que si elle est à droite de la route (celle d'en face ne
se prend pas sans sortir). Le réseau est dans `areas/alertes.py`."""
from __future__ import annotations

import hashlib
import math
import re
from datetime import datetime, timezone
from typing import Any, Sequence

import car as C

from . import le_long as L

PORTEE_M = 50_000          # les alertes des 50 prochains kilomètres
PAS_M = 25_000             # une boîte de trafic par tronçon
MARGE_DEG = 0.01           # la boîte déborde d'environ 1 km
ECART_M = 45.0             # un incident de la route est à moins de tant du tracé
PAS_LIGNE_M = 40.0         # la ligne d'un incident, lue tous les 40 m
ECHANTILLONS = 120
DOUBLON_M = 300            # deux sources de la même sorte au même endroit
RETARD_AUTOUR_M = 3_000    # le bouchon juste avant un accident est le sien
BOITE_DEG = 0.0015         # la boîte à éviter déborde d'environ 150 m
MAX_ALERTES = 24

# kind de traffic.py / here.py → la sorte donnée au téléphone. Ce qui n'y est pas est laissé.
SORTES = {"accident": "accident", "danger": "danger", "breakdown": "panne", "closed": "ferme", "lane": "voie",
          "works": "travaux", "jam": "bouchon", "weather": "danger"}
NOMS = {"accident": "Accident", "danger": "Danger", "panne": "Véhicule arrêté", "ferme": "Route fermée", "voie": "Voie fermée",
        "travaux": "Travaux"}
# La pluie et le vent sont déjà dits par la météo du trajet.
METEO_DITE = {"Pluie", "Vent"}
HORS_ROUTE = {"Transports"}

AIRES_M = 120_000
AIRE_ECART_M = 450.0
AIRE_BORD_M = 200
MAX_AIRES = 20


class Trace:
    """La route en mètres autour de son premier point : projeter vite beaucoup de points dessus."""

    def __init__(self, points: list, cum: list[float]) -> None:
        self.lat0 = math.radians(points[0][1])
        self.cum = cum
        self.xy = [self._xy(p) for p in points]

    def _xy(self, p: Sequence[float]) -> tuple[float, float]:
        return (math.radians(p[0]) * 6371000.0 * math.cos(self.lat0), math.radians(p[1]) * 6371000.0)

    def segments(self, ligne: list, marge: float) -> list[int]:
        """Les segments de la route près de la boîte de [ligne]."""
        q = [self._xy(p) for p in ligne]
        x0, x1 = min(p[0] for p in q) - marge, max(p[0] for p in q) + marge
        y0, y1 = min(p[1] for p in q) - marge, max(p[1] for p in q) + marge
        xy = self.xy
        return [i for i in range(1, len(xy))
                if max(xy[i - 1][0], xy[i][0]) >= x0 and min(xy[i - 1][0], xy[i][0]) <= x1
                and max(xy[i - 1][1], xy[i][1]) >= y0 and min(xy[i - 1][1], xy[i][1]) <= y1]

    def place(self, p: Sequence[float], segs: list[int]) -> tuple[float, float, float]:
        """(le long en m, écart en m, côté : positif à droite de la marche)."""
        px, py = self._xy(p)
        best = (0.0, math.inf, 0.0)
        for i in segs:
            ax, ay = self.xy[i - 1]
            bx, by = self.xy[i]
            dx, dy = bx - ax, by - ay
            n = dx * dx + dy * dy
            t = 0.0 if n == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / n))
            off = math.hypot(px - ax - dx * t, py - ay - dy * t)
            if off < best[1]:
                best = (self.cum[i - 1] + (self.cum[i] - self.cum[i - 1]) * t, off, (px - ax) * dy - (py - ay) * dx)
        return best


def boites(points: list, cum: list[float]) -> list[tuple[float, float, float, float]]:
    """Les boîtes de trafic (ouest, sud, est, nord) des 50 premiers kilomètres."""
    out = []
    for _, _, ligne in L.troncons(points, cum, max_m=PORTEE_M, pas_m=PAS_M):
        xs, ys = [p[0] for p in ligne], [p[1] for p in ligne]
        out.append((round(min(xs) - MARGE_DEG, 3), round(min(ys) - MARGE_DEG, 3), round(max(xs) + MARGE_DEG, 3), round(max(ys) + MARGE_DEG, 3)))
    return out


def _serree(ligne: list) -> list:
    """La ligne d'un incident avec un point tous les 40 m (120 au plus)."""
    cum = L.cumul(ligne)
    total = cum[-1]
    if total <= 0:
        return ligne[:1]
    n = max(1, min(ECHANTILLONS, math.ceil(total / PAS_LIGNE_M)))
    out, j = [], 1
    for k in range(n + 1):
        d = total * k / n
        while j < len(cum) - 1 and cum[j] < d:
            j += 1
        s = cum[j] - cum[j - 1]
        t = 0.0 if s <= 0 else (d - cum[j - 1]) / s
        a, b = ligne[j - 1], ligne[j]
        out.append([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    return out


def sur_la_route(ligne: list, trace: Trace) -> tuple[float, float, list] | None:
    """(début, fin le long de la route, ses points dessus) ; None : ailleurs, en travers, ou dans l'autre sens."""
    ligne = [p for p in ligne if all(math.isfinite(v) for v in p)]
    if not ligne:
        return None
    segs = trace.segments(ligne, ECART_M)
    if not segs:
        return None
    pts = _serree(ligne)
    places = [(p, *trace.place(p, segs)) for p in pts]
    dessus = [(p, a) for p, a, off, _ in places if off <= ECART_M]
    if not dessus:
        return None
    if len(pts) == 1:
        return dessus[0][1], dessus[0][1], [dessus[0][0]]
    total = L.cumul(ligne)[-1]
    avance = dessus[-1][1] - dessus[0][1]
    # Avancer d'au moins la moitié de ce qui est sur la route (120 m suffisent sur un long incident) : une route qui
    # croise n'avance pas, l'autre sens recule.
    if avance < min(120.0, total * 0.5):
        return None
    return dessus[0][1], dessus[-1][1], [p for p, _ in dessus]


def heure_ms(t: Any) -> int | None:
    if not isinstance(t, str) or not t:
        return None
    try:
        d = datetime.fromisoformat(t.replace("Z", "+00:00"))
    except ValueError:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    ms = int(d.timestamp() * 1000)
    return ms if 0 < ms < 9_999_999_999_999 else None


def _propre(t: Any, n: int) -> str:
    return re.sub(r"\s+", " ", "".join(c for c in str(t or "") if c.isprintable())).strip()[:n].strip()


def _id(sorte: str, lat: float, lon: float, brut: str) -> str:
    return hashlib.sha1(f"{sorte}|{brut or f'{lat:.4f},{lon:.4f}'}".encode()).hexdigest()[:12]


def placer(incidents: list[dict], points: list, cum: list[float], ici: float) -> list[dict]:
    """Les incidents de la route, de la voiture vers l'arrivée. [ici] : la voiture, le long de [points]."""
    trace = Trace(points, cum)
    vus: list[dict] = []
    bouchons: list[tuple[float, float, int]] = []
    for i in incidents:
        sorte = "panne" if i.get("label") == "Véhicule arrêté" else SORTES.get(i.get("kind"))
        if sorte is None or i.get("label") in METEO_DITE | HORS_ROUTE:
            continue
        place = sur_la_route(i.get("line") or [], trace)
        if place is None:
            continue
        debut, fin, pts = place
        if fin < ici or debut > ici + PORTEE_M:
            continue
        retard = max(0, int(i.get("delay") or 0))
        if sorte == "bouchon":
            bouchons.append((debut, fin, retard))
            continue
        lon, lat = pts[0]
        # Les codes de TomTom disent « Accident », puis ce qu'il ferme : le titre garde la sorte, le détail le reste.
        nom = NOMS[sorte]
        textes = [t for t in (_propre(t, 60) for t in i.get("details") or [i.get("text")]) if t]
        titre = textes[0] if sorte == "danger" and textes else nom
        detail = next((t for t in textes if t.lower() not in (titre.lower(), nom.lower())), "")
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        vus.append({
            "id": _id(sorte, lat, lon, str(i.get("id") or "")), "sorte": sorte, "texte": titre[:40], "detail": detail[:1].lower() + detail[1:] if detail else None,
            "m": round(debut - ici), "long": round(fin - debut), "retard_s": retard, "lat": round(lat, 5), "lon": round(lon, 5),
            "routes": [_propre(r, 12) for r in i.get("roads") or []][:2], "signale_ms": heure_ms(i.get("start")),
            "boite": [round(min(xs) - BOITE_DEG, 5), round(min(ys) - BOITE_DEG, 5), round(max(xs) + BOITE_DEG, 5), round(max(ys) + BOITE_DEG, 5)],
        })
    vus.sort(key=lambda a: (a["m"], -a["retard_s"]))
    out: list[dict] = []
    for a in vus:
        double = next((b for b in out if b["sorte"] == a["sorte"] and abs(b["m"] - a["m"]) < DOUBLON_M), None)
        if double:
            # Le même, signalé deux fois : le plus grand retard compte.
            double["retard_s"] = max(double["retard_s"], a["retard_s"])
            continue
        if a["retard_s"] == 0 and a["sorte"] not in ("travaux",):
            de, fin = a["m"] + ici, a["m"] + ici + a["long"]
            a["retard_s"] = max((r for x, y, r in bouchons if x <= fin + 200 and y >= de - RETARD_AUTOUR_M), default=0)
        out.append(a)
    return out[:MAX_ALERTES]


# ----- les aires -----

def requete_aires(ligne: list) -> str:
    """Overpass : les aires au bord du tronçon, et ce qu'elles ont (jamais les commerces de la ville d'à côté)."""
    where = "(around:%d,%s)" % (int(AIRE_ECART_M), ",".join(f"{p[1]:.5f},{p[0]:.5f}" for p in ligne))
    return ('[out:json][timeout:20];nwr["highway"~"^(services|rest_area)$"]%s->.a;.a out center tags bb 60;'
            'nwr["amenity"~"^(restaurant|fast_food|cafe|toilets|fuel)$"](around.a:%d);out center tags 400;' % (where, AIRE_BORD_M))


def lire_aires(body: Any) -> tuple[list[dict], list[dict]]:
    aires, lieux = [], []
    for e in (body.get("elements") if isinstance(body, dict) else None) or []:
        if not isinstance(e, dict):
            continue
        tags = e.get("tags") if isinstance(e.get("tags"), dict) else {}
        c = e.get("center") or {}
        try:
            lat, lon = float(e.get("lat", c.get("lat"))), float(e.get("lon", c.get("lon")))
        except (TypeError, ValueError):
            continue
        if tags.get("highway") in ("services", "rest_area"):
            b = e.get("bounds") or {}
            try:
                box = (float(b["minlon"]), float(b["minlat"]), float(b["maxlon"]), float(b["maxlat"]))
            except (KeyError, TypeError, ValueError):
                box = (lon - .002, lat - .0015, lon + .002, lat + .0015)
            aires.append({"id": f"{e.get('type')}{e.get('id')}", "nom": _propre(tags.get("name"), 40), "lat": lat, "lon": lon, "box": box,
                          "services": tags["highway"] == "services", "toilettes": tags.get("toilets") == "yes"})
        elif tags.get("amenity"):
            lieux.append({"id": f"{e.get('type')}{e.get('id')}", "sorte": tags["amenity"], "lat": lat, "lon": lon, "h24": str(tags.get("opening_hours") or "").strip() == "24/7"})
    return aires, lieux


def _dans(p: dict, box: tuple, marge: float = 0.0004) -> bool:
    w, s, e, n = box
    return w - marge <= p["lon"] <= e + marge and s - marge <= p["lat"] <= n + marge


def placer_aires(aires: list[dict], lieux: list[dict], points: list, cum: list[float], ici: float) -> list[dict]:
    """Les aires devant, à droite de la route, avec ce qu'elles ont."""
    trace = Trace(points, cum)
    # Deux tronçons se chevauchent : un commerce lu deux fois ne compte qu'une.
    lieux = list({l["id"]: l for l in lieux}.values())
    out: list[dict] = []
    for a in {x["id"]: x for x in aires}.values():
        segs = trace.segments([[a["lon"], a["lat"]]], AIRE_ECART_M)
        if not segs:
            continue
        along, off, cote = trace.place([a["lon"], a["lat"]], segs)
        if off > AIRE_ECART_M or cote <= 0 or along < ici or along > ici + AIRES_M:
            continue
        dedans = [l for l in lieux if _dans(l, a["box"])]
        cafes = [l for l in dedans if l["sorte"] == "cafe"]
        out.append({"nom": a["nom"] or "Aire", "lat": round(a["lat"], 5), "lon": round(a["lon"], 5), "m": round(along - ici), "services": a["services"],
                    "restos": min(50, sum(l["sorte"] in ("restaurant", "fast_food") for l in dedans)),
                    "cafe": None if not cafes else "h24" if any(l["h24"] for l in cafes) else "place",
                    "toilettes": a["toilettes"] or any(l["sorte"] == "toilets" for l in dedans),
                    "gazole": None, "box": a["box"]})
    out.sort(key=lambda a: a["m"])
    # La même aire dessinée deux fois (un nœud et son contour).
    net: list[dict] = []
    for a in out:
        if net and net[-1]["nom"] == a["nom"] and a["m"] - net[-1]["m"] < 800:
            continue
        net.append(a)
    return net[:MAX_AIRES]


def prix_de(aire: dict, stations: Any) -> float | None:
    """Le gazole de la station posée dans l'aire (jamais celle du village d'à côté)."""
    prix = []
    for s in stations if isinstance(stations, list) else []:
        try:
            ok = _dans({"lat": float(s["lat"]), "lon": float(s["lon"])}, aire["box"], 0.001)
            v = float((s.get("prices") or {}).get("gazole"))
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
        if ok and 0 < v < 10:
            prix.append(v)
    return min(prix) if prix else None


def ici(points: list, cum: list[float], position: Sequence[float] | None) -> float:
    return C.locate(position, points, cum)[0] if position else 0.0

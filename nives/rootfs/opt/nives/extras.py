"""What the map's vignette adds to a place, and the stops' departures.

Pure functions (no Home Assistant): the requests to build and the answers to
read. The keys come from Igor's options and never reach the card.

- Foursquare Places (the « Service key »): rating out of 10, price level,
  website, phone, hours, open now, a photo.
- Tavily: a short answer from the web about the place, with its sources.
- Navitia, as served by Île-de-France Mobilités (PRIM: métro, RER,
  Transilien, tram, bus in real time) and by the SNCF (trains all over
  France): the stop areas near a point, then their next departures.
"""

from __future__ import annotations

import base64
import html
import re
import unicodedata
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

FSQ_URL = "https://places-api.foursquare.com/places/search"
FSQ_VERSION = "2025-06-17"
FSQ_FIELDS = "fsq_place_id,name,location,categories,rating,price,website,tel,hours,photos,distance,social_media"
TAVILY_URL = "https://api.tavily.com/search"
# PRIM's Navitia: no coverage in its URLs since 2024 (the region is implied).
PRIM_BASE = "https://prim.iledefrance-mobilites.fr/marketplace/v2/navitia"
SNCF_BASE = "https://api.sncf.com/v1/coverage/sncf"
# Île-de-France, roughly (lon, lat): PRIM there, the SNCF elsewhere.
IDF_BBOX = (1.40, 48.10, 3.60, 49.25)


def norm(text: Any) -> str:
    """Lower case, no accents, letters and digits only (for matching names)."""
    t = unicodedata.normalize("NFD", str(text or "").lower())
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def same_name(a: Any, b: Any) -> bool:
    x, y = norm(a), norm(b)
    return bool(x and y) and (x == y or x in y or y in x)


# ----- Foursquare -----

def fsq_request(key: str, lat: float, lon: float, name: str) -> tuple[str, dict[str, str], dict[str, str]]:
    params = {"ll": f"{lat:.6f},{lon:.6f}", "query": str(name)[:80], "radius": "250", "limit": "5", "fields": FSQ_FIELDS}
    headers = {"Authorization": f"Bearer {key}", "X-Places-Api-Version": FSQ_VERSION, "Accept": "application/json"}
    return FSQ_URL, params, headers


def fsq_parse(body: Any, name: str) -> dict[str, Any] | None:
    """The place of that name among Foursquare's answers (the nearest), read."""
    results = body.get("results") if isinstance(body, dict) else None
    best = None
    for r in results or []:
        if isinstance(r, dict) and same_name(r.get("name"), name):
            if best is None or (r.get("distance") or 1e9) < (best.get("distance") or 1e9):
                best = r
    if not best:
        return None
    out: dict[str, Any] = {"name": best.get("name")}
    rating = best.get("rating")
    if isinstance(rating, (int, float)):
        out["rating"] = round(float(rating), 1)
    price = best.get("price")
    if isinstance(price, int) and 1 <= price <= 4:
        out["price"] = "€" * price
    for k in ("website", "tel"):
        if best.get(k):
            out[k] = str(best[k])
    hours = best.get("hours") or {}
    if isinstance(hours, dict):
        if hours.get("display"):
            out["hours"] = str(hours["display"])
        if isinstance(hours.get("open_now"), bool):
            out["open_now"] = hours["open_now"]
    photos = best.get("photos") or []
    if photos and isinstance(photos[0], dict) and photos[0].get("prefix"):
        out["photo"] = f"{photos[0]['prefix']}400x300{photos[0].get('suffix') or ''}"
    cats = [c.get("name") for c in best.get("categories") or [] if isinstance(c, dict) and c.get("name")]
    if cats:
        out["category"] = cats[0]
    social = best.get("social_media") or {}
    if isinstance(social, dict) and social.get("instagram"):
        out["instagram"] = f"https://www.instagram.com/{social['instagram']}"
    if best.get("fsq_place_id"):
        out["fsq_url"] = f"https://foursquare.com/v/{best['fsq_place_id']}"
    return out


# ----- Tavily -----

def tavily_body(name: str, city: str = "", kind: str = "") -> dict[str, Any]:
    # Asked in French, so the answer comes in French (the place's name alone drew English answers).
    name, kind, city = str(name).strip()[:70], str(kind).strip()[:40], str(city).strip()[:40]
    q = f"En français, en bref : qu'est-ce que « {name} »" + (f" ({kind})" if kind else "") + (f" à {city}" if city else "") + " ?"
    return {"query": q[:200], "search_depth": "basic", "include_answer": True, "max_results": 5, "country": "france"}


def tavily_parse(body: Any) -> dict[str, Any] | None:
    if not isinstance(body, dict):
        return None
    res = []
    for r in body.get("results") or []:
        if isinstance(r, dict) and str(r.get("url") or "").startswith("https://"):
            res.append({"title": str(r.get("title") or "")[:120], "url": r["url"], "text": str(r.get("content") or "")[:300]})
    answer = str(body.get("answer") or "").strip()
    if not answer and not res:
        return None
    return {"answer": answer[:600], "results": res[:4]}


# ----- Navitia (PRIM, SNCF) -----

def in_idf(lon: float, lat: float) -> bool:
    w, s, e, n = IDF_BBOX
    return w <= lon <= e and s <= lat <= n


def navitia_source(lon: float, lat: float, prim_key: str | None, sncf_key: str | None) -> tuple[str, dict[str, str]] | None:
    """Which Navitia to ask, and how (PRIM in Île-de-France, else the SNCF)."""
    if prim_key and in_idf(lon, lat):
        return PRIM_BASE, {"apikey": prim_key, "Accept": "application/json"}
    if sncf_key:
        tok = base64.b64encode(f"{sncf_key}:".encode()).decode()
        return SNCF_BASE, {"Authorization": f"Basic {tok}", "Accept": "application/json"}
    if prim_key and not sncf_key:
        return PRIM_BASE, {"apikey": prim_key, "Accept": "application/json"}
    return None


def nearby_path(lon: float, lat: float, distance: int = 300, kind: str = "stop_area") -> tuple[str, dict[str, str]]:
    """Les arrêts autour : zones d'arrêt (« stop_area », les deux côtés de la route ensemble) ou poteaux (« stop_point »)."""
    return f"/coords/{lon:.6f};{lat:.6f}/places_nearby", {"type[]": kind, "distance": str(distance), "count": "5"}


def pick_stop_area(body: Any, name: str = "") -> dict[str, Any] | None:
    """The stop area of that name (else the nearest)."""
    places = [p for p in (body.get("places_nearby") if isinstance(body, dict) else None) or [] if isinstance(p, dict) and p.get("embedded_type") == "stop_area"]
    if not places:
        return None
    named = [p for p in places if name and same_name(p.get("name") or (p.get("stop_area") or {}).get("name"), name)]
    p = (named or places)[0]
    sa = p.get("stop_area") or {}
    return {"id": p.get("id") or sa.get("id"), "name": sa.get("name") or p.get("name") or ""}


def pick_stop_point(body: Any, name: str = "") -> dict[str, Any] | None:
    """Le poteau de ce nom le plus proche (sinon le plus proche) : Navitia rend les plus proches d'abord, donc le côté
    de la route touché, et non celui d'en face (même nom, autre sens)."""
    places = [p for p in (body.get("places_nearby") if isinstance(body, dict) else None) or [] if isinstance(p, dict) and p.get("embedded_type") == "stop_point"]
    if not places:
        return None
    named = [p for p in places if name and same_name((p.get("stop_point") or {}).get("name") or p.get("name"), name)]
    p = (named or places)[0]
    sp = p.get("stop_point") or {}
    return {"id": p.get("id") or sp.get("id"), "name": sp.get("name") or p.get("name") or ""}


def departures_path(stop_id: str, kind: str = "stop_areas") -> tuple[str, dict[str, str]]:
    """Les départs des deux prochaines heures : 100 au plus, pour que toutes les lignes y soient (pas seulement les
    plus fréquentes) ; [parse_departures] n'en garde que deux par ligne et direction."""
    return f"/{kind}/{stop_id}/departures", {"count": "100", "data_freshness": "realtime", "duration": "7200", "depth": "1"}


def lines_path(stop_id: str, kind: str = "stop_areas") -> tuple[str, dict[str, str]]:
    """Toutes les lignes qui desservent l'arrêt, même sans passage dans les deux heures."""
    return f"/{kind}/{stop_id}/lines", {"count": "60", "depth": "0"}


# Le mode de l'arrêt touché (celui du calque des lignes d'Explorer) → les modes de Navitia qu'il garde.
FAMILLES = {
    "bus": {"Bus", "Car"},
    "tram": {"Tram"},
    "subway": {"Métro"},
    "rail": {"RER", "Transilien", "Train", "TER", "Grandes lignes"},
}
FAMILLE_DE = {"bus": "bus", "coach": "bus", "tram": "tram", "subway": "subway", "metro": "subway",
              "rer": "rail", "train": "rail", "transilien": "rail", "rail": "rail", "light_rail": "rail"}


def famille(mode: str | None) -> set[str] | None:
    """Les modes gardés pour un arrêt de ce mode ; None : mode inconnu ou absent, rien n'est filtré."""
    f = FAMILLE_DE.get(norm(mode).replace(" ", "_")) if mode else None
    return FAMILLES.get(f) if f else None


def _when(s: Any) -> datetime | None:
    try:
        return datetime.strptime(str(s), "%Y%m%dT%H%M%S")
    except (TypeError, ValueError):
        return None


MODE_FR = {"metro": "Métro", "rer": "RER", "tramway": "Tram", "bus": "Bus", "train": "Train", "localtrain": "Transilien", "rapidtransit": "RER",
           "longdistancetrain": "Grandes lignes", "ter": "TER", "funicular": "Funiculaire", "coach": "Car", "ferry": "Navette fluviale"}


def mode_of(info: dict[str, Any]) -> str:
    cm = norm(info.get("commercial_mode"))
    net = norm(info.get("network"))
    phys = norm(info.get("physical_mode"))
    if "transilien" in net or "transilien" in cm:
        return "Transilien"
    if "rer" in cm or "rer" in net:
        return "RER"
    if "metro" in cm:
        return "Métro"
    if "tram" in cm:
        return "Tram"
    if "tgv" in cm or "inoui" in cm or "ouigo" in cm or "intercites" in cm:
        return "Grandes lignes"
    if "ter" in cm.split():
        return "TER"
    if "bus" in cm or "bus" in phys:
        return "Bus"
    for k, v in MODE_FR.items():
        if k in cm.replace(" ", "") or k in phys.replace(" ", ""):
            return v
    return str(info.get("commercial_mode") or "Transport")


def parse_departures(body: Any, limit: int = 60, mode: str | None = None, par_ligne: int = 2) -> dict[str, Any]:
    """The next departures: line, its colours, direction, time, minutes
    from now, real time or timetable, and the delay when both are known.
    [mode] : le mode de l'arrêt touché ; les autres modes (le métro voisin d'un arrêt de bus) sont écartés AVANT
    la limite. Puis [par_ligne] passages au plus par ligne et direction, pour que toutes les lignes tiennent."""
    if not isinstance(body, dict):
        return {"departures": []}
    ctx = body.get("context") or {}
    now = _when(ctx.get("current_datetime")) or datetime.now()
    # Les heures de Navitia sont locales : `at` (ms) avec le fuseau du contexte, pour que l'appareil recompte les minutes.
    try:
        fuseau = ZoneInfo(str(ctx.get("timezone") or "Europe/Paris"))
    except (ValueError, KeyError, ZoneInfoNotFoundError):
        fuseau = ZoneInfo("Europe/Paris")
    out = []
    for d in body.get("departures") or []:
        if not isinstance(d, dict):
            continue
        info = d.get("display_informations") or {}
        sdt = d.get("stop_date_time") or {}
        t = _when(sdt.get("departure_date_time"))
        if not t:
            continue
        base = _when(sdt.get("base_departure_date_time"))
        delay = round((t - base).total_seconds() / 60) if base else 0
        status = str(sdt.get("data_freshness") or "")
        out.append({
            "mode": mode_of(info),
            "line": str(info.get("code") or info.get("label") or "")[:12],
            "color": "#" + str(info.get("color") or "6e8494")[:6],
            "text_color": "#" + str(info.get("text_color") or "ffffff")[:6],
            "direction": re.sub(r"\s*\(.*?\)\s*$", "", str(info.get("direction") or ""))[:60],
            "time": t.strftime("%H:%M"),
            "at": int(t.replace(tzinfo=fuseau).timestamp() * 1000),
            "min": max(0, round((t - now).total_seconds() / 60)),
            "realtime": status == "realtime",
            "delay": delay if delay > 0 else 0,
            "headsign": str(info.get("headsign") or "")[:20],
        })
    out.sort(key=lambda x: x["min"])
    garde = famille(mode)
    if garde:
        out = [d for d in out if d["mode"] in garde]
    vus: dict[tuple[str, str], int] = {}
    tenus = []
    for d in out:
        k = (d["line"], d["direction"])
        vus[k] = vus.get(k, 0) + 1
        if vus[k] <= par_ligne:
            tenus.append(d)
    out = tenus
    disruptions = [str((m.get("messages") or [{}])[0].get("text") or "")[:20000] for m in body.get("disruptions") or []
                   if isinstance(m, dict) and (m.get("messages") or [{}])[0].get("text")]
    return {"departures": out[:limit], "disruptions": [clean_alert(x) for x in disruptions[:3]]}


def parse_lines(body: Any, mode: str | None = None) -> list[dict[str, Any]]:
    """Les lignes de l'arrêt (mode, numéro, couleurs), du mode de l'arrêt si on le connaît ; chaque ligne une fois."""
    out, vus = [], set()
    garde = famille(mode)
    for l in (body.get("lines") if isinstance(body, dict) else None) or []:
        if not isinstance(l, dict):
            continue
        cm = l.get("commercial_mode") if isinstance(l.get("commercial_mode"), dict) else {}
        pm = (l.get("physical_modes") or [{}])[0] if isinstance(l.get("physical_modes"), list) and l.get("physical_modes") else {}
        m = mode_of({"commercial_mode": cm.get("name"), "network": (l.get("network") or {}).get("name") if isinstance(l.get("network"), dict) else "",
                     "physical_mode": pm.get("name") if isinstance(pm, dict) else ""})
        code = str(l.get("code") or l.get("name") or "")[:12]
        if not code or (garde and m not in garde) or (m, code) in vus:
            continue
        vus.add((m, code))
        ligne = {"mode": m, "line": code, "color": "#" + str(l.get("color") or "6e8494")[:6], "text_color": "#" + str(l.get("text_color") or "ffffff")[:6]}
        # Le code d'IDFM de la ligne (« line:IDFM:C01742 » → « C01742 ») : il relie les passages en direct (siri_idfm).
        m_ref = re.match(r"^line:IDFM:(C\d{3,8})$", str(l.get("id") or ""))
        if m_ref:
            ligne["ref"] = m_ref.group(1)
        out.append(ligne)
    return out


ALERT_MAX = 2000


def clean_alert(text: str) -> str:
    """Une alerte de PRIM ou de la SNCF (du HTML) en texte : balises retirées, PUIS entités décodées
    (« &#233; » → « é » ; une balise écrite « &lt;quai&gt; » reste du texte), blancs resserrés,
    entière jusqu'à ALERT_MAX caractères (la page la coupe et l'ouvre en entier au toucher)."""
    t = re.sub(r"<[^>]+>", " ", str(text or ""))
    t = html.unescape(t).replace("\xa0", " ")
    return re.sub(r"\s+", " ", t).strip()[:ALERT_MAX]


# ----- the IGN's altitudes (Géoplateforme, no key; France, the world coarser) -----

IGN_ALTI_URL = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json"


def alti_params(points: list[list[float]]) -> dict[str, str]:
    """The points ([lon, lat]) in one request, « | » between them."""
    return {"lon": "|".join(f"{p[0]:.6f}" for p in points), "lat": "|".join(f"{p[1]:.6f}" for p in points),
            "resource": "ign_rge_alti_wld", "delimiter": "|", "zonly": "true", "indent": "false"}


def alti_parse(body: Any, n: int) -> list[float | None] | None:
    """The altitudes, in the points' order (None where the IGN has none)."""
    els = body.get("elevations") if isinstance(body, dict) else None
    if not isinstance(els, list) or len(els) != n:
        return None
    out: list[float | None] = []
    for e in els:
        z = e.get("z") if isinstance(e, dict) else e
        try:
            z = float(z)
        except (TypeError, ValueError):
            z = None
        out.append(None if z is None or z <= -1000 else round(z, 1))
    return out


def climb(zs: list[float | None], noise: float = 3.0) -> tuple[int, int]:
    """Metres up and down along a profile (steps under `noise` ignored)."""
    up = down = 0.0
    last = None
    for z in zs:
        if z is None:
            continue
        if last is None:
            last = z
            continue
        d = z - last
        if abs(d) >= noise:
            if d > 0:
                up += d
            else:
                down -= d
            last = z
    return round(up), round(down)


# ----- what lies along a route (radars, stations) -----

def along_line(points: list[list[float]], items: list[dict[str, Any]], max_m: float) -> list[dict[str, Any]]:
    """The items ({lat, lon, …}) within `max_m` of the line ([lon, lat]
    points), each with `along_m` (its distance from the start along the
    line), in that order. A box around the line first, then each segment."""
    import math

    if len(points) < 2:
        return []
    lat0 = sum(p[1] for p in points) / len(points)
    kx, ky = 111320.0 * math.cos(math.radians(lat0)), 110540.0
    xy = [(p[0] * kx, p[1] * ky) for p in points]
    cum = [0.0]
    for i in range(1, len(xy)):
        cum.append(cum[-1] + math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]))
    pad = max_m * 1.5
    minx, maxx = min(x for x, _ in xy) - pad, max(x for x, _ in xy) + pad
    miny, maxy = min(y for _, y in xy) - pad, max(y for _, y in xy) + pad
    out = []
    for it in items:
        try:
            px, py = float(it["lon"]) * kx, float(it["lat"]) * ky
        except (KeyError, TypeError, ValueError):
            continue
        if not (minx <= px <= maxx and miny <= py <= maxy):
            continue
        best, at = None, 0.0
        for i in range(1, len(xy)):
            ax, ay = xy[i - 1]
            bx, by = xy[i]
            if (px < min(ax, bx) - max_m or px > max(ax, bx) + max_m or py < min(ay, by) - max_m or py > max(ay, by) + max_m):
                continue
            dx, dy = bx - ax, by - ay
            ll = dx * dx + dy * dy
            t = 0.0 if ll == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / ll))
            d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if best is None or d < best:
                best, at = d, cum[i - 1] + t * math.sqrt(ll)
        if best is not None and best <= max_m:
            out.append({**it, "along_m": round(at), "off_m": round(best)})
    out.sort(key=lambda x: x["along_m"])
    return out


def sample_every(points: list[list[float]], step_m: float) -> list[list[float]]:
    """Points every `step_m` along the line (its ends included)."""
    import math

    if not points:
        return []
    out, left = [points[0]], step_m
    for i in range(1, len(points)):
        a, b = points[i - 1], points[i]
        seg = math.hypot((b[0] - a[0]) * 111320.0 * math.cos(math.radians(a[1])), (b[1] - a[1]) * 110540.0)
        while seg >= left and seg > 0:
            f = left / seg
            a = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
            out.append(a)
            seg -= left
            left = step_m
        left -= seg
    if out[-1] != points[-1]:
        out.append(points[-1])
    return out

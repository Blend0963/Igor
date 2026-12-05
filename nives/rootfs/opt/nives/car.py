"""The car's guidance, driven by Igor: go somewhere, find a fuel station (or
any place) on the way, stop there.

The GPS card (igor-wall.js, igor-gps-card) guides to what is written in an
input_text, « lat,lon;Name », and, with a stop on the way, « …|lat,lon;Stop ».
These helpers write it, and answer what Igor needs to tell the driver: where a
place is, how far along the way, whether it is on the motorway (in a service
area) and how many minutes it adds to the trip.

Everything comes from free OpenStreetMap services: Nominatim (places),
Overpass (what is around), OSRM (routes). Network access goes through a
`fetch(method, url, params, data)` callable, so it can be tested offline.
"""

from __future__ import annotations

import math
import re
import time
import unicodedata
from collections.abc import Awaitable, Callable, Sequence
from typing import Any

NOMINATIM = "https://nominatim.openstreetmap.org/search"
OVERPASS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
)
OSRM = "https://router.project-osrm.org/route/v1/driving/"
TOMTOM_REVERSE = "https://api.tomtom.com/search/2/reverseGeocode/{lat:.6f},{lon:.6f}.json"
TOMTOM_SEARCH = "https://api.tomtom.com/search/2/search/{q}.json"
# France's automatic cameras, as the Ministry of the Interior publishes them
# (fixed, red light, average speed, level crossing…): about 3,700 places.
RADARS_URL = "https://radars.securite-routiere.gouv.fr/radars/all?_format=json"
RADAR_KINDS = {
    "fixes": "Radar fixe",
    "discriminants": "Radar discriminant",
    "feux": "Radar feu rouge",
    "troncons": "Radar tronçon",
    "niveaux": "Radar passage à niveau",
    "itineraire": "Radar d'itinéraire",
    "urbain": "Radar urbain",
}
# A town, a village: found by its name, it comes before a street of that name nearby.
SETTLEMENTS = {"city", "town", "village", "municipality", "hamlet", "suburb", "administrative"}
TOMTOM_ALONG = "https://api.tomtom.com/search/2/searchAlongRoute/{q}.json"
TOMTOM_NEARBY = "https://api.tomtom.com/search/2/categorySearch/{q}.json"
# France's fuel prices, the Ministry's instant flux (data.economie.gouv.fr):
# free, no key, a row a station, its fuels in columns, read every ten minutes.
FUEL_URL = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records"
# The flux says no word of the enseigne (its `pop` is only the road the
# station stands on: A motorway, R route). The brands come from the daily
# dataset an Opendatasoft portal enriches the same ministry system with:
# same station ids, a marque a row, read once and kept a week (a brand is
# not a price: it does not move).
BRANDS_URL = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/prix_des_carburants_j_7/records"
# With the TomTom key: TomTom's places (brands, opening hours, the detour it
# works out itself), the words it searches and its category ids where known.
# The categorySet codes are TomTom Search API v2's own numbers (the official
# examples: 7311 petrol station, 7309 charging, 7321 hospital, 7397 cash
# dispenser, 7326 pharmacy, 7315 restaurant, 7315015 fast food, 9376 cafe/pub,
# 7332005 supermarket, 7313 parking garage, 7369 open parking area, 7310
# repair shop). A kind without one is said by its words alone (the text of
# the query carries it) - a wrong code would answer an empty square, never
# an error, so only the codes known good stand here.
TOMTOM_KINDS: dict[str, tuple[str, str]] = {
    "fuel": ("petrol station", "7311"),
    "charging": ("electric vehicle station", "7309"),
    "rest": ("rest area", "7395"),
    "hospital": ("hospital", "7321"),
    "pharmacy": ("pharmacy", "7326"),
    "atm": ("cash dispenser", "7397"),
    "restaurant": ("restaurant", "7315,7315015"),
    "cafe": ("cafe", "9376"),
    "supermarket": ("supermarket", "7332005"),
    "toilets": ("toilets", ""),
    "parking": ("parking", "7313,7369"),
    "car_wash": ("car wash", "9155"),
    "car_repair": ("car repair", "7310"),
    "hotel": ("hotel", "7314"),
    "camping": ("camping", "7360"),
    "bakery": ("bakery", "9361018"),
    "bank": ("bank", "7328"),
    "post": ("post office", "7324"),
    "police": ("police station", "7322"),
    "attraction": ("tourist attraction", "7376"),
    "museum": ("museum", "7317"),
    "cinema": ("cinema", "7342"),
    "theme_park": ("amusement park", "9902"),
    "zoo": ("zoo", "9927"),
    "beach": ("beach", "9357"),
    "station": ("railroad station", "7380"),
    "airport": ("airport", "7383"),
    "car_rental": ("rent-a-car", "7312"),
}
MAX_TEXT = 120

# What Igor can look for, as Overpass filters (each one or more statements).
KINDS: dict[str, tuple[str, list[str]]] = {
    "fuel": ("station-service", ['nwr["amenity"="fuel"]']),
    "charging": ("borne de recharge", ['nwr["amenity"="charging_station"]']),
    "parking": ("parking", ['nwr["amenity"="parking"]["access"!~"^(private|no|customers)$"]']),
    "rest": ("aire de repos", ['nwr["highway"~"^(rest_area|services)$"]']),
    "toilets": ("toilettes", ['nwr["amenity"="toilets"]']),
    "hospital": ("hôpital", ['nwr["amenity"="hospital"]']),
    "pharmacy": ("pharmacie", ['nwr["amenity"="pharmacy"]']),
    "atm": ("distributeur", ['nwr["amenity"="atm"]', 'nwr["amenity"="bank"]["atm"="yes"]']),
    "supermarket": ("supermarché", ['nwr["shop"="supermarket"]']),
    "restaurant": ("restaurant", ['nwr["amenity"~"^(restaurant|fast_food)$"]']),
    "cafe": ("café", ['nwr["amenity"="cafe"]']),
    "car_wash": ("station de lavage", ['nwr["amenity"="car_wash"]']),
    "car_repair": ("garage", ['nwr["shop"="car_repair"]']),
    "hotel": ("h\u00f4tel", ['nwr["tourism"~"^(hotel|motel|guest_house)$"]']),
    "camping": ("camping", ['nwr["tourism"~"^(camp_site|caravan_site)$"]']),
    "bakery": ("boulangerie", ['nwr["shop"="bakery"]']),
    "bank": ("banque", ['nwr["amenity"="bank"]']),
    "post": ("poste", ['nwr["amenity"="post_office"]']),
    "police": ("police", ['nwr["amenity"="police"]']),
    "attraction": ("attraction", ['nwr["tourism"="attraction"]']),
    "museum": ("mus\u00e9e", ['nwr["tourism"="museum"]']),
    "cinema": ("cin\u00e9ma", ['nwr["amenity"="cinema"]']),
    "theme_park": ("parc d'attractions", ['nwr["tourism"="theme_park"]']),
    "zoo": ("zoo", ['nwr["tourism"="zoo"]']),
    "beach": ("plage", ['nwr["natural"="beach"]']),
    "station": ("gare", ['nwr["railway"~"^(station|halt)$"]']),
    "airport": ("a\u00e9roport", ['nwr["aeroway"="aerodrome"]']),
    "car_rental": ("location de voitures", ['nwr["amenity"="car_rental"]']),
}
# Words a driver says → the kind.
KIND_WORDS = {
    "essence": "fuel", "carburant": "fuel", "station": "fuel", "gasoil": "fuel", "gazole": "fuel", "diesel": "fuel",
    "station-service": "fuel", "station service": "fuel", "plein": "fuel", "gas": "fuel",
    "recharge": "charging", "borne": "charging", "electrique": "charging",
    "aire": "rest", "repos": "rest", "pause": "rest",
    "wc": "toilets", "toilette": "toilets",
    "hopital": "hospital", "urgences": "hospital",
    "pharmacie": "pharmacy", "distributeur": "atm", "banque": "atm", "dab": "atm",
    "supermarche": "supermarket", "courses": "supermarket", "manger": "restaurant", "restaurant": "restaurant",
    "cafe": "cafe", "lavage": "car_wash", "garage": "car_repair", "parking": "parking",
    "hotel": "hotel", "dormir": "hotel", "nuit": "hotel",
    "camping": "camping", "caravane": "camping",
    "boulangerie": "bakery", "pain": "bakery",
    "poste": "post", "police": "police", "gendarmerie": "police",
    "musee": "museum", "cinema": "cinema", "film": "cinema",
    "plage": "beach", "gare": "station", "train": "station",
    "aeroport": "airport", "avion": "airport", "zoo": "zoo",
}
HOME_WORDS = {"maison", "domicile", "home", "chez moi", "a la maison", "chez nous", "la maison"}
# The words that carry no place of their own (« à », « vers », « la »): a name
# is what stands once they are gone.
SMALL_WORDS = ("le", "la", "les", "de", "des", "du", "un", "une", "au", "aux", "a", "en", "d", "l", "sur", "vers", "dans", "pour")

Fetch = Callable[[str, str, dict | None, Any], Awaitable[Any]]


def fold(text: str) -> str:
    """Lower case, no accents, single spaces — an apostrophe (’ or ') ends a
    word, it never glues two: « d’Orléans » and « d'Orléans » fold alike."""
    t = str(text or "").replace("’", " ").replace("'", " ")
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", t).strip()


def kind_of(text: str) -> str | None:
    t = fold(text).replace("_", " ")
    if t.replace(" ", "_") in KINDS:
        return t.replace(" ", "_")
    for word, kind in KIND_WORDS.items():
        if word in t:
            return kind
    return None


def haversine_m(a: Sequence[float], b: Sequence[float]) -> float:
    """Metres between two [lon, lat] points."""
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371000.0 * 2 * math.asin(min(1.0, math.sqrt(h)))


# ----- the input_text: « lat,lon;Name|lat,lon;Stop » -----
_POINT = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:;\s*(.*))?$")


def parse_point(text: str) -> dict | None:
    m = _POINT.match(str(text or ""))
    if not m:
        return None
    lat, lon = float(m.group(1)), float(m.group(2))
    if abs(lat) > 90 or abs(lon) > 180:
        return None
    return {"lat": lat, "lon": lon, "name": (m.group(3) or "").strip() or "destination"}


def parse_destination(text: str) -> dict | None:
    """{lat, lon, name, via: [points]} or None."""
    body, _, flags = str(text or "").partition("#")
    parts = [p for p in body.split("|") if p.strip()]
    if not parts:
        return None
    dest = parse_point(parts[0])
    if not dest:
        return None
    dest["via"] = [v for v in (parse_point(p) for p in parts[1:]) if v]
    # What to keep off, asked by voice: « …#mt » (m motorways, t tolls, f ferries).
    dest["avoid"] = [AVOID_FLAGS[c] for c in flags if c in AVOID_FLAGS]
    return dest


AVOID_FLAGS = {"m": "motorways", "t": "tollRoads", "f": "ferries"}
AVOID_WORDS = {"motorways": "m", "tolls": "t", "tollRoads": "t", "ferries": "f"}


def format_destination(dest: dict, via: Sequence[dict] = (), avoid: Sequence[str] = ()) -> str:
    """The input_text's value, names shortened to fit 120 characters."""
    points = [dest, *via]
    coords = [f"{p['lat']:.6f},{p['lon']:.6f}" for p in points]
    flags = "".join(sorted({AVOID_WORDS[a] for a in avoid if a in AVOID_WORDS}))
    suffix = f"#{flags}" if flags else ""
    room = MAX_TEXT - len(suffix) - sum(len(c) + 1 for c in coords) - (len(points) - 1)
    each = max(0, room // len(points))
    names = [re.sub(r"[|;]", " ", str(p.get("name") or ""))[:each].strip() for p in points]
    return "|".join(f"{c};{n}" if n else c for c, n in zip(coords, names))[: MAX_TEXT - len(suffix)] + suffix


# ----- the route -----
def route_points(route: dict) -> tuple[list[list[float]], list[float]]:
    """The route's [lon, lat] points and the distance (m) from its start to each."""
    coords = route.get("geometry", {}).get("coordinates") or []
    cum = [0.0]
    for i in range(1, len(coords)):
        cum.append(cum[-1] + haversine_m(coords[i - 1], coords[i]))
    return coords, cum


def motorway_spans(route: dict, coords: list, cum: list) -> list[tuple[float, float]]:
    """Where along the route (metres) the road is a motorway: OSRM's steps
    whose road is classed « motorway » or numbered A…/E…."""
    spans = []
    for leg in route.get("legs") or []:
        for st in leg.get("steps") or []:
            classes = {c for x in st.get("intersections") or [] for c in x.get("classes") or []}
            ref = str(st.get("ref") or "")
            if "motorway" in classes or re.match(r"^\s*A\s?\d", ref):
                g = st.get("geometry", {}).get("coordinates") or []
                if len(g) >= 2:
                    a, _ = locate(g[0], coords, cum)
                    b, _ = locate(g[-1], coords, cum)
                    spans.append((min(a, b), max(a, b)))
    return spans


def locate(p: Sequence[float], coords: list, cum: list) -> tuple[float, float]:
    """(metres along the route, metres off it) for a [lon, lat] point."""
    best = (0.0, float("inf"))
    if len(coords) < 2:
        return best
    k = math.cos(math.radians(p[1]))
    for i in range(1, len(coords)):
        ax, ay = coords[i - 1][0] * k, coords[i - 1][1]
        bx, by = coords[i][0] * k, coords[i][1]
        px, py = p[0] * k, p[1]
        dx, dy = bx - ax, by - ay
        t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
        q = [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t]
        off = haversine_m(p, q)
        if off < best[1]:
            best = (cum[i - 1] + haversine_m(coords[i - 1], q), off)
    return best


def thin(coords: list, cum: list, upto_m: float, max_points: int = 120) -> list[list[float]]:
    """The route's first `upto_m` metres, in at most `max_points` points."""
    part = [c for c, d in zip(coords, cum) if d <= upto_m] or coords[:1]
    step = max(1, math.ceil(len(part) / max_points))
    out = part[::step]
    if out[-1] != part[-1]:
        out.append(part[-1])
    return out


def poi_query(kind: str, *, line: list | None = None, center: Sequence[float] | None = None, radius: float = 1500) -> str:
    """Overpass: the kind around the route's line (or a point), with the
    motorway service areas around, to tell which place is in one."""
    if line:
        where = "(around:%d,%s)" % (radius, ",".join(f"{p[1]:.5f},{p[0]:.5f}" for p in line))
    else:
        where = "(around:%d,%.6f,%.6f)" % (radius, center[1], center[0])
    stmts = "".join(f"{s}{where};" for s in KINDS[kind][1])
    areas = f'way["highway"~"^(services|rest_area)$"]{where};'
    return f"[out:json][timeout:25];({stmts});out center tags 200;({areas});out center tags bb 100;"


def parse_places(body: Any, kind: str) -> tuple[list[dict], list[dict]]:
    """Overpass' answer → (places, service areas with their box)."""
    places, areas = [], []
    filters = KINDS[kind][1]
    for e in (body or {}).get("elements") or []:
        tags = e.get("tags") or {}
        lat = e.get("lat", (e.get("center") or {}).get("lat"))
        lon = e.get("lon", (e.get("center") or {}).get("lon"))
        if lat is None or lon is None:
            continue
        if tags.get("highway") in ("services", "rest_area") and "bounds" in e:
            b = e["bounds"]
            areas.append({"name": tags.get("name") or "", "box": (b["minlon"], b["minlat"], b["maxlon"], b["maxlat"]),
                          "services": tags.get("highway") == "services"})
            if kind != "rest":
                continue
        if not _matches(tags, filters):
            continue
        name = tags.get("name") or tags.get("brand") or tags.get("operator") or KINDS[kind][0]
        places.append({
            "id": f"{e.get('type')}{e.get('id')}",
            "name": str(name)[:60],
            "brand": str(tags.get("brand") or "")[:40],
            "lat": float(lat), "lon": float(lon),
            "opening_hours": str(tags.get("opening_hours") or "")[:60],
            "city": str(tags.get("addr:city") or "")[:40],
        })
    return places, areas


def _matches(tags: dict, filters: list[str]) -> bool:
    for f in filters:
        ok = True
        for key, op, val in re.findall(r'\["([^"]+)"(=|~|!~)"([^"]*)"\]', f):
            v = str(tags.get(key, ""))
            if op == "=" and v != val:
                ok = False
            elif op == "~" and not re.search(val, v):
                ok = False
            elif op == "!~" and v and re.search(val, v):
                ok = False
        if ok:
            return True
    return False


def parse_tomtom(body: Any) -> list[dict]:
    """TomTom's search answer → places (with TomTom's detour in seconds when along a route)."""
    out = []
    for r in (body or {}).get("results") or []:
        pos = r.get("position") or {}
        poi = r.get("poi") or {}
        try:
            lat, lon = float(pos["lat"]), float(pos["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        brands = [b.get("name") for b in poi.get("brands") or [] if isinstance(b, dict) and b.get("name")]
        hours = poi.get("openingHours") or {}
        out.append({
            "id": str(r.get("id") or f"{lat},{lon}"),
            "name": str(poi.get("name") or (brands[0] if brands else "") or "")[:60],
            "brand": str(brands[0] if brands else "")[:40],
            "lat": lat, "lon": lon,
            "opening_hours": str(hours.get("mode") or "")[:60] if isinstance(hours, dict) else "",
            "city": str((r.get("address") or {}).get("municipality") or "")[:40],
            "detour_s": r.get("detourTime"),
        })
    return out


def parse_radars(body: Any) -> list[dict]:
    """The official list → [{id, kind, what, lat, lon}], bad rows dropped."""
    out = []
    for r in body if isinstance(body, list) else []:
        if not isinstance(r, dict):
            continue
        try:
            lat, lon = float(r["lat"]), float(r["lng"])
        except (KeyError, TypeError, ValueError):
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
            continue
        kind = str(r.get("type") or "")
        out.append({"id": f"fr{r.get('id')}", "kind": kind, "what": RADAR_KINDS.get(kind, "Radar"),
                    "lat": round(lat, 6), "lon": round(lon, 6)})
    return out


def radars_near(items: Sequence[dict], lat: float, lon: float, radius_m: float) -> list[dict]:
    """Those within `radius_m` of a point (a quick box first)."""
    dlat = radius_m / 111320.0
    dlon = dlat / max(0.05, math.cos(math.radians(lat)))
    return [
        r for r in items
        if abs(r["lat"] - lat) <= dlat and abs(r["lon"] - lon) <= dlon
        and haversine_m((lon, lat), (r["lon"], r["lat"])) <= radius_m
    ]


def parse_speed_limit(body: Any) -> int | None:
    """TomTom's reverse geocoding → the road's limit in km/h (« 50.00KPH », « 30.00MPH »)."""
    for a in (body or {}).get("addresses") or []:
        m = re.match(r"^\s*(\d+(?:\.\d+)?)\s*(KPH|MPH)", str((a.get("address") or {}).get("speedLimit") or ""), re.I)
        if m:
            v = float(m.group(1)) * (1.609344 if m.group(2).upper() == "MPH" else 1)
            return int(round(v)) if 5 <= v <= 200 else None
    return None


def parse_town(body: Any) -> str:
    """TomTom's reverse geocoding → the town (« Corbeil-Essonnes »), or ""."""
    for a in (body or {}).get("addresses") or []:
        ad = a.get("address") or {}
        town = ad.get("municipality") or ad.get("municipalitySubdivision") or ""
        if town:
            return str(town).split(",")[0].strip()[:40]
    return ""


def parse_street(body: Any) -> str:
    """TomTom's reverse geocoding → the street (« Rue de Paris »), else the road number
    (« D915 »), or "" — what the head unit's street plate shows."""
    for a in (body or {}).get("addresses") or []:
        ad = a.get("address") or {}
        street = str(ad.get("streetName") or "").strip()
        if not street:
            numbers = ad.get("routeNumbers") or []
            street = str(numbers[0]).strip() if isinstance(numbers, list) and numbers else ""
        if street:
            return street[:60]
    return ""


def parse_nominatim(rows: Any) -> list[dict]:
    out = []
    for r in rows if isinstance(rows, list) else []:
        try:
            lat, lon = float(r["lat"]), float(r["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        parts = str(r.get("display_name") or "").split(", ")
        settlement = str(r.get("addresstype") or r.get("type") or "") in SETTLEMENTS
        out.append({"lat": lat, "lon": lon, "name": str(r.get("name") or parts[0])[:60],
                    "address": ", ".join(parts[:4])[:160],
                    "settlement": settlement, "type": "geo" if settlement else "other",
                    "city": (parts[1] if len(parts) > 1 else "")[:60]})
    return out


def town_split(query: str) -> tuple[str, str] | None:
    """« porte d'Orléans à Paris » → (« porte d'Orléans », « Paris »): the place
    and the town said after a « à » (or its unaccented twin, as speech may
    write it). The place must stand; the town is a word or three at the end."""
    q = str(query or "").strip()
    for sep in (" à ", " a "):
        if sep in q:
            place, _, town = q.rpartition(sep)
            if place.strip() and town.strip() and len(town.split()) <= 3:
                return place.strip(), town.strip()
    return None


def parse_tomtom_search(body: Any) -> list[dict]:
    """TomTom's fuzzy search → places: a POI's name, else the street and number.
    Each place keeps its kind (`addr`, `poi`, `street`, `geo`: a town) and its
    town, so a full address never falls on the town alone."""
    out = []
    kinds = {"POINT_ADDRESS": "addr", "STREET_ADDRESS": "addr", "ADDRESS": "addr", "POI": "poi", "STREET": "street"}
    towns = {"GEOGRAPHY", "MUNICIPALITY", "LOCALITY", "NEIGHBOURHOOD"}
    for r in (body or {}).get("results") or []:
        pos, addr, poi = r.get("position") or {}, r.get("address") or {}, r.get("poi") or {}
        try:
            lat, lon = float(pos["lat"]), float(pos["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        full = str(addr.get("freeformAddress") or "")
        street = " ".join(x for x in (str(addr.get("streetNumber") or ""), str(addr.get("streetName") or "")) if x)
        name = str(poi.get("name") or street or addr.get("municipality") or full.split(",")[0])
        kind = str(r.get("resultType") or r.get("type") or "").upper()
        out.append({"id": str(r.get("id") or ""), "brand": str(poi.get("brand") or "")[:40],
                    "lat": lat, "lon": lon, "name": name[:60], "address": full[:160],
                    "type": kinds.get(kind, "geo" if kind in towns else "other"),
                    "city": str(addr.get("municipality") or "")[:60]})
    return out


def parse_fuel(body: Any) -> list[dict]:
    """The Ministry's fuel prices (data.economie.gouv.fr): one row a station,
    its fuels in columns (gazole_prix, sp98_prix…) since the v2 rework — read
    with care, the portal's columns have moved before, and a station without
    a reading is still a station (it simply says nothing)."""
    out = []
    for r in (body or {}).get("results") or []:
        f = r.get("fields") if isinstance(r.get("fields"), dict) else r
        if not isinstance(f, dict):
            continue
        # The geom first — the portal's own point. The text latitude/longitude
        # columns only stand behind it, and they keep the old degrees-times-a-
        # hundred-thousand ("4716719" for 47.16719°): a latitude above 90 (a
        # longitude above 180) betrays that format and is brought back down.
        g = f.get("geom") or r.get("geometry") or {}
        lat, lon = None, None
        if isinstance(g, dict):
            lat, lon = g.get("lat"), g.get("lon")
            if lat is None and isinstance(g.get("coordinates"), (list, tuple)) and len(g["coordinates"]) == 2:
                lon, lat = g["coordinates"]
        if lat is None or lon is None:
            lat, lon = f.get("latitude"), f.get("longitude")
        try:
            lat, lon = float(lat), float(lon)
            if abs(lat) > 90:
                lat /= 100000.0
            if abs(lon) > 180:
                lon /= 100000.0
        except (TypeError, ValueError):
            continue
        prices, maj, rupt = {}, {}, {}
        for k in ("gazole", "sp95", "sp98", "e10", "e85", "gplc"):
            v, m = f.get(k + "_prix"), f.get(k + "_maj")
            if v is None and isinstance(f.get("prix"), list):
                for p in f["prix"]:
                    if isinstance(p, dict) and fold(p.get("@nom") or p.get("nom") or "") == k:
                        v, m = p.get("@valeur") or p.get("valeur"), p.get("@maj") or p.get("maj")
            try:
                prices[k] = round(float(v), 3)
            except (TypeError, ValueError):
                # A price that never came may be a dry tap, not a silence: the
                # flux says so itself (rupture_type temporaire or definitive,
                # with its begin date) — the words "à sec" stand where the
                # price would have.
                if f.get(k + "_rupture_type") or f.get(k + "_rupture_debut"):
                    rupt[k] = str(f.get(k + "_rupture_type") or "temporaire")[:12]
                continue
            if m:
                maj[k] = str(m)[:16]
        if isinstance(f.get("rupture"), list):
            for p in f["rupture"]:
                if not isinstance(p, dict):
                    continue
                k = fold(p.get("@nom") or p.get("nom") or "")
                if k in ("gazole", "sp95", "sp98", "e10", "e85", "gplc") and k not in prices and k not in rupt:
                    rupt[k] = str(p.get("@type") or p.get("type") or "temporaire")[:12]
        out.append({"lat": round(lat, 6), "lon": round(lon, 6),
                    "address": str(f.get("adresse") or f.get("address") or "")[:80],
                    "city": str(f.get("ville") or f.get("city") or "")[:60],
                    "id": str(f.get("id") or r.get("recordid") or "")[:16],
                    "prices": prices, "maj": maj, "rupture": rupt})
    # The ministry sometimes says a station twice — two rows, one pin. The
    # same folded address within 100 m is one station: the prices of both
    # are kept, the place said once. Two different addresses (a motorway's
    # two aires, one a carriageway each) stand two hundred metres apart and
    # both stay.
    kept: list[dict] = []
    for s in out:
        twin = None
        for o in kept:
            if fold(s["address"]) == fold(o["address"]) and haversine_m((s["lon"], s["lat"]), (o["lon"], o["lat"])) < 100:
                twin = o
                break
        if twin:
            if not twin.get("brand") and s.get("brand"):
                twin["brand"] = s["brand"]
            for k, v in s["prices"].items():
                twin["prices"].setdefault(k, v)
            for k, v in s["maj"].items():
                twin["maj"].setdefault(k, v)
            for k, v in s["rupture"].items():
                twin["rupture"].setdefault(k, v)
            continue
        kept.append(s)
    return kept


def merge_places(local: list[dict], world: list[dict], query: str, near: Sequence[float] | None) -> list[dict]:
    """Nearby results first, nearest first; then the rest of the world. A town
    asked by its name (« Lyon ») comes before a « rue de Lyon » nearby."""
    if near:
        local = sorted(local, key=lambda p: haversine_m(near, (p["lon"], p["lat"])))
    out: list[dict] = []
    q = fold(query)
    towns = [p for p in world if p.get("settlement") and fold(p["name"]) == q]
    for p in [*towns[:1], *local, *world]:
        if not any(haversine_m((p["lon"], p["lat"]), (o["lon"], o["lat"])) < 30 for o in out):
            out.append(p)
    return out


# A street asked by its name: « va rue de Pathé » (no town said). Whole words
# only — « porte » is not a street, though « rte » hides inside it.
STREET_WORDS = ("rue", "avenue", "boulevard", "impasse", "allee", "chemin", "quai", "place",
                "route", "rte", "rond-point", "cours", "square", "voie", "passage", "citee")


def street_said(q: str) -> bool:
    """A street's kind was said: a whole word of the query starts with one."""
    return any(t.startswith(w) for t in q.split() for w in STREET_WORDS)


def words_of(text: str) -> list[str]:
    """The words of a name: folded, cut on everything that is not a letter or
    a figure — an apostrophe (’ or ') ends a word, it never glues two."""
    t = str(text or "").replace("’", " ").replace("'", " ")
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return [w for w in re.split(r"[^a-z0-9]+", t) if w]


def place_said(name: str, q: str) -> bool:
    """Whether a place's name was said in the query, whatever its punctuation:
    « Porte d'Orléans » sits in « porte d'Orléans à Paris » even when the
    apostrophes differ — every word of the name (the small ones apart) was
    said."""
    n = fold(name)
    if not n:
        return False
    if n in q:
        return True
    nt = [w for w in words_of(name) if len(w) > 2 and w not in ("les", "des")]
    if not nt:
        return False
    qt = set(words_of(q))
    return all(w in qt for w in nt)


def pick_place(query: str, found: list[dict]) -> tuple[dict, list[dict]]:
    """The place to go to for a spoken query, and the list to confirm (empty:
    nothing to confirm). A full address (a number, or a street and its town)
    keeps its street result and never falls on the town alone; a street asked
    without its town and found in several towns is confirmed first; a place
    said with its town (« porte d'Orléans à Paris ») is never swallowed by
    the town itself — and when the search understood nothing but the town,
    the driver chooses instead of being driven to the town's middle."""
    q = fold(query)
    numbered = re.search(r"\b\d{1,4}\b", q) is not None
    if not numbered and not street_said(q):
        # The town itself came first while the query names a place: the named
        # place wins (its words were said in the query).
        if fold(found[0].get("name") or "") == q:
            return found[0], []
        named = [p for p in found if p.get("type") != "geo" and place_said(p.get("name") or "", q)]
        if named:
            return named[0], []
        if found[0].get("type") == "geo":
            # The search understood only the town: the places first, the town
            # last — « la première » must never be the town's middle.
            rest = [p for p in found[1:] if p.get("type") != "geo"]
            return found[0], (rest + [found[0]])[:5]
        # A place asked in several words that no result's name carries: the
        # driver chooses instead of being driven to the first answer.
        if len([w for w in words_of(q) if w not in SMALL_WORDS]) >= 2:
            return found[0], found[:5]
        return found[0], []
    ranked = [p for p in found if p.get("type") != "geo"] or found
    if numbered:
        return ranked[0], []
    # The town said with the street (« rue de Pathé à Orléans »): the results
    # of that town only — the query was precise, no question.
    words = q.split()
    said = [p for p in ranked if p.get("city") and words[-1] in fold(p["city"]).split()] if words else []
    if said:
        return said[0], []
    cities = []
    for p in ranked:
        c = fold(p.get("city") or "")
        if c and c not in cities:
            cities.append(c)
    return ranked[0], (ranked[:5] if len(cities) > 1 else [])


def in_area(p: dict, areas: list[dict]) -> dict | None:
    pad = 0.0015  # about 150 m around the area's box
    for a in areas:
        w, s, e, n = a["box"]
        if w - pad <= p["lon"] <= e + pad and s - pad <= p["lat"] <= n + pad:
            return a
    return None


class Car:
    """The car's guidance through the OpenStreetMap services (and TomTom's
    places when a key is given)."""

    def __init__(self, fetch: Fetch, tomtom_key: Callable[[], str | None] | None = None) -> None:
        self.fetch = fetch
        self.tomtom_key = tomtom_key or (lambda: None)
        self.last_source = "osm"
        # The stations' enseignes, read once from the enriched daily dataset
        # and kept a week; a failed read is retried an hour later, not every
        # fuel ask.
        self.brands: dict[str, str] = {}
        self.brands_at: float | None = None
        self.brands_backoff = 0.0

    async def tomtom_along(self, kind: str, line: list, key: str) -> list[dict]:
        """TomTom's places along the route (at most 15 minutes of detour)."""
        q, cat = TOMTOM_KINDS[kind]
        params = {"key": key, "maxDetourTime": "900", "limit": "15", "language": "fr-FR", "sortBy": "detourTime"}
        if cat:
            params["categorySet"] = cat
        body = {"route": {"points": [{"lat": p[1], "lon": p[0]} for p in line]}}
        return parse_tomtom(await self.fetch("POST", TOMTOM_ALONG.format(q=q.replace(" ", "%20")), params, None, body))

    async def tomtom_near(self, kind: str, car: Sequence[float], key: str, radius: int = 15000, limit: int = 10) -> list[dict]:
        q, cat = TOMTOM_KINDS[kind]
        params = {"key": key, "lat": f"{car[1]:.6f}", "lon": f"{car[0]:.6f}", "radius": str(radius), "limit": str(limit), "language": "fr-FR"}
        if cat:
            params["categorySet"] = cat
        return parse_tomtom(await self.fetch("GET", TOMTOM_NEARBY.format(q=q.replace(" ", "%20")), params, None))

    async def fuel_brands(self, ids: Sequence[str]) -> dict[str, str]:
        """The enseignes of the stations asked, by the ministry's own station
        id, from the enriched daily dataset (same ids, a marque a row). The
        whole map is kept a week and only the unknown ids are asked for; a
        read that fails is retried an hour later — a name missing is a
        station said by its address, never a price lost."""
        now = time.monotonic()
        if now < self.brands_backoff:
            return self.brands
        missing = sorted({i for i in ids if i and i not in self.brands})
        if missing and self.brands_at is not None and now - self.brands_at < 604800:
            missing = []  # the week's map stands; unknown ids stay unknown
        if not missing:
            return self.brands
        idkeys = ("id", "id_station", "idstation", "identifiant_station", "identifiant")
        brkeys = ("marque", "Marque", "brand", "enseigne")
        nmkeys = ("nom", "Nom", "name")
        # A hundred a ask (the portal's own page): the flux never says more
        # stations than that around a car.
        for i in range(0, len(missing), 100):
            chunk = missing[i:i + 100]
            where = "id IN (" + ",".join('"%s"' % x for x in chunk) + ")"
            try:
                body = await self.fetch("GET", BRANDS_URL, {"where": where, "limit": "100"}, None)
            except Exception:  # noqa: BLE001 - a name is a bonus, not a need
                self.brands_backoff = now + 3600
                return self.brands
            for r in (body or {}).get("results") or []:
                f = r.get("fields") if isinstance(r.get("fields"), dict) else r
                if not isinstance(f, dict):
                    continue
                rid = next((str(f[k]) for k in idkeys if f.get(k) not in (None, "")), "")
                br = next((str(f[k]).strip() for k in brkeys if f.get(k) not in (None, "")), "")
                if not br:
                    br = next((str(f[k]).strip() for k in nmkeys if f.get(k) not in (None, "")), "")
                if rid and br:
                    self.brands[rid] = br[:40]
        self.brands_at = now
        return self.brands

    async def fuel(self, lat: float, lon: float, radius_m: int = 3000) -> list[dict]:
        """The fuel prices of the stations around a point, from the Ministry's
        instant flux. The portal's own distance function, spelled the way the
        prix-carburant integration — fifty contributors, many users — has
        proven it: `distance(geom, geom'POINT(lon lat)', Nkm)`, kilometres.
        The plain box on the geom stays behind as the spare ask, for the day
        the portal's function moves again; the log says which of the two
        answered, and a refusal's body is read, not guessed."""
        km = max(1, round(radius_m / 1000.0))
        geo = f"distance(geom, geom'POINT({lon:.6f} {lat:.6f})', {km}km)"
        # The hundred kept are the hundred nearest: a dense city holds more
        # stations than the ask keeps, and an arbitrary hundred would leave
        # the car's own neighbours out.
        order = f"distance(geom, geom'POINT({lon:.6f} {lat:.6f})')"
        dlat = radius_m / 111320.0
        dlon = dlat / max(0.2, math.cos(math.radians(lat)))
        box = (f"in_bbox(geom, {lat + dlat:.6f}, {lon - dlon:.6f},"
               f" {lat - dlat:.6f}, {lon + dlon:.6f})")
        # The distance ask first; a refused ask (the portal's function moved,
        # a gateway in a mood) falls to the plain box before giving up — the
        # box is cruder but it is an answer. When both are refused, the error
        # carries both reasons: the second must not bury the first.
        first: Exception | None = None
        try:
            out = parse_fuel(await self.fetch("GET", FUEL_URL, {"where": geo, "order_by": order, "limit": "100"}, None))
            if out:
                return await self.fuel_named(out)
        except Exception as err:  # noqa: BLE001 - the box is asked before despair
            first = err
        try:
            out = parse_fuel(await self.fetch("GET", FUEL_URL, {"where": box, "order_by": order, "limit": "100"}, None))
            return await self.fuel_named(out)
        except Exception as err:  # noqa: BLE001 - both refused: say both
            if first is None:
                raise
            raise RuntimeError(f"{first} (then the box said: {err})") from None

    async def fuel_named(self, stations: list[dict]) -> list[dict]:
        """The stations given their enseigne, where the brands' map knows one:
        the ministry's own rows stay nameless (its `pop` is the road, not the
        name), the enriched dataset speaks for them."""
        try:
            brands = await self.fuel_brands([s.get("id", "") for s in stations])
        except Exception:  # noqa: BLE001 - a name is a bonus, not a need
            return stations
        for s in stations:
            b = brands.get(s.get("id", ""))
            if b and not s.get("brand"):
                s["brand"] = b
        return stations

    async def overpass(self, query: str) -> Any:
        last: Exception | None = None
        for url in OVERPASS:
            try:
                return await self.fetch("POST", url, None, {"data": query})
            except Exception as err:  # noqa: BLE001 - busy: the next mirror
                last = err
        raise last or RuntimeError("overpass")

    async def route(self, points: Sequence[Sequence[float]], steps: bool = True) -> dict | None:
        """OSRM's route through [lon, lat] points, or None."""
        path = ";".join(f"{p[0]:.6f},{p[1]:.6f}" for p in points)
        params = {"overview": "full", "geometries": "geojson", "steps": "true" if steps else "false"}
        body = await self.fetch("GET", OSRM + path, params, None)
        routes = (body or {}).get("routes") or []
        return routes[0] if routes else None

    async def speed_limit(self, lat: float, lon: float, heading: float | None, key: str) -> int | None:
        """The limit of the road at a point, the way the car goes (TomTom)."""
        params = {"key": key, "returnSpeedLimit": "true", "radius": "40"}
        if heading is not None:
            params["heading"] = str(int(heading) % 360)
        body = await self.fetch("GET", TOMTOM_REVERSE.format(lat=lat, lon=lon), params, None)
        self.last_town = parse_town(body)
        self.last_street = parse_street(body)
        return parse_speed_limit(body)

    async def geocode(self, query: str, near: Sequence[float] | None, limit: int = 6) -> list[dict]:
        """Places for a query, the ones near the car first. TomTom's search
        when a key is set (addresses with their numbers, shops, towns, biased
        to where the car is); else OpenStreetMap's Nominatim, asked twice:
        within about 60 km of the car, then anywhere."""
        # A place said with its town (« porte d'Orléans à Paris ») is asked in
        # the comma form first — the town after a comma TomTom reads as the
        # place's town; after a « à » it may read as nothing at all and answer
        # the town alone. Nothing found: the words as they were said.
        parts = town_split(query)
        queries = [f"{parts[0]}, {parts[1]}", query] if parts else [query]
        key = self.tomtom_key()
        if key:
            for q in queries:
                params = {"key": key, "limit": str(limit), "language": "fr-FR", "typeahead": "true"}
                if near:
                    params.update({"lat": f"{near[1]:.5f}", "lon": f"{near[0]:.5f}"})
                try:
                    from urllib.parse import quote

                    found = parse_tomtom_search(
                        await self.fetch("GET", TOMTOM_SEARCH.format(q=quote(q, safe="")), params, None)
                    )
                except Exception:  # noqa: BLE001 - busy, refused: OpenStreetMap
                    found = []
                if found:
                    self.last_source = "tomtom"
                    return found[:limit]
        self.last_source = "osm"
        local: list[dict] = []
        world: list[dict] = []
        for q in queries:
            base = {"format": "jsonv2", "limit": str(limit), "accept-language": "fr", "q": q}
            if near:
                box = ",".join(f"{v:.4f}" for v in (near[0] - 0.8, near[1] + 0.55, near[0] + 0.8, near[1] - 0.55))
                try:
                    local = parse_nominatim(await self.fetch("GET", NOMINATIM, {**base, "viewbox": box, "bounded": "1"}, None))
                except Exception:  # noqa: BLE001
                    local = []
            try:
                world = parse_nominatim(await self.fetch("GET", NOMINATIM, base, None))
            except Exception:  # noqa: BLE001
                if not local:
                    if q == queries[-1]:
                        raise
                    continue
            if local or world:
                break
        return merge_places(local, world, query, near)[:limit]

    async def nearby(self, kind: str, car: Sequence[float], dest: dict | None, count: int = 3) -> dict:
        """The places of a kind the driver can reach: along the route when
        guided (in order, with the minutes each adds), else the nearest by road."""
        label = KINDS[kind][0]
        # The route the detours are measured against. OSRM's free server is
        # the flakiest piece of the chain: when it stays silent the list is
        # still given (TomTom's places, the prices), simply without the
        # minutes of the detour — a list without figures beats no list.
        base = None
        if dest:
            target = [[v["lon"], v["lat"]] for v in dest.get("via") or []] + [[dest["lon"], dest["lat"]]]
            try:
                base = await self.route([car, *target])
            except Exception:  # noqa: BLE001 - OSRM down, busy: the plain list
                base = None
        if base:
                coords, cum = route_points(base)
                total = cum[-1] if cum else 0
                line = thin(coords, cum, min(total, 150000))
                spans = motorway_spans(base, coords, cum)
                key = self.tomtom_key()
                if key:
                    try:
                        tt = await self.tomtom_along(kind, line, key)
                    except Exception:  # noqa: BLE001 - TomTom busy, refused: OpenStreetMap
                        tt = None
                    if tt:
                        return self._tomtom_result(tt, kind, label, dest, coords, cum, spans, base, count)
                places, areas = [], []
                overpass_down = False
                try:
                    body = await self.overpass(poi_query(kind, line=line, radius=1500))
                    places, areas = parse_places(body, kind)
                except Exception:  # noqa: BLE001 - Overpass down: TomTom already answered
                    overpass_down = True
                cands = []
                for p in places:
                    along, off = locate((p["lon"], p["lat"]), coords, cum)
                    if along < 200:  # behind or right here
                        continue
                    area = in_area(p, areas)
                    motorway = bool(area) and any(a - 300 <= along <= b + 300 for a, b in spans)
                    cands.append({**p, "along_m": along, "off_m": off, "area": area, "motorway": motorway})
                cands.sort(key=lambda c: (c["along_m"] + 4 * c["off_m"]))
                out = []
                for c in cands[: count + 3]:
                    try:
                        via = await self.route([car, [c["lon"], c["lat"]], *target], steps=False)
                    except Exception:  # noqa: BLE001 - OSRM down: the place stays, mute
                        via = None
                    detour = max(0.0, ((via or {}).get("duration", 0) - base.get("duration", 0)) / 60) if via else None
                    out.append(self._place(c, detour, base))
                out.sort(key=lambda c: (c["detour_min"] is None, c["detour_min"] > 5 if c["detour_min"] is not None else True, c["distance_km"]))
                if not out and overpass_down:
                    return {"ok": False, "error": "recherche impossible pour l'instant (service OpenStreetMap occupé ou pas d'internet)"}
                return {"ok": True, "kind": label, "guided": True, "destination": dest["name"],
                        "places": out[:count], "note": _note(out[:count], label)}
        # Not guided: around the car, nearest by road (TomTom's places first).
        key = self.tomtom_key()
        areas: list[dict] = []
        places: list[dict] = []
        if key:
            try:
                places = await self.tomtom_near(kind, car, key)
            except Exception:  # noqa: BLE001
                places = []
        overpass_down = False
        for radius in (5000, 15000, 40000) if not places else ():
            try:
                body = await self.overpass(poi_query(kind, center=car, radius=radius))
            except Exception:  # noqa: BLE001 - both mirrors refused: no list from Overpass
                overpass_down = True
                break
            places, areas = parse_places(body, kind)
            if places:
                break
        places.sort(key=lambda p: haversine_m(car, (p["lon"], p["lat"])))
        out = []
        for p in places[: count + 3]:
            try:
                r = await self.route([car, [p["lon"], p["lat"]]], steps=False)
            except Exception:  # noqa: BLE001 - OSRM down: the distance as the crow flies
                r = None
            area = in_area(p, areas)
            out.append({
                "name": p["name"], "brand": p["brand"], "lat": p["lat"], "lon": p["lon"],
                "distance_km": round(((r or {}).get("distance") or haversine_m(car, (p["lon"], p["lat"]))) / 1000, 1),
                "minutes": round(((r or {}).get("duration") or 0) / 60) if r else None,
                "service_area": (area or {}).get("name") or None,
                "opening_hours": p["opening_hours"] or None, "city": p["city"] or None,
            })
        out.sort(key=lambda c: (c["minutes"] is None, c["minutes"] or 0, c["distance_km"]))
        if not out and overpass_down:
            return {"ok": False, "error": "recherche impossible pour l'instant (service OpenStreetMap occupé ou pas d'internet)"}
        return {"ok": True, "kind": label, "guided": False, "places": out[:count],
                "note": f"aucun(e) {label} trouvé(e) à 40 km" if not out else ""}

    def _tomtom_result(self, tt, kind, label, dest, coords, cum, spans, base, count) -> dict:
        """TomTom's places along the route, in the order the car meets them,
        those that cost little first (TomTom's own detour)."""
        cands = []
        for p in tt:
            along, off = locate((p["lon"], p["lat"]), coords, cum)
            if along < 200:
                continue
            detour = (p.get("detour_s") or 0) / 60 if p.get("detour_s") is not None else None
            motorway = detour is not None and detour <= 1.5 and off < 300 and any(a - 300 <= along <= b + 300 for a, b in spans)
            area = {"name": p["name"]} if motorway and fold(p["name"]).startswith("aire") else None
            cands.append(self._place({**p, "along_m": along, "off_m": off, "area": area, "motorway": motorway}, detour, base))
        cands.sort(key=lambda c: (c["detour_min"] is None, (c["detour_min"] or 0) > 5, c["distance_km"]))
        return {"ok": True, "kind": label, "guided": True, "destination": dest["name"], "source": "tomtom",
                "places": cands[:count], "note": _note(cands[:count], label)}

    @staticmethod
    def _place(c: dict, detour: float | None, base: dict) -> dict:
        area = c["area"]
        return {
            "name": c["name"], "brand": c["brand"], "lat": c["lat"], "lon": c["lon"],
            "distance_km": round(c["along_m"] / 1000, 1),
            "minutes_away": round(base.get("duration", 0) * (c["along_m"] / max(1.0, base.get("distance", 1))) / 60),
            "detour_min": round(detour) if detour is not None else None,
            "on_route": detour is not None and detour <= 2,
            "motorway": c["motorway"],
            "service_area": (area or {}).get("name") or None,
            "off_route_m": round(c["off_m"]),
            "opening_hours": c["opening_hours"] or None, "city": c["city"] or None,
        }


def _note(places: list[dict], label: str) -> str:
    if not places:
        return f"aucun(e) {label} près de l'itinéraire"
    return ""


def duplicate_pairs(entries: Sequence[tuple[str, str]], orphans: set[str], match: str = "peugeot_407") -> dict[str, list]:
    """The car's entities left twice by a changed `unique_id` (a package pasted
    with another adapter address): « sensor.x » that no configuration provides
    any more (`orphans`: restored, or without state) beside « sensor.x_2 » that
    now receives the data. Returns the pairs to mend (old, new) and those left
    alone (the original still provided: both are live, nothing is guessed)."""
    by_id = {eid: platform for eid, platform in entries}
    fix: list[tuple[str, str]] = []
    keep: list[tuple[str, str]] = []
    for eid, platform in entries:
        m = re.match(r"^((?:sensor|binary_sensor)\.[a-z0-9_]+)_2$", eid)
        if not m or match not in eid:
            continue
        old = m.group(1)
        if old not in by_id or by_id[old] != platform:
            continue
        (fix if old in orphans else keep).append((old, eid))
    return {"fix": sorted(fix), "keep": sorted(keep)}

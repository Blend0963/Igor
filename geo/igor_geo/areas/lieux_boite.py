"""Les lieux d'un genre dans une boîte : « pharmacie » → toutes les pharmacies de la zone
regardée, n'importe où dans le monde, avec leur nom complet (`GET /geo/places/box`).

La bibliothèque de lieux (`places/near`) n'est plus fabriquée sans l'option `places_build` :
cette route demande à Overpass, à la demande, les lieux des sortes voulues dans la boîte,
avec le même client que les sentiers et les lignes (`relais.fetch`, miroirs de `places.OVERPASS`,
jamais de redirection, réponse plafonnée). Si Overpass ne répond pas et que la clé TomTom est
là, la recherche par catégorie de TomTom sert de secours (la clé reste côté serveur).

Garde-fous : boîte validée (bornes du monde, s < n, o < e) ; une boîte de plus de
MAX_DIAG_KM de diagonale est RÉDUITE autour de son centre (la réponse le dit : `reduced`,
`bbox`) ; sortes d'une liste fermée (`SORTES`), jamais de texte libre dans la requête ;
`n` borné à 200 ; cache court par boîte arrondie ; temps borné (le site coupe à 20 s)."""
from __future__ import annotations

import asyncio
import json
import math
import re
import time
from typing import Any

from aiohttp import web

import places as P

from ..registry import REGISTRY
from . import relais
from .lieux import NET_ERRORS
from .routes import key

MAX_DIAG_KM = 60.0
N_DEFAULT, N_MAX = 60, 200
MAX_SORTES = 40
OUT_MAX = 2000             # éléments au plus lus d'Overpass pour une boîte
CAP = 16 * relais.MB       # réponse d'Overpass lue au plus
# Le site coupe une demande à igor-geo au bout de 20 s : attente de place 3 s + Overpass 11 s + TomTom 4 s = 18 s au pire.
OVERPASS_QL_TIMEOUT = 8    # s, dit à Overpass ([timeout:…])
OVERPASS_TRY_S = 8.0       # s, une demande à un miroir
OVERPASS_BUDGET_S = 11.0   # s, tous les miroirs ensemble
TOMTOM_BUDGET_S = 4.0      # s, le secours TomTom
QUEUE_S = 3.0              # s, l'attente d'une place quand deux recherches sont déjà en cours
GRID = 0.01                # la boîte gardée en cache : arrondie vers l'extérieur à 0,01°
CACHE_S, CACHE_TOMTOM_S, CACHE_MAX = 600.0, 120.0, 256
CONCURRENT = 2             # demandes à Overpass en même temps, au plus

SAFE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")


def _sel(*specs: str) -> tuple[tuple[tuple[str, str], ...], ...]:
    """« amenity=pharmacy », « railway=station+station=subway » → sélecteurs (clé, valeur)."""
    return tuple(tuple(tuple(p.split("=", 1)) for p in s.split("+")) for s in specs)  # type: ignore[misc]


def _all(key_: str, values: str) -> dict[str, tuple]:
    return {v: _sel(f"{key_}={v}") for v in values.split()}


# Les sortes acceptées : les sous-classes que lit l'application (celles de places/near, mots
# d'OpenMapTiles) → les étiquettes d'OpenStreetMap cherchées. Liste fermée.
SORTES: dict[str, tuple] = {
    **_all("amenity", "restaurant fast_food food_court cafe bar pub biergarten ice_cream pharmacy hospital clinic doctors "
           "dentist veterinary parking car_wash car_rental charging_station fuel bus_station ferry_terminal bicycle_rental "
           "cinema theatre arts_centre bank atm police fire_station townhall library school college university kindergarten "
           "place_of_worship toilets drinking_water water_point marketplace shelter grave_yard recycling"),
    **_all("shop", "bakery pastry confectionery supermarket convenience greengrocer butcher chemist clothes shoes books "
           "florist garden_centre hairdresser beauty bicycle wine alcohol mall department_store car car_repair car_parts "
           "tyres laundry dry_cleaning music beer"),
    **_all("tourism", "viewpoint attraction museum gallery artwork information zoo aquarium theme_park hotel hostel "
           "guest_house motel apartment chalet camp_site caravan_site picnic_site alpine_hut wilderness_hut"),
    **_all("leisure", "park garden nature_reserve playground swimming_pool water_park golf_course stadium sports_centre "
           "pitch dog_park"),
    **_all("historic", "castle monument memorial ruins archaeological_site"),
    "doctor": _sel("amenity=doctors"),
    "post_office": _sel("amenity=post_office"), "post": _sel("amenity=post_office"),
    "town_hall": _sel("amenity=townhall"),
    "art_gallery": _sel("tourism=gallery"),
    "campsite": _sel("tourism=camp_site"),
    "lodging": _sel("tourism=hotel", "tourism=hostel", "tourism=guest_house", "tourism=motel"),
    "grocery": _sel("shop=supermarket", "shop=convenience", "shop=greengrocer"),
    "clothing_store": _sel("shop=clothes", "shop=shoes"),
    "alcohol_shop": _sel("shop=alcohol", "shop=wine"),
    "golf": _sel("leisure=golf_course"),
    "swimming": _sel("leisure=swimming_pool", "leisure=water_park"),
    "station": _sel("railway=station", "railway=halt"),
    "railway": _sel("railway=station", "railway=halt"),
    "halt": _sel("railway=halt"),
    "subway": _sel("railway=station+station=subway"),
    "tram_stop": _sel("railway=tram_stop"),
    "bus_stop": _sel("highway=bus_stop"),
    "bus": _sel("amenity=bus_station"),
    "airport": _sel("aeroway=aerodrome"), "aerodrome": _sel("aeroway=aerodrome"),
    "beach": _sel("natural=beach"),
    "spring": _sel("natural=spring"),
    "peak": _sel("natural=peak"),
    "cemetery": _sel("landuse=cemetery"),
}

# Le secours TomTom : sorte → genre de `car.TOMTOM_KINDS`.
TOMTOM_OF = {
    "pharmacy": "pharmacy", "chemist": "pharmacy", "hospital": "hospital", "clinic": "hospital",
    "restaurant": "restaurant", "fast_food": "restaurant", "food_court": "restaurant", "cafe": "cafe",
    "supermarket": "supermarket", "convenience": "supermarket", "grocery": "supermarket", "greengrocer": "supermarket",
    "bakery": "bakery", "pastry": "bakery", "toilets": "toilets", "parking": "parking", "car_wash": "car_wash",
    "car_repair": "car_repair", "hotel": "hotel", "hostel": "hotel", "guest_house": "hotel", "motel": "hotel",
    "lodging": "hotel", "camp_site": "camping", "campsite": "camping", "caravan_site": "camping", "bank": "bank",
    "atm": "atm", "post": "post", "post_office": "post", "police": "police", "attraction": "attraction",
    "museum": "museum", "cinema": "cinema", "theme_park": "theme_park", "zoo": "zoo", "beach": "beach",
    "fuel": "fuel", "charging_station": "charging",
}
TOMTOM_KINDS_MAX = 3


# ----- pur : la question -----

def _num(v: str) -> float:
    x = float(v)
    if not math.isfinite(x):
        raise ValueError("pas un nombre")
    return x


def parse_bbox(text: str) -> tuple[float, float, float, float]:
    """« s,o,n,e » → (s, o, n, e) ; ValueError avec un message en français sinon."""
    parts = [p for p in (text or "").split(",")]
    if len(parts) != 4:
        raise ValueError("bbox=s,o,n,e (quatre nombres)")
    try:
        s, w, n, e = (_num(p) for p in parts)
    except ValueError:
        raise ValueError("bbox=s,o,n,e (quatre nombres)") from None
    if not (-90 <= s <= 90 and -90 <= n <= 90 and -180 <= w <= 180 and -180 <= e <= 180):
        raise ValueError("bbox hors du monde")
    if not s < n:
        raise ValueError("bbox : il faut s < n")
    if not w < e:
        raise ValueError("bbox : il faut o < e (une boîte à cheval sur l'antiméridien n'est pas prise)")
    return s, w, n, e


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(min(1.0, a)))


def diag_km(b: tuple[float, float, float, float]) -> float:
    s, w, n, e = b
    return _haversine_km(s, w, n, e)


def reduce_box(b: tuple[float, float, float, float], max_km: float = MAX_DIAG_KM) -> tuple[tuple[float, float, float, float], bool]:
    """Une boîte trop grande, réduite autour de son centre (mêmes proportions en degrés)."""
    if diag_km(b) <= max_km:
        return b, False
    s, w, n, e = b
    clat, clon = (s + n) / 2, (w + e) / 2
    hlat, hlon = (n - s) / 2, (e - w) / 2
    for _ in range(20):
        d = diag_km((clat - hlat, clon - hlon, clat + hlat, clon + hlon))
        if d <= max_km:
            break
        f = max_km / d * 0.995
        hlat, hlon = hlat * f, hlon * f
    out = (round(max(-90.0, clat - hlat), 6), round(max(-180.0, clon - hlon), 6),
           round(min(90.0, clat + hlat), 6), round(min(180.0, clon + hlon), 6))
    return out, True


def round_out(b: tuple[float, float, float, float], grid: float = GRID) -> tuple[float, float, float, float]:
    """La boîte arrondie vers l'extérieur (la clé du cache et la boîte demandée à Overpass)."""
    s, w, n, e = b
    k = 1 / grid
    f = lambda v: math.floor(v * k + 1e-6) / k  # noqa: E731
    c = lambda v: math.ceil(v * k - 1e-6) / k  # noqa: E731
    return max(-90.0, f(s)), max(-180.0, f(w)), min(90.0, c(n)), min(180.0, c(e))


def parse_sortes(text: str) -> tuple[list[str], list[str]]:
    """(sortes connues, dans l'ordre et sans double ; sortes inconnues, coupées à 40 caractères)."""
    known: list[str] = []
    ignored: list[str] = []
    for raw in (text or "").split(",")[:MAX_SORTES]:
        x = raw.strip()
        if not x:
            continue
        if x in SORTES:
            if x not in known:
                known.append(x)
        elif len(ignored) < 10:
            ignored.append(x[:40])
    return known, ignored


def _fmt(v: float) -> str:
    return ("%.6f" % v).rstrip("0").rstrip(".")


def build_query(b: tuple[float, float, float, float], sortes: list[str], timeout: int = OVERPASS_QL_TIMEOUT,
                out_max: int = OUT_MAX) -> str:
    """Overpass QL : nœuds, voies et relations des sortes demandées, étiquettes et centre.
    Seuls les mots de SORTES y entrent (vérifiés une seconde fois par SAFE)."""
    box = "(" + ",".join(_fmt(v) for v in b) + ")"
    by_key: dict[str, list[str]] = {}
    multi: list[tuple[tuple[str, str], ...]] = []
    for name in sortes:
        for sel in SORTES[name]:
            for k, v in sel:
                if not (SAFE.match(k) and SAFE.match(v)):
                    raise ValueError("sélecteur refusé")
            if len(sel) == 1:
                k, v = sel[0]
                if v not in by_key.setdefault(k, []):
                    by_key[k].append(v)
            elif sel not in multi:
                multi.append(sel)
    parts = [f'nwr["{k}"~"^({"|".join(vs)})$"]{box};' for k, vs in by_key.items()]
    parts += ["nwr" + "".join(f'["{k}"="{v}"]' for k, v in sel) + box + ";" for sel in multi]
    return f"[out:json][timeout:{int(timeout)}][maxsize:{CAP}];(" + "".join(parts) + f");out tags center {int(out_max)};"


# ----- pur : la réponse -----

def _matches(tags: dict, sel: tuple[tuple[str, str], ...]) -> bool:
    return all(tags.get(k) == v for k, v in sel)


def _address(t: dict) -> str:
    street = " ".join(x for x in (str(t.get("addr:housenumber") or ""), str(t.get("addr:street") or "")) if x)
    town = " ".join(x for x in (str(t.get("addr:postcode") or ""), str(t.get("addr:city") or "")) if x)
    return ", ".join(x for x in (street, town) if x)[:200]


def parse_elements(elements: Any, sortes: list[str]) -> list[dict]:
    """Les éléments d'Overpass → lieux de la forme de places/near ({id, lon, lat, class, subclass,
    name, rank, …fiche}), la sorte étant la première demandée qui convient. Sans position : écarté."""
    out: list[dict] = []
    seen: set[str] = set()
    for el in elements if isinstance(elements, list) else []:
        if not isinstance(el, dict):
            continue
        t = el.get("tags") if isinstance(el.get("tags"), dict) else {}
        sub = next((s for s in sortes if any(_matches(t, sel) for sel in SORTES[s])), None)
        if sub is None:
            continue
        if "lat" in el and "lon" in el:
            lat, lon = el.get("lat"), el.get("lon")
        else:
            c = el.get("center") if isinstance(el.get("center"), dict) else {}
            lat, lon = c.get("lat"), c.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        pid = {"node": "n", "way": "w", "relation": "r"}.get(el.get("type"), "x") + str(el.get("id"))[:20]
        if pid in seen:
            continue
        seen.add(pid)
        cs = P.classify(t)
        cls = cs[0] if cs and cs[1] == sub else sub
        name = str(t.get("name") or t.get("brand") or "")[:200]
        one: dict[str, Any] = {"id": pid, "lon": round(float(lon), 6), "lat": round(float(lat), 6), "class": cls,
                               "subclass": sub, "name": name, "rank": P.rank(t, sub)}
        one.update(P.info_of(t))
        fr = str(t.get("name:fr") or "")[:200]
        if fr and fr != name:
            one["name_fr"] = fr
        addr = _address(t)
        if addr:
            one["address"] = addr
        out.append(one)
    return out


def in_box(p: dict, b: tuple[float, float, float, float]) -> bool:
    s, w, n, e = b
    return s <= p["lat"] <= n and w <= p["lon"] <= e


def answer(found: list[dict], b: tuple[float, float, float, float], limit: int) -> tuple[list[dict], int]:
    """Les lieux de la boîte, les plus proches de son centre d'abord, `limit` au plus ; (lieux, combien en tout)."""
    s, w, n, e = b
    clat, clon = (s + n) / 2, (w + e) / 2
    inside = []
    for p in found:
        if in_box(p, b):
            q = dict(p)
            q["d"] = round(_haversine_km(clat, clon, p["lat"], p["lon"]) * 1000)
            inside.append(q)
    inside.sort(key=lambda x: (x["d"], x["id"]))
    return inside[:limit], len(inside)


# ----- les sources -----

def _state(geo) -> dict:
    st = geo.store.get("places_box")
    if st is None:
        st = geo.store["places_box"] = {"mirror": 0, "cache": {}, "sem": None}
    if st["sem"] is None:
        st["sem"] = asyncio.Semaphore(CONCURRENT)
    return st


async def from_overpass(geo, b: tuple[float, float, float, float], sortes: list[str]) -> tuple[list[dict], bool] | None:
    """(lieux, coupé à OUT_MAX) d'Overpass, miroir après miroir dans le temps permis ; None si aucun n'a répondu."""
    st = _state(geo)
    q = build_query(b, sortes)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + OVERPASS_BUDGET_S
    for _ in range(len(P.OVERPASS)):
        left = deadline - loop.time()
        if left < 1.0:
            break
        url = P.OVERPASS[st["mirror"] % len(P.OVERPASS)]
        try:
            status, _h, body = await relais.fetch(geo, "POST", url, data={"data": q}, cap=CAP, timeout=min(OVERPASS_TRY_S, left))
            if status == 200:
                data = await asyncio.to_thread(json.loads, body)
                remark = str(data.get("remark") or "") if isinstance(data, dict) else "?"
                if isinstance(data, dict) and not any(w in remark for w in ("runtime error", "timed out", "out of memory")):
                    els = data.get("elements") or []
                    rows = await asyncio.to_thread(parse_elements, els, sortes)
                    return rows, isinstance(els, list) and len(els) >= OUT_MAX
            geo.diag("lieux_boite", False, f"Overpass {url.split('/')[2]} a répondu {status}")
        except NET_ERRORS as err:
            geo.diag("lieux_boite", False, f"Overpass {url.split('/')[2]} injoignable ({type(err).__name__})")
        st["mirror"] += 1
    return None


async def from_tomtom(geo, b: tuple[float, float, float, float], sortes: list[str]) -> list[dict] | None:
    """Le secours : la recherche par catégorie de TomTom autour du centre (clé côté serveur) ; None sans clé ni réponse."""
    tk = key(geo, "traffic_key")
    kinds: dict[str, str] = {}
    for s in sortes:
        k = TOMTOM_OF.get(s)
        if k and k not in kinds:
            kinds[k] = s
    if not tk or not kinds:
        return None
    from .voiture import car_client  # ici : voiture importe beaucoup, et seulement pour le secours
    s_, w, n, e = b
    clat, clon = (s_ + n) / 2, (w + e) / 2
    radius = int(min(50000, max(500, diag_km(b) * 500)))
    car = car_client(geo)
    chosen = list(kinds.items())[:TOMTOM_KINDS_MAX]
    got = await asyncio.wait_for(asyncio.gather(*(car.tomtom_near(k, [clon, clat], tk, radius=radius, limit=100) for k, _ in chosen),
                                                return_exceptions=True), timeout=TOMTOM_BUDGET_S)
    out: list[dict] = []
    ok = False
    for (k, sorte), found in zip(chosen, got):
        if isinstance(found, BaseException):
            continue
        ok = True
        for p in found:
            one = {"id": "tt" + str(p.get("id") or f"{p['lat']:.5f},{p['lon']:.5f}")[:60], "lon": round(float(p["lon"]), 6),
                   "lat": round(float(p["lat"]), 6), "class": sorte, "subclass": sorte,
                   "name": str(p.get("name") or p.get("brand") or "")[:200], "rank": 3}
            if p.get("brand"):
                one["brand"] = str(p["brand"])[:60]
            if p.get("city"):
                one["addr:city"] = str(p["city"])[:60]
            out.append(one)
    return out if ok else None


# ----- la route -----

def _bad(msg: str, status: int = 400) -> web.Response:
    return web.json_response({"ok": False, "error": msg}, status=status)


def _cached(st: dict, ck: tuple) -> tuple[str, list[dict], bool] | None:
    hit = st["cache"].get(ck)
    if hit and time.monotonic() - hit[0] < hit[1]:
        return hit[2], hit[3], hit[4]
    return None


async def _search(geo, st: dict, ck: tuple, wide: tuple[float, float, float, float], sortes: list[str]) -> tuple[str, list[dict], bool] | None:
    """Overpass, sinon TomTom ; gardé en cache (une panne ne l'est pas)."""
    got = await from_overpass(geo, wide, sortes)
    if got is not None:
        source, (found, truncated), ttl = "overpass", got, CACHE_S
    else:
        try:
            tt = await from_tomtom(geo, wide, sortes)
        except Exception:  # noqa: BLE001 — délai dépassé, refus : le secours se tait
            tt = None
        if tt is None:
            return None
        source, found, truncated, ttl = "tomtom", tt, False, CACHE_TOMTOM_S
    if len(st["cache"]) >= CACHE_MAX:
        st["cache"].pop(min(st["cache"], key=lambda k: st["cache"][k][0]), None)
    st["cache"][ck] = (time.monotonic(), ttl, source, found, truncated)
    return source, found, truncated


@REGISTRY.route("GET", "/geo/places/box", level="carte")
async def places_box(geo, request):
    """?bbox=s,o,n,e&s=sorte,sorte&n=nombre : les lieux de ces sortes dans la boîte (Overpass, sinon TomTom)."""
    q = request.query
    try:
        asked = parse_bbox(q.get("bbox", "")[:200])
    except ValueError as err:
        return _bad(str(err))
    sortes, ignored = parse_sortes(q.get("s", "")[:2000])
    if not sortes:
        return _bad("s=sorte,sorte (aucune sorte connue)")
    try:
        limit = max(1, min(N_MAX, int(q.get("n", str(N_DEFAULT)))))
    except ValueError:
        return _bad("n=nombre")
    box, reduced = reduce_box(asked)
    wide = round_out(box)
    ck = (wide, tuple(sorted(sortes)))
    st = _state(geo)
    got = _cached(st, ck)
    if got is None:
        try:
            await asyncio.wait_for(st["sem"].acquire(), timeout=QUEUE_S)
        except asyncio.TimeoutError:
            return web.json_response({"ok": False, "error": "recherche occupée : réessayez dans un instant", "places": []}, status=503)
        try:
            got = _cached(st, ck) or await _search(geo, st, ck, wide, sortes)  # la même boîte a pu arriver pendant l'attente
        finally:
            st["sem"].release()
        if got is None:
            return web.json_response({"ok": False, "error": "lieux indisponibles pour l'instant", "places": []}, status=502)
    source, found, truncated = got
    rows, total = answer(found, box, limit)
    if source == "overpass":
        geo.diag("lieux_boite", True, f"{total} lieu(x) ({', '.join(sortes)[:80]})")
    return web.json_response({"ok": True, "source": source, "bbox": list(box), "reduced": reduced, "sortes": sortes,
                              "ignored": ignored, "total": total, "truncated": truncated or total > len(rows), "places": rows})

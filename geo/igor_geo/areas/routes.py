"""Trafic, itinéraires et HERE pour Explorer (partie G3).

Repris de l'intégration (`_async_register_traffic`, `_async_register_route`,
`_async_register_here`) : mêmes schémas, mêmes réponses. Les calculs restent
dans les modules purs de l'intégration (traffic.py, here.py, mapbox.py),
importés tels quels. Les clés (traffic_key, here_key, mapbox_token) ne
quittent jamais igor-geo."""
from __future__ import annotations

import asyncio
import logging
import re
import time

import aiohttp
import voluptuous as vol

import here as HE
import mapbox as MB
import traffic as T

from .. import cv
from ..registry import CURRENT_BASE, REGISTRY

_LOGGER = logging.getLogger("igor_geo.routes")
NET_ERRORS = (aiohttp.ClientError, asyncio.TimeoutError, ValueError)

TRAFFIC_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-85, max=85)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=10): vol.All(vol.Coerce(float), vol.Range(min=1, max=50)),
    }
)
# Une réponse gardée une minute par endroit : le quota de la clé gratuite va aux nouveaux endroits.
TRAFFIC_CACHE_S = 60

ROUTE_SCHEMA = vol.Schema(
    {
        vol.Required("from"): vol.All(vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])),
        vol.Required("to"): vol.All(vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])),
        vol.Optional("heading"): vol.All(vol.Coerce(float), vol.Range(min=0, max=360)),
        vol.Optional("via", default=[]): vol.All(
            cv.ensure_list, vol.Length(max=3), [vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])]
        ),
        vol.Optional("avoid", default=[]): vol.All(
            cv.ensure_list, vol.Length(max=10), [vol.ExactSequence([vol.Coerce(float)] * 4)]
        ),
        vol.Optional("avoid_types", default=[]): vol.All(cv.ensure_list, vol.Length(max=6), [cv.string]),
        vol.Optional("alternatives", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=2)),
        vol.Optional("route_type", default="fastest"): vol.In(["fastest", "shortest"]),
        vol.Optional("orbis", default=True): cv.boolean,
        vol.Optional("tolls", default=True): cv.boolean,
        vol.Optional("mode", default="car"): vol.In(["car", "pedestrian", "bicycle", "transit"]),
    }
)

# Le chemin réellement roulé ([lat, lon], du départ à maintenant) : ses péages (croquis 244).
TOLL_TRACE_SCHEMA = vol.Schema({
    vol.Required("points"): vol.All(cv.ensure_list, vol.Length(min=2, max=400),
                                    [vol.ExactSequence([vol.All(vol.Coerce(float), vol.Range(min=-85, max=85)),
                                                        vol.All(vol.Coerce(float), vol.Range(min=-180, max=180))])]),
})
# Plus long que le chemin roulé de tant : HERE a fait un détour, ses péages ne sont pas ceux du trajet.
TOLL_TRACE_DETOUR = 1.12
TOLL_TRACE_MARGE_M = 3000

HERE_POINT_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("limit", default=6): vol.All(vol.Coerce(int), vol.Range(min=1, max=20)),
    }
)
ROUTE_WEATHER_SCHEMA = vol.Schema({
    vol.Required("points"): vol.All(cv.ensure_list, vol.Length(min=1, max=12),
                                    [vol.ExactSequence([vol.Coerce(float), vol.Coerce(float), vol.Coerce(float)])]),
})
HERE_CHECK_SCHEMA = vol.Schema({
    vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
    vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
})


def key(geo, name: str) -> str | None:
    """Une clé d'igor-geo, ou None."""
    return geo.opt(name) or None


def cache(geo, name: str) -> dict:
    """Un petit cache gardé avec igor-geo (ce que l'intégration gardait dans ses fermetures)."""
    return geo.store.setdefault("g3_" + name, {})


# ----- le trafic -----
async def _here_incidents(geo, lat: float, lon: float, radius: float) -> dict | None:
    hk = key(geo, "here_key")
    if not hk:
        return None
    status, body = await geo.here_get("incidents", HE.INCIDENTS_URL, HE.incidents_params(hk, lat, lon, radius))
    if status != 200 or body is None:
        return None
    return {"enabled": True, "incidents": HE.parse_incidents(body), "source": "here"}


async def _traffic_tomtom(geo, data: dict) -> dict:
    tk = key(geo, "traffic_key")
    if not tk:
        return {"enabled": False, "incidents": []}
    lat, lon, radius = data["latitude"], data["longitude"], data["radius_km"]
    where = (round(lat, 2), round(lon, 2), round(radius))
    now = time.monotonic()
    c = cache(geo, "traffic")
    hit = c.get(where)
    if hit and now - hit[0] < TRAFFIC_CACHE_S:
        return hit[1]
    try:
        async with geo.session().get(T.INCIDENTS_URL, params=T.incidents_params(tk, lat, lon, radius),
                                     timeout=aiohttp.ClientTimeout(total=10)) as r:
            if r.status in (401, 403):
                return {"enabled": True, "incidents": [], "error": "clé TomTom refusée"}
            if r.status != 200:
                return {"enabled": True, "incidents": [], "error": f"TomTom a répondu {r.status}"}
            body = await r.json(content_type=None)
    except NET_ERRORS:
        return {"enabled": True, "incidents": [], "error": "TomTom injoignable"}
    out = {"enabled": True, "incidents": T.parse_incidents(body)}
    for k in [k for k, v in c.items() if now - v[0] >= TRAFFIC_CACHE_S]:
        c.pop(k, None)
    c[where] = (now, out)
    return out


@REGISTRY.call("traffic", TRAFFIC_SCHEMA)
async def traffic(geo, data):
    """Les incidents en direct (TomTom ; HERE quand TomTom n'a rien à donner)."""
    lat, lon, radius = data["latitude"], data["longitude"], data["radius_km"]
    out = await _traffic_tomtom(geo, data)
    if out.get("enabled") is False or out.get("error"):
        where = ("here", round(lat, 2), round(lon, 2), round(radius))
        c = cache(geo, "traffic")
        hit = c.get(where)
        if hit and time.monotonic() - hit[0] < TRAFFIC_CACHE_S:
            return hit[1]
        backup = await _here_incidents(geo, lat, lon, radius)
        if backup is not None:
            c[where] = (time.monotonic(), backup)
            return backup
    return out


# ----- l'itinéraire -----
async def _orbis_line(geo, tk: str, a, b, via, route: dict, avoid_types, boxes) -> dict | None:
    """Le même chemin sur TomTom Orbis (la carte affichée), ou None (la ligne classique reste)."""
    body = {**T.orbis_body(route["coords"]), **T.avoid_body(boxes)}
    try:
        async with geo.session().post(T.orbis_url(tuple(a), tuple(b), via), params=T.orbis_params(tk, avoid_types), json=body,
                                      timeout=aiohttp.ClientTimeout(total=12)) as r:
            if r.status != 200:
                _LOGGER.debug("Orbis a répondu %s", r.status)
                return None
            line = T.orbis_coords(await r.json(content_type=None))
    except NET_ERRORS:
        return None
    return await asyncio.to_thread(T.onto_orbis, route, line)


async def _tolls(geo, routes: list[dict], a, b, avoid_types) -> None:
    """Le prix des péages de chaque itinéraire (HERE), gardé 30 minutes par chemin."""
    hk = key(geo, "here_key")
    if not hk:
        return
    c = cache(geo, "tolls")

    async def one(r: dict) -> None:
        if r.get("toll_eur") is not None:
            return
        sig = (round(b[0], 3), round(b[1], 3), round(float(r.get("distance") or 0) / 2000), tuple(sorted(avoid_types)), len(r.get("tolls") or []))
        hit = c.get(sig)
        if hit and time.monotonic() - hit[0] < 1800:
            r["toll_eur"] = hit[1]
            r["toll_gares"] = hit[2]
            r["toll_entrees"] = hit[3]
            return
        if not r.get("tolls"):
            r["toll_eur"] = 0.0
            return
        params = HE.route_params(hk, tuple(a), tuple(b), HE.shape_points(r.get("coords") or []), avoid_types)
        status, body = await geo.here_get("tolls", HE.ROUTES_URL, params)
        t = HE.toll_cost(body) if status == 200 else None
        if t is not None:
            gares, entrees = HE.toll_gares(body), HE.toll_entrees(body)
            r["toll_eur"] = t["eur"]
            r["toll_gares"] = gares
            r["toll_entrees"] = entrees
            c[sig] = (time.monotonic(), t["eur"], gares, entrees)
            if len(c) > 100:
                c.clear()

    await asyncio.gather(*(one(r) for r in routes[:3]))


async def _here_route(geo, a, b, via, avoid_types, mode: str = "car") -> dict | None:
    hk = key(geo, "here_key")
    if not hk:
        return None
    status, body = await geo.here_get("route", HE.ROUTES_URL,
                                      HE.route_params(hk, tuple(a), tuple(b), [tuple(v) for v in via], avoid_types, full=True, mode=mode))
    route = HE.parse_route(body) if status == 200 and body else None
    if route:
        route["mode"] = mode
    return route


def site_origin() -> str:
    """L'adresse du site (« https://<nom> »), d'après le préfixe complet que le site donne ; "" sinon."""
    m = re.match(r"^(https://[a-z0-9.-]{3,253}(?::\d{1,5})?)/", CURRENT_BASE.get().lower())
    return m.group(1) if m else ""


async def _mapbox_route(geo, a, b, via, avoid_types, mode: str = "car") -> tuple[dict | None, str]:
    """La route de Mapbox (son propre trafic), le dernier secours : (itinéraire, "") ou (None, pourquoi).
    Le jeton secret s'il est là ; sinon le jeton public (pk.), le seul que beaucoup saisissent :
    restreint aux adresses du site, Mapbox ne l'accepte qu'avec l'une d'elles en Referer.
    Les jetons restent côté serveur : jamais dans la réponse."""
    secret = key(geo, "mapbox_token")
    token = secret or geo.mapbox_public_token()
    if not token:
        return None, ""
    headers = {}
    origin = "" if secret else site_origin()
    if origin:
        headers["Referer"] = origin + "/"
    pts = [tuple(a), *[tuple(v) for v in via], tuple(b)]
    try:
        async with geo.session().get(MB.directions_url(pts, mode), params=MB.directions_params(token, mode, avoid_types),
                                     headers=headers or None, timeout=aiohttp.ClientTimeout(total=15)) as r:
            if r.status in (401, 403):
                which = "le jeton secret" if secret else "le jeton public"
                return None, f"Mapbox a refusé {which} ({r.status}) : vérifiez ses adresses autorisées et ses droits"
            if r.status != 200:
                return None, f"Mapbox a répondu {r.status}"
            route = MB.parse_route(await r.json(content_type=None))
    except NET_ERRORS:
        return None, "Mapbox injoignable"
    if not route:
        return None, "pas d'itinéraire (Mapbox)"
    route["mode"] = mode
    return route, ""


async def _transit(geo, a, b, alternatives: int) -> dict:
    """HERE Public Transit : une seule requête (comptée dans le plafond HERE), qui demande
    toujours les options (HERE.TRANSIT_OPTIONS au plus, chacune avec ses étapes, leurs
    tracés, leurs arrêts et la couleur de leur ligne : contrat dans geo/README.md)."""
    hk = key(geo, "here_key")
    if not hk:
        return {"enabled": False, "ok": False, "error": "transports en commun : clé HERE absente (options d'Igor)"}
    status, body = await geo.here_get("transit", HE.TRANSIT_URL, HE.transit_params(hk, tuple(a), tuple(b), max(alternatives, HE.TRANSIT_ALTERNATIVES)))
    if status in (401, 403):
        return {"enabled": True, "ok": False, "error": "clé HERE refusée"}
    routes = HE.parse_transit(body) if status == 200 and body else []
    if not routes:
        return {"enabled": True, "ok": False, "error": "pas de transports en commun pour ce trajet"}
    return {"enabled": True, "ok": True, "route": routes[0], "routes": routes, "source": "here"}


async def _route_tomtom(geo, data: dict) -> dict:
    tk = key(geo, "traffic_key")
    if not tk:
        return {"enabled": False}
    a, b = data["from"], data["to"]
    via = [tuple(v) for v in data["via"]]
    if not all(-85 <= p[0] <= 85 and -180 <= p[1] <= 180 for p in (a, b, *via)):
        return {"enabled": True, "ok": False, "error": "position invalide"}
    body = T.avoid_body(data["avoid"])
    try:
        async with geo.session().request(
            "POST" if body else "GET", T.route_url(tuple(a), tuple(b), via),
            params=T.route_params(tk, data.get("heading"), data["avoid_types"], data["alternatives"], data["route_type"], data["mode"]),
            json=body or None, timeout=aiohttp.ClientTimeout(total=15),
        ) as r:
            if r.status in (401, 403):
                return {"enabled": True, "ok": False, "error": "clé TomTom refusée"}
            if r.status != 200:
                return {"enabled": True, "ok": False, "error": f"TomTom a répondu {r.status}"}
            answer = await r.json(content_type=None)
    except NET_ERRORS:
        return {"enabled": True, "ok": False, "error": "TomTom injoignable"}
    routes = T.parse_routes(answer)
    if not routes:
        return {"enabled": True, "ok": False, "error": "pas d'itinéraire"}
    if data["orbis"] and data["mode"] == "car":
        better = await _orbis_line(geo, tk, a, b, via, routes[0], data["avoid_types"], data["avoid"])
        if better:
            routes[0] = better
    return {"enabled": True, "ok": True, "route": routes[0], "routes": routes}


@REGISTRY.call("route", ROUTE_SCHEMA)
async def route(geo, data):
    """Un itinéraire qui connaît le trafic : TomTom, sinon HERE, sinon Mapbox ; transports en commun : HERE."""
    a, b, mode = data["from"], data["to"], data["mode"]
    if mode == "transit":
        return await _transit(geo, a, b, data["alternatives"])
    out = await _route_tomtom(geo, data)
    if out.get("ok"):
        for r in out["routes"]:
            r["mode"] = mode
        if data["tolls"] and mode == "car":
            await _tolls(geo, out["routes"], a, b, data["avoid_types"])
            out["route"] = out["routes"][0]
        return out
    backup = await _here_route(geo, a, b, data["via"], data["avoid_types"], mode)
    if backup:
        return {"enabled": True, "ok": True, "route": backup, "routes": [backup], "source": "here"}
    backup, why = await _mapbox_route(geo, a, b, data["via"], data["avoid_types"], mode)
    if backup:
        return {"enabled": True, "ok": True, "route": backup, "routes": [backup], "source": "mapbox"}
    # Ce qui a été essayé et a échoué est dit (TomTom d'abord, sinon Mapbox) ; rien d'essayé : « enabled: false ».
    if out.get("enabled") is False and why:
        return {"enabled": True, "ok": False, "error": why}
    return out


# ----- HERE : météo, parkings, vérification -----
@REGISTRY.call("here_weather", HERE_POINT_SCHEMA)
async def here_weather(geo, data):
    hk = key(geo, "here_key")
    if not hk:
        return {"enabled": False}
    lat, lon = data["latitude"], data["longitude"]
    where = (round(lat, 2), round(lon, 2))
    c = cache(geo, "weather")
    hit = c.get(where)
    if hit and time.monotonic() - hit[0] < 1800:
        return hit[1]
    status, body = await geo.here_get("weather", HE.WEATHER_URL, HE.weather_params(hk, lat, lon))
    w = HE.parse_weather(body) if status == 200 else None
    out = {"enabled": True, "ok": bool(w), **(w or {"error": f"HERE a répondu {status}" if status else "HERE injoignable ou plafond du jour atteint"})}
    if w:
        if len(c) > 50:
            c.clear()
        c[where] = (time.monotonic(), out)
    return out


@REGISTRY.call("here_parking", HERE_POINT_SCHEMA)
async def here_parking(geo, data):
    hk = key(geo, "here_key")
    if not hk:
        return {"enabled": False}
    lat, lon = data["latitude"], data["longitude"]
    status, body = await geo.here_get("parking", HE.DISCOVER_URL, HE.discover_params(hk, "parking", lat, lon, data["limit"]))
    if status != 200 or body is None:
        return {"enabled": True, "ok": False, "error": f"HERE a répondu {status}" if status else "HERE injoignable ou plafond du jour atteint"}
    return {"enabled": True, "ok": True, "parkings": HE.parse_places(body)}


@REGISTRY.call("here_check", HERE_CHECK_SCHEMA, level="tout")
async def here_check(geo, data):
    """Chaque service HERE demandé une fois (Paris par défaut) : ce qui répond avec la clé, et le compte du jour.
    Niveau « tout » : c'est un diagnostic des clés."""
    hk = key(geo, "here_key")
    if not hk:
        return {"enabled": False, "note": "aucune clé HERE dans les options d'Igor"}
    lat, lon = data.get("latitude", 48.8566), data.get("longitude", 2.3522)
    dest = (lat - 0.25, lon + 0.35)
    tests = {
        "itinéraire et péages": (HE.ROUTES_URL, HE.route_params(hk, (lat, lon), dest, full=True)),
        "incidents de trafic": (HE.INCIDENTS_URL, HE.incidents_params(hk, lat, lon, 5)),
        "recherche (parkings)": (HE.DISCOVER_URL, HE.discover_params(hk, "parking", lat, lon, 2)),
        "géocodage": (HE.GEOCODE_URL, {"q": "Tour Eiffel, Paris", "apikey": hk}),
        "météo": (HE.WEATHER_URL, HE.weather_params(hk, lat, lon)),
    }
    out = {}
    for name, (url, params) in tests.items():
        status, body = await geo.here_get("check", url, params)
        if name == "itinéraire et péages" and body:
            r = HE.parse_route(body)
            out[name] = {"status": status, "ok": bool(r), "km": round(r["distance"] / 1000, 1) if r else None, "péages_eur": r["toll_eur"] if r else None}
        else:
            out[name] = {"status": status, "ok": status == 200 and body is not None}
    return {"enabled": True, "services": out, "today": geo.here_count()}


@REGISTRY.call("toll_trace", TOLL_TRACE_SCHEMA)
async def toll_trace(geo, data):
    """Les péages passés sur un chemin roulé, avec ou sans guidage : {"enabled", "ok", "eur", "gares"}. Une requête HERE
    (deux si le sens de marche est refusé), comptée dans le plafond ; rien n'est gardé ni écrit au journal."""
    hk = key(geo, "here_key")
    if not hk:
        return {"enabled": False, "ok": False}
    coords = [[float(p[1]), float(p[0])] for p in data["points"]]
    long_m = sum(HE._dist(a, b) for a, b in zip(coords, coords[1:]))
    if long_m < 1000:
        return {"enabled": True, "ok": True, "eur": 0.0, "gares": []}
    status, body = await geo.here_get("tolls", HE.ROUTES_URL, HE.driven_params(hk, coords))
    if status == 400:
        status, body = await geo.here_get("tolls", HE.ROUTES_URL, HE.driven_params(hk, coords, course=False))
    t = HE.toll_cost(body) if status == 200 else None
    if t is None:
        return {"enabled": True, "ok": False, "error": "prix indisponible"}
    m = HE.route_length(body)
    if m is None or m > long_m * TOLL_TRACE_DETOUR + TOLL_TRACE_MARGE_M:
        return {"enabled": True, "ok": False, "error": "chemin différent"}
    return {"enabled": True, "ok": True, "eur": t["eur"], "gares": HE.toll_gares(body)}


@REGISTRY.call("route_weather", ROUTE_WEATHER_SCHEMA)
async def route_weather(geo, data):
    """La météo le long d'un trajet, chaque point à l'heure où la voiture y passera (12 points au plus) ;
    la prévision d'un point est gardée 30 minutes (les points à 10 km les uns des autres la partagent)."""
    hk = key(geo, "here_key")
    if not hk:
        return {"enabled": False}
    c = cache(geo, "route_weather")

    async def one(p) -> dict:
        lat, lon, eta = float(p[0]), float(p[1]), float(p[2])
        where = (round(lat, 1), round(lon, 1))
        hit = c.get(where)
        if hit and time.monotonic() - hit[0] < 1800:
            w = hit[1]
        else:
            status, body = await geo.here_get("route_weather", HE.WEATHER_URL, HE.weather_params(hk, lat, lon))
            w = HE.parse_weather(body) if status == 200 else None
            if w:
                if len(c) > 200:
                    c.clear()
                c[where] = (time.monotonic(), w)
        x = HE.at_time(w, eta) if w else None
        return {"lat": lat, "lon": lon, "eta": eta, "ok": bool(x), "weather": x, "hazard": HE.hazard(x)}

    pts = await asyncio.gather(*(one(p) for p in data["points"]))
    return {"enabled": True, "points": list(pts)}

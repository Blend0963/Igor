"""La vignette d'un lieu (Foursquare, Tavily), les départs d'un arrêt (PRIM, SNCF)
et l'altitude le long d'une ligne (IGN) : reprise de `_register_map_extras` de
l'intégration (place/more, transit, elevation). Les clés restent ici ; les
réponses sont gardées un temps (un lieu 12 h, un arrêt 30 s, une altitude 30 jours)."""
from __future__ import annotations

import asyncio
import json
import math
import re
import time
from typing import Any

import aiohttp
from aiohttp import web

import extras as X

from ..registry import REGISTRY
from . import relais

NET_ERRORS = (aiohttp.ClientError, asyncio.TimeoutError, ValueError)
STOP_ID = re.compile(r"^[A-Za-z0-9:_.\-]{1,120}$")


def _ok(data: dict, status: int = 200) -> web.Response:
    return web.json_response(data, status=status)


def _cache(geo) -> dict[str, tuple[float, Any]]:
    return geo.store.setdefault("fiches_cache", {})


def cached(geo, key: str, ttl: float) -> Any:
    hit = _cache(geo).get(key)
    return hit[1] if hit and time.time() - hit[0] < ttl else None


def keep(geo, key: str, val: Any) -> Any:
    c = _cache(geo)
    if len(c) > 600:
        for k in sorted(c, key=lambda k: c[k][0])[:200]:
            c.pop(k, None)
    c[key] = (time.time(), val)
    return val


def num(q: Any, k: str) -> float | None:
    try:
        v = float(q.get(k))
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


async def _get_json(geo, method: str, url: str, timeout: float, **kw) -> tuple[int, Any, bytes]:
    """(statut, JSON si 200, corps brut) ; réponses plafonnées."""
    status, _h, body = await relais.fetch(geo, method, url, cap=relais.SMALL, timeout=timeout, **kw)
    return status, (json.loads(body) if status == 200 else None), body


@REGISTRY.route("GET", "/geo/place/more", level="carte")
async def place_more(geo, request):
    q = request.query
    lat, lon, name = num(q, "lat"), num(q, "lon"), str(q.get("name") or "").strip()[:80]
    if lat is None or lon is None or not name:
        return _ok({"ok": False, "error": "lat, lon, name"}, 400)
    fk, tk = geo.opt("foursquare_key"), geo.opt("tavily_key")
    ck = f"{lat:.4f},{lon:.4f},{X.norm(name)}"
    hit = cached(geo, ck, 12 * 3600)
    if hit is not None:
        return _ok(hit)

    async def fsq() -> Any:
        if not fk:
            return None
        url, params, headers = X.fsq_request(fk, lat, lon, name)
        try:
            status, body, raw = await _get_json(geo, "GET", url, 6, params=params, headers=headers)
            if status != 200:
                geo.diag("foursquare", False, f"HTTP {status} : {relais.short(raw)}")
                return {"error": status}
            got = X.fsq_parse(body, name)
            geo.diag("foursquare", True, f"« {name} » : " + ("trouvé" + (f", note {got['rating']}" if got and got.get("rating") else ", sans note") if got else "aucun lieu de ce nom à 250 m"))
            return got
        except NET_ERRORS as err:
            geo.diag("foursquare", False, f"injoignable : {type(err).__name__} {err}")
            return None

    async def web_() -> Any:
        if not tk:
            return None
        try:
            status, body, raw = await _get_json(geo, "POST", X.TAVILY_URL, 9, json=X.tavily_body(name, str(q.get("city") or "")[:80], str(q.get("kind") or "")[:80]),
                                                headers={"Authorization": f"Bearer {tk}"})
            if status != 200:
                geo.diag("tavily", False, f"HTTP {status} : {relais.short(raw)}")
                return {"error": status}
            got = X.tavily_parse(body)
            geo.diag("tavily", True, f"« {name} » : " + (f"{len(got['results'])} source(s)" if got else "rien trouvé"))
            return got
        except NET_ERRORS as err:
            geo.diag("tavily", False, f"injoignable : {type(err).__name__} {err}")
            return None

    f, w = await asyncio.gather(fsq(), web_())
    out = {"ok": True, "fsq": f if isinstance(f, dict) and "error" not in f else None, "web": w if isinstance(w, dict) and "error" not in w else None,
           "keys": {"foursquare": bool(fk), "tavily": bool(tk)}}
    if (f is None or "error" not in (f or {})) and (w is None or "error" not in (w or {})):
        keep(geo, ck, out)
    return _ok(out)


class _Upstream(Exception):
    pass


@REGISTRY.route("GET", "/geo/transit", level="carte")
async def transit(geo, request):
    q = request.query
    lat, lon, name = num(q, "lat"), num(q, "lon"), str(q.get("name") or "").strip()[:80]
    if lat is None or lon is None:
        return _ok({"ok": False, "error": "lat, lon"}, 400)
    src = X.navitia_source(lon, lat, geo.opt("prim_key") or None, geo.opt("sncf_key") or None)
    if not src:
        return _ok({"ok": True, "enabled": False})
    ck = f"t{lat:.4f},{lon:.4f},{X.norm(name)}"
    hit = cached(geo, ck, 30)
    if hit is not None:
        return _ok(hit)
    base, headers = src
    which = "prim" if base == X.PRIM_BASE else "sncf"

    async def ask(path: str, params: dict[str, str]) -> Any:
        status, body, raw = await _get_json(geo, "GET", base + path, 8, params=params, headers=headers)
        if status != 200:
            geo.diag(which, False, f"{path.split('/')[-1]} : HTTP {status} {relais.short(raw)}")
            raise _Upstream(f"{which.upper()} a répondu {status}")
        return body

    try:
        sk = f"s{lat:.4f},{lon:.4f},{X.norm(name)}"
        stop = cached(geo, sk, 86400)
        if stop is None:
            stop = X.pick_stop_area(await ask(*X.nearby_path(lon, lat)), name) or {}
            if not STOP_ID.match(str(stop.get("id") or "")):
                stop = {}  # un identifiant étrange ne va jamais dans une adresse
            keep(geo, sk, stop)
        if not stop.get("id"):
            geo.diag(which, True, f"aucun arrêt à 300 m de {lat:.5f},{lon:.5f}" + (f" (« {name} »)" if name else ""))
            return _ok(keep(geo, ck, {"ok": True, "enabled": True, "stop": None, "departures": []}))
        deps = X.parse_departures(await ask(*X.departures_path(stop["id"])))
        geo.diag(which, True, f"« {stop.get('name')} » : {len(deps['departures'])} départ(s)")
    except _Upstream as err:
        return _ok({"ok": False, "enabled": True, "error": str(err)[:120]})
    except NET_ERRORS as err:
        geo.diag(which, False, f"injoignable : {type(err).__name__} {err}")
        return _ok({"ok": False, "enabled": True, "error": str(err)[:120]})
    return _ok(keep(geo, ck, {"ok": True, "enabled": True, "stop": stop, "source": which, **deps}))


@REGISTRY.route("POST", "/geo/elevation", level="carte")
async def elevation(geo, request):
    """Les altitudes le long d'une ligne (le profil d'un sentier), demandées à l'IGN (sans clé)."""
    try:
        pts = [[float(p[0]), float(p[1])] for p in (await request.json()).get("points") or []][:150]
        if not all(math.isfinite(a) and math.isfinite(b) for a, b in pts):
            raise ValueError
    except (ValueError, TypeError, IndexError, AttributeError, KeyError):
        return _ok({"ok": False, "error": "points: [[lon, lat], …]"}, 400)
    if len(pts) < 2:
        return _ok({"ok": False, "error": "deux points au moins"}, 400)
    ck = "alt" + ";".join(f"{p[0]:.4f},{p[1]:.4f}" for p in pts)
    hit = cached(geo, ck, 30 * 86400)
    if hit is not None:
        return _ok(hit)
    zs: list = []
    try:
        for i in range(0, len(pts), 50):
            part = pts[i:i + 50]
            status, raw, body = await _get_json(geo, "GET", X.IGN_ALTI_URL, 15, params=X.alti_params(part))
            if status != 200:
                geo.diag("ign", False, f"HTTP {status} : {relais.short(body)}")
                return _ok({"ok": False, "error": f"IGN {status}"})
            got = X.alti_parse(raw, len(part))
            if got is None:
                geo.diag("ign", False, "réponse illisible : " + json.dumps(raw)[:160])
                return _ok({"ok": False, "error": "réponse de l'IGN illisible"})
            zs += got
    except NET_ERRORS as err:
        geo.diag("ign", False, f"injoignable : {type(err).__name__} {err}")
        return _ok({"ok": False, "error": "IGN injoignable"})
    geo.diag("ign", True, f"{len(zs)} altitudes")
    up, down = X.climb(zs)
    return _ok(keep(geo, ck, {"ok": True, "z": zs, "up": up, "down": down}))

"""Le minimum : santé, jeton public Mapbox, positions envoyées par le site."""
from __future__ import annotations

import math
import time

from aiohttp import web

from ..app import GeoError
from ..registry import REGISTRY


@REGISTRY.route("GET", "/geo/health", level="carte")
async def health(geo, request):
    return web.json_response({"ok": True})


@REGISTRY.route("GET", "/geo/mapbox", level="carte")
async def mapbox(geo, request):
    """Le jeton PUBLIC (pk.) et le style : la 3D de Mapbox ne marche qu'avec sa bibliothèque et un jeton
    (décision B du 3 décembre). Le jeton secret (mapbox_token) ne sort jamais d'igor-geo."""
    # Les mêmes champs que /api/nives/mapbox : la carte exige « ok » (sans lui, Mapbox était toujours refusé).
    token = geo.mapbox_public_token()
    return web.json_response({"ok": bool(token), "token": token, "style": geo.opt("mapbox_style") or "mapbox://styles/mapbox/standard"})


def _num(v, lo, hi) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        raise GeoError("position refusée")
    return float(v)


@REGISTRY.route("POST", "/geo/internal/position", level="site")
async def position(geo, request):
    """La dernière position d'un appareil, que le site relaie (voiture garée, trajet)."""
    try:
        b = await request.json()
    except ValueError:
        raise GeoError("requête illisible")
    if not isinstance(b, dict) or not isinstance(b.get("role"), str) or not 0 < len(b["role"]) <= 40:
        raise GeoError("position refusée")
    pos = {"device": str(b.get("device", ""))[:64], "lat": _num(b.get("lat"), -90, 90), "lon": _num(b.get("lon"), -180, 180),
           "at": int(_num(b.get("at", time.time() * 1000), 0, 1e14))}
    if b.get("speed") is not None:
        pos["speed"] = _num(b["speed"], 0, 200)
    geo.set_position(b["role"], pos)
    return web.json_response({"ok": True})

"""La carte d'un trajet, pour la notification de fin de trajet du téléphone (croquis 147).

Mapbox Static Images : le tracé sur le fond sombre, image PNG. Le jeton reste ici (le secret, sinon le public
avec l'adresse du site en Referer). Niveau « tout » : la personne elle-même. Rien n'est gardé ni journalisé."""
from __future__ import annotations

import asyncio
import time
from urllib.parse import quote

import aiohttp
from aiohttp import web

from ..registry import REGISTRY
from .routes import site_origin

STATIC_URL = "https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/path-5+4f9dff-0.95({poly})/auto/600x300@2x"
POINTS_MAX_LUS = 2000
POINTS_MAX_ENVOYES = 300
CORPS_MAX = 128 * 1024
IMAGE_MAX = 2 * 1024 * 1024
PAR_HEURE = 60
PNG = b"\x89PNG\r\n\x1a\n"
_demandes: list[float] = []


def _err(msg: str, status: int) -> web.Response:
    return web.json_response({"ok": False, "error": msg}, status=status)


def polyline(points: list[tuple[float, float]]) -> str:
    """L'encodage de Google (précision 5, latitude puis longitude), que lit Mapbox."""
    out, plat, plon = [], 0, 0
    for lat, lon in points:
        ilat, ilon = round(lat * 1e5), round(lon * 1e5)
        for d in (ilat - plat, ilon - plon):
            v = ~(d << 1) if d < 0 else d << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        plat, plon = ilat, ilon
    return "".join(out)


def lire_points(body) -> list[tuple[float, float]] | None:
    if not isinstance(body, dict) or set(body) != {"points"} or not isinstance(body["points"], list):
        return None
    pts = body["points"][:POINTS_MAX_LUS]
    out = []
    for p in pts:
        if not isinstance(p, list) or len(p) != 2 or not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in p):
            return None
        lat, lon = float(p[0]), float(p[1])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            return None
        out.append((lat, lon))
    if len(out) < 2:
        return None
    if len(out) > POINTS_MAX_ENVOYES:
        pas = len(out) / (POINTS_MAX_ENVOYES - 1)
        out = [out[min(len(out) - 1, round(i * pas))] for i in range(POINTS_MAX_ENVOYES - 1)] + [out[-1]]
    return out


@REGISTRY.route("POST", "/geo/trace.png", level="tout")
async def trace_png(geo, request):
    if (request.content_length or 0) > CORPS_MAX:
        return _err("requête trop grosse", 413)
    try:
        raw = await request.content.read(CORPS_MAX + 1)
        import json
        body = json.loads(raw.decode("utf-8")) if len(raw) <= CORPS_MAX else None
    except (ValueError, UnicodeDecodeError):
        body = None
    pts = lire_points(body)
    if pts is None:
        return _err("tracé refusé", 400)
    secret = geo.opt("mapbox_token")
    token = secret or geo.mapbox_public_token()
    if not token:
        return _err("pas de jeton Mapbox", 503)
    now = time.monotonic()
    _demandes[:] = [t for t in _demandes if now - t < 3600]
    if len(_demandes) >= PAR_HEURE:
        return _err("trop de demandes", 429)
    _demandes.append(now)
    headers = {}
    origin = "" if secret else site_origin()
    if origin:
        headers["Referer"] = origin + "/"
    url = STATIC_URL.format(poly=quote(polyline(pts), safe=""))
    params = {"access_token": token, "padding": "40", "attribution": "false", "logo": "false"}
    try:
        async with geo.session().get(url, params=params, headers=headers or None, allow_redirects=False,
                                     timeout=aiohttp.ClientTimeout(total=10)) as r:
            if r.status != 200:
                return _err(f"Mapbox a répondu {r.status}", 502)
            img = await r.read()
    except (asyncio.TimeoutError, aiohttp.ClientError, OSError):
        return _err("Mapbox injoignable", 502)
    if not img.startswith(PNG) or len(img) > IMAGE_MAX:
        return _err("image illisible", 502)
    return web.Response(body=img, content_type="image/png", headers={"Cache-Control": "private, no-store"})

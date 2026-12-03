"""G1 — les cartes hors ligne d'une région (offline.py) : le PMTiles lu par morceaux
(Range, comme MapLibre le demande), les trois styles, les tuiles raster, et les
services `car_map_*` de l'intégration, avec les mêmes schémas et les mêmes réponses.

Les fichiers vivent dans `nives_offline/` sous le dossier des données d'igor-geo."""
from __future__ import annotations

import asyncio
import re
from pathlib import Path

import voluptuous as vol
from aiohttp import web

import offline as O

from ..registry import REGISTRY
from .fonds import public_base

CHUNK = 1024 * 1024
_RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")


def offline_maps(geo) -> O.OfflineMaps:
    """Les cartes hors ligne de la région, ouvertes une fois."""
    if "offline_maps" not in geo.store:
        geo.store["offline_maps"] = O.OfflineMaps(geo.data_dir / "nives_offline")
    return geo.store["offline_maps"]


async def _maps(geo) -> O.OfflineMaps:
    return geo.store.get("offline_maps") or await asyncio.to_thread(offline_maps, geo)


def _read(path: Path, start: int, length: int) -> bytes:
    with open(path, "rb") as f:
        f.seek(start)
        return f.read(length)


async def serve_pmtiles(request: web.Request, path: Path) -> web.StreamResponse:
    """Le fichier entier, ou la plage demandée (une seule : « bytes=a-b », « a- » ou « -n »)."""
    if not path.exists():
        return web.Response(status=404, text="carte hors ligne absente — nives.car_map_update d'abord")
    size = path.stat().st_size
    base = {"Accept-Ranges": "bytes", "Content-Type": "application/vnd.pmtiles", "Cache-Control": "public, max-age=86400"}
    rng = request.headers.get("Range")
    if not rng:
        return web.FileResponse(path, headers=base)
    m = _RANGE.match(rng.strip())
    if not m or not (m.group(1) or m.group(2)):
        return web.Response(status=416, headers={"Content-Range": f"bytes */{size}"})
    if m.group(1):
        start = int(m.group(1))
        end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
    else:  # les n derniers octets
        start, end = max(0, size - int(m.group(2))), size - 1
    if start >= size or start > end:
        return web.Response(status=416, headers={"Content-Range": f"bytes */{size}"})
    resp = web.StreamResponse(status=206, headers={**base, "Content-Range": f"bytes {start}-{end}/{size}",
                                                   "Content-Length": str(end - start + 1)})
    await resp.prepare(request)
    pos = start
    while pos <= end:
        chunk = await asyncio.to_thread(_read, path, pos, min(CHUNK, end - pos + 1))
        if not chunk:
            break
        await resp.write(chunk)
        pos += len(chunk)
    await resp.write_eof()
    return resp


@REGISTRY.route("GET", "/geo/offline/tiles.pmtiles", level="carte")
async def tiles(geo, request):
    return await serve_pmtiles(request, (await _maps(geo)).tiles)


@REGISTRY.route("GET", "/geo/offline/tiles-lite.pmtiles", level="carte")
async def tiles_lite(geo, request):
    return await serve_pmtiles(request, (await _maps(geo)).tiles_lite)


@REGISTRY.route("GET", "/geo/offline/style.json", level="carte")
async def style(geo, request):
    return web.json_response(O.offline_style(public_base(request) + "offline/tiles.pmtiles"))


@REGISTRY.route("GET", "/geo/offline/style-lite.json", level="carte")
async def style_lite(geo, request):
    return web.json_response(O.offline_style_lite(public_base(request) + "offline/tiles-lite.pmtiles"))


@REGISTRY.route("GET", "/geo/offline/style-raster.json", level="carte")
async def style_raster(geo, request):
    return web.json_response(O.offline_style_raster(public_base(request) + "offline/raster/{z}/{x}/{y}.png"))


@REGISTRY.route("GET", "/geo/offline/raster/{z}/{x}/{y}.png", level="carte")
async def raster_tile(geo, request):
    """Les tuiles PNG sombres déjà rendues, dans le dossier hors ligne."""
    z, x, y = (request.match_info[k] for k in ("z", "x", "y"))
    if not (z.isdigit() and x.isdigit() and y.isdigit()):
        return web.Response(status=400)
    path = (await _maps(geo)).raster_dir / z / x / f"{y}.png"
    if not path.is_file():
        return web.Response(status=404)
    return web.FileResponse(path, headers={"Content-Type": "image/png", "Cache-Control": "public, max-age=604800"})


# ----- les services car_map_* (mêmes schémas que l'intégration) -----
@REGISTRY.call("car_map_status", vol.Schema({}), level="carte")
async def map_status(geo, data):
    maps = await _maps(geo)
    return {"ok": True, **(await asyncio.to_thread(maps.status))}


@REGISTRY.call("car_map_update", vol.Schema({
    vol.Optional("region", default="france"): vol.In(list(O.GEOFABRIK_REGIONS)),
    vol.Optional("force", default=False): bool,
    vol.Optional("raster", default=False): bool,
}), level="tout")
async def map_update(geo, data):
    """Long (des heures pour la France) : la réponse vient à la fin. Pas de notification
    de Home Assistant ici : le résultat va au diagnostic de la carte."""
    region = str(data.get("region") or "france")
    if geo.store.get("map_update_running"):
        return {"ok": False, "error": "une mise à jour des cartes hors ligne tourne déjà"}
    geo.store["map_update_running"] = True
    try:
        maps = await _maps(geo)
        result = await maps.update(region=region, force=bool(data.get("force")), raster=bool(data.get("raster")))
    finally:
        geo.store["map_update_running"] = False
    if result.get("ok"):
        geo.diag("carte hors ligne", True, f"{region} : {result.get('pois', 0)} POI, {(result.get('tiles_bytes') or 0) / 1048576:.0f} Mo de tuiles")
    else:
        geo.diag("carte hors ligne", False, f"{region} : {result.get('error', 'erreur inconnue')}")
    return result


@REGISTRY.call("car_map_pois", vol.Schema({
    vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
    vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
    vol.Optional("radius_km", default=5): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=50)),
    vol.Optional("kinds", default="fuel,charging,rest,toilets,atm,cafe,restaurant,supermarket,pharmacy,parking,station,hospital"): str,
}), level="carte")
async def map_pois(geo, data):
    lat, lon = float(data["latitude"]), float(data["longitude"])
    radius_m = float(data.get("radius_km") or 5) * 1000.0
    kinds = [k.strip() for k in str(data.get("kinds") or "").split(",") if k.strip()]
    maps = await _maps(geo)
    if not maps.db_path.exists():
        return {"ok": False, "error": "base hors ligne absente — nives.car_map_update d'abord", "pois": []}
    return {"ok": True, "source": "offline", "kinds": kinds, "pois": await asyncio.to_thread(maps.nearby, kinds, lat, lon, radius_m)}


@REGISTRY.call("car_map_search", vol.Schema({
    vol.Required("query"): str,
    vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
    vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
}), level="carte")
async def map_search(geo, data):
    query = str(data.get("query") or "").strip()
    near = None
    if data.get("latitude") is not None and data.get("longitude") is not None:
        near = (float(data["longitude"]), float(data["latitude"]))
    maps = await _maps(geo)
    if not maps.db_path.exists():
        return {"ok": False, "error": "base hors ligne absente", "results": []}
    return {"ok": True, "source": "offline", "results": await asyncio.to_thread(maps.search, query, near)}


@REGISTRY.call("car_map_info", vol.Schema({
    vol.Required("id"): vol.All(vol.Coerce(int), vol.Range(min=1)),
}), level="carte")
async def map_info(geo, data):
    maps = await _maps(geo)
    info = await asyncio.to_thread(maps.poi_info, int(data["id"]))
    if info is None:
        return {"ok": False, "error": "POI inconnu"}
    return {"ok": True, "source": "offline", "poi": info}

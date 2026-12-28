"""Le dessin d'un quartier pour la fenêtre du PC (../dessin.py) : `POST /geo/internal/dessin {lat, lon, rayon}`, au site
seulement. Les tuiles viennent de la carte de secours si la région y est ; sinon les quelques-unes qu'il faut sont lues
dans la construction publique de Protomaps (comme le téléchargement de la carte de secours), qui voit donc la zone, à un
kilomètre près. Rien n'est journalisé ; les dernières tuiles lues au loin restent en mémoire, jamais sur le disque."""
from __future__ import annotations

import asyncio
import json
import zlib
from collections import OrderedDict

import aiohttp
from aiohttp import web

import fallback as F

from .. import dessin as D
from ..app import GeoError
from ..registry import REGISTRY
from .base import _num
from .fonds import UA, _spare

TUILES_MAX = 16
GARDEES = 24
TETE = 16384


async def _corps(r, borne: int) -> bytes:
    """Le corps d'une réponse, jamais plus long que prévu, quoi qu'en dise le serveur."""
    data = b""
    async for bout in r.content.iter_chunked(65536):
        data += bout
        if len(data) > borne:
            raise ValueError("Protomaps : réponse trop longue")
    return data


async def _plage(geo, url: str, a: int, b: int) -> bytes:
    if not 0 < b - a <= D.TUILE_MAX:
        raise ValueError("plage refusée")
    entetes = {**UA, "Range": f"bytes={a}-{b - 1}", "Accept-Encoding": "identity"}
    async with geo.session().get(url, headers=entetes, timeout=aiohttp.ClientTimeout(total=20), allow_redirects=False) as r:
        if r.status != 206 or r.headers.get("Content-Encoding"):
            raise ValueError(f"Protomaps {r.status}")
        return await _corps(r, b - a)


def _sommaire(b: bytes, comp: int) -> list[tuple[int, int, int, int]]:
    """Un répertoire du fichier, décompressé sans dépasser la borne ; il ne peut pas annoncer plus d'entrées que d'octets."""
    if comp == 2:
        z = zlib.decompressobj(31)
        b = z.decompress(b, D.TUILE_MAX)
        if z.unconsumed_tail or not z.eof:
            raise ValueError("sommaire abîmé ou trop lourd")
    if D._varint(b, 0, len(b))[0] > len(b):
        raise ValueError("sommaire abîmé")
    return F.read_directory(b, 1)


async def _loin(geo, voulues: list[tuple[int, int]]) -> dict[tuple[int, int], bytes]:
    """Les tuiles lues dans la dernière construction de Protomaps : son sommaire, puis elles seules."""
    async with geo.session().get(F.BUILDS_URL, headers=UA, timeout=aiohttp.ClientTimeout(total=20), allow_redirects=False) as r:
        builds = json.loads(await _corps(r, D.TUILE_MAX)) if r.status == 200 else []
    if not isinstance(builds, list):
        raise ValueError("Protomaps : liste illisible")
    cles = sorted(str(b.get("key") or "") for b in builds if isinstance(b, dict) and str(b.get("key") or "").endswith(".pmtiles"))
    if not cles:
        raise ValueError("Protomaps : aucune construction")
    url = F.BUILD_URL.format(key=cles[-1])
    tete = await _plage(geo, url, 0, TETE)
    h = F.read_header(tete)
    ids = {F.tile_id(D.ZOOM, x, y): (x, y) for x, y in voulues}
    plages = [(t, t) for t in ids]
    a_lire, trouvees = [_sommaire(tete[h["root_offset"]:h["root_offset"] + h["root_length"]], h["internal_compression"])], []
    for _ in range(3):                       # la racine, puis deux étages de feuilles au plus
        suivantes = []
        for d in a_lire:
            trouvees += F.tiles_for(d, plages)
            for off, ln in F.leaves_for(d, plages)[:TUILES_MAX]:
                suivantes.append(_sommaire(await _plage(geo, url, h["leaf_offset"] + off, h["leaf_offset"] + off + ln), h["internal_compression"]))
        a_lire = suivantes
    r = {}
    for tid, off, ln, run in trouvees:
        data = await _plage(geo, url, h["data_offset"] + off, h["data_offset"] + off + ln)
        for t, xy in ids.items():
            if tid <= t < tid + run:
                r[xy] = data
    return r


@REGISTRY.route("POST", "/geo/internal/dessin", level="site")
async def dessin(geo, request):
    try:
        b = await request.json()
    except ValueError:
        raise GeoError("requête illisible")
    if not isinstance(b, dict) or set(b) != {"lat", "lon", "rayon"}:
        raise GeoError("requête refusée")
    lat, lon, rayon = _num(b["lat"], -85, 85), _num(b["lon"], -180, 180), _num(b["rayon"], *D.RAYONS)
    voulues = D.tuiles(lat, lon, rayon)
    if not 0 < len(voulues) <= TUILES_MAX:
        raise GeoError("requête refusée")
    memoire: OrderedDict = geo.store.setdefault("dessin_tuiles", OrderedDict())
    spare = await _spare(geo)
    lues: dict[tuple[int, int], bytes] = {}
    for xy in voulues:
        data = memoire.get(xy) or await asyncio.to_thread(spare.tile, D.ZOOM, *xy)
        if data:
            lues[xy] = data
    loin: dict[tuple[int, int], bytes] = {xy: d for xy, d in lues.items() if xy in memoire}
    manque = [xy for xy in voulues if xy not in lues]
    if manque:
        try:
            neuves = await _loin(geo, manque)
            loin.update(neuves)
            lues.update(neuves)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, IndexError, OSError, zlib.error) as e:
            geo.diag("fond du PC", False, type(e).__name__)
    if not lues:
        return web.json_response({"ok": False, "error": "fond indisponible"}, status=503)
    try:
        r = await asyncio.to_thread(D.dessiner, lat, lon, rayon, lues)
    except (ValueError, IndexError):
        for xy in voulues:
            memoire.pop(xy, None)          # une tuile abîmée n'est pas gardée : la prochaine demande la relit
        return web.json_response({"ok": False, "error": "fond illisible"}, status=502)
    # Gardées une fois lisibles, et seulement celles venues de loin : le portable qui revient ne les redemande pas.
    for xy, data in loin.items():
        memoire[xy] = data
        memoire.move_to_end(xy)
    while len(memoire) > GARDEES:
        memoire.popitem(last=False)
    return web.json_response({"ok": True, "dessin": r}, headers={"Cache-Control": "no-store"})

"""G1 — les fonds de carte d'Explorer, hors de Home Assistant.

- TomTom : les tuiles du fond sombre (`/geo/basemap/{z}/{x}/{y}.png`) et le relais
  de la carte 3D (`/geo/tomtom/…`), la clé ajoutée ici, jamais vue du navigateur ;
- la carte de secours d'Igor (fallback.py) : tuiles, style, polices, état, et son
  téléchargement en fond (seulement si l'option `spare_download` est mise) ;
- le diagnostic de la carte (`/geo/map/diag`) : quelles clés sont là, jamais leur valeur.

Les styles servis portent des adresses que le navigateur doit pouvoir joindre :
celles du site, sous le préfixe qu'il donne dans `X-Igor-Geo-Base` (`/geo/` sinon).
Les cartes hors ligne sont dans fonds_hors_ligne.py."""
from __future__ import annotations

import asyncio
import logging
import re
import time
from collections import OrderedDict
from pathlib import Path
from urllib.parse import quote, unquote

import aiohttp
from aiohttp import web

import fallback as F
import traffic as T

from ..registry import REGISTRY
from . import relais as R

_LOGGER = logging.getLogger("igor_geo.fonds")

DEFAULT_BASE = "/geo/"
_ORIGIN = re.compile(r"^https?://[A-Za-z0-9.\-]+(:\d+)?$")
_HOST = re.compile(r"^[A-Za-z0-9.\-]+(:\d+)?$")
_PATH = re.compile(r"^/(?:[A-Za-z0-9._~\-]+/)*$")
NO_KEY = "clé TomTom absente des options d'Igor"
_sleep = asyncio.sleep  # remplacé dans les essais


def public_base(request: web.Request, origin: str | None = None) -> str:
    """Le préfixe sous lequel le navigateur joint igor-geo (fini par « / »).

    `X-Igor-Geo-Base` (le site) : un chemin (« /site/geo/ ») ou une adresse complète.
    Un chemin seul est complété par `origin` (la carte la donne, comme `o=` du style
    de secours) ou par X-Forwarded-Proto / X-Forwarded-Host : les « workers » de
    MapLibre ne savent pas lire une adresse relative dans un style."""
    raw = request.headers.get("X-Igor-Geo-Base", "")
    origin_in, _, path = raw.partition("://")
    if path:  # une adresse complète
        host, slash, rest = path.partition("/")
        if origin_in in ("http", "https") and _HOST.match(host) and slash and _PATH.match("/" + rest) and ".." not in rest:
            return raw
        raw = ""
    if not _PATH.match(raw) or "/../" in raw or "/./" in raw:
        raw = DEFAULT_BASE
    if origin and _ORIGIN.match(origin):
        return origin + raw
    proto = request.headers.get("X-Forwarded-Proto", "").split(",")[0].strip()
    host = request.headers.get("X-Forwarded-Host", "").split(",")[0].strip()
    if proto in ("http", "https") and host and _HOST.match(host):
        return f"{proto}://{host}{raw}"
    return raw


def _cache(geo, name: str) -> OrderedDict:
    c = geo.store.get(name)
    if c is None:
        c = geo.store[name] = OrderedDict()
    return c


CACHE_BYTES = 48 * 1024 * 1024  # par cache : la mémoire d'igor-geo reste bornée
BODY_CAP = 8 * 1024 * 1024      # une réponse de TomTom plus grosse est refusée
# Ce que le relais TomTom accepte de servir sous l'adresse du site (jamais de HTML).
_TYPES = re.compile(r"^(application/(json|x-protobuf|vnd\.mapbox-vector-tile|octet-stream|font-woff2?)|image/(png|jpeg|webp)|font/[a-z0-9-]+)$")


def _put(geo, name: str, key, value, size: int, max_items: int) -> None:
    """Range une réponse dans un cache borné en nombre et en octets (les plus anciennes sortent)."""
    if size > CACHE_BYTES // 8:
        return
    cache = _cache(geo, name)
    sizes = geo.store.setdefault(name + "_sizes", {})
    if key in cache:
        sizes.pop(key, None)
        cache.pop(key)
    cache[key] = value
    sizes[key] = size
    total = sum(sizes.values())
    while cache and (len(cache) > max_items or total > CACHE_BYTES):
        old, _ = cache.popitem(last=False)
        total -= sizes.pop(old, 0)


def _say_once(geo, what: str, msg: str, key: str) -> None:
    """Le refus de TomTom, dit une fois par minute au plus, sans la clé."""
    st = geo.store.setdefault("fonds_logged", {})
    now = time.monotonic()
    if now - st.get(what, -1e9) > 60:
        st[what] = now
        _LOGGER.warning("%s", msg.replace(key, "***") if key else msg)


# ----- TomTom : le fond sombre (tuiles PNG) -----
PNG_HEADERS = {"Content-Type": "image/png", "Cache-Control": "private, max-age=604800"}


@REGISTRY.route("GET", "/geo/basemap/{z}/{x}/{y}.png", level="carte")
async def basemap(geo, request):
    try:
        z, x, y = (int(request.match_info[k]) for k in ("z", "x", "y"))
    except ValueError:
        return web.Response(status=400)
    if not T.tile_ok(z, x, y):
        return web.Response(status=400)
    key = geo.opt("traffic_key")
    if not key:
        return web.Response(status=404, text=NO_KEY)
    cache = _cache(geo, "basemap_cache")
    hit = cache.get((z, x, y))
    if hit is not None:
        cache.move_to_end((z, x, y))
        return web.Response(body=hit, headers=PNG_HEADERS)
    state = geo.store.setdefault("basemap_state", {"first": 0})
    tried = []
    for i, url in T.basemap_urls(key, z, x, y, state["first"]):
        try:
            async with geo.session().get(url, timeout=aiohttp.ClientTimeout(total=10), allow_redirects=False) as r:
                body = await R.read_capped(r, BODY_CAP, truncate=r.status != 200)
                if r.status == 200 and body[:8] == b"\x89PNG\r\n\x1a\n":
                    state["first"] = i
                    _put(geo, "basemap_cache", (z, x, y), body, len(body), 600)
                    return web.Response(body=body, headers=PNG_HEADERS)
                why = body[:160].decode("utf-8", "replace").replace("\n", " ")
                tried.append(f"adresse {i + 1} → {r.status} {r.headers.get('Content-Type', '')} {why}")
        except (aiohttp.ClientError, asyncio.TimeoutError, R.TooLarge) as e:
            tried.append(f"adresse {i + 1} → injoignable ({type(e).__name__})")
    detail = " | ".join(tried).replace(key, "***")
    geo.diag("fond TomTom", False, detail)
    _say_once(geo, "basemap", f"Fond de carte TomTom refusé pour {z}/{x}/{y} : {detail}", key)
    return web.Response(status=502, text="TomTom a refusé le fond de carte (voir le journal d'igor-geo)")


# ----- TomTom : le relais de la carte 3D (style vectoriel et tout ce qu'il demande) -----
TOMTOM_PREFIX = "/geo/tomtom/"


@REGISTRY.route("GET", "/geo/tomtom/{path:.+}", level="carte")
async def tomtom(geo, request):
    key = geo.opt("traffic_key")
    if not key:
        return web.Response(status=404, text=NO_KEY)
    base = public_base(request) + "tomtom/"
    raw = request.rel_url.raw_path[len(TOMTOM_PREFIX):]
    qs = request.rel_url.raw_query_string
    session = geo.session()
    if raw == "style.json":
        state = geo.store.setdefault("tomtom_style_state", {"first": 0})
        n = len(T.STYLE_PATHS)
        order = [state["first"]] + [i for i in range(n) if i != state["first"]]
        tried = []
        for i in order:
            try:
                async with session.get(T.with_key(T.STYLE_PATHS[i], key), timeout=aiohttp.ClientTimeout(total=10), allow_redirects=False) as r:
                    text = (await R.read_capped(r, BODY_CAP, truncate=True)).decode("utf-8", "replace")
                    if r.status == 200 and text.lstrip().startswith("{"):
                        state["first"] = i
                        geo.diag("carte 3D TomTom", True, f"style {i + 1}")
                        return web.Response(text=T.rewrite_json(text, base), content_type="application/json",
                                            headers={"Cache-Control": "private, max-age=3600"})
                    tried.append(f"style {i + 1} → {r.status} {text[:160]}")
            except (aiohttp.ClientError, asyncio.TimeoutError) as e:
                tried.append(f"style {i + 1} → injoignable ({type(e).__name__})")
        detail = " | ".join(tried).replace(key, "***")
        geo.diag("carte 3D TomTom", False, detail)
        _say_once(geo, "style", f"Carte 3D : TomTom n'a fourni aucun style : {detail}", key)
        return web.Response(status=502, text="TomTom a refusé le style 3D (voir le journal d'igor-geo)")
    plain = unquote(raw)  # « %2e%2e » est « .. » pour TomTom : on juge le chemin décodé aussi
    if not T.relay_ok(raw) or not T.relay_ok(plain) or ".." in plain or "\\" in plain:
        return web.Response(status=403)
    pq = raw + ("?" + T.strip_key(qs) if qs else "")
    # Le cache tient compte du préfixe : les adresses réécrites dans un JSON en dépendent.
    ck = base + "\n" + pq
    cache = _cache(geo, "tomtom_cache")
    hit = cache.get(ck)
    if hit is not None:
        cache.move_to_end(ck)
        return web.Response(body=hit[0], content_type=hit[1], headers={"Cache-Control": "private, max-age=86400"})
    try:
        async with session.get(T.with_key(pq, key), timeout=aiohttp.ClientTimeout(total=10), allow_redirects=False) as r:
            ctype = (r.headers.get("Content-Type") or "application/octet-stream").split(";")[0].strip().lower()
            if r.status != 200:
                return web.Response(status=r.status if r.status in (204, 304, 400, 403, 404, 429) else 502)
            if not _TYPES.match(ctype):
                return web.Response(status=502)
            body = await R.read_capped(r, BODY_CAP)
    except R.TooLarge:
        return web.Response(status=502)
    except (aiohttp.ClientError, asyncio.TimeoutError):
        return web.Response(status=504)
    if "json" in ctype:
        body = T.rewrite_json(body.decode("utf-8", "replace"), base).encode()
    _put(geo, "tomtom_cache", ck, (body, ctype), len(body), 1500)
    return web.Response(body=body, content_type=ctype, headers={"Cache-Control": "private, max-age=86400"})


# ----- la carte de secours -----
def spare_map(geo) -> F.SpareMap:
    """La carte de secours (carte.sqlite dans le dossier des données), ouverte une fois."""
    if "spare_map" not in geo.store:
        geo.store["spare_map"] = F.SpareMap(geo.path("carte.sqlite"))
    return geo.store["spare_map"]


async def _spare(geo) -> F.SpareMap:
    return geo.store.get("spare_map") or await asyncio.to_thread(spare_map, geo)


FONTS_DIR = Path(F.__file__).resolve().parent / "frontend" / "fonts"
_FONT = re.compile(r"^[a-z0-9-]+\.woff2$")


@REGISTRY.route("GET", "/geo/spare/{z}/{x}/{y}.mvt", level="carte")
async def spare_tile(geo, request):
    try:
        z, x, y = (int(request.match_info[k]) for k in ("z", "x", "y"))
    except ValueError:
        return web.Response(status=400)
    if not 0 <= z <= F.MAX_ZOOM:
        return web.Response(status=204)
    spare = await _spare(geo)
    data = await asyncio.to_thread(spare.tile, z, x, y)
    if not data:
        return web.Response(status=204)
    headers = {"Cache-Control": "max-age=604800"}
    if data[:2] == b"\x1f\x8b":
        headers["Content-Encoding"] = "gzip"
    return web.Response(body=data, content_type="application/x-protobuf", headers=headers)


@REGISTRY.route("GET", "/geo/spare/style.json", level="carte")
async def spare_style(geo, request):
    """?t=nuit|jour, b3 (bâtiments en 3D), bo (leur opacité), ff=1 (les polices d'Igor), o=origine."""
    origin = request.query.get("o", "")
    base = public_base(request, origin if _ORIGIN.match(origin) else None) + "spare"
    try:
        op = float(request.query.get("bo", "0.9"))
    except ValueError:
        op = 0.9
    return web.json_response(F.style(base + "/{z}/{x}/{y}.mvt", base + "/fonts/{fontstack}/{range}.pbf", request.query.get("t", "nuit"),
                                     request.query.get("b3", "1") != "0", op,
                                     base + "/igor-fonts" if request.query.get("ff") == "1" else None))


@REGISTRY.route("GET", "/geo/spare/fonts/{font}/{rng}.pbf", level="carte")
async def spare_font(geo, request):
    spare = await _spare(geo)
    first = request.match_info["font"].split(",")[0].strip()
    data = await asyncio.to_thread(spare.font, f"{first}/{request.match_info['rng']}")
    # Une plage absente : pas de glyphe, mais pas d'erreur non plus.
    return web.Response(body=data or b"", content_type="application/x-protobuf", headers={"Cache-Control": "max-age=604800"})


@REGISTRY.route("GET", "/geo/spare/igor-fonts/{name}", level="carte")
async def igor_font(geo, request):
    """Les polices d'Igor (Rubik, Barlow : frontend/fonts) que le style de secours nomme
    quand la carte sait les charger (ff=1) ; Home Assistant les servait sous /nives_static."""
    name = request.match_info["name"]
    p = FONTS_DIR / name
    if not _FONT.match(name) or not p.is_file():
        return web.Response(status=404)
    body = await asyncio.to_thread(p.read_bytes)
    return web.Response(body=body, headers={"Content-Type": "font/woff2", "Cache-Control": "public, max-age=2592000"})


@REGISTRY.route("GET", "/geo/spare/status", level="carte")
async def spare_status(geo, request):
    spare = await _spare(geo)
    return web.json_response({"ok": True, **(await asyncio.to_thread(spare.status))})


# ----- le téléchargement de la carte de secours -----
UA = {"User-Agent": "Igor-geo (spare map)"}


async def spare_once(geo, spare: F.SpareMap, pause: float = 2) -> None:
    """Un tour : la dernière construction de Protomaps (gardée 90 jours), les polices
    des noms une fois, puis les morceaux de la France à faire, un à un."""
    from places import now

    session = geo.session()

    async def get_range(url: str, a: int, b: int) -> bytes:
        async with session.get(url, headers={**UA, "Range": f"bytes={a}-{b - 1}"}, timeout=aiohttp.ClientTimeout(total=600)) as r:
            if r.status not in (200, 206):
                raise ValueError(f"Protomaps {r.status}")
            data = await r.read()
            return data[a:b] if r.status == 200 else data

    run = asyncio.to_thread
    build, built_at = await run(spare.meta, "build"), await run(spare.meta, "build_at")
    if not build or now() - float(built_at or 0) > F.REFRESH_DAYS * 86400:
        async with session.get(F.BUILDS_URL, headers=UA, timeout=aiohttp.ClientTimeout(total=60)) as r:
            builds = await r.json(content_type=None) if r.status == 200 else []
        keys = sorted(str(b.get("key") or "") for b in builds if isinstance(b, dict) and str(b.get("key") or "").endswith(".pmtiles"))
        if keys and keys[-1] != build:
            build = keys[-1]
            await run(spare.meta, "build", build)
            await run(spare.meta, "build_at", str(now()))
        elif keys:
            await run(spare.meta, "build_at", str(now()))
    if not build:
        await _sleep(3600)
        return
    await run(spare.seed, F.pieces(), build)
    await run(spare.deepen, F.MAX_ZOOM)
    url = F.BUILD_URL.format(key=build)
    head = await get_range(url, 0, 16384)
    h = F.read_header(head)
    await run(spare.meta, "compression", str(h["tile_compression"]))
    root = F.read_directory(head[h["root_offset"]:h["root_offset"] + h["root_length"]], h["internal_compression"])
    leaves: dict[tuple[int, int], list] = {}
    for font in F.FONTS:
        for rg in F.FONT_RANGES:
            name = f"{font}/{rg}"
            if await run(spare.font, name):
                continue
            async with session.get(F.FONTS_URL.format(font=quote(font), range=rg), headers=UA, timeout=aiohttp.ClientTimeout(total=60)) as r:
                if r.status == 200:
                    await run(spare.font, name, await r.read())
    while geo.flag("spare_download"):
        piece = await run(spare.next_piece, now())
        if piece is None:
            break
        try:
            ranges = F.piece_ranges(piece)
            found, todo = [], [root]
            while todo:
                d = todo.pop()
                found += F.tiles_for(d, ranges)
                for off, ln in F.leaves_for(d, ranges):
                    if (off, ln) not in leaves:
                        raw = await get_range(url, h["leaf_offset"] + off, h["leaf_offset"] + off + ln)
                        leaves[(off, ln)] = await run(F.read_directory, raw, h["internal_compression"])
                        if len(leaves) > 400:
                            leaves.pop(next(iter(leaves)))
                    todo.append(leaves[(off, ln)])
            # Morceau par morceau (16 Mo au plus) : gardés à mesure, la mémoire reste basse.
            found.sort(key=lambda e: e[1])
            for a, b in F.byte_spans(found):
                chunk = await get_range(url, h["data_offset"] + a, h["data_offset"] + b)
                part = [e for e in found if a <= e[1] and e[1] + e[2] <= b]
                data = {(e[1], e[2]): chunk[e[1] - a:e[1] - a + e[2]] for e in part}
                await run(spare.store, piece, build, part, data, False)
                del chunk, data
            await run(spare.store, piece, build, [], {}, True)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, OSError) as e:
            await run(spare.failed, piece, f"{type(e).__name__}: {e}", now())
            geo.diag("carte de secours", False, f"{piece} : {type(e).__name__}")
            await _sleep(60)
        if pause:
            await _sleep(pause)


@REGISTRY.loop
async def spare_loop(geo) -> None:
    """La France tirée de la dernière construction de Protomaps, morceau par morceau,
    reprise après un redémarrage, refaite tous les 90 jours. Seulement si l'option
    `spare_download` le demande (des dizaines de Go écrits) ; les tuiles déjà là servent."""
    await _sleep(180)
    while not geo.flag("spare_download"):
        await _sleep(600)
    spare = await _spare(geo)
    while True:
        try:
            await spare_once(geo, spare)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, OSError) as e:
            _LOGGER.debug("carte de secours : %s", e)
            geo.diag("carte de secours", False, type(e).__name__)
            await _sleep(900)
            continue
        await _sleep(6 * 3600)


# ----- le diagnostic de la carte -----
@REGISTRY.route("GET", "/geo/map/diag", level="tout")
async def map_diag(geo, request):
    """Pour le panneau de diagnostic : quelles clés sont là (jamais leur valeur), le
    plafond HERE, le dernier mot de chaque service, l'état des cartes de secours et
    hors ligne. Les agendas (entités calendar.*) restent à Home Assistant."""
    from .fonds_hors_ligne import offline_maps

    k = geo.keys_present()
    keys = {"mapbox": k["mapbox_token"] or k["mapbox_public_token"], "tomtom": k["traffic_key"], "here": k["here_key"],
            "foursquare": k["foursquare_key"], "tavily": k["tavily_key"], "prim": k["prim_key"], "sncf": k["sncf_key"],
            "nextcloud": k["nextcloud_url"] and k["nextcloud_user"] and k["nextcloud_password"]}
    spare = await _spare(geo)
    maps = geo.store.get("offline_maps") or await asyncio.to_thread(offline_maps, geo)
    spare_st = await asyncio.to_thread(spare.status)
    spare_st.pop("path", None)
    return web.json_response({"ok": True, "keys": keys, "now": time.time(), "services": geo.diag_all(), "here": geo.here_count(),
                              "spare": spare_st, "offline": await asyncio.to_thread(maps.status)})

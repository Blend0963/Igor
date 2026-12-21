"""Les lieux, les sentiers et les lignes de transport d'Igor Explorer (reprise de
`_async_register_places`, `_async_register_trails`, `_async_trails_loop`,
`_async_places_loop` et `_register_transit_lines` de l'intégration).

Les bases sont celles des modules purs (places.py, trails.py, transit_lines.py),
sous le dossier des données d'igor-geo : lieux.sqlite, sentiers.sqlite,
transports.sqlite. Overpass (celui de la maison d'abord, `OVERPASS_LOCAL`, puis les miroirs publics) est demandé en fond, un carré à la fois ; la carte
n'attend jamais Overpass : elle redemande un peu plus tard."""
from __future__ import annotations

import asyncio
import json
import logging
import math
import time
from typing import Any

import aiohttp
from aiohttp import web

import places as P
import trails as T
import transit_lines as TL

from ..registry import REGISTRY
from . import relais

_LOGGER = logging.getLogger("igor_geo.lieux")
MAISON_PAUSE_S = 600.0  # bibliothèque : après un échec de l'Overpass de la maison, les miroirs 10 min
NET_ERRORS = (aiohttp.ClientError, asyncio.TimeoutError, ValueError)  # ValueError : JSON illisible, trop gros, refusé


def _ok(data: dict, status: int = 200) -> web.Response:
    return web.json_response(data, status=status)


def _tile(request: web.Request) -> tuple[int, int, int] | None:
    """t=z/x/y, un carré qui existe à ce zoom (sinon None)."""
    try:
        z, x, y = (int(v) for v in request.query.get("t", "").split("/"))
    except ValueError:
        return None
    if not 0 <= z <= 22 or not 0 <= x < 2 ** z or not 0 <= y < 2 ** z:
        return None
    return z, x, y


async def _overpass(geo, url: str, query: str, timeout: float) -> tuple[int, Any]:
    """(statut, réponse lue) ; le JSON est lu hors de la boucle (il peut être gros)."""
    status, _h, body = await relais.fetch(geo, "POST", url, data={"data": query}, cap=relais.OVERPASS_CAP, timeout=timeout)
    if status != 200:
        return status, None
    return status, await asyncio.to_thread(json.loads, body)


# ----- la bibliothèque de lieux -----

def places_db(geo) -> P.PlacesDB:
    db = geo.store.get("places_db")
    if db is None:
        db = geo.store["places_db"] = P.PlacesDB(geo.path("lieux.sqlite"))
    return db


@REGISTRY.route("GET", "/geo/places", level="carte")
async def places_tile(geo, request):
    t = _tile(request)
    if t is None:
        return _ok({"ok": False, "error": "t=z/x/y"}, 400)
    z, x, y = t
    if not 10 <= z <= 16:
        return _ok({"ok": False, "error": "zoom 10 à 16"}, 400)
    b = P.tile_bbox(z, x, y)
    # Tous les lieux de près ; un peu plus loin, tous sauf les arrêts de bus.
    max_rank, limit = (5, 6000) if z >= 14 else (4, 3000) if z >= 13 else (3, 1500)

    def read():
        db = places_db(geo)
        return db.places(b, max_rank, limit), db.complete(b)
    rows, complete = await asyncio.to_thread(read)
    return _ok({"ok": True, "complete": complete, "f": rows})


@REGISTRY.route("GET", "/geo/places/info", level="carte")
async def places_info(geo, request):
    pid = request.query.get("id", "")[:24]
    info = await asyncio.to_thread(lambda: places_db(geo).info(pid))
    return _ok({"ok": bool(info), "place": info})


@REGISTRY.route("GET", "/geo/places/status", level="carte")
async def places_status(geo, request):
    st = await asyncio.to_thread(lambda: places_db(geo).status())
    st.pop("path", None)  # le chemin sur le disque ne regarde pas la carte
    return _ok({"ok": True, **st, "library": "empty" if not st.get("places") else "ready"})


@REGISTRY.route("GET", "/geo/places/near", level="carte")
async def places_near(geo, request):
    """?p=lat,lon;lat,lon…&r=mètres&n=nombre&s=sub,sub (les lieux où Igor choisit)."""
    q = request.query
    try:
        pts = [tuple(float(v) for v in x.split(",")) for x in q.get("p", "").split(";") if x]
        pts = [(a, b) for a, b in pts if -90 <= a <= 90 and -180 <= b <= 180]
        radius = max(100.0, min(30000.0, float(q.get("r", "3000"))))
        limit = max(1, min(200, int(q.get("n", "80"))))
    except ValueError:
        return _ok({"ok": False, "error": "p=lat,lon;…"}, 400)
    subs = [x[:40] for x in q.get("s", "").split(",") if x][:150]
    if not pts or radius != radius:
        return _ok({"ok": False, "error": "aucun point"}, 400)
    def read():
        db = places_db(geo)
        return db.near(pts, radius, subs or None, limit), db.empty()
    rows, empty = await asyncio.to_thread(read)
    # « library » : la bibliothèque n'est plus fabriquée sans l'option places_build ; vide, une liste
    # vide ne veut pas dire « rien ici » (l'application demande alors GET /geo/places/box).
    return _ok({"ok": True, "library": "empty" if empty else "ready", "places": rows})


async def places_step(geo, db: P.PlacesDB, st: dict) -> None:
    """Un carré de la bibliothèque demandé à Overpass (st : miroir, pause)."""
    cell = await asyncio.to_thread(db.next_cell, P.now())
    if cell is None:
        st["pause"] = 3600.0
        return
    url = relais.overpass_ordre(st, sans_maison=st.get("maison_ko", 0.0) > time.monotonic())[0]
    err = ""
    try:
        status, data = await _overpass(geo, url, P.query(cell), 300)
        if status == 200:
            remark = str(data.get("remark") or "") if isinstance(data, dict) else ""
            if "runtime error" in remark or "Query timed out" in remark or "out of memory" in remark:
                err = remark[:120]
            else:
                rows = await asyncio.to_thread(P.parse, (data.get("elements") if isinstance(data, dict) else None) or [])
                await asyncio.to_thread(db.store, cell, rows, P.now())
                st["pause"] = 5.0
        else:
            err = f"Overpass {status}"
            if status == 429:
                st["pause"] = 60.0
    except NET_ERRORS as e:
        err = f"Overpass injoignable ({type(e).__name__})"
    if err:
        if relais.est_maison(url):
            st["maison_ko"] = time.monotonic() + MAISON_PAUSE_S   # les miroirs prennent le relais un moment
        else:
            st["mirror"] += 1
        too_big = "timed out" in err or "memory" in err or "runtime" in err or "TimeoutError" in err or "504" in err
        if too_big and cell[2] - cell[0] > P.MIN_CELL + 1e-9:
            await asyncio.to_thread(db.replace_cell, cell, P.split(cell))
        else:
            await asyncio.to_thread(db.failed, cell, err, P.now())
        st["pause"] = min(300.0, max(st["pause"] * 2, 20.0))


@REGISTRY.loop
async def places_loop(geo) -> None:
    """La bibliothèque de lieux de toute la France. L'intégration ne la construit plus
    depuis la 0.62.36 (la carte montre les lieux de Mapbox ; ce qui est déjà là sert
    les vignettes) : ici non plus, sauf avec l'option `places_build`."""
    if not geo.flag("places_build"):
        return
    await asyncio.sleep(60)
    db = await asyncio.to_thread(places_db, geo)
    await asyncio.to_thread(db.seed, P.cells())
    st = {"mirror": 0, "pause": 5.0}
    while True:
        try:
            await places_step(geo, db, st)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 — jamais d'arrêt pour un carré
            _LOGGER.debug("lieux", exc_info=True)
            st["pause"] = 120.0
        await asyncio.sleep(st["pause"])


# ----- les sentiers balisés -----

def trails_state(geo) -> dict:
    st = geo.store.get("trails_state")
    if st is None:
        st = geo.store["trails_state"] = {"db": None, "busy": asyncio.Lock(), "mirror": 0, "want": {}, "wake": asyncio.Event()}
    return st


def _trails_db(geo) -> T.TrailsDB:
    st = trails_state(geo)
    if st["db"] is None:
        st["db"] = T.TrailsDB(geo.path("sentiers.sqlite"))
    return st["db"]


async def trail_fetch(geo, key: str, b) -> dict | None:
    """Un carré de sentiers : gardé, sinon demandé à Overpass (miroir après miroir)."""
    st = trails_state(geo)
    async with st["busy"]:
        db = await asyncio.to_thread(_trails_db, geo)
        got = await asyncio.to_thread(db.get, key, P.now())
        if got is not None:
            return got
        for url in relais.overpass_ordre(st):
            try:
                status, data = await _overpass(geo, url, T.query(b), 200)
                if status == 200 and isinstance(data, dict) and "runtime error" not in str(data.get("remark") or ""):
                    feats = await asyncio.to_thread(T.parse, data.get("elements") or [])
                    return await asyncio.to_thread(db.put, key, feats, P.now())
            except NET_ERRORS:
                pass
            if not relais.est_maison(url):
                st["mirror"] += 1
        return None


def _in_france(x: int, y: int, z: int = 10) -> bool:
    """Le carré (zoom 10) touche-t-il la France ? Sinon, pas de téléchargement Overpass (base bornée)."""
    w, s_, e, n = T.FRANCE_BBOX
    n2 = 2 ** z

    def ty(lat: float) -> float:
        r = math.radians(lat)
        return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n2
    return (int((w + 180) / 360 * n2) <= x <= int((e + 180) / 360 * n2)) and (int(ty(n)) <= y <= int(ty(s_)))


@REGISTRY.route("GET", "/geo/trails", level="carte")
async def trails_tile(geo, request):
    t = _tile(request)
    if t is None:
        return _ok({"ok": False, "error": "t=10/x/y"}, 400)
    z, x, y = t
    if z != 10:
        return _ok({"ok": False, "error": "zoom 10 seulement"}, 400)
    if not _in_france(x, y):
        return _ok({"ok": True, "geojson": None, "outside": True})
    key = f"{z}/{x}/{y}"
    st = trails_state(geo)
    db = await asyncio.to_thread(_trails_db, geo)
    got = await asyncio.to_thread(db.get, key, P.now())
    if got is None:
        # Jamais attendu ici (Overpass peut prendre des minutes) : le carré passe
        # en tête du téléchargement de fond, la carte redemande.
        if key not in st["want"] and len(st["want"]) >= 64:
            st["want"].pop(min(st["want"], key=st["want"].get), None)
        st["want"][key] = P.now()
        st["wake"].set()
        old = await asyncio.to_thread(db.stale, key)
        return _ok({"ok": old is not None, "pending": True, "geojson": old})
    return _ok({"ok": True, "geojson": got})


@REGISTRY.route("GET", "/geo/trails/info", level="carte")
async def trails_info(geo, request):
    rid = request.query.get("id", "")[:24]
    info = await asyncio.to_thread(lambda: _trails_db(geo).info(rid))
    return _ok({"ok": bool(info), "trail": info})


@REGISTRY.loop
async def trails_loop(geo) -> None:
    """Les sentiers de toute la France, carré par carré (les plus proches de la maison
    d'abord, ceux que la carte demande avant tout), gardés 60 jours. Le téléchargement
    de fond attend 4 minutes après le démarrage, sauf si la carte demande un carré avant."""
    st = trails_state(geo)
    try:
        await asyncio.wait_for(st["wake"].wait(), timeout=240)
    except asyncio.TimeoutError:
        pass
    home = geo.home
    order = T.france_keys((home[1], home[0]) if home else None)  # trails.py : (lon, lat)
    i = 0
    while True:
        try:
            db = await asyncio.to_thread(_trails_db, geo)
            key = None
            if st["want"]:
                key = max(st["want"], key=st["want"].get)
                st["want"].pop(key, None)
            else:
                while i < len(order):
                    k = order[i]
                    i += 1
                    if await asyncio.to_thread(db.get, k, P.now()) is None:
                        key = k
                        break
            if key is None:
                # Toute la France connue : on regarde dans 6 heures les carrés périmés.
                i = 0
                st["wake"].clear()
                try:
                    await asyncio.wait_for(st["wake"].wait(), timeout=6 * 3600)
                except asyncio.TimeoutError:
                    pass
                continue
            z, x, y = (int(v) for v in key.split("/"))
            got = await trail_fetch(geo, key, T.tile_bbox(z, x, y))
            await asyncio.sleep(4 if got is not None else 60)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 — jamais d'arrêt pour un carré
            _LOGGER.debug("sentiers", exc_info=True)
            await asyncio.sleep(120)


# ----- les lignes de transport -----

def transit_state(geo) -> dict:
    st = geo.store.get("transit_state")
    if st is None:
        st = geo.store["transit_state"] = {"db": None, "queue": [], "mirror": 0, "wake": asyncio.Event()}
    return st


def _transit_db(geo) -> TL.TransitDB:
    st = transit_state(geo)
    if st["db"] is None:
        st["db"] = TL.TransitDB(geo.path("transports.sqlite"))
    return st["db"]


async def transit_fill(geo, key: str) -> bool:
    """Un carré de zoom 11 demandé à Overpass (miroir après miroir) ; True s'il est gardé."""
    st = transit_state(geo)
    z, x, y = (int(v) for v in key.split("/"))
    db = await asyncio.to_thread(_transit_db, geo)
    if await asyncio.to_thread(db.get, key, P.now()) is not None:
        return True
    for url in relais.overpass_ordre(st):
        host = url.split("/")[2]
        try:
            status, data = await _overpass(geo, url, TL.query(TL.tile_bbox(z, x, y)), 170)
            if status == 200 and isinstance(data, dict) and "runtime error" not in str(data.get("remark") or ""):
                got = await asyncio.to_thread(TL.parse, data.get("elements") or [])
                await asyncio.to_thread(db.put, key, got, P.now())
                geo.diag("lignes", True, f"carré {key} : {len(got['lines'])} ligne(s), {len(got['stations'])} station(s) ({host})")
                return True
            geo.diag("lignes", False, f"carré {key} : Overpass {host} a répondu {status}")
        except NET_ERRORS as err:
            geo.diag("lignes", False, f"carré {key} : Overpass {host} injoignable ({type(err).__name__})")
        if not relais.est_maison(url):
            st["mirror"] += 1
    return False


@REGISTRY.route("GET", "/geo/transit/lines", level="carte")
async def transit_lines(geo, request):
    t = _tile(request)
    if t is None:
        return _ok({"ok": False, "error": "t=11/x/y"}, 400)
    z, x, y = t
    if z != TL.Z:
        return _ok({"ok": False, "error": "zoom 11 seulement"}, 400)
    key = f"{z}/{x}/{y}"
    st = transit_state(geo)
    db = await asyncio.to_thread(_transit_db, geo)
    got = await asyncio.to_thread(db.get, key, P.now())
    if got is not None:
        return _ok({"ok": True, "data": got})
    if key not in st["queue"]:
        st["queue"].insert(0, key)
        del st["queue"][12:]
    st["wake"].set()
    old = await asyncio.to_thread(db.stale, key)
    return _ok({"ok": True, "pending": True, "data": old})


@REGISTRY.loop
async def transit_loop(geo) -> None:
    """Le travailleur des lignes : les carrés demandés par la carte, un à la fois
    (l'intégration le lançait à la demande ; ici il attend qu'on le réveille)."""
    st = transit_state(geo)
    while True:
        try:
            if not st["queue"]:
                st["wake"].clear()
                await st["wake"].wait()
                continue
            key = st["queue"].pop(0)
            if not await transit_fill(geo, key):
                await asyncio.sleep(20)
            await asyncio.sleep(2)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            _LOGGER.debug("lignes", exc_info=True)
            await asyncio.sleep(60)

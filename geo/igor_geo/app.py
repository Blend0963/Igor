"""Le serveur aiohttp d'igor-geo : la garde d'entrée, les niveaux, les services."""
from __future__ import annotations

import hmac
import json
import logging
import time
from typing import Any

import voluptuous as vol
from aiohttp import web

from .core import Geo
from .registry import CURRENT_WHO, CURRENT_BASE, CURRENT_LEVEL, LEVELS, REGISTRY, Registry

_LOGGER = logging.getLogger("igor_geo")
MAX_BODY = 2 * 1024 * 1024
GEO = web.AppKey("geo", Geo)


class GeoError(Exception):
    """Une erreur à dire à la carte (en français), avec son statut HTTP."""

    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def who_of(request: web.Request) -> tuple[str, str]:
    """(qui, rôle) d'après l'en-tête du site : « device:<id>|<rôle> » ou « user:<nom>|<rôle> »."""
    raw = request.headers.get("X-Igor-Geo-Who", "")
    who, _, role = raw.partition("|")
    if not who or not role or len(raw) > 200:
        return "", ""
    return who, role


# Ce qui coûte un appel payant (HERE, Foursquare, TomTom, Overpass…) : au niveau
# « carte » (un invité), un plafond par personne et par heure, pour qu'il n'épuise pas les quotas de la maison.
PAID_ROUTES = {"/geo/place/more", "/geo/transit", "/geo/elevation", "/geo/trails", "/geo/places/near", "/geo/places/box",
               "/geo/boucles", "/geo/pistes", "/geo/stations", "/geo/station", "/geo/sommets", "/geo/marque/logo",
               "/geo/marque/cherche", "/geo/produit"}
GUEST_BUDGET = 300  # par heure


def _over_budget(geo: Geo, request: web.Request, level: str) -> bool:
    if level != "carte" or not (request.path.startswith(("/geo/call/", "/geo/sortie")) or request.path in PAID_ROUTES):
        return False
    who = request.headers.get("X-Igor-Geo-Who", "")[:200] or "?"
    now = time.monotonic()
    book = geo.store.setdefault("guest_budget", {})
    if len(book) > 1000:  # les vieilles fenêtres s'en vont
        for k in [k for k, (t0, _) in book.items() if now - t0 > 3600]:
            book.pop(k, None)
    t0, n = book.get(who, (now, 0))
    if now - t0 > 3600:
        t0, n = now, 0
    book[who] = (t0, n + 1)
    return n + 1 > GUEST_BUDGET


@web.middleware
async def guard(request: web.Request, handler):
    """Seul le site parle à igor-geo : sans le secret partagé, rien n'existe (404)."""
    geo: Geo = request.app[GEO]
    given = request.headers.get("X-Igor-Geo-Key", "")
    if not hmac.compare_digest(given.encode(), geo.shared_secret.encode()):
        raise web.HTTPNotFound()
    level = request.headers.get("X-Igor-Geo-Level", "")
    if level not in LEVELS:
        raise web.HTTPForbidden()
    if _over_budget(geo, request, level):
        return web.json_response({"error": "trop de demandes pour la carte : réessayez dans une heure"}, status=429)
    token = CURRENT_LEVEL.set(level)
    base = CURRENT_BASE.set(request.headers.get("X-Igor-Geo-Base", "")[:300])
    who = CURRENT_WHO.set(request.headers.get("X-Igor-Geo-Who", "")[:200])
    try:
        return await handler(request)
    except GeoError as e:
        return web.json_response({"error": str(e)}, status=e.status)
    finally:
        CURRENT_WHO.reset(who)
        CURRENT_BASE.reset(base)
        CURRENT_LEVEL.reset(token)


def _level_ok(request: web.Request, needed: str) -> bool:
    return LEVELS.get(request.headers.get("X-Igor-Geo-Level", ""), 0) >= LEVELS[needed]


def _wrap(geo: Geo, route) -> Any:
    async def h(request: web.Request):
        if not _level_ok(request, route.level):
            raise web.HTTPForbidden()
        return await route.handler(geo, request)
    return h


def build_app(geo: Geo, *, start_loops: bool = True, registry: Registry | None = None) -> web.Application:
    from . import areas  # noqa: F401 — chaque partie s'inscrit dans REGISTRY

    regs = [REGISTRY] + ([registry] if registry is not None else [])
    app = web.Application(middlewares=[guard], client_max_size=MAX_BODY)
    app[GEO] = geo
    calls = {}
    for reg in regs:
        calls.update(reg.calls)
        for r in reg.routes:
            app.router.add_route(r.method, r.path, _wrap(geo, r))

    async def call(request: web.Request):
        body = await request.read()  # d'abord : un corps trop gros est refusé (413) quoi qu'on demande
        c = calls.get(request.match_info["name"])
        if c is None:
            raise web.HTTPNotFound()
        if not _level_ok(request, c.level):
            raise web.HTTPForbidden()
        try:
            data = json.loads(body.decode("utf-8") or "{}")
            if not isinstance(data, dict):
                raise ValueError
            data = c.schema(data)
        except (ValueError, UnicodeDecodeError):
            return web.json_response({"error": "requête illisible"}, status=400)
        except vol.Invalid as e:
            return web.json_response({"error": f"requête refusée : {e}"[:300]}, status=400)
        try:
            out = await c.handler(geo, data)
        except GeoError as e:
            return web.json_response({"error": str(e)}, status=e.status)
        except web.HTTPException:
            raise
        except Exception:  # noqa: BLE001 — le détail reste dans le journal, pas dans la réponse
            _LOGGER.exception("service %s", c.name)
            return web.json_response({"error": "le service n'a pas abouti"}, status=502)
        return web.json_response(out if out is not None else {})

    app.router.add_post("/geo/call/{name}", call)

    async def started(app_: web.Application) -> None:
        await geo.start()
        if start_loops:
            for reg in regs:
                for fn in reg.loops:
                    geo.loop(fn(geo))

    async def cleaned(app_: web.Application) -> None:
        await geo.stop()

    app.on_startup.append(started)
    app.on_cleanup.append(cleaned)
    return app

"""L'essai des clés de la carte, pour l'écran « Les API d'Igor » (croquis 146).

Niveau « site » seulement : le site le demande pour le téléphone administrateur de son propriétaire.
Un appel gratuit et petit par clé réglée, en parallèle, 8 s chacun. La réponse ne dit que des mots fermés
(« OK », « clé refusée (401) », « quota dépassé (429) », « HTTP n », « délai dépassé », « injoignable ») :
jamais une clé, une adresse, ni le texte d'un fournisseur."""
from __future__ import annotations

import asyncio
import base64
import time

import aiohttp
from aiohttp import web

import car as C
import extras as X

from ..registry import REGISTRY
from .relais import METEOFRANCE_VIGILANCE_URL
from .routes import site_origin

TIMEOUT_S = 8
PARIS = (48.8566, 2.3522)
MAPBOX_STYLE_URL = "https://api.mapbox.com/styles/v1/mapbox/streets-v12"
HERE_REVGEO_URL = "https://revgeocode.search.hereapi.com/v1/revgeocode"
APIS = ("mapbox", "tomtom", "here", "foursquare", "prim", "sncf", "meteofrance", "nextcloud")


def _mot(status: int) -> str:
    if status == 200:
        return "OK"
    if status in (401, 403):
        return f"clé refusée ({status})"
    if status == 429:
        return "quota dépassé (429)"
    return f"HTTP {status}"


def _demandes(geo) -> dict[str, tuple[str, dict, dict] | None]:
    """Pour chaque API : (adresse, paramètres, en-têtes) de l'essai, ou None si sa clé n'est pas réglée."""
    lat, lon = PARIS
    out: dict[str, tuple[str, dict, dict] | None] = {a: None for a in APIS}
    secret = geo.opt("mapbox_token")
    token = secret or geo.mapbox_public_token()
    if token:
        origin = "" if secret else site_origin()
        out["mapbox"] = (MAPBOX_STYLE_URL, {"access_token": token}, {"Referer": origin + "/"} if origin else {})
    if geo.opt("traffic_key"):
        out["tomtom"] = (C.TOMTOM_REVERSE.format(lat=lat, lon=lon), {"key": geo.opt("traffic_key")}, {})
    if geo.opt("here_key"):
        out["here"] = (HERE_REVGEO_URL, {"at": f"{lat},{lon}", "limit": "1", "apikey": geo.opt("here_key")}, {})
    if geo.opt("foursquare_key"):
        url, _p, headers = X.fsq_request(geo.opt("foursquare_key"), lat, lon, "café")
        out["foursquare"] = (url, {"ll": f"{lat:.4f},{lon:.4f}", "limit": "1"}, headers)
    if geo.opt("prim_key"):
        out["prim"] = (X.PRIM_BASE + "/coverage", {}, {"apikey": geo.opt("prim_key"), "Accept": "application/json"})
    if geo.opt("sncf_key"):
        tok = base64.b64encode((geo.opt("sncf_key") + ":").encode()).decode()
        out["sncf"] = (X.SNCF_BASE, {}, {"Authorization": f"Basic {tok}", "Accept": "application/json"})
    if geo.opt("meteofrance_key"):
        out["meteofrance"] = (METEOFRANCE_VIGILANCE_URL, {}, {"apikey": geo.opt("meteofrance_key"), "Accept": "application/json"})
    return out


async def _essai(geo, demande) -> dict:
    url, params, headers = demande
    t0 = time.monotonic()
    try:
        async with geo.session().get(url, params=params, headers=headers or None, allow_redirects=False,
                                     timeout=aiohttp.ClientTimeout(total=TIMEOUT_S)) as r:
            status = r.status
    except asyncio.TimeoutError:
        return {"present": True, "ok": False, "ms": None, "detail": "délai dépassé"}
    except (aiohttp.ClientError, ValueError, OSError):
        return {"present": True, "ok": False, "ms": None, "detail": "injoignable"}
    return {"present": True, "ok": status == 200, "ms": int((time.monotonic() - t0) * 1000), "detail": _mot(status)}


@REGISTRY.route("GET", "/geo/internal/keys/test", level="site")
async def keys_test(geo, request):
    demandes = _demandes(geo)
    noms = [n for n, d in demandes.items() if d is not None]
    resultats = await asyncio.gather(*(_essai(geo, demandes[n]) for n in noms))
    apis: dict[str, dict] = {n: {"present": False, "ok": None, "ms": None, "detail": "absente"} for n in APIS}
    apis.update(dict(zip(noms, resultats)))
    if geo.opt("nextcloud_url") and geo.opt("nextcloud_user") and geo.opt("nextcloud_password"):
        apis["nextcloud"] = {"present": True, "ok": None, "ms": None, "detail": "non essayé"}
    return web.json_response({"ok": True, "apis": apis}, headers={"Cache-Control": "no-store"})

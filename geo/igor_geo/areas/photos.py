"""Les souvenirs : les photos de Nextcloud qui ont un lieu, sur la carte (reprise de
`_nc_settings`, `_souvenirs_db`, `_async_souvenirs_loop`, `_souvenirs_round` et
`_register_souvenirs` de l'intégration). Niveau « tout » : ce sont les photos de
la maison. Le mot de passe d'application de Nextcloud reste ici ; seules les
adresses de ce Nextcloud-là sont jointes, sans suivre de redirection."""
from __future__ import annotations

import asyncio
import base64
import logging
from urllib.parse import quote

import aiohttp
from aiohttp import web

import souvenirs as SV

from ..registry import REGISTRY
from . import relais

_LOGGER = logging.getLogger("igor_geo.souvenirs")
NET_ERRORS = (aiohttp.ClientError, asyncio.TimeoutError, ValueError)
SEARCH_CAP = 64 * relais.MB   # la liste de toutes les photos (quelques centaines d'octets chacune)
THUMB_CAP = 8 * relais.MB     # une vignette (1600 px au plus)
DAV_PREFIX = "/remote.php/dav/files/"


def nc_settings(geo) -> tuple[str, str, str, str] | None:
    url, user, pw = geo.opt("nextcloud_url").rstrip("/"), geo.opt("nextcloud_user"), geo.opt("nextcloud_password")
    if not (url.startswith("https://") and user and pw and relais.nextcloud_host(url)):
        return None
    return url, user, pw, geo.opt("nextcloud_photos") or "Photos"


def souvenirs_db(geo) -> SV.SouvenirsDB:
    db = geo.store.get("souvenirs_db")
    if db is None:
        db = geo.store["souvenirs_db"] = SV.SouvenirsDB(geo.path("souvenirs.sqlite"))
    return db


async def _nc(geo, nc, method: str, url: str, *, cap: int, timeout: float, **kw) -> tuple[int, dict, bytes]:
    """Une demande à ce Nextcloud-là, avec son mot de passe d'application (en-tête Basic,
    fait ici : aiohttp.BasicAuth est déprécié après la 3.9)."""
    _base, user, pw, _f = nc
    tok = base64.b64encode(f"{user}:{pw}".encode()).decode()
    headers = {**(kw.pop("headers", None) or {}), "Authorization": f"Basic {tok}"}
    return await relais.fetch(geo, method, url, cap=cap, timeout=timeout, extra_host=relais.nextcloud_host(nc[0]),
                              headers=headers, **kw)


async def souvenirs_round(geo, nc: tuple[str, str, str, str]) -> None:
    """Une ronde : la liste des photos (une recherche WebDAV) ; le lieu et la date lus par
    Nextcloud gardés tels quels ; une photo qu'il n'a pas lue : ses 128 premiers Ko
    demandés et son EXIF lu, 300 au plus par ronde, une pause entre chaque."""
    url, user, _pw, folder = nc
    db = await asyncio.to_thread(souvenirs_db, geo)
    status, _h, body = await _nc(geo, nc, "SEARCH", f"{url}/remote.php/dav/", cap=SEARCH_CAP, timeout=300,
                                 data=SV.search_body(user, folder).encode(), headers={"Content-Type": "text/xml"})
    if status not in (200, 207):
        _LOGGER.warning("Souvenirs : Nextcloud a répondu %s à la recherche des photos", status)
        geo.diag("nextcloud", False, f"recherche des photos : HTTP {status} {relais.short(body)}")
        return
    rows = await asyncio.to_thread(SV.parse_search, body.decode("utf-8", "replace"))
    geo.diag("nextcloud", True, f"{len(rows)} photo(s) dans « {folder} », dont {sum(1 for x in rows if x['gps'])} déjà placée(s) par Nextcloud")
    known = await asyncio.to_thread(db.known)
    todo = []
    for row in rows:
        old = known.get(row["path"])
        if old and old[0] == row["mtime"] and (old[1] or row["gps"] is None and row["type"] != "image/jpeg"):
            continue
        if row["gps"] is not None or row["type"] != "image/jpeg":
            await asyncio.to_thread(db.put, row["path"], row["id"], row["mtime"], row["gps"], row["taken"], True)
        elif row["path"].startswith(DAV_PREFIX) and "/../" not in row["path"]:
            todo.append(row)  # un chemin étrange (autre hôte, remontée) n'est jamais demandé
    await asyncio.to_thread(db.drop_missing, {r["path"] for r in rows})
    for row in todo[:300]:
        try:
            st, _h, data = await _nc(geo, nc, "GET", url + quote(row["path"]), cap=SV.EXIF_BYTES, truncate=True, timeout=30,
                                     headers={"Range": f"bytes=0-{SV.EXIF_BYTES - 1}"})
        except NET_ERRORS:
            continue
        if st not in (200, 206):
            continue
        gps, taken = SV.exif_gps(data)
        await asyncio.to_thread(db.put, row["path"], row["id"], row["mtime"], gps, taken, True)
        await asyncio.sleep(1.5)


@REGISTRY.loop
async def souvenirs_loop(geo) -> None:
    """Toutes les 6 heures (10 minutes tant que Nextcloud n'est pas réglé)."""
    await asyncio.sleep(180)
    while True:
        nc = nc_settings(geo)
        if nc:
            try:
                await souvenirs_round(geo, nc)
            except asyncio.CancelledError:
                raise
            except Exception as err:  # noqa: BLE001 — la ronde suivante
                _LOGGER.debug("Souvenirs : %s", err)
                geo.diag("nextcloud", False, f"{type(err).__name__} {err}")
        await asyncio.sleep(6 * 3600 if nc else 600)


@REGISTRY.route("GET", "/geo/souvenirs", level="tout")
async def souvenirs(geo, request):
    if not nc_settings(geo):
        return web.json_response({"ok": True, "enabled": False, "photos": []})
    try:
        w, s_, e, n = (float(x) for x in str(request.query.get("bbox") or "").split(","))
    except ValueError:
        return web.json_response({"ok": False, "error": "bbox=w,s,e,n"}, status=400)

    def read() -> tuple[list, dict]:
        db = souvenirs_db(geo)
        return db.in_box(w, s_, e, n), db.counts()
    photos, counts = await asyncio.to_thread(read)
    return web.json_response({"ok": True, "enabled": True, "photos": photos, "total": counts["photos"], "placed": counts["placed"], "to_read": counts["to_read"]})


@REGISTRY.route("GET", "/geo/souvenirs/thumb", level="tout")
async def souvenir_thumb(geo, request):
    """L'aperçu d'une photo, fait par Nextcloud : seulement pour une photo placée de
    l'index, seulement une image, plafonnée."""
    nc = nc_settings(geo)
    try:
        fid, size = int(request.query.get("id", "")), max(64, min(1600, int(request.query.get("s", "256"))))
    except ValueError:
        return web.Response(status=400)
    if not nc:
        return web.Response(status=404)
    if not await asyncio.to_thread(lambda: souvenirs_db(geo).has(fid)):
        return web.Response(status=404)
    try:
        status, headers, body = await _nc(geo, nc, "GET", f"{nc[0]}/index.php/core/preview", cap=THUMB_CAP, timeout=20,
                                          params={"fileId": str(fid), "x": str(size), "y": str(size), "a": "1"})
    except relais.TooLarge:
        return web.Response(status=502)
    except (aiohttp.ClientError, asyncio.TimeoutError):
        return web.Response(status=504)
    ctype = str(headers.get("Content-Type") or headers.get("content-type") or "image/jpeg").split(";")[0].strip().lower()
    if status != 200 or not ctype.startswith("image/") or ctype == "image/svg+xml":
        return web.Response(status=502)
    return web.Response(body=body, content_type=ctype, headers={"Cache-Control": "private, max-age=86400"})


"""Le relief de la page Sport du mur (croquis 193 et 194) et de la montagne d'Igor Sport au téléphone (croquis 207).

  GET /geo/relief?t=z/x/y  → {ok, alt} : les altitudes d'UN carreau (256 × 256 entiers de 16 bits en base64, en mètres,
                             du nord au sud), zoom 4 à 13 (400 sinon) ; 502 « relief injoignable ».

Niveau « carte » : le cœur d'Igor (site/montre-relief.ts) et un appareil appairé qui a droit à la carte le demandent. Ils
ne donnent que le numéro d'un carreau : ni le tracé, ni la séance, ni la personne ; et seul ce numéro sort de la maison, vers
la source publique (igor_geo/relief.py).
Un carreau ne change pas : il est gardé sans limite de durée, CARREAUX_MAX au plus (les plus anciens partent). Une panne
n'est pas gardée. Le diagnostic ne dit jamais quel carreau.
"""
from __future__ import annotations

import asyncio
import base64
import sqlite3
import threading
import time
import zlib

import aiohttp
from aiohttp import web

from ..registry import REGISTRY
from .. import relief as RL
from . import relais
from .lieux import _tile

CARREAUX_MAX = 1200  # environ 90 Mo au plus
PNG_MAX = 512 * 1024
NET = (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, ValueError)


class ReliefDB:
    def __init__(self, path) -> None:
        self.path = path
        self.lock = threading.Lock()
        with self._db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS carreaux (t TEXT PRIMARY KEY, at REAL, alt BLOB)")

    def _db(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=30)

    def lire(self, t: str) -> bytes | None:
        with self._db() as db:
            r = db.execute("SELECT alt FROM carreaux WHERE t=?", (t,)).fetchone()
        return zlib.decompress(r[0]) if r else None

    def garder(self, t: str, alt: bytes) -> None:
        with self.lock, self._db() as db:
            db.execute("INSERT OR REPLACE INTO carreaux(t, at, alt) VALUES (?, ?, ?)", (t, time.time(), sqlite3.Binary(zlib.compress(alt))))
            db.execute("DELETE FROM carreaux WHERE t NOT IN (SELECT t FROM carreaux ORDER BY at DESC, rowid DESC LIMIT ?)", (CARREAUX_MAX,))


def _ouvrir(geo) -> ReliefDB:
    return ReliefDB(geo.path("relief.sqlite"))


async def _carreau(geo, z: int, x: int, y: int) -> bytes | None:
    """Les altitudes d'un carreau, gardées ou demandées ; None si la source ne répond pas."""
    if "relief_verrou" not in geo.store:
        geo.store["relief_verrou"] = asyncio.Semaphore(4)
        geo.store["relief_en_vol"] = {}
    en_vol, t = geo.store["relief_en_vol"], f"{z}/{x}/{y}"

    async def travail() -> bytes | None:
        async with geo.store["relief_verrou"]:
            db = geo.store.get("relief_db")
            if db is None:
                db = geo.store["relief_db"] = await asyncio.to_thread(_ouvrir, geo)
            alt = await asyncio.to_thread(db.lire, t)
            if alt is not None:
                return alt
            try:
                status, _h, body = await relais.fetch(geo, "GET", RL.adresse(z, x, y), cap=PNG_MAX, timeout=8, extra_host=RL.HOTE)
                if status != 200:
                    raise ValueError(f"réponse {status}")
                alt = await asyncio.to_thread(RL.decoder, body)
            except NET as e:
                geo.diag("relief", False, type(e).__name__)
                return None
            geo.diag("relief", True)
            await asyncio.to_thread(db.garder, t, alt)
            return alt

    # Un même carreau demandé deux fois en même temps ne part qu'une fois.
    if t not in en_vol:
        en_vol[t] = asyncio.ensure_future(travail())
        en_vol[t].add_done_callback(lambda _f: en_vol.pop(t, None))
    return await asyncio.shield(en_vol[t])


@REGISTRY.route("GET", "/geo/relief", level="carte")
async def relief(geo, request):
    t = _tile(request)
    if t is None or not RL.ZOOM_MIN <= t[0] <= RL.ZOOM_MAX:
        return web.json_response({"ok": False, "error": "t=z/x/y"}, status=400)
    alt = await _carreau(geo, *t)
    if alt is None:
        return web.json_response({"ok": False, "error": "relief injoignable"}, status=502)
    return web.json_response({"ok": True, "alt": base64.b64encode(alt).decode("ascii")})

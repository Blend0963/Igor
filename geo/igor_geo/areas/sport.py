"""Igor Sport (croquis 148, 19 décembre 2026) : ce que la carte Sport demande à igor-geo.

Niveau « carte » (comptées dans le budget horaire d'un invité, `app.py`) :

  GET /geo/pistes?t=10/x/y        → {ok, geojson | null, pending?} : pistes de ski (couleur de leur difficulté)
                                    et remontées d'un carré de zoom 10, d'OSM par Overpass, gardées 60 jours
                                    (un carré vide 30). La carte n'attend jamais Overpass : un carré inconnu part
                                    en fond (2 à la fois), la réponse dit `pending` avec la vieille copie s'il y en a.
  GET /geo/sommets?bbox=w,s,e,n   → {ok, lieux: [{id, sorte: sommet|col|refuge, nom, alt, lat, lon}] ≤ 200, pending?}
                                    (boîte de 0,5° au plus ; cases de 0,25° gardées 60 jours ; même attente en fond)
  GET /geo/marque/logo?nom=       → image/png (256 px), sinon 404 `inconnu` : Wikidata (recherche du nom, propriété
                                    P154) puis la vignette de Wikimedia Commons ; gardé 90 jours, un nom sans logo 7.
  GET /geo/marque/cherche?q=      → {ok, marques: [{nom, qid, description}] ≤ 8} : la recherche de Wikidata (casier,
                                    croquis 149 E), gardée 60 jours.
  GET /geo/produit?code=          → {ok, produit: {nom, marque} | null, source?} : le code-barres (clé vérifiée) chez
                                    Open Products Facts, puis UPCitemdb (essai sans clé, 100 par jour) ; gardé 60 jours,
                                    un code inconnu 30.

Rien n'est journalisé d'une position ni d'un nom de marque.
"""
from __future__ import annotations

import asyncio
import gzip
import json
import sqlite3
import threading
import time
from typing import Any

import aiohttp
from aiohttp import web

import places as P
import trails as T

from ..registry import REGISTRY
from .. import sport as SP
from . import relais
from .lieux import _tile

GARDE_S = 60 * 86400
GARDE_VIDE_S = 30 * 86400
LOGO_GARDE_S = 90 * 86400
LOGO_ABSENT_S = 7 * 86400
LOGO_MAX = 512 * 1024
EN_VOL_MAX = 32
NET = (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge, ValueError)
PNG = b"\x89PNG\r\n\x1a\n"


def _ok(d: dict, status: int = 200) -> web.Response:
    return web.json_response(d, status=status)


class SportDB:
    def __init__(self, path) -> None:
        self.path = path
        self.lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(
                "PRAGMA journal_mode=WAL;"
                "CREATE TABLE IF NOT EXISTS tuiles (sorte TEXT, cle TEXT, at REAL, n INTEGER, data BLOB, PRIMARY KEY (sorte, cle));"
                "CREATE TABLE IF NOT EXISTS logos (nom TEXT PRIMARY KEY, at REAL, png BLOB);"
            )

    def _db(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=30)

    def lire(self, sorte: str, cle: str, now: float, perime: bool = False) -> Any:
        with self._db() as db:
            r = db.execute("SELECT at, n, data FROM tuiles WHERE sorte=? AND cle=?", (sorte, cle)).fetchone()
        if not r or (not perime and now - r[0] > (GARDE_S if r[1] else GARDE_VIDE_S)):
            return None
        return json.loads(gzip.decompress(r[2]))

    def garder(self, sorte: str, cle: str, n: int, val: Any, now: float) -> None:
        with self.lock, self._db() as db:
            db.execute("INSERT OR REPLACE INTO tuiles(sorte, cle, at, n, data) VALUES (?, ?, ?, ?, ?)",
                       (sorte, cle, now, n, sqlite3.Binary(gzip.compress(json.dumps(val, separators=(",", ":")).encode()))))

    def logo(self, nom: str, now: float) -> bytes | None | bool:
        """Les octets ; b"" pour « pas de logo » encore valable ; None si inconnu ou périmé."""
        with self._db() as db:
            r = db.execute("SELECT at, png FROM logos WHERE nom=?", (nom,)).fetchone()
        if not r or now - r[0] > (LOGO_GARDE_S if r[1] else LOGO_ABSENT_S):
            return None
        return bytes(r[1] or b"")

    def garder_logo(self, nom: str, png: bytes, now: float) -> None:
        with self.lock, self._db() as db:
            db.execute("INSERT OR REPLACE INTO logos(nom, at, png) VALUES (?, ?, ?)", (nom, now, sqlite3.Binary(png)))


def _db(geo) -> SportDB:
    db = geo.store.get("sport_db")
    if db is None:
        db = geo.store["sport_db"] = SportDB(geo.path("sport.sqlite"))
    return db


async def _overpass(geo, requete: str) -> Any:
    for url in P.OVERPASS:
        try:
            status, _h, body = await relais.fetch(geo, "POST", url, data={"data": requete}, cap=relais.OVERPASS_CAP, timeout=150)
        except NET:
            continue
        if status == 200:
            data = await asyncio.to_thread(json.loads, body)
            if isinstance(data, dict) and "runtime error" not in str(data.get("remark") or ""):
                return data
    geo.diag("sport", False, "Overpass injoignable")
    return None


def _lancer(geo, cle: str, travail) -> None:
    """Un remplissage en fond, une fois par clé, deux à la fois ; la carte redemande."""
    en_vol = geo.store.setdefault("sport_en_vol", {})
    if cle in en_vol or len(en_vol) >= EN_VOL_MAX:
        return
    sem = geo.store.setdefault("sport_sem", asyncio.Semaphore(2))

    async def run() -> None:
        try:
            async with sem:
                await travail()
        except Exception:  # noqa: BLE001 — un carré raté sera redemandé
            geo.diag("sport", False, "remplissage raté")
        finally:
            en_vol.pop(cle, None)
    en_vol[cle] = asyncio.get_running_loop().create_task(run())


@REGISTRY.route("GET", "/geo/pistes", level="carte")
async def pistes(geo, request):
    t = _tile(request)
    if t is None or t[0] != 10:
        return _ok({"ok": False, "error": "t=10/x/y"}, 400)
    cle = "/".join(map(str, t))
    db = await asyncio.to_thread(_db, geo)
    got = await asyncio.to_thread(db.lire, "pistes", cle, P.now())
    if got is not None:
        return _ok({"ok": True, "geojson": got})

    async def remplir() -> None:
        data = await _overpass(geo, SP.requete_pistes(T.tile_bbox(*t)))
        if data is not None:
            feats = await asyncio.to_thread(SP.parse_pistes, data.get("elements") or [])
            await asyncio.to_thread(db.garder, "pistes", cle, len(feats), SP.geojson_pistes(feats), P.now())
    _lancer(geo, "pistes:" + cle, remplir)
    vieux = await asyncio.to_thread(db.lire, "pistes", cle, P.now(), True)
    return _ok({"ok": vieux is not None, "pending": True, "geojson": vieux})


@REGISTRY.route("GET", "/geo/sommets", level="carte")
async def sommets(geo, request):
    b = SP.lire_boite(request.query.get("bbox", ""))
    if b is None:
        return _ok({"ok": False, "error": "bbox=w,s,e,n (0,5° au plus)"}, 400)
    db = await asyncio.to_thread(_db, geo)
    lieux: list[dict] = []
    attente = False
    for cle in SP.cases(b):
        got = await asyncio.to_thread(db.lire, "sommets", cle, P.now())
        if got is None:
            attente = True

            async def remplir(cle=cle) -> None:
                data = await _overpass(geo, SP.requete_sommets(SP.boite_de_case(cle)))
                if data is not None:
                    s = await asyncio.to_thread(SP.parse_sommets, data.get("elements") or [])
                    await asyncio.to_thread(db.garder, "sommets", cle, len(s), s, P.now())
            _lancer(geo, "sommets:" + cle, remplir)
            got = await asyncio.to_thread(db.lire, "sommets", cle, P.now(), True)
        lieux.extend(got or [])
    out = {"ok": True, "lieux": SP.trier_sommets(lieux, b)}
    if attente:
        out["pending"] = True
    return _ok(out)


async def _json(geo, url: str, params: dict) -> Any:
    status, _h, body = await relais.fetch(geo, "GET", url, params=params, cap=relais.SMALL, timeout=8,
                                          headers={"User-Agent": "igor-geo (carte personnelle)"})
    return json.loads(body) if status == 200 else None


async def _chercher_logo(geo, nom: str) -> bytes:
    wd = f"https://{relais.WIKIDATA_HOST}/w/api.php"
    r = await _json(geo, wd, {"action": "wbsearchentities", "search": nom, "language": "fr", "uselang": "fr",
                              "type": "item", "limit": "5", "format": "json"})
    ids = [str(x.get("id")) for x in (r or {}).get("search", []) if isinstance(x, dict) and str(x.get("id", "")).startswith("Q")][:5]
    if not ids:
        return b""
    ents = await _json(geo, wd, {"action": "wbgetentities", "ids": "|".join(ids), "props": "claims", "format": "json"})
    choix = SP.fichier_logo(ents, ids)
    if not choix:
        return b""
    info = await _json(geo, relais.COMMONS_API_URL, {"action": "query", "titles": f"File:{choix[1]}", "prop": "imageinfo",
                                                    "iiprop": "url", "iiurlwidth": "256", "format": "json"})
    url = SP.vignette(info)
    if not url:
        return b""
    status, _h, body = await relais.fetch(geo, "GET", url, cap=LOGO_MAX, timeout=8, extra_host=SP.UPLOAD_HOST, headers={"User-Agent": "igor-geo (carte personnelle)"})
    return body if status == 200 and body.startswith(PNG) else b""


@REGISTRY.route("GET", "/geo/marque/logo", level="carte")
async def marque_logo(geo, request):
    nom = SP.nom_marque(request.query.get("nom", ""))
    if nom is None:
        return _ok({"ok": False, "error": "nom"}, 400)
    db = await asyncio.to_thread(_db, geo)
    png = await asyncio.to_thread(db.logo, nom, P.now())
    if png is None:
        try:
            png = await _chercher_logo(geo, nom)
        except NET:
            geo.diag("logos", False, "Wikidata ou Commons injoignable")
            return _ok({"ok": False, "error": "indisponible"}, 503)
        await asyncio.to_thread(db.garder_logo, nom, png, P.now())
    if not png:
        return _ok({"ok": False, "error": "inconnu"}, 404)
    return web.Response(body=png, content_type="image/png", headers={"Cache-Control": "private, max-age=86400"})


@REGISTRY.route("GET", "/geo/marque/cherche", level="carte")
async def marque_cherche(geo, request):
    q = SP.nom_marque(request.query.get("q", ""))
    if q is None:
        return _ok({"ok": False, "error": "q"}, 400)
    db = await asyncio.to_thread(_db, geo)
    l = await asyncio.to_thread(db.lire, "marques", q, P.now())
    if l is None:
        try:
            r = await _json(geo, f"https://{relais.WIKIDATA_HOST}/w/api.php", {
                "action": "wbsearchentities", "search": q, "language": "fr", "uselang": "fr", "type": "item",
                "limit": "12", "format": "json"})
        except NET:
            geo.diag("marques", False, "Wikidata injoignable")
            return _ok({"ok": False, "error": "indisponible"}, 503)
        l = SP.marques(r)
        await asyncio.to_thread(db.garder, "marques", q, len(l), l, P.now())
    return _ok({"ok": True, "marques": l})


@REGISTRY.route("GET", "/geo/produit", level="carte")
async def produit(geo, request):
    code = SP.code_barre(request.query.get("code", ""))
    if code is None:
        return _ok({"ok": False, "error": "code"}, 400)
    db = await asyncio.to_thread(_db, geo)
    lu = await asyncio.to_thread(db.lire, "produit", code, P.now())
    if lu is None:
        p, source = None, None
        try:
            p = SP.produit_opf(await _json(geo, relais.OPEN_PRODUCTS_URL + code + ".json", {}))
            source = "openproductsfacts" if p else None
            repondu = True
            if p is None:
                # L'essai d'UPCitemdb compte 100 demandes par jour : un refus (429) n'est pas « inconnu », rien n'est gardé.
                status, _h, body = await relais.fetch(geo, "GET", relais.UPCITEMDB_URL, params={"upc": code}, cap=relais.SMALL,
                                                      timeout=8, headers={"User-Agent": "igor-geo (carte personnelle)"})
                repondu = status in (200, 404)
                p = SP.produit_upc(json.loads(body)) if status == 200 else None
                source = "upcitemdb" if p else None
        except NET:
            geo.diag("produits", False, "Open Products Facts ou UPCitemdb injoignable")
            return _ok({"ok": False, "error": "indisponible"}, 503)
        lu = {"produit": p, "source": source}
        if repondu:
            await asyncio.to_thread(db.garder, "produit", code, 1 if p else 0, lu, P.now())
    out = {"ok": True, "produit": lu.get("produit")}
    if lu.get("source"):
        out["source"] = lu["source"]
    return _ok(out)

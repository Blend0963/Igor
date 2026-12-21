"""Les tuiles d'Igor Sport (conception « carte Igor Sport façon jeu » du 20 décembre 2026, croquis 156) : fabriquées
chaque nuit depuis l'Overpass de la maison (réglage `OVERPASS_LOCAL`), puis servies.

Dossier `<données>/sport/` : `sport.mbtiles` (couches `departs` et `traces`), `index.db` (les parcours et leurs
points, pour « courses faites » du site), `etat.json`. Une fabrication ne remplace l'ancienne qu'entière : une case
d'extraction en panne ou une commande en échec, et l'on garde celle d'hier (l'erreur est notée dans l'état).
Seulement des données publiques d'OpenStreetMap : jamais une séance ni une position de quelqu'un.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import logging
import math
import os
import sqlite3
import time
from pathlib import Path
from typing import Any

import voluptuous as vol
from aiohttp import web

from .. import sport_tuiles as ST
from ..registry import REGISTRY
from . import relais
from .sorties import NET

_LOGGER = logging.getLogger(__name__)

BOITE = ST.FRANCE
PAUSE_S = 1.0           # entre deux cases : l'Overpass de la maison n'est pas pressé
CAP_CASE = 512 * relais.MB
DELAI_CASE = 900.0
DELAI_COMMANDE = 3 * 3600.0
ZOOM_MAX = 14
PROCHES_MAX = 50
HEURE = (3, 30)         # chaque nuit, heure de la machine


def dossier(geo) -> Path:
    d = geo.data_dir / "sport"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _etat_vide() -> dict:
    return {"fabrique": None, "base_osm": None, "parcours": 0, "pays": ["france"], "erreur": None}


def lire_etat(geo) -> dict:
    try:
        e = json.loads((dossier(geo) / "etat.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _etat_vide()
    if not isinstance(e, dict):
        return _etat_vide()
    return {**_etat_vide(), **{k: e.get(k) for k in _etat_vide() if k in e}}


def _ecrit_etat(geo, e: dict) -> dict:
    p = dossier(geo) / "etat.json"
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(e, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)
    return e


async def _overpass(geo, url: str, requete: str, *, cap: int, timeout: float) -> dict:
    """La réponse de l'Overpass de la maison, ou ValueError (statut, page illisible)."""
    status, _h, body = await relais.fetch(geo, "POST", url, data={"data": requete}, cap=cap, timeout=timeout)
    if status != 200:
        raise ValueError(f"Overpass {status}")
    try:
        data = await asyncio.to_thread(json.loads, body)
    except ValueError:
        raise ValueError("réponse illisible") from None
    if not isinstance(data, dict):
        raise ValueError("réponse illisible")
    return data


def _ouvre_sorties(d: Path) -> None:
    """Remet à zéro les fichiers d'entrée de tippecanoe et index.db.neuf."""
    for nom in ("departs.geojsonl", "traces.geojsonl"):
        (d / nom).write_text("", encoding="utf-8")
    neuf = d / "index.db.neuf"
    if neuf.exists():
        neuf.unlink()
    db = sqlite3.connect(neuf)
    try:
        db.execute("CREATE TABLE parcours (id TEXT PRIMARY KEY, d TEXT, nom TEXT, km REAL, dp INTEGER, boucle INTEGER,"
                   " lat REAL, lon REAL, points TEXT)")
        db.execute("CREATE INDEX parcours_pos ON parcours (lat, lon)")
        db.commit()
    finally:
        db.close()


def _ecrit_sorties(d: Path, vus: dict[str, dict | None]) -> None:
    """Ajoute aux fichiers les parcours nouveaux de `vus`, puis n'en garde que l'identifiant (None) : la France entière
    ne tient jamais en mémoire, seulement les identifiants pour le dédoublonnage."""
    nouveaux = [(k, v) for k, v in vus.items() if v is not None]
    if not nouveaux:
        return
    with open(d / "departs.geojsonl", "a", encoding="utf-8") as fd, open(d / "traces.geojsonl", "a", encoding="utf-8") as ft:
        for _k, v in nouveaux:
            fd.write(json.dumps(v["depart"], ensure_ascii=False) + "\n")
            if v["trace"]:
                ft.write(json.dumps(v["trace"], ensure_ascii=False) + "\n")
    db = sqlite3.connect(d / "index.db.neuf")
    try:
        rows = []
        for _k, v in nouveaux:
            p = v["depart"]["properties"]
            lon, lat = v["depart"]["geometry"]["coordinates"]
            rows.append((p["id"], p["d"], p["nom"], p["km"], p.get("dp"), p["boucle"], lat, lon,
                         json.dumps([[round(a, 5), round(b, 5)] for a, b in v["points"]])))
        db.executemany("INSERT OR IGNORE INTO parcours VALUES (?,?,?,?,?,?,?,?,?)", rows)
        db.commit()
    finally:
        db.close()
    for k, _v in nouveaux:
        vus[k] = None


async def _lance(lancer, cmd: list[str]) -> None:
    proc = await lancer(*cmd, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
    try:
        _out, err = await asyncio.wait_for(proc.communicate(), DELAI_COMMANDE)
    except asyncio.TimeoutError:
        try:
            proc.kill()
        except (ProcessLookupError, AttributeError):
            pass
        raise RuntimeError(f"{cmd[0]} : délai dépassé") from None
    if proc.returncode != 0:
        raise RuntimeError(f"{cmd[0]} : code {proc.returncode} {relais.short(err or b'', 120)}".strip())


def _verrou(geo) -> asyncio.Lock:
    v = geo.store.get("sport_tuiles_verrou")
    if v is None:
        v = geo.store["sport_tuiles_verrou"] = asyncio.Lock()
    return v


async def fabriquer(geo, *, lancer=asyncio.create_subprocess_exec) -> dict:
    """Une fabrication (une seule à la fois) ; rend l'état. Rien sans Overpass de la maison ; rien de refait si la
    base d'OpenStreetMap n'a pas changé depuis la dernière fabrication."""
    async with _verrou(geo):
        return await _fabriquer(geo, lancer)


async def _fabriquer(geo, lancer) -> dict:
    etat = lire_etat(geo)
    url = relais.overpass_local()
    if not url:
        return etat
    d = dossier(geo)
    try:
        base = (await _overpass(geo, url, "[out:json];out;", cap=relais.MB, timeout=30)).get("osm3s", {}).get("timestamp_osm_base")
    except NET as e:
        geo.diag("sport_tuiles", False, f"base : {type(e).__name__}")
        return _ecrit_etat(geo, {**etat, "erreur": "Overpass de la maison injoignable"})
    if not isinstance(base, str) or not base or len(base) > 40:
        return _ecrit_etat(geo, {**etat, "erreur": "base d'OpenStreetMap illisible"})
    if base == etat["base_osm"] and (d / "sport.mbtiles").exists():
        return etat
    vus: dict[str, dict | None] = {}
    cases = ST.cases(BOITE)
    try:
        await asyncio.to_thread(_ouvre_sorties, d)
    except (OSError, sqlite3.Error) as e:
        geo.diag("sport_tuiles", False, str(e)[:160])
        return _ecrit_etat(geo, {**etat, "erreur": "fabrication en échec : l'ancienne est gardée"})
    for i, b in enumerate(cases):
        if i and PAUSE_S:
            await asyncio.sleep(PAUSE_S)
        try:
            data = await _overpass(geo, url, ST.requete_case(b), cap=CAP_CASE, timeout=DELAI_CASE)
        except NET as e:
            geo.diag("sport_tuiles", False, f"case {i + 1}/{len(cases)} : {type(e).__name__}")
            return _ecrit_etat(geo, {**etat, "erreur": f"case {i + 1} sur {len(cases)} en échec : l'ancienne fabrication est gardée"})
        for el in data.get("elements") or []:
            ST.ajoute(vus, el)
        del data
        try:
            await asyncio.to_thread(_ecrit_sorties, d, vus)
        except (OSError, sqlite3.Error) as e:
            geo.diag("sport_tuiles", False, str(e)[:160])
            return _ecrit_etat(geo, {**etat, "erreur": "fabrication en échec : l'ancienne est gardée"})
    try:
        for cmd in ST.commandes(d):
            await _lance(lancer, cmd)
        os.replace(d / "sport.mbtiles.neuf", d / "sport.mbtiles")
        os.replace(d / "index.db.neuf", d / "index.db")
    except (OSError, RuntimeError, sqlite3.Error) as e:
        _LOGGER.warning("Tuiles d'Igor Sport : %s", e)
        geo.diag("sport_tuiles", False, str(e)[:160])
        return _ecrit_etat(geo, {**etat, "erreur": "fabrication en échec : l'ancienne est gardée"})
    for nom in ("departs.mbtiles", "traces.mbtiles"):
        try:
            (d / nom).unlink()
        except OSError:
            pass
    geo.diag("sport_tuiles", True, f"{len(vus)} parcours")
    return _ecrit_etat(geo, {"fabrique": int(time.time() * 1000), "base_osm": base, "parcours": len(vus),
                             "pays": ["france"], "erreur": None})


def _avant_la_nuit(maintenant: dt.datetime) -> float:
    cible = maintenant.replace(hour=HEURE[0], minute=HEURE[1], second=0, microsecond=0)
    if cible <= maintenant:
        cible += dt.timedelta(days=1)
    return (cible - maintenant).total_seconds()


@REGISTRY.loop
async def sport_tuiles_loop(geo) -> None:
    """Chaque nuit à 3 h 30 (heure de la machine)."""
    while True:
        await asyncio.sleep(_avant_la_nuit(dt.datetime.now()))
        try:
            await fabriquer(geo)
        except asyncio.CancelledError:
            raise
        except Exception as err:  # noqa: BLE001 — la nuit suivante
            _LOGGER.warning("Tuiles d'Igor Sport : %s", err)
            geo.diag("sport_tuiles", False, type(err).__name__)


async def _en_fond(geo) -> None:
    try:
        await fabriquer(geo)
    except asyncio.CancelledError:
        raise
    except Exception as err:  # noqa: BLE001 — l'état garde la dernière fabrication
        _LOGGER.warning("Tuiles d'Igor Sport : %s", err)
        geo.diag("sport_tuiles", False, type(err).__name__)


@REGISTRY.call("sport_tuiles_fabriquer", vol.Schema({}), level="tout")
async def sport_tuiles_fabriquer(geo, data):
    """Lance une fabrication en fond (elle peut durer des heures) et rend l'état tout de suite ; `enCours` si une
    fabrication tourne déjà (aucune deuxième n'est lancée)."""
    t = geo.store.get("sport_tuiles_tache")
    if t is not None and not t.done():
        return {"ok": True, "lancee": False, "enCours": True, **lire_etat(geo)}
    geo.store["sport_tuiles_tache"] = asyncio.create_task(_en_fond(geo))
    return {"ok": True, "lancee": True, "enCours": True, **lire_etat(geo)}


def _lecture(chemin: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{chemin}?mode=ro", uri=True)


def _tuile(chemin: Path, z: int, x: int, y: int) -> bytes | None:
    if not chemin.exists():
        return None
    db = _lecture(chemin)
    try:
        row = db.execute("SELECT tile_data FROM tiles WHERE zoom_level=? AND tile_column=? AND tile_row=?",
                         (z, x, (1 << z) - 1 - y)).fetchone()
    finally:
        db.close()
    return bytes(row[0]) if row and row[0] else None


def _entier(v: str) -> int | None:
    return int(v) if v.isdigit() and len(v) <= 6 else None


@REGISTRY.route("GET", "/geo/sport/tuiles/etat", level="carte")
async def sport_tuiles_etat(geo, request):
    return web.json_response({"ok": True, **lire_etat(geo), "tuiles": (dossier(geo) / "sport.mbtiles").exists()})


@REGISTRY.route("GET", "/geo/sport/tuiles/{z}/{x}/{y}.pbf", level="carte")
async def sport_tuile(geo, request):
    z, x, y = (_entier(request.match_info.get(k, "")) for k in ("z", "x", "y"))
    if z is None or x is None or y is None or z > ZOOM_MAX or x >= (1 << z) or y >= (1 << z):
        return web.json_response({"ok": False, "error": "tuile hors bornes"}, status=400)
    try:
        data = await asyncio.to_thread(_tuile, dossier(geo) / "sport.mbtiles", z, x, y)
    except sqlite3.Error:
        data = None
    if not data:
        return web.Response(status=204)
    h = {"Content-Type": "application/x-protobuf", "Cache-Control": "public, max-age=86400"}
    if data[:2] == b"\x1f\x8b":
        h["Content-Encoding"] = "gzip"
    return web.Response(body=data, headers=h)


def _proches(chemin: Path, lat: float, lon: float, rayon_km: float) -> list[dict]:
    if not chemin.exists():
        return []
    dlat = rayon_km / 111.2
    dlon = rayon_km / (111.2 * max(0.1, math.cos(math.radians(lat))))
    db = _lecture(chemin)
    try:
        rows = db.execute("SELECT id, d, lat, lon, points FROM parcours WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?",
                          (lat - dlat, lat + dlat, lon - dlon, lon + dlon)).fetchall()
    finally:
        db.close()
    out = []
    for rid, d, a, b, pts in rows:
        km = 6371.0 * 2 * math.asin(math.sqrt(math.sin(math.radians(a - lat) / 2) ** 2 + math.cos(math.radians(lat))
                                              * math.cos(math.radians(a)) * math.sin(math.radians(b - lon) / 2) ** 2))
        if km <= rayon_km:
            out.append((km, {"id": rid, "d": d, "points": json.loads(pts or "[]")}))
    out.sort(key=lambda t: t[0])
    return [p for _km, p in out[:PROCHES_MAX]]


def _nombre(q, nom: str, lo: float, hi: float, defaut: float | None = None) -> float | None:
    v = q.get(nom)
    if v is None:
        return defaut
    try:
        x = float(v)
    except ValueError:
        return None
    return x if math.isfinite(x) and lo <= x <= hi else None


@REGISTRY.route("GET", "/geo/sport/proches", level="site")
async def sport_proches(geo, request):
    """Les parcours dont le départ est à moins de `rayon_km` (pour « courses faites » du site seulement)."""
    q = request.query
    lat, lon = _nombre(q, "lat", -90, 90), _nombre(q, "lon", -180, 180)
    rayon = _nombre(q, "rayon_km", 0.5, 5, 2.0)
    if lat is None or lon is None or rayon is None:
        return web.json_response({"ok": False, "error": "lat, lon, rayon_km (0,5 à 5)"}, status=400)
    try:
        parcours = await asyncio.to_thread(_proches, dossier(geo) / "index.db", lat, lon, rayon)
    except (sqlite3.Error, ValueError):
        parcours = []
    return web.json_response({"ok": True, "parcours": parcours})

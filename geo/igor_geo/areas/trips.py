"""Les trajets enregistrés par les appareils (téléphone sur le socle, autoradio).

Envoyés quand le réseau est là (file d'attente de l'appareil) : un trajet déjà
reçu répond « reçu » sans être gardé deux fois. Quand l'autoradio et le téléphone
ont enregistré le même trajet, la liste ne garde que celui de l'autoradio (plus
complet : les chiffres OBD)."""
from __future__ import annotations

import gzip
import hashlib
import json
import time
import math
import re
import sqlite3
import threading
import asyncio

from aiohttp import web

from ..app import GeoError, who_of
from ..registry import REGISTRY

ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MAX_POINTS = 30000
MAX_SPAN_MS = 24 * 3600 * 1000
_LOCK = threading.Lock()


def _db(geo) -> sqlite3.Connection:
    con = geo.store.get("trips_db")
    if con is None:
        con = sqlite3.connect(geo.path("trajets.sqlite"), check_same_thread=False)
        con.execute("""CREATE TABLE IF NOT EXISTS trips (key TEXT PRIMARY KEY, device TEXT, role TEXT, tid TEXT,
            started INTEGER, ended INTEGER, distance_m REAL, duration_s REAL, start TEXT, finish TEXT, obd TEXT, points BLOB)""")
        con.execute("CREATE INDEX IF NOT EXISTS trips_started ON trips(started)")
        con.commit()
        geo.store["trips_db"] = con
    return con


def haversine(a, b) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[1], a[2], b[1], b[2]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * math.asin(min(1.0, math.sqrt(h)))


def _num(v, lo, hi) -> bool:
    return not isinstance(v, bool) and isinstance(v, (int, float)) and math.isfinite(v) and lo <= v <= hi


def check(body) -> dict:
    """Le trajet tel qu'envoyé, vérifié ; GeoError sinon."""
    if not isinstance(body, dict) or not isinstance(body.get("id"), str) or not ID.match(body["id"]):
        raise GeoError("trajet refusé : identifiant")
    s, e = body.get("started_at"), body.get("ended_at")
    if not _num(s, 0, 1e14) or not _num(e, 0, 1e14) or not s < e or e - s > MAX_SPAN_MS:
        raise GeoError("trajet refusé : heures")
    pts = body.get("points")
    if not isinstance(pts, list) or not 2 <= len(pts) <= MAX_POINTS:
        raise GeoError("trajet refusé : points")
    clean = []
    for p in pts:
        if not isinstance(p, list) or not 3 <= len(p) <= 4 or not _num(p[0], 0, 1e14) or not _num(p[1], -90, 90) or not _num(p[2], -180, 180):
            raise GeoError("trajet refusé : point")
        if len(p) == 4 and p[3] is not None and not _num(p[3], 0, 200):
            raise GeoError("trajet refusé : vitesse")
        clean.append([int(p[0]), round(float(p[1]), 6), round(float(p[2]), 6)] + ([round(float(p[3]), 1)] if len(p) == 4 and p[3] is not None else []))
    obd = body.get("obd")
    if obd is not None:
        if not isinstance(obd, dict) or len(json.dumps(obd)) > 4096 or not all(isinstance(k, str) and (v is None or isinstance(v, (int, float, str))) for k, v in obd.items()):
            raise GeoError("trajet refusé : OBD")
    return {"id": body["id"], "started_at": int(s), "ended_at": int(e), "points": clean, "obd": obd}


def thin(points: list[list], meters: float = 5.0) -> list[list]:
    """Les points à moins de `meters` du précédent gardé ne disent rien de plus (feux, bouchons)."""
    out = [points[0]]
    for p in points[1:-1]:
        if haversine(out[-1], p) >= meters:
            out.append(p)
    out.append(points[-1])
    return out


DAILY_TRIPS = 200  # par appareil et par jour : une file en retard passe, un appareil fou non


def _count_today(geo, who: str) -> bool:
    """Compte un trajet nouveau de `who` ; faux au-delà du plafond du jour."""
    day = time.strftime("%Y-%m-%d")
    book = geo.store.setdefault("trips_today", {})
    if book.get("day") != day:
        book.clear()
        book["day"] = day
    n = book.get(who, 0) + 1
    if n > DAILY_TRIPS:
        return False
    book[who] = n
    return True


def _store(geo, who: str, role: str, t: dict) -> bool:
    key = hashlib.sha256(f"{who}|{t['id']}".encode()).hexdigest()[:20]
    pts = thin(t["points"])
    dist = sum(haversine(a, b) for a, b in zip(pts, pts[1:]))
    with _LOCK:
        con = _db(geo)
        if con.execute("SELECT 1 FROM trips WHERE key=?", (key,)).fetchone():
            return False
        if not _count_today(geo, who):
            raise GeoError("trop de trajets aujourd'hui pour cet appareil", 429)
        con.execute("INSERT INTO trips VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
            key, who, role, t["id"], t["started_at"], t["ended_at"], round(dist, 1), (t["ended_at"] - t["started_at"]) / 1000,
            json.dumps([pts[0][2], pts[0][1]]), json.dumps([pts[-1][2], pts[-1][1]]),
            json.dumps(t["obd"]) if t["obd"] is not None else None, gzip.compress(json.dumps(pts).encode())))
        con.commit()
    return True


def _summary(row) -> dict:
    key, device, role, tid, s, e, dist, dur, start, finish, obd = row[:11]
    return {"key": key, "source": role, "started_at": s, "ended_at": e, "distance_m": dist, "duration_s": dur,
            "start": json.loads(start), "end": json.loads(finish), "obd": json.loads(obd) if obd else None}


def merged(rows: list[dict]) -> list[dict]:
    """Un trajet du téléphone recouvert pour moitié au moins par un trajet de l'autoradio disparaît de la liste."""
    cars = [r for r in rows if r["source"] == "autoradio"]

    def covered(r):
        span = r["ended_at"] - r["started_at"]
        return any(min(r["ended_at"], c["ended_at"]) - max(r["started_at"], c["started_at"]) >= span / 2 for c in cars)
    return [r for r in rows if r["source"] == "autoradio" or not covered(r)]


def last_end(geo, role: str) -> dict | None:
    """Où le dernier trajet d'un rôle (« autoradio ») s'est fini : {lat, lon, at (ms)}, ou None.
    Bloquant (SQLite) : à appeler par asyncio.to_thread."""
    with _LOCK:
        row = _db(geo).execute("SELECT finish, ended FROM trips WHERE role=? ORDER BY ended DESC LIMIT 1", (role,)).fetchone()
    if row is None:
        return None
    lon, lat = json.loads(row[0])
    return {"lat": lat, "lon": lon, "at": int(row[1])}


@REGISTRY.route("POST", "/geo/trips", level="tout")
async def send(geo, request):
    who, role = who_of(request)
    if not who:
        raise GeoError("trajet refusé : appareil inconnu")
    try:
        body = await request.json()
    except ValueError:
        raise GeoError("requête illisible")
    t = check(body)
    stored = await asyncio.to_thread(_store, geo, who, role, t)
    return web.json_response({"ok": True, "stored": stored})


@REGISTRY.route("GET", "/geo/trips", level="tout")
async def listing(geo, request):
    try:
        limit = max(1, min(200, int(request.query.get("limit", 50))))
        before = int(request.query.get("before", 10 ** 14))
    except ValueError:
        raise GeoError("requête illisible")

    def read():
        with _LOCK:
            return _db(geo).execute("SELECT key,device,role,tid,started,ended,distance_m,duration_s,start,finish,obd FROM trips "
                                    "WHERE started < ? ORDER BY started DESC LIMIT ?", (before, limit * 2)).fetchall()
    rows = [_summary(r) for r in await asyncio.to_thread(read)]
    return web.json_response({"trips": merged(rows)[:limit]})


@REGISTRY.route("GET", "/geo/trips/{key}", level="tout")
async def detail(geo, request):
    key = request.match_info["key"]
    if not re.fullmatch(r"[0-9a-f]{20}", key):
        raise web.HTTPNotFound()

    def read():
        with _LOCK:
            return _db(geo).execute("SELECT key,device,role,tid,started,ended,distance_m,duration_s,start,finish,obd,points FROM trips WHERE key=?", (key,)).fetchone()
    row = await asyncio.to_thread(read)
    if row is None:
        raise web.HTTPNotFound()
    pts = json.loads(gzip.decompress(row[11]))
    return web.json_response({**_summary(row), "geometry": {"type": "LineString", "coordinates": [[p[2], p[1]] for p in pts]},
                              "times": [p[0] for p in pts], "speeds": [p[3] if len(p) > 3 else None for p in pts]})

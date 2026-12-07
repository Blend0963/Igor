"""La météo d'une sortie de la montre : `GET /geo/weather/at?lat=&lon=&t=` (niveau `tout`).

Le site la demande une fois, quand une séance avec des positions arrive (site/app-montre.ts), pour le
milieu de la séance, et la garde avec elle. Open-Meteo, gratuit et sans clé :
- au-delà de 5 jours, l'archive (`archive-api.open-meteo.com/v1/archive`, un seul jour) ;
- en deçà, la prévision avec `past_days` (`api.open-meteo.com/v1/forecast`).
Les mêmes règles que areas/open_meteo.py : HTTPS vers ces deux hôtes seulement, sans redirection,
8 s, 64 Ko ; la position arrondie à 0,01° (≈ 1 km). Heures en GMT : l'heure demandée est lue telle quelle.

Réponse : `{ok: true, temp, condition, vent, pluie, source: "open-meteo"}` (°C, mot de Home Assistant,
km/h, mm dans l'heure) ; une question fausse : 400 ; une panne : 502 `{ok: false, error: "météo indisponible"}`.
Rien n'est gardé ici, ni la position, ni l'heure.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import math
import time

import aiohttp
from aiohttp import web

from ..app import GeoError
from ..registry import REGISTRY
from . import open_meteo as OM
from . import relais

ARCHIVE_URL = relais.OPEN_METEO_ARCHIVE_URL
FORECAST_URL = relais.OPEN_METEO_URL
TIMEOUT_S = OM.TIMEOUT_S
CAP = OM.CAP
DAY_MS = 86_400_000
# Au-delà, l'archive ; en deçà, la prévision et ses jours passés.
ARCHIVE_AFTER_MS = 5 * DAY_MS
# Rien avant 2000, rien de plus d'une heure dans le futur.
EARLIEST_MS = 946_684_800_000
HOURLY = "temperature_2m,weather_code,wind_speed_10m,precipitation,is_day"
DIAG = "open_meteo_passe"
FAIL = {"ok": False, "error": "météo indisponible"}


def _float(raw: str | None, lo: float, hi: float) -> float:
    try:
        v = float(raw) if raw is not None and len(raw) <= 32 else math.nan
    except ValueError:
        v = math.nan
    if not math.isfinite(v) or not lo <= v <= hi:
        raise GeoError("requête refusée")
    return v


def question(query, now_ms: float) -> tuple[float, float, int]:
    lat = _float(query.get("lat"), -90, 90)
    lon = _float(query.get("lon"), -180, 180)
    t = _float(query.get("t"), EARLIEST_MS, now_ms + 3_600_000)
    return lat, lon, int(t)


def params(lat: float, lon: float, t: int, now_ms: float) -> tuple[str, dict]:
    day = dt.datetime.fromtimestamp(t / 1000, tz=dt.timezone.utc).date().isoformat()
    p = {"latitude": round(lat, 2), "longitude": round(lon, 2), "hourly": HOURLY, "timezone": "GMT"}
    if now_ms - t > ARCHIVE_AFTER_MS:
        return ARCHIVE_URL, {**p, "start_date": day, "end_date": day}
    past = max(1, min(7, math.ceil((now_ms - t) / DAY_MS) + 1))
    return FORECAST_URL, {**p, "past_days": past, "forecast_days": 1}


def read(body, t: int) -> dict | None:
    """L'heure `t` dans la réponse d'Open-Meteo ; None si elle n'y est pas ou si rien n'y est lisible."""
    if not isinstance(body, dict) or not isinstance(body.get("hourly"), dict):
        return None
    h = body["hourly"]
    times = h.get("time")
    if not isinstance(times, list):
        return None
    hour = dt.datetime.fromtimestamp(t / 1000, tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:00")
    try:
        i = times.index(hour)
    except ValueError:
        return None

    def at(name):
        v = h.get(name)
        return v[i] if isinstance(v, list) and i < len(v) else None
    temp = OM._num(at("temperature_2m"), -90, 70)
    cond = OM.condition(at("weather_code"), at("is_day") != 0)
    if temp is None and cond is None:
        return None
    return {"ok": True, "temp": temp, "condition": cond, "vent": OM._num(at("wind_speed_10m"), 0, 500),
            "pluie": OM._num(at("precipitation"), 0, 500), "source": "open-meteo"}


@REGISTRY.route("GET", "/geo/weather/at", level="tout")
async def weather_at(geo, request):
    now_ms = time.time() * 1000
    lat, lon, t = question(request.query, now_ms)
    url, p = params(lat, lon, t, now_ms)
    try:
        status, _h, raw = await relais.fetch(geo, "GET", url, cap=CAP, timeout=TIMEOUT_S, params=p)
    except (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge) as err:
        geo.diag(DIAG, False, type(err).__name__)
        return web.json_response(FAIL, status=502)
    if status != 200:
        geo.diag(DIAG, False, f"HTTP {status}")
        return web.json_response(FAIL, status=502)
    try:
        w = read(json.loads(raw.decode("utf-8")), t)
    except (UnicodeDecodeError, ValueError):
        w = None
    geo.diag(DIAG, w is not None, "" if w else "réponse illisible ou heure absente")
    if w is None:
        return web.json_response(FAIL, status=502)
    return web.json_response(w)

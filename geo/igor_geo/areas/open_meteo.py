"""La météo sans clé : Open-Meteo (https://open-meteo.com, gratuit, sans clé), repli de HERE
pour la météo de la voiture (`GET /geo/weather/car`, areas/voiture.py).

Mêmes paramètres que l'ancienne configuration de la maison (current : température, humidité,
ressenti, code météo, vent ; hourly : probabilité de pluie, code météo ; `timezone=auto`,
3 heures), plus `is_day` pour distinguer `sunny` de `clear-night`.

La lecture rend la même forme que `here.parse_weather` ({now, hours, place}), pour que la
route n'ait qu'une seule manière de répondre. Les codes météo de l'OMM (WMO 0-99) deviennent
les mots de Home Assistant. L'appel passe par le relais d'igor-geo (areas/relais.py) : HTTPS
vers l'hôte prévu seulement, sans redirection, délai court, réponse plafonnée.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import math
from typing import Any

import aiohttp

from . import relais

URL = relais.OPEN_METEO_URL
TIMEOUT_S = 8
CAP = 64 * relais.KB
ATTRIBUTION = "Open-Meteo"

# Code WMO → (mot de Home Assistant de jour, de nuit, texte).
_CODES: dict[int, tuple[str, str, str]] = {
    0: ("sunny", "clear-night", "Ciel clair"),
    1: ("partlycloudy", "partlycloudy", "Plutôt dégagé"),
    2: ("partlycloudy", "partlycloudy", "Partiellement nuageux"),
    3: ("cloudy", "cloudy", "Couvert"),
    45: ("fog", "fog", "Brouillard"),
    48: ("fog", "fog", "Brouillard givrant"),
    51: ("rainy", "rainy", "Bruine légère"),
    53: ("rainy", "rainy", "Bruine"),
    55: ("rainy", "rainy", "Bruine dense"),
    56: ("snowy-rainy", "snowy-rainy", "Bruine verglaçante"),
    57: ("snowy-rainy", "snowy-rainy", "Bruine verglaçante dense"),
    61: ("rainy", "rainy", "Pluie faible"),
    63: ("rainy", "rainy", "Pluie"),
    65: ("pouring", "pouring", "Forte pluie"),
    66: ("snowy-rainy", "snowy-rainy", "Pluie verglaçante"),
    67: ("snowy-rainy", "snowy-rainy", "Forte pluie verglaçante"),
    71: ("snowy", "snowy", "Neige faible"),
    73: ("snowy", "snowy", "Neige"),
    75: ("snowy", "snowy", "Forte neige"),
    77: ("snowy", "snowy", "Grains de neige"),
    80: ("rainy", "rainy", "Averses"),
    81: ("rainy", "rainy", "Averses"),
    82: ("pouring", "pouring", "Fortes averses"),
    85: ("snowy", "snowy", "Averses de neige"),
    86: ("snowy", "snowy", "Fortes averses de neige"),
    95: ("lightning-rainy", "lightning-rainy", "Orage"),
    96: ("hail", "hail", "Orage avec grêle"),
    99: ("hail", "hail", "Orage avec forte grêle"),
}


def _code(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value != int(value):
        return None
    return int(value) if int(value) in _CODES else None


def condition(code: Any, day: bool) -> str | None:
    """Le mot de Home Assistant pour un code WMO ; None pour un code inconnu."""
    c = _code(code)
    return None if c is None else _CODES[c][0 if day else 1]


def _text(code: Any) -> str:
    c = _code(code)
    return "" if c is None else _CODES[c][2]


def _num(value: Any, lo: float, hi: float) -> float | int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not lo <= value <= hi:
        return None
    return value


def params(lat: float, lon: float) -> dict:
    return {
        # ≈ 1 km : assez pour la météo, sans dire à Open-Meteo où est la voiture à quelques mètres près.
        "latitude": round(float(lat), 2), "longitude": round(float(lon), 2),
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day",
        "hourly": "precipitation_probability,weather_code,is_day",
        "timezone": "auto", "forecast_hours": 3,
    }


def _local(value: Any, offset: dt.timezone) -> dt.datetime | None:
    if not isinstance(value, str) or len(value) > 25:
        return None
    try:
        t = dt.datetime.fromisoformat(value)
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=offset)


def _at(values: Any, i: int) -> Any:
    return values[i] if isinstance(values, list) and i < len(values) else None


def parse(body: Any) -> dict | None:
    """La réponse d'Open-Meteo → {now, hours, place} (la forme de here.parse_weather) ; None si illisible."""
    if not isinstance(body, dict) or not isinstance(body.get("current"), dict):
        return None
    cur = body["current"]
    off_s = _num(body.get("utc_offset_seconds"), -14 * 3600, 14 * 3600)
    offset = dt.timezone(dt.timedelta(seconds=int(off_s or 0)))
    temp = _num(cur.get("temperature_2m"), -90, 70)
    code = cur.get("weather_code")
    if temp is None and _code(code) is None:
        return None
    day = cur.get("is_day") != 0
    now_t = _local(cur.get("time"), offset)
    now = {
        "time": now_t.isoformat() if now_t else "", "temp": temp, "text": _text(code), "icon": "",
        "condition": condition(code, day), "rain_pct": None, "rain_mm": None, "snow_cm": None,
        "wind_kmh": _num(cur.get("wind_speed_10m"), 0, 500), "gust_kmh": None,
        "humidity": _num(cur.get("relative_humidity_2m"), 0, 100), "visibility_km": None,
        "feels_like": _num(cur.get("apparent_temperature"), -90, 70),
    }
    hourly = body.get("hourly")
    hours: list[dict] = []
    if isinstance(hourly, dict) and isinstance(hourly.get("time"), list):
        for i, raw in enumerate(hourly["time"][:24]):
            t = _local(raw, offset)
            # l'heure en cours (et le passé) est déjà dans `now`
            if t is None or (now_t is not None and t <= now_t):
                continue
            hc = _at(hourly.get("weather_code"), i)
            hours.append({
                "time": t.isoformat(), "temp": None, "text": _text(hc), "icon": "",
                "condition": condition(hc, _at(hourly.get("is_day"), i) != 0),
                "rain_pct": _num(_at(hourly.get("precipitation_probability"), i), 0, 100), "rain_mm": None, "snow_cm": None,
                "wind_kmh": None, "gust_kmh": None, "humidity": None, "visibility_km": None,
            })
    return {"now": now, "hours": hours, "place": ""}


async def weather(geo, lat: float, lon: float) -> dict | None:
    """La météo à ce point, ou None (réseau, réponse refusée, trop grosse, illisible : noté au diagnostic)."""
    try:
        status, _h, raw = await relais.fetch(geo, "GET", URL, cap=CAP, timeout=TIMEOUT_S, params=params(lat, lon))
    except (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge) as err:
        geo.diag("open_meteo", False, type(err).__name__)
        return None
    if status != 200:
        geo.diag("open_meteo", False, f"HTTP {status}")
        return None
    try:
        w = parse(json.loads(raw.decode("utf-8")))
    except (UnicodeDecodeError, ValueError):
        w = None
    geo.diag("open_meteo", w is not None, "" if w else "réponse illisible")
    return w

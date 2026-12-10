"""La prévision pour la montre : `GET /geo/weather/forecast?lat=&lon=` (niveau `site` : seul le site la
demande, pour `GET /site/app/montre/meteo`, Igor Connect).

Open-Meteo, gratuit et sans clé, comme areas/open_meteo.py : HTTPS vers `api.open-meteo.com` seulement,
sans redirection, 8 s, 64 Ko ; la position arrondie à 0,01° (≈ 1 km). `timeformat=unixtime` (les heures en
secondes), `timezone=auto` (les jours en date locale du lieu).

Réponse, la forme du contrat Kotlin `Meteo` (connect-contrat) plus `ok` :
  {ok: true, lieu, t, maintenant: Temps, heures: [Temps] (≤ 24, à venir), jours: [JourMeteo] (≤ 7)}
  Temps     = {t (ms), temp (°C), code (WMO), ventKmh?, ventDir? (degrés, entier), humidite? (%), pluieProba? (%), ressentie?}
  JourMeteo = {date "AAAA-MM-JJ", min, max, code, pluieProba?}
Une valeur absente est omise ; une heure sans température ou au code inconnu est retirée.
`lieu` : la ville la plus citée (`addr:city`) parmi les lieux déjà gardés par igor-geo à moins de 3 km
(lieux.sqlite, aucune demande au réseau), sinon « Ici ».

Gardée 10 minutes par lieu arrondi (en mémoire seulement) ; une panne n'est pas gardée.
Question fausse : 400 ; panne : 502 `{ok: false, error: "météo indisponible"}`. Rien n'est journalisé.
"""
from __future__ import annotations

import asyncio
import collections
import datetime as dt
import json
import math
import re
import time
from typing import Any

import aiohttp
from aiohttp import web

from ..app import GeoError
from ..registry import REGISTRY
from . import open_meteo as OM
from . import relais

URL = relais.OPEN_METEO_URL
TIMEOUT_S = OM.TIMEOUT_S
CAP = OM.CAP
CACHE_S = 600
CACHE_MAX = 200
HEURES_MAX = 24
JOURS_MAX = 7
LIEU_RAYON_M = 3000
LIEU_MAX = 40
ICI = "Ici"
DIAG = "open_meteo_prevision"
FAIL = {"ok": False, "error": "météo indisponible"}
_CONTROLE = re.compile(r"[\x00-\x1f\x7f-\x9f​-‏ -‮⁠-⁩﻿]")
_VARS = "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m"


def _monotonic() -> float:
    return time.monotonic()


def _float(raw: str | None, lo: float, hi: float) -> float:
    try:
        v = float(raw) if raw is not None and len(raw) <= 32 else math.nan
    except ValueError:
        v = math.nan
    if not math.isfinite(v) or not lo <= v <= hi:
        raise GeoError("requête refusée")
    return v


def question(query) -> tuple[float, float]:
    return round(_float(query.get("lat"), -90, 90), 2), round(_float(query.get("lon"), -180, 180), 2)


def params(lat: float, lon: float) -> dict:
    return {
        "latitude": lat, "longitude": lon,
        "current": _VARS + ",is_day",
        "hourly": _VARS + ",precipitation_probability",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        "timezone": "auto", "timeformat": "unixtime", "forecast_days": JOURS_MAX, "forecast_hours": 48,
    }


def _at(values: Any, i: int) -> Any:
    return values[i] if isinstance(values, list) and i < len(values) else None


def _int(v: Any) -> int | None:
    return None if v is None else int(round(v))


def _secondes(v: Any) -> int | None:
    n = OM._num(v, 0, 1e11)
    return None if n is None else int(n)


def _temps(t_s: int, temp: Any, code: Any, vent: Any, dir_: Any, hum: Any, pluie: Any, ress: Any) -> dict | None:
    temp = OM._num(temp, -90, 70)
    c = OM._code(code)
    if temp is None or c is None:
        return None
    out: dict[str, Any] = {"t": t_s * 1000, "temp": temp, "code": c}
    for nom, v in (("ventKmh", OM._num(vent, 0, 500)), ("ventDir", _int(OM._num(dir_, 0, 360))),
                   ("humidite", _int(OM._num(hum, 0, 100))), ("pluieProba", _int(OM._num(pluie, 0, 100))),
                   ("ressentie", OM._num(ress, -90, 70))):
        if v is not None:
            out[nom] = v % 360 if nom == "ventDir" else v
    return out


def read(body: Any) -> dict | None:
    """La réponse d'Open-Meteo → {t, maintenant, heures, jours} ; None si « maintenant » n'y est pas lisible."""
    if not isinstance(body, dict) or not isinstance(body.get("current"), dict):
        return None
    cur = body["current"]
    t_now = _secondes(cur.get("time"))
    if t_now is None:
        return None
    off = OM._num(body.get("utc_offset_seconds"), -14 * 3600, 14 * 3600) or 0
    h = body.get("hourly") if isinstance(body.get("hourly"), dict) else {}
    times = h.get("time") if isinstance(h.get("time"), list) else []

    def heure(i: int, t_s: int) -> dict | None:
        return _temps(t_s, _at(h.get("temperature_2m"), i), _at(h.get("weather_code"), i), _at(h.get("wind_speed_10m"), i),
                      _at(h.get("wind_direction_10m"), i), _at(h.get("relative_humidity_2m"), i),
                      _at(h.get("precipitation_probability"), i), _at(h.get("apparent_temperature"), i))

    # La probabilité de pluie de l'heure en cours (Open-Meteo ne la donne pas dans `current`).
    pluie_now = None
    heures: list[dict] = []
    for i, raw in enumerate(times[:200]):
        t_s = _secondes(raw)
        if t_s is None:
            continue
        if t_s <= t_now:
            pluie_now = _at(h.get("precipitation_probability"), i)
            continue
        if len(heures) < HEURES_MAX:
            x = heure(i, t_s)
            if x is not None:
                heures.append(x)
    maintenant = _temps(t_now, cur.get("temperature_2m"), cur.get("weather_code"), cur.get("wind_speed_10m"),
                        cur.get("wind_direction_10m"), cur.get("relative_humidity_2m"), pluie_now, cur.get("apparent_temperature"))
    if maintenant is None:
        return None
    jours: list[dict] = []
    d = body.get("daily") if isinstance(body.get("daily"), dict) else {}
    for i, raw in enumerate((d.get("time") if isinstance(d.get("time"), list) else [])[:JOURS_MAX]):
        t_s = _secondes(raw)
        mn, mx = OM._num(_at(d.get("temperature_2m_min"), i), -90, 70), OM._num(_at(d.get("temperature_2m_max"), i), -90, 70)
        c = OM._code(_at(d.get("weather_code"), i))
        if t_s is None or mn is None or mx is None or c is None:
            continue
        j: dict[str, Any] = {"date": dt.datetime.fromtimestamp(t_s + off, tz=dt.timezone.utc).date().isoformat(), "min": mn, "max": mx, "code": c}
        p = _int(OM._num(_at(d.get("precipitation_probability_max"), i), 0, 100))
        if p is not None:
            j["pluieProba"] = p
        jours.append(j)
    return {"t": t_now * 1000, "maintenant": maintenant, "heures": heures, "jours": jours}


def nom_court(v: Any) -> str | None:
    if not isinstance(v, str):
        return None
    s = " ".join(_CONTROLE.sub("", v).split())
    return s[:LIEU_MAX] if s else None


def lieu(geo, lat: float, lon: float) -> str:
    """La ville la plus citée parmi les lieux déjà gardés autour (aucune demande au réseau) ; « Ici » sinon."""
    chemin = geo.data_dir / "lieux.sqlite"
    if not chemin.exists():
        return ICI
    try:
        import places as P
        autour = P.PlacesDB(chemin).near([(lat, lon)], LIEU_RAYON_M, limit=200)
    except Exception:  # noqa: BLE001 — une bibliothèque illisible ne prive pas de météo
        return ICI
    villes = collections.Counter(n for n in (nom_court(x.get("addr:city")) for x in autour) if n)
    return villes.most_common(1)[0][0] if villes else ICI


def _cache(geo) -> dict:
    return geo.store.setdefault("prevision_cache", {})


@REGISTRY.route("GET", "/geo/weather/forecast", level="site")
async def weather_forecast(geo, request):
    lat, lon = question(request.query)
    cle = (lat, lon)
    cache = _cache(geo)
    vu = cache.get(cle)
    if vu and _monotonic() - vu[0] < CACHE_S:
        return web.json_response(vu[1])
    try:
        status, _h, raw = await relais.fetch(geo, "GET", URL, cap=CAP, timeout=TIMEOUT_S, params=params(lat, lon))
    except (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge) as err:
        geo.diag(DIAG, False, type(err).__name__)
        return web.json_response(FAIL, status=502)
    if status != 200:
        geo.diag(DIAG, False, f"HTTP {status}")
        return web.json_response(FAIL, status=502)
    try:
        w = read(json.loads(raw.decode("utf-8")))
    except (UnicodeDecodeError, ValueError):
        w = None
    geo.diag(DIAG, w is not None, "" if w else "réponse illisible")
    if w is None:
        return web.json_response(FAIL, status=502)
    nom = await asyncio.to_thread(lieu, geo, lat, lon)
    out = {"ok": True, "lieu": nom, **w}
    if len(cache) >= CACHE_MAX:
        for k in [k for k, v in cache.items() if _monotonic() - v[0] >= CACHE_S] or list(cache)[: len(cache) // 2]:
            cache.pop(k, None)
    cache[cle] = (_monotonic(), out)
    return web.json_response(out)

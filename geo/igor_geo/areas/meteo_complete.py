"""La météo complète d'un lieu : `GET /geo/weather/complete?lat=&lon=` (niveau `site` : seul le site la
demande, pour sa météo de Maison, d'Ici et des lieux enregistrés ; conception du 11 décembre 2026, § 4.1).

- Prévision : Open-Meteo, sans clé. Un appel `models=meteofrance_seamless` (AROME/ARPEGE : maintenant,
  pluie par quart d'heure, heures, jours) et un appel `best_match` qui bouche les trous champ par champ :
  les jours 5 à 10 (ARPEGE s'arrête vers 4 jours), la probabilité de pluie et l'UV que les modèles de
  Météo-France n'ont pas. Le premier en panne : 502 `météo indisponible` ; le second en panne : moins de jours.
- Air et pollens : Open-Meteo Air Quality (CAMS), sans clé. En panne : `air` et `pollens` à null.
- Vigilance : l'API publique de Météo-France, seulement si l'utilisateur a saisi `meteofrance_key`, pour
  le département du lieu (code postal du géocodage inverse de TomTom, `traffic_key`, comme `car_limit` ;
  TomTom n'est demandé que si la clé Météo-France est réglée, sinon `departement` est null ; il ne reçoit
  que le carreau de 0,1° du lieu, et le département est gardé par carreau).
  Une seule demande pour toute la France, gardée 15 minutes. En panne, sans clé ou sans département : null.

Tout passe par le relais (areas/relais.py) : HTTPS vers les hôtes prévus, sans redirection, 8 s par appel,
réponse plafonnée ; la position arrondie au centième (≈ 1 km) pour chaque service. Les quatre demandes
partent en même temps. La réponse est gardée 10 minutes par lieu arrondi (200 lieux, en mémoire) ; une
panne de la prévision n'est pas gardée. Plafond commun avec la recherche de lieux (lieux_meteo.py) :
BUDGET_HEURE demandes non servies par le cache par heure glissante, au-delà 503 `météo indisponible`.
Aucune clé ni position n'est journalisée ni renvoyée.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import time
from typing import Any

import aiohttp
from aiohttp import web

from ..registry import REGISTRY
from . import open_meteo as OM
from . import prevision
from . import relais
from .routes import key

import car as C

FORECAST_URL = relais.OPEN_METEO_URL
AIR_URL = relais.OPEN_METEO_AIR_URL
VIGILANCE_URL = relais.METEOFRANCE_VIGILANCE_URL
TOMTOM_HOST = "api.tomtom.com"
TIMEOUT_S = 8
FORECAST_CAP = 256 * relais.KB
AIR_CAP = 64 * relais.KB
TOMTOM_CAP = 64 * relais.KB
VIGILANCE_CAP = 2 * relais.MB
CACHE_S = 600
CACHE_MAX = 200
VIGILANCE_S = 15 * 60
VIGILANCE_FAIL_S = 60
DEPT_MAX = 1000
DEPT_GRILLE = 1  # le département est gardé par carreau de 0,1° (≈ 11 km) : peu d'appels à TomTom
BUDGET_HEURE = 300  # appels sortants non servis par le cache (météo complète + recherche), par heure
BUDGET_S = 3600
PLUIE15_MAX = 8
HEURES_MAX = 24
JOURS_MAX = 10
DIAG = "open_meteo_complete"
DIAG_AIR = "open_meteo_air"
DIAG_VIGI = "meteofrance_vigilance"
DIAG_DEPT = "tomtom_departement"
FAIL = {"ok": False, "error": "météo indisponible"}

_CURRENT = ("temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m,"
            "wind_gusts_10m,wind_direction_10m,pressure_msl,uv_index,visibility")
_HOURLY = "temperature_2m,weather_code,is_day,precipitation_probability,precipitation"
_DAILY = ("weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,"
          "uv_index_max,wind_gusts_10m_max,sunrise,sunset")
# Les pollens d'Open-Meteo (grains/m³), dans l'ordre et sous les noms du contrat.
POLLENS = (("graminees", "grass_pollen"), ("bouleau", "birch_pollen"), ("aulne", "alder_pollen"),
           ("armoise", "mugwort_pollen"), ("olivier", "olive_pollen"), ("ambroisie", "ragweed_pollen"))
# Polluant du contrat → (concentration, sous-indice européen) d'Open-Meteo.
POLLUANTS = (("pm25", "pm2_5", "european_aqi_pm2_5"), ("pm10", "pm10", "european_aqi_pm10"),
             ("o3", "ozone", "european_aqi_ozone"), ("no2", "nitrogen_dioxide", "european_aqi_nitrogen_dioxide"))
_AIR_VARS = ",".join(["european_aqi", *(p[1] for p in POLLUANTS), *(p[2] for p in POLLUANTS), *(p[1] for p in POLLENS)])
COULEURS = {1: "verte", 2: "jaune", 3: "orange", 4: "rouge"}
PHENOMENES = {1: "vent violent", 2: "pluie-inondation", 3: "orages", 4: "crues", 5: "neige-verglas",
              6: "canicule", 7: "grand froid", 8: "avalanches", 9: "vagues-submersion"}
# Les pays que TomTom peut donner pour la France d'outre-mer (le code postal dit alors le département).
PAYS_FR = frozenset({"FR", "GP", "MQ", "GF", "RE", "YT", "PM", "BL", "MF"})


def _monotonic() -> float:
    return time.monotonic()


# ----- les demandes -----
def forecast_params(lat: float, lon: float, model: str) -> dict:
    p = {"latitude": lat, "longitude": lon, "models": model, "current": _CURRENT, "hourly": _HOURLY, "daily": _DAILY,
         "timezone": "auto", "timeformat": "unixtime", "forecast_days": JOURS_MAX, "forecast_hours": HEURES_MAX + 2}
    if model == "meteofrance_seamless":
        p.update({"minutely_15": "precipitation", "forecast_minutely_15": PLUIE15_MAX + 4})
    return p


def air_params(lat: float, lon: float) -> dict:
    return {"latitude": lat, "longitude": lon, "current": _AIR_VARS, "timezone": "auto", "timeformat": "unixtime"}


async def _json(geo, url: str, cap: int, diag: str, **kw) -> Any:
    """Le JSON d'une réponse 200, sinon None (la panne dite au diagnostic, jamais une clé)."""
    try:
        status, _h, raw = await relais.fetch(geo, "GET", url, cap=cap, timeout=TIMEOUT_S, **kw)
    except (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge) as err:
        geo.diag(diag, False, type(err).__name__)
        return None
    if status != 200:
        geo.diag(diag, False, f"HTTP {status}")
        return None
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError, RecursionError):  # RecursionError : un JSON imbriqué sans fin
        geo.diag(diag, False, "réponse illisible")
        return None


# ----- la lecture de la prévision -----
def _at(values: Any, i: int) -> Any:
    return values[i] if isinstance(values, list) and i < len(values) else None


def _int(v: Any) -> int | None:
    return None if v is None else int(round(v))


def _jour(v: Any) -> bool | None:
    n = OM._num(v, 0, 1)
    return None if n is None else bool(n)


def _secondes(v: Any) -> int | None:
    n = OM._num(v, 0, 1e11)
    return None if n is None else int(n)


def _ms(v: Any) -> int | None:
    s = _secondes(v)
    return None if s is None else s * 1000


def _series(block: Any) -> list[tuple[int, int]]:
    """[(indice, temps en secondes)] d'un bloc horaire, quart-horaire ou journalier."""
    times = block.get("time") if isinstance(block, dict) and isinstance(block.get("time"), list) else []
    return [(i, t) for i, t in ((i, _secondes(raw)) for i, raw in enumerate(times[:400])) if t is not None]


def read_forecast(body: Any) -> dict | None:
    """Une réponse d'Open-Meteo → {now, cur, quarts, heures {t: {...}}, jours {date: {...}}} ; None si illisible."""
    if not isinstance(body, dict) or not isinstance(body.get("current"), dict):
        return None
    cur = body["current"]
    t_now = _secondes(cur.get("time"))
    if t_now is None:
        return None
    off = OM._num(body.get("utc_offset_seconds"), -14 * 3600, 14 * 3600) or 0
    maintenant = {
        "temp": OM._num(cur.get("temperature_2m"), -90, 70),
        "ressentie": OM._num(cur.get("apparent_temperature"), -90, 70),
        "code": OM._code(cur.get("weather_code")),
        "jour": _jour(cur.get("is_day")),
        "humidite": _int(OM._num(cur.get("relative_humidity_2m"), 0, 100)),
        "ventKmh": OM._num(cur.get("wind_speed_10m"), 0, 500),
        "rafalesKmh": OM._num(cur.get("wind_gusts_10m"), 0, 600),
        "ventDir": (lambda d: None if d is None else d % 360)(_int(OM._num(cur.get("wind_direction_10m"), 0, 360))),
        "pression": OM._num(cur.get("pressure_msl"), 500, 1100),
        "uv": OM._num(cur.get("uv_index"), 0, 30),
        "visibiliteM": OM._num(cur.get("visibility"), 0, 1e6),
    }
    q = body.get("minutely_15")
    quarts = {t: OM._num(_at(q.get("precipitation"), i), 0, 500) for i, t in _series(q)} if isinstance(q, dict) else {}
    h = body.get("hourly")
    heures = {}
    for i, t in _series(h):
        heures[t] = {"temp": OM._num(_at(h.get("temperature_2m"), i), -90, 70), "code": OM._code(_at(h.get("weather_code"), i)),
                     "jour": _jour(_at(h.get("is_day"), i)),
                     "pluieProba": _int(OM._num(_at(h.get("precipitation_probability"), i), 0, 100)),
                     "pluieMm": OM._num(_at(h.get("precipitation"), i), 0, 500)}
    d = body.get("daily")
    jours = {}
    for i, t in _series(d):
        date = dt.datetime.fromtimestamp(t + off, tz=dt.timezone.utc).date().isoformat()
        jours[date] = {"min": OM._num(_at(d.get("temperature_2m_min"), i), -90, 70),
                       "max": OM._num(_at(d.get("temperature_2m_max"), i), -90, 70),
                       "code": OM._code(_at(d.get("weather_code"), i)),
                       "pluieProba": _int(OM._num(_at(d.get("precipitation_probability_max"), i), 0, 100)),
                       "pluieMm": OM._num(_at(d.get("precipitation_sum"), i), 0, 2000),
                       "uvMax": OM._num(_at(d.get("uv_index_max"), i), 0, 30),
                       "rafalesMax": OM._num(_at(d.get("wind_gusts_10m_max"), i), 0, 600),
                       "lever": _ms(_at(d.get("sunrise"), i)), "coucher": _ms(_at(d.get("sunset"), i))}
    return {"now": t_now, "maintenant": maintenant, "quarts": quarts, "heures": heures, "jours": jours}


def _fill(a: dict, b: dict | None) -> dict:
    """Les valeurs de `a`, les trous bouchés par `b`."""
    return {k: (v if v is not None or not b else b.get(k)) for k, v in a.items()}


def merge(mf: dict, bm: dict | None) -> dict:
    """Météo-France d'abord, best_match pour ce qui manque → {t, maintenant, pluie15, heures, jours}."""
    t_now = mf["now"]
    maintenant = _fill(mf["maintenant"], bm["maintenant"] if bm else None)
    pluie15 = [{"t": t * 1000, "mm": mm} for t, mm in sorted(mf["quarts"].items())
               if t + 900 > t_now and mm is not None][:PLUIE15_MAX]
    bh = bm["heures"] if bm else {}
    heures = []
    for t in sorted(set(mf["heures"]) | set(bh)):
        if t <= t_now or len(heures) >= HEURES_MAX:
            continue
        x = _fill(mf["heures"].get(t) or dict.fromkeys(bh.get(t, {})), bh.get(t))
        if x.get("temp") is not None and x.get("code") is not None:
            heures.append({"t": t * 1000, **x})
    bj = bm["jours"] if bm else {}
    jours = []
    for date in sorted(set(mf["jours"]) | set(bj)):
        x = _fill(mf["jours"].get(date) or dict.fromkeys(bj.get(date, {})), bj.get(date))
        if x.get("min") is not None and x.get("max") is not None and x.get("code") is not None and len(jours) < JOURS_MAX:
            jours.append({"date": date, **x})
    return {"t": t_now * 1000, "maintenant": maintenant, "pluie15": pluie15, "heures": heures, "jours": jours}


# ----- l'air et les pollens -----
def indice_air(aqi: float) -> int:
    for borne, i in ((20, 1), (40, 2), (60, 3), (80, 4), (100, 5)):
        if aqi <= borne:
            return i
    return 6


def niveau_pollen(grains: float) -> int:
    for borne, n in ((1, 0), (20, 1), (50, 2), (200, 3)):
        if grains < borne:
            return n
    return 4


def read_air(body: Any) -> tuple[dict | None, list | None]:
    """La réponse d'Open-Meteo Air Quality → (air, pollens) ; chacun None s'il n'y est pas."""
    cur = body.get("current") if isinstance(body, dict) else None
    if not isinstance(cur, dict):
        return None, None
    air = None
    aqi = OM._num(cur.get("european_aqi"), 0, 1000)
    if aqi is not None:
        air = {"indice": indice_air(aqi), "aqi": aqi}
        sous = {}
        for nom, conc, sub in POLLUANTS:
            air[nom] = OM._num(cur.get(conc), 0, 10000)
            s = OM._num(cur.get(sub), 0, 1000)
            if s is not None:
                sous[nom] = s
        # Le polluant dominant : le plus haut sous-indice ; sans sous-indice, celui qui fait l'indice (PM2,5 par défaut).
        air["dominant"] = max(sous, key=lambda n: sous[n]) if sous else "pm25"
    pollens = []
    for nom, var in POLLENS:
        g = OM._num(cur.get(var), 0, 1e6)
        if g is not None:
            pollens.append({"nom": nom, "niveau": niveau_pollen(g), "grains": g})
    return air, (pollens or None)


# ----- le département (TomTom) -----
def departement(body: Any) -> str | None:
    """Le géocodage inverse de TomTom → le département (« 75 », « 2A », « 971 »), ou None hors de France."""
    adresses = body.get("addresses") if isinstance(body, dict) else None
    for a in adresses if isinstance(adresses, list) else []:
        ad = a.get("address") if isinstance(a, dict) else None
        if not isinstance(ad, dict):
            continue
        cp, pays = ad.get("postalCode"), ad.get("countryCode")
        if not isinstance(cp, str) or not (pays is None or pays in PAYS_FR):
            continue
        cp = cp.strip()
        if len(cp) != 5 or not cp.isascii() or not cp.isdigit():
            continue
        if cp.startswith("20"):
            return "2A" if int(cp) < 20200 else "2B"
        if cp.startswith("97"):
            return cp[:3]
        if cp.startswith("98") or cp.startswith("00"):
            return None
        return cp[:2]
    return None


def budget(geo) -> bool:
    """Le plafond commun des appels sortants non servis par un cache (météo complète et recherche de
    lieux) : BUDGET_HEURE par heure glissante. Vrai et compté si la demande peut partir, faux sinon."""
    vus = geo.store.setdefault("meteo_budget", [])
    t = _monotonic()
    vus[:] = [v for v in vus if t - v < BUDGET_S]
    if len(vus) >= BUDGET_HEURE:
        return False
    vus.append(t)
    return True


async def departement_de(geo, lat: float, lon: float) -> str | None:
    """Le département du carreau de 0,1° du lieu (seul ce carreau part chez TomTom), gardé (il ne bouge
    pas) ; None en panne, sans clé TomTom ou sans clé Météo-France (il ne sert qu'à la vigilance : sans
    elle, la position ne part pas chez TomTom)."""
    tk = key(geo, "traffic_key")
    if not tk or not key(geo, "meteofrance_key"):
        return None
    lat, lon = round(lat, DEPT_GRILLE), round(lon, DEPT_GRILLE)
    gardes = geo.store.setdefault("meteo_departement", {})
    if (lat, lon) in gardes:
        return gardes[(lat, lon)]
    body = await _json(geo, C.TOMTOM_REVERSE.format(lat=lat, lon=lon), TOMTOM_CAP, DIAG_DEPT,
                       extra_host=TOMTOM_HOST, params={"key": tk, "radius": "1000"})
    if body is None:
        return None
    geo.diag(DIAG_DEPT, True)
    d = departement(body)
    if len(gardes) >= DEPT_MAX:
        gardes.clear()
    gardes[(lat, lon)] = d
    return d


# ----- la vigilance (Météo-France) -----
# Format lu dans la documentation de l'API « DonneesPubliquesVigilance » de Météo-France, PAS essayé
# contre le vrai service : product.periods[*] = {echeance: "J"|"J1", begin/end_validity_time,
# timelaps: {domain_ids: [{domain_id, max_color_id, phenomenon_items: [{phenomenon_id,
# phenomenon_max_color_id}]}]}}. Lu défensivement : un champ inattendu est ignoré, jamais d'exception.
def _couleur(v: Any) -> int | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, str) and v.strip().isdigit() and len(v.strip()) < 3:
        v = int(v.strip())
    return v if isinstance(v, int) and v in COULEURS else None


def _instant(v: Any) -> int | None:
    if not isinstance(v, str) or len(v) > 40:
        return None
    try:
        t = dt.datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=dt.timezone.utc)
    return int(t.timestamp() * 1000)


def periode_en_cours(body: Any) -> dict | None:
    """La période J (en cours) de la carte : {fin, domaines {id: domaine}} ; None si illisible."""
    product = body.get("product") if isinstance(body, dict) else None
    periods = product.get("periods") if isinstance(product, dict) else None
    if not isinstance(periods, list):
        return None
    periods = [p for p in periods if isinstance(p, dict)]
    p = next((p for p in periods if p.get("echeance") == "J"), periods[0] if periods else None)
    if p is None:
        return None
    tl = p.get("timelaps")
    doms = tl.get("domain_ids") if isinstance(tl, dict) else None
    if not isinstance(doms, list):
        return None
    domaines = {d["domain_id"]: d for d in doms if isinstance(d, dict) and isinstance(d.get("domain_id"), str)}
    return {"fin": _instant(p.get("end_validity_time")), "domaines": domaines}


def vigilance_du(periode: dict, dept: str) -> dict | None:
    d = periode["domaines"].get(dept)
    if d is None:
        return None
    items = d.get("phenomenon_items")
    risques = []
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        c, pid = _couleur(it.get("phenomenon_max_color_id")), it.get("phenomenon_id")
        if isinstance(pid, str) and pid.strip().isdigit() and len(pid.strip()) < 3:
            pid = int(pid.strip())
        # Le type d'abord : une liste ou un objet ne doit jamais arriver jusqu'à `in` (TypeError).
        if not isinstance(pid, int) or isinstance(pid, bool) or not isinstance(c, int):
            continue
        if pid in PHENOMENES and c >= 2:
            risques.append((c, pid))
    couleurs = [c for c in (_couleur(d.get("max_color_id")), *(c for c, _ in risques)) if c is not None]
    if not couleurs:
        return None
    risques.sort(key=lambda r: (-r[0], r[1]))
    return {"couleur": COULEURS[max(couleurs)], "risques": [{"nom": PHENOMENES[p], "couleur": COULEURS[c]} for c, p in risques],
            "fin": periode["fin"], "source": "meteofrance"}


async def carte_vigilance(geo, cle: str) -> dict | None:
    """La période en cours de la carte de toute la France, gardée 15 min (une panne : 1 min)."""
    gardee = geo.store.get("meteo_vigilance")
    if gardee and _monotonic() - gardee[0] < (VIGILANCE_S if gardee[1] is not None else VIGILANCE_FAIL_S):
        return gardee[1]
    # Un seul appel à la fois (deux lieux demandés ensemble attendent la même carte) ; un verrou par boucle.
    boucle = asyncio.get_running_loop()
    verrou = geo.store.get("meteo_vigilance_lock")
    if verrou is None or verrou[0] is not boucle:
        verrou = geo.store["meteo_vigilance_lock"] = (boucle, asyncio.Lock())
    async with verrou[1]:
        gardee = geo.store.get("meteo_vigilance")
        if gardee and _monotonic() - gardee[0] < (VIGILANCE_S if gardee[1] is not None else VIGILANCE_FAIL_S):
            return gardee[1]
        body = await _json(geo, VIGILANCE_URL, VIGILANCE_CAP, DIAG_VIGI, headers={"apikey": cle, "Accept": "application/json"})
        periode = periode_en_cours(body) if body is not None else None
        if body is not None:
            geo.diag(DIAG_VIGI, periode is not None, "" if periode else "réponse illisible")
        geo.store["meteo_vigilance"] = (_monotonic(), periode)
        return periode


async def vigilance(geo, dept_task) -> dict | None:
    dept = await dept_task
    cle = key(geo, "meteofrance_key")
    if not cle or not dept:
        return None
    periode = await carte_vigilance(geo, cle)
    return vigilance_du(periode, dept) if periode else None


# ----- la route -----
async def _sur(coro, defaut=None):
    """Une partie facultative : une erreur imprévue rend `defaut`, sans faire échouer la météo."""
    try:
        return await coro
    except Exception:  # noqa: BLE001 — l'air ou la vigilance en panne ne prive pas de prévision
        return defaut


def _cache(geo) -> dict:
    return geo.store.setdefault("meteo_complete_cache", {})


@REGISTRY.route("GET", "/geo/weather/complete", level="site")
async def weather_complete(geo, request):
    lat, lon = prevision.question(request.query)
    cle = (lat, lon)
    cache = _cache(geo)
    vu = cache.get(cle)
    if vu and _monotonic() - vu[0] < CACHE_S:
        return web.json_response(vu[1])
    if not budget(geo):
        geo.diag(DIAG, False, "plafond horaire atteint")
        return web.json_response(FAIL, status=503)

    dept_task = asyncio.ensure_future(_sur(departement_de(geo, lat, lon)))
    mf_raw, bm_raw, air_raw, vigi = await asyncio.gather(
        _json(geo, FORECAST_URL, FORECAST_CAP, DIAG, params=forecast_params(lat, lon, "meteofrance_seamless")),
        _sur(_json(geo, FORECAST_URL, FORECAST_CAP, DIAG + "_jours", params=forecast_params(lat, lon, "best_match"))),
        _sur(_json(geo, AIR_URL, AIR_CAP, DIAG_AIR, params=air_params(lat, lon))),
        _sur(vigilance(geo, dept_task)),
    )
    dept = await dept_task
    mf = read_forecast(mf_raw) if mf_raw is not None else None
    if mf is None:
        if mf_raw is not None:
            geo.diag(DIAG, False, "réponse illisible")
        return web.json_response(FAIL, status=502)
    geo.diag(DIAG, True)
    bm = read_forecast(bm_raw) if bm_raw is not None else None
    air, pollens = read_air(air_raw) if air_raw is not None else (None, None)
    if air_raw is not None:
        geo.diag(DIAG_AIR, air is not None, "" if air is not None else "réponse illisible")

    sources = ["Open-Meteo · Météo-France (AROME, ARPEGE)"]
    if bm is not None:
        sources.append("Open-Meteo (best_match)")
    if air is not None or pollens is not None:
        sources.append("Open-Meteo · CAMS (air, pollens)")
    if vigi is not None:
        sources.append("Météo-France (vigilance)")
    nom = await asyncio.to_thread(prevision.lieu, geo, lat, lon)
    w = merge(mf, bm)
    out = {"ok": True, "lieu": nom, "t": w["t"], "departement": dept, "maintenant": w["maintenant"], "pluie15": w["pluie15"],
           "heures": w["heures"], "jours": w["jours"], "air": air, "pollens": pollens, "vigilance": vigi, "sources": sources}
    if len(cache) >= CACHE_MAX:
        for k in [k for k, v in cache.items() if _monotonic() - v[0] >= CACHE_S] or list(cache)[: len(cache) // 2]:
            cache.pop(k, None)
    cache[cle] = (_monotonic(), out)
    return web.json_response(out)

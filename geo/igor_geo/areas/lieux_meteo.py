"""La recherche de lieux pour la météo : `GET /geo/weather/lieux?q=` (niveau `site` : le site la relaie pour
« Ajouter un lieu » de l'écran Météo ; conception du 11 décembre 2026, § 4.1).

Open-Meteo Geocoding, gratuit et sans clé (`count=8`, `language=fr`), par le relais : HTTPS vers
`geocoding-api.open-meteo.com` seulement, sans redirection, 8 s, 64 Ko. `q` : 2 à 80 caractères une fois
les caractères de contrôle et invisibles retirés (400 sinon, sans rien demander).

Réponse : {ok: true, lieux: [{nom, detail ("région, pays"), lat, lon}] (≤ 8, coordonnées à 2 décimales)} ;
panne : 502 {ok: false, error: "recherche indisponible"} ; au-delà du plafond horaire commun avec la météo
complète (`meteo_complete.BUDGET_HEURE`, 300 appels sortants par heure) : 503, même corps. Rien n'est
journalisé ni gardé.
"""
from __future__ import annotations

import asyncio
import json
from typing import Any

import aiohttp
from aiohttp import web

from ..app import GeoError
from ..registry import REGISTRY
from . import open_meteo as OM
from . import meteo_complete
from . import relais
from .prevision import _CONTROLE

URL = relais.OPEN_METEO_GEOCODING_URL
TIMEOUT_S = 8
CAP = 64 * relais.KB
Q_MIN, Q_MAX = 2, 80
LIEUX_MAX = 8
NOM_MAX = 60
DETAIL_MAX = 80
DIAG = "open_meteo_lieux"
FAIL = {"ok": False, "error": "recherche indisponible"}


def _texte(v: Any, n: int) -> str:
    if not isinstance(v, str):
        return ""
    return " ".join(_CONTROLE.sub("", v).split())[:n]


def question(query) -> str:
    raw = query.get("q")
    if not isinstance(raw, str) or len(raw) > 4 * Q_MAX:
        raise GeoError("requête refusée")
    q = _texte(raw, Q_MAX + 1)
    if not Q_MIN <= len(q) <= Q_MAX:
        raise GeoError("requête refusée")
    return q


def read(body: Any) -> list[dict] | None:
    """La réponse d'Open-Meteo Geocoding → les lieux ; None si illisible (aucun résultat : [])."""
    if not isinstance(body, dict):
        return None
    rows = body.get("results")
    out: list[dict] = []
    for r in rows if isinstance(rows, list) else []:
        if not isinstance(r, dict):
            continue
        nom = _texte(r.get("name"), NOM_MAX)
        lat, lon = OM._num(r.get("latitude"), -90, 90), OM._num(r.get("longitude"), -180, 180)
        if not nom or lat is None or lon is None:
            continue
        parts = [p for p in (_texte(r.get("admin1"), DETAIL_MAX), _texte(r.get("country"), DETAIL_MAX)) if p]
        out.append({"nom": nom, "detail": ", ".join(parts)[:DETAIL_MAX], "lat": round(lat, 2), "lon": round(lon, 2)})
        if len(out) >= LIEUX_MAX:
            break
    return out


@REGISTRY.route("GET", "/geo/weather/lieux", level="site")
async def weather_lieux(geo, request):
    q = question(request.query)
    if not meteo_complete.budget(geo):  # le plafond horaire est commun avec la météo complète
        geo.diag(DIAG, False, "plafond horaire atteint")
        return web.json_response(FAIL, status=503)
    try:
        status, _h, raw = await relais.fetch(geo, "GET", URL, cap=CAP, timeout=TIMEOUT_S,
                                             params={"name": q, "count": LIEUX_MAX, "language": "fr", "format": "json"})
    except (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge) as err:
        geo.diag(DIAG, False, type(err).__name__)
        return web.json_response(FAIL, status=502)
    if status != 200:
        geo.diag(DIAG, False, f"HTTP {status}")
        return web.json_response(FAIL, status=502)
    try:
        lieux = read(json.loads(raw.decode("utf-8")))
    except (UnicodeDecodeError, ValueError, RecursionError):  # RecursionError : un JSON imbriqué sans fin
        lieux = None
    geo.diag(DIAG, lieux is not None, "" if lieux is not None else "réponse illisible")
    if lieux is None:
        return web.json_response(FAIL, status=502)
    return web.json_response({"ok": True, "lieux": lieux})

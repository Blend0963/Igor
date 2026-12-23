"""Les Sorties (croquis 145 D, 19 décembre 2026) : chercher une randonnée, un trail, un tour à vélo, en kayak ou à ski
autour d'un lieu, comme le fait une application de sentiers, mais avec des sources sans clé.

Niveau « carte » (comptées dans le budget horaire d'un invité, `app.py`) :

  GET /geo/sorties/lieux?q=            → {ok, lieux: [{nom, detail ("région, pays"), lat, lon}] ≤ 5}
                                         (géocodage d'Open-Meteo, celui de la météo ; jamais le premier pris en silence)
  GET /geo/sorties?lat&lon&rayon_km≤50&sport&allure=&max=
                                       → {ok, sorties: [{id, nom, reseau, distance_km, boucle, complet, depart,
                                          eloignement_km, temps_min, source}] ≤ 40, total, credits}
                                         (relations `route=*` d'OSM par Overpass, gardées 30 jours par case de 0,1°,
                                          sport et rayon ; plus les randonnées des instances Geotrek réglées ;
                                          `max` ≤ 400 : pour trier et filtrer dans tout ce qui est autour)
  GET /geo/sortie/<id>                 → la fiche : tracé (2 000 points au plus), profil IGN (150 altitudes),
                                         montée, point haut, abris et points d'eau de refuges.info à moins de 1 km,
                                         `gpx` (vrai seulement pour un tracé complet), `etat`, crédits
  GET /geo/sortie/<id>.gpx             → le GPX (404 « tracé incomplet » sinon)
  GET /geo/sortie/<id>/etapes?jours=   → {ok, etapes: [{jour, debut_km, fin_km, km, minutes, fin}]}

Identifiants : `osm-r<n>` (relation d'OSM) ou `gt-<i>-<n>` (la i-ème instance Geotrek). Geotrek : variable
`GEOTREK_INSTANCES` (« nom|https://adresse » séparés par des virgules ou des lignes), vide par défaut ; chaque
instance n'est appelée qu'en https, à son seul hôte. refuges.info : format lu sur un exemple fabriqué
(tests/donnees/refuges.json), à confirmer au premier appel réel. Rien n'est journalisé d'une position.
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import re
import time
from typing import Any
from urllib.parse import urlsplit

import aiohttp
from aiohttp import web

import extras as X
import places as P

from ..app import GeoError
from ..registry import REGISTRY
from .. import sorties as S
from . import relais
from .lieux_meteo import read as lire_lieux, question

LIEUX_MAX = 5
SORTIES_MAX = 40
SORTIES_PLAFOND = 400
RAYON_MAX = 50.0
CACHE_LISTE_S = 30 * 86400
CACHE_REFUGES_S = 7 * 86400
CACHE_FICHE_S = 7 * 86400
CREDIT_OSM = "© OpenStreetMap (ODbL)"
CREDIT_REFUGES = "refuges.info (CC BY-SA)"
ID = re.compile(r"^(osm-r(\d{1,12})|gt-(\d)-(\d{1,12}))$")
NET = (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge, ValueError)


def _ok(d: dict, status: int = 200) -> web.Response:
    return web.json_response(d, status=status)


def _cache(geo) -> dict:
    return geo.store.setdefault("sorties_cache", {})


def _lu(geo, cle: str, ttl: float) -> Any:
    hit = _cache(geo).get(cle)
    return hit[1] if hit and time.time() - hit[0] < ttl else None


def _garde(geo, cle: str, val: Any) -> Any:
    c = _cache(geo)
    if len(c) > 400:
        for k in sorted(c, key=lambda k: c[k][0])[:100]:
            c.pop(k, None)
    c[cle] = (time.time(), val)
    return val


def _nombre(q, nom: str, lo: float, hi: float, defaut: float | None = None) -> float | None:
    v = q.get(nom)
    if v is None or v == "":
        if defaut is None and nom in ("lat", "lon"):
            raise GeoError("requête refusée")
        return defaut
    try:
        x = float(v)
    except ValueError:
        raise GeoError("requête refusée")
    if not math.isfinite(x) or not lo <= x <= hi:
        raise GeoError("requête refusée")
    return x


def instances() -> list[tuple[str, str]]:
    """Les instances Geotrek réglées : (nom, adresse https sans / final)."""
    out = []
    for ligne in re.split(r"[,\n]", os.environ.get("GEOTREK_INSTANCES", ""))[:5]:
        nom, _, url = ligne.strip().partition("|")
        u = urlsplit(url.strip())
        if u.scheme == "https" and u.hostname and not u.username and not u.password:
            out.append((S.texte(nom, 40) or u.hostname, url.strip().rstrip("/")))
    return out


async def _overpass(geo, requete: str) -> Any:
    err: Exception | None = None
    for url in relais.overpass_urls():
        try:
            status, _h, body = await relais.fetch(geo, "POST", url, data={"data": requete}, cap=relais.OVERPASS_CAP, timeout=90)
        except NET as e:
            err = e
            continue
        if status != 200:
            err = ValueError(f"Overpass {status}")
            continue
        try:  # une page d'erreur HTML ou un JSON coupé : la réponse suivante (jamais un 500, retour du 20 décembre)
            data = await asyncio.to_thread(json.loads, body)
        except ValueError:
            err = ValueError("réponse illisible")
            continue
        if isinstance(data, dict):
            return data
        err = ValueError("réponse illisible")
    geo.diag("sorties", False, f"Overpass : {type(err).__name__ if err else '?'}")
    return None


async def _geotrek(geo, i: int, nom: str, base: str, chemin: str, params: dict) -> Any:
    host = urlsplit(base).hostname or ""
    try:
        status, _h, body = await relais.fetch(geo, "GET", f"{base}{chemin}", extra_host=host, cap=8 * relais.MB, timeout=10, params=params)
        return json.loads(body) if status == 200 else None
    except NET:
        geo.diag("geotrek", False, f"instance {i} injoignable")
        return None


@REGISTRY.route("GET", "/geo/sorties/lieux", level="carte")
async def sorties_lieux(geo, request):
    q = question(request.query)
    try:
        status, _h, raw = await relais.fetch(geo, "GET", relais.OPEN_METEO_GEOCODING_URL, cap=64 * relais.KB, timeout=8,
                                             params={"name": q, "count": 10, "language": "fr", "format": "json"})
        lieux = lire_lieux(json.loads(raw)) if status == 200 else None
    except NET:
        lieux = None
    if lieux is None:
        return _ok({"ok": False, "error": "recherche indisponible"}, 502)
    return _ok({"ok": True, "lieux": lieux[:LIEUX_MAX]})


def _publique(s: dict, lat: float, lon: float, allure: float | None, sport: str) -> dict:
    d = {k: v for k, v in s.items() if k not in ("points", "boite")}
    d["eloignement_km"] = round(S.dist_m([lat, lon], s["depart"]) / 1000, 1)
    d["temps_min"] = S.temps_estime(s["distance_km"], s.get("montee_m") or 0, allure, sport)
    return d


@REGISTRY.route("GET", "/geo/sorties", level="carte")
async def sorties_liste(geo, request):
    q = request.query
    lat, lon = _nombre(q, "lat", -90, 90), _nombre(q, "lon", -180, 180)
    rayon = _nombre(q, "rayon_km", 1, RAYON_MAX, 15.0)
    allure = _nombre(q, "allure", 1, 60, 0.0) or None
    combien = int(_nombre(q, "max", 1, SORTIES_PLAFOND, float(SORTIES_MAX)))
    sport = q.get("sport", "")
    if sport not in S.SPORTS:
        raise GeoError("requête refusée")
    toutes = await _toutes(geo, sport, lat, lon, rayon)
    if toutes is None:
        return _ok({"ok": False, "error": "sentiers indisponibles"}, 502)
    rangees = sorted(toutes, key=lambda s: S.dist_m([lat, lon], s["depart"]))[:combien]
    credits = [CREDIT_OSM] + sorted({s["source"] for s in rangees if s["source"] != "osm"})
    return _ok({"ok": True, "sorties": [_publique(s, lat, lon, allure, sport) for s in rangees], "total": len(toutes), "credits": credits})


async def _toutes(geo, sport: str, lat: float, lon: float, rayon: float) -> list[dict] | None:
    """Les sorties d'une case, lues une fois. Overpass peut mettre plus que le délai du site (20 s) : la lecture est
    une tâche à part, protégée (shield), qui finit et se garde même si celui qui l'attendait est parti ; la question
    suivante la rejoint ou la trouve gardée, au lieu de tout relancer et d'échouer encore (retour du 20 décembre)."""
    cle = f"liste:{sport}:{round(lat, 1)}:{round(lon, 1)}:{int(rayon)}"
    deja = _lu(geo, cle, CACHE_LISTE_S)
    if deja is not None:
        return deja
    encours: dict[str, asyncio.Task] = geo.store.setdefault("sorties_encours", {})
    tache = encours.get(cle)
    if tache is None:
        tache = asyncio.ensure_future(_lire(geo, cle, sport, lat, lon, rayon))
        encours[cle] = tache
        tache.add_done_callback(lambda _t: encours.pop(cle, None))
    return await asyncio.shield(tache)


async def _lire(geo, cle: str, sport: str, lat: float, lon: float, rayon: float) -> list[dict] | None:
    dlat = rayon / 111.0
    dlon = rayon / (111.0 * max(0.1, math.cos(math.radians(lat))))
    cl, cn = round(lat, 1), round(lon, 1)
    bbox = (cl - dlat, cn - dlon, cl + dlat, cn + dlon)
    data = await _overpass(geo, S.requete(sport, bbox))
    if data is None:
        return None
    toutes = [x for x in (S.analyser(e) for e in (data.get("elements") or [])[:400] if isinstance(data, dict)) if x]
    for i, (nom, base) in enumerate(instances()):
        if sport not in ("randonnee", "trekking", "trail", "vtt", "velo"):
            break
        g = await _geotrek(geo, i, nom, base, "/api/v2/trek/", {"in_bbox": f"{bbox[1]:.4f},{bbox[0]:.4f},{bbox[3]:.4f},{bbox[2]:.4f}", "language": "fr", "page_size": 50})
        toutes += S.geotrek(g, i, nom)
    for s in toutes:  # la fiche n'a pas à redemander ce qui vient d'être lu
        _garde(geo, f"sortie:{s['id']}", s)
    _garde(geo, cle, toutes)
    geo.diag("sorties", True, f"{len(toutes)} sortie(s)")
    return toutes


async def _sortie(geo, sid: str) -> dict | None:
    m = ID.match(sid)
    if not m:
        raise GeoError("requête refusée")
    s = _lu(geo, f"sortie:{sid}", CACHE_FICHE_S)
    if s is not None:
        return s
    if m.group(2):
        data = await _overpass(geo, S.requete_id(int(m.group(2))))
        els = data.get("elements") if isinstance(data, dict) else None
        s = S.analyser(els[0]) if isinstance(els, list) and els else None
    else:
        inst = instances()
        i = int(m.group(3))
        if i >= len(inst):
            return None
        g = await _geotrek(geo, i, inst[i][0], inst[i][1], f"/api/v2/trek/{int(m.group(4))}/", {"language": "fr"})
        s = (S.geotrek({"results": [g]}, i, inst[i][0]) or [None])[0] if isinstance(g, dict) else None
    return _garde(geo, f"sortie:{sid}", s) if s else None


async def _profil(geo, pts: list[list[float]]) -> list[float | None]:
    if len(pts) < 2:
        return []
    pas = max(1, math.ceil(len(pts) / 150))
    ech = [[p[1], p[0]] for p in pts[::pas]][:150]
    zs: list[float | None] = []
    try:
        for i in range(0, len(ech), 50):
            part = ech[i:i + 50]
            status, _h, raw = await relais.fetch(geo, "GET", X.IGN_ALTI_URL, cap=relais.SMALL, timeout=15, params=X.alti_params(part))
            got = X.alti_parse(json.loads(raw), len(part)) if status == 200 else None
            if got is None:
                return []
            zs += got
    except NET:
        geo.diag("ign", False, "profil d'une sortie indisponible")
        return []
    return zs


async def _abris(geo, s: dict) -> list[dict]:
    if not s.get("points"):
        return []
    b = s["boite"]
    cle = f"refuges:{b[0]:.2f},{b[1]:.2f},{b[2]:.2f},{b[3]:.2f}"
    body = _lu(geo, cle, CACHE_REFUGES_S)
    if body is None:
        try:
            status, _h, raw = await relais.fetch(geo, "GET", relais.REFUGES_URL, cap=relais.MB, timeout=8, params={
                "bbox": f"{b[1] - 0.01:.4f},{b[0] - 0.01:.4f},{b[3] + 0.01:.4f},{b[2] + 0.01:.4f}",
                "type_points": "cabane,refuge,gite,pt_eau,bivouac", "format": "geojson"})
            body = json.loads(raw) if status == 200 else None
        except NET:
            body = None
        if body is None:
            geo.diag("refuges", False, "refuges.info indisponible")
            return []
        _garde(geo, cle, body)
    return S.refuges(body, s["points"])


@REGISTRY.route("GET", "/geo/sortie/{id}", level="carte")
async def sortie_fiche(geo, request):
    sid = request.match_info["id"]
    if sid.endswith(".gpx"):
        s = await _sortie(geo, sid[:-4])
        g = S.gpx(s) if s else None
        if g is None:
            return _ok({"ok": False, "error": "tracé incomplet" if s else "introuvable"}, 404)
        return web.Response(text=g, content_type="application/gpx+xml")
    s = await _sortie(geo, sid)
    if not s:
        return _ok({"ok": False, "error": "introuvable"}, 404)
    zs = await _profil(geo, s["points"])
    montee, descente = X.climb(zs) if zs else (s.get("montee_m"), None)
    hauts = [z for z in zs if z is not None]
    abris = await _abris(geo, s)
    credits = [CREDIT_OSM if s["source"] == "osm" else s["source"]] + ([CREDIT_REFUGES] if abris else [])
    if zs:
        credits.append("Altitudes : IGN")
    return _ok({"ok": True, **{k: v for k, v in s.items() if k != "boite"}, "profil": zs, "montee_m": montee, "descente_m": descente,
                "point_haut_m": round(max(hauts)) if hauts else None, "abris": abris, "gpx": S.gpx(s) is not None,
                "etat": "complet" if s["complet"] else "tracé incomplet", "credits": credits})


@REGISTRY.route("GET", "/geo/sortie/{id}/etapes", level="carte")
async def sortie_etapes(geo, request):
    jours = _nombre(request.query, "jours", 1, 30, 0.0)
    minutes = _nombre(request.query, "minutes_jour", 60, 720, 330.0)
    allure = _nombre(request.query, "allure", 1, 60, 0.0) or None
    s = await _sortie(geo, request.match_info["id"])
    if not s:
        return _ok({"ok": False, "error": "introuvable"}, 404)
    if not s["complet"]:
        return _ok({"ok": False, "error": "tracé incomplet"}, 404)
    return _ok({"ok": True, "etapes": S.etapes(s, minutes_jour=int(minutes), jours=int(jours) or None, allure=allure)})

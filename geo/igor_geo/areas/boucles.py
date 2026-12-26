"""Créer un parcours (Igor Sport, croquis 212) : des boucles qui partent d'un point et y reviennent, par le BRouter de la
maison (réglage `BROUTER_LOCAL` de geo.env). La position ne sort pas de la maison, et rien n'en est journalisé.

Niveau « carte » (compté dans le budget horaire d'un invité, `app.py`) :

  GET /geo/boucles?lat&lon&km≤50&montee=&terrain=tous|goudron|chemins|sentiers&sport=course|trail|randonnee&allure=&tour=
      → {ok, boucles: [{id, nom ("Par le sud"), distance_km, montee_m, temps_min, terrain: {goudron, chemin, sentier} %,
         hors_route %, connu %, points: [[lat, lon]…], sols: une lettre par point (g, c, s), profil: 150 altitudes}] ≤ 3, credits}

Huit directions sont essayées ; les trois meilleures (montée voulue, terrain, peu d'aller-retour) sont ajustées à la
distance. `tour` : d'autres directions. BRouter calcule à deux à la fois ; au bout du temps, on rend ce qu'on a.
"""
from __future__ import annotations

import asyncio
import json
import time

import aiohttp

from .. import boucles as B
from .. import sorties as S
from ..app import GeoError
from ..registry import REGISTRY
from . import relais
from .sorties import CREDIT_OSM, _nombre, _ok

KM_MAX = 50.0
TOUR_MAX = 20
JUSTE = .04  # à 4 % de la distance voulue, on n'ajuste plus
TROP_LOIN = .35  # une boucle plus fausse que cela n'est pas proposée
ESSAIS_S = 11.0  # plus de nouvelle direction après
TOTAL_S = 20.0  # plus d'ajustement après
LIMITE_S = 27.0  # tout calcul encore en cours est abandonné : l'application attend 30 s
ATTENTE_MAX = 4
CACHE_S = 3600
CAPS = (0, 180, 90, 270, 45, 225, 135, 315)
NET = (aiohttp.ClientError, asyncio.TimeoutError, relais.Refused, relais.TooLarge, ValueError)


class Injoignable(Exception):
    """BRouter ne répond pas (à ne pas confondre avec « aucun chemin ici »)."""


async def _calcule(geo, base: str, q: dict, rayon: float, cap: int, limite: float) -> dict | None:
    params = {"lonlats": f"{q['lon']:.5f},{q['lat']:.5f}", "profile": "igor-pied", "format": "geojson", "engineMode": "4", "alternativeidx": "0",
              "roundTripDistance": str(max(100, round(rayon))), "direction": str(cap), "roundTripPoints": "5",
              "profile:terrain": str(B.TERRAINS[q["terrain"]])}
    if q["montee"] is not None and q["montee"] <= 10 * q["km"]:
        params["profile:denivele"] = "60"  # presque plat voulu : la montée coûte
    try:
        async with asyncio.timeout(max(0, limite - time.monotonic())), geo.store.setdefault("boucles_places", asyncio.Semaphore(2)):
            status, _h, raw = await relais.fetch(geo, "GET", base + "/brouter", cap=8 * relais.MB, timeout=25, params=params)
    except NET as e:
        raise Injoignable from e
    if status >= 500:
        raise Injoignable
    if status != 200 or not raw.lstrip().startswith(b"{"):
        return None  # BRouter répond par une phrase quand aucun chemin ne passe
    try:
        return await asyncio.to_thread(lambda: B.analyser(json.loads(raw)))
    except ValueError:
        return None


async def _ajuste(geo, base: str, q: dict, cap: int, rayon: float, b: dict, t0: float) -> dict:
    """La même direction, le rayon corrigé jusqu'à la distance voulue ; rend la plus juste."""
    mieux, r, ici = b, rayon, b
    for _ in range(3):
        if abs(mieux["distance_km"] / q["km"] - 1) <= JUSTE or time.monotonic() - t0 > TOTAL_S:
            break
        r *= min(1.6, max(.6, q["km"] / ici["distance_km"]))
        try:
            suivant = await _calcule(geo, base, q, r, cap, t0 + LIMITE_S)
        except Injoignable:
            break
        if suivant is None:
            r *= .9
            continue
        ici = suivant
        if abs(ici["distance_km"] - q["km"]) < abs(mieux["distance_km"] - q["km"]):
            mieux = ici
    return mieux


async def dessine(geo, base: str, q: dict) -> list[dict]:
    t0 = time.monotonic()
    rayon = q["km"] * 1000 / 4.8
    decale = q["tour"] * 17 % 45

    async def essai(c: int):
        if time.monotonic() - t0 > ESSAIS_S:
            return None
        cap = (c + decale) % 360
        b = await _calcule(geo, base, q, rayon, cap, t0 + LIMITE_S)
        return (cap, b) if b else None

    tous = await asyncio.gather(*(essai(c) for c in CAPS), return_exceptions=True)
    trouves = [x for x in tous if isinstance(x, tuple)]
    if not trouves:
        if any(isinstance(x, Exception) for x in tous):
            raise Injoignable
        return []
    trouves.sort(key=lambda x: B.note(x[1], q["km"], q["montee"], q["terrain"]))
    out: dict[str, dict] = {}
    while trouves and len(out) < 3:
        lot, reste, noms = [], [], set(out)
        for x in trouves:  # une direction à la fois, tant qu'il manque des boucles
            n = B.nom(x[1])
            if len(lot) < 3 - len(out) and n not in noms:
                lot.append(x)
                noms.add(n)
            else:
                reste.append(x)
        if not lot:
            break
        for b in await asyncio.gather(*(_ajuste(geo, base, q, c, rayon, b, t0) for c, b in lot)):
            if abs(b["distance_km"] / q["km"] - 1) <= TROP_LOIN:
                out.setdefault(B.nom(b), b)
        trouves = reste
        if time.monotonic() - t0 > TOTAL_S:
            break
    return [_publique(n, b, q) for n, b in sorted(out.items(), key=lambda x: B.note(x[1], q["km"], q["montee"], q["terrain"]))]


def _publique(nom: str, b: dict, q: dict) -> dict:
    return {"id": B.ident(b), "nom": nom, **{k: v for k, v in b.items() if k != "repasse"},
            "temps_min": S.temps_estime(b["distance_km"], b["montee_m"] or 0, q["allure"], q["sport"])}


@REGISTRY.route("GET", "/geo/boucles", level="carte")
async def boucles(geo, request):
    p = request.query
    q = {"lat": _nombre(p, "lat", -90, 90), "lon": _nombre(p, "lon", -180, 180), "km": _nombre(p, "km", 1, KM_MAX),
         "montee": _nombre(p, "montee", 0, 4000), "allure": _nombre(p, "allure", 1, 60, 0.0) or None,
         "terrain": p.get("terrain", "tous"), "sport": p.get("sport", "course"), "tour": int(_nombre(p, "tour", 0, TOUR_MAX, 0.0))}
    if q["km"] is None or q["terrain"] not in B.TERRAINS or q["sport"] not in B.SPORTS:
        raise GeoError("requête refusée")
    base = relais.brouter_local()
    if base is None:
        return _ok({"ok": False, "error": "parcours pas encore installés"}, 503)
    cle = (round(q["lat"], 4), round(q["lon"], 4), *(q[k] for k in ("km", "montee", "allure", "terrain", "sport", "tour")))
    garde: dict = geo.store.setdefault("boucles_cache", {})
    for k in [k for k, (t, _l) in garde.items() if time.monotonic() - t > CACHE_S]:
        garde.pop(k, None)
    if cle in garde:
        liste = garde[cle][1]
    else:
        if geo.store.get("boucles_attente", 0) >= ATTENTE_MAX:
            return _ok({"ok": False, "error": "d'autres parcours se dessinent, réessayez dans un instant"}, 503)
        geo.store["boucles_attente"] = geo.store.get("boucles_attente", 0) + 1
        try:
            liste = await dessine(geo, base, q)
        except Injoignable:
            geo.diag("boucles", False, "BRouter injoignable")
            return _ok({"ok": False, "error": "calcul des parcours injoignable"}, 502)
        finally:
            geo.store["boucles_attente"] -= 1
        geo.diag("boucles", True, f"{len(liste)} boucle(s)")
        if liste:
            while len(garde) >= 30:
                garde.pop(next(iter(garde)))
            garde[cle] = (time.monotonic(), liste)
    return _ok({"ok": True, "boucles": liste, "credits": [CREDIT_OSM]})

"""Le long du trajet (croquis 157, conception `architecture/2026-12-21-le-long-du-trajet.md`, § 4.1 et § 4.5) : le
réseau. `POST /geo/call/route_le_long` (niveau `carte` : le téléphone et l'autoradio le demandent par leur porte) et
`GET /geo/overpass/etat` (niveau `site`).

Ordre des sources : l'Overpass de la maison (`relais.overpass_ordre`, 9 s), puis les miroirs publics, puis, seulement si
aucun tronçon n'a répondu, `searchAlongRoute` de TomTom (clé côté serveur). Les prix viennent du ministère (gratuit).
Chaque réponse dit `sources` (`maison` | `miroir` | `tomtom`) et `degrade`. Les compteurs (7 jours, en mémoire) donnent
la part des recherches servies par la maison. Rien n'est écrit sur disque ; le journal ne dit ni position, ni lieu."""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import os
import re
import time
from typing import Any

import voluptuous as vol
from aiohttp import web

import car as C
import extras as X

from .. import cv
from .. import le_long as L
from ..registry import CURRENT_WHO, REGISTRY
from . import relais
from .lieux import NET_ERRORS
from .routes import key

CAP = 16 * relais.MB
OVERPASS_TRY_S = 8.0
OVERPASS_MAISON_S = 9.0
BUDGET_S = 18.0            # le site coupe un service à 60 s ; l'écran n'attend pas plus de 20 s
TOMTOM_S = 6.0
CONCURRENT = 2             # tronçons demandés en même temps
CACHE_S, CACHE_MAX = 600.0, 400
PAR_MINUTE = 10
COMPTEURS_S = 7 * 86400
ETAT_MAX = 64 * 1024
CARBURANTS = ["gazole", "sp95", "sp98", "e10", "e85", "gplc"]


def _coord(v):
    """[lon, lat] fini, dans les bornes du monde."""
    if not isinstance(v, (list, tuple)) or len(v) != 2:
        raise vol.Invalid("un point est [lon, lat]")
    lon, lat = (float(x) for x in v)
    if not (math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90):
        raise vol.Invalid("point hors du monde")
    return [lon, lat]


SCHEMA = vol.Schema({
    vol.Required("v"): 1,
    vol.Required("points"): vol.All(list, vol.Length(min=2, max=400), [_coord]),
    vol.Optional("position"): _coord,
    vol.Optional("vitesse_kmh"): vol.All(vol.Coerce(float), vol.Range(min=0, max=250)),
    vol.Required("depart_ms"): vol.All(int, vol.Range(min=0, max=10 ** 14)),
    vol.Required("genres"): vol.All(list, vol.Length(min=1, max=6), [vol.In(list(L.GENRES))]),
    vol.Optional("q"): vol.All(cv.string, vol.Length(max=80)),
    vol.Optional("carburant"): vol.In(CARBURANTS),
    vol.Optional("ouvert_au_passage", default=False): cv.boolean,
    vol.Optional("sans_detour", default=False): cv.boolean,
    vol.Optional("max", default=60): vol.All(int, vol.Range(min=1, max=60)),
})


def _state(geo) -> dict:
    st = geo.store.get("le_long")
    if st is None:
        st = geo.store["le_long"] = {"mirror": 0, "cache": {}, "sem": None, "quota": {}}
    if st["sem"] is None:
        st["sem"] = asyncio.Semaphore(CONCURRENT)
    return st


def compteurs(geo) -> dict[str, int]:
    """Combien de recherches chaque source a servies ces 7 derniers jours."""
    book = geo.store.setdefault("le_long_compteurs", [])
    limite = time.time() - COMPTEURS_S
    book[:] = [x for x in book if x[0] >= limite][-5000:]
    out = {"maison": 0, "miroir": 0, "tomtom": 0}
    for _, s in book:
        if s in out:
            out[s] += 1
    return out


def _compter(geo, sources: set[str]) -> None:
    book = geo.store.setdefault("le_long_compteurs", [])
    now = time.time()
    for s in sources:
        book.append((now, s))


def _trop(geo) -> bool:
    """10 demandes par minute et par appareil (ou personne)."""
    q = _state(geo)["quota"]
    who = CURRENT_WHO.get() or "?"
    now = time.monotonic()
    if len(q) > 1000:
        for k in [k for k, v in q.items() if not v or now - v[-1] > 60]:
            q.pop(k, None)
    times = [t for t in q.get(who, []) if now - t < 60]
    if len(times) >= PAR_MINUTE:
        q[who] = times
        return True
    times.append(now)
    q[who] = times
    return False


def _cle(ligne: list, genres: list[str], q: str | None) -> str:
    """La clé d'un tronçon : sa ligne arrondie au millième (≈ 100 m), les genres, l'enseigne."""
    txt = ";".join(f"{p[0]:.3f},{p[1]:.3f}" for p in ligne) + "|" + ",".join(sorted(genres)) + "|" + (q or "")
    return hashlib.sha1(txt.encode()).hexdigest()


async def _overpass(geo, ligne: list, genres: list[str], q: str | None, deadline: float):
    """(lieux, aires, source) d'un tronçon, gardés 10 min ; None si aucun Overpass n'a répondu."""
    st = _state(geo)
    ck = _cle(ligne, genres, q)
    hit = st["cache"].get(ck)
    if hit and time.monotonic() - hit[0] < CACHE_S:
        return hit[1]
    got = await overpass_json(geo, L.requete(genres, ligne, q), deadline)
    if got is None:
        return None
    lieux, aires = await asyncio.to_thread(L.lire, got[0], genres, q)
    out = (lieux, aires, got[1])
    if len(st["cache"]) >= CACHE_MAX:
        st["cache"].pop(next(iter(st["cache"])))
    st["cache"][ck] = (time.monotonic(), out)
    return out


async def overpass_json(geo, requete: str, deadline: float) -> tuple[dict, str] | None:
    """(la réponse, `maison` ou `miroir`) du premier Overpass qui répond, la maison d'abord ; None si aucun."""
    st = _state(geo)
    loop = asyncio.get_running_loop()
    async with st["sem"]:
        for url in relais.overpass_ordre(st):
            left = deadline - loop.time()
            if left < 1.0:
                break
            maison = relais.est_maison(url)
            try:
                status, _h, body = await relais.fetch(geo, "POST", url, data={"data": requete}, cap=CAP,
                                                      timeout=min(OVERPASS_MAISON_S if maison else OVERPASS_TRY_S, left))
                if status == 200:
                    data = await asyncio.to_thread(json.loads, body)
                    remark = str(data.get("remark") or "") if isinstance(data, dict) else "?"
                    if isinstance(data, dict) and not any(w in remark for w in ("runtime error", "timed out", "out of memory")):
                        return data, "maison" if maison else "miroir"
                geo.diag("le_long", False, f"Overpass {url.split('/')[2]} a répondu {status}")
            except NET_ERRORS as err:
                geo.diag("le_long", False, f"Overpass {url.split('/')[2]} injoignable ({type(err).__name__})")
            if not maison:
                st["mirror"] += 1
    return None


async def _tomtom(geo, pts: list, cum: list, genres: list[str]) -> list[dict] | None:
    tk = key(geo, "traffic_key")
    if not tk:
        return None
    from .voiture import car_client
    car = car_client(geo)
    ligne = C.thin(pts, cum, L.MAX_ROUTE_M, 150)
    choisis = [g for g in genres if L.GENRES[g] in C.TOMTOM_KINDS][:3]
    if not choisis:
        return None
    try:
        got = await asyncio.wait_for(asyncio.gather(*(car.tomtom_along(L.GENRES[g], ligne, tk) for g in choisis),
                                                    return_exceptions=True), timeout=TOMTOM_S)
    except asyncio.TimeoutError:
        return None
    out, ok = [], False
    for g, trouves in zip(choisis, got):
        if isinstance(trouves, BaseException):
            continue
        ok = True
        out += L.de_tomtom(trouves, g)
    return out if ok else None


async def _stations(geo, pts: list) -> list[dict]:
    """Les stations du ministère le long de la route (même cache que `route_along`, 10 min par lieu)."""
    from .voiture import car_client
    c = geo.store.setdefault("g3_fuel", {})
    seen: dict[str, dict] = {}
    for p in X.sample_every(pts, 12000)[:14]:
        lon, lat = p[0], p[1]
        where = (round(lat, 3), round(lon, 3), 7000)
        hit = c.get(where)
        if hit and time.monotonic() - hit[0] < 600:
            stations = hit[1]
        else:
            try:
                stations = await asyncio.wait_for(car_client(geo).fuel(lat, lon, 7000), timeout=6)
            except Exception:  # noqa: BLE001 — ce bout de route sans prix
                continue
            c[where] = (time.monotonic(), stations)
        for s in stations if isinstance(stations, list) else []:
            try:
                float(s["lat"]), float(s["lon"])
            except (KeyError, TypeError, ValueError):
                continue
            seen[str(s.get("id") or f"{s.get('lat')},{s.get('lon')}")] = s
    return list(seen.values())


def _tz(geo) -> str:
    return geo.opt("time_zone") or "Europe/Paris"


@REGISTRY.call("route_le_long", SCHEMA, level="carte")
async def route_le_long(geo, data):
    if _trop(geo):
        from ..app import GeoError
        raise GeoError("trop de demandes : une recherche le long du trajet toutes les 6 s au plus", 429)
    pts = L.depuis(data["points"], data.get("position"))
    cum = L.cumul(pts)
    genres = list(dict.fromkeys(data["genres"]))
    q = L.nettoie_q(data.get("q"))
    loop = asyncio.get_running_loop()
    deadline = loop.time() + BUDGET_S
    troncons = L.troncons(pts, cum)
    got = await asyncio.gather(*(_overpass(geo, ligne, genres, q, deadline) for _, _, ligne in troncons))
    sources: set[str] = set()
    lieux: dict[str, dict] = {}
    aires: list[dict] = []
    manque = 0
    for g in got:
        if g is None:
            manque += 1
            continue
        sources.add(g[2])
        aires += g[1]
        for l in g[0]:
            lieux.setdefault(l["id"], l)
    found = list(lieux.values())
    if troncons and manque == len(troncons):
        tt = await _tomtom(geo, pts, cum, genres)
        if tt is not None:
            sources.add("tomtom")
            found = tt
    if "carburant" in genres:
        try:
            found = L.avec_prix(found, await _stations(geo, C.thin(pts, cum, L.MAX_ROUTE_M, 400)), pts)
        except Exception:  # noqa: BLE001 — sans prix, la liste reste
            geo.diag("le_long", False, "prix du carburant indisponibles")
    carb = data.get("carburant")
    if carb:
        found = [l for l in found if l.get("source") != "ministere" or (l.get("prix") or {}).get(carb) is not None]
    places = L.placer(found, aires, pts, cum, depart_ms=data["depart_ms"], vitesse_kmh=data.get("vitesse_kmh") or 0,
                      fuseau=_tz(geo))
    total = len(places)
    places = L.filtrer(places, ouvert_au_passage=data["ouvert_au_passage"], sans_detour=data["sans_detour"], max_=data["max"])
    degrade = manque > 0 or "maison" not in sources
    _compter(geo, sources)
    geo.diag("le_long", not degrade, f"{len(places)} lieu(x) sur {len(troncons)} tronçon(s), sources {sorted(sources) or 'aucune'}")
    return {"ok": True, "a": int(time.time() * 1000), "lieux": places, "sources": sorted(sources), "degrade": degrade,
            "tronque": total > len(places) or cum[-1] > L.MAX_ROUTE_M}


# ----- l'état d'Overpass (planche C du croquis 157) -----

_DEPUIS = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}")


def _etat_fichier(dossier) -> tuple[list[str] | None, dict | None, dict | None]:
    """`pays`, `disque` et `construction` ({depuis: AAAA-MM-JJTHH:MM} ou None) de l'état d'Overpass ; rien d'autre. Le fichier est `overpass-etat.json` du dossier d'igor-geo
    (écrit chaque quart d'heure par la minuterie de vm-igor, `etat-overpass.sh`), ou celui que nomme `OVERPASS_ETAT`."""
    chemin = os.environ.get("OVERPASS_ETAT") or str(dossier / "overpass-etat.json")
    try:
        with open(chemin, "rb") as f:
            raw = f.read(ETAT_MAX + 1)
        if len(raw) > ETAT_MAX:
            return None, None, None
        d = json.loads(raw.decode("utf-8"))
    except (OSError, ValueError, UnicodeDecodeError):
        return None, None, None
    if not isinstance(d, dict):
        return None, None, None
    pays = d.get("pays")
    pays = [str(p)[:40] for p in pays if isinstance(p, str)][:50] if isinstance(pays, list) else None
    disque = d.get("disque")
    if isinstance(disque, dict):
        disque = {k: disque[k] for k in ("utilise_go", "libre_go", "total_go")
                  if isinstance(disque.get(k), (int, float)) and math.isfinite(disque[k])} or None
    else:
        disque = None
    c = d.get("construction")
    depuis = c.get("depuis") if isinstance(c, dict) else None
    construction = {"depuis": depuis} if isinstance(depuis, str) and _DEPUIS.fullmatch(depuis) else None
    return pays, disque, construction


@REGISTRY.route("GET", "/geo/overpass/etat", level="site")
async def overpass_etat(geo, request):
    local = relais.overpass_local()
    repond = ms = donnees = None
    if local:
        t0 = time.monotonic()
        try:
            status, _h, body = await relais.fetch(geo, "POST", local, data={"data": "[out:json][timeout:5];is_in(48.85,2.35);out ids;"},
                                                  cap=relais.MB, timeout=5)
            repond = status == 200
        except NET_ERRORS:
            repond = False
        ms = int((time.monotonic() - t0) * 1000)
        try:
            status, _h, body = await relais.fetch(geo, "GET", relais.overpass_local_timestamp(local), cap=1024, timeout=5)
            if status == 200:
                txt = body.decode("utf-8", "replace").strip()[:40]
                donnees = txt if txt and all(c.isalnum() or c in "-:TZ." for c in txt) else None
        except NET_ERRORS:
            pass
    pays, disque, construction = await asyncio.to_thread(_etat_fichier, geo.data_dir)
    return web.json_response({"ok": True, "repond": repond, "ms": ms, "donnees_du": donnees, "part_maison": compteurs(geo),
                              "pays": pays, "disque": disque, "construction": construction})

"""Les alertes et les aires le long du trajet (croquis 247) : le réseau.

`route_alertes` : ce qui est signalé sur les 50 prochains kilomètres de la route que le téléphone guide (TomTom ; HERE
quand TomTom ne donne rien). Deux demandes de trafic au plus par appel, gardées une minute. `route_aires` : les aires de
notre côté de la route, avec le prix du gazole et leurs commerces (l'Overpass de la maison d'abord), gardées six heures.
Le journal ne dit ni position ni lieu."""
from __future__ import annotations

import asyncio
import time

import aiohttp
import voluptuous as vol

import here as HE
import traffic as T

from .. import alertes as A
from .. import le_long as L
from ..registry import CURRENT_WHO, REGISTRY
from .le_long import _coord, _cle, overpass_json
from .routes import NET_ERRORS, key

PAR_MINUTE = 6
TRAFIC_S = 60.0
AIRES_S = 6 * 3600.0
AIRES_MAX = 300
PRIX_S = 1800.0
PRIX_MAX = 300
BUDGET_AIRES_S = 18.0

SCHEMA = vol.Schema({
    vol.Required("v"): 1,
    vol.Required("points"): vol.All(list, vol.Length(min=2, max=400), [_coord]),
    vol.Optional("position"): _coord,
})


def _quota(geo, nom: str) -> None:
    """6 demandes par minute, par service et par appareil."""
    q = geo.store.setdefault("alertes_quota", {})
    now = time.monotonic()
    if len(q) > 1000:
        for k in [k for k, v in q.items() if not v or now - v[-1] > 60]:
            q.pop(k, None)
    who = (nom, CURRENT_WHO.get() or "?")
    times = [t for t in q.get(who, []) if now - t < 60]
    if len(times) >= PAR_MINUTE:
        from ..app import GeoError
        raise GeoError("trop de demandes", 429)
    q[who] = [*times, now]


async def _tomtom(geo, tk: str, boite) -> list[dict] | None:
    try:
        async with geo.session().get(T.INCIDENTS_URL, params=T.incidents_box_params(tk, boite), timeout=aiohttp.ClientTimeout(total=10)) as r:
            if r.status != 200:
                geo.diag("alertes", False, f"TomTom a répondu {r.status}")
                return None
            body = await r.json(content_type=None)
    except NET_ERRORS as err:
        geo.diag("alertes", False, f"TomTom : {type(err).__name__}")
        return None
    return await asyncio.to_thread(T.parse_incidents, body, None)


async def _here(geo, hk: str, boite) -> list[dict] | None:
    o, s, e, n = boite
    lat, lon = (s + n) / 2, (o + e) / 2
    rayon = L.cumul([[lon, lat], [e, n]])[-1] / 1000
    status, body = await geo.here_get("incidents", HE.INCIDENTS_URL, HE.incidents_params(hk, lat, lon, rayon))
    return await asyncio.to_thread(HE.parse_incidents, body, None) if status == 200 and body is not None else None


async def _boite(geo, boite) -> tuple[list[dict], str] | None:
    c = geo.store.setdefault("alertes_trafic", {})
    now = time.monotonic()
    for k in [k for k, v in c.items() if now - v[0] >= TRAFIC_S]:
        c.pop(k, None)
    if boite in c:
        return c[boite][1]
    got = None
    for nom, cle, lit in (("tomtom", key(geo, "traffic_key"), _tomtom), ("here", key(geo, "here_key"), _here)):
        if cle:
            vus = await lit(geo, cle, boite)
            if vus is not None:
                got = (vus, nom)
                break
    if got:
        c[boite] = (now, got)
    return got


@REGISTRY.call("route_alertes", SCHEMA, level="carte")
async def route_alertes(geo, data):
    _quota(geo, "alertes")
    pts = data["points"]
    cum = L.cumul(pts)
    ici = A.ici(pts, cum, data.get("position"))
    got = await asyncio.gather(*(_boite(geo, b) for b in dict.fromkeys(A.boites(*_devant(pts, cum, ici)))))
    lus = [g for g in got if g]
    incidents = {f"{i.get('id')}|{i.get('kind')}": i for g in lus for i in g[0]}
    alertes = await asyncio.to_thread(A.placer, list(incidents.values()), pts, cum, ici)
    sources = {g[1] for g in lus}
    if lus:
        geo.diag("alertes", True, f"{len(alertes)} alerte(s)")
    return {"ok": bool(lus), "a": int(time.time() * 1000), "alertes": alertes, "source": "tomtom" if "tomtom" in sources else next(iter(sources), None),
            "complet": len(lus) == len(got)}


def _devant(pts: list, cum: list[float], ici: float) -> tuple[list, list[float]]:
    """La route à partir de la voiture (un point avant elle compris)."""
    i = max(0, next((k for k, d in enumerate(cum) if d > ici), len(cum) - 1) - 1)
    i = min(i, len(pts) - 2)
    return pts[i:], [d - cum[i] for d in cum[i:]]


async def _aires(geo, ligne: list, deadline: float):
    c = geo.store.setdefault("alertes_aires", {})
    ck = _cle(ligne, ["aires+"], None)
    hit = c.get(ck)
    if hit and time.monotonic() - hit[0] < AIRES_S:
        return hit[1]
    got = await overpass_json(geo, A.requete_aires(ligne), deadline)
    if got is None:
        return None
    vus = await asyncio.to_thread(A.lire_aires, got[0])
    if len(c) >= AIRES_MAX:
        c.pop(next(iter(c)))
    c[ck] = (time.monotonic(), vus)
    return vus


async def _prix(geo, aire: dict) -> None:
    from .voiture import car_client
    c = geo.store.setdefault("alertes_prix", {})
    ou = (round(aire["lat"], 3), round(aire["lon"], 3))
    hit = c.get(ou)
    if hit and time.monotonic() - hit[0] < PRIX_S:
        aire["gazole"] = hit[1]
        return
    try:
        stations = await asyncio.wait_for(car_client(geo).fuel(aire["lat"], aire["lon"], 1000), timeout=6)
    except Exception:  # noqa: BLE001 — une aire sans prix reste une aire
        return
    if len(c) >= PRIX_MAX:
        c.pop(next(iter(c)))
    aire["gazole"] = A.prix_de(aire, stations)
    c[ou] = (time.monotonic(), aire["gazole"])


@REGISTRY.call("route_aires", SCHEMA, level="carte")
async def route_aires(geo, data):
    _quota(geo, "aires")
    pts = data["points"]
    cum = L.cumul(pts)
    ici = A.ici(pts, cum, data.get("position"))
    deadline = asyncio.get_running_loop().time() + BUDGET_AIRES_S
    devant, dcum = _devant(pts, cum, ici)
    got = await asyncio.gather(*(_aires(geo, ligne, deadline) for _, _, ligne in L.troncons(devant, dcum, max_m=A.AIRES_M)))
    lus = [g for g in got if g is not None]
    aires = await asyncio.to_thread(A.placer_aires, [a for g in lus for a in g[0]], [x for g in lus for x in g[1]], pts, cum, ici)
    await asyncio.gather(*(_prix(geo, a) for a in aires if a["services"]))
    for a in aires:
        a.pop("box")
    return {"ok": bool(lus), "a": int(time.time() * 1000), "aires": aires}

"""La voiture pour Explorer (partie G3) : Igor la guide (services `car_*`,
`route_along`), sa destination, sa position, ses radars, sa météo et la
voiture garée.

Repris de l'intégration (`_async_register_car`, `weather.py`, vue `car/parked`) :
mêmes schémas, mêmes réponses. Ce qui venait de Home Assistant :
- la position (traceur) : la dernière position de l'autoradio relayée par le site,
  sinon la fin de son dernier trajet ;
- l'input_text de destination (et le virage, la voix) : un état d'igor-geo
  (`GET /geo/car/destination`, écrit par les services et par `car_set`) ;
  la destination est gardée dans `voiture.json` ;
- le Store des radars : `radars.json` ;
- les zones de Home Assistant : la maison (`home` d'options.json) et les
  `zones` d'options.json ([{name, lat, lon}]) s'il y en a."""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import logging
import math
import os
import time
from typing import Any
from zoneinfo import ZoneInfo

import aiohttp
import voluptuous as vol
from aiohttp import web

import car as C
import extras as X
import here as HE
import traffic as T

from .. import cv
from ..core import USER_AGENT
from ..registry import REGISTRY, level_at_least
from . import open_meteo as OM
from . import trips
from .routes import key

_LOGGER = logging.getLogger("igor_geo.voiture")

CAR_GO_SCHEMA = vol.Schema(
    {
        vol.Optional("query"): vol.All(cv.string, vol.Length(max=200)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("name"): vol.All(cv.string, vol.Length(max=80)),
        vol.Optional("choice"): vol.All(vol.Coerce(int), vol.Range(min=1, max=5)),
        vol.Optional("stop", default=False): cv.boolean,
        vol.Optional("avoid", default=[]): vol.All(cv.ensure_list, [vol.In(["motorways", "tolls", "ferries"])]),
        vol.Optional("reroute", default=False): cv.boolean,
    }
)
CAR_NEARBY_SCHEMA = vol.Schema(
    {
        vol.Required("kind"): vol.All(cv.string, vol.Length(max=60)),
        vol.Optional("count", default=3): vol.All(vol.Coerce(int), vol.Range(min=1, max=15)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
    }
)
CAR_STOP_SCHEMA = vol.Schema(
    {
        vol.Optional("choice"): vol.All(vol.Coerce(int), vol.Range(min=1, max=5)),
        vol.Optional("query"): vol.All(cv.string, vol.Length(max=200)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("name", default="étape"): vol.All(cv.string, vol.Length(max=80)),
    }
)
CAR_SEARCH_SCHEMA = vol.Schema(
    {
        vol.Required("query"): vol.All(cv.string, vol.Length(max=200)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("limit", default=6): vol.All(vol.Coerce(int), vol.Range(min=1, max=10)),
    }
)
CAR_FIX_DUPLICATES_SCHEMA = vol.Schema(
    {
        vol.Optional("dry_run", default=True): cv.boolean,
        vol.Optional("match", default="peugeot_407"): vol.All(cv.string, vol.Length(min=3, max=60)),
    }
)
ROUTE_ALONG_SCHEMA = vol.Schema(
    {
        vol.Required("points"): vol.All(cv.ensure_list, vol.Length(min=2, max=400), [vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])]),
        vol.Optional("fuel", default=True): cv.boolean,
    }
)
CAR_CAMERAS_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=15): vol.All(vol.Coerce(float), vol.Range(min=1, max=50)),
    }
)
CAR_LIMIT_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("heading"): vol.All(vol.Coerce(float), vol.Range(min=0, max=360)),
    }
)
CAR_POIS_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=3): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=20)),
        vol.Optional("kinds", default="fuel,rest"): vol.All(cv.string, vol.Length(max=400)),
    }
)
CAR_FUEL_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=3): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=20)),
    }
)
# Ce que la carte écrivait dans ses input_text : la destination, la flèche du virage, la voix.
CAR_SET_SCHEMA = vol.Schema(
    {
        vol.Required("what"): vol.In(["destination", "turn", "voice"]),
        vol.Required("value"): vol.All(cv.string, vol.Length(max=255)),
    }
)
CAR_LAST_S = 1200
STATE_FILE = "voiture.json"
RADARS_FILE = "radars.json"


# ----- l'heure locale (l'intégration prenait celle de Home Assistant) -----
def _tz(geo):
    try:
        return ZoneInfo(geo.opt("time_zone") or "Europe/Paris")
    except Exception:  # noqa: BLE001 — un nom de fuseau faux : celui du système
        return None


def arrival(geo, seconds: float) -> str:
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=seconds)).astimezone(_tz(geo)).strftime("%H:%M")


# ----- le client de la voiture (car.py) -----
def car_client(geo) -> C.Car:
    car = geo.store.get("car_client")
    if car is None:
        async def fetch(method: str, url: str, params: dict | None, data, json_body=None):
            async with geo.session().request(
                method, url, params=params, data=data, json=json_body,
                headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
                timeout=aiohttp.ClientTimeout(total=25),
            ) as r:
                if r.status != 200:
                    try:
                        body = (await r.text())[:200].replace("\n", " ").strip()
                    except Exception:  # noqa: BLE001 — un corps illisible
                        body = ""
                    raise RuntimeError(f"{url} answered {r.status}: {body}")
                return await r.json(content_type=None)

        car = geo.store["car_client"] = C.Car(fetch, lambda: key(geo, "traffic_key"))
    return car


# ----- la position de la voiture -----
async def car_fix(geo) -> dict | None:
    """La position la plus fraîche de la voiture : {lat, lon, at (ms), speed?, source}.
    La position relayée par le site (l'autoradio), sinon la fin du dernier trajet de l'autoradio.
    Seulement au niveau « tout » : au niveau « carte », igor-geo ne sait rien de la voiture
    (sinon une distance renvoyée par une recherche suffirait à la situer)."""
    if not level_at_least("tout"):
        return None
    live = geo.last_position("autoradio")
    try:
        end = await asyncio.to_thread(trips.last_end, geo, "autoradio")
    except Exception:  # noqa: BLE001 — la base des trajets illisible : la position seule
        _LOGGER.exception("fin du dernier trajet")
        end = None
    if live and (end is None or float(live.get("at") or 0) >= end["at"]):
        return {**live, "source": "position"}
    if end:
        return {**end, "source": "trajet"}  # pas de vitesse : la voiture s'est arrêtée là
    return None


async def car_position(geo) -> list[float] | None:
    """[lon, lat] de la voiture, ou None (comme _car_position)."""
    f = await car_fix(geo)
    return [float(f["lon"]), float(f["lat"])] if f else None


# ----- l'état de la voiture (ce que gardaient les input_text) -----
def _state(geo) -> dict:
    s = geo.store.get("car_state")
    if s is None:
        s = {"destination": "", "turn": "", "voice": "", "at": 0}
        try:
            saved = json.loads(geo.path(STATE_FILE).read_text(encoding="utf-8"))
            if isinstance(saved, dict) and isinstance(saved.get("destination"), str):
                s["destination"] = saved["destination"][:255]
                s["at"] = int(saved.get("at") or 0)
        except (FileNotFoundError, ValueError):
            pass
        geo.store["car_state"] = s
    return s


def write(geo, what: str, value: str) -> None:
    s = _state(geo)
    s[what] = str(value)[:255]
    s["at"] = int(time.time() * 1000)
    if what == "destination":  # le virage et la voix passent ; la destination survit au redémarrage
        p = geo.path(STATE_FILE)
        tmp = p.with_name(p.name + ".tmp")
        tmp.write_text(json.dumps({"destination": s["destination"], "at": s["at"]}), encoding="utf-8")
        os.replace(tmp, p)


def destination(geo) -> dict | None:
    return C.parse_destination(_state(geo)["destination"])


@REGISTRY.route("GET", "/geo/car/destination", level="tout")
async def get_destination(geo, request):
    """Ce que lisait la carte dans les input_text : la destination (et son sens), le virage, la voix."""
    s = _state(geo)
    return web.json_response({"destination": s["destination"], "parsed": C.parse_destination(s["destination"]),
                              "turn": s["turn"], "voice": s["voice"], "at": s["at"]},
                             headers={"Cache-Control": "no-store"})


@REGISTRY.call("car_set", CAR_SET_SCHEMA, level="tout")
async def car_set(geo, data):
    """La carte écrit la destination, le virage ou la voix (avant : input_text.set_value)."""
    write(geo, data["what"], data["value"])
    return {"ok": True}


# ----- les lieux connus (avant : les zones de Home Assistant) -----
def _zones(geo) -> list[dict]:
    out = []
    for z in geo.options.get("zones") or []:
        try:
            out.append({"name": str(z["name"])[:60], "lat": float(z["lat"]), "lon": float(z["lon"])})
        except (KeyError, TypeError, ValueError):
            continue
    return out


def zone(geo, query: str) -> dict | None:
    q = C.fold(query)
    if q in C.HOME_WORDS or q.removeprefix("a ").removeprefix("la ") in C.HOME_WORDS:
        if geo.home:
            return {"lat": geo.home[0], "lon": geo.home[1], "name": "Maison"}
    said = {w for w in q.split() if w not in C.SMALL_WORDS}
    if not said:
        return None
    for z in _zones(geo):
        nw = {w for w in C.fold(z["name"]).split() if w not in C.SMALL_WORDS}
        if nw and nw == said:
            return dict(z)
    return None


# ----- Igor guide la voiture -----
def _matches(found: list[dict]) -> list[str]:
    return [f"{i + 1}. {p['name']} ({p['address']})" for i, p in enumerate(found[:4])]


@REGISTRY.call("car_go", CAR_GO_SCHEMA, level="tout")
async def car_go(geo, data):
    car = car_client(geo)
    if data["stop"]:
        write(geo, "destination", "")
        return {"ok": True, "stopped": True}
    pos = await car_position(geo)
    avoid = data["avoid"]
    choice = data.get("choice")
    if choice:
        at, found = geo.store.get("car_go_found") or (0.0, [])
        if not found or time.monotonic() - at > CAR_LAST_S or choice > len(found):
            return {"ok": False, "error": "la liste des lieux proposés est périmée : redemander le lieu"}
        dest = found[choice - 1]
    elif data["reroute"] and not data.get("query"):
        now_dest = destination(geo)
        if not now_dest:
            return {"ok": False, "error": "pas de trajet en cours"}
        write(geo, "destination", C.format_destination(now_dest, now_dest.get("via") or [], avoid))
        out = {"ok": True, "rerouted": True, "destination": now_dest["name"], "avoiding": avoid}
        out.update(await _trip(geo, pos, now_dest, avoid))
        return out
    elif data.get("latitude") is not None and data.get("longitude") is not None:
        dest = {"lat": data["latitude"], "lon": data["longitude"], "name": data.get("name") or "destination"}
    else:
        query = str(data.get("query") or "").strip()
        if not query:
            return {"ok": False, "error": "où aller ?"}
        dest = zone(geo, query)
        if dest is None:
            try:
                found = await car.geocode(query, pos)
            except Exception:  # noqa: BLE001 — pas d'internet, service occupé
                return {"ok": False, "error": "recherche de lieu impossible (pas d'internet ?)"}
            if not found:
                return {"ok": False, "error": f"aucun lieu trouvé pour « {query} »"}
            dest, ask = C.pick_place(query, found)
            if ask or any(C.fold(p.get("name") or "") == C.fold(dest.get("name") or "") for p in found[1:]):
                geo.store["car_go_found"] = (time.monotonic(), (ask or found)[:5])
                return {"ok": True, "asked": True, "other_matches": _matches(ask or found)}
    write(geo, "destination", C.format_destination(dest, (), avoid))
    out: dict = {"ok": True, "destination": {k: dest.get(k) for k in ("name", "address", "lat", "lon") if dest.get(k) is not None}}
    if avoid:
        out["avoiding"] = avoid
    if pos:
        try:
            r = await car.route([pos, [dest["lon"], dest["lat"]]], steps=False)
        except Exception:  # noqa: BLE001
            r = None
        if r:
            out["distance_km"] = round(r["distance"] / 1000, 1)
            out["minutes"] = round(r["duration"] / 60)
            out["arrival"] = arrival(geo, r["duration"])
    else:
        out["note"] = "position de la voiture inconnue : le GPS calculera l'itinéraire dès qu'il l'aura"
    return out


@REGISTRY.call("car_nearby", CAR_NEARBY_SCHEMA)
async def car_nearby(geo, data):
    kind = C.kind_of(data["kind"])
    if not kind:
        return {"ok": False, "error": "je ne sais pas chercher ça", "kinds": sorted(C.KINDS)}
    pos = await car_position(geo)
    if data.get("latitude") is not None and data.get("longitude") is not None:
        pos = [float(data["longitude"]), float(data["latitude"])]
    if not pos:
        return {"ok": False, "error": "position de la voiture inconnue"}
    try:
        out = await car_client(geo).nearby(kind, pos, destination(geo) if level_at_least("tout") else None, data["count"])
    except Exception:  # noqa: BLE001 — services occupés
        return {"ok": False, "error": "recherche impossible pour l'instant (service OpenStreetMap occupé ou pas d'internet)"}
    for i, p in enumerate(out.get("places") or [], 1):
        p["choice"] = i
    if level_at_least("tout"):  # le choix que reprend car_stop (niveau « tout »)
        geo.store["car_last_places"] = (time.monotonic(), out.get("places") or [])
    return out


@REGISTRY.call("car_stop", CAR_STOP_SCHEMA, level="tout")
async def car_stop(geo, data):
    car = car_client(geo)
    if data.get("latitude") is not None and data.get("longitude") is not None:
        stop = {"lat": data["latitude"], "lon": data["longitude"], "name": data["name"]}
    elif str(data.get("query") or "").strip():
        query = str(data["query"]).strip()
        stop = zone(geo, query)
        if stop is None:
            try:
                found = await car.geocode(query, await car_position(geo))
            except Exception:  # noqa: BLE001
                return {"ok": False, "error": "recherche de lieu impossible (pas d'internet ?)"}
            if not found:
                return {"ok": False, "error": f"aucun lieu trouvé pour « {query} »"}
            stop, ask = C.pick_place(query, found)
            if ask or any(C.fold(p.get("name") or "") == C.fold(stop.get("name") or "") for p in found[1:]):
                geo.store["car_go_found"] = (time.monotonic(), (ask or found)[:5])
                return {"ok": False, "ambiguous": True, "other_matches": _matches(ask or found),
                        "note": "plusieurs lieux du même nom : demander lequel, puis car_stop avec choice"}
    else:
        at, places = geo.store.get("car_last_places") or (0, [])
        n = data.get("choice") or 1
        if not places or time.monotonic() - at > CAR_LAST_S or n > len(places):
            return {"ok": False, "error": "aucun lieu proposé récemment : chercher d'abord (car_nearby)"}
        p = places[n - 1]
        stop = {"lat": p["lat"], "lon": p["lon"], "name": p["name"]}
    dest = destination(geo)
    if not dest:
        write(geo, "destination", C.format_destination(stop))
        return {"ok": True, "guided_to": stop["name"], "note": "pas d'itinéraire en cours : c'est la destination"}
    via = list(dest.get("via") or [])
    if any(C.haversine_m([v["lon"], v["lat"]], [stop["lon"], stop["lat"]]) < 50 for v in via):
        return {"ok": True, "stop": stop["name"], "then": dest["name"], "note": "déjà une étape"}
    if len(via) >= 3:
        return {"ok": False, "error": "déjà trois étapes : en retirer une d'abord"}
    via.append(stop)
    # Le sens à éviter demandé à la voix reste (l'intégration le perdait ici).
    write(geo, "destination", C.format_destination(dest, via, dest.get("avoid") or []))
    out = {"ok": True, "stop": stop["name"], "then": dest["name"], "stops": [v.get("name") or "étape" for v in via]}
    pos = await car_position(geo)
    if pos:
        try:
            r = await car.route([pos] + [[v["lon"], v["lat"]] for v in via] + [[dest["lon"], dest["lat"]]], steps=False)
        except Exception:  # noqa: BLE001
            r = None
        if r:
            out["minutes_total"] = round(r["duration"] / 60)
            out["arrival"] = arrival(geo, r["duration"])
    return out


async def _trip(geo, pos, dest: dict, avoid) -> dict:
    """Ce qui reste du chemin : la route de TomTom avec son trafic (une clé), sinon celle d'OSRM."""
    if not pos:
        return {"note": "position de la voiture inconnue"}
    tk = key(geo, "traffic_key")
    via = [(v["lat"], v["lon"]) for v in dest.get("via") or []]
    types = [{"motorways": "motorways", "tolls": "tollRoads", "tollRoads": "tollRoads", "ferries": "ferries"}[a]
             for a in avoid if a in ("motorways", "tolls", "tollRoads", "ferries")]
    r = None
    if tk:
        try:
            async with geo.session().get(T.route_url((pos[1], pos[0]), (dest["lat"], dest["lon"]), via),
                                         params=T.route_params(tk, None, types), timeout=aiohttp.ClientTimeout(total=15)) as resp:
                found = T.parse_routes(await resp.json(content_type=None)) if resp.status == 200 else []
                r = found[0] if found else None
        except Exception:  # noqa: BLE001
            r = None
    if r:
        cum = [0.0]
        for i in range(1, len(r["coords"])):
            cum.append(cum[-1] + C.haversine_m(r["coords"][i - 1], r["coords"][i]))
        ahead = lambda idx: round(cum[min(idx, len(cum) - 1)] / 1000, 1)  # noqa: E731
        out = {
            "distance_km": round(r["distance"] / 1000, 1),
            "minutes": round(r["duration"] / 60),
            "arrival": arrival(geo, r["duration"]),
            "traffic_delay_min": round(r["delay"] / 60),
            "jams": [{"in_km": ahead(j["start"]), "length_km": round((cum[min(j["end"], len(cum) - 1)] - cum[min(j["start"], len(cum) - 1)]) / 1000, 1),
                      "delay_min": round(j["delay"] / 60)} for j in r["jams"][:4]],
            "next_toll_km": ahead(r["tolls"][0][0]) if r["tolls"] else None,
            "next_tunnel_km": ahead(r["tunnels"][0][0]) if r["tunnels"] else None,
            "next_ferry_km": ahead(r["ferries"][0][0]) if r["ferries"] else None,
            "source": "tomtom",
        }
        return {k: v for k, v in out.items() if v is not None}
    try:
        o = await car_client(geo).route([pos, *[[v[1], v[0]] for v in via], [dest["lon"], dest["lat"]]], steps=False)
    except Exception:  # noqa: BLE001
        o = None
    if not o:
        return {}
    return {"distance_km": round(o["distance"] / 1000, 1), "minutes": round(o["duration"] / 60),
            "arrival": arrival(geo, o["duration"]), "source": "osrm"}


@REGISTRY.call("car_status", vol.Schema({}), level="tout")
async def car_status(geo, data):
    dest = destination(geo)
    if not dest:
        return {"ok": True, "guided": False, "note": "aucun trajet en cours"}
    out = {"ok": True, "guided": True, "destination": dest["name"], "stops": [v["name"] for v in dest.get("via") or []],
           "avoiding": dest.get("avoid") or []}
    out.update(await _trip(geo, await car_position(geo), dest, dest.get("avoid") or []))
    return out


@REGISTRY.call("car_search", CAR_SEARCH_SCHEMA)
async def car_search(geo, data):
    """Les lieux de la recherche de la carte : près de la voiture d'abord."""
    if data.get("latitude") is not None and data.get("longitude") is not None:
        pos = [data["longitude"], data["latitude"]]
    else:
        pos = await car_position(geo)
    query = data["query"].strip()
    if not query:
        return {"ok": True, "results": []}
    z = zone(geo, query)
    car = car_client(geo)
    try:
        found = await car.geocode(query, pos, data["limit"])
    except Exception:  # noqa: BLE001
        return {"ok": False, "error": "recherche impossible (pas d'internet ?)", "results": []}
    if z:
        found.insert(0, {**z, "address": "lieu enregistré d'Igor"})
    for p in found:
        p.pop("settlement", None)
        if pos:
            p["distance_km"] = round(C.haversine_m(pos, (p["lon"], p["lat"])) / 1000, 1)
    return {"ok": True, "source": car.last_source, "results": found}


@REGISTRY.call("car_limit", CAR_LIMIT_SCHEMA)
async def car_limit(geo, data):
    """La limite de la route selon TomTom, là où OpenStreetMap n'en a pas, la ville et la rue
    (ou le numéro de la route) : la plaque de rue de l'autoradio, au niveau « carte »."""
    tk = key(geo, "traffic_key")
    if not tk:
        return {"enabled": False}
    lat, lon, heading = data["latitude"], data["longitude"], data.get("heading")
    where = (round(lat, 4), round(lon, 4), None if heading is None else int(heading) // 45)
    now = time.monotonic()
    c = geo.store.setdefault("g3_limit", {})
    hit = c.get(where)
    if hit and now - hit[0] < 600:
        return hit[1]
    car = car_client(geo)
    try:
        limit = await car.speed_limit(lat, lon, heading, tk)
    except Exception:  # noqa: BLE001
        return {"enabled": True, "ok": False}
    out = {"enabled": True, "ok": True, "limit": limit, "town": getattr(car, "last_town", "") or "",
           "street": getattr(car, "last_street", "") or ""}
    if len(c) > 500:
        c.clear()
    c[where] = (now, out)
    return out


# ----- les radars -----
async def radars(geo) -> list[dict]:
    """La liste officielle des radars, lue une fois par semaine et gardée dans radars.json."""
    cache = geo.store.setdefault("car_radars", {"at": 0.0, "items": None, "tried": 0.0})
    now = time.time()
    path = geo.path(RADARS_FILE)
    if cache["items"] is None:
        def load():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except (FileNotFoundError, ValueError):
                return {}
        saved = await asyncio.to_thread(load)
        saved = saved if isinstance(saved, dict) else {}
        cache["items"] = saved.get("items") if isinstance(saved.get("items"), list) else []
        cache["at"] = float(saved.get("at") or 0)
    if now - cache["at"] > 7 * 86400 and now - cache["tried"] > 600:
        cache["tried"] = now
        try:
            items = C.parse_radars(await car_client(geo).fetch("GET", C.RADARS_URL, None, None))
        except Exception:  # noqa: BLE001 — pas d'internet : la liste gardée
            items = []
        if len(items) > 500:
            cache["items"], cache["at"] = items, now

            def save():
                tmp = path.with_name(path.name + ".tmp")
                tmp.write_text(json.dumps({"at": now, "items": items}), encoding="utf-8")
                os.replace(tmp, path)
            await asyncio.to_thread(save)
    return cache["items"]


@REGISTRY.call("car_cameras", CAR_CAMERAS_SCHEMA)
async def car_cameras(geo, data):
    items = await radars(geo)
    near = C.radars_near(items, data["latitude"], data["longitude"], data["radius_km"] * 1000)
    return {"ok": True, "source": "securite-routiere.gouv.fr", "known": len(items), "cameras": near[:400]}


@REGISTRY.call("car_pois", CAR_POIS_SCHEMA)
async def car_pois(geo, data):
    """Les lieux de quelques genres autour d'un point, ceux de TomTom (une demande par genre)."""
    tk = key(geo, "traffic_key")
    if not tk:
        return {"ok": False, "error": "pas de clé TomTom"}
    lat, lon = data["latitude"], data["longitude"]
    radius = int(data["radius_km"] * 1000)
    asked = [k.strip() for k in str(data.get("kinds") or "").split(",") if k.strip()]
    kinds = [k for k in asked if k in C.TOMTOM_KINDS]
    car = car_client(geo)
    out, failed = [], 0
    for k in kinds:
        try:
            found = await car.tomtom_near(k, [lon, lat], tk, radius=radius, limit=30)
        except Exception:  # noqa: BLE001 — occupé, refusé : ce genre se tait
            failed += 1
            found = []
        for p in found:
            out.append({"id": "tt" + str(p.get("id") or f"{p['lat']:.5f},{p['lon']:.5f}"), "kind": k,
                        "lat": p["lat"], "lon": p["lon"], "label": str(p.get("brand") or p.get("name") or "")[:18],
                        "brand": str(p.get("brand") or "")[:40]})
    if kinds and failed == len(kinds):
        return {"ok": False, "error": "TomTom a refusé les %d genres demandés" % failed}
    return {"ok": True, "source": "tomtom", "kinds": kinds, "failed": failed, "pois": out}


# ----- les carburants -----
@REGISTRY.call("car_fuel", CAR_FUEL_SCHEMA)
async def car_fuel(geo, data):
    """Les prix des stations autour d'un point (flux instantané du ministère, sans clé), gardés dix minutes."""
    lat, lon = data["latitude"], data["longitude"]
    radius = int(data["radius_km"] * 1000)
    where = (round(lat, 3), round(lon, 3), radius)
    now = time.monotonic()
    c = geo.store.setdefault("g3_fuel", {})
    hit = c.get(where)
    if hit and now - hit[0] < 600:
        return {"ok": True, "source": "data.economie.gouv.fr", "stations": hit[1]}
    try:
        stations = await car_client(geo).fuel(lat, lon, radius)
    except Exception as err:  # noqa: BLE001 — portail occupé, déplacé, injoignable
        _LOGGER.warning("car_fuel : le flux du ministère a échoué vers %.3f,%.3f : %s", lat, lon, str(err))
        return {"ok": False, "error": "flux des prix injoignable (…" + str(err)[-80:] + ")"}
    if len(c) > 200:
        c.clear()
    c[where] = (now, stations)
    return {"ok": True, "source": "data.economie.gouv.fr", "stations": stations}


@REGISTRY.call("route_along", ROUTE_ALONG_SCHEMA)
async def route_along(geo, data):
    """Le long d'un trajet ([lon, lat]) : les radars dessus (40 m) et les stations à 400 m avec le prix du gazole."""
    pts = [list(p) for p in data["points"]]
    cams = X.along_line(pts, await radars(geo), 40)
    out: dict[str, Any] = {"ok": True, "cameras": [{"lat": c["lat"], "lon": c["lon"], "what": c.get("what") or "Radar", "along_m": c["along_m"]}
                                                   for c in cams][:200]}
    if data["fuel"]:
        c = geo.store.setdefault("g3_fuel", {})
        seen: dict[str, dict] = {}
        for p in X.sample_every(pts, 12000)[:25]:
            lon, lat = p[0], p[1]
            where = (round(lat, 3), round(lon, 3), 7000)
            hit = c.get(where)
            if hit and time.monotonic() - hit[0] < 600:
                stations = hit[1]
            else:
                try:
                    stations = await car_client(geo).fuel(lat, lon, 7000)
                except Exception:  # noqa: BLE001 — ce bout de chemin sans prix
                    continue
                c[where] = (time.monotonic(), stations)
            for st in stations:
                seen[str(st.get("id") or f"{st.get('lat')},{st.get('lon')}")] = st
        near = X.along_line(pts, [s for s in seen.values() if (s.get("prices") or {}).get("gazole")], 400)
        out["fuel"] = [{"lat": s["lat"], "lon": s["lon"], "brand": s.get("brand") or "", "gazole": s["prices"]["gazole"], "along_m": s["along_m"]}
                       for s in near][:120]
    geo.diag("radars_stations", True, f"{len(out['cameras'])} radar(s), {len(out.get('fuel') or [])} station(s) sur un trajet de {len(pts)} points")
    return out


@REGISTRY.call("car_fix_duplicates", CAR_FIX_DUPLICATES_SCHEMA, level="tout")
async def car_fix_duplicates(geo, data):
    """Les entités de la voiture en double sont dans le registre de Home Assistant : rien à réparer ici."""
    return {"ok": False, "dry_run": data["dry_run"], "a_reparer": [], "repare": [], "laisses": [],
            "error": "les entités en double se réparent dans Home Assistant (service nives.car_fix_duplicates)"}


# ----- la voiture garée -----
@REGISTRY.route("GET", "/geo/car/parked", level="tout")
async def parked(geo, request):
    f = await car_fix(geo)
    if not f:
        return web.json_response({"ok": False, "tracker": None})
    at_s = float(f.get("at") or 0) / 1000
    age = max(0.0, time.time() - at_s)
    speed = f.get("speed")
    moving = age < 180 and (speed or 0) > 2
    return web.json_response({"ok": True, "tracker": "autoradio", "lat": float(f["lat"]), "lon": float(f["lon"]),
                              "since": dt.datetime.fromtimestamp(at_s, dt.timezone.utc).isoformat(),
                              "age_s": round(age), "moving": moving, "accuracy": None})


# ----- la météo de la voiture (avant : weather.igor_voiture) -----
# En roulant : redemandée toutes les 10 min, ou dès 2 km parcourus (2 min au moins entre deux) : la météo du haut
# de l'autoradio suit la voiture (20 décembre 2026 ; avant : 30 min, ou 3 km et 10 min).
MOVING_S, PARKED_S, MOVED_M, MOVED_MIN_S = 600, 3600, 2000, 120
SOON_WORDS = {"rainy": "pluie", "pouring": "forte pluie", "snowy": "neige", "snowy-rainy": "pluie et neige", "lightning-rainy": "orage", "hail": "grêle"}


def _dist(a, b) -> float:
    x = math.radians(b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot(x, math.radians(b[1] - a[1])) * 6371008.8


def _soon(geo, w: dict) -> str:
    """Pluie, neige ou orage dans les deux heures : « pluie vers 15 h »."""
    now = w.get("now") or (w.get("hours") or [{}])[0]
    if now.get("condition") in SOON_WORDS:
        return ""
    for h in (w.get("hours") or [])[:2]:
        c = h.get("condition")
        if c in SOON_WORDS and (h.get("rain_pct") or 0) >= 50:
            try:
                hh = dt.datetime.fromisoformat(str(h.get("time")).replace("Z", "+00:00")).astimezone(_tz(geo)).hour
                return f"{SOON_WORDS[c]} vers {hh} h"
            except ValueError:
                return SOON_WORDS[c] + " bientôt"
    return ""


# HERE en panne (ou à court de quota) : retenté au plus toutes les 30 min, Open-Meteo entre-temps.
HERE_RETRY_S = 1800
# HERE et Open-Meteo en échec tous les deux : rien avant une minute.
WEATHER_FAIL_S = 60


@REGISTRY.route("GET", "/geo/weather/car", level="tout")
async def car_weather(geo, request):
    """La météo où est la voiture : sa position, sinon la dernière connue, sinon la maison.
    Redemandée toutes les 10 minutes quand elle roule (ou dès 2 km parcourus), toutes les heures à l'arrêt (à la demande de la carte).
    HERE avec sa clé ; sans clé, ou si HERE ne répond pas, Open-Meteo (gratuit, sans clé,
    areas/open_meteo.py). Même forme de réponse ; `source` dit laquelle a répondu."""
    hk = key(geo, "here_key")
    s = geo.store.setdefault("car_weather", {"data": None, "at": 0.0, "where": None, "last_pos": None, "source": "", "from": ""})
    pos = await car_position(geo)
    if pos:
        source = "voiture"
    elif s["last_pos"]:
        pos, source = s["last_pos"], "dernière position connue"
    elif geo.home:
        pos, source = [geo.home[1], geo.home[0]], "maison"
    else:
        return web.json_response({"enabled": True, "ok": False})
    s["source"] = source
    now = time.monotonic()
    moving = bool(source == "voiture" and s["last_pos"] and _dist(s["last_pos"], pos) > 500)
    if source == "voiture":
        s["last_pos"] = pos
    # Une seule demande à la fois : une lecture qui attend trouve celle d'avant déjà faite.
    lock = geo.store.setdefault("car_weather_lock", asyncio.Lock())
    async with lock:
        now = time.monotonic()
        # Une clé HERE ajoutée depuis (ou HERE revenu) : la prévision d'Open-Meteo gardée cède la
        # place, mais HERE n'est retenté qu'une fois par HERE_RETRY_S (son quota est commun).
        switched = bool(hk and s.get("from") == "open-meteo" and now - s.get("here_try", -HERE_RETRY_S) >= HERE_RETRY_S)
        due = switched or not s["data"] or now - s["at"] > (MOVING_S if moving else PARKED_S) or (s["where"] and _dist(s["where"], pos) > MOVED_M and now - s["at"] > MOVED_MIN_S)
        # Après un double échec (HERE et Open-Meteo), rien avant WEATHER_FAIL_S.
        if due and now - s.get("fail_at", -WEATHER_FAIL_S) < WEATHER_FAIL_S:
            due = False
        if due:
            w, origin = None, ""
            if hk and (s.get("from") != "open-meteo" or now - s.get("here_try", -HERE_RETRY_S) >= HERE_RETRY_S):
                s["here_try"] = now
                status, body = await geo.here_get("weather", HE.WEATHER_URL, HE.weather_params(hk, pos[1], pos[0]))
                w = HE.parse_weather(body) if status == 200 else None
                origin = "here"
            if not w:
                w = await OM.weather(geo, pos[1], pos[0])
                origin = "open-meteo"
            if w:
                s["data"], s["at"], s["where"], s["from"] = w, now, pos, origin
                s.pop("fail_at", None)
            else:
                s["fail_at"] = now
    w = s["data"]
    if not w:
        return web.json_response({"enabled": True, "ok": False})
    n = w.get("now") or (w.get("hours") or [{}])[0]
    forecast = [{"datetime": h["time"], "condition": h.get("condition"), "temperature": h.get("temp"),
                 "precipitation_probability": h.get("rain_pct"), "precipitation": h.get("rain_mm"), "wind_speed": h.get("wind_kmh")}
                for h in w.get("hours") or [] if h.get("time")]
    origin = s.get("from") or "here"
    return web.json_response({
        "enabled": True, "ok": True, "condition": n.get("condition"), "temperature": n.get("temp"), "humidity": n.get("humidity"),
        "wind_speed": n.get("wind_kmh"), "visibility": n.get("visibility_km"),
        "lieu": w.get("place") or "", "position": source, "description": n.get("text") or "", "prochainement": _soon(geo, w),
        "forecast": forecast, "source": origin,
        "attribution": "HERE Destination Weather" if origin == "here" else OM.ATTRIBUTION,
    })

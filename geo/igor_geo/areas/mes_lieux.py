"""Les lieux gardés (« Garder » dans la fiche d'un lieu, « Mes lieux » dans Chercher).

Un petit magasin par personne, partagé entre le site et ses appareils :
- la clé est la personne quand on la connaît : « user:<nom> » sur le site, et le
  propriétaire d'un appareil appairé (le site le dit dans X-Igor-Geo-Owner) ; sinon
  l'appareil seul (« device:<id> », un kiosque sans propriétaire) ;
- Maison et Travail sont deux lieux nommés à part (`slot`), les autres une liste,
  le plus récent d'abord, 200 au plus ;
- un fichier JSON dans GEO_DATA (`lieux_gardes.json`), écrit d'un coup (fichier
  temporaire puis remplacement), relu au démarrage.

Niveau « tout » : un invité (« carte ») ne garde rien ici."""
from __future__ import annotations

import json
import math
import os
import re
import secrets
import threading
import time

from aiohttp import web

from ..app import GeoError, who_of
from ..registry import REGISTRY

FILE = "lieux_gardes.json"
MAX_PLACES = 200
MAX_KEYS = 500          # personnes et appareils ; au-delà, les moins récents s'en vont
MAX_BODY = 4096
SLOTS = ("home", "work")
OWNER = re.compile(r"^[A-Za-z0-9._@-]{1,64}$")
ID = re.compile(r"^[0-9a-f]{12}$")
_LOCK = threading.Lock()


def owner_of(request: web.Request) -> tuple[str, str]:
    """(clé du magasin, « personne » ou « appareil ») ; GeoError sans « qui »."""
    who, _role = who_of(request)
    if not who:
        raise GeoError("lieux refusés : appareil inconnu")
    owner = request.headers.get("X-Igor-Geo-Owner", "")
    if owner and OWNER.match(owner):
        return "user:" + owner, "personne"
    if who.startswith("user:") and OWNER.match(who[5:]):
        return who, "personne"
    if who.startswith("device:"):
        return who[:80], "appareil"
    raise GeoError("lieux refusés : appareil inconnu")


def _text(v, most: int, what: str, need: bool = False) -> str:
    if v is None and not need:
        return ""
    if not isinstance(v, str):
        raise GeoError(f"lieu refusé : {what}")
    v = " ".join(v.split()) if "\n" not in v and "\r" not in v else None
    if v is None or len(v) > most or (need and not v) or any(ord(ch) < 32 for ch in v):
        raise GeoError(f"lieu refusé : {what}")
    return v


def _coord(v, lo: float, hi: float, what: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        raise GeoError(f"lieu refusé : {what}")
    return round(float(v), 6)


def check(body) -> tuple[dict, str | None]:
    """Le lieu envoyé, vérifié, et sa place nommée (home, work) s'il en a une."""
    if not isinstance(body, dict):
        raise GeoError("lieu refusé")
    slot = body.get("slot")
    if slot is not None and slot not in SLOTS:
        raise GeoError("lieu refusé : seules Maison (home) et Travail (work) sont des places nommées")
    place = {"name": _text(body.get("name"), 80, "nom (1 à 80 caractères)", need=True),
             "lat": _coord(body.get("lat"), -90, 90, "latitude"), "lon": _coord(body.get("lon"), -180, 180, "longitude")}
    address, kind = _text(body.get("address"), 160, "adresse (160 caractères au plus)"), _text(body.get("kind"), 40, "genre (40 caractères au plus)")
    if address:
        place["address"] = address
    if kind:
        place["kind"] = kind
    return place, slot


def _dist(a: dict, b: dict) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371000 * math.asin(min(1.0, math.sqrt(h)))


def _all(geo) -> dict:
    book = geo.store.get("saved_places")
    if book is None:
        try:
            raw = json.loads(geo.path(FILE).read_text(encoding="utf-8"))
            book = raw if isinstance(raw, dict) else {}
        except (FileNotFoundError, ValueError):
            book = {}
        geo.store["saved_places"] = book
    return book


def _save(geo, book: dict) -> None:
    if len(book) > MAX_KEYS:
        for k in sorted(book, key=lambda k: book[k].get("at", 0))[: len(book) - MAX_KEYS]:
            book.pop(k, None)
    p = geo.path(FILE)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def _mine(book: dict, key: str) -> dict:
    mine = book.get(key)
    if not isinstance(mine, dict):
        mine = book[key] = {"home": None, "work": None, "places": []}
    return mine


def _answer(mine: dict, of: str, **extra) -> web.Response:
    return web.json_response({"ok": True, **extra, "of": of, "home": mine.get("home"), "work": mine.get("work"),
                              "places": list(mine.get("places") or []), "max": MAX_PLACES})


async def _body(request: web.Request):
    raw = await request.read()
    if len(raw) > MAX_BODY:
        raise GeoError("lieu refusé : trop long")
    try:
        return json.loads(raw.decode("utf-8"), parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
    except (ValueError, UnicodeDecodeError):
        raise GeoError("requête illisible")


@REGISTRY.route("GET", "/geo/saved", level="tout")
async def listing(geo, request):
    key, of = owner_of(request)
    with _LOCK:
        mine = (_all(geo).get(key) or {"home": None, "work": None, "places": []})
        return _answer(mine, of)


@REGISTRY.route("POST", "/geo/saved", level="tout")
async def keep(geo, request):
    key, of = owner_of(request)
    place, slot = check(await _body(request))
    now = int(time.time() * 1000)
    with _LOCK:
        book = _all(geo)
        mine = _mine(book, key)
        places = list(mine.get("places") or [])
        if slot:
            place = {"id": slot, **place, "at": now}
            mine[slot] = place
        else:
            same = next((x for x in places if x["name"].casefold() == place["name"].casefold() and _dist(x, place) < 30), None)
            if same is None and len(places) >= MAX_PLACES:
                raise GeoError(f"{MAX_PLACES} lieux gardés au plus : retirez-en un d'abord", 409)
            place = {"id": same["id"] if same else secrets.token_hex(6), **place, "at": now}
            mine["places"] = [place] + [x for x in places if not same or x["id"] != same["id"]]
        book[key]["at"] = now
        _save(geo, book)
        return _answer(mine, of, place=place)


@REGISTRY.route("DELETE", "/geo/saved/{id}", level="tout")
async def drop(geo, request):
    key, of = owner_of(request)
    pid = request.match_info["id"]
    if pid not in SLOTS and not ID.match(pid):
        raise GeoError("lieu inconnu")
    with _LOCK:
        book = _all(geo)
        mine = _mine(book, key)
        removed = False
        if pid in SLOTS:
            removed, mine[pid] = mine.get(pid) is not None, None
        else:
            places = list(mine.get("places") or [])
            mine["places"] = [x for x in places if x.get("id") != pid]
            removed = len(mine["places"]) != len(places)
        if removed:
            book[key]["at"] = int(time.time() * 1000)
            _save(geo, book)
        return _answer(mine, of, removed=removed)

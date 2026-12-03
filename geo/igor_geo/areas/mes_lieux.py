"""Les lieux gardés (« Garder » dans la fiche d'un lieu, « Mes lieux » dans Chercher).

Un petit magasin par personne, partagé entre le site et ses appareils :
- la clé est la personne quand le site la dit (X-Igor-Geo-Owner, son nom en UTF-8
  encodé en base64url : l'utilisateur connecté au site, ou le propriétaire d'un
  appareil personnel, le téléphone) : « user:<nom> » ; sinon l'appareil seul
  (« device:<id> » : un mur, un autoradio, même confirmés par l'administrateur).
  Une clé « user: » n'est JAMAIS tirée de X-Igor-Geo-Who (« Zoé » y devient « Zo_ ») ;
- Maison et Travail sont deux lieux nommés à part (`slot`), les autres une liste,
  le plus récent d'abord, 200 au plus ;
- un fichier JSON dans GEO_DATA (`lieux_gardes.json`), écrit d'un coup (fichier
  temporaire puis remplacement) hors de la boucle, relu au démarrage ; un fichier
  illisible est mis de côté (`.bad-<horodatage>`) au lieu d'être écrasé, et chaque
  entrée relue est vérifiée (une entrée abîmée est laissée, jamais une erreur 500).

Niveau « tout » : un invité (« carte ») ne garde rien ici."""
from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import math
import os
import re
import secrets
import threading
import time
import unicodedata

from aiohttp import web

from ..app import GeoError, who_of
from ..registry import REGISTRY

FILE = "lieux_gardes.json"
MAX_PLACES = 200
MAX_KEYS = 500          # personnes et appareils ; au-delà, les moins récents s'en vont
MAX_BODY = 4096
SLOTS = ("home", "work")
OWNER_B64 = re.compile(r"^[A-Za-z0-9_-]{2,172}$")
OWNER_MAX = 64
DEVICE = re.compile(r"^device:[A-Za-z0-9._-]{1,72}$")
ID = re.compile(r"^[0-9a-f]{12}$")
_LOCK = threading.Lock()        # le magasin en mémoire
_WRITE = threading.Lock()       # le fichier (écrit hors de la boucle)
LOG = logging.getLogger("igor_geo.mes_lieux")


def decode_owner(raw: str) -> str | None:
    """Le nom de la personne (X-Igor-Geo-Owner, UTF-8 en base64url sans « = ») ; None s'il est mal écrit.
    Une seule écriture vaut pour un nom (on réencode et on compare) : « Zoé » et « Zoë » restent deux personnes."""
    if not raw or not OWNER_B64.match(raw):
        return None
    try:
        name = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode("utf-8")
    except (binascii.Error, ValueError, UnicodeDecodeError):
        return None
    if base64.urlsafe_b64encode(name.encode("utf-8")).decode("ascii").rstrip("=") != raw:
        return None
    if not 1 <= len(name) <= OWNER_MAX or name != name.strip() or any(unicodedata.category(ch)[0] in "CZ" and ch != " " for ch in name):
        return None
    return name


def owner_of(request: web.Request) -> tuple[str, str]:
    """(clé du magasin, « personne » ou « appareil ») ; GeoError sans « qui »."""
    who, _role = who_of(request)
    if not who:
        raise GeoError("lieux refusés : appareil inconnu")
    raw = request.headers.get("X-Igor-Geo-Owner", "")
    name = decode_owner(raw) if raw else None
    if name is not None:
        return "user:" + name, "personne"
    if DEVICE.match(who):
        return who, "appareil"
    # Une personne sans propriétaire dit (ou mal dit) : rien. Jamais de clé tirée de « who ».
    raise GeoError("lieux refusés : personne inconnue")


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


def _place_ok(x, slot: str | None = None) -> dict | None:
    """Un lieu relu du fichier, vérifié comme à l'arrivée ; None s'il est abîmé."""
    if not isinstance(x, dict):
        return None
    try:
        place, _ = check({k: x.get(k) for k in ("name", "lat", "lon", "address", "kind")})
    except GeoError:
        return None
    pid, at = x.get("id"), x.get("at")
    if (slot and pid != slot) or (not slot and not (isinstance(pid, str) and ID.match(pid))):
        return None
    return {"id": pid, **place, "at": at if isinstance(at, int) and not isinstance(at, bool) else 0}


def _book_ok(raw) -> dict:
    """Le magasin relu, entrée par entrée : ce qui est abîmé est laissé, le reste gardé."""
    book: dict = {}
    if not isinstance(raw, dict):
        return book
    for key, mine in raw.items():
        if not isinstance(key, str) or not isinstance(mine, dict) or not (key.startswith("user:") or DEVICE.match(key)):
            continue
        if key.startswith("user:") and not 1 <= len(key) - 5 <= OWNER_MAX:
            continue
        places = [p for p in (_place_ok(x) for x in (mine.get("places") if isinstance(mine.get("places"), list) else [])[:MAX_PLACES]) if p]
        at = mine.get("at")
        book[key] = {"home": _place_ok(mine.get("home"), "home"), "work": _place_ok(mine.get("work"), "work"), "places": places,
                     "at": at if isinstance(at, int) and not isinstance(at, bool) else 0}
    return book


def _set_aside(p) -> None:
    """Un fichier illisible n'est jamais écrasé : il est mis de côté, horodaté."""
    bad = p.with_name(f"{p.name}.bad-{time.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(2)}")
    try:
        os.replace(p, bad)
        LOG.warning("lieux gardés : %s illisible, mis de côté (%s)", p.name, bad.name)
    except OSError as err:
        LOG.warning("lieux gardés : %s illisible et pas mis de côté (%s)", p.name, err)


def _all(geo) -> dict:
    book = geo.store.get("saved_places")
    if book is None:
        p = geo.path(FILE)
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                raise ValueError("pas un objet")
            book = _book_ok(raw)
        except FileNotFoundError:
            book = {}
        except (ValueError, UnicodeDecodeError):
            _set_aside(p)
            book = {}
        geo.store["saved_places"] = book
    return book


def _snapshot(geo, book: dict) -> tuple[int, str]:
    """Sous _LOCK : le magasin borné, mis en texte, avec son numéro d'ordre."""
    if len(book) > MAX_KEYS:
        for k in sorted(book, key=lambda k: book[k].get("at", 0))[: len(book) - MAX_KEYS]:
            book.pop(k, None)
    seq = geo.store["saved_seq"] = geo.store.get("saved_seq", 0) + 1
    return seq, json.dumps(book, ensure_ascii=False)


def _write(geo, seq: int, text: str) -> None:
    """Hors de la boucle : écrit d'un coup ; une copie plus ancienne n'écrase jamais une plus récente."""
    with _WRITE:
        if seq <= geo.store.get("saved_written", 0):
            return
        p = geo.path(FILE)
        tmp = p.with_name(p.name + ".tmp")
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, p)
        geo.store["saved_written"] = seq


async def _save(geo, snap: tuple[int, str]) -> None:
    await asyncio.get_running_loop().run_in_executor(None, _write, geo, *snap)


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
        snap = _snapshot(geo, book)
        answer = _answer(mine, of, place=place)
    await _save(geo, snap)
    return answer


@REGISTRY.route("DELETE", "/geo/saved/{id}", level="tout")
async def drop(geo, request):
    key, of = owner_of(request)
    pid = request.match_info["id"]
    if pid not in SLOTS and not ID.match(pid):
        raise GeoError("lieu inconnu")
    snap = None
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
            snap = _snapshot(geo, book)
        answer = _answer(mine, of, removed=removed)
    if snap:
        await _save(geo, snap)
    return answer

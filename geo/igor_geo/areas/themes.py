"""Les thèmes de carte, gardés par igor-geo (croquis 75).

Le même thème partout (Explorer téléphone, écran déporté, site), à l'utilisateur
seul : un petit magasin par personne, comme « Mes lieux » (la clé vient de
X-Igor-Geo-Owner, jamais de X-Igor-Geo-Who). On garde ~10 versions par thème (on
peut revenir en arrière) ; le fichier n'entre qu'après vérification stricte
(themes.py) : rien que des couleurs, des tailles et deux polices connues.

Adresses (niveau « tout » : un invité « carte » ne garde rien ici) :
- GET    /geo/themes                → la liste des thèmes de la personne ;
- POST   /geo/themes                → crée (sans id) ou met à jour (avec id) un
                                       thème ; rend aussi ses couches ignorées et
                                       son contrôle de lisibilité (pour avertir) ;
- GET    /geo/themes/{id}           → un thème (sa version courante, ou ?v=N) ;
- DELETE /geo/themes/{id}           → l'efface (seulement un thème de la personne :
                                       un thème d'Igor, « depart:… », est refusé) ;
- GET    /geo/themes/{id}/style     → le thème traduit en STYLE COMPLET de la
                                       carte de secours (moteur « secours »), par
                                       variante (?variante=nuit|jour). C'est la
                                       seule traduction qu'igor-geo rend en entier ;
                                       la traduction vers les tuiles de Mapbox
                                       reste à écrire (la carte applique alors le
                                       recouvrement et, en base Standard, les
                                       propriétés, qu'elle lit dans le thème).

Fichier `themes.json` dans GEO_DATA, écrit d'un coup (fichier temporaire puis
remplacement) hors de la boucle, relu au démarrage et vérifié entrée par entrée."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import secrets
import threading
import time

from aiohttp import web

from .. import themes as TH
from ..app import GeoError
from ..registry import REGISTRY
from . import fonds
from .mes_lieux import OWNER_MAX, owner_of

FILE = "themes.json"
MAX_THEMES = 40          # thèmes par personne
MAX_VERSIONS = 10        # versions gardées par thème (croquis : ~10)
MAX_KEYS = 500
MAX_BODY = 96 * 1024     # un thème fait une quinzaine de ko
ID_LEN = 12
_LOCK = threading.Lock()
_WRITE = threading.Lock()
LOG = logging.getLogger("igor_geo.themes")


def _theme_ok(x) -> dict | None:
    """Un thème relu du fichier, revérifié par themes.py ; None s'il est abîmé."""
    try:
        clean, _ = TH.verifier_theme(x)
        return clean
    except (TH.ThemeRefused, Exception):  # noqa: BLE001 — une entrée abîmée est laissée, jamais une 500
        return None


def _entry_ok(e) -> dict | None:
    if not isinstance(e, dict):
        return None
    versions = []
    for ver in (e.get("versions") if isinstance(e.get("versions"), list) else [])[:MAX_VERSIONS]:
        if not isinstance(ver, dict):
            continue
        th = _theme_ok(ver.get("theme"))
        at = ver.get("at")
        if th is not None and isinstance(at, int) and not isinstance(at, bool):
            versions.append({"at": at, "theme": th})
    if not versions:
        return None
    return {"versions": versions, "at": versions[0]["at"]}


def _book_ok(raw) -> dict:
    book: dict = {}
    if not isinstance(raw, dict):
        return book
    from .mes_lieux import DEVICE
    for key, mine in raw.items():
        if not isinstance(key, str) or not isinstance(mine, dict):
            continue
        if not (key.startswith("user:") and 1 <= len(key) - 5 <= OWNER_MAX) and not DEVICE.match(key):
            continue
        themes = {}
        for tid, e in (mine.get("themes") if isinstance(mine.get("themes"), dict) else {}).items():
            if isinstance(tid, str) and len(tid) == ID_LEN and all(ch in "0123456789abcdef" for ch in tid):
                ok = _entry_ok(e)
                if ok:
                    themes[tid] = ok
        if themes:
            book[key] = {"themes": themes}
    return book


def _all(geo) -> dict:
    book = geo.store.get("themes_book")
    if book is None:
        p = geo.path(FILE)
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            book = _book_ok(raw)
        except FileNotFoundError:
            book = {}
        except (ValueError, UnicodeDecodeError):
            bad = p.with_name(f"{p.name}.bad-{time.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(2)}")
            try:
                os.replace(p, bad)
                LOG.warning("themes.json illisible, mis de côté (%s)", bad.name)
            except OSError:
                pass
            book = {}
        geo.store["themes_book"] = book
    return book


def _snapshot(geo, book: dict) -> tuple[int, str]:
    if len(book) > MAX_KEYS:
        for k in sorted(book, key=lambda k: max((t["at"] for t in book[k]["themes"].values()), default=0))[: len(book) - MAX_KEYS]:
            book.pop(k, None)
    seq = geo.store["themes_seq"] = geo.store.get("themes_seq", 0) + 1
    return seq, json.dumps(book, ensure_ascii=False)


def _write(geo, seq: int, text: str) -> None:
    with _WRITE:
        if seq <= geo.store.get("themes_written", 0):
            return
        p = geo.path(FILE)
        tmp = p.with_name(p.name + ".tmp")
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, p)
        geo.store["themes_written"] = seq


async def _save(geo, snap: tuple[int, str]) -> None:
    await asyncio.get_running_loop().run_in_executor(None, _write, geo, *snap)


async def _body(request: web.Request):
    raw = await request.read()
    if len(raw) > MAX_BODY:
        raise GeoError("thème refusé : trop long")
    try:
        return json.loads(raw.decode("utf-8"), parse_constant=lambda c: (_ for _ in ()).throw(ValueError(c)))
    except (ValueError, UnicodeDecodeError):
        raise GeoError("requête illisible")


def _resume(tid: str, entry: dict) -> dict:
    cur = entry["versions"][0]["theme"]
    out = {"id": tid, "nom": cur["nom"], "base": cur["base"], "versions": len(entry["versions"]), "at": entry["at"]}
    if cur.get("usage"):
        out["usage"] = cur["usage"]
    return out


@REGISTRY.route("GET", "/geo/themes/defauts", level="tout")
async def defauts(geo, request):
    """Les thèmes de départ (croquis 75, §3 ; par usage depuis le 10 décembre 2026), les mêmes partout : on les COPIE,
    ils ne se modifient pas. Vérifiés une fois, au chargement."""
    cache = geo.store.get("themes_defauts")
    if cache is None:
        from .. import themes_defauts as D

        cache = []
        for d in D.defauts():
            clean, _ = TH.verifier_theme(d["theme"])
            cache.append({"id": d["id"], "ligne": d["ligne"], "theme": clean, "controle": TH.controle_theme(clean)})
        geo.store["themes_defauts"] = cache
    return web.json_response({"ok": True, "defauts": cache})


@REGISTRY.route("GET", "/geo/themes", level="tout")
async def listing(geo, request):
    key, of = owner_of(request)
    with _LOCK:
        mine = _all(geo).get(key) or {"themes": {}}
        themes = [_resume(tid, e) for tid, e in mine["themes"].items()]
    themes.sort(key=lambda t: t["at"], reverse=True)
    return web.json_response({"ok": True, "of": of, "themes": themes, "max": MAX_THEMES, "max_versions": MAX_VERSIONS})


@REGISTRY.route("POST", "/geo/themes", level="tout")
async def save(geo, request):
    key, of = owner_of(request)
    body = await _body(request)
    if not isinstance(body, dict) or set(body.keys()) - {"id", "theme"}:
        raise GeoError("thème refusé : envoyez {id?, theme}")
    try:
        clean, notices = TH.verifier_theme(body.get("theme"))
    except TH.ThemeRefused as e:
        raise GeoError(str(e))
    tid = body.get("id")
    now = int(time.time() * 1000)
    with _LOCK:
        book = _all(geo)
        mine = book.setdefault(key, {"themes": {}})
        themes = mine["themes"]
        if tid is not None:
            if not isinstance(tid, str) or tid not in themes:
                raise GeoError("thème inconnu", 404)
            entry = themes[tid]
            entry["versions"] = ([{"at": now, "theme": clean}] + entry["versions"])[:MAX_VERSIONS]
            entry["at"] = now
        else:
            if len(themes) >= MAX_THEMES:
                raise GeoError(f"{MAX_THEMES} thèmes au plus : effacez-en un d'abord", 409)
            tid = secrets.token_hex(ID_LEN // 2)
            themes[tid] = {"versions": [{"at": now, "theme": clean}], "at": now}
        snap = _snapshot(geo, book)
    await _save(geo, snap)
    return web.json_response({"ok": True, "of": of, "id": tid, "theme": clean, "notices": notices,
                              "controle": TH.controle_theme(clean)})


@REGISTRY.route("GET", "/geo/themes/{id}", level="tout")
async def one(geo, request):
    key, of = owner_of(request)
    tid = request.match_info["id"]
    with _LOCK:
        entry = (_all(geo).get(key) or {"themes": {}})["themes"].get(tid)
        if not entry:
            raise GeoError("thème inconnu", 404)
        versions = entry["versions"]
        which = request.query.get("v")
        if which is not None:
            try:
                ver = versions[int(which)]
            except (ValueError, IndexError):
                raise GeoError("version inconnue", 404)
        else:
            ver = versions[0]
        theme = ver["theme"]
    return web.json_response({"ok": True, "of": of, "id": tid, "theme": theme, "at": ver["at"],
                              "versions": [{"at": v["at"]} for v in versions],
                              "controle": TH.controle_theme(theme)})


@REGISTRY.route("DELETE", "/geo/themes/{id}", level="tout")
async def drop(geo, request):
    key, of = owner_of(request)
    tid = request.match_info["id"]
    if tid.startswith("depart:"):
        raise GeoError("un thème d'Igor ne se supprime pas", 403)
    snap = None
    with _LOCK:
        mine = _all(geo).get(key)
        removed = bool(mine and mine["themes"].pop(tid, None))
        if removed:
            snap = _snapshot(geo, _all(geo))
    if snap:
        await _save(geo, snap)
    return web.json_response({"ok": True, "of": of, "removed": removed})


@REGISTRY.route("GET", "/geo/themes/{id}/style", level="tout")
async def style(geo, request):
    """Le thème traduit en STYLE COMPLET de la carte de secours (le moteur qu'igor-geo
    rend en entier), par variante. ?variante=nuit|jour, b3 (bâtiments 3D), ff=1 (polices),
    o=origine. Un thème Standard n'a pas de style de tuiles : 400 (la carte le rend elle-même)."""
    key, _of = owner_of(request)
    tid = request.match_info["id"]
    with _LOCK:
        entry = (_all(geo).get(key) or {"themes": {}})["themes"].get(tid)
        if not entry:
            raise GeoError("thème inconnu", 404)
        theme = entry["versions"][0]["theme"]
    if theme["base"] != "igor":
        raise GeoError("un thème Mapbox Standard n'a pas de style de tuiles : la carte le rend elle-même")
    variante = request.query.get("variante", "nuit")
    if variante not in TH.MAX_VARIANTES:
        raise GeoError("variante inconnue (nuit ou jour)")
    import fallback as F

    origin = request.query.get("o", "")
    base = fonds.public_base(request, origin if fonds._ORIGIN.match(origin) else None) + "spare"
    v = theme["variantes"][variante]
    pal = TH.palette_pour(theme, variante)
    tails = v["tailles"]
    out = F.style(
        base + "/{z}/{x}/{y}.mvt", base + "/fonts/{fontstack}/{range}.pbf",
        "jour" if variante == "jour" else "nuit",
        request.query.get("b3", "1") != "0",
        float(tails.get("batiments_opacite", 0.9)),
        base + "/igor-fonts" if request.query.get("ff") == "1" else None,
        palette=pal,
        height_factor=float(tails.get("batiments_hauteur", 1.0)),
    )
    out["name"] = "Igor · " + theme["nom"]
    return web.json_response(out)

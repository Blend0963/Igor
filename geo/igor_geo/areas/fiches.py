"""La vignette d'un lieu (Foursquare ; Tavily est retirée en 0.69), les départs d'un arrêt (PRIM, SNCF)
l'article de Wikipédia d'un lieu, en français d'abord (place/wiki),
et l'altitude le long d'une ligne (IGN) : reprise de `_register_map_extras` de
l'intégration (place/more, transit, elevation). Les clés restent ici ; les
réponses sont gardées un temps (un lieu 12 h, un arrêt 30 s, une altitude 30 jours)."""
from __future__ import annotations

import asyncio
import json
import math
import re
import time
from typing import Any
from urllib.parse import quote

import aiohttp
from aiohttp import web

import extras as X
import siri_idfm as SIRI

from ..registry import REGISTRY
from . import relais

NET_ERRORS = (aiohttp.ClientError, asyncio.TimeoutError, ValueError)
STOP_ID = re.compile(r"^[A-Za-z0-9:_.\-]{1,120}$")


def _ok(data: dict, status: int = 200) -> web.Response:
    return web.json_response(data, status=status)


def _cache(geo) -> dict[str, tuple[float, Any]]:
    return geo.store.setdefault("fiches_cache", {})


def cached(geo, key: str, ttl: float) -> Any:
    hit = _cache(geo).get(key)
    return hit[1] if hit and time.time() - hit[0] < ttl else None


def keep(geo, key: str, val: Any) -> Any:
    c = _cache(geo)
    if len(c) > 600:
        for k in sorted(c, key=lambda k: c[k][0])[:200]:
            c.pop(k, None)
    c[key] = (time.time(), val)
    return val


def num(q: Any, k: str) -> float | None:
    try:
        v = float(q.get(k))
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


async def _get_json(geo, method: str, url: str, timeout: float, **kw) -> tuple[int, Any, bytes]:
    """(statut, JSON si 200, corps brut) ; réponses plafonnées."""
    status, _h, body = await relais.fetch(geo, method, url, cap=relais.SMALL, timeout=timeout, **kw)
    return status, (json.loads(body) if status == 200 else None), body


@REGISTRY.route("GET", "/geo/place/more", level="carte")
async def place_more(geo, request):
    q = request.query
    lat, lon, name = num(q, "lat"), num(q, "lon"), str(q.get("name") or "").strip()[:80]
    if lat is None or lon is None or not name:
        return _ok({"ok": False, "error": "lat, lon, name"}, 400)
    fk = geo.opt("foursquare_key")
    ck = f"{lat:.4f},{lon:.4f},{X.norm(name)}"
    hit = cached(geo, ck, 12 * 3600)
    if hit is not None:
        return _ok(hit)

    async def fsq() -> Any:
        if not fk:
            return None
        url, params, headers = X.fsq_request(fk, lat, lon, name)
        try:
            status, body, raw = await _get_json(geo, "GET", url, 6, params=params, headers=headers)
            if status != 200:
                geo.diag("foursquare", False, f"HTTP {status} : {relais.short(raw)}")
                return {"error": status}
            got = X.fsq_parse(body, name)
            geo.diag("foursquare", True, f"« {name} » : " + ("trouvé" + (f", note {got['rating']}" if got and got.get("rating") else ", sans note") if got else "aucun lieu de ce nom à 250 m"))
            return got
        except NET_ERRORS as err:
            geo.diag("foursquare", False, f"injoignable : {type(err).__name__} {err}")
            return None

    f = await fsq()
    # « web » reste (toujours vide) pour les cartes d'avant : Tavily est retirée.
    out = {"ok": True, "fsq": f if isinstance(f, dict) and "error" not in f else None, "web": None,
           "keys": {"foursquare": bool(fk)}}
    if f is None or "error" not in (f or {}):
        keep(geo, ck, out)
    return _ok(out)


# ----- Wikipédia, en français d'abord -----

WIKI_TAG = re.compile(r"^([A-Za-z-]{2,32}):(.{1,200})$")
WIKIDATA_ID = re.compile(r"^Q[1-9][0-9]{0,11}$")
WIKI_KEEP, WIKI_NOTHING = 7 * 86400, 86400
WIKI_EXTRACT_MAX = 1200


class _WikiDown(Exception):
    """Wikipédia ou Wikidata n'a pas répondu : rien n'est gardé."""


async def _wiki_ask(geo, host: str, params: dict[str, str]) -> Any:
    try:
        status, body, _raw = await _get_json(geo, "GET", f"https://{host}/w/api.php", 6, params={**params, "format": "json", "formatversion": "2"})
    except (*NET_ERRORS, relais.Refused) as err:
        raise _WikiDown(type(err).__name__) from err
    if status != 200 or not isinstance(body, dict):
        raise _WikiDown(f"HTTP {status}")
    return body


def _first_page(body: Any) -> dict | None:
    pages = (body.get("query") or {}).get("pages") if isinstance(body.get("query"), dict) else None
    page = pages[0] if isinstance(pages, list) and pages and isinstance(pages[0], dict) else None
    return page if page and not page.get("missing") and not page.get("invalid") and isinstance(page.get("title"), str) else None


async def _wiki_article(geo, lang: str, title: str, repli: bool) -> dict | None:
    """Le début de l'article (redirections suivies par Wikipédia) ; None s'il n'existe pas."""
    host = relais.wiki_host(lang)
    if not host:
        return None
    page = _first_page(await _wiki_ask(geo, host, {"action": "query", "prop": "extracts", "exintro": "1", "explaintext": "1", "exsentences": "4",
                                                   "redirects": "1", "titles": title}))
    if not page:
        return None
    name = page["title"][:200]
    extract = " ".join(str(page.get("extract") or "").split())[:WIKI_EXTRACT_MAX]
    # L'adresse est écrite ici, jamais reprise d'une réponse.
    return {"ok": True, "lang": lang, "title": name, "url": f"https://{host}/wiki/{quote(name.replace(' ', '_'), safe='')}", "extract": extract, "repli": repli}


async def _wiki_find(geo, tag: tuple[str, str] | None, qid: str, name: str, city: str) -> dict | None:
    """L'ordre : l'étiquette en français ; Wikidata (frwiki) ; le lien de langue vers le français ;
    la langue de l'étiquette (repli) ; la recherche sur Wikipédia en français."""
    if tag and tag[0] == "fr":
        got = await _wiki_article(geo, "fr", tag[1], False)
        if got:
            return got
    if qid:
        body = await _wiki_ask(geo, relais.WIKIDATA_HOST, {"action": "wbgetentities", "ids": qid, "props": "sitelinks", "sitefilter": "frwiki"})
        ent = (body.get("entities") or {}).get(qid) if isinstance(body.get("entities"), dict) else None
        title = (((ent or {}).get("sitelinks") or {}).get("frwiki") or {}).get("title") if isinstance(ent, dict) else None
        if isinstance(title, str) and title.strip():
            got = await _wiki_article(geo, "fr", title[:200], False)
            if got:
                return got
    if tag and tag[0] != "fr":
        page = _first_page(await _wiki_ask(geo, relais.wiki_host(tag[0]), {"action": "query", "prop": "langlinks", "lllang": "fr", "redirects": "1", "titles": tag[1]}))
        links = (page or {}).get("langlinks")
        title = links[0].get("title") if isinstance(links, list) and links and isinstance(links[0], dict) else None
        if isinstance(title, str) and title.strip():
            got = await _wiki_article(geo, "fr", title[:200], False)
            if got:
                return got
        if page:
            got = await _wiki_article(geo, tag[0], tag[1], True)
            if got:
                return got
    if name:
        body = await _wiki_ask(geo, "fr.wikipedia.org", {"action": "query", "list": "search", "srlimit": "1", "srsearch": f"{name} {city}".strip()})
        found = (body.get("query") or {}).get("search") if isinstance(body.get("query"), dict) else None
        title = found[0].get("title") if isinstance(found, list) and found and isinstance(found[0], dict) else None
        if isinstance(title, str) and title.strip():
            return await _wiki_article(geo, "fr", title[:200], False)
    return None


@REGISTRY.route("GET", "/geo/place/wiki", level="carte")
async def place_wiki(geo, request):
    """L'article de Wikipédia d'un lieu, en français quand il existe (`repli: true` : dans une autre langue)."""
    q = request.query
    raw_tag, qid = str(q.get("wikipedia") or "").strip(), str(q.get("wikidata") or "").strip()
    name, city = str(q.get("name") or "").strip(), str(q.get("city") or "").strip()[:80]
    bad = len(raw_tag) > 240 or len(name) > 120 or (qid and not WIKIDATA_ID.match(qid)) or not (raw_tag or qid or name)
    if bad:
        return _ok({"ok": False, "error": "wikipedia, wikidata ou name"}, 400)
    # Une étiquette dont la langue n'est pas un code de langue est ignorée : elle ne devient jamais un hôte.
    m = WIKI_TAG.match(raw_tag)
    lang = m.group(1).lower() if m else ""
    tag = (lang, m.group(2).strip()) if m and relais.wiki_host(lang) and m.group(2).strip() else None
    ck = "wiki" + json.dumps([list(tag) if tag else None, qid, X.norm(name), X.norm(city)], ensure_ascii=False)
    hit = cached(geo, ck, WIKI_KEEP)
    if hit is not None and (hit.get("ok") or time.time() - _cache(geo)[ck][0] < WIKI_NOTHING):
        return _ok(hit)
    try:
        got = await _wiki_find(geo, tag, qid, name, city)
    except _WikiDown as err:
        geo.diag("wikipedia", False, f"injoignable : {err}")
        return _ok({"ok": False, "error": "injoignable"})
    geo.diag("wikipedia", True, "article trouvé" + (" (pas en français)" if got and got["repli"] else "") if got else "rien trouvé")
    return _ok(keep(geo, ck, got or {"ok": False, "error": "rien"}))


class _Upstream(Exception):
    pass


@REGISTRY.route("GET", "/geo/transit", level="carte")
async def transit(geo, request):
    """Les passages d'un arrêt. [mode] : le mode de l'arrêt touché (bus, tram, subway, rer, train…). Un arrêt de bus
    ou de tram se lit à son poteau (le côté de la route touché), une gare ou une station à sa zone d'arrêt ; les
    passages des autres modes (le métro voisin) sont écartés, et toutes les lignes de l'arrêt sont données (`lines`)."""
    q = request.query
    lat, lon, name = num(q, "lat"), num(q, "lon"), str(q.get("name") or "").strip()[:80]
    mode = str(q.get("mode") or "").strip().lower()[:20]
    if lat is None or lon is None:
        return _ok({"ok": False, "error": "lat, lon"}, 400)
    src = X.navitia_source(lon, lat, geo.opt("prim_key") or None, geo.opt("sncf_key") or None)
    if not src:
        return _ok({"ok": True, "enabled": False})
    ck = f"t{lat:.4f},{lon:.4f},{X.norm(name)},{mode}"
    # 15 s : les passages changent vite (« dans 5 min » alors qu'il est passé, 21 décembre).
    hit = cached(geo, ck, 15)
    if hit is not None:
        return _ok(hit)
    base, headers = src
    which = "prim" if base == X.PRIM_BASE else "sncf"
    poteau = X.FAMILLE_DE.get(mode) in ("bus", "tram")

    async def ask(path: str, params: dict[str, str]) -> Any:
        status, body, raw = await _get_json(geo, "GET", base + path, 8, params=params, headers=headers)
        if status != 200:
            geo.diag(which, False, f"{path.split('/')[-1]} : HTTP {status} {relais.short(raw)}")
            raise _Upstream(f"{which.upper()} a répondu {status}")
        return body

    try:
        sk = f"s{lat:.4f},{lon:.4f},{X.norm(name)},{'p' if poteau else 'z'}"
        stop = cached(geo, sk, 86400)
        if stop is None:
            stop = {}
            if poteau:
                # Le poteau du côté touché, tout près (80 m) ; sinon la zone d'arrêt, comme avant.
                p = X.pick_stop_point(await ask(*X.nearby_path(lon, lat, 80, "stop_point")), name) or {}
                if STOP_ID.match(str(p.get("id") or "")):
                    stop = {**p, "kind": "stop_points"}
            if not stop:
                a = X.pick_stop_area(await ask(*X.nearby_path(lon, lat)), name) or {}
                if STOP_ID.match(str(a.get("id") or "")):
                    stop = {**a, "kind": "stop_areas"}
            keep(geo, sk, stop)  # un identifiant étrange ne va jamais dans une adresse
        if not stop.get("id"):
            geo.diag(which, True, f"aucun arrêt à 300 m de {lat:.5f},{lon:.5f}" + (f" (« {name} »)" if name else ""))
            return _ok(keep(geo, ck, {"ok": True, "enabled": True, "stop": None, "departures": []}))
        kind = stop.get("kind") or "stop_areas"
        deps = X.parse_departures(await ask(*X.departures_path(stop["id"], kind)), mode=mode)
        lk = f"l2{stop['id']},{mode}"
        lines = cached(geo, lk, 86400)
        if lines is None:
            try:
                lines = keep(geo, lk, X.parse_lines(await ask(*X.lines_path(stop["id"], kind)), mode=mode))
            except (_Upstream, *NET_ERRORS):
                lines = []  # sans la liste des lignes, les passages suffisent
        direct = False
        if which == "prim":
            # Les passages en direct d'IDFM (SIRI Lite) remplacent ceux de Navitia quand ils répondent ; Navitia reste
            # le repli et donne les perturbations.
            vivants = await _passages_directs(geo, stop["id"], lines, headers)
            if vivants:
                deps = {**deps, "departures": vivants}
                direct = True
        geo.diag(which, True, f"« {stop.get('name')} » : {len(deps['departures'])} départ(s), {len(lines)} ligne(s)")
    except _Upstream as err:
        return _ok({"ok": False, "enabled": True, "error": str(err)[:120]})
    except NET_ERRORS as err:
        geo.diag(which, False, f"injoignable : {type(err).__name__} {err}")
        return _ok({"ok": False, "enabled": True, "error": str(err)[:120]})
    arret = {"id": stop["id"], "name": stop.get("name", "")}
    lignes = [{k: v for k, v in l.items() if k != "ref"} for l in lines]
    return _ok(keep(geo, ck, {"ok": True, "enabled": True, "stop": arret, "source": which, "direct": direct, "lines": lignes, **deps}))


async def _passages_directs(geo, stop_id: str, lines: list, headers: dict) -> list:
    """Les prochains passages d'IDFM en direct pour cet arrêt ; [] s'ils ne répondent pas (le repli fait le reste)."""
    ref = SIRI.monitoring_ref(stop_id)
    if not ref or not any(isinstance(l, dict) and l.get("ref") for l in lines):
        return []
    try:
        status, body, raw = await _get_json(geo, "GET", SIRI.STOP_MONITORING_URL, 8, params={"MonitoringRef": ref}, headers=headers)
    except (*NET_ERRORS, ValueError) as err:
        geo.diag("prim_direct", False, f"injoignable ou illisible : {type(err).__name__}")
        return []
    if status != 200:
        geo.diag("prim_direct", False, f"HTTP {status} {relais.short(raw)}")
        return []
    got = SIRI.parse(body, lines, SIRI.now_utc())
    geo.diag("prim_direct", True, f"{len(got)} passage(s) en direct")
    return got


@REGISTRY.route("POST", "/geo/elevation", level="carte")
async def elevation(geo, request):
    """Les altitudes le long d'une ligne (le profil d'un sentier), demandées à l'IGN (sans clé)."""
    try:
        pts = [[float(p[0]), float(p[1])] for p in (await request.json()).get("points") or []][:150]
        if not all(math.isfinite(a) and math.isfinite(b) for a, b in pts):
            raise ValueError
    except (ValueError, TypeError, IndexError, AttributeError, KeyError):
        return _ok({"ok": False, "error": "points: [[lon, lat], …]"}, 400)
    if len(pts) < 2:
        return _ok({"ok": False, "error": "deux points au moins"}, 400)
    ck = "alt" + ";".join(f"{p[0]:.4f},{p[1]:.4f}" for p in pts)
    hit = cached(geo, ck, 30 * 86400)
    if hit is not None:
        return _ok(hit)
    zs: list = []
    try:
        for i in range(0, len(pts), 50):
            part = pts[i:i + 50]
            status, raw, body = await _get_json(geo, "GET", X.IGN_ALTI_URL, 15, params=X.alti_params(part))
            if status != 200:
                geo.diag("ign", False, f"HTTP {status} : {relais.short(body)}")
                return _ok({"ok": False, "error": f"IGN {status}"})
            got = X.alti_parse(raw, len(part))
            if got is None:
                geo.diag("ign", False, "réponse illisible : " + json.dumps(raw)[:160])
                return _ok({"ok": False, "error": "réponse de l'IGN illisible"})
            zs += got
    except NET_ERRORS as err:
        geo.diag("ign", False, f"injoignable : {type(err).__name__} {err}")
        return _ok({"ok": False, "error": "IGN injoignable"})
    geo.diag("ign", True, f"{len(zs)} altitudes")
    up, down = X.climb(zs)
    return _ok(keep(geo, ck, {"ok": True, "z": zs, "up": up, "down": down}))

"""G1 — les fonds de carte : TomTom (tuiles et relais 3D), la carte de secours,
le diagnostic de la carte. Sans réseau : le client HTTP est un faux (fakes.py)."""
from __future__ import annotations

import gzip
import json
import struct

import aiohttp

from conftest import H, client_for, run
from fakes import FakeResp, FakeSession, ranged

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 20


def _geo(data_dir, handler=None, env=None):
    from igor_geo.core import Geo
    g = Geo(data_dir, env=env)
    if handler is not None:
        g.http = FakeSession(handler)
    return g


def HB(level="carte", base=None, **more):
    h = H(level)
    if base is not None:
        h["X-Igor-Geo-Base"] = base
    h.update(more)
    return h


# ----- l'adresse que le navigateur peut joindre -----

def test_public_base():
    from aiohttp.test_utils import make_mocked_request
    from igor_geo.areas.fonds import public_base

    def req(**h):
        return make_mocked_request("GET", "/geo/x", headers=h)
    assert public_base(req()) == "/geo/"
    assert public_base(req(**{"X-Igor-Geo-Base": "/site/geo/"})) == "/site/geo/"
    assert public_base(req(**{"X-Igor-Geo-Base": "https://igor.maison/site/geo/"})) == "https://igor.maison/site/geo/"
    # le site dit d'où vient le navigateur : l'adresse devient complète (les « workers » de MapLibre en ont besoin)
    assert public_base(req(**{"X-Igor-Geo-Base": "/site/geo/", "X-Forwarded-Proto": "https",
                               "X-Forwarded-Host": "igor.maison"})) == "https://igor.maison/site/geo/"
    assert public_base(req(**{"X-Igor-Geo-Base": "/site/geo/"}), origin="http://10.0.0.2:8123") == "http://10.0.0.2:8123/site/geo/"
    # ce qui n'est pas un préfixe propre est ignoré
    for bad in ("//ailleurs.example/", "/site/geo", "javascript:x/", "/a\"b/", "/a//b/", "https://x/../"):
        assert public_base(req(**{"X-Igor-Geo-Base": bad})) == "/geo/", bad
    assert public_base(req(), origin="https://a.b/c") == "/geo/"
    assert public_base(req(**{"X-Forwarded-Proto": "ftp", "X-Forwarded-Host": "a.b"})) == "/geo/"
    assert public_base(req(**{"X-Forwarded-Proto": "https", "X-Forwarded-Host": "a.b\"/"})) == "/geo/"


# ----- TomTom : les tuiles du fond -----

def test_basemap_tile_relays_with_the_key_and_keeps_it_hidden(data_dir):
    seen = []

    def h(url, kw):
        seen.append(url)
        return FakeResp(200, PNG, {"Content-Type": "image/png"})

    async def go():
        g = _geo(data_dir, h)
        c = await client_for(g)
        try:
            r = await c.get("/geo/basemap/3/2/1.png", headers=HB())
            assert r.status == 200 and await r.read() == PNG
            assert r.headers["Content-Type"] == "image/png"
            assert r.headers["Cache-Control"] == "private, max-age=604800"
            assert "/3/2/1" in seen[0] and "key=TT" in seen[0]
            # la même tuile : de la mémoire, sans redemander
            r = await c.get("/geo/basemap/3/2/1.png", headers=HB())
            assert r.status == 200 and len(seen) == 1
            assert (await c.get("/geo/basemap/3/9/1.png", headers=HB())).status == 400  # hors de la grille
            assert (await c.get("/geo/basemap/a/1/1.png", headers=HB())).status == 400
            assert (await c.get("/geo/basemap/3/2/1.png")).status == 404  # sans le secret du site
        finally:
            await c.close()
    run(go())


def test_basemap_tries_the_next_address_and_remembers_it(data_dir):
    def h(url, kw):
        if "orbis" in url:
            return FakeResp(403, "Forbidden key=TT")
        return FakeResp(200, PNG)

    async def go():
        g = _geo(data_dir, h)
        c = await client_for(g)
        try:
            assert (await c.get("/geo/basemap/2/1/1.png", headers=HB())).status == 200
            assert len(g.http.urls) == 3
            assert (await c.get("/geo/basemap/2/1/2.png", headers=HB())).status == 200
            assert len(g.http.urls) == 4 and "map/1/tile/basic/night" in g.http.urls[-1]  # la bonne adresse d'abord
        finally:
            await c.close()
    run(go())


def test_basemap_refused_says_so_without_the_key(data_dir):
    def h(url, kw):
        if "night" in url:
            raise aiohttp.ClientConnectionError()
        return FakeResp(403, "Forbidden key=TT")

    async def go():
        g = _geo(data_dir, h)
        c = await client_for(g)
        try:
            r = await c.get("/geo/basemap/2/1/1.png", headers=HB())
            assert r.status == 502 and "TT" not in await r.text()
            d = g.diag_all()["fond TomTom"]
            assert d["ok"] is False and "TT" not in json.dumps(d)
        finally:
            await c.close()
    run(go())


def test_basemap_without_key_is_404(data_dir):
    async def go():
        g = _geo(data_dir, lambda u, k: FakeResp(200, PNG), env={"traffic_key": ""})
        c = await client_for(g)
        try:
            r = await c.get("/geo/basemap/2/1/1.png", headers=HB())
            assert r.status == 404 and "TomTom" in await r.text()
            assert g.http.urls == []
        finally:
            await c.close()
    run(go())


# ----- TomTom : le relais de la carte 3D -----

STYLE = json.dumps({"version": 8, "sources": {"v": {"type": "vector", "url": "https://api.tomtom.com/maps/orbis/map-display/tile.json?key=TT&apiVersion=1"}},
                    "sprite": "https://api.tomtom.com/maps/orbis/sprite?key=TT", "glyphs": "https://api.tomtom.com/maps/orbis/glyphs/{fontstack}/{range}.pbf?key=TT"})
# TomTom échappe parfois les « / » dans ses JSON (« https:\/\/api.tomtom.com\/… »)
STYLE = STYLE.replace("https://api.tomtom.com/maps/orbis/sprite", "https:\\/\\/api.tomtom.com\\/maps\\/orbis\\/sprite")


def test_tomtom_style_is_rewritten_to_the_site_prefix(data_dir):
    def h(url, kw):
        assert url.startswith("https://api.tomtom.com/") and "key=TT" in url
        return FakeResp(200, STYLE)

    async def go():
        g = _geo(data_dir, h)
        c = await client_for(g)
        try:
            r = await c.get("/geo/tomtom/style.json", headers=HB(base="/site/geo/", **{"X-Forwarded-Proto": "https", "X-Forwarded-Host": "igor.maison"}))
            assert r.status == 200 and r.headers["Cache-Control"] == "private, max-age=3600"
            text = await r.text()
            assert "TT" not in text and "api.tomtom.com" not in text
            s = json.loads(text)
            assert s["sources"]["v"]["url"] == "https://igor.maison/site/geo/tomtom/maps/orbis/map-display/tile.json?apiVersion=1"
            assert s["glyphs"].startswith("https://igor.maison/site/geo/tomtom/maps/orbis/glyphs/")
            assert s["sprite"].startswith("https://igor.maison/site/geo/tomtom/maps")
            # sans en-tête : le préfixe par défaut
            r = await c.get("/geo/tomtom/style.json", headers=HB())
            assert json.loads(await r.text())["sources"]["v"]["url"].startswith("/geo/tomtom/maps/")
        finally:
            await c.close()
    run(go())


def test_tomtom_relay_tiles_json_and_refusals(data_dir):
    def h(url, kw):
        if "tile.json" in url:
            return FakeResp(200, '{"tiles":["https://api.tomtom.com/maps/orbis/t/{z}/{x}/{y}.pbf?key=TT"]}', {"Content-Type": "application/json; charset=utf-8"})
        if "missing" in url:
            return FakeResp(404, "")
        if "page" in url:
            return FakeResp(200, "<script>alert(1)</script>", {"Content-Type": "text/html"})
        if "broken" in url:
            return FakeResp(500, "")
        return FakeResp(200, b"\x1a\x02pbf", {"Content-Type": "application/x-protobuf"})

    async def go():
        g = _geo(data_dir, h)
        c = await client_for(g)
        try:
            r = await c.get("/geo/tomtom/maps/orbis/map-display/tile.json?apiVersion=1&key=VOLÉE", headers=HB(base="/site/geo/"))
            assert r.status == 200 and r.headers["Content-Type"].startswith("application/json")
            assert json.loads(await r.text())["tiles"] == ["/site/geo/tomtom/maps/orbis/t/{z}/{x}/{y}.pbf"]
            assert g.http.urls[-1].endswith("apiVersion=1&key=TT")  # la clé de la carte est retirée, la nôtre ajoutée
            r = await c.get("/geo/tomtom/maps/orbis/t/1/0/0.pbf", headers=HB())
            assert r.status == 200 and await r.read() == b"\x1a\x02pbf" and r.headers["Cache-Control"] == "private, max-age=86400"
            n = len(g.http.urls)
            assert (await c.get("/geo/tomtom/maps/orbis/t/1/0/0.pbf", headers=HB())).status == 200 and len(g.http.urls) == n
            assert (await c.get("/geo/tomtom/search/2/search/x.json", headers=HB())).status == 403  # pas un coin des cartes
            assert (await c.get("/geo/tomtom/maps/missing.pbf", headers=HB())).status == 404
            # relecture de sécurité : le chemin décodé est jugé aussi, jamais de HTML sous l'adresse du site
            n = len(g.http.urls)
            assert (await c.get("/geo/tomtom/maps/%2e%2e/search/2/x.json", headers=HB())).status == 403
            assert len(g.http.urls) == n
            assert (await c.get("/geo/tomtom/maps/page.pbf", headers=HB())).status == 502
            assert (await c.get("/geo/tomtom/maps/broken.pbf", headers=HB())).status == 502
            assert all(k.get("allow_redirects") is False for k in g.http.kwargs)
        finally:
            await c.close()
    run(go())


def test_tomtom_style_refused_everywhere(data_dir):
    async def go():
        g = _geo(data_dir, lambda u, k: FakeResp(403, "Forbidden key=TT"))
        c = await client_for(g)
        try:
            r = await c.get("/geo/tomtom/style.json", headers=HB())
            assert r.status == 502 and "TT" not in await r.text()
            assert len(g.http.urls) == 3
        finally:
            await c.close()
    run(go())


# ----- la carte de secours -----

def _pmtiles(tid: int, data: bytes) -> bytes:
    from fallback import write_directory
    root = write_directory([(tid, 0, len(data), 1)])
    head = b"PMTiles" + bytes([3]) + struct.pack("<11Q", 127, len(root), 0, 0, 127 + len(root), 0, 127 + len(root), len(data), 1, 1, 1) \
        + bytes([1, 1, 2, 1, 0, 14])
    head += b"\0" * (127 - len(head))
    return head + root + data


def test_spare_download_one_pass_then_served(data_dir):
    import fallback as F
    from igor_geo.areas.fonds import spare_map, spare_once

    x, y = F.lonlat_tile(10, 2.35, 48.85)
    tid = F.tile_id(10, x, y)
    tile = gzip.compress(b"tuile de Paris")
    planet = _pmtiles(tid, tile)

    def h(url, kw):
        if url == F.BUILDS_URL:
            return FakeResp(200, json.dumps([{"key": "20261101.pmtiles"}, {"key": "20261201.pmtiles"}, {"key": "notes.txt"}]))
        if url == F.BUILD_URL.format(key="20261201.pmtiles"):
            return ranged(planet, kw)
        if "basemaps-assets/fonts" in url:
            return FakeResp(200, b"glyphes")
        return FakeResp(404, "")

    async def go():
        g = _geo(data_dir, h, env={"spare_download": "1"})
        spare = spare_map(g)
        await spare_once(g, spare, pause=0)
        assert spare.meta("build") == "20261201.pmtiles"
        assert spare.tile(10, x, y) == tile
        assert spare.font("Noto Sans Regular/0-255") == b"glyphes"
        st = spare.status()
        assert st["ready"] is True and st["pieces_done"] == st["pieces_total"]
        n = len(g.http.urls)
        await spare_once(g, spare, pause=0)  # rien à refaire : ni le planisphère, ni les polices
        assert all("Range" not in (k.get("headers") or {}) or k["headers"]["Range"] == "bytes=0-16383" for k in g.http.kwargs[n:])

        c = await client_for(g)
        try:
            r = await c.get(f"/geo/spare/10/{x}/{y}.mvt", headers=HB())
            assert r.status == 200 and r.headers["Content-Encoding"] == "gzip" and await r.read() == b"tuile de Paris"
            assert r.headers["Content-Type"] == "application/x-protobuf"
            assert (await c.get(f"/geo/spare/10/{x + 1}/{y}.mvt", headers=HB())).status == 204
            assert (await c.get("/geo/spare/16/0/0.mvt", headers=HB())).status == 204
            assert (await c.get("/geo/spare/a/0/0.mvt", headers=HB())).status == 400
            r = await c.get("/geo/spare/fonts/Noto%20Sans%20Regular,Arial/0-255.pbf", headers=HB())
            assert r.status == 200 and await r.read() == b"glyphes"
            r = await c.get("/geo/spare/fonts/Noto%20Sans%20Regular/9999-10000.pbf", headers=HB())
            assert r.status == 200 and await r.read() == b""
            r = await c.get("/geo/spare/status", headers=HB())
            s = await r.json()
            assert s["ok"] is True and s["ready"] is True and s["tiles"] == 1
        finally:
            await c.close()
    run(go())


def test_spare_style_points_at_the_site(data_dir):
    async def go():
        g = _geo(data_dir)
        c = await client_for(g)
        try:
            r = await c.get("/geo/spare/style.json?t=jour&b3=0&bo=0.5&ff=1&o=https%3A%2F%2Figor.maison", headers=HB(base="/site/geo/"))
            s = await r.json()
            src = next(iter(s["sources"].values()))
            assert src["tiles"] == ["https://igor.maison/site/geo/spare/{z}/{x}/{y}.mvt"]
            assert s["glyphs"] == "https://igor.maison/site/geo/spare/fonts/{fontstack}/{range}.pbf"
            url = next(iter(s["font-faces"].values()))[0]["url"]
            assert url.startswith("https://igor.maison/site/geo/spare/igor-fonts/") and url.endswith(".woff2")
            # une origine douteuse est ignorée ; sans « ff », pas de polices d'Igor
            r = await c.get("/geo/spare/style.json?o=javascript:alert(1)", headers=HB())
            s = await r.json()
            assert next(iter(s["sources"].values()))["tiles"] == ["/geo/spare/{z}/{x}/{y}.mvt"] and "font-faces" not in s
            assert (await c.get("/geo/spare/style.json?bo=abc", headers=HB())).status == 200
        finally:
            await c.close()
    run(go())


def test_igor_fonts_are_served_and_nothing_else(data_dir):
    async def go():
        g = _geo(data_dir)
        c = await client_for(g)
        try:
            r = await c.get("/geo/spare/igor-fonts/rubik-latin-400-normal.woff2", headers=HB())
            assert r.status == 200 and r.headers["Content-Type"] == "font/woff2" and len(await r.read()) > 1000
            assert (await c.get("/geo/spare/igor-fonts/OFL-Rubik.txt", headers=HB())).status == 404
            assert (await c.get("/geo/spare/igor-fonts/..%2F..%2Ffallback.py", headers=HB())).status == 404
            assert (await c.get("/geo/spare/igor-fonts/absente.woff2", headers=HB())).status == 404
        finally:
            await c.close()
    run(go())


def test_spare_loop_waits_for_the_option(data_dir, monkeypatch):
    """Sans « spare_download » : aucune requête (des dizaines de Go, demandés seulement à la main)."""
    import asyncio
    from igor_geo.areas import fonds

    naps = []

    async def nap(s):
        naps.append(s)
        if len(naps) > 3:
            raise asyncio.CancelledError

    monkeypatch.setattr(fonds, "_sleep", nap)

    async def go():
        g = _geo(data_dir, lambda u, k: FakeResp(500, ""))
        try:
            await fonds.spare_loop(g)
        except asyncio.CancelledError:
            pass
        assert g.http.urls == [] and naps == [180, 600, 600, 600]
    run(go())


# ----- le diagnostic -----

def test_map_diag_says_which_keys_never_their_value(data_dir):
    async def go():
        g = _geo(data_dir, env={"here_key": "HHHHHHHH", "nextcloud_url": "https://nc", "nextcloud_user": "u"})
        g.diag("itinéraire", True, "ok")
        g.here_take("routing")
        c = await client_for(g)
        try:
            assert (await c.get("/geo/map/diag", headers=HB("carte"))).status == 403
            r = await c.get("/geo/map/diag", headers=HB("tout"))
            text = await r.text()
            d = json.loads(text)
            assert d["ok"] is True
            assert d["keys"] == {"mapbox": True, "tomtom": True, "here": True, "foursquare": False, "tavily": False,
                                 "prim": False, "sncf": False, "nextcloud": False}
            assert d["services"]["itinéraire"]["ok"] is True
            assert d["here"]["n"] == 1 and d["here"]["cap"] == 2
            assert "ready" in d["spare"] and "ready" in d["offline"]
            for secret in ("TT", "HHHHHHHH", "sk.secret", "pk.public", "https://nc"):
                assert secret not in text
        finally:
            await c.close()
    run(go())

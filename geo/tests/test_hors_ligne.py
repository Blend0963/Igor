"""G1 — les cartes hors ligne : PMTiles lus par morceaux (Range), styles, tuiles
raster, et les services car_map_* (une petite base SQLite fabriquée ici)."""
from __future__ import annotations

import json
import sqlite3

from conftest import H, client_for, run


def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def HB(level="carte", base=None):
    h = H(level)
    if base is not None:
        h["X-Igor-Geo-Base"] = base
    return h


def _call(c, name, data, level="carte"):
    return c.post(f"/geo/call/{name}", data=json.dumps(data), headers=HB(level))


def _pois_db(path):
    """La base de offline.py (_build_pois), avec trois lieux."""
    db = sqlite3.connect(path)
    db.execute("""CREATE TABLE pois(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, name TEXT, brand TEXT, lat REAL NOT NULL, lon REAL NOT NULL,
        street TEXT, housenumber TEXT, city TEXT, phone TEXT, website TEXT, opening_hours TEXT, wikidata TEXT, wikipedia TEXT, tags TEXT NOT NULL)""")
    db.execute("CREATE VIRTUAL TABLE poi_rtree USING rtree(id, minlon, maxlon, minlat, maxlat)")
    db.execute("CREATE VIRTUAL TABLE poi_names USING fts5(name, brand, content='pois', content_rowid='id')")
    for kind, name, lat, lon, tags in (("fuel", "Station du Pont", 48.990, 2.260, {"amenity": "fuel"}),
                                       ("cafe", "Café de la Gare", 48.992, 2.262, {"amenity": "cafe", "wikidata": "Q1"}),
                                       ("fuel", "Station lointaine", 49.5, 2.9, {"amenity": "fuel"})):
        cur = db.execute("INSERT INTO pois(kind,name,lat,lon,tags) VALUES(?,?,?,?,?)", (kind, name, lat, lon, json.dumps(tags)))
        db.execute("INSERT INTO poi_rtree VALUES(?,?,?,?,?)", (cur.lastrowid, lon, lon, lat, lat))
        db.execute("INSERT INTO poi_names(rowid, name, brand) VALUES(?,?,?)", (cur.lastrowid, name, ""))
    db.commit()
    db.close()


def test_pmtiles_whole_and_by_range(data_dir):
    from igor_geo.areas.fonds_hors_ligne import offline_maps

    async def go():
        g = _geo(data_dir)
        c = await client_for(g)
        try:
            r = await c.get("/geo/offline/tiles.pmtiles", headers=HB())
            assert r.status == 404 and "car_map_update" in await r.text()
            maps = offline_maps(g)
            blob = bytes(range(256)) * 10
            maps.tiles.write_bytes(blob)
            maps.tiles_lite.write_bytes(b"lite")
            r = await c.get("/geo/offline/tiles.pmtiles", headers=HB())
            assert r.status == 200 and await r.read() == blob
            assert r.headers["Accept-Ranges"] == "bytes" and r.headers["Content-Type"] == "application/vnd.pmtiles"
            assert r.headers["Cache-Control"] == "public, max-age=86400"
            r = await c.get("/geo/offline/tiles.pmtiles", headers={**HB(), "Range": "bytes=10-19"})
            assert r.status == 206 and await r.read() == blob[10:20]
            assert r.headers["Content-Range"] == f"bytes 10-19/{len(blob)}"
            r = await c.get("/geo/offline/tiles.pmtiles", headers={**HB(), "Range": "bytes=2550-"})
            assert r.status == 206 and await r.read() == blob[2550:]
            r = await c.get("/geo/offline/tiles.pmtiles", headers={**HB(), "Range": "bytes=2550-99999"})
            assert r.status == 206 and await r.read() == blob[2550:]
            r = await c.get("/geo/offline/tiles.pmtiles", headers={**HB(), "Range": "bytes=-6"})
            assert r.status == 206 and await r.read() == blob[-6:]
            for bad in ("bytes=a-b", "bytes=9999-", "bytes=20-10", "lignes=0-1", "bytes=0-1,4-5"):
                r = await c.get("/geo/offline/tiles.pmtiles", headers={**HB(), "Range": bad})
                assert r.status == 416, bad
            assert await (await c.get("/geo/offline/tiles-lite.pmtiles", headers=HB())).read() == b"lite"
        finally:
            await c.close()
    run(go())


def test_offline_styles_point_at_the_site(data_dir):
    async def go():
        g = _geo(data_dir)
        c = await client_for(g)
        try:
            h = {**HB(base="/site/geo/"), "X-Forwarded-Proto": "https", "X-Forwarded-Host": "igor.maison"}
            s = await (await c.get("/geo/offline/style.json", headers=h)).json()
            assert s["sources"]["osm"]["url"] == "pmtiles://https://igor.maison/site/geo/offline/tiles.pmtiles"
            s = await (await c.get("/geo/offline/style-lite.json", headers=HB())).json()
            assert s["sources"]["osm"]["url"] == "pmtiles:///geo/offline/tiles-lite.pmtiles"
            s = await (await c.get("/geo/offline/style-raster.json", headers=h)).json()
            assert s["sources"]["carto"]["tiles"] == ["https://igor.maison/site/geo/offline/raster/{z}/{x}/{y}.png"]
        finally:
            await c.close()
    run(go())


def test_offline_raster_tiles(data_dir):
    from igor_geo.areas.fonds_hors_ligne import offline_maps

    async def go():
        g = _geo(data_dir)
        maps = offline_maps(g)
        (maps.raster_dir / "3" / "2").mkdir(parents=True)
        (maps.raster_dir / "3" / "2" / "1.png").write_bytes(b"\x89PNGtuile")
        c = await client_for(g)
        try:
            r = await c.get("/geo/offline/raster/3/2/1.png", headers=HB())
            assert r.status == 200 and await r.read() == b"\x89PNGtuile" and r.headers["Content-Type"] == "image/png"
            assert r.headers["Cache-Control"] == "public, max-age=604800"
            assert (await c.get("/geo/offline/raster/3/2/9.png", headers=HB())).status == 404
            assert (await c.get("/geo/offline/raster/3/2/x.png", headers=HB())).status == 400
            assert (await c.get("/geo/offline/raster/3/..%2F..%2F/1.png", headers=HB())).status in (400, 404)
        finally:
            await c.close()
    run(go())


def test_car_map_services(data_dir):
    from igor_geo.areas.fonds_hors_ligne import offline_maps

    async def go():
        g = _geo(data_dir)
        c = await client_for(g)
        try:
            r = await _call(c, "car_map_pois", {"latitude": 48.99, "longitude": 2.26})
            assert await r.json() == {"ok": False, "error": "base hors ligne absente — nives.car_map_update d'abord", "pois": []}
            assert await (await _call(c, "car_map_search", {"query": "gare"})).json() == {"ok": False, "error": "base hors ligne absente", "results": []}
            _pois_db(offline_maps(g).db_path)
            r = await _call(c, "car_map_pois", {"latitude": "48.99", "longitude": 2.26, "radius_km": 2, "kinds": "fuel, cafe"})
            d = await r.json()
            assert d["ok"] is True and d["source"] == "offline" and d["kinds"] == ["fuel", "cafe"]
            assert [p["name"] for p in d["pois"]] == ["Station du Pont", "Café de la Gare"]
            r = await _call(c, "car_map_search", {"query": "cafe gare", "latitude": 48.99, "longitude": 2.26})
            d = await r.json()
            assert d["ok"] is True and d["results"][0]["name"] == "Café de la Gare" and "distance_m" in d["results"][0]
            pid = d["results"][0]["id"]
            d = await (await _call(c, "car_map_info", {"id": pid})).json()
            assert d["ok"] is True and d["poi"]["tags"]["wikidata"] == "Q1"
            assert await (await _call(c, "car_map_info", {"id": 999})).json() == {"ok": False, "error": "POI inconnu"}
            # les mêmes refus que les schémas de l'intégration
            assert (await _call(c, "car_map_pois", {"latitude": 95, "longitude": 2})).status == 400
            assert (await _call(c, "car_map_pois", {"latitude": 48, "longitude": 2, "radius_km": 80})).status == 400
            assert (await _call(c, "car_map_info", {"id": 0})).status == 400
            assert (await _call(c, "car_map_search", {})).status == 400
            d = await (await _call(c, "car_map_status", {})).json()
            assert d["ok"] is True and d["pois"] == 3 and d["ready"] is False
        finally:
            await c.close()
    run(go())


def test_car_map_update_is_for_tout_and_runs_the_module(data_dir, monkeypatch):
    from igor_geo.areas.fonds_hors_ligne import offline_maps

    async def go():
        g = _geo(data_dir)
        maps = offline_maps(g)
        asked = []

        async def fake_update(region="france", force=False, raster=False):
            asked.append((region, force, raster))
            return {"ok": True, "region": region, "pois": 12, "tiles_bytes": 0}

        monkeypatch.setattr(maps, "update", fake_update)
        c = await client_for(g)
        try:
            assert (await _call(c, "car_map_update", {})).status == 403
            assert (await _call(c, "car_map_update", {"region": "mars"}, "tout")).status == 400
            d = await (await _call(c, "car_map_update", {"region": "belgium", "force": True}, "tout")).json()
            assert d["ok"] is True and asked == [("belgium", True, False)]
            assert g.diag_all()["carte hors ligne"]["ok"] is True
        finally:
            await c.close()
    run(go())

"""Lieux, sentiers et lignes de transport : les bases SQLite d'Igor et Overpass (simulé)."""
from __future__ import annotations

import json

from conftest import H, client_for, run
from fake_net import FakeResponse, install

def _tile_xy(lon, lat, z):
    import trails as T
    return T.tile_of(lon, lat, z)


def _seed_places(geo):
    import places as P
    from igor_geo.areas import lieux
    db = lieux.places_db(geo)
    cell = (2.25, 48.75, 2.5, 49.0)
    db.seed([cell])
    rows = P.parse([
        {"type": "node", "id": 1, "lat": 48.99, "lon": 2.26, "tags": {"amenity": "restaurant", "name": "Chez Igor", "cuisine": "french"}},
        {"type": "node", "id": 2, "lat": 48.991, "lon": 2.261, "tags": {"amenity": "cafe", "name": "Le Café"}},
    ])
    db.store(cell, rows, P.now())
    return db


def test_places_tile_info_status_near(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    _seed_places(g)
    x, y = _tile_xy(2.26, 48.99, 14)

    async def go():
        c = await client_for(g)
        try:
            r = await c.get(f"/geo/places?t=14/{x}/{y}", headers=H("carte"))
            b = await r.json()
            assert r.status == 200 and b["ok"] is True and b["complete"] is True
            assert {f[5] for f in b["f"]} == {"Chez Igor", "Le Café"}
            r = await c.get("/geo/places/info?id=n1", headers=H("carte"))
            b = await r.json()
            assert b["ok"] is True and b["place"]["name"] == "Chez Igor" and b["place"]["cuisine"] == "french"
            b = await (await c.get("/geo/places/info?id=n999", headers=H("carte"))).json()
            assert b == {"ok": False, "place": None}
            b = await (await c.get("/geo/places/status", headers=H("carte"))).json()
            assert b["ok"] is True and b["places"] == 2 and b["cells_done"] == 1
            b = await (await c.get("/geo/places/near?p=48.99,2.26&r=500&s=restaurant", headers=H("carte"))).json()
            assert b["ok"] is True and [p["name"] for p in b["places"]] == ["Chez Igor"]
        finally:
            await c.close()
    run(go())


def test_places_bad_requests(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            for q in ("t=abc", "t=9/1/1", "t=17/1/1", "t=14/1", "t=14/-1/3", "t=14/99999999/3"):
                r = await c.get(f"/geo/places?{q}", headers=H("carte"))
                assert r.status == 400, q
                assert (await r.json())["ok"] is False
            assert (await c.get("/geo/places/near?p=", headers=H("carte"))).status == 400
            assert (await c.get("/geo/places/near?p=a,b", headers=H("carte"))).status == 400
            assert (await c.get("/geo/places/near?p=95,2", headers=H("carte"))).status == 400  # hors du monde : aucun point
            assert (await c.get("/geo/places/status")).status == 404  # sans le secret, rien
        finally:
            await c.close()
    run(go())


def test_places_step_fills_a_cell_and_splits_a_full_one(data_dir):
    import places as P
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)
    db = lieux.places_db(g)
    cell = (2.25, 48.75, 2.5, 49.0)
    db.seed([cell])
    answers = [FakeResponse(200, {"remark": "runtime error: Query timed out", "elements": []}),
               FakeResponse(200, {"elements": [{"type": "node", "id": 5, "lat": 48.8, "lon": 2.3, "tags": {"amenity": "pharmacy", "name": "P"}}]})]
    net = install(g, lambda m, u, kw: answers.pop(0) if answers else FakeResponse(200, {"elements": []}))
    st = {"mirror": 0, "pause": 5.0}
    run(lieux.places_step(g, db, st))
    assert db.next_cell(P.now()) != cell  # coupée en quatre
    assert st["mirror"] == 1 and st["pause"] >= 20
    run(lieux.places_step(g, db, st))
    assert db.status()["places"] == 1
    assert all(m == "POST" and u in P.OVERPASS for m, u, _ in net.calls)
    assert all(kw["allow_redirects"] is False for _, _, kw in net.calls)


def test_places_loop_is_off_unless_asked(data_dir):
    """L'intégration ne construit plus la bibliothèque (0.62.36) : ici non plus, sauf places_build."""
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(500))
    run(lieux.places_loop(g))  # revient tout de suite
    assert net.calls == []


def _trails_overpass(n=1):
    return {"elements": [{"type": "relation", "id": 77, "tags": {"route": "hiking", "name": "GR 1", "network": "nwn", "ref": "GR 1"},
                          "members": [{"type": "way", "geometry": [{"lat": 48.99, "lon": 2.26}, {"lat": 49.0, "lon": 2.27}, {"lat": 49.01, "lon": 2.29}]}]}]}


def test_trails_pending_then_fetched_then_served(data_dir):
    import trails as T
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)
    x, y = _tile_xy(2.26, 48.99, 10)
    key = f"10/{x}/{y}"
    net = install(g, lambda m, u, kw: FakeResponse(200, _trails_overpass()))

    async def go():
        c = await client_for(g)
        try:
            r = await c.get(f"/geo/trails?t={key}", headers=H("carte"))
            b = await r.json()
            assert r.status == 200 and b == {"ok": False, "pending": True, "geojson": None}
            st = lieux.trails_state(g)
            assert key in st["want"] and st["wake"].is_set()
            got = await lieux.trail_fetch(g, key, T.tile_bbox(10, x, y))
            assert got["features"]
            b = await (await c.get(f"/geo/trails?t={key}", headers=H("carte"))).json()
            assert b["ok"] is True and b["geojson"]["features"][0]["properties"]["name"] == "GR 1"
            b = await (await c.get("/geo/trails/info?id=r77", headers=H("carte"))).json()
            assert b["ok"] is True and b["trail"]["network_label"].startswith("GR")
            assert (await c.get("/geo/trails?t=11/1/1", headers=H("carte"))).status == 400
            assert (await c.get("/geo/trails?t=x", headers=H("carte"))).status == 400
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 1


def test_trails_loop_serves_a_wanted_square_without_waiting_for_its_start_pause(data_dir):
    """Juste après le démarrage (la pause de 4 minutes de la boucle), un carré que la carte
    demande est téléchargé tout de suite : la carte l'a à sa demande suivante."""
    import asyncio

    from aiohttp.test_utils import TestClient, TestServer
    from igor_geo.app import build_app
    from igor_geo.core import Geo
    g = Geo(data_dir)
    x, y = _tile_xy(2.26, 48.99, 10)
    key = f"10/{x}/{y}"
    net = install(g, lambda m, u, kw: FakeResponse(200, _trails_overpass()))

    async def go():
        c = TestClient(TestServer(build_app(g, start_loops=True)))
        await c.start_server()
        try:
            b = await (await c.get(f"/geo/trails?t={key}", headers=H("carte"))).json()
            assert b["pending"] is True
            for _ in range(40):
                await asyncio.sleep(0.05)
                b = await (await c.get(f"/geo/trails?t={key}", headers=H("carte"))).json()
                if not b.get("pending"):
                    break
            assert b["ok"] is True and b["geojson"]["features"][0]["properties"]["name"] == "GR 1"
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 1


def test_trail_fetch_tries_every_mirror_then_gives_up(data_dir):
    import places as P
    import trails as T
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(504, "trop occupé"))
    assert run(lieux.trail_fetch(g, "10/518/352", T.tile_bbox(10, 518, 352))) is None
    assert [u for _, u, _ in net.calls] == list(P.OVERPASS)


def test_trails_overpass_answer_too_big_is_dropped(data_dir, monkeypatch):
    import trails as T
    from igor_geo.areas import lieux, relais
    from igor_geo.core import Geo
    g = Geo(data_dir)
    monkeypatch.setattr(relais, "OVERPASS_CAP", 100)
    install(g, lambda m, u, kw: FakeResponse(200, _trails_overpass()))
    assert run(lieux.trail_fetch(g, "10/518/352", T.tile_bbox(10, 518, 352))) is None


def _transit_overpass():
    return {"elements": [{"type": "relation", "id": 9, "tags": {"route": "subway", "ref": "13", "network": "Métro de Paris", "name": "Métro 13"},
                          "members": [{"type": "way", "geometry": [{"lat": 48.9, "lon": 2.3}, {"lat": 48.91, "lon": 2.31}, {"lat": 48.92, "lon": 2.33}]},
                                      {"type": "node", "role": "stop", "lat": 48.9, "lon": 2.3}]}]}


def test_transit_lines_pending_then_filled(data_dir):
    import transit_lines as TL
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, _transit_overpass()))

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/transit/lines?t=11/1037/704", headers=H("carte"))
            b = await r.json()
            assert r.status == 200 and b == {"ok": True, "pending": True, "data": None}
            st = lieux.transit_state(g)
            assert st["queue"] == ["11/1037/704"] and st["wake"].is_set()
            assert await lieux.transit_fill(g, "11/1037/704") is True
            b = await (await c.get("/geo/transit/lines?t=11/1037/704", headers=H("carte"))).json()
            assert b["ok"] is True and b["data"]["v"] == TL.VERSION and b["data"]["lines"]
            assert (await c.get("/geo/transit/lines?t=10/1/1", headers=H("carte"))).status == 400
        finally:
            await c.close()
    run(go())
    assert g.diag_all()["lignes"]["ok"] is True
    assert len(net.calls) == 1


def test_transit_queue_is_bounded(data_dir):
    from igor_geo.core import Geo

    async def go():
        from igor_geo.areas import lieux
        g = Geo(data_dir)
        c = await client_for(g)
        try:
            for i in range(20):
                await c.get(f"/geo/transit/lines?t=11/{1000 + i}/704", headers=H("carte"))
            q = lieux.transit_state(g)["queue"]
            assert len(q) == 12 and q[0] == "11/1019/704"  # le dernier demandé d'abord
        finally:
            await c.close()
    run(go())


def test_transit_fill_fails_softly(data_dir):
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(429, "non"))
    assert run(lieux.transit_fill(g, "11/1037/704")) is False
    d = g.diag_all()["lignes"]
    assert d["ok"] is False and "429" in d["detail"]
    json.dumps(d)


def test_background_loops_start_and_stop_quietly(data_dir):
    """Les boucles de fond (sentiers, lignes, souvenirs) démarrent et s'arrêtent avec le service."""
    import asyncio

    from aiohttp.test_utils import TestClient, TestServer
    from igor_geo.app import build_app
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(500))

    async def go():
        c = TestClient(TestServer(build_app(g, start_loops=True)))
        await c.start_server()
        try:
            await asyncio.sleep(0.05)
            names = {t.get_coro().__name__ for t in g.tasks}
            assert {"trails_loop", "transit_loop", "souvenirs_loop"} <= names
        finally:
            await c.close()
        assert g.tasks == []
    run(go())
    assert net.calls == []


# ----- l'Overpass de la maison d'abord (catalogue Overpass A1, 21 déc. 2026) -----
MAISON = "http://overpass/api/interpreter"


def test_trail_fetch_demande_d_abord_la_maison(data_dir, monkeypatch):
    import trails as T
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    monkeypatch.setenv("OVERPASS_LOCAL", MAISON)
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, _trails_overpass()))
    assert run(lieux.trail_fetch(g, "10/518/352", T.tile_bbox(10, 518, 352))) is not None
    assert [u for _, u, _ in net.calls] == [MAISON]


def test_trail_fetch_maison_en_panne_puis_les_miroirs(data_dir, monkeypatch):
    import places as P
    import trails as T
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    monkeypatch.setenv("OVERPASS_LOCAL", MAISON)
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(504, "x"))
    assert run(lieux.trail_fetch(g, "10/518/352", T.tile_bbox(10, 518, 352))) is None
    assert [u for _, u, _ in net.calls] == [MAISON, *P.OVERPASS]


def test_transit_fill_demande_d_abord_la_maison(data_dir, monkeypatch):
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    monkeypatch.setenv("OVERPASS_LOCAL", MAISON)
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, _transit_overpass()))
    assert run(lieux.transit_fill(g, "11/1037/704")) is True
    assert [u for _, u, _ in net.calls] == [MAISON]


def test_places_step_demande_d_abord_la_maison(data_dir, monkeypatch):
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    monkeypatch.setenv("OVERPASS_LOCAL", MAISON)
    g = Geo(data_dir)
    db = lieux.places_db(g)
    db.seed([(2.25, 48.75, 2.5, 49.0)])
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    run(lieux.places_step(g, db, {"mirror": 0, "pause": 5.0}))
    assert [u for _, u, _ in net.calls] == [MAISON]


def test_sans_maison_rien_ne_change(data_dir, monkeypatch):
    import places as P
    import trails as T
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    monkeypatch.delenv("OVERPASS_LOCAL", raising=False)
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(504, "x"))
    run(lieux.trail_fetch(g, "10/518/352", T.tile_bbox(10, 518, 352)))
    assert [u for _, u, _ in net.calls] == list(P.OVERPASS)

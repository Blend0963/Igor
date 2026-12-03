"""La vignette d'un lieu (Foursquare, Tavily), les départs d'un arrêt (PRIM, SNCF)
et l'altitude le long d'un sentier (IGN) : services extérieurs simulés."""
from __future__ import annotations

from conftest import H, client_for, run
from fake_net import FakeResponse, install

KEYS = {"foursquare_key": "FSQKEY", "tavily_key": "TAVKEY", "sncf_key": "SNCFKEY", "prim_key": "PRIMKEY"}


def _geo(data_dir, **env):
    from igor_geo.core import Geo
    return Geo(data_dir, env=env)


def test_place_more_without_keys_asks_nobody(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(500))

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/place/more?lat=48.99&lon=2.26&name=Chez%20Igor", headers=H("carte"))
            assert r.status == 200 and await r.json() == {"ok": True, "fsq": None, "web": None, "keys": {"foursquare": False, "tavily": False}}
            for q in ("lat=48.99&lon=2.26", "lat=x&lon=2&name=a", "lon=2&name=a", "lat=nan&lon=2&name=a"):
                r = await c.get("/geo/place/more?" + q, headers=H("carte"))
                assert r.status == 400 and await r.json() == {"ok": False, "error": "lat, lon, name"}
        finally:
            await c.close()
    run(go())
    assert net.calls == []


def test_place_more_asks_both_and_keeps_the_answer(data_dir):
    import extras as X
    g = _geo(data_dir, **KEYS)

    def answer(m, u, kw):
        if u == X.FSQ_URL:
            assert kw["headers"]["Authorization"] == "Bearer FSQKEY"
            return FakeResponse(200, {"results": [{"name": "Chez Igor", "distance": 12, "rating": 8.4, "categories": []}]})
        if u == X.TAVILY_URL:
            assert kw["headers"]["Authorization"] == "Bearer TAVKEY"
            return FakeResponse(200, {"answer": "Un bon restaurant.", "results": [{"url": "https://ex.fr/a", "title": "A", "content": "x"},
                                                                                  {"url": "http://pas-sur.fr", "title": "B"}]})
        raise AssertionError(u)
    net = install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                b = await (await c.get("/geo/place/more?lat=48.99&lon=2.26&name=Chez%20Igor&city=Ville&kind=restaurant", headers=H("carte"))).json()
                assert b["ok"] is True and b["keys"] == {"foursquare": True, "tavily": True}
                assert b["fsq"]["rating"] == 8.4
                assert b["web"]["answer"] == "Un bon restaurant." and [x["url"] for x in b["web"]["results"]] == ["https://ex.fr/a"]
                assert "FSQKEY" not in str(b) and "TAVKEY" not in str(b)
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 2  # la deuxième fois : gardée 12 h
    assert all(kw["allow_redirects"] is False for _, _, kw in net.calls)
    assert g.diag_all()["foursquare"]["ok"] and g.diag_all()["tavily"]["ok"]


def test_place_more_errors_are_not_kept(data_dir):
    import extras as X
    g = _geo(data_dir, foursquare_key="FSQKEY")
    net = install(g, lambda m, u, kw: FakeResponse(401, "clé refusée " + "x" * 5000))

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                b = await (await c.get("/geo/place/more?lat=48.99&lon=2.26&name=Igor", headers=H("carte"))).json()
                assert b["fsq"] is None and b["web"] is None
        finally:
            await c.close()
    run(go())
    assert [u for _, u, _ in net.calls] == [X.FSQ_URL, X.FSQ_URL]
    d = g.diag_all()["foursquare"]
    assert d["ok"] is False and "401" in d["detail"] and len(d["detail"]) <= 240


NEARBY = {"places_nearby": [{"embedded_type": "stop_area", "id": "stop_area:SNCF:87381111", "name": "Gare",
                             "stop_area": {"id": "stop_area:SNCF:87381111", "name": "Gare"}}]}
DEPS = {"context": {"current_datetime": "20261203T100000"},
        "departures": [{"display_informations": {"code": "J", "direction": "Paris (Paris)", "commercial_mode": "Transilien", "color": "c3c3c3"},
                        "stop_date_time": {"departure_date_time": "20261203T101000", "base_departure_date_time": "20261203T100800", "data_freshness": "realtime"}}]}


def test_transit_without_keys_is_off(data_dir):
    g = _geo(data_dir)

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/transit?lat=44.8&lon=-0.57", headers=H("carte"))).json()
            assert b == {"ok": True, "enabled": False}
            assert (await c.get("/geo/transit?lat=x&lon=1", headers=H("carte"))).status == 400
        finally:
            await c.close()
    run(go())


def test_transit_departures_from_the_sncf(data_dir):
    import extras as X
    g = _geo(data_dir, sncf_key="SNCFKEY")

    def answer(m, u, kw):
        assert u.startswith(X.SNCF_BASE + "/") and kw["headers"]["Authorization"].startswith("Basic ")
        return FakeResponse(200, NEARBY if u.endswith("/places_nearby") else DEPS)
    net = install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                b = await (await c.get("/geo/transit?lat=44.8&lon=-0.57&name=Gare", headers=H("carte"))).json()
                assert b["ok"] is True and b["enabled"] is True and b["source"] == "sncf"
                assert b["stop"] == {"id": "stop_area:SNCF:87381111", "name": "Gare"}
                d = b["departures"][0]
                assert d["line"] == "J" and d["min"] == 10 and d["delay"] == 2 and d["direction"] == "Paris"
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 2  # arrêt puis départs ; la deuxième fois, gardé 30 s


def test_transit_stop_id_cannot_steer_the_request(data_dir):
    """L'identifiant d'arrêt vient de la réponse de Navitia : jamais mis tel quel dans une adresse."""
    g = _geo(data_dir, sncf_key="SNCFKEY")
    bad = {"places_nearby": [{"embedded_type": "stop_area", "id": "../../../autre?x=", "stop_area": {"name": "Piège"}}]}
    net = install(g, lambda m, u, kw: FakeResponse(200, bad))

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/transit?lat=44.8&lon=-0.57", headers=H("carte"))).json()
            assert b == {"ok": True, "enabled": True, "stop": None, "departures": []}
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 1


def test_transit_upstream_error(data_dir):
    g = _geo(data_dir, prim_key="PRIMKEY")
    install(g, lambda m, u, kw: FakeResponse(403, "interdit"))

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/transit?lat=48.85&lon=2.35", headers=H("carte"))).json()
            assert b["ok"] is False and b["enabled"] is True and "403" in b["error"]
        finally:
            await c.close()
    run(go())
    assert g.diag_all()["prim"]["ok"] is False


def test_elevation(data_dir):
    import extras as X
    g = _geo(data_dir)

    def answer(m, u, kw):
        assert u == X.IGN_ALTI_URL
        n = len(kw["params"]["lon"].split("|"))
        return FakeResponse(200, {"elevations": [100 + i * 10 for i in range(n)]})
    net = install(g, answer)
    pts = [[2.26 + i * 0.001, 48.99] for i in range(60)]

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                r = await c.post("/geo/elevation", json={"points": pts}, headers=H("carte"))
                b = await r.json()
                assert r.status == 200 and b["ok"] is True and len(b["z"]) == 60 and b["up"] > 0
            for bad in ({"points": [[1, 2]]}, {"points": "x"}, {"points": [["a", 1], [1, 2]]}, [1, 2], {"points": [[float("inf"), 1], [1, 2]]}):
                r = await c.post("/geo/elevation", json=bad, headers=H("carte")) if not isinstance(bad, dict) or "inf" not in str(bad) else \
                    await c.post("/geo/elevation", data='{"points": [[1e999, 1], [1, 2]]}', headers=H("carte"))
                assert r.status == 400, bad
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 2  # 50 + 10 points ; la deuxième fois, gardé


def test_elevation_ign_error(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(500, "panne"))

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.post("/geo/elevation", json={"points": [[2.2, 48.9], [2.3, 48.9]]}, headers=H("carte"))).json()
            assert b == {"ok": False, "error": "IGN 500"}
        finally:
            await c.close()
    run(go())
    assert g.diag_all()["ign"]["ok"] is False

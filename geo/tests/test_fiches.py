"""La vignette d'un lieu (Foursquare ; Tavily est retirée en 0.69), les départs d'un arrêt (PRIM, SNCF)
et l'altitude le long d'un sentier (IGN) : services extérieurs simulés."""
from __future__ import annotations

from conftest import H, client_for, run
from fake_net import FakeResponse, install

KEYS = {"foursquare_key": "FSQKEY", "sncf_key": "SNCFKEY", "prim_key": "PRIMKEY"}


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
            assert r.status == 200 and await r.json() == {"ok": True, "fsq": None, "web": None, "keys": {"foursquare": False}}
            for q in ("lat=48.99&lon=2.26", "lat=x&lon=2&name=a", "lon=2&name=a", "lat=nan&lon=2&name=a"):
                r = await c.get("/geo/place/more?" + q, headers=H("carte"))
                assert r.status == 400 and await r.json() == {"ok": False, "error": "lat, lon, name"}
        finally:
            await c.close()
    run(go())
    assert net.calls == []


def test_place_more_asks_foursquare_and_keeps_the_answer(data_dir):
    import extras as X
    # Une clé Tavily laissée dans geo.env par une version d'avant n'est plus jamais envoyée.
    g = _geo(data_dir, **KEYS, tavily_key="TAVKEY")

    def answer(m, u, kw):
        if u == X.FSQ_URL:
            assert kw["headers"]["Authorization"] == "Bearer FSQKEY"
            return FakeResponse(200, {"results": [{"name": "Chez Igor", "distance": 12, "rating": 8.4, "categories": []}]})
        raise AssertionError(u)
    net = install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                b = await (await c.get("/geo/place/more?lat=48.99&lon=2.26&name=Chez%20Igor&city=Ville&kind=restaurant", headers=H("carte"))).json()
                assert b["ok"] is True and b["keys"] == {"foursquare": True}
                assert b["fsq"]["rating"] == 8.4
                assert b["web"] is None
                assert "FSQKEY" not in str(b) and "TAVKEY" not in str(b)
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 1  # la deuxième fois : gardée 12 h ; jamais Tavily
    assert all(kw["allow_redirects"] is False for _, _, kw in net.calls)
    assert g.diag_all()["foursquare"]["ok"] and "tavily" not in g.diag_all()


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
    assert len(net.calls) == 3  # arrêt, départs, lignes ; la deuxième fois, gardé 30 s


def test_transit_bus_stop_reads_the_touched_side_and_only_buses(data_dir):
    """Un arrêt de bus touché : le poteau de ce côté de la route (stop_point), ses bus seulement, et toutes ses lignes."""
    g = _geo(data_dir, sncf_key="SNCFKEY")
    poteaux = {"places_nearby": [
        {"embedded_type": "stop_point", "id": "stop_point:X:nord", "stop_point": {"name": "Mairie"}},
        {"embedded_type": "stop_point", "id": "stop_point:X:sud", "stop_point": {"name": "Mairie"}}]}
    deps = {"context": {"current_datetime": "20261203T100000"}, "departures": [
        {"display_informations": {"code": "4", "direction": "Bagneux", "commercial_mode": "Métro"},
         "stop_date_time": {"departure_date_time": "20261203T100100"}},
        {"display_informations": {"code": "38", "direction": "Gare du Nord", "commercial_mode": "Bus"},
         "stop_date_time": {"departure_date_time": "20261203T101200"}}]}
    lignes = {"lines": [{"code": "38", "commercial_mode": {"name": "Bus"}}, {"code": "91", "commercial_mode": {"name": "Bus"}},
                        {"code": "4", "commercial_mode": {"name": "Métro"}}]}
    vus = []

    def answer(m, u, kw):
        vus.append((u.split("/coverage")[-1] if "/coverage" in u else u, dict(kw.get("params") or {})))
        if u.endswith("/places_nearby"):
            return FakeResponse(200, poteaux)
        if u.endswith("/lines"):
            return FakeResponse(200, lignes)
        return FakeResponse(200, deps)
    install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/transit?lat=44.8&lon=-0.57&name=Mairie&mode=bus", headers=H("carte"))).json()
            assert b["stop"] == {"id": "stop_point:X:nord", "name": "Mairie"}
            assert [d["line"] for d in b["departures"]] == ["38"]
            assert [l["line"] for l in b["lines"]] == ["38", "91"]
        finally:
            await c.close()
    run(go())
    assert vus[0][1]["type[]"] == "stop_point"
    assert any(u.endswith("/stop_points/stop_point:X:nord/departures") for u, _ in vus)
    assert any(u.endswith("/stop_points/stop_point:X:nord/lines") for u, _ in vus)


def test_transit_lines_failure_keeps_the_departures(data_dir):
    g = _geo(data_dir, sncf_key="SNCFKEY")
    install(g, lambda m, u, kw: FakeResponse(500, "panne") if u.endswith("/lines") else FakeResponse(200, NEARBY if u.endswith("/places_nearby") else DEPS))

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/transit?lat=44.8&lon=-0.57&name=Gare&mode=rer", headers=H("carte"))).json()
            assert b["ok"] is True and b["departures"][0]["line"] == "J" and b["lines"] == []
        finally:
            await c.close()
    run(go())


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


def test_transit_prim_reads_the_live_passages_then_falls_back(data_dir):
    """En Île-de-France : les prochains passages en direct d'IDFM (SIRI Lite) remplacent ceux de Navitia ; s'ils ne
    répondent pas, ceux de Navitia restent (« direct » faux). Le code d'IDFM des lignes ne sort jamais."""
    from datetime import datetime, timedelta, timezone
    import siri_idfm as S
    maintenant = datetime.now(timezone.utc)
    nearby = {"places_nearby": [{"embedded_type": "stop_area", "id": "stop_area:IDFM:71517", "name": "La Défense",
                                 "stop_area": {"id": "stop_area:IDFM:71517", "name": "La Défense"}}]}
    deps = {"context": {"current_datetime": "20261203T100000", "timezone": "Europe/Paris"}, "departures": [
        {"display_informations": {"code": "A", "direction": "Cergy", "commercial_mode": "RER"},
         "stop_date_time": {"departure_date_time": "20261203T100500", "data_freshness": "base_schedule"}}]}
    lignes = {"lines": [{"id": "line:IDFM:C01742", "code": "A", "commercial_mode": {"name": "RER"}, "color": "E2231A"}]}
    siri = {"Siri": {"ServiceDelivery": {"StopMonitoringDelivery": [{"MonitoredStopVisit": [
        {"MonitoredVehicleJourney": {"LineRef": {"value": "STIF:Line::C01742:"}, "DestinationName": [{"value": "Cergy-le-Haut"}],
                                     "MonitoredCall": {"ExpectedDepartureTime": (maintenant + timedelta(minutes=3)).isoformat()}}}]}]}}}
    etat = {"siri": 200}
    vus = []

    def answer(m, u, kw):
        vus.append((u, dict(kw.get("params") or {})))
        if u == S.STOP_MONITORING_URL:
            assert kw["headers"]["apikey"] == "PRIMKEY" and kw["params"] == {"MonitoringRef": "STIF:StopArea:SP:71517:"}
            return FakeResponse(etat["siri"], siri if etat["siri"] == 200 else "panne")
        if u.endswith("/places_nearby"):
            return FakeResponse(200, nearby)
        if u.endswith("/lines"):
            return FakeResponse(200, lignes)
        return FakeResponse(200, deps)
    install(g := _geo(data_dir, prim_key="PRIMKEY"), answer)

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/transit?lat=48.892&lon=2.238&name=La%20D%C3%A9fense&mode=rer", headers=H("carte"))).json()
            assert b["ok"] is True and b["source"] == "prim" and b["direct"] is True
            d = b["departures"][0]
            assert d["line"] == "A" and d["direction"] == "Cergy-le-Haut" and d["realtime"] is True and d["min"] in (2, 3)
            assert abs(d["at"] - int((maintenant + timedelta(minutes=3)).timestamp() * 1000)) < 2000
            assert all("ref" not in l for l in b["lines"]) and "C01742" not in str(b)
            # SIRI en panne (un autre arrêt demandé : rien de gardé) : les passages de Navitia, avec leur heure.
            etat["siri"] = 503
            b = await (await c.get("/geo/transit?lat=48.892&lon=2.238&name=Grande%20Arche&mode=rer", headers=H("carte"))).json()
            assert b["ok"] is True and b["direct"] is False and b["departures"][0]["direction"] == "Cergy"
            assert b["departures"][0]["at"] > 0
        finally:
            await c.close()
    run(go())
    assert any(u == S.STOP_MONITORING_URL for u, _ in vus)
    assert g.diag_all()["prim_direct"]["ok"] is False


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

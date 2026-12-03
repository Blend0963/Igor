"""G3 : trafic, itinéraires, HERE (services `traffic`, `route`, `here_*`, `route_weather`),
avec un faux réseau (fakenet) : mêmes réponses que les services de l'intégration."""
from __future__ import annotations

import time

from conftest import H, client_for, run
from fakenet import FakeHttp, here_weather, tomtom_incidents, tomtom_route

PTS = [(48.99, 2.26), (48.995, 2.27), (49.0, 2.28)]


def geo_with(data_dir, http, **env):
    from igor_geo.core import Geo
    g = Geo(data_dir, env=env or None)
    g.options["here_daily"] = 100
    g.http = http
    return g


async def call(c, name, data, level="carte"):
    r = await c.post(f"/geo/call/{name}", json=data, headers=H(level))
    return r.status, await r.json(content_type=None) if r.status != 403 else None


def test_traffic_without_key_says_disabled(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir, env={"traffic_key": ""})
    g.http = FakeHttp()

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "traffic", {"latitude": 48.99, "longitude": 2.26})
            assert st == 200 and b == {"enabled": False, "incidents": []}
        finally:
            await c.close()
    run(go())


def test_traffic_tomtom_then_cached(data_dir):
    http = FakeHttp([("api.tomtom.com/traffic", (200, tomtom_incidents()))])
    g = geo_with(data_dir, http)

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "traffic", {"latitude": 48.99, "longitude": 2.26, "radius_km": 5})
            assert st == 200 and b["enabled"] is True and len(b["incidents"]) == 1
            inc = b["incidents"][0]
            assert inc["closed"] is True and inc["text"] == "Route fermée" and inc["line"]
            st, b2 = await call(c, "traffic", {"latitude": 48.991, "longitude": 2.261, "radius_km": 5})
            assert b2 == b and len(http.asked("api.tomtom.com/traffic")) == 1  # la même boîte : une minute en cache
            # le schéma de l'intégration : rayon 1 à 50 km
            st, _ = await call(c, "traffic", {"latitude": 48.99, "longitude": 2.26, "radius_km": 80})
            assert st == 400
        finally:
            await c.close()
    run(go())


def test_traffic_refused_key_falls_back_on_here(data_dir):
    here_body = {"results": [{"location": {"shape": {"links": [{"points": [{"lat": 48.9, "lng": 2.2}, {"lat": 48.91, "lng": 2.21}]}]}},
                              "incidentDetails": {"id": "x", "type": "construction", "roadClosed": True, "description": {"value": "Travaux"}}}]}
    http = FakeHttp([("api.tomtom.com", (403, {})), ("data.traffic.hereapi.com", (200, here_body))])
    g = geo_with(data_dir, http, here_key="HK")

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "traffic", {"latitude": 48.99, "longitude": 2.26})
            assert b["source"] == "here" and b["incidents"][0]["text"] == "Travaux"
            assert g.here_count()["by"] == {"incidents": 1}
        finally:
            await c.close()
    run(go())
    # sans clé HERE : l'erreur de TomTom est dite
    g2 = geo_with(data_dir, FakeHttp([("api.tomtom.com", (403, {}))]))

    async def go2():
        c = await client_for(g2)
        try:
            st, b = await call(c, "traffic", {"latitude": 48.99, "longitude": 2.26})
            assert b == {"enabled": True, "incidents": [], "error": "clé TomTom refusée"}
        finally:
            await c.close()
    run(go2())


def test_route_tomtom_shape_for_the_card(data_dir):
    secs = [{"sectionType": "TRAFFIC", "startPointIndex": 0, "endPointIndex": 1, "magnitudeOfDelay": 3, "delayInSeconds": 120, "simpleCategory": "JAM"},
            {"sectionType": "TOLL_ROAD", "startPointIndex": 1, "endPointIndex": 2}]
    ins = [{"point": {"latitude": 48.995, "longitude": 2.27}, "routeOffsetInMeters": 500, "maneuver": "TURN_RIGHT", "message": "Tournez à droite"}]
    http = FakeHttp([("api.tomtom.com/routing", (200, tomtom_route(PTS, sections=secs, instructions=ins, n=2)))])
    g = geo_with(data_dir, http)

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28], "alternatives": 1, "orbis": False})
            assert st == 200 and b["enabled"] and b["ok"] and len(b["routes"]) == 2
            r = b["route"]
            assert r == b["routes"][0] and r["mode"] == "car"
            for k in ("coords", "jams", "limits", "lanes", "tolls", "tunnels", "ferries", "motorways", "lez", "distance", "duration", "delay", "steps"):
                assert k in r, k
            assert r["coords"][0] == [2.26, 48.99]  # [lon, lat], comme la carte le lit
            assert r["jams"][0]["level"] == 2 and r["steps"][0]["maneuver"] == "TURN_RIGHT"
            # des péages, mais pas de clé HERE : pas de prix (la carte s'en passe)
            assert "toll_eur" not in r
            # un point hors du monde : « position invalide », comme avant
            st, b = await call(c, "route", {"from": [88, 2.26], "to": [49.0, 2.28]})
            assert b == {"enabled": True, "ok": False, "error": "position invalide"}
            st, _ = await call(c, "route", {"from": [48.99], "to": [49.0, 2.28]})
            assert st == 400
        finally:
            await c.close()
    run(go())


def test_route_tolls_priced_by_here_and_cached(data_dir):
    secs = [{"sectionType": "TOLL_ROAD", "startPointIndex": 0, "endPointIndex": 2}]
    toll = {"routes": [{"sections": [{"tolls": [{"tollSystem": "APRR", "fares": [{"price": {"type": "value", "currency": "EUR", "value": 7.3}}]}]}]}]}
    http = FakeHttp([("api.tomtom.com/routing", (200, tomtom_route(PTS, sections=secs))), ("router.hereapi.com", (200, toll))])
    g = geo_with(data_dir, http, here_key="HK")

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28], "orbis": False})
                assert b["route"]["toll_eur"] == 7.3
            assert len(http.asked("router.hereapi.com")) == 1  # 30 minutes en cache
        finally:
            await c.close()
    run(go())


def test_route_falls_back_on_here_then_mapbox(data_dir):
    import here as HM
    line = [[2.26, 48.99], [2.27, 48.995], [2.28, 49.0]]
    here_body = {"routes": [{"sections": [{"polyline": HM.encode_polyline(line), "summary": {"length": 2600, "duration": 300, "baseDuration": 240},
                                           "actions": [{"action": "depart", "offset": 0, "instruction": "Partez"}, {"action": "arrive", "offset": 2, "instruction": "Arrivée"}]}]}]}
    http = FakeHttp([("api.tomtom.com", (500, {})), ("router.hereapi.com", (200, here_body))])
    g = geo_with(data_dir, http, here_key="HK")

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28]})
            assert b["source"] == "here" and b["route"]["coords"] == line and b["route"]["mode"] == "car"
        finally:
            await c.close()
    run(go())
    mb = {"routes": [{"geometry": {"coordinates": line}, "distance": 2600, "duration": 300, "legs": [{"steps": []}]}]}
    http2 = FakeHttp([("api.tomtom.com", (500, {})), ("api.mapbox.com/directions", (200, mb))])
    g2 = geo_with(data_dir, http2)

    async def go2():
        c = await client_for(g2)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28], "mode": "bicycle"})
            assert b["source"] == "mapbox" and b["route"]["mode"] == "bicycle"
            # le jeton secret de Mapbox ne sert qu'ici, côté serveur
            assert "sk.secret" in str(http2.asked("api.mapbox.com")[0][2])
            assert "sk.secret" not in str(b)
        finally:
            await c.close()
    run(go2())
    # tout se tait : la réponse de TomTom reste
    g3 = geo_with(data_dir, FakeHttp([("api.tomtom.com", (500, {}))]), mapbox_token="")

    async def go3():
        c = await client_for(g3)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28]})
            assert b == {"enabled": True, "ok": False, "error": "TomTom a répondu 500"}
        finally:
            await c.close()
    run(go3())


def test_route_mapbox_with_the_public_token_alone(data_dir):
    """Seul le jeton public (pk.) saisi : l'itinéraire vient de Mapbox, demandé avec
    l'adresse du site en Referer (un jeton public restreint à cette adresse l'exige)."""
    line = [[2.26, 48.99], [2.27, 48.995], [2.28, 49.0]]
    mb = {"routes": [{"geometry": {"coordinates": line}, "distance": 2600, "duration": 300,
                      "legs": [{"steps": [{"maneuver": {"type": "depart", "location": line[0], "instruction": "Partez"}, "name": "Rue A"}]}]}]}
    http = FakeHttp([("api.mapbox.com/directions", (200, mb))])
    g = geo_with(data_dir, http, traffic_key="", mapbox_token="")
    head = {**H("carte"), "X-Igor-Geo-Base": "https://igor.example/site/geo/"}

    async def go():
        c = await client_for(g)
        try:
            r = await c.post("/geo/call/route", json={"from": [48.99, 2.26], "to": [49.0, 2.28], "avoid_types": ["tollRoads"]}, headers=head)
            b = await r.json()
            assert r.status == 200 and b["ok"] is True and b["source"] == "mapbox" and b["route"]["coords"] == line
            assert b["route"]["steps"][0]["text"] == "Partez"
            method, url, params, _, headers = http.asked("api.mapbox.com")[0]
            assert "/driving-traffic/" in url and params["access_token"] == "pk.public" and params["exclude"] == "toll"
            assert headers.get("Referer") == "https://igor.example/"
            assert "pk.public" not in str(b)
        finally:
            await c.close()
    run(go())


def test_route_mapbox_refusal_is_said(data_dir):
    """Mapbox refuse le jeton : la carte le dit, au lieu d'un itinéraire muet."""
    http = FakeHttp([("api.mapbox.com/directions", (403, {"message": "Forbidden"}))])
    g = geo_with(data_dir, http, traffic_key="", mapbox_token="")

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28]})
            assert st == 200 and b["enabled"] is True and b["ok"] is False
            assert "Mapbox" in b["error"] and "403" in b["error"]
            # sans Referer connu (pas d'adresse du site), rien n'est inventé
            assert "Referer" not in http.asked("api.mapbox.com")[0][4]
        finally:
            await c.close()
    run(go())


def test_route_without_any_key_says_disabled(data_dir):
    """Aucune clé d'itinéraire : « enabled: false », la carte prend alors OSRM."""
    g = geo_with(data_dir, FakeHttp(), traffic_key="", mapbox_token="", mapbox_public_token="")

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28]})
            assert st == 200 and b == {"enabled": False}
        finally:
            await c.close()
    run(go())


def test_transit_needs_here(data_dir):
    g = geo_with(data_dir, FakeHttp())

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28], "mode": "transit"})
            assert b["enabled"] is False and b["ok"] is False and "HERE" in b["error"]
        finally:
            await c.close()
    run(go())


def test_here_weather_parking_route_weather(data_dir):
    hour = {"time": time.strftime("%Y-%m-%dT%H:00:00Z", time.gmtime(time.time() + 7200)), "temperature": 0, "precipitationProbability": 80,
            "description": "Neige", "iconId": 0}
    parks = {"items": [{"title": "Parking Indigo", "position": {"lat": 47.1, "lng": 1.5}, "address": {"label": "Rue X"}, "distance": 120}]}
    http = FakeHttp([("weather.hereapi.com", (200, here_weather(hours=[hour]))), ("discover.search.hereapi.com", (200, parks))])
    g = geo_with(data_dir, http, here_key="HK")

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "here_weather", {"latitude": 48.99, "longitude": 2.26})
            assert b["enabled"] and b["ok"] and b["now"]["temp"] == 12.0 and b["place"] == "Ermont"
            await call(c, "here_weather", {"latitude": 48.99, "longitude": 2.26})
            assert len(http.asked("weather.hereapi.com")) == 1  # 30 minutes en cache
            st, b = await call(c, "here_parking", {"latitude": 47.1, "longitude": 1.5})
            assert b["ok"] and b["parkings"][0]["name"] == "Parking Indigo"
            eta = time.time() + 7200
            st, b = await call(c, "route_weather", {"points": [[48.5, 2.0, eta], [48.51, 2.01, eta]]})
            assert b["enabled"] and len(b["points"]) == 2 and b["points"][0]["ok"]
            assert set(b["points"][0]) == {"lat", "lon", "eta", "ok", "weather", "hazard"}
            st, _ = await call(c, "route_weather", {"points": [[48.5, 2.0, eta]] * 13})
            assert st == 400
        finally:
            await c.close()
    run(go())


def test_here_without_key_and_cap(data_dir):
    g = geo_with(data_dir, FakeHttp([("hereapi.com", (200, here_weather()))]))

    async def go():
        c = await client_for(g)
        try:
            for name, data in (("here_weather", {"latitude": 1, "longitude": 1}), ("here_parking", {"latitude": 1, "longitude": 1}),
                               ("route_weather", {"points": [[1, 1, 1]]})):
                st, b = await call(c, name, data)
                assert b == {"enabled": False}, name
        finally:
            await c.close()
    run(go())
    g2 = geo_with(data_dir, FakeHttp([("hereapi.com", (200, here_weather()))]), here_key="HK")
    g2.options["here_daily"] = 0  # 0 : jamais

    async def go2():
        c = await client_for(g2)
        try:
            st, b = await call(c, "here_parking", {"latitude": 1, "longitude": 1})
            assert b == {"enabled": True, "ok": False, "error": "HERE injoignable ou plafond du jour atteint"}
        finally:
            await c.close()
    run(go2())


def test_here_check_is_for_full_rights(data_dir):
    g = geo_with(data_dir, FakeHttp([("hereapi.com", (200, here_weather()))]), here_key="HK")

    async def go():
        c = await client_for(g)
        try:
            st, _ = await call(c, "here_check", {}, level="carte")
            assert st == 403
            st, b = await call(c, "here_check", {}, level="tout")
            assert st == 200 and b["enabled"] and len(b["services"]) == 5
            assert b["today"]["n"] == 5 and "HK" not in str(b)
        finally:
            await c.close()
    run(go())

"""G3 : la voiture (services `car_*`, `route_along`), sa destination, sa position,
ses radars, sa météo et la voiture garée, avec un faux réseau (fakenet)."""
from __future__ import annotations

import json
import re
import time

from conftest import H, client_for, run
from fakenet import FakeHttp, here_weather, osrm_route, tomtom_route

NOW_MS = int(time.time() * 1000)


def geo_with(data_dir, http, **env):
    from igor_geo.core import Geo
    g = Geo(data_dir, env=env or None)
    g.options["here_daily"] = 100
    g.http = http
    return g


async def call(c, name, data, level="tout"):
    r = await c.post(f"/geo/call/{name}", json=data, headers=H(level))
    return r.status, await r.json(content_type=None) if r.status != 403 else None


async def dest(c):
    r = await c.get("/geo/car/destination", headers=H("tout"))
    assert r.status == 200
    return await r.json()


def search_body(*places):
    return {"results": [{"type": "POI", "id": f"p{i}", "position": {"lat": lat, "lon": lon}, "poi": {"name": name},
                         "address": {"freeformAddress": f"{name}, {town}", "municipality": town}}
                        for i, (name, town, lat, lon) in enumerate(places)]}


def test_go_home_without_position_writes_the_destination(data_dir):
    g = geo_with(data_dir, FakeHttp())

    async def go():
        c = await client_for(g)
        try:
            assert (await dest(c))["destination"] == ""
            st, b = await call(c, "car_go", {"query": "à la maison"})
            assert st == 200 and b["ok"] and b["destination"]["name"] == "Maison"
            assert "position de la voiture inconnue" in b["note"]
            d = await dest(c)
            assert d["destination"].startswith("48.990000,2.260000;Maison")
            assert d["parsed"]["lat"] == 48.99 and d["parsed"]["via"] == []
            st, b = await call(c, "car_go", {"stop": True})
            assert b == {"ok": True, "stopped": True} and (await dest(c))["destination"] == ""
        finally:
            await c.close()
    run(go())


def test_destination_survives_a_restart(data_dir):
    from igor_geo.core import Geo
    g = geo_with(data_dir, FakeHttp())

    async def go(geo, body):
        c = await client_for(geo)
        try:
            if body:
                await call(c, "car_go", body)
            return await dest(c)
        finally:
            await c.close()
    run(go(g, {"latitude": 47.9, "longitude": 1.9, "name": "Orléans", "avoid": ["tolls"]}))
    d = run(go(Geo(data_dir), None))
    assert d["destination"].endswith("#t") and d["parsed"]["name"] == "Orléans" and d["parsed"]["avoid"] == ["tollRoads"]


def test_go_with_position_gives_time_and_arrival(data_dir):
    http = FakeHttp([("router.project-osrm.org", (200, osrm_route(15300, 1260)))])
    g = geo_with(data_dir, http)
    g.set_position("autoradio", {"device": "x", "lat": 48.99, "lon": 2.26, "at": NOW_MS})

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_go", {"latitude": 47.9, "longitude": 1.9, "name": "Orléans"})
            assert b["distance_km"] == 15.3 and b["minutes"] == 21 and re.fullmatch(r"\d\d:\d\d", b["arrival"])
            # OSRM reçoit [lon, lat] : la voiture, puis la destination
            assert "2.260000,48.990000;1.900000,47.900000" in http.asked("router.project-osrm.org")[0][1]
        finally:
            await c.close()
    run(go())


def test_position_falls_back_on_the_last_head_unit_trip(data_dir):
    http = FakeHttp([("router.project-osrm.org", (200, osrm_route()))])
    g = geo_with(data_dir, http)
    pts = [[NOW_MS - 600000 + i * 60000, 48.9 + i * 0.001, 2.2 + i * 0.001, 10.0] for i in range(10)]

    async def go():
        c = await client_for(g)
        try:
            r = await c.post("/geo/trips", json={"id": "t1", "started_at": pts[0][0], "ended_at": pts[-1][0], "points": pts},
                             headers=H("tout", who="device:bbb|autoradio"))
            assert r.status == 200
            # un trajet du téléphone, plus récent, ne compte pas : c'est la voiture qu'on cherche
            ph = [[NOW_MS + i * 60000, 45.0, 5.0 + i * 0.01, 10.0] for i in range(3)]
            await c.post("/geo/trips", json={"id": "p1", "started_at": ph[0][0], "ended_at": ph[-1][0], "points": ph},
                         headers=H("tout", who="device:aaa|telephone"))
            st, b = await call(c, "car_go", {"latitude": 47.9, "longitude": 1.9})
            assert "distance_km" in b
            assert "2.209000,48.909000;" in http.asked("router.project-osrm.org")[0][1]
            p = await (await c.get("/geo/car/parked", headers=H("tout"))).json()
            assert p["ok"] and p["lat"] == 48.909 and p["moving"] is False and p["tracker"] == "autoradio"
        finally:
            await c.close()
    run(go())


def test_ambiguous_place_asks_then_choice(data_dir):
    http = FakeHttp([("api.tomtom.com/search", (200, search_body(("Gare", "Ermont", 48.99, 2.25), ("Gare", "Cernay", 48.98, 2.27))))])
    g = geo_with(data_dir, http)

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_go", {"query": "gare"})
            assert b["ok"] and b["asked"] and len(b["other_matches"]) == 2
            assert (await dest(c))["destination"] == ""  # rien d'écrit tant qu'on n'a pas choisi
            st, b = await call(c, "car_go", {"choice": 2})
            assert b["ok"] and b["destination"]["lat"] == 48.98
            st, b = await call(c, "car_go", {"choice": 5})
            assert b["ok"] is False and "périmée" in b["error"]
        finally:
            await c.close()
    run(go())


def test_stop_status_and_reroute(data_dir):
    http = FakeHttp([("api.tomtom.com/routing", (200, tomtom_route([(48.99, 2.26), (48.5, 2.1), (47.9, 1.9)], length=110000, seconds=4200, delay=300,
                                                                     sections=[{"sectionType": "TOLL_ROAD", "startPointIndex": 1, "endPointIndex": 2}]))),
                     ("router.project-osrm.org", (200, osrm_route()))])
    g = geo_with(data_dir, http)
    g.set_position("autoradio", {"device": "x", "lat": 48.99, "lon": 2.26, "at": NOW_MS})

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_status", {})
            assert b == {"ok": True, "guided": False, "note": "aucun trajet en cours"}
            st, b = await call(c, "car_stop", {"latitude": 48.5, "longitude": 2.1, "name": "Étampes"})
            assert b["ok"] and "c'est la destination" in b["note"]
            await call(c, "car_go", {"latitude": 47.9, "longitude": 1.9, "name": "Orléans"})
            st, b = await call(c, "car_stop", {"latitude": 48.5, "longitude": 2.1, "name": "Étampes"})
            assert b["ok"] and b["stops"] == ["Étampes"] and b["then"] == "Orléans"
            st, b = await call(c, "car_status", {})
            assert b["guided"] and b["destination"] == "Orléans" and b["stops"] == ["Étampes"]
            assert b["source"] == "tomtom" and b["distance_km"] == 110.0 and b["traffic_delay_min"] == 5 and "next_toll_km" in b
            st, b = await call(c, "car_go", {"reroute": True, "avoid": ["motorways"]})
            assert b["rerouted"] and b["avoiding"] == ["motorways"]
            assert (await dest(c))["destination"].endswith("#m")
            assert ("avoid", "motorways") in http.asked("api.tomtom.com/routing")[-1][2]
        finally:
            await c.close()
    run(go())


def test_card_writes_turn_and_voice(data_dir):
    g = geo_with(data_dir, FakeHttp())

    async def go():
        c = await client_for(g)
        try:
            assert (await call(c, "car_set", {"what": "turn", "value": "mdi:arrow-up|200 m|Continuez"}))[1] == {"ok": True}
            await call(c, "car_set", {"what": "voice", "value": "1|nav|Tournez à droite"})
            await call(c, "car_set", {"what": "destination", "value": "47.9,1.9;Orléans"})
            d = await dest(c)
            assert d["turn"].startswith("mdi:arrow-up") and d["voice"].endswith("droite") and d["parsed"]["name"] == "Orléans"
            assert (await call(c, "car_set", {"what": "ahead", "value": "x"}))[0] == 400
            assert (await call(c, "car_set", {"what": "turn", "value": "x" * 300}))[0] == 400
        finally:
            await c.close()
    run(go())


def test_search_near_the_car_with_home_first(data_dir):
    http = FakeHttp([("api.tomtom.com/search", (200, search_body(("Maison de la Radio", "Paris", 48.85, 2.28))))])
    g = geo_with(data_dir, http)

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_search", {"query": "maison", "latitude": 48.99, "longitude": 2.26})
            assert b["ok"] and b["source"] == "tomtom"
            assert b["results"][0]["name"] == "Maison" and b["results"][0]["distance_km"] == 0.0
            assert b["results"][1]["name"] == "Maison de la Radio" and b["results"][1]["distance_km"] > 10
            assert all("settlement" not in p for p in b["results"])
            st, b = await call(c, "car_search", {"query": "  "})
            assert b == {"ok": True, "results": []}
        finally:
            await c.close()
    run(go())


def test_nearby_needs_a_kind_and_a_position(data_dir):
    g = geo_with(data_dir, FakeHttp())

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_nearby", {"kind": "licornes"})
            assert b["ok"] is False and "kinds" in b
            st, b = await call(c, "car_nearby", {"kind": "station"})
            assert b == {"ok": False, "error": "position de la voiture inconnue"}
        finally:
            await c.close()
    run(go())


def test_limit_cached_and_without_key(data_dir):
    body = {"addresses": [{"address": {"speedLimit": "50.00KPH", "municipality": "Ermont"}}]}
    http = FakeHttp([("api.tomtom.com/search/2/reverseGeocode", (200, body))])
    g = geo_with(data_dir, http)

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                st, b = await call(c, "car_limit", {"latitude": 48.99, "longitude": 2.26, "heading": 90})
                assert b == {"enabled": True, "ok": True, "limit": 50, "town": "Ermont", "street": ""}
            assert len(http.asked("reverseGeocode")) == 1
        finally:
            await c.close()
    run(go())
    g2 = geo_with(data_dir, FakeHttp(), traffic_key="")

    async def go2():
        c = await client_for(g2)
        try:
            assert (await call(c, "car_limit", {"latitude": 48.99, "longitude": 2.26}))[1] == {"enabled": False}
            assert (await call(c, "car_pois", {"latitude": 48.99, "longitude": 2.26}))[1] == {"ok": False, "error": "pas de clé TomTom"}
        finally:
            await c.close()
    run(go2())


def test_pois_from_tomtom(data_dir):
    body = {"results": [{"id": "s1", "position": {"lat": 48.991, "lon": 2.261}, "poi": {"name": "Total Ermont", "brands": [{"name": "TotalEnergies"}]}}]}
    g = geo_with(data_dir, FakeHttp([("api.tomtom.com/search/2/categorySearch", (200, body))]))

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_pois", {"latitude": 48.99, "longitude": 2.26, "kinds": "fuel,licorne"})
            assert b["ok"] and b["kinds"] == ["fuel"] and b["failed"] == 0
            assert b["pois"][0] == {"id": "tts1", "kind": "fuel", "lat": 48.991, "lon": 2.261, "label": "TotalEnergies", "brand": "TotalEnergies"}
        finally:
            await c.close()
    run(go())


RADARS = [{"id": i, "lat": 48.99 + i * 0.0001, "lng": 2.26, "type": "Radar fixe"} for i in range(600)] + [{"id": 9999, "lat": 45.0, "lng": 5.0, "type": "x"}]


def test_cameras_read_once_and_kept_on_disk(data_dir):
    from igor_geo.core import Geo
    http = FakeHttp([("radars.securite-routiere.gouv.fr", (200, RADARS))])
    g = geo_with(data_dir, http)

    async def go(geo):
        c = await client_for(geo)
        try:
            st, b = await call(c, "car_cameras", {"latitude": 48.99, "longitude": 2.26, "radius_km": 5})
            assert b["ok"] and b["source"] == "securite-routiere.gouv.fr" and b["known"] == 601
            assert len(b["cameras"]) == 400  # 400 au plus, comme avant
            await call(c, "car_cameras", {"latitude": 45.0, "longitude": 5.0})
        finally:
            await c.close()
    run(go(g))
    assert len(http.asked("radars")) == 1
    saved = json.loads((data_dir / "radars.json").read_text(encoding="utf-8"))
    assert len(saved["items"]) == 601
    g2 = Geo(data_dir)
    g2.http = FakeHttp()  # plus de réseau : la liste gardée sert
    run(go(g2))


def test_route_along_cameras_and_diag(data_dir):
    g = geo_with(data_dir, FakeHttp([("radars.securite-routiere.gouv.fr", (200, RADARS))]))

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "route_along", {"points": [[2.26, 48.98], [2.26, 49.1]], "fuel": False})
            assert b["ok"] and len(b["cameras"]) == 200 and "fuel" not in b
            assert set(b["cameras"][0]) == {"lat", "lon", "what", "along_m"}
            st, _ = await call(c, "route_along", {"points": [[2.26, 48.98]]})
            assert st == 400
        finally:
            await c.close()
    run(go())
    assert g.diag_all()["radars_stations"]["ok"] is True


def test_fuel_unreachable_says_so(data_dir):
    g = geo_with(data_dir, FakeHttp([("data.economie.gouv.fr", (503, "<html>occupé</html>"))]))

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_fuel", {"latitude": 48.99, "longitude": 2.26})
            assert b["ok"] is False and b["error"].startswith("flux des prix injoignable")
        finally:
            await c.close()
    run(go())


def test_parked_car_level_and_moving(data_dir):
    g = geo_with(data_dir, FakeHttp())

    # L'heure de l'essai, pas celle du chargement du fichier : sur une machine chargée, l'écart dépassait 40 s.
    maintenant = int(time.time() * 1000)

    async def go():
        c = await client_for(g)
        try:
            assert (await c.get("/geo/car/parked", headers=H("carte"))).status == 403
            b = await (await c.get("/geo/car/parked", headers=H("tout"))).json()
            assert b == {"ok": False, "tracker": None}
            g.set_position("autoradio", {"device": "x", "lat": 48.9, "lon": 2.3, "at": maintenant - 30000, "speed": 12.0})
            b = await (await c.get("/geo/car/parked", headers=H("tout"))).json()
            assert b["ok"] and b["moving"] is True and 25 <= b["age_s"] <= 40 and b["since"].startswith("20")
            g.set_position("autoradio", {"device": "x", "lat": 48.9, "lon": 2.3, "at": maintenant - 3600000, "speed": 12.0})
            b = await (await c.get("/geo/car/parked", headers=H("tout"))).json()
            assert b["moving"] is False
        finally:
            await c.close()
    run(go())


def test_car_weather(data_dir):
    hour = {"time": time.strftime("%Y-%m-%dT%H:00:00Z", time.gmtime(time.time() + 3600)), "temperature": 9, "precipitationProbability": 80,
            "description": "Pluie", "iconId": 18}
    http = FakeHttp([("weather.hereapi.com", (200, here_weather(hours=[hour])))])
    g0 = geo_with(data_dir, http)

    async def go0():
        c = await client_for(g0)
        try:
            # sans clé HERE : Open-Meteo (tests/test_open_meteo.py), ici sans réseau
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b == {"enabled": True, "ok": False}
            assert http.asked("api.open-meteo.com") and not http.asked("weather.hereapi.com")
        finally:
            await c.close()
    run(go0())
    g = geo_with(data_dir, http, here_key="HK")

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b["ok"] and b["position"] == "maison" and b["temperature"] == 12.0 and b["lieu"] == "Ermont"
            assert b["forecast"] and b["forecast"][0]["temperature"] == 9 and b["attribution"] == "HERE Destination Weather"
            assert b["source"] == "here"
            assert "HK" not in json.dumps(b)
            g.set_position("autoradio", {"device": "x", "lat": 48.99, "lon": 2.26, "at": NOW_MS})
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b["position"] == "voiture"
            assert len(http.asked("weather.hereapi.com")) == 1  # même endroit, moins d'une heure : pas redemandé
        finally:
            await c.close()
    run(go())


def test_fix_duplicates_stays_in_home_assistant(data_dir):
    g = geo_with(data_dir, FakeHttp())

    async def go():
        c = await client_for(g)
        try:
            assert (await call(c, "car_fix_duplicates", {}, level="carte"))[0] == 403
            st, b = await call(c, "car_fix_duplicates", {}, level="tout")
            assert st == 200 and b["ok"] is False and b["a_reparer"] == [] and "Home Assistant" in b["error"]
        finally:
            await c.close()
    run(go())


def test_a_map_only_role_learns_nothing_of_the_car(data_dir):
    """Relecture de sécurité : au niveau « carte », aucune réponse ne dépend de la position
    de la voiture (une distance suffirait à la situer), et la voiture ne s'écrit pas."""
    http = FakeHttp([("api.tomtom.com/search", (200, search_body(("Maison de la Radio", "Paris", 48.85, 2.28))))])
    g = geo_with(data_dir, http)
    g.set_position("autoradio", {"device": "x", "lat": 48.99, "lon": 2.26, "at": NOW_MS})

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_search", {"query": "radio"}, level="carte")
            assert st == 200 and b["ok"] and all("distance_km" not in p for p in b["results"])
            st, b = await call(c, "car_nearby", {"kind": "station"}, level="carte")
            assert b == {"ok": False, "error": "position de la voiture inconnue"}
            for name, data in (("car_set", {"what": "destination", "value": "1,2;X"}), ("car_go", {"latitude": 1, "longitude": 2}),
                               ("car_stop", {"query": "x"}), ("car_status", {})):
                assert (await call(c, name, data, level="carte"))[0] == 403, name
            for path in ("/geo/car/destination", "/geo/weather/car", "/geo/car/parked"):
                assert (await c.get(path, headers=H("carte"))).status == 403, path
            # au niveau « tout », la même recherche donne la distance depuis la voiture
            st, b = await call(c, "car_search", {"query": "radio"})
            assert "distance_km" in b["results"][0]
        finally:
            await c.close()
    run(go())


def test_the_head_unit_reaches_its_services_at_the_map_level(data_dir):
    """L'autoradio (rôle au niveau « carte ») : Chercher, Stations, radars, itinéraire de secours,
    limite et rue de la plaque, en donnant SA position ; jamais la position de la voiture gardée
    par igor-geo (car_fix reste au niveau « tout »), ni ce qui écrit la voiture."""
    from igor_geo.registry import REGISTRY
    for name in ("car_search", "car_nearby", "car_fuel", "car_cameras", "route", "car_limit", "route_along"):
        assert REGISTRY.calls[name].level == "carte", name
    for name in ("car_set", "car_go", "car_stop", "car_status"):
        assert REGISTRY.calls[name].level == "tout", name
    reverse = {"addresses": [{"address": {"speedLimit": "70.00KPH", "streetName": "Rue de l'Essai", "municipality": "Ville d'essai"}}]}
    http = FakeHttp([
        ("api.tomtom.com/search/2/reverseGeocode", (200, reverse)),
        ("api.tomtom.com/search", (200, search_body(("Station d'essai", "Ville d'essai", 48.991, 2.261)))),
        ("radars.securite-routiere.gouv.fr", (200, RADARS)),
        ("data.economie.gouv.fr", (503, "occupé")),
        ("api.tomtom.com/routing", (200, tomtom_route([(48.99, 2.26), (49.0, 2.28)]))),
    ])
    g = geo_with(data_dir, http)
    g.set_position("autoradio", {"device": "x", "lat": 10.0, "lon": 20.0, "at": NOW_MS})

    async def go():
        c = await client_for(g)
        try:
            here = {"latitude": 48.99, "longitude": 2.26}
            st, b = await call(c, "car_search", {"query": "station", **here}, level="carte")
            assert st == 200 and b["ok"] and b["results"][0]["distance_km"] < 1  # depuis le point donné, pas depuis la voiture gardée
            st, b = await call(c, "car_nearby", {"kind": "station", **here}, level="carte")
            assert st == 200 and b != {"ok": False, "error": "position de la voiture inconnue"}
            st, b = await call(c, "car_nearby", {"kind": "station"}, level="carte")
            assert b == {"ok": False, "error": "position de la voiture inconnue"}
            st, b = await call(c, "car_fuel", {**here, "radius_km": 5}, level="carte")
            assert st == 200 and b["ok"] is False
            st, b = await call(c, "car_cameras", {**here, "radius_km": 4}, level="carte")
            assert st == 200 and b["ok"] and b["cameras"]
            st, b = await call(c, "route", {"from": [48.99, 2.26], "to": [49.0, 2.28]}, level="carte")
            assert st == 200 and b["ok"]
            st, b = await call(c, "car_limit", here, level="carte")
            assert b == {"enabled": True, "ok": True, "limit": 70, "town": "Ville d'essai", "street": "Rue de l'Essai"}
            for path in ("/geo/car/parked", "/geo/weather/car", "/geo/car/destination"):
                assert (await c.get(path, headers=H("carte"))).status == 403, path
        finally:
            await c.close()
    run(go())


def test_the_street_of_the_plate_falls_back_on_the_road_number(data_dir):
    body = {"addresses": [{"address": {"routeNumbers": ["D915", "N14"], "municipality": "Ville d'essai"}}]}
    g = geo_with(data_dir, FakeHttp([("api.tomtom.com/search/2/reverseGeocode", (200, body))]))

    async def go():
        c = await client_for(g)
        try:
            st, b = await call(c, "car_limit", {"latitude": 48.99, "longitude": 2.26}, level="carte")
            assert b == {"enabled": True, "ok": True, "limit": None, "town": "Ville d'essai", "street": "D915"}
        finally:
            await c.close()
    run(go())

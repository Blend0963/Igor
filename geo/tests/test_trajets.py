"""Les trajets : envoi idempotent, liste, détail, fusion téléphone/autoradio, positions."""
from __future__ import annotations

from conftest import H, client_for, run

T0 = 1764770000000  # ms


def trip(tid, t0, minutes, n=30, lat=48.99, lon=2.26):
    pts = [[t0 + i * minutes * 60000 // n, lat + i * 0.001, lon + i * 0.001, 13.0] for i in range(n + 1)]
    return {"id": tid, "started_at": t0, "ended_at": t0 + minutes * 60000, "points": pts}


def test_send_list_detail_idempotent(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.post("/geo/trips", json=trip("t-1", T0, 18), headers=H(who="device:aaa|telephone"))
            assert r.status == 200 and (await r.json())["stored"] is True
            r = await c.post("/geo/trips", json=trip("t-1", T0, 18), headers=H(who="device:aaa|telephone"))
            assert r.status == 200 and (await r.json())["stored"] is False  # déjà reçu : « reçu » quand même
            lst = await (await c.get("/geo/trips", headers=H())).json()
            assert len(lst["trips"]) == 1
            t = lst["trips"][0]
            assert t["source"] == "telephone" and t["distance_m"] > 1000 and 1070 <= t["duration_s"] <= 1090
            d = await (await c.get(f"/geo/trips/{t['key']}", headers=H())).json()
            assert d["geometry"]["type"] == "LineString" and len(d["geometry"]["coordinates"]) >= 2
            assert d["geometry"]["coordinates"][0] == [2.26, 48.99]  # GeoJSON : lon, lat
        finally:
            await c.close()
    run(go())


def test_bad_trips_are_refused(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            bad = [
                {"id": "x"},
                {**trip("t", T0, 5), "points": [[T0, 200, 2, 0], [T0 + 1, 48, 2, 0]]},
                {**trip("t", T0, 5), "ended_at": T0 - 1},
                {**trip("t" * 80, T0, 5)},
                {**trip("t", T0, 5), "points": [[T0, 48, 2, 0]] * 30001},
            ]
            for b in bad:
                assert (await c.post("/geo/trips", json=b, headers=H())).status == 400
            assert (await c.post("/geo/trips", json=trip("t", T0, 5), headers=H(level="carte"))).status == 403
        finally:
            await c.close()
    run(go())


def test_head_unit_trip_hides_the_phone_one(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            await c.post("/geo/trips", json=trip("p", T0, 20), headers=H(who="device:aaa|telephone"))
            car = {**trip("c", T0 + 60000, 20), "obd": {"fuel_l": 1.1}}
            await c.post("/geo/trips", json=car, headers=H(who="device:bbb|autoradio"))
            await c.post("/geo/trips", json=trip("p2", T0 + 3 * 3600000, 10), headers=H(who="device:aaa|telephone"))
            lst = (await (await c.get("/geo/trips", headers=H())).json())["trips"]
            assert [t["source"] for t in lst] == ["telephone", "autoradio"]  # le plus récent d'abord
            assert lst[1]["obd"] == {"fuel_l": 1.1}
        finally:
            await c.close()
    run(go())


def test_who_is_required_and_kept_per_device(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            assert (await c.post("/geo/trips", json=trip("t", T0, 5), headers=H(who=""))).status == 400
            await c.post("/geo/trips", json=trip("t", T0, 5), headers=H(who="device:aaa|telephone"))
            r = await c.post("/geo/trips", json=trip("t", T0, 5), headers=H(who="device:ccc|telephone"))
            assert (await r.json())["stored"] is True  # même id, autre appareil : un autre trajet
        finally:
            await c.close()
    run(go())


def test_positions_from_the_site(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)

    async def go():
        c = await client_for(g)
        try:
            body = {"device": "bbb", "role": "autoradio", "lat": 48.9, "lon": 2.3, "at": T0}
            assert (await c.post("/geo/internal/position", json=body, headers=H("tout"))).status == 403
            assert (await c.post("/geo/internal/position", json=body, headers=H("site"))).status == 200
            assert (await c.post("/geo/internal/position", json={**body, "lat": 999}, headers=H("site"))).status == 400
        finally:
            await c.close()
    run(go())
    assert g.last_position("autoradio")["lat"] == 48.9
    assert g.last_position("telephone") is None


def test_a_device_has_a_daily_cap_of_new_trips(data_dir):
    """Relecture de sécurité : un appareil ne remplit pas le disque de trajets."""
    from igor_geo.areas import trips as TR
    from igor_geo.core import Geo

    async def go():
        g = Geo(data_dir)
        c = await client_for(g)
        old = TR.DAILY_TRIPS
        TR.DAILY_TRIPS = 2
        try:
            t0 = 1_760_000_000_000
            def trip(i):
                return {"id": f"t{i}", "started_at": t0, "ended_at": t0 + 60000,
                        "points": [[t0, 48.9, 2.2], [t0 + 60000, 48.91, 2.21]]}
            for i in range(2):
                assert (await c.post("/geo/trips", json=trip(i), headers=H("tout"))).status == 200
            assert (await c.post("/geo/trips", json=trip(0), headers=H("tout"))).status == 200  # déjà gardé : pas compté
            assert (await c.post("/geo/trips", json=trip(9), headers=H("tout"))).status == 429
            assert (await c.post("/geo/trips", json=trip(9), headers=H("tout", who="device:autre|autoradio"))).status == 200
        finally:
            TR.DAILY_TRIPS = old
            await c.close()
    run(go())

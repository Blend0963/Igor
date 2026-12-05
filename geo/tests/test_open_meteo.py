"""La météo de la voiture sans clé HERE : le repli Open-Meteo (gratuit, sans clé), même
position, même cadence, même forme de réponse, avec `source`. Sans réseau (fake_net)."""
from __future__ import annotations

import json

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install


def om_body(code=3, temp=11.6, day=1, hours=None, offset=3600):
    """Une réponse de forme réelle d'Open-Meteo (`timezone=auto` : heures locales, sans décalage)."""
    hours = hours if hours is not None else [("2026-12-05T14:00", 10, 3, 1), ("2026-12-05T15:00", 80, 61, 1), ("2026-12-05T16:00", 90, 63, 1)]
    return {
        "latitude": 48.99, "longitude": 2.26, "utc_offset_seconds": offset, "timezone": "Europe/Paris",
        "current": {"time": "2026-12-05T14:15", "interval": 900, "temperature_2m": temp, "relative_humidity_2m": 87,
                    "apparent_temperature": 9.8, "weather_code": code, "wind_speed_10m": 14.2, "is_day": day},
        "hourly": {"time": [h[0] for h in hours], "precipitation_probability": [h[1] for h in hours],
                   "weather_code": [h[2] for h in hours], "is_day": [h[3] for h in hours]},
    }


def test_wmo_codes_to_home_assistant_words():
    from igor_geo.areas import open_meteo as OM
    assert OM.condition(0, True) == "sunny" and OM.condition(0, False) == "clear-night"
    assert OM.condition(1, True) == "partlycloudy" and OM.condition(2, False) == "partlycloudy"
    assert OM.condition(3, True) == "cloudy"
    assert OM.condition(45, True) == "fog" and OM.condition(48, True) == "fog"
    for c in (51, 53, 55, 61, 63, 80, 81):
        assert OM.condition(c, True) == "rainy", c
    for c in (65, 82):
        assert OM.condition(c, True) == "pouring", c
    for c in (56, 57, 66, 67):
        assert OM.condition(c, True) == "snowy-rainy", c
    for c in (71, 73, 75, 77, 85, 86):
        assert OM.condition(c, True) == "snowy", c
    assert OM.condition(95, True) == "lightning-rainy"
    assert OM.condition(96, True) == "hail" and OM.condition(99, True) == "hail"
    for bad in (4, 100, -1, None, "3", 3.5, True):
        assert OM.condition(bad, True) is None, bad


def test_parse_gives_the_here_shape_with_dated_hours():
    from igor_geo.areas import open_meteo as OM
    w = OM.parse(om_body())
    assert w["place"] == ""
    n = w["now"]
    assert n["temp"] == 11.6 and n["condition"] == "cloudy" and n["humidity"] == 87 and n["wind_kmh"] == 14.2
    assert n["text"] == "Couvert"
    # l'heure en cours (14 h) est passée : restent 15 h et 16 h, datées avec leur décalage
    assert [h["time"] for h in w["hours"]] == ["2026-12-05T15:00:00+01:00", "2026-12-05T16:00:00+01:00"]
    assert w["hours"][0]["condition"] == "rainy" and w["hours"][0]["rain_pct"] == 80
    for bad in (None, [], {}, {"current": "x"}, {"current": {"temperature_2m": "chaud"}}, {"current": {}, "hourly": {"time": "x"}}):
        assert OM.parse(bad) is None, bad
    # nuit : ciel clair → clear-night
    assert OM.parse(om_body(code=0, day=0))["now"]["condition"] == "clear-night"
    # des listes de longueurs différentes ou des valeurs absurdes ne font pas tomber la lecture
    b = om_body()
    b["hourly"]["weather_code"] = [3]
    b["hourly"]["precipitation_probability"] = ["x", None, 900]
    w = OM.parse(b)
    assert w["hours"][0]["condition"] is None and w["hours"][0]["rain_pct"] is None


def test_params_are_those_of_the_old_house_configuration():
    from igor_geo.areas import open_meteo as OM
    p = OM.params(48.99, 2.26)
    assert p["latitude"] == 48.99 and p["longitude"] == 2.26 and p["timezone"] == "auto" and p["forecast_hours"] == 3
    assert set(p["current"].split(",")) >= {"temperature_2m", "relative_humidity_2m", "apparent_temperature", "weather_code", "wind_speed_10m"}
    assert set(p["hourly"].split(",")) >= {"precipitation_probability", "weather_code"}
    assert not any("key" in k.lower() for k in p)


def _geo(data_dir, **env):
    from igor_geo.core import Geo
    g = Geo(data_dir, env=env or None)
    g.options["here_daily"] = 100
    return g


def test_car_weather_without_here_key_uses_open_meteo(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, om_body()) if u.startswith("https://api.open-meteo.com/v1/forecast") else FakeResponse(404, b""))

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/weather/car", headers=H("tout"))
            b = await r.json()
            assert r.status == 200
            assert b["ok"] is True and b["enabled"] is True and b["source"] == "open-meteo"
            assert b["temperature"] == 11.6 and b["condition"] == "cloudy" and b["humidity"] == 87 and b["wind_speed"] == 14.2
            assert b["position"] == "maison" and b["prochainement"] == "pluie vers 15 h"
            assert b["forecast"][0] == {"datetime": "2026-12-05T15:00:00+01:00", "condition": "rainy", "temperature": None,
                                        "precipitation_probability": 80, "precipitation": None, "wind_speed": None}
            assert b["attribution"] == "Open-Meteo"
            assert len(net.calls) == 1
            method, url, kw = net.calls[0]
            assert method == "GET" and kw["allow_redirects"] is False and kw["params"]["latitude"] == 48.99
            assert kw["timeout"].total <= 10
            # même endroit, moins d'une heure : gardée
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b["ok"] and b["source"] == "open-meteo" and len(net.calls) == 1
            # la voiture loin de la maison, et 10 min passées : redemandée à sa position
            g.store["car_weather"]["at"] -= 700
            g.set_position("autoradio", {"device": "x", "lat": 45.0, "lon": 5.0, "at": __import__("time").time() * 1000})
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b["position"] == "voiture" and len(net.calls) == 2 and net.calls[1][2]["params"]["latitude"] == 45.0
            # le niveau « carte » n'y a toujours pas droit
            assert (await c.get("/geo/weather/car", headers=H("carte"))).status == 403
        finally:
            await c.close()
    run(go())


@pytest.mark.parametrize("answer", [
    lambda m, u, kw: FakeResponse(500, b"panne"),
    lambda m, u, kw: FakeResponse(200, b"pas du json"),
    lambda m, u, kw: FakeResponse(200, json.dumps({**om_body(), "x": "y" * 300_000}).encode()),
    lambda m, u, kw: FakeResponse(302, b"", {"Location": "https://ailleurs.exemple/"}),
])
def test_open_meteo_failures_answer_not_ok(data_dir, answer):
    g = _geo(data_dir)
    install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/weather/car", headers=H("tout"))
            assert r.status == 200 and await r.json() == {"enabled": True, "ok": False}
            assert g.diag_all()["open_meteo"]["ok"] is False
        finally:
            await c.close()
    run(go())


def test_open_meteo_unreachable(data_dir):
    import aiohttp
    g = _geo(data_dir)

    def down(m, u, kw):
        raise aiohttp.ClientConnectionError("pas de réseau")
    install(g, down)

    async def go():
        c = await client_for(g)
        try:
            assert await (await c.get("/geo/weather/car", headers=H("tout"))).json() == {"enabled": True, "ok": False}
        finally:
            await c.close()
    run(go())


def _here_or_om(here, om):
    """HERE (lu par get_json : fakenet.FakeResp) et Open-Meteo (lu plafonné : fake_net.FakeResponse) sur la même session."""
    from fakenet import FakeResp

    def answer(m, u, kw):
        if "weather.hereapi.com" in u:
            return FakeResp(*here)
        return om
    return answer


def test_here_key_keeps_here_and_says_so(data_dir):
    from fakenet import here_weather
    g = _geo(data_dir, here_key="HK")
    net = install(g, _here_or_om((200, here_weather()), FakeResponse(404, b"")))

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b["ok"] and b["source"] == "here" and b["attribution"] == "HERE Destination Weather"
            assert not [u for _, u, _ in net.calls if "open-meteo" in u]
        finally:
            await c.close()
    run(go())


def test_here_failing_falls_back_on_open_meteo(data_dir):
    """Une clé HERE mais HERE ne répond pas (quota du jour, panne) : Open-Meteo plutôt que rien."""
    g = _geo(data_dir, here_key="HK")
    net = install(g, _here_or_om((500, None), FakeResponse(200, om_body())))

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
            assert b["ok"] and b["source"] == "open-meteo" and b["attribution"] == "Open-Meteo"
            assert [u for _, u, _ in net.calls if "open-meteo" in u]
        finally:
            await c.close()
    run(go())


def test_params_round_the_position_to_about_a_kilometre():
    from igor_geo.areas import open_meteo as OM
    p = OM.params(48.98765, 2.26543)
    assert p["latitude"] == 48.99 and p["longitude"] == 2.27


def test_here_failing_is_retried_only_after_30_minutes(data_dir):
    """HERE en panne : une lecture = un appel HERE + un Open-Meteo ; les lectures suivantes ne
    redemandent ni l'un ni l'autre ; HERE n'est retenté qu'après 30 min (le quota HERE est commun)."""
    g = _geo(data_dir, here_key="HK")
    net = install(g, _here_or_om((500, None), FakeResponse(200, om_body())))
    here = lambda: len([u for _, u, _ in net.calls if "weather.hereapi.com" in u])  # noqa: E731
    om = lambda: len([u for _, u, _ in net.calls if "open-meteo" in u])  # noqa: E731

    async def go():
        c = await client_for(g)
        try:
            for _ in range(2):
                b = await (await c.get("/geo/weather/car", headers=H("tout"))).json()
                assert b["ok"] and b["source"] == "open-meteo"
            assert (here(), om()) == (1, 1)
            g.store["car_weather"]["here_try"] -= 1801
            await c.get("/geo/weather/car", headers=H("tout"))
            assert here() == 2
        finally:
            await c.close()
    run(go())


def test_double_failure_waits_a_minute_and_asks_once_at_a_time(data_dir):
    import asyncio
    g = _geo(data_dir, here_key="HK")
    net = install(g, _here_or_om((500, None), FakeResponse(500, b"panne")))

    async def go():
        c = await client_for(g)
        try:
            # deux lectures en même temps : une seule demande
            rs = await asyncio.gather(*(c.get("/geo/weather/car", headers=H("tout")) for _ in range(2)))
            for r in rs:
                assert await r.json() == {"enabled": True, "ok": False}
            n = len(net.calls)
            assert n == 2  # un HERE, un Open-Meteo
            assert await (await c.get("/geo/weather/car", headers=H("tout"))).json() == {"enabled": True, "ok": False}
            assert len(net.calls) == n  # moins de 60 s après le double échec : rien
            g.store["car_weather"]["fail_at"] -= 61
            await c.get("/geo/weather/car", headers=H("tout"))
            assert len(net.calls) > n
        finally:
            await c.close()
    run(go())

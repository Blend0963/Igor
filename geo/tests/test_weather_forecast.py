"""La prévision pour la montre (`GET /geo/weather/forecast`, niveau `site`) : maintenant, 24 heures,
7 jours, depuis Open-Meteo sans clé ; cache 10 min par lieu arrondi à 0,01° ; le nom de la ville tiré
de la bibliothèque de lieux déjà gardée (sans service payant), sinon « Ici ». Sans réseau (fake_net) ;
positions, villes et mesures inventées."""
from __future__ import annotations

import json

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install

T0 = 1_796_000_400  # en secondes, une heure pile (Open-Meteo `timeformat=unixtime`)
OFFSET = 3600       # le fuseau du lieu (heure d'hiver de Paris)


def forecast_body(hours=30, days=7, temp=8.4):
    """Une réponse de forme réelle d'Open-Meteo (`timeformat=unixtime`, `timezone=auto`)."""
    ht = [T0 - 3600 + 3600 * k for k in range(hours)]
    day0 = (T0 + OFFSET) // 86400 * 86400 - OFFSET  # minuit local, en secondes
    return {
        "latitude": 45.12, "longitude": 5.68, "utc_offset_seconds": OFFSET, "timezone": "Europe/Paris",
        "current": {"time": T0 + 600, "interval": 900, "temperature_2m": temp, "apparent_temperature": 6.1,
                    "relative_humidity_2m": 81, "weather_code": 3, "wind_speed_10m": 14.4, "wind_direction_10m": 225.4, "is_day": 1},
        "hourly": {
            "time": ht,
            "temperature_2m": [5.0 + k / 10 for k in range(hours)],
            "apparent_temperature": [3.0 + k / 10 for k in range(hours)],
            "relative_humidity_2m": [80 + k % 5 for k in range(hours)],
            "weather_code": [61 if k % 2 else 3 for k in range(hours)],
            "wind_speed_10m": [10.0] * hours,
            "wind_direction_10m": [180] * hours,
            "precipitation_probability": [k * 3 % 100 for k in range(hours)],
        },
        "daily": {
            "time": [day0 + 86400 * k for k in range(days)],
            "weather_code": [3, 61, 0, 71, 95, 45, 2][:days],
            "temperature_2m_max": [9.5, 7.0, 11.2, 1.0, 14.0, 6.0, 8.0][:days],
            "temperature_2m_min": [2.1, 3.0, 0.5, -4.2, 6.0, 1.0, 2.0][:days],
            "precipitation_probability_max": [10, 80, 0, 60, 90, 20, 5][:days],
        },
    }


def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def _ask(g, query, level="site"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/weather/forecast", params=query, headers=H(level, who="site:montre"))
            return r.status, (await r.json() if r.content_type == "application/json" else None)
        finally:
            await c.close()
    return run(go())


def test_the_forecast_has_the_watch_shape(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, forecast_body()))
    status, b = _ask(g, {"lat": "45.1234", "lon": "5.6789"})
    assert status == 200
    assert set(b) == {"ok", "lieu", "t", "maintenant", "heures", "jours"}
    assert b["ok"] is True and b["lieu"] == "Ici"
    assert b["t"] == (T0 + 600) * 1000
    assert b["maintenant"] == {"t": (T0 + 600) * 1000, "temp": 8.4, "code": 3, "ventKmh": 14.4, "ventDir": 225,
                               "humidite": 81, "ressentie": 6.1, "pluieProba": 3}
    # Les heures à venir seulement (après « maintenant »), 24 au plus, en ms ; codes WMO tels quels.
    assert len(b["heures"]) == 24
    assert b["heures"][0] == {"t": (T0 + 3600) * 1000, "temp": 5.2, "code": 3, "ventKmh": 10.0, "ventDir": 180,
                              "humidite": 82, "pluieProba": 6, "ressentie": 3.2}
    assert all(h["t"] > b["t"] for h in b["heures"])
    assert [h["t"] for h in b["heures"]] == sorted(h["t"] for h in b["heures"])
    # Les jours en date locale du lieu.
    assert len(b["jours"]) == 7
    assert b["jours"][0] == {"date": "2026-11-30", "min": 2.1, "max": 9.5, "code": 3, "pluieProba": 10}
    assert b["jours"][3] == {"date": "2026-12-03", "min": -4.2, "max": 1.0, "code": 71, "pluieProba": 60}
    # Une seule demande, à Open-Meteo, sans clé, position arrondie à ≈ 1 km, sans redirection.
    assert len(net.calls) == 1
    method, url, kw = net.calls[0]
    assert method == "GET" and url == "https://api.open-meteo.com/v1/forecast"
    assert kw["allow_redirects"] is False and kw["timeout"].total <= 10
    p = kw["params"]
    assert p["latitude"] == 45.12 and p["longitude"] == 5.68
    assert p["timeformat"] == "unixtime" and p["timezone"] == "auto" and p["forecast_days"] == 7
    assert not any("key" in k.lower() for k in p)


def test_missing_values_are_left_out_and_bad_hours_dropped(data_dir):
    g = _geo(data_dir)
    body = forecast_body()
    body["current"].pop("wind_direction_10m")
    body["current"]["relative_humidity_2m"] = None
    body["hourly"]["temperature_2m"][2] = None      # une heure sans température : retirée
    body["hourly"]["weather_code"][3] = 42           # un code WMO inconnu : retirée
    body["daily"]["precipitation_probability_max"][1] = None
    install(g, lambda m, u, kw: FakeResponse(200, body))
    status, b = _ask(g, {"lat": "45", "lon": "5"})
    assert status == 200
    assert "ventDir" not in b["maintenant"] and "humidite" not in b["maintenant"]
    assert all(set(h) >= {"t", "temp", "code"} and h["temp"] is not None for h in b["heures"])
    assert (T0 + 3600 * 1) * 1000 not in [h["t"] for h in b["heures"]]
    assert (T0 + 3600 * 2) * 1000 not in [h["t"] for h in b["heures"]]
    assert "pluieProba" not in b["jours"][1]
    assert len(b["heures"]) <= 24


def test_cached_ten_minutes_per_rounded_place(data_dir, monkeypatch):
    from igor_geo.areas import prevision
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, forecast_body()))
    now = [1000.0]
    monkeypatch.setattr(prevision, "_monotonic", lambda: now[0])
    assert _ask(g, {"lat": "45.121", "lon": "5.681"})[0] == 200
    # Le même lieu à 0,01° près : pas de nouvelle demande.
    assert _ask(g, {"lat": "45.1249", "lon": "5.6801"})[0] == 200
    assert len(net.calls) == 1
    # Un autre lieu : une demande.
    assert _ask(g, {"lat": "46", "lon": "5.68"})[0] == 200
    assert len(net.calls) == 2
    # Dix minutes plus tard : redemandé.
    now[0] += 601
    assert _ask(g, {"lat": "45.121", "lon": "5.681"})[0] == 200
    assert len(net.calls) == 3


def test_the_city_comes_from_the_places_already_kept(data_dir):
    import places as P
    db = P.PlacesDB(data_dir / "lieux.sqlite")
    cell = (5.0, 45.0, 6.0, 46.0)
    rows = [
        ("node/1", 5.681, 45.121, "food", "bakery", "Fournil", 2, json.dumps({"addr:city": "Villebrune"})),
        ("node/2", 5.682, 45.122, "shop", "books", "Livres", 3, json.dumps({"addr:city": "Villebrune"})),
        ("node/3", 5.690, 45.130, "food", "cafe", "Café", 2, json.dumps({"addr:city": "Hameau-Bas"})),
        ("node/4", 5.900, 45.400, "food", "cafe", "Loin", 2, json.dumps({"addr:city": "Ailleurs"})),
    ]
    db.store(cell, rows, 0)
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, forecast_body()))
    status, b = _ask(g, {"lat": "45.12", "lon": "5.68"})
    assert status == 200 and b["lieu"] == "Villebrune"


@pytest.mark.parametrize("query", [
    {"lat": "91", "lon": "5"}, {"lat": "45", "lon": "181"}, {"lat": "x", "lon": "5"}, {"lat": "45"}, {},
    {"lat": "nan", "lon": "5"},
])
def test_bad_questions_are_refused_without_asking(data_dir, query):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {}))
    status, b = _ask(g, query)
    assert status == 400 and "error" in b
    assert net.calls == []


@pytest.mark.parametrize("answer", [
    lambda m, u, kw: FakeResponse(500, b"panne"),
    lambda m, u, kw: FakeResponse(200, b"pas du json"),
    lambda m, u, kw: FakeResponse(302, b"", {"Location": "https://ailleurs.exemple/"}),
    lambda m, u, kw: FakeResponse(200, {"current": {}}),
    lambda m, u, kw: FakeResponse(200, json.dumps({"current": {"pad": "y" * 300_000}}).encode()),
])
def test_failures_answer_cleanly_and_are_not_kept(data_dir, answer):
    g = _geo(data_dir)
    net = install(g, answer)
    status, b = _ask(g, {"lat": "45", "lon": "5"})
    assert status == 502 and b == {"ok": False, "error": "météo indisponible"}
    assert g.diag_all()["open_meteo_prevision"]["ok"] is False
    # Une panne n'est pas gardée : la question suivante redemande.
    _ask(g, {"lat": "45", "lon": "5"})
    assert len(net.calls) == 2


def test_unreachable_answers_cleanly(data_dir):
    import aiohttp
    g = _geo(data_dir)

    def down(m, u, kw):
        raise aiohttp.ClientConnectionError("pas de réseau")
    install(g, down)
    status, b = _ask(g, {"lat": "45", "lon": "5"})
    assert status == 502 and b == {"ok": False, "error": "météo indisponible"}


@pytest.mark.parametrize("level", ["carte", "tout"])
def test_only_the_site_itself_may_ask(data_dir, level):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, forecast_body()))
    status, _ = _ask(g, {"lat": "45", "lon": "5"}, level=level)
    assert status == 403 and net.calls == []

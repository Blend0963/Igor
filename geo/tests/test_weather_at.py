"""La météo d'une sortie (`GET /geo/weather/at`) : la météo d'un lieu à une heure passée, pour la
« météo de la sortie » de la montre. Open-Meteo, sans clé : l'archive au-delà de 5 jours, la prévision
(`past_days`) en deçà. Sans réseau (fake_net) ; positions et heures inventées."""
from __future__ import annotations

import json
import time

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install

HOUR_MS = 3_600_000


def hourly_body(t_ms: int, temp=12.5, code=61, wind=18.0, rain=0.4, day=1):
    """Une réponse de forme réelle d'Open-Meteo (heures en GMT), l'heure demandée au milieu."""
    import datetime as dt
    base = dt.datetime.fromtimestamp(t_ms // 1000, tz=dt.timezone.utc).replace(minute=0, second=0, microsecond=0)
    hours = [base + dt.timedelta(hours=k) for k in (-2, -1, 0, 1, 2)]
    times = [h.strftime("%Y-%m-%dT%H:%M") for h in hours]
    return {
        "latitude": 45.0, "longitude": 5.0, "utc_offset_seconds": 0, "timezone": "GMT",
        "hourly": {
            "time": times,
            "temperature_2m": [temp - 2, temp - 1, temp, temp + 1, temp + 2],
            "weather_code": [3, 3, code, 3, 3],
            "wind_speed_10m": [5, 6, wind, 7, 8],
            "precipitation": [0, 0, rain, 0, 0],
            "is_day": [day] * 5,
        },
    }


def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def _ask(g, query, level="tout"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/weather/at", params=query, headers=H(level))
            return r.status, (await r.json() if r.content_type == "application/json" else None)
        finally:
            await c.close()
    return run(go())


@pytest.mark.parametrize("age_days, host", [(30, "https://archive-api.open-meteo.com/v1/archive"), (6, "https://archive-api.open-meteo.com/v1/archive"),
                                            (2, "https://api.open-meteo.com/v1/forecast"), (0.1, "https://api.open-meteo.com/v1/forecast")])
def test_old_date_goes_to_the_archive_recent_one_to_the_forecast(data_dir, age_days, host):
    g = _geo(data_dir)
    t = int(time.time() * 1000 - age_days * 86_400_000)
    net = install(g, lambda m, u, kw: FakeResponse(200, hourly_body(t)))
    status, b = _ask(g, {"lat": "45.1234", "lon": "5.6789", "t": str(t)})
    assert status == 200
    assert b == {"ok": True, "temp": 12.5, "condition": "rainy", "vent": 18.0, "pluie": 0.4, "source": "open-meteo"}
    assert len(net.calls) == 1
    method, url, kw = net.calls[0]
    assert method == "GET" and url == host
    assert kw["allow_redirects"] is False and kw["timeout"].total <= 10
    p = kw["params"]
    # ≈ 1 km : Open-Meteo ne sait pas où était la sortie à quelques mètres près ; aucune clé.
    assert p["latitude"] == 45.12 and p["longitude"] == 5.68
    assert p["timezone"] == "GMT"
    assert not any("key" in k.lower() for k in p)
    if "archive" in host:
        assert p["start_date"] == p["end_date"]
    else:
        assert 1 <= p["past_days"] <= 7


def test_the_hour_asked_is_read_not_another(data_dir):
    g = _geo(data_dir)
    t = int(time.time() * 1000 - 40 * 86_400_000)
    install(g, lambda m, u, kw: FakeResponse(200, hourly_body(t, temp=-3.2, code=0, day=0)))
    status, b = _ask(g, {"lat": "45", "lon": "5", "t": str(t)})
    assert status == 200 and b["temp"] == -3.2 and b["condition"] == "clear-night"


@pytest.mark.parametrize("query", [
    {"lat": "91", "lon": "5", "t": "1700000000000"},
    {"lat": "45", "lon": "181", "t": "1700000000000"},
    {"lat": "x", "lon": "5", "t": "1700000000000"},
    {"lat": "45", "lon": "5"},
    {"lat": "45", "lon": "5", "t": "abc"},
    {"lat": "45", "lon": "5", "t": "100"},
    {"lat": "45", "lon": "5", "t": str(int(time.time() * 1000) + 3 * 86_400_000)},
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
    lambda m, u, kw: FakeResponse(200, json.dumps({"hourly": {"time": ["x"] * 10, "pad": "y" * 300_000}}).encode()),
    lambda m, u, kw: FakeResponse(302, b"", {"Location": "https://ailleurs.exemple/"}),
    lambda m, u, kw: FakeResponse(200, {"hourly": {"time": []}}),
])
def test_failures_answer_cleanly(data_dir, answer):
    """Panne, réponse illisible, trop grosse, redirection, heure absente : une erreur propre, sans détail."""
    g = _geo(data_dir)
    install(g, answer)
    t = int(time.time() * 1000 - 10 * 86_400_000)
    status, b = _ask(g, {"lat": "45", "lon": "5", "t": str(t)})
    assert status == 502
    assert b == {"ok": False, "error": "météo indisponible"}
    assert g.diag_all()["open_meteo_passe"]["ok"] is False


def test_unreachable_answers_cleanly(data_dir):
    import aiohttp
    g = _geo(data_dir)

    def down(m, u, kw):
        raise aiohttp.ClientConnectionError("pas de réseau")
    install(g, down)
    status, b = _ask(g, {"lat": "45", "lon": "5", "t": str(int(time.time() * 1000) - HOUR_MS)})
    assert status == 502 and b == {"ok": False, "error": "météo indisponible"}


def test_level_carte_is_refused(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {}))
    status, _ = _ask(g, {"lat": "45", "lon": "5", "t": str(int(time.time() * 1000) - HOUR_MS)}, level="carte")
    assert status == 403 and net.calls == []


def test_the_archive_host_is_the_only_new_one():
    from igor_geo.areas import relais
    assert relais.allowed("https://archive-api.open-meteo.com/v1/archive")
    assert not relais.allowed("http://archive-api.open-meteo.com/v1/archive")
    assert not relais.allowed("https://archive-api.open-meteo.com.ailleurs.exemple/v1/archive")

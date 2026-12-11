"""La recherche de lieux pour la météo (`GET /geo/weather/lieux?q=`, niveau `site`, conception du
11 décembre 2026 § 4.1) : Open-Meteo Geocoding, sans clé. Sans réseau (fake_net) ; lieux inventés."""
from __future__ import annotations

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install

URL = "https://geocoding-api.open-meteo.com/v1/search"


def geocoding_body(n=3):
    rows = [
        {"id": 1, "name": "Villebrune", "latitude": 45.12345, "longitude": 5.67891, "country": "France",
         "admin1": "Auvergne-Rhône-Alpes", "admin2": "Isère", "country_code": "FR"},
        {"id": 2, "name": "Villebrune-‮Haut", "latitude": -12.3456, "longitude": -45.6789, "country": "Brésil"},
        {"id": 3, "name": "Sans position", "country": "France"},
    ]
    rows += [{"id": 10 + k, "name": f"Lieu {k}", "latitude": 40 + k / 3, "longitude": 3 + k / 7, "admin1": "Région", "country": "Pays"}
             for k in range(12)]
    return {"results": rows[:n], "generationtime_ms": 0.5}


def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def _ask(g, query, level="site"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/weather/lieux", params=query, headers=H(level, who="site:meteo"))
            return r.status, (await r.json() if r.content_type == "application/json" else None)
        finally:
            await c.close()
    return run(go())


def test_places_have_the_contract_shape(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, geocoding_body()))
    status, b = _ask(g, {"q": "Villebrune"})
    assert status == 200
    assert b == {"ok": True, "lieux": [
        {"nom": "Villebrune", "detail": "Auvergne-Rhône-Alpes, France", "lat": 45.12, "lon": 5.68},
        {"nom": "Villebrune-Haut", "detail": "Brésil", "lat": -12.35, "lon": -45.68},
    ]}
    (call,) = net.calls
    method, url, kw = call
    assert method == "GET" and url == URL
    assert kw["params"]["name"] == "Villebrune" and int(kw["params"]["count"]) == 8 and kw["params"]["language"] == "fr"
    assert kw["allow_redirects"] is False and kw["timeout"].total <= 8
    assert not any("key" in k.lower() for k in kw["params"])


def test_at_most_eight(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, geocoding_body(n=15)))
    status, b = _ask(g, {"q": "Lieu"})
    assert status == 200 and len(b["lieux"]) == 8
    assert all(set(x) == {"nom", "detail", "lat", "lon"} for x in b["lieux"])
    assert all(round(x["lat"], 2) == x["lat"] and round(x["lon"], 2) == x["lon"] for x in b["lieux"])


def test_nothing_found_is_an_empty_list(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {"generationtime_ms": 0.3}))
    assert _ask(g, {"q": "Zzzz"}) == (200, {"ok": True, "lieux": []})


@pytest.mark.parametrize("query", [{}, {"q": ""}, {"q": "a"}, {"q": "  b  "}, {"q": "x" * 81}, {"q": "​​z"}])
def test_bad_questions_are_refused_without_asking(data_dir, query):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, geocoding_body()))
    status, b = _ask(g, query)
    assert status == 400 and "error" in b
    assert net.calls == []


def test_eighty_characters_are_accepted(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, geocoding_body()))
    assert _ask(g, {"q": "x" * 80})[0] == 200
    assert _ask(g, {"q": "Ab"})[0] == 200


@pytest.mark.parametrize("answer", [
    lambda m, u, kw: FakeResponse(500, b"panne"),
    lambda m, u, kw: FakeResponse(200, b"pas du json"),
    lambda m, u, kw: FakeResponse(302, b"", {"Location": "https://ailleurs.exemple/"}),
])
def test_failures_answer_cleanly(data_dir, answer):
    g = _geo(data_dir)
    install(g, answer)
    status, b = _ask(g, {"q": "Villebrune"})
    assert status == 502 and b["ok"] is False and b["error"]


@pytest.mark.parametrize("level", ["carte", "tout"])
def test_only_the_site_may_ask(data_dir, level):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, geocoding_body()))
    status, _ = _ask(g, {"q": "Villebrune"}, level=level)
    assert status == 403 and net.calls == []


def test_deeply_nested_json_is_an_unreadable_answer(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, b"[" * 60000))  # sous le plafond de 64 Ko
    status, b = _ask(g, {"q": "Villebrune"})
    assert status == 502 and b == {"ok": False, "error": "recherche indisponible"}


def test_shares_the_hourly_budget_with_the_weather(data_dir, monkeypatch):
    from igor_geo.areas import meteo_complete
    now = [1000.0]
    monkeypatch.setattr(meteo_complete, "_monotonic", lambda: now[0])
    monkeypatch.setattr(meteo_complete, "BUDGET_HEURE", 2)
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, geocoding_body()))
    assert _ask(g, {"q": "Villebrune"})[0] == 200
    assert _ask(g, {"q": "Autre"})[0] == 200
    status, b = _ask(g, {"q": "Encore"})
    assert status == 503 and b == {"ok": False, "error": "recherche indisponible"}
    assert len(net.calls) == 2
    now[0] += 3601
    assert _ask(g, {"q": "Encore"})[0] == 200

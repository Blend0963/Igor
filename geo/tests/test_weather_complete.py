"""La météo complète (`GET /geo/weather/complete`, niveau `site`, conception du 11 décembre 2026 § 4.1) :
prévision Open-Meteo (Météo-France AROME/ARPEGE, complétée par `best_match` jusqu'à 10 jours), air et
pollens (Open-Meteo Air Quality, CAMS), vigilance de Météo-France (avec la clé `meteofrance_key` et le
département tiré du géocodage inverse de TomTom). Sans réseau (fake_net) ; positions, mesures et cartes
de vigilance inventées. Le vrai Open-Meteo et le vrai Météo-France ne sont pas essayés ici."""
from __future__ import annotations

import json

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install

T0 = 1_796_000_400  # en secondes, une heure pile
OFFSET = 3600       # le fuseau du lieu (heure d'hiver de Paris)
NOW = T0 + 600      # « maintenant » d'Open-Meteo (un quart d'heure commencé à T0)
DAY0 = (T0 + OFFSET) // 86400 * 86400 - OFFSET  # minuit local, en secondes
VIGI_KEY = "MFKEY-ESSAI"

FORECAST = "https://api.open-meteo.com/v1/forecast"
AIR = "https://air-quality-api.open-meteo.com/v1/air-quality"
VIGI = "https://public-api.meteofrance.fr/public/DPVigilance/v1/cartevigilance/encours"
TOMTOM = "api.tomtom.com/search/2/reverseGeocode"

MEMBRES = {"ok", "lieu", "t", "departement", "maintenant", "pluie15", "heures", "jours", "air", "pollens", "vigilance", "sources"}
MAINTENANT = {"temp", "ressentie", "code", "jour", "humidite", "ventKmh", "rafalesKmh", "ventDir", "pression", "uv", "visibiliteM"}
HEURE = {"t", "temp", "code", "jour", "pluieProba", "pluieMm"}
JOUR = {"date", "min", "max", "code", "pluieProba", "pluieMm", "uvMax", "rafalesMax", "lever", "coucher"}


def mf_body(hours=30, days=10, mf_days=4):
    """La réponse de `models=meteofrance_seamless` : ARPEGE s'arrête vers 4 jours (des null après),
    ni probabilité de pluie, ni UV (null), comme le fait Open-Meteo pour un modèle qui ne les a pas."""
    ht = [T0 - 3600 + 3600 * k for k in range(hours)]

    def daily(vals):
        return [v if k < mf_days else None for k, v in enumerate(vals[:days])]
    return {
        "latitude": 48.85, "longitude": 2.35, "utc_offset_seconds": OFFSET, "timezone": "Europe/Paris",
        "current": {"time": NOW, "interval": 900, "temperature_2m": 8.4, "apparent_temperature": 6.1,
                    "relative_humidity_2m": 81, "weather_code": 61, "is_day": 1, "wind_speed_10m": 14.4,
                    "wind_gusts_10m": 33.1, "wind_direction_10m": 225.4, "pressure_msl": 1012.3,
                    "uv_index": None, "visibility": None},
        "minutely_15": {
            "time": [T0 - 900 + 900 * k for k in range(14)],
            "precipitation": [0.0, 0.1, 0.2, 0.0, 0.0, 0.4, 0.6, 0.3, 0.0, 0.0, 0.0, 0.1, 0.0, 0.0],
        },
        "hourly": {
            "time": ht,
            "temperature_2m": [5.0 + k / 10 for k in range(hours)],
            "weather_code": [61 if k % 2 else 3 for k in range(hours)],
            "is_day": [1 if k < 8 else 0 for k in range(hours)],
            "precipitation_probability": [None] * hours,
            "precipitation": [0.2 if k % 2 else 0.0 for k in range(hours)],
        },
        "daily": {
            "time": [DAY0 + 86400 * k for k in range(days)],
            "weather_code": daily([61, 3, 0, 71, 95, 45, 2, 3, 61, 0]),
            "temperature_2m_max": daily([9.5, 7.0, 11.2, 1.0, 14.0, 6.0, 8.0, 9.0, 10.0, 12.0]),
            "temperature_2m_min": daily([2.1, 3.0, 0.5, -4.2, 6.0, 1.0, 2.0, 3.0, 4.0, 5.0]),
            "precipitation_probability_max": [None] * days,
            "precipitation_sum": daily([3.2, 0.0, 0.0, 5.5, 12.0, 0.0, 0.0, 0.0, 1.0, 0.0]),
            "uv_index_max": [None] * days,
            "wind_gusts_10m_max": daily([45.0, 30.0, 20.0, 60.0, 80.0, 25.0, 20.0, 20.0, 30.0, 20.0]),
            "sunrise": [DAY0 + 86400 * k + 8 * 3600 for k in range(days)],
            "sunset": [DAY0 + 86400 * k + 17 * 3600 for k in range(days)],
        },
    }


def bm_body(hours=30, days=10):
    """La réponse de `best_match` : 10 jours, la probabilité de pluie et l'UV que Météo-France n'a pas."""
    b = mf_body(hours, days, mf_days=days)
    b["current"]["uv_index"] = 1.5
    b["current"]["visibility"] = 24000.0
    b["current"]["temperature_2m"] = 99.0  # jamais pris : la valeur de Météo-France passe devant
    b["hourly"]["precipitation_probability"] = [k * 3 % 100 for k in range(hours)]
    b["daily"]["precipitation_probability_max"] = [10, 80, 0, 60, 90, 20, 5, 15, 70, 0][:days]
    b["daily"]["uv_index_max"] = [1.2, 0.8, 2.0, 1.0, 1.1, 0.9, 1.4, 1.0, 1.3, 1.6][:days]
    b["daily"]["temperature_2m_max"] = [90.0, 90.0, 90.0, 90.0, 13.5, 6.5, 8.5, 9.5, 10.5, 12.5][:days]
    return b


def air_body(aqi=45, pollen=True):
    cur = {"time": NOW, "interval": 3600, "european_aqi": aqi, "pm2_5": 12.4, "pm10": 20.1, "ozone": 55.0,
           "nitrogen_dioxide": 18.2, "european_aqi_pm2_5": 45, "european_aqi_pm10": 22,
           "european_aqi_ozone": 30, "european_aqi_nitrogen_dioxide": 12}
    if pollen:
        cur.update({"grass_pollen": 25.0, "birch_pollen": 0.4, "alder_pollen": 19.9, "mugwort_pollen": 0.0,
                    "olive_pollen": 250.0, "ragweed_pollen": 60.0})
    else:
        cur.update({k: None for k in ("grass_pollen", "birch_pollen", "alder_pollen", "mugwort_pollen", "olive_pollen", "ragweed_pollen")})
    return {"latitude": 48.85, "longitude": 2.35, "utc_offset_seconds": OFFSET, "current": cur}


def tomtom_body(cp="75004", country="FR"):
    return {"summary": {}, "addresses": [{"address": {"postalCode": cp, "countryCode": country, "municipality": "Ville"},
                                          "position": "48.85,2.35"}]}


def vigi_body():
    """La carte de vigilance en cours (forme lue dans la documentation de Météo-France)."""
    def dom(did, color, phen):
        return {"domain_id": did, "max_color_id": color,
                "phenomenon_items": [{"phenomenon_id": str(p), "phenomenon_max_color_id": c} for p, c in phen]}
    return {"product": {"update_time": "2026-12-11T06:00:00Z", "periods": [
        {"echeance": "J", "begin_validity_time": "2026-12-11T05:00:00Z", "end_validity_time": "2026-12-12T05:00:00Z",
         "timelaps": {"domain_ids": [
             dom("75", 3, [(1, 3), (2, 2), (3, 1), (5, 1)]),
             dom("2A", 2, [(9, 2)]),
             dom("13", 1, [(1, 1)]),
             "n'importe quoi",
             {"domain_id": "29", "max_color_id": "rouge?", "phenomenon_items": None},
         ]}},
        {"echeance": "J1", "begin_validity_time": "2026-12-12T05:00:00Z", "end_validity_time": "2026-12-13T05:00:00Z",
         "timelaps": {"domain_ids": [dom("75", 4, [(1, 4)]), dom("13", 4, [(6, 4)])]}},
    ]}}


def router(mf=None, bm=None, air=None, tomtom=None, vigi=None):
    """Une réponse par service ; None : la réponse inventée par défaut ; une fonction : appelée."""
    def answer(m, u, kw):
        def pick(given, default):
            if callable(given):
                return given(m, u, kw)
            return given if isinstance(given, FakeResponse) else FakeResponse(200, default if given is None else given)
        if u == FORECAST:
            return pick(mf, mf_body()) if kw["params"].get("models") == "meteofrance_seamless" else pick(bm, bm_body())
        if u == AIR:
            return pick(air, air_body())
        if TOMTOM in u:
            return pick(tomtom, tomtom_body())
        if u == VIGI:
            return pick(vigi, vigi_body())
        return FakeResponse(404, b"")
    return answer


def _geo(data_dir, **env):
    from igor_geo.core import Geo
    return Geo(data_dir, env=env)


def _ask(g, query, level="site", path="/geo/weather/complete"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get(path, params=query, headers=H(level, who="site:meteo"))
            return r.status, (await r.json() if r.content_type == "application/json" else None)
        finally:
            await c.close()
    return run(go())


def _calls(net, url_part):
    return [c for c in net.calls if url_part in c[1]]


PARIS = {"lat": "48.8566", "lon": "2.3522"}


# ----- la forme du contrat -----
def test_the_answer_has_the_contract_shape(data_dir):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    install(g, router())
    status, b = _ask(g, PARIS)
    assert status == 200, b
    assert set(b) == MEMBRES
    assert b["ok"] is True and b["lieu"] == "Ici" and b["t"] == NOW * 1000
    assert b["departement"] == "75"
    m = b["maintenant"]
    assert set(m) == MAINTENANT
    assert m == {"temp": 8.4, "ressentie": 6.1, "code": 61, "jour": True, "humidite": 81, "ventKmh": 14.4,
                 "rafalesKmh": 33.1, "ventDir": 225, "pression": 1012.3, "uv": 1.5, "visibiliteM": 24000}
    # La pluie par quart d'heure : le quart d'heure en cours puis les suivants, 8 au plus (2 heures).
    assert b["pluie15"] == [{"t": (T0 + 900 * k) * 1000, "mm": mm} for k, mm in enumerate([0.1, 0.2, 0.0, 0.0, 0.4, 0.6, 0.3, 0.0])]
    # Les heures à venir, 24 au plus ; la probabilité de pluie vient de best_match (Météo-France ne l'a pas).
    assert len(b["heures"]) == 24
    assert all(set(h) == HEURE for h in b["heures"])
    assert b["heures"][0] == {"t": (T0 + 3600) * 1000, "temp": 5.2, "code": 3, "jour": True, "pluieProba": 6, "pluieMm": 0.0}
    assert b["heures"][7]["jour"] is False
    assert all(h["t"] > b["t"] for h in b["heures"])
    # 10 jours : Météo-France d'abord, best_match pour les trous (jours 5 à 10, probabilité, UV).
    assert len(b["jours"]) == 10
    assert all(set(j) == JOUR for j in b["jours"])
    assert b["jours"][0] == {"date": "2026-11-30", "min": 2.1, "max": 9.5, "code": 61, "pluieProba": 10, "pluieMm": 3.2,
                             "uvMax": 1.2, "rafalesMax": 45.0, "lever": (DAY0 + 8 * 3600) * 1000, "coucher": (DAY0 + 17 * 3600) * 1000}
    assert b["jours"][4]["max"] == 13.5 and b["jours"][4]["date"] == "2026-12-04"
    assert b["jours"][9]["date"] == "2026-12-09"
    # L'air : indice par bandes de l'indice européen (45 → 3), polluant dominant = le plus haut sous-indice.
    assert b["air"] == {"indice": 3, "aqi": 45, "pm25": 12.4, "pm10": 20.1, "o3": 55.0, "no2": 18.2, "dominant": "pm25"}
    # Les pollens : six, seuils du contrat.
    assert b["pollens"] == [
        {"nom": "graminees", "niveau": 2, "grains": 25.0},
        {"nom": "bouleau", "niveau": 0, "grains": 0.4},
        {"nom": "aulne", "niveau": 1, "grains": 19.9},
        {"nom": "armoise", "niveau": 0, "grains": 0.0},
        {"nom": "olivier", "niveau": 4, "grains": 250.0},
        {"nom": "ambroisie", "niveau": 3, "grains": 60.0},
    ]
    # La vigilance du département, période en cours (J), couleur la plus haute, phénomènes nommés.
    v = b["vigilance"]
    assert v["couleur"] == "orange" and v["source"] == "meteofrance"
    assert v["risques"] == [{"nom": "vent violent", "couleur": "orange"}, {"nom": "pluie-inondation", "couleur": "jaune"}]
    assert v["fin"] == 1_797_051_600_000  # 2026-12-12T05:00:00Z
    assert isinstance(b["sources"], list) and b["sources"] and all(isinstance(s, str) for s in b["sources"])
    # Aucune clé dans la réponse.
    assert VIGI_KEY not in json.dumps(b) and "TT" not in json.dumps(b)


def test_the_calls_sent_out(data_dir):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    net = install(g, router())
    assert _ask(g, PARIS)[0] == 200
    fc = _calls(net, FORECAST)
    assert len(fc) == 2
    by_model = {c[2]["params"].get("models"): c for c in fc}
    assert set(by_model) == {"meteofrance_seamless", "best_match"}
    mf = by_model["meteofrance_seamless"][2]["params"]
    bm = by_model["best_match"][2]["params"]
    # La position arrondie au centième (≈ 1 km), à chaque service.
    for p in (mf, bm):
        assert p["latitude"] == 48.86 and p["longitude"] == 2.35
        assert p["timeformat"] == "unixtime" and p["timezone"] == "auto"
        assert not any("key" in k.lower() for k in p)
    assert "minutely_15" in mf and "precipitation" in mf["minutely_15"]
    assert "current" in mf and "hourly" in mf
    assert int(bm["forecast_days"]) == 10 and "daily" in bm
    (air,) = _calls(net, AIR)
    ap = air[2]["params"]
    assert ap["latitude"] == 48.86 and ap["longitude"] == 2.35
    for v in ("european_aqi", "pm2_5", "pm10", "ozone", "nitrogen_dioxide", "grass_pollen", "birch_pollen",
              "alder_pollen", "mugwort_pollen", "olive_pollen", "ragweed_pollen"):
        assert v in ap["current"]
    (tt,) = _calls(net, TOMTOM)
    assert "48.900000,2.400000" in tt[1]  # TomTom ne reçoit que le carreau de 0,1° (le département)
    (vg,) = _calls(net, VIGI)
    assert vg[2]["headers"]["apikey"] == VIGI_KEY
    # Toujours sans redirection et 8 s au plus.
    for _m, _u, kw in net.calls:
        assert kw["allow_redirects"] is False and kw["timeout"].total <= 8


# ----- l'air et les pollens -----
@pytest.mark.parametrize("aqi,indice", [(0, 1), (20, 1), (20.5, 2), (40, 2), (41, 3), (60, 3), (61, 4), (80, 4), (81, 5), (100, 5), (101, 6), (350, 6)])
def test_air_index_bands(data_dir, aqi, indice):
    g = _geo(data_dir)
    install(g, router(air=air_body(aqi=aqi)))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["air"]["indice"] == indice and b["air"]["aqi"] == aqi


def test_dominant_is_the_highest_sub_index(data_dir):
    body = air_body()
    body["current"].update({"european_aqi_pm2_5": 10, "european_aqi_pm10": 15, "european_aqi_ozone": 70, "european_aqi_nitrogen_dioxide": 5})
    g = _geo(data_dir)
    install(g, router(air=body))
    assert _ask(g, PARIS)[1]["air"]["dominant"] == "o3"


@pytest.mark.parametrize("grains,niveau", [(0, 0), (0.99, 0), (1, 1), (19.9, 1), (20, 2), (49.9, 2), (50, 3), (199, 3), (200, 4), (5000, 4)])
def test_pollen_thresholds(data_dir, grains, niveau):
    body = air_body()
    body["current"]["grass_pollen"] = grains
    g = _geo(data_dir)
    install(g, router(air=body))
    p = {x["nom"]: x for x in _ask(g, PARIS)[1]["pollens"]}
    assert p["graminees"] == {"nom": "graminees", "niveau": niveau, "grains": grains}


def test_no_pollen_data_is_null(data_dir):
    g = _geo(data_dir)
    install(g, router(air=air_body(pollen=False)))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["pollens"] is None and b["air"] is not None


@pytest.mark.parametrize("bad", [
    lambda m, u, kw: FakeResponse(500, b"panne"),
    lambda m, u, kw: FakeResponse(200, b"pas du json"),
    lambda m, u, kw: FakeResponse(200, {"current": {"european_aqi": None}}),
])
def test_air_down_is_null_without_failing(data_dir, bad):
    g = _geo(data_dir)
    install(g, router(air=bad))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["air"] is None and b["pollens"] is None
    assert len(b["jours"]) == 10


def test_air_unreachable_is_null(data_dir):
    import aiohttp
    g = _geo(data_dir)

    def down(m, u, kw):
        raise aiohttp.ClientConnectionError("pas de réseau")
    install(g, router(air=down))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["air"] is None and b["pollens"] is None


# ----- la vigilance -----
def test_without_key_no_vigilance_and_no_call(data_dir):
    g = _geo(data_dir)  # la clé TomTom est là, pas celle de Météo-France
    net = install(g, router())
    status, b = _ask(g, PARIS)
    assert status == 200 and b["vigilance"] is None and b["departement"] is None
    assert _calls(net, "meteofrance") == []
    assert _calls(net, TOMTOM) == []  # le département ne sert qu'à la vigilance : la position ne part pas chez TomTom


def test_vigilance_is_asked_once_for_many_places_cached_15_min(data_dir, monkeypatch):
    from igor_geo.areas import meteo_complete
    now = [1000.0]
    monkeypatch.setattr(meteo_complete, "_monotonic", lambda: now[0])
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    cps = iter(["75004", "13001", "20090"])
    net = install(g, router(tomtom=lambda m, u, kw: FakeResponse(200, tomtom_body(next(cps)))))
    s1, b1 = _ask(g, PARIS)
    s2, b2 = _ask(g, {"lat": "43.30", "lon": "5.37"})
    s3, b3 = _ask(g, {"lat": "41.92", "lon": "8.74"})
    assert (s1, s2, s3) == (200, 200, 200)
    assert len(_calls(net, VIGI)) == 1
    assert b1["vigilance"]["couleur"] == "orange"
    assert b2["departement"] == "13" and b2["vigilance"] == {"couleur": "verte", "risques": [], "fin": 1_797_051_600_000, "source": "meteofrance"}
    assert b3["departement"] == "2A" and b3["vigilance"]["couleur"] == "jaune"
    assert b3["vigilance"]["risques"] == [{"nom": "vagues-submersion", "couleur": "jaune"}]
    # Un quart d'heure plus tard (et la météo du lieu périmée) : redemandée.
    now[0] += 15 * 60 + 1
    cps = iter(["75004"])
    assert _ask(g, {"lat": "48.00", "lon": "2.00"})[0] == 200
    assert len(_calls(net, VIGI)) == 2


@pytest.mark.parametrize("cp,country,dept", [
    ("75004", "FR", "75"), ("01000", "FR", "01"), ("20000", "FR", "2A"), ("20199", "FR", "2A"),
    ("20200", "FR", "2B"), ("20600", "FR", "2B"), ("97110", "FR", "971"), ("97400", "RE", "974"),
    ("98000", "MC", None), ("1000", "BE", None), ("", "FR", None), ("ABCDE", "FR", None),
])
def test_departement_from_the_postal_code(data_dir, cp, country, dept):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    install(g, router(tomtom=tomtom_body(cp, country)))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["departement"] == dept


def test_without_tomtom_key_no_departement_no_vigilance(data_dir):
    g = _geo(data_dir, traffic_key="", meteofrance_key=VIGI_KEY)
    net = install(g, router())
    status, b = _ask(g, PARIS)
    assert status == 200 and b["departement"] is None and b["vigilance"] is None
    assert _calls(net, TOMTOM) == [] and _calls(net, VIGI) == []


def test_unknown_departement_gives_null_vigilance(data_dir):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    install(g, router(tomtom=tomtom_body("1000", "BE")))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["departement"] is None and b["vigilance"] is None


def test_departement_missing_from_the_map_gives_null(data_dir):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    install(g, router(tomtom=tomtom_body("29200")))  # « 29 » : une entrée illisible dans la carte inventée
    status, b = _ask(g, PARIS)
    assert status == 200 and b["departement"] == "29" and b["vigilance"] is None


@pytest.mark.parametrize("bad", [
    lambda m, u, kw: FakeResponse(401, b"cle refusee"),
    lambda m, u, kw: FakeResponse(200, b"pas du json"),
    lambda m, u, kw: FakeResponse(200, {"product": "rien"}),
    lambda m, u, kw: FakeResponse(200, {"product": {"periods": [{"timelaps": {"domain_ids": 3}}]}}),
    lambda m, u, kw: FakeResponse(200, []),
])
def test_vigilance_down_or_strange_is_null_without_failing(data_dir, bad):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    install(g, router(vigi=bad))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["vigilance"] is None and b["departement"] == "75"
    assert VIGI_KEY not in json.dumps(g.diag_all())


def test_tomtom_down_is_null_without_failing(data_dir):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    net = install(g, router(tomtom=FakeResponse(500, b"panne")))
    status, b = _ask(g, PARIS)
    assert status == 200 and b["departement"] is None and b["vigilance"] is None
    assert _calls(net, VIGI) == []


# ----- la prévision -----
@pytest.mark.parametrize("bad", [
    lambda m, u, kw: FakeResponse(500, b"panne"),
    lambda m, u, kw: FakeResponse(200, b"pas du json"),
    lambda m, u, kw: FakeResponse(200, {"current": {}}),
    lambda m, u, kw: FakeResponse(302, b"", {"Location": "https://ailleurs.exemple/"}),
])
def test_forecast_down_is_502_and_not_kept(data_dir, bad):
    g = _geo(data_dir)
    net = install(g, router(mf=bad))
    status, b = _ask(g, PARIS)
    assert status == 502 and b == {"ok": False, "error": "météo indisponible"}
    assert g.diag_all()["open_meteo_complete"]["ok"] is False
    n = len(net.calls)
    _ask(g, PARIS)
    assert len(net.calls) > n  # une panne n'est pas gardée


def test_best_match_down_keeps_the_meteofrance_days(data_dir):
    g = _geo(data_dir)
    install(g, router(bm=FakeResponse(500, b"panne")))
    status, b = _ask(g, PARIS)
    assert status == 200
    assert [j["date"] for j in b["jours"]] == ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]
    assert b["jours"][0]["pluieProba"] is None and b["maintenant"]["uv"] is None
    assert b["heures"][0]["pluieProba"] is None


def test_missing_values_are_null_and_bad_hours_dropped(data_dir):
    mf = mf_body()
    mf["current"].pop("wind_direction_10m")
    mf["current"]["relative_humidity_2m"] = None
    mf["current"]["pressure_msl"] = "1012"  # pas un nombre
    mf["hourly"]["temperature_2m"][2] = None  # une heure sans température : retirée
    mf["hourly"]["weather_code"][3] = 42      # un code WMO inconnu : retirée
    bm = bm_body()  # best_match bouche les trous de Météo-France : il lui manque les mêmes valeurs
    bm["current"].pop("wind_direction_10m")
    bm["current"]["relative_humidity_2m"] = None
    bm["current"]["pressure_msl"] = "1012"
    bm["hourly"]["temperature_2m"][2] = None
    bm["hourly"]["weather_code"][3] = 42
    g = _geo(data_dir)
    install(g, router(mf=mf, bm=bm))
    status, b = _ask(g, PARIS)
    assert status == 200
    m = b["maintenant"]
    assert set(m) == MAINTENANT and m["ventDir"] is None and m["humidite"] is None and m["pression"] is None
    ts = [h["t"] for h in b["heures"]]
    assert (T0 + 3600) * 1000 not in ts and (T0 + 7200) * 1000 not in ts
    assert all(h["temp"] is not None and h["code"] is not None for h in b["heures"])


def test_cached_ten_minutes_per_rounded_place(data_dir, monkeypatch):
    from igor_geo.areas import meteo_complete
    now = [1000.0]
    monkeypatch.setattr(meteo_complete, "_monotonic", lambda: now[0])
    g = _geo(data_dir)
    net = install(g, router())
    assert _ask(g, {"lat": "48.851", "lon": "2.351"})[0] == 200
    n = len(net.calls)
    assert n == 3  # deux prévisions, l'air (sans clé Météo-France : ni TomTom ni vigilance)
    assert _ask(g, {"lat": "48.8549", "lon": "2.3501"})[0] == 200
    assert len(net.calls) == n
    now[0] += 601
    assert _ask(g, {"lat": "48.851", "lon": "2.351"})[0] == 200
    assert len(_calls(net, FORECAST)) == 4


def test_the_city_comes_from_the_places_already_kept(data_dir):
    import places as P
    db = P.PlacesDB(data_dir / "lieux.sqlite")
    db.store((2.0, 48.0, 3.0, 49.0), [("node/1", 2.351, 48.851, "food", "bakery", "Fournil", 2, json.dumps({"addr:city": "Villebrune"}))], 0)
    g = _geo(data_dir)
    install(g, router())
    assert _ask(g, {"lat": "48.85", "lon": "2.35"})[1]["lieu"] == "Villebrune"


@pytest.mark.parametrize("query", [
    {"lat": "91", "lon": "5"}, {"lat": "45", "lon": "181"}, {"lat": "x", "lon": "5"}, {"lat": "45"}, {},
    {"lat": "nan", "lon": "5"},
])
def test_bad_questions_are_refused_without_asking(data_dir, query):
    g = _geo(data_dir)
    net = install(g, router())
    status, b = _ask(g, query)
    assert status == 400 and "error" in b
    assert net.calls == []


@pytest.mark.parametrize("level", ["carte", "tout"])
def test_only_the_site_may_ask(data_dir, level):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    net = install(g, router())
    status, _ = _ask(g, PARIS, level=level)
    assert status == 403 and net.calls == []


def test_the_new_hosts_are_allowed(data_dir):
    from igor_geo.areas import relais
    for h in ("air-quality-api.open-meteo.com", "geocoding-api.open-meteo.com", "public-api.meteofrance.fr"):
        assert h in relais.FIXED_HOSTS


def test_the_key_is_known_never_shown(data_dir):
    from igor_geo.core import KEY_INFO, SECRET_KEYS
    assert "meteofrance_key" in SECRET_KEYS
    (info,) = [k for k in KEY_INFO if k[0] == "meteofrance_key"]
    assert info[1] == "Météo-France (vigilance)" and info[2] == "Météo"


# ----- relecture de sécurité : bornes et lectures hostiles -----
def test_departement_is_kept_on_a_tenth_of_a_degree_grid(data_dir):
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    net = install(g, router())
    for q in ({"lat": "48.81", "lon": "2.31"}, {"lat": "48.84", "lon": "2.34"}, {"lat": "48.78", "lon": "2.27"}):
        status, b = _ask(g, q)
        assert status == 200 and b["departement"] == "75"
    assert len(_calls(net, TOMTOM)) == 1  # trois lieux du même carreau de 0,1° : TomTom une seule fois
    assert _ask(g, {"lat": "49.21", "lon": "2.31"})[0] == 200
    assert len(_calls(net, TOMTOM)) == 2


def test_outgoing_budget_per_hour_then_503(data_dir, monkeypatch):
    from igor_geo.areas import meteo_complete
    now = [1000.0]
    monkeypatch.setattr(meteo_complete, "_monotonic", lambda: now[0])
    monkeypatch.setattr(meteo_complete, "BUDGET_HEURE", 3)
    g = _geo(data_dir)
    net = install(g, router())
    for k in range(3):
        assert _ask(g, {"lat": f"45.{k}", "lon": "5"})[0] == 200
    n = len(net.calls)
    status, b = _ask(g, {"lat": "46", "lon": "5"})
    assert status == 503 and b == {"ok": False, "error": "météo indisponible"}
    assert len(net.calls) == n  # rien n'est parti
    assert _ask(g, {"lat": "45.0", "lon": "5"})[0] == 200  # le cache sert toujours, sans compter
    now[0] += 3601
    assert _ask(g, {"lat": "46", "lon": "5"})[0] == 200


def test_budget_is_the_default_300(data_dir):
    from igor_geo.areas import meteo_complete
    assert meteo_complete.BUDGET_HEURE == 300


def test_vigilance_ignores_strange_ids_and_colours(data_dir):
    body = vigi_body()
    body["product"]["periods"][0]["timelaps"]["domain_ids"][0]["phenomenon_items"] = [
        {"phenomenon_id": [1], "phenomenon_max_color_id": 3},
        {"phenomenon_id": {"x": 1}, "phenomenon_max_color_id": 3},
        {"phenomenon_id": "2", "phenomenon_max_color_id": [3]},
        {"phenomenon_id": True, "phenomenon_max_color_id": 3},
        {"phenomenon_id": 3, "phenomenon_max_color_id": 2},
    ]
    g = _geo(data_dir, meteofrance_key=VIGI_KEY)
    install(g, router(vigi=body))
    status, b = _ask(g, PARIS)
    assert status == 200
    assert b["vigilance"] == {"couleur": "orange", "risques": [{"nom": "orages", "couleur": "jaune"}], "fin": 1_797_051_600_000, "source": "meteofrance"}


def test_deeply_nested_json_is_an_unreadable_answer(data_dir):
    g = _geo(data_dir)
    install(g, router(mf=FakeResponse(200, b"[" * 200000)))
    status, b = _ask(g, PARIS)
    assert status == 502 and b == {"ok": False, "error": "météo indisponible"}
    g2 = _geo(data_dir)
    install(g2, router(air=FakeResponse(200, b"[" * 60000)))
    status, b = _ask(g2, PARIS)
    assert status == 200 and b["air"] is None and b["pollens"] is None

"""The vignette's extras (extras.py): Foursquare, Tavily, Navitia."""

import importlib.util
import pathlib

_SPEC = importlib.util.spec_from_file_location("nives_extras", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/extras.py")
X = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(X)


def test_foursquare_request_and_match():
    url, params, headers = X.fsq_request("K", 48.8566, 2.3522, "Le Comptoir")
    assert url.startswith("https://places-api.foursquare.com/") and headers["Authorization"] == "Bearer K"
    assert headers["X-Places-Api-Version"] == "2025-06-17" and params["ll"] == "48.856600,2.352200"
    body = {"results": [
        {"name": "Autre", "distance": 5},
        {"name": "Le Comptoir du Relais", "distance": 40, "rating": 8.74, "price": 2, "website": "https://x.fr", "tel": "+33 1",
         "hours": {"display": "Lun-Dim 12:00-23:00", "open_now": True}, "photos": [{"prefix": "https://fastly/img/", "suffix": "/a.jpg"}],
         "categories": [{"name": "Bistro"}], "fsq_place_id": "abc"},
    ]}
    r = X.fsq_parse(body, "Le Comptoir")
    assert r["rating"] == 8.7 and r["price"] == "€€" and r["open_now"] is True and r["photo"] == "https://fastly/img/400x300/a.jpg"
    assert r["category"] == "Bistro" and r["fsq_url"].endswith("/abc")
    assert X.fsq_parse({"results": [{"name": "Rien à voir"}]}, "Le Comptoir") is None
    assert X.fsq_parse(None, "x") is None


def test_tavily():
    b = X.tavily_body("Musée Rodin", "Paris", "Musée")
    assert b["query"] == "En français, en bref : qu'est-ce que « Musée Rodin » (Musée) à Paris ?" and b["include_answer"] is True
    r = X.tavily_parse({"answer": "Un musée.", "results": [{"title": "T", "url": "https://a.fr", "content": "c"}, {"url": "http://insecure"}]})
    assert r["answer"] == "Un musée." and len(r["results"]) == 1
    assert X.tavily_parse({"answer": "", "results": []}) is None


def test_navitia_source_and_stop():
    base, h = X.navitia_source(2.35, 48.85, "P", "S")
    assert base == X.PRIM_BASE and h["apikey"] == "P" and "coverage" not in base
    base, h = X.navitia_source(4.83, 45.76, "P", "S")
    assert base == X.SNCF_BASE and h["Authorization"].startswith("Basic ")
    assert X.navitia_source(4.83, 45.76, None, None) is None
    path, params = X.nearby_path(2.35, 48.85)
    assert path == "/coords/2.350000;48.850000/places_nearby" and params["type[]"] == "stop_area"
    body = {"places_nearby": [{"embedded_type": "stop_area", "id": "SA:1", "name": "Châtelet (Paris)", "stop_area": {"name": "Châtelet"}},
                              {"embedded_type": "stop_area", "id": "SA:2", "stop_area": {"name": "Les Halles"}}]}
    assert X.pick_stop_area(body, "Les Halles")["id"] == "SA:2"
    assert X.pick_stop_area(body, "")["id"] == "SA:1"


def test_departures():
    body = {"context": {"current_datetime": "20261129T120000"}, "departures": [
        {"display_informations": {"commercial_mode": "RER", "network": "RER", "code": "A", "color": "E3051C", "direction": "Marne-la-Vallée (Chessy)"},
         "stop_date_time": {"departure_date_time": "20261129T120700", "base_departure_date_time": "20261129T120400", "data_freshness": "realtime"}},
        {"display_informations": {"commercial_mode": "Métro", "code": "4", "color": "BE418D", "direction": "Bagneux"},
         "stop_date_time": {"departure_date_time": "20261129T120200", "data_freshness": "base_schedule"}},
        {"display_informations": {"commercial_mode": "Train Transilien", "network": "Transilien", "code": "J"},
         "stop_date_time": {"departure_date_time": "bad"}},
    ], "disruptions": [{"messages": [{"text": "<p>Trafic perturbé</p>"}]}]}
    r = X.parse_departures(body)
    d = r["departures"]
    assert [x["line"] for x in d] == ["4", "A"]
    assert d[0]["mode"] == "Métro" and d[0]["min"] == 2 and d[0]["realtime"] is False
    assert d[1]["mode"] == "RER" and d[1]["delay"] == 3 and d[1]["direction"] == "Marne-la-Vallée" and d[1]["color"] == "#E3051C"
    assert r["disruptions"] == ["Trafic perturbé"]
    assert X.mode_of({"commercial_mode": "Train Transilien", "network": "Transilien"}) == "Transilien"
    assert X.mode_of({"commercial_mode": "TGV INOUI"}) == "Grandes lignes"
    assert X.mode_of({"commercial_mode": "TER"}) == "TER"
    assert X.mode_of({"commercial_mode": "Bus"}) == "Bus"


def test_altitudes():
    p = X.alti_params([[6.86, 45.83], [6.87, 45.84]])
    assert p["lon"] == "6.860000|6.870000" and p["delimiter"] == "|" and p["zonly"] == "true"
    assert X.alti_parse({"elevations": [1035.2, -99999]}, 2) == [1035.2, None]
    assert X.alti_parse({"elevations": [{"z": 12, "acc": 2.5}]}, 1) == [12.0]
    assert X.alti_parse({"elevations": [1]}, 2) is None and X.alti_parse(None, 1) is None
    assert X.climb([100, 101, 110, 108, 104, None, 130, 120]) == (36, 16)


def test_along_line():
    line = [[2.0, 48.0], [2.1, 48.0], [2.1, 48.1]]       # east ~7.4 km, then north ~11 km
    items = [{"lat": 48.0003, "lon": 2.05, "what": "Radar fixe"}, {"lat": 48.05, "lon": 2.1002, "what": "Feu"},
             {"lat": 48.02, "lon": 2.05, "what": "loin"}, {"lat": 49, "lon": 3, "what": "hors"}]
    got = X.along_line(line, items, 60)
    assert [g["what"] for g in got] == ["Radar fixe", "Feu"]
    assert 3600 < got[0]["along_m"] < 3800 and got[0]["off_m"] < 40
    assert 12900 < got[1]["along_m"] < 13300
    assert X.along_line([[2, 48]], items, 50) == []
    pts = X.sample_every(line, 5000)
    assert pts[0] == [2.0, 48.0] and pts[-1] == [2.1, 48.1] and 4 <= len(pts) <= 6


def test_disruptions_html_entities_decoded_and_kept_whole():
    """Les alertes de PRIM arrivent en HTML (entités, balises) : texte propre, entier (2000 caractères au plus)."""
    long = "Le trafic de la ligne J sera perturb&#233; le 13 d&#233;cembre.<br/>Pr&#233;voir 1 train sur 2&nbsp;; " + "suite " * 60 + "fin."
    body = {"departures": [], "disruptions": [
        {"messages": [{"text": "<p>Trafic perturb&#233; &amp; ralenti</p>"}]},
        {"messages": [{"text": long}]},
        {"messages": [{"text": "Gare : ascenseur &eacute;teint &lt;quai 1&gt;"}]},
    ]}
    r = X.parse_departures(body)
    assert r["disruptions"][0] == "Trafic perturbé & ralenti"
    assert "&#" not in r["disruptions"][1] and "perturbé le 13 décembre. Prévoir 1 train sur 2 ;" in r["disruptions"][1]
    assert r["disruptions"][1].endswith("fin.") and "  " not in r["disruptions"][1]
    assert r["disruptions"][2] == "Gare : ascenseur éteint <quai 1>"
    huge = {"departures": [], "disruptions": [{"messages": [{"text": "a" * 5000}]}]}
    assert len(X.parse_departures(huge)["disruptions"][0]) == 2000

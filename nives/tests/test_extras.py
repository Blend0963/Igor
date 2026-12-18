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


def test_stop_point_of_the_touched_side():
    """Un arrêt de bus : le poteau du côté touché (stop_point), pas toute la zone d'arrêt (les deux côtés de la route)."""
    path, params = X.nearby_path(2.35, 48.85, kind="stop_point", distance=80)
    assert params["type[]"] == "stop_point" and params["distance"] == "80"
    body = {"places_nearby": [
        {"embedded_type": "stop_point", "id": "SP:metro", "name": "Gare (Ville)", "stop_point": {"name": "Gare", "physical_modes": [{"id": "physical_mode:Metro"}]}},
        {"embedded_type": "stop_point", "id": "SP:nord", "name": "Mairie (Ville)", "stop_point": {"name": "Mairie"}},
        {"embedded_type": "stop_point", "id": "SP:sud", "name": "Mairie (Ville)", "stop_point": {"name": "Mairie"}},
    ]}
    # Navitia rend les plus proches d'abord : du même nom, le premier (le côté touché).
    assert X.pick_stop_point(body, "Mairie") == {"id": "SP:nord", "name": "Mairie"}
    assert X.pick_stop_point(body, "")["id"] == "SP:metro"
    assert X.pick_stop_point({"places_nearby": []}, "Mairie") is None
    assert X.departures_path("SP:nord", "stop_points")[0] == "/stop_points/SP:nord/departures"
    assert X.departures_path("SA:1")[0] == "/stop_areas/SA:1/departures"
    assert X.lines_path("SP:nord", "stop_points")[0] == "/stop_points/SP:nord/lines"


def _dep(mode, code, direction, hhmm, color="000000"):
    return {"display_informations": {"commercial_mode": mode, "code": code, "color": color, "direction": direction},
            "stop_date_time": {"departure_date_time": f"20261129T{hhmm}00", "data_freshness": "realtime"}}


def test_departures_every_line_two_passages_and_the_mode_of_the_stop():
    """Toutes les lignes (pas seulement les 12 plus proches passages), deux passages par ligne et direction,
    et le mode de l'arrêt touché d'abord : le métro voisin ne remplit pas un arrêt de bus."""
    deps = [_dep("Métro", "4", "Bagneux", f"12{m:02d}") for m in range(1, 30)]
    deps += [_dep("Bus", "38", "Gare du Nord", "1225"), _dep("Bus", "38", "Gare du Nord", "1240"), _dep("Bus", "38", "Gare du Nord", "1255"),
             _dep("Bus", "38", "Porte d'Orléans", "1231"), _dep("Bus", "91", "Bastille", "1350")]
    body = {"context": {"current_datetime": "20261129T120000"}, "departures": deps}
    tout = X.parse_departures(body)["departures"]
    assert sum(1 for d in tout if d["line"] == "4") == 2
    assert {(d["line"], d["direction"]) for d in tout} == {("4", "Bagneux"), ("38", "Gare du Nord"), ("38", "Porte d'Orléans"), ("91", "Bastille")}
    bus = X.parse_departures(body, mode="bus")["departures"]
    assert [d["line"] for d in bus] == ["38", "38", "38", "91"]
    assert [d["min"] for d in bus if d["direction"] == "Gare du Nord"] == [25, 40]
    assert X.parse_departures(body, mode="subway")["departures"][0]["line"] == "4"
    # Un mode inconnu ne filtre rien.
    assert len(X.parse_departures(body, mode="zeppelin")["departures"]) == len(tout)
    assert X.departures_path("SA:1")[1]["count"] == "100"


def test_lines_of_the_stop():
    body = {"lines": [
        {"code": "38", "color": "6e491e", "text_color": "FFFFFF", "commercial_mode": {"name": "Bus"}, "physical_modes": [{"name": "Bus"}]},
        {"code": "4", "color": "BE418D", "commercial_mode": {"name": "Métro"}},
        {"code": "", "name": "Navette", "commercial_mode": {"name": "Bus"}},
        "pas un objet",
    ]}
    tout = X.parse_lines(body)
    assert [(l["mode"], l["line"]) for l in tout] == [("Bus", "38"), ("Métro", "4"), ("Bus", "Navette")]
    assert tout[0]["color"] == "#6e491e" and tout[0]["text_color"] == "#FFFFFF"
    assert [l["line"] for l in X.parse_lines(body, mode="bus")] == ["38", "Navette"]
    assert X.parse_lines(None) == []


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

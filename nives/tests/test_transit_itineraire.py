"""Public transport itineraries (croquis 122): each leg with its own line,
its stops, its line's colour; several options; the old fields kept.

A simulated HERE Public Transit answer, shaped like HERE's documented v8
answer (not a recorded one): walk → metro 7 → walk (transfer) → RER E → walk,
and a second option by bus."""

import importlib.util
import pathlib

_ROOT = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives"


def _load(name, file):
    spec = importlib.util.spec_from_file_location(name, _ROOT / file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


here = _load("nives_here_transit", "here.py")
TL = _load("nives_tl_transit", "transit_lines.py")

DEPART = [2.3925, 48.8985]
PORTE_VILLETTE = [2.3858, 48.8977]
CRIMEE = [2.3768, 48.8909]
RIQUET = [2.3735, 48.8880]
STALINGRAD = [2.3683, 48.8843]
LOUIS_BLANC = [2.3646, 48.8813]
GARE_EST = [2.3584, 48.8762]
MAGENTA = [2.3575, 48.8810]
HAUSSMANN = [2.3283, 48.8752]
ARRIVEE = [2.3270, 48.8740]


def _place(name, ll, **extra):
    p = {"name": name, "type": "station", "location": {"lat": ll[1], "lng": ll[0]}}
    p.update(extra)
    return p


def _stop(name, ll, t):
    return {"departure": {"time": t, "place": _place(name, ll)}}


def _body():
    walk1 = here.encode_polyline([DEPART, [2.3890, 48.8981], PORTE_VILLETTE])
    m7 = here.encode_polyline([PORTE_VILLETTE, CRIMEE, RIQUET, STALINGRAD, LOUIS_BLANC, GARE_EST])
    walk2 = here.encode_polyline([GARE_EST, [2.3580, 48.8790], MAGENTA])
    rer = here.encode_polyline([MAGENTA, [2.3400, 48.8780], HAUSSMANN])
    walk3 = here.encode_polyline([HAUSSMANN, ARRIVEE])
    first = {"id": "R1", "sections": [
        {"id": "S1", "type": "pedestrian", "polyline": walk1, "travelSummary": {"duration": 240, "length": 320},
         "departure": {"time": "2026-12-12T14:02:00+01:00", "place": {"type": "place", "location": {"lat": DEPART[1], "lng": DEPART[0]}}},
         "arrival": {"time": "2026-12-12T14:06:00+01:00", "place": _place("Porte de la Villette", PORTE_VILLETTE)},
         "transport": {"mode": "pedestrian"},
         "actions": [{"action": "depart", "offset": 0, "instruction": "Partez vers l'ouest."},
                     {"action": "arrive", "offset": 2, "instruction": "Arrivez à Porte de la Villette."}]},
        # The metro 7 without colour from HERE: the colour comes from IDFM's table.
        {"id": "S2", "type": "transit", "polyline": m7, "travelSummary": {"duration": 660, "length": 3400},
         "departure": {"time": "2026-12-12T14:06:00+01:00", "place": _place("Porte de la Villette", PORTE_VILLETTE, platform="1")},
         "arrival": {"time": "2026-12-12T14:17:00+01:00", "place": _place("Gare de l'Est", GARE_EST)},
         "transport": {"mode": "subway", "name": "M7", "headsign": "Mairie d'Ivry", "longName": "Métro 7", "category": "Metro"},
         "agency": {"name": "RATP"},
         "intermediateStops": [_stop("Crimée", CRIMEE, "2026-12-12T14:08:00+01:00"), _stop("Riquet", RIQUET, "2026-12-12T14:10:00+01:00"),
                               _stop("Stalingrad", STALINGRAD, "2026-12-12T14:12:00+01:00"),
                               {"departure": {"place": _place("Louis Blanc", LOUIS_BLANC)}}]},
        {"id": "S3", "type": "pedestrian", "polyline": walk2, "travelSummary": {"duration": 180, "length": 210},
         "departure": {"time": "2026-12-12T14:17:00+01:00", "place": _place("Gare de l'Est", GARE_EST)},
         "arrival": {"time": "2026-12-12T14:20:00+01:00", "place": _place("Magenta", MAGENTA)},
         "transport": {"mode": "pedestrian"}, "actions": [{"action": "depart", "offset": 0, "instruction": "Suivez la correspondance RER E."}]},
        # The RER E with HERE's own colours.
        {"id": "S4", "type": "transit", "polyline": rer, "travelSummary": {"duration": 300, "length": 2400},
         "departure": {"time": "2026-12-12T14:20:00+01:00", "delay": 60, "place": _place("Magenta", MAGENTA, platform="Voie 2")},
         "arrival": {"time": "2026-12-12T14:25:00+01:00", "place": _place("Haussmann Saint-Lazare", HAUSSMANN)},
         "transport": {"mode": "cityTrain", "name": "RER E", "shortName": "E", "headsign": "Haussmann Saint-Lazare",
                       "color": "#c04191", "textColor": "#FFFFFF"},
         "intermediateStops": []},
        {"id": "S5", "type": "pedestrian", "polyline": walk3, "travelSummary": {"duration": 120, "length": 150},
         "departure": {"time": "2026-12-12T14:25:00+01:00", "place": _place("Haussmann Saint-Lazare", HAUSSMANN)},
         "arrival": {"time": "2026-12-12T14:27:00+01:00", "place": {"type": "place", "location": {"lat": ARRIVEE[1], "lng": ARRIVEE[0]}}},
         "transport": {"mode": "pedestrian"}, "actions": []},
    ]}
    bus = here.encode_polyline([DEPART, [2.36, 48.89], ARRIVEE])
    second = {"id": "R2", "sections": [
        {"id": "B1", "type": "transit", "polyline": bus, "travelSummary": {"duration": 2400, "length": 6000},
         "departure": {"time": "2026-12-12T14:04:00+01:00", "place": _place("Porte de la Villette", DEPART)},
         "arrival": {"time": "2026-12-12T14:44:00+01:00", "place": _place("Saint-Lazare", ARRIVEE)},
         "transport": {"mode": "bus", "name": "26", "headsign": "Gare Saint-Lazare"},
         "intermediateStops": [_stop("Jaurès", [2.37, 48.883], "2026-12-12T14:15:00+01:00")]},
    ]}
    return {"routes": [first, second]}


def test_old_fields_kept():
    r = here.parse_transit(_body())[0]
    # The concatenated line and the legs' old fields, for the existing clients.
    assert r["mode"] == "transit" and r["source"] == "here"
    assert r["coords"][0] == DEPART and r["coords"][-1] == ARRIVEE
    assert r["distance"] == 320 + 3400 + 210 + 2400 + 150 and r["duration"] == 240 + 660 + 180 + 300 + 120
    assert [l["kind"] for l in r["legs"]] == ["à pied", "métro", "à pied", "RER", "à pied"]
    m7 = r["legs"][1]
    assert m7["name"] == "M7" and m7["headsign"] == "Mairie d'Ivry" and m7["from"] == "Porte de la Villette"
    assert m7["to"] == "Gare de l'Est" and m7["dep"] == "14:06" and m7["arr"] == "14:17" and m7["stops"] == 4
    assert r["steps"][0]["text"] == "Partez vers l'ouest."
    assert any(s["maneuver"] == "TRANSIT" and "descendez à Gare de l'Est après 5 arrêts" in s["text"] for s in r["steps"])


def test_each_leg_its_own_line():
    r = here.parse_transit(_body())[0]
    lines = [l["coords"] for l in r["legs"]]
    assert lines[0] == [DEPART, [2.3890, 48.8981], PORTE_VILLETTE]
    assert lines[1][0] == PORTE_VILLETTE and lines[1][-1] == GARE_EST and len(lines[1]) == 6
    assert lines[2][-1] == MAGENTA and lines[3][-1] == HAUSSMANN and lines[4] == [HAUSSMANN, ARRIVEE]
    # the legs end to end give back the whole line
    joined = []
    for ln in lines:
        for p in ln:
            if not joined or joined[-1] != p:
                joined.append(p)
    assert joined == r["coords"]


def test_transit_leg_stops_line_and_colours():
    r = here.parse_transit(_body())[0]
    m7, rer = r["legs"][1], r["legs"][3]
    assert m7["line"] == "7" and m7["long_name"] == "Métro 7" and m7["agency"] == "RATP"
    assert m7["color"] == "#F3A4BA" and m7["color_source"] == "idfm" and m7["text_color"] == "#000000"
    assert m7["departure"] == {"name": "Porte de la Villette", "lat": PORTE_VILLETTE[1], "lon": PORTE_VILLETTE[0],
                               "time": "2026-12-12T14:06:00+01:00", "hhmm": "14:06", "platform": "1"}
    assert m7["arrival"]["name"] == "Gare de l'Est" and m7["arrival"]["hhmm"] == "14:17" and "platform" not in m7["arrival"]
    names = [s["name"] for s in m7["intermediate"]]
    assert names == ["Crimée", "Riquet", "Stalingrad", "Louis Blanc"]
    assert m7["intermediate"][0] == {"name": "Crimée", "lat": CRIMEE[1], "lon": CRIMEE[0], "time": "2026-12-12T14:08:00+01:00", "hhmm": "14:08"}
    assert m7["intermediate"][3] == {"name": "Louis Blanc", "lat": LOUIS_BLANC[1], "lon": LOUIS_BLANC[0], "time": "", "hhmm": ""}
    assert m7["distance"] == 3400 and m7["duration"] == 660
    assert rer["line"] == "E" and rer["color"] == "#C04191" and rer["text_color"] == "#FFFFFF" and rer["color_source"] == "here"
    assert rer["departure"]["platform"] == "Voie 2" and rer["departure"]["delay"] == 60 and rer["intermediate"] == []


def test_walk_legs():
    r = here.parse_transit(_body())[0]
    w = r["legs"][0]
    assert w["mode"] == "pedestrian" and w["duration"] == 240 and w["distance"] == 320 and len(w["coords"]) == 3
    assert w["color"] == "" and w["intermediate"] == [] and w["line"] == ""
    assert w["departure"]["name"] == "" and w["departure"]["lat"] == DEPART[1] and w["arrival"]["name"] == "Porte de la Villette"


def test_route_summary():
    r = here.parse_transit(_body())[0]
    assert r["dep"] == "14:02" and r["arr"] == "14:27"
    assert r["dep_time"] == "2026-12-12T14:02:00+01:00" and r["arr_time"] == "2026-12-12T14:27:00+01:00"
    assert r["trip_s"] == 25 * 60 and r["transfers"] == 1
    assert r["walk_s"] == 540 and r["walk_m"] == 680 and r["walk_min"] == 9
    assert r["lines"] == [{"mode": "subway", "kind": "métro", "line": "7", "color": "#F3A4BA", "text_color": "#000000"},
                          {"mode": "cityTrain", "kind": "RER", "line": "E", "color": "#C04191", "text_color": "#FFFFFF"}]


def test_several_options_and_neutral_colour():
    routes = here.parse_transit(_body())
    assert len(routes) == 2
    bus = routes[1]["legs"][0]
    # no colour from HERE, not in IDFM's table: the neutral colour of the buses
    assert bus["line"] == "26" and bus["color"] == TL.DEFAULT["bus"] and bus["color_source"] == "mode"
    assert routes[1]["transfers"] == 0 and routes[1]["walk_s"] == 0 and routes[1]["walk_min"] == 0
    assert routes[1]["trip_s"] == 40 * 60
    many = {"routes": [_body()["routes"][0]] * 8}
    assert len(here.parse_transit(many)) == here.TRANSIT_OPTIONS == 5


def test_alternatives_param():
    d = dict(here.transit_params("K", (48.9, 2.39), (48.87, 2.33), alternatives=9))
    assert d["alternatives"] == str(here.TRANSIT_ALTERNATIVES) == "4"
    assert d["return"] == "polyline,actions,travelSummary,intermediate"
    assert dict(here.transit_params("K", (48.9, 2.39), (48.87, 2.33)))["alternatives"] == "0"


def test_idfm_only_in_ile_de_france():
    # A metro « 7 » elsewhere, without HERE colour: not Paris' pink.
    sec = _body()["routes"][0]["sections"][1]
    lyon = dict(sec, polyline=here.encode_polyline([[4.83, 45.76], [4.84, 45.77]]),
                departure={"time": "2026-12-12T14:06:00+01:00", "place": _place("A", [4.83, 45.76])},
                arrival={"time": "2026-12-12T14:10:00+01:00", "place": _place("B", [4.84, 45.77])})
    leg = here.parse_transit({"routes": [{"sections": [lyon]}]})[0]["legs"][0]
    assert leg["color"] == TL.DEFAULT["subway"] and leg["color_source"] == "mode"


def test_line_refs_and_bad_colours():
    assert here.transit_line_ref("subway", {"name": "Métro 14"}) == "14"
    assert here.transit_line_ref("subway", {"shortName": "3bis"}) == "3bis"
    assert here.transit_line_ref("cityTrain", {"name": "RER B"}) == "B"
    assert here.transit_line_ref("regionalTrain", {"name": "Transilien J"}) == "J"
    assert here.transit_line_ref("lightRail", {"name": "T3a"}) == "T3a"
    assert here.transit_line_ref("bus", {"name": "Bus 26"}) == "26"
    c = here.transit_colours("subway", "7", {"color": "url(javascript:x)"}, [2.35, 48.86])
    assert c == ("#F3A4BA", "#000000", "idfm")
    assert here.transit_colours("ferry", "", {}, [2.35, 48.86])[2] == "mode"


def test_missing_polyline_falls_back_to_stops():
    sec = dict(_body()["routes"][0]["sections"][3])
    sec.pop("polyline")
    leg = here.parse_transit({"routes": [{"sections": [_body()["routes"][0]["sections"][2], sec]}]})[0]["legs"][1]
    assert leg["coords"] == [MAGENTA, HAUSSMANN] and leg["coords_approx"] is True


def test_one_malformed_option_is_dropped_not_the_whole_answer():
    """Relecture M3 : un champ inattendu écarte l'option fautive, pas toute la recherche."""
    import copy
    good = _body()["routes"][0]
    bad_place = copy.deepcopy(good)
    bad_place["sections"][1]["departure"]["place"] = "pas un objet"
    bad_stops = copy.deepcopy(good)
    bad_stops["sections"][1]["intermediateStops"] = {"pas": "une liste"}
    bad_len = copy.deepcopy(good)
    bad_len["sections"][1]["travelSummary"] = {"length": "abc", "duration": 60}
    routes = here.parse_transit({"routes": [bad_len, bad_stops, good]})
    assert len(routes) >= 1 and routes[-1]["legs"][1]["line"] == "7"
    assert len(here.parse_transit({"routes": [bad_len, good]})) == 1
    # Une place en texte : la position manque, l'option reste.
    assert here._ll({"place": "texte"}) is None
    assert here.parse_transit({"routes": [bad_place]})

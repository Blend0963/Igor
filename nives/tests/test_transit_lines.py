"""The transport lines in their colours (transit_lines.py)."""

import importlib.util
import json
import pathlib

_SPEC = importlib.util.spec_from_file_location("nives_tl", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/transit_lines.py")
T = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(T)


def _rel(i, tags, stop):
    geom = [{"lat": 48.85 + k * 0.0003, "lon": 2.35} for k in range(30)]
    return {"type": "relation", "id": i, "tags": tags,
            "members": [{"type": "way", "role": "", "geometry": geom}, {"type": "way", "role": "platform", "geometry": geom},
                        {"type": "node", "role": "stop", "lat": stop[1], "lon": stop[0]}, {"type": "node", "role": "platform", "lat": 1, "lon": 1}]}


def test_kinds_colours_badges():
    assert T.kind_of({"route": "subway", "network": "Métro de Paris"}) == "subway"
    assert T.kind_of({"route": "train", "network": "RER", "ref": "A"}) == "rer"
    assert T.kind_of({"route": "train", "network": "Transilien", "ref": "J"}) == "transilien"
    assert T.kind_of({"route": "tram", "ref": "T3a"}) == "tram"
    assert T.kind_of({"route": "train", "network": "TER Hauts-de-France"}) == "train"
    assert T.colour_of({"colour": "c04191"}, "subway", "4") == "#C04191"
    assert T.colour_of({"colour": "#f00"}, "subway", "4") == "#FF0000"
    assert T.colour_of({}, "subway", "4") == "#C04191" and T.colour_of({}, "rer", "B") == "#5291CE"
    assert T.colour_of({"route": "tram"}, "tram", "T9") == "#9b59b6"
    assert T.badge_of("subway", "4") == "M" and T.badge_of("rer", "A") == "A" and T.badge_of("tram", "T3a") == "T3a"
    assert "relation" in T.query((2.0, 48.0, 2.5, 48.5)) and "subway|light_rail|tram|train|monorail" in T.query((2, 48, 3, 49))


def test_parse_lines_and_stations(tmp_path):
    els = [_rel(1, {"route": "subway", "ref": "4", "colour": "#C04191", "network": "Métro de Paris"}, [2.3500, 48.8600]),
           _rel(2, {"route": "train", "ref": "B", "network": "RER"}, [2.3503, 48.8602]),
           _rel(3, {"route": "subway", "ref": "1"}, [2.3600, 48.8700])]
    got = T.parse(els)
    assert len(got["lines"]) == 3 and len(got["lines"][0]["geometry"]["coordinates"]) == 1   # the platform way left out
    st = sorted(got["stations"], key=lambda f: f["geometry"]["coordinates"][1])
    assert len(st) == 2
    p = st[0]["properties"]
    assert p["badge"] == "M" and p["colour"] == "#C04191" and p["refs"] == "4 · B"
    assert json.loads(p["lines"])[1] == ["rer", "B", "#5291CE"]
    assert st[1]["properties"]["colour"] == "#FFCE00"
    db = T.TransitDB(tmp_path / "t.sqlite")
    db.put("11/1037/704", got, 1000.0)
    assert db.get("11/1037/704", 2000.0)["stations"] and db.get("11/1037/704", 1000.0 + T.KEEP_S + 1) is None
    assert db.stale("11/1037/704") is not None
    db.put("11/1/1", {"lines": [], "stations": []}, 1000.0)          # an older Igor's square
    assert db.get("11/1/1", 2000.0) is None


def test_bus_stops():
    els = [{"type": "relation", "id": 9, "tags": {"route": "bus", "ref": "38", "colour": "#9B9842"},
            "members": [{"type": "node", "ref": 1, "role": "platform"}, {"type": "node", "ref": 2, "role": "stop"}, {"type": "way", "ref": 5, "role": ""}]},
           {"type": "relation", "id": 10, "tags": {"route": "bus", "ref": "85"}, "members": [{"type": "node", "ref": 1, "role": "platform"}]},
           {"type": "relation", "id": 11, "tags": {"route": "bus", "ref": "21"}, "members": [{"type": "node", "ref": 1, "role": "platform"}]},
           {"type": "node", "id": 1, "lat": 48.85, "lon": 2.35}, {"type": "node", "id": 2, "lat": 48.86, "lon": 2.35}]
    got = T.parse(els)
    assert got["lines"] == []
    st = sorted(got["stations"], key=lambda f: f["geometry"]["coordinates"][1])
    assert len(st) == 2
    assert st[0]["properties"]["mode"] == "bus" and st[0]["properties"]["badge"] == "21 38+" and st[0]["properties"]["refs"] == "21 · 38 · 85"
    assert st[1]["properties"]["badge"] == "38" and st[1]["properties"]["colour"] == "#9B9842"
    assert "bus|trolleybus" in T.query((2, 48, 3, 49)) and "out skel" in T.query((2, 48, 3, 49))


def test_rail_line_with_platforms_only():
    """A metro relation mapped with platforms and no « stop » role: its stations
    come from the platforms (nodes, or ways by their middle); a line with stops
    keeps only its stops."""
    geom = [{"lat": 48.85 + k * 0.0003, "lon": 2.35} for k in range(30)]
    plat_way = [{"lat": 48.8700, "lon": 2.3600}, {"lat": 48.8702, "lon": 2.3604}]
    els = [{"type": "relation", "id": 7, "tags": {"route": "subway", "ref": "7", "network": "Métro de Paris"},
            "members": [{"type": "way", "role": "", "geometry": geom},
                        {"type": "node", "role": "platform", "lat": 48.8600, "lon": 2.3500},
                        {"type": "node", "role": "platform_entry_only", "lat": 48.8601, "lon": 2.3501},
                        {"type": "way", "role": "platform", "geometry": plat_way}]}]
    got = T.parse(els)
    st = sorted(got["stations"], key=lambda f: f["geometry"]["coordinates"][1])
    assert len(st) == 2 and all(f["properties"]["colour"] == "#F3A4BA" for f in st)
    assert st[1]["geometry"]["coordinates"] == [2.3602, 48.8701]
    assert len(got["lines"][0]["geometry"]["coordinates"]) == 1        # the platform way is still not drawn as the line
    with_stop = T.parse([_rel(1, {"route": "subway", "ref": "4"}, [2.35, 48.86])])
    assert len(with_stop["stations"]) == 1                              # the platform node at (1, 1) left out
    assert T.VERSION >= 3                                               # the squares kept by 0.84 are fetched again


def test_rail_relations_come_with_their_members():
    """21 décembre 2026 (Explorer ne montrait que des bus) : « out tags geom » n'écrit
    jamais les membres d'une relation (Overpass : le mode « tags » n'a pas MEMBERS,
    « geom » ne fait qu'ajouter des bornes). Les lignes ferrées revenaient sans arrêts
    ni tracé : seuls les bus (« out body ») avaient des stations. La requête doit
    demander les membres des relations ferrées."""
    q = T.query((2.2, 48.8, 2.5, 48.9))
    rail, bus = q.split('relation["route"~"^(bus|trolleybus)$"]')
    assert "subway|light_rail|tram|train|monorail" in rail
    assert "out tags" not in rail                       # jamais : pas de membres
    assert "out body" in rail and "way(r.r)" in rail and "node(r.r)" in rail
    assert "out skel" in bus


def test_rail_members_by_reference():
    """La réponse réelle à la requête : la relation ferrée liste ses membres par
    référence (« out body »), les voies arrivent à part avec leur tracé (« out geom »),
    les arrêts à part (« out skel ») ; le métro et le RER y retrouvent leur station
    et leur ligne, à côté des bus."""
    els = [{"type": "relation", "id": 1, "tags": {"route": "subway", "ref": "1", "network": "Métro de Paris"},
            "members": [{"type": "way", "ref": 100, "role": ""}, {"type": "way", "ref": 101, "role": ""},
                        {"type": "node", "ref": 10, "role": "stop"}, {"type": "way", "ref": 102, "role": "platform"},
                        {"type": "way", "ref": 999, "role": ""}, {"type": "node", "ref": 998, "role": "stop"}]},   # hors du carré
           {"type": "relation", "id": 2, "tags": {"route": "train", "ref": "A", "network": "RER"},
            "members": [{"type": "way", "ref": 101, "role": ""}, {"type": "node", "ref": 11, "role": "stop_entry_only"}]},
           {"type": "relation", "id": 3, "tags": {"route": "bus", "ref": "73"}, "members": [{"type": "node", "ref": 20, "role": "platform"}]},
           {"type": "way", "id": 100, "geometry": [{"lat": 48.8738, "lon": 2.2950}, {"lat": 48.8745, "lon": 2.2990}, None]},
           {"type": "way", "id": 101, "geometry": [{"lat": 48.8745, "lon": 2.2990}, {"lat": 48.8760, "lon": 2.3050}]},
           {"type": "way", "id": 102, "geometry": [{"lat": 48.8739, "lon": 2.2951}, {"lat": 48.8741, "lon": 2.2953}]},
           {"type": "node", "id": 10, "lat": 48.8738, "lon": 2.2950}, {"type": "node", "id": 11, "lat": 48.8740, "lon": 2.2953},
           {"type": "node", "id": 20, "lat": 48.8720, "lon": 2.2980}]
    got = T.parse(els)
    modes = {f["properties"]["mode"]: f for f in got["stations"]}
    assert set(modes) == {"subway", "bus"}
    etoile = modes["subway"]["properties"]
    assert etoile["badge"] == "M" and json.loads(etoile["lines"]) == [["subway", "1", "#FFCE00"], ["rer", "A", "#E3051C"]]
    assert {f["properties"]["ref"] for f in got["lines"]} == {"1", "A"}
    m1 = next(f for f in got["lines"] if f["properties"]["ref"] == "1")
    assert len(m1["geometry"]["coordinates"]) == 2                     # les deux voies, pas le quai ni la voie hors du carré
    assert T.VERSION == 4                                               # les carrés sans métro sont redemandés

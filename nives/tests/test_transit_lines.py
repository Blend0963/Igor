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

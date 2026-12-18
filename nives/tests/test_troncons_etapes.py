"""Les tronçons d'un itinéraire avec étapes (« legs ») : la longueur et la durée de chacun, pour que l'application
dise l'heure d'arrivée à l'étape d'après le calculateur, et non au prorata du trajet entier (retour du 18 déc. 2026)."""

import importlib.util
import pathlib

_DIR = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives"


def _charge(nom, fichier):
    spec = importlib.util.spec_from_file_location(nom, _DIR / fichier)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


T = _charge("nives_traffic_legs", "traffic.py")
MB = _charge("nives_mapbox_legs", "mapbox.py")
HE = _charge("nives_here_legs", "here.py")


def test_tomtom_un_troncon_par_etape():
    body = {"routes": [{
        "summary": {"lengthInMeters": 5000, "travelTimeInSeconds": 900},
        "legs": [
            {"summary": {"lengthInMeters": 1000, "travelTimeInSeconds": 600}, "points": [{"latitude": 48.0, "longitude": 2.0}, {"latitude": 48.01, "longitude": 2.0}]},
            {"summary": {"lengthInMeters": 4000, "travelTimeInSeconds": 300}, "points": [{"latitude": 48.01, "longitude": 2.0}, {"latitude": 48.05, "longitude": 2.0}]},
        ],
    }]}
    r = T.parse_routes(body)[0]
    assert r["legs"] == [{"distance": 1000.0, "duration": 600.0}, {"distance": 4000.0, "duration": 300.0}]


def test_tomtom_troncon_illisible_ignore():
    body = {"routes": [{"summary": {}, "legs": [
        {"summary": {"lengthInMeters": "x"}, "points": [{"latitude": 48.0, "longitude": 2.0}, {"latitude": 48.01, "longitude": 2.0}]}]}]}
    assert T.parse_routes(body)[0]["legs"] == []


def test_mapbox_troncons():
    body = {"routes": [{"distance": 3000, "duration": 400, "geometry": {"coordinates": [[2.0, 48.0], [2.0, 48.01], [2.0, 48.03]]},
                        "legs": [{"distance": 1000, "duration": 250, "steps": []}, {"distance": 2000, "duration": 150, "steps": []}]}]}
    assert MB.parse_route(body)["legs"] == [{"distance": 1000.0, "duration": 250.0}, {"distance": 2000.0, "duration": 150.0}]


def test_here_une_section_par_troncon():
    a = [[2.0, 48.0], [2.0, 48.01]]
    b = [[2.0, 48.01], [2.0, 48.03]]
    body = {"routes": [{"sections": [
        {"polyline": HE.encode_polyline(a), "summary": {"length": 1000, "duration": 500}},
        {"polyline": HE.encode_polyline(b), "summary": {"length": 2000, "duration": 100}},
    ]}]}
    assert HE.parse_route(body)["legs"] == [{"distance": 1000.0, "duration": 500.0}, {"distance": 2000.0, "duration": 100.0}]

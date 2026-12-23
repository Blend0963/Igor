"""Les tuiles d'Igor Sport (plan du 20 décembre 2026, tâche 2) : la partie pure de l'extraction. Parcours inventés."""
from __future__ import annotations

import json

from igor_geo import sorties as S
from igor_geo import sport_tuiles as T


def way(points):
    return {"type": "way", "ref": 1, "role": "", "geometry": [{"lat": a, "lon": b} for a, b in points]}


def relation(rid, route, ways, **tags):
    return {"type": "relation", "id": rid, "tags": {"type": "route", "route": route, "name": f"Parcours {rid}", **tags}, "members": ways}


BOUCLE = relation(1, "hiking", [way([(45.10, 5.70), (45.11, 5.70), (45.11, 5.71), (45.10, 5.71), (45.10, 5.70)])], ascent="640")
TRAIL = relation(2, "running", [way([(45.20, 5.80), (45.21, 5.81), (45.23, 5.83)])])
COUPEE = relation(3, "mtb", [way([(45.10, 5.70), (45.11, 5.70)]), way([(45.20, 5.90), (45.21, 5.90)])])


def test_cases_couvrent_la_france():
    c = T.cases()
    assert len(c) == 20 * 30
    assert c[0] == (41.3, -5.2, 41.8, -4.7)
    assert max(x[2] for x in c) >= T.FRANCE[2] and max(x[3] for x in c) >= T.FRANCE[3]


def test_requete_case_toutes_les_familles():
    q = T.requete_case((45.0, 5.5, 45.5, 6.0))
    assert "[timeout:900]" in q and "out geom;" in q and "out tags" not in q and "(45.0000,5.5000,45.5000,6.0000)" in q
    for v in T.FAMILLES:
        assert v in q


def test_famille():
    assert T.famille({"route": "running"}) == "course"
    assert T.famille({"route": "foot"}) == "rando"
    assert T.famille({"route": "bicycle"}) == "velo"
    assert T.famille({"route": "canoe"}) == "kayak"
    assert T.famille({"route": "piste", "piste:type": "downhill"}) is None
    assert T.famille({"route": "piste", "piste:type": "nordic"}) == "ski"
    assert T.famille({"route": "ski"}) == "ski"
    assert T.famille({"route": "road"}) is None
    assert T.famille({}) is None


def test_depart_boucle_rando():
    f = T.depart(S.analyser(BOUCLE), BOUCLE["tags"])
    p = f["properties"]
    assert f["type"] == "Feature" and f["geometry"] == {"type": "Point", "coordinates": [5.7, 45.1]}
    assert p == {"id": "osm-r1", "d": "rando", "nom": "Parcours 1", "km": round(S.analyser(BOUCLE)["distance_km"], 1),
                 "dp": 640, "boucle": 1, "src": "osm", "n_course": 0, "n_rando": 1, "n_velo": 0, "n_ski": 0, "n_kayak": 0}


def test_depart_sans_ascent_ni_boucle():
    p = T.depart(S.analyser(TRAIL), TRAIL["tags"])["properties"]
    assert "dp" not in p and p["boucle"] == 0 and p["n_course"] == 1


def test_ascent_faux_ignore():
    p = T.depart(S.analyser(TRAIL), {**TRAIL["tags"], "ascent": "beaucoup"})["properties"]
    assert "dp" not in p


def test_trace():
    s = S.analyser(TRAIL)
    f = T.trace(s, "course")
    assert f["geometry"]["type"] == "LineString" and f["geometry"]["coordinates"][0] == [5.8, 45.2]
    assert f["properties"] == {"id": "osm-r2", "d": "course", "boucle": 0}


def test_trace_incomplete_absente():
    assert T.trace(S.analyser(COUPEE), "velo") is None


def test_trace_reduite_a_500_points():
    pts = [(45.0 + i * 0.0001, 5.7) for i in range(3000)]
    s = S.analyser(relation(9, "hiking", [way(pts)]))
    assert len(T.trace(s, "rando")["geometry"]["coordinates"]) <= 500


def test_parcours_dedoublonnes_et_ignores():
    vus: dict[str, dict] = {}
    for el in [BOUCLE, TRAIL, BOUCLE, relation(4, "road", [way([(45, 5), (45.1, 5.1)])]), {"type": "node"}]:
        T.ajoute(vus, el)
    assert sorted(vus) == ["osm-r1", "osm-r2"]
    assert json.dumps(vus["osm-r1"]["depart"])  # sérialisable


def test_commandes_tippecanoe(tmp_path):
    c = T.commandes(tmp_path)
    assert c[0][0] == "tippecanoe" and "--cluster-maxzoom=11" in c[0] and "--cluster-distance=40" in c[0]
    assert all(f"--accumulate-attribute=n_{f}:sum" in c[0] for f in ("course", "rando", "velo", "ski", "kayak"))
    assert "-Z11" in c[1] and "-z14" in c[1]
    assert c[2][0] == "tile-join" and c[2][-1].endswith("traces.mbtiles")
    assert str(tmp_path / "sport.mbtiles.neuf") in c[2]


def test_la_balise_est_dans_les_departs_seulement_si_connue():
    el = relation(12, "hiking", [way([(45.0, 6.0), (45.01, 6.0)])], ref="GR 5")
    assert T.depart(S.analyser(el), el["tags"])["properties"]["bal"] == "gr"
    assert "bal" not in T.depart(S.analyser(TRAIL), TRAIL["tags"])["properties"]

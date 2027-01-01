"""Les alertes et les aires le long du trajet (croquis 247) : `route_alertes` et `route_aires`."""
from __future__ import annotations

from conftest import H, client_for, run
from fake_net import FakeResponse as _Reponse, install


class FakeResponse(_Reponse):
    async def json(self, content_type=None):
        import json
        return json.loads(self.content.body)


# Une route droite vers l'est, à 48,5° N : environ 59 km ; 0,01° ≈ 737 m.
LIGNE = [[round(2.0 + i * 0.01, 4), 48.5] for i in range(81)]


def _inc(i, cat, coords, **p):
    g = {"type": "Point", "coordinates": coords} if not isinstance(coords[0], list) else {"type": "LineString", "coordinates": coords}
    return {"type": "Feature", "geometry": g, "properties": {"id": i, "iconCategory": cat, **p}}


def _geo(data_dir, answer, **env):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    g._env.update(env)
    g.options["here_daily"] = 100
    return g, install(g, answer)


def _ask(g, nom, data, level="carte", n=1):
    async def go():
        c = await client_for(g)
        try:
            out = []
            for _ in range(n):
                r = await c.post(f"/geo/call/{nom}", json=data, headers=H(level, who="device:abc|telephone"))
                out.append((r.status, await r.json(content_type=None) if r.status != 403 else None))
            return out
        finally:
            await c.close()
    got = run(go())
    return got if n > 1 else got[0]


def _alertes(data_dir, incidents, **kw):
    g, net = _geo(data_dir, lambda m, u, k: FakeResponse(200, {"incidents": incidents}))
    st, b = _ask(g, "route_alertes", {"v": 1, "points": LIGNE, **kw})
    assert st == 200 and b["ok"] is True, b
    return b, net


def test_un_accident_devant_dans_notre_sens(data_dir):
    b, net = _alertes(data_dir, [
        _inc("x1", 1, [[2.03, 48.5001], [2.04, 48.5001]], delay=840, startTime="2026-12-04T08:00:00Z",
             events=[{"description": "Accident", "code": 201}, {"description": "Voie de droite fermée", "code": 500}]),
    ])
    (a,) = b["alertes"]
    assert a["sorte"] == "accident" and 2100 < a["m"] < 2300 and 700 < a["long"] < 780
    assert a["retard_s"] == 840 and a["signale_ms"] == 1796371200000
    assert a["detail"] == "voie de droite fermée"  # le mot « accident » est déjà le titre
    assert abs(a["lat"] - 48.5) < 0.001 and a["id"].isalnum() and len(a["id"]) == 12
    assert len(a["boite"]) == 4 and a["boite"][0] < 2.03 < 2.04 < a["boite"][2]
    assert b["source"] == "tomtom"
    assert len(net.calls) == 2  # 50 km : deux boîtes, jamais toute la route


def test_l_autre_sens_la_route_qui_croise_et_ce_qui_est_loin_sont_laisses(data_dir):
    b, _ = _alertes(data_dir, [
        _inc("sens", 1, [[2.04, 48.5002], [2.03, 48.5002]]),
        _inc("croise", 9, [[2.05, 48.49], [2.05, 48.51]]),
        _inc("loin", 1, [[2.05, 48.52], [2.06, 48.52]]),
        _inc("point", 3, [2.06, 48.5001], events=[{"description": "Objet sur la chaussée"}]),
        {"type": "Feature", "geometry": None, "properties": {}},
    ])
    assert [(a["sorte"], a["texte"]) for a in b["alertes"]] == [("danger", "Objet sur la chaussée")]


def test_sortes_doublons_et_bouchon_donne_son_retard_a_l_accident(data_dir):
    b, _ = _alertes(data_dir, [
        _inc("j", 6, [[2.02, 48.5], [2.05, 48.5]], delay=600),
        _inc("a", 1, [[2.05, 48.5], [2.051, 48.5]]),
        _inc("a2", 1, [[2.0501, 48.5], [2.0512, 48.5]]),
        _inc("p", 14, [2.10, 48.5]),
        _inc("f", 8, [[2.20, 48.5], [2.21, 48.5]]),
        _inc("v", 7, [[2.22, 48.5], [2.23, 48.5]]),
        _inc("t", 9, [[2.24, 48.5], [2.25, 48.5]]),
        _inc("pluie", 4, [[2.26, 48.5], [2.27, 48.5]]),
    ])
    assert [a["sorte"] for a in b["alertes"]] == ["accident", "panne", "ferme", "voie", "travaux"]
    assert b["alertes"][0]["retard_s"] == 600


def test_le_doublon_garde_le_plus_grand_retard(data_dir):
    b, _ = _alertes(data_dir, [_inc("a", 1, [[2.05, 48.5], [2.051, 48.5]]), _inc("b", 1, [[2.0505, 48.5], [2.052, 48.5]], delay=900)])
    assert [a["retard_s"] for a in b["alertes"]] == [900]


def test_plus_de_150_incidents_autour_ne_cachent_pas_celui_de_la_route(data_dir):
    autour = [_inc(f"z{i}", 8, [[2.1 + i * 1e-4, 48.52], [2.1 + i * 1e-4, 48.53]], delay=999) for i in range(300)]
    b, _ = _alertes(data_dir, autour + [_inc("moi", 9, [[2.24, 48.5], [2.25, 48.5]])])
    assert [a["sorte"] for a in b["alertes"]] == ["travaux"]


def test_la_position_de_la_voiture_et_la_portee(data_dir):
    inc = [_inc("derriere", 1, [[2.03, 48.5], [2.04, 48.5]]), _inc("devant", 1, [[2.2, 48.5], [2.21, 48.5]]),
           _inc("dessus", 9, [[2.09, 48.5], [2.12, 48.5]])]
    b, _ = _alertes(data_dir, inc, position=[2.1, 48.5])
    assert [(a["sorte"], a["m"] > 0) for a in b["alertes"]] == [("travaux", False), ("accident", True)]
    assert 7300 < b["alertes"][1]["m"] < 7450


def test_secours_here_et_sans_cle(data_dir):
    here = {"results": [{"location": {"shape": {"links": [{"points": [{"lat": 48.5, "lng": 2.2}, {"lat": 48.5, "lng": 2.21}]}]}},
                         "incidentDetails": {"id": "h", "type": "accident", "startTime": "2026-12-04T08:00:00Z", "description": {"value": "Accident"}}}]}

    def rep(m, u, k):
        return FakeResponse(403, {}) if "tomtom" in u else FakeResponse(200, here)
    g, _ = _geo(data_dir, rep, here_key="HK")
    st, b = _ask(g, "route_alertes", {"v": 1, "points": LIGNE})
    assert b["ok"] and b["source"] == "here" and b["alertes"][0]["sorte"] == "accident"
    here["results"][0]["incidentDetails"] = {"id": "h2", "type": "disabledVehicle"}
    g.store.clear()
    st, b = _ask(g, "route_alertes", {"v": 1, "points": LIGNE})
    assert b["alertes"][0]["sorte"] == "panne" and b["alertes"][0]["texte"] == "Véhicule arrêté"
    assert "HK" not in str(b)
    g, net = _geo(data_dir, rep, traffic_key="", here_key="")
    st, b = _ask(g, "route_alertes", {"v": 1, "points": LIGNE})
    assert st == 200 and b["ok"] is False and b["alertes"] == [] and not net.calls


def test_bornes_et_quota(data_dir):
    g, _ = _geo(data_dir, lambda m, u, k: FakeResponse(200, {"incidents": []}))
    assert _ask(g, "route_alertes", {"v": 1, "points": [[2, 48]]})[0] == 400
    assert _ask(g, "route_alertes", {"v": 1, "points": LIGNE, "x": 1})[0] == 400
    assert _ask(g, "route_alertes", {"v": 1, "points": [[float(2), 95.0], [2.1, 48.5]]})[0] == 400
    st = [s for s, _ in _ask(g, "route_alertes", {"v": 1, "points": LIGNE}, n=8)]
    assert st[:6] == [200] * 6 and st[-1] == 429


# ----- les aires -----

def _osm():
    def aire(i, nom, lat, lon=2.2, sorte="services"):
        return {"type": "way", "id": i, "bounds": {"minlat": lat - .0008, "minlon": lon - .002, "maxlat": lat + .0008, "maxlon": lon + .002},
                "center": {"lat": lat, "lon": lon}, "tags": {"highway": sorte, "name": nom}}

    def lieu(i, lat, lon=2.2, **tags):
        return {"type": "node", "id": i, "lat": lat, "lon": lon, "tags": tags}
    return {"elements": [
        aire(1, "Aire des Tilleuls", 48.498), aire(2, "Aire d'en face", 48.502), aire(3, "Aire du Bois", 48.4985, 2.4, "rest_area"),
        lieu(10, 48.498, amenity="restaurant", name="A"), lieu(11, 48.4981, amenity="fast_food", name="B"),
        lieu(12, 48.4982, amenity="cafe", opening_hours="24/7"), lieu(13, 48.4979, amenity="toilets"),
        lieu(14, 48.502, amenity="restaurant", name="En face"), lieu(15, 48.4985, 2.4, amenity="toilets"),
    ]}


class _Car:
    async def fuel(self, lat, lon, radius):
        return [{"id": "1", "lat": 48.4983, "lon": 2.2003, "prices": {"gazole": 1.789}}, {"id": "2", "lat": 48.51, "lon": 2.2, "prices": {"gazole": 1.5}}]


def test_les_aires_de_notre_cote(data_dir, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", "http://overpass/api/interpreter")
    g, net = _geo(data_dir, lambda m, u, k: FakeResponse(200, _osm()))
    g.store["car_client"] = _Car()
    st, b = _ask(g, "route_aires", {"v": 1, "points": LIGNE})
    assert st == 200 and b["ok"] is True
    assert [a["nom"] for a in b["aires"]] == ["Aire des Tilleuls", "Aire du Bois"]  # celle d'en face est de l'autre côté
    t, bois = b["aires"]
    assert 14500 < t["m"] < 15000 and t["gazole"] == 1.789 and t["restos"] == 2 and t["cafe"] == "h24" and t["toilettes"] is True
    assert t["services"] is True
    assert bois["restos"] == 0 and bois["cafe"] is None and bois["toilettes"] is True and bois["gazole"] is None and bois["services"] is False
    n = len(net.calls)
    _ask(g, "route_aires", {"v": 1, "points": LIGNE})
    assert len(net.calls) == n  # gardées


def test_aires_overpass_muet(data_dir, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", "http://overpass/api/interpreter")
    g, _ = _geo(data_dir, lambda m, u, k: FakeResponse(504, ""))
    g.store["car_client"] = _Car()
    st, b = _ask(g, "route_aires", {"v": 1, "points": LIGNE})
    assert st == 200 and b == {"ok": False, "a": b["a"], "aires": []}

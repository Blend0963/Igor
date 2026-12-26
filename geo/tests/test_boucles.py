"""Créer un parcours (croquis 212) : les boucles de BRouter, choisies et ajustées. Sans réseau ; lieux inventés."""
from __future__ import annotations

import math

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install
from igor_geo import boucles as B

LAT, LON = 45.0, 5.0
LOCAL = "http://10.0.0.5:17777"


def rond(rayon_m, cap, pente=0.0, tags="highway=track surface=gravel", n=60):
    """Un faux tracé de BRouter : un cercle qui part du départ, vers `cap` ; long d'environ 2π × rayon / 2."""
    r = rayon_m / 2
    cy, cx = r * math.cos(math.radians(cap)), r * math.sin(math.radians(cap))
    coords = []
    for i in range(n + 1):
        a = math.radians(cap + 180) + 2 * math.pi * i / n
        y, x = cy + r * math.cos(a), cx + r * math.sin(a)
        coords.append([LON + x / (111195 * math.cos(math.radians(LAT))), LAT + y / 111195, 200 + pente * math.sin(math.pi * i / n)])
    long = math.pi * rayon_m
    parts = tags if isinstance(tags, list) else [(tags, 1.0)]
    messages = [["Longitude", "Latitude", "Elevation", "Distance", "WayTags"]] + [["0", "0", "0", str(round(long * u)), t] for t, u in parts]
    return {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {"track-length": str(round(long)), "filtered ascend": str(round(pente)), "messages": messages}}]}


def test_le_sol_d_apres_le_revetement_puis_la_voie():
    assert B.sol({"highway": "residential"}) == ("g", False)
    assert B.sol({"highway": "track"}) == ("c", False)
    assert B.sol({"highway": "path"}) == ("s", False)
    assert B.sol({"highway": "path", "surface": "asphalt"}) == ("g", True)
    assert B.sol({"highway": "track", "surface": "gravel"}) == ("c", True)
    assert B.sol({"highway": "path", "surface": "ground"}) == ("s", True)
    assert B.sol({"highway": "track", "tracktype": "grade3"}) == ("c", True)
    assert B.sol({"highway": "track", "tracktype": "grade1"}) == ("g", True)


def test_analyse_parts_points_et_profil():
    x = B.analyser(rond(3000, 90, 120, [("highway=residential", .1), ("highway=track surface=gravel", .5), ("highway=path surface=ground", .4)]))
    assert x["terrain"] == {"goudron": 10, "chemin": 50, "sentier": 40}
    assert sum(x["terrain"].values()) == 100
    assert x["connu"] == 90 and x["hors_route"] == 90
    assert len(x["sols"]) == len(x["points"]) and x["sols"][1] == "g" and x["sols"][-1] == "s" and "c" in x["sols"]
    assert x["montee_m"] == 120 and x["distance_km"] == pytest.approx(9.42, abs=.02)
    assert len(x["profil"]) == B.PROFIL and max(x["profil"]) == pytest.approx(320, abs=2)
    assert x["points"][0] == [pytest.approx(LAT, abs=1e-4), pytest.approx(LON, abs=1e-4)]


@pytest.mark.parametrize("v", [None, [], {}, {"features": []}, {"features": [{}]}, {"features": [{"geometry": {"coordinates": [[1, 2]]}, "properties": {}}]},
                               {"features": [{"geometry": {"coordinates": [["a", 2], [1, 2]]}, "properties": {"track-length": "x"}}]}])
def test_analyse_illisible(v):
    assert B.analyser(v) is None


def test_sans_relief_la_montee_ne_se_sait_pas():
    x = rond(3000, 0)
    for c in x["features"][0]["geometry"]["coordinates"]:
        del c[2]
    b = B.analyser(x)
    assert b["montee_m"] is None and set(b["profil"]) == {None}
    assert B.note(b, 9.42, 500, "tous") < 1


def test_un_grand_trace_est_reduit_sans_perdre_les_sols():
    x = B.analyser(rond(9000, 0, n=5000))
    assert len(x["points"]) <= B.POINTS_MAX and len(x["sols"]) == len(x["points"])


def test_le_nom_dit_la_direction():
    assert B.nom(B.analyser(rond(3000, 180))) == "Par le sud"
    assert B.nom(B.analyser(rond(3000, 90))) == "Par l'est"
    assert B.nom(B.analyser(rond(3000, 270))) == "Par l'ouest"
    assert B.nom(B.analyser(rond(3000, 45))) == "Par le nord-est"


def test_aller_retour_compte():
    x = rond(3000, 0)
    c = x["features"][0]["geometry"]["coordinates"]
    x["features"][0]["geometry"]["coordinates"] = c[:31] + c[:30][::-1]
    assert B.analyser(x)["repasse"] == pytest.approx(.5, abs=.02)
    assert B.analyser(rond(3000, 0))["repasse"] < .1


def test_note_prefere_la_montee_voulue_et_le_terrain():
    plat, haut = B.analyser(rond(3000, 0, 20)), B.analyser(rond(3000, 0, 600))
    assert B.note(haut, 9.42, 600, "tous") < B.note(plat, 9.42, 600, "tous")
    assert B.note(plat, 9.42, 0, "tous") < B.note(haut, 9.42, 0, "tous")
    assert B.note(plat, 9.42, None, "tous") == pytest.approx(B.note(haut, 9.42, None, "tous"))
    dur = B.analyser(rond(3000, 0, 20, "highway=residential surface=asphalt"))
    assert B.note(dur, 9.42, None, "goudron") < B.note(plat, 9.42, None, "goudron")
    assert B.note(plat, 9.42, None, "chemins") < B.note(dur, 9.42, None, "chemins")


# --- le service ---

def _geo(data_dir, monkeypatch, local=LOCAL):
    from igor_geo.core import Geo
    monkeypatch.setenv("BROUTER_LOCAL", local)
    return Geo(data_dir)


def _get(g, query=None, level="carte"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/boucles", params={"lat": "45.0", "lon": "5.0", "km": "10", **(query or {})}, headers=H(level, who="device:t|telephone"))
            return r.status, await r.json()
        finally:
            await c.close()
    return run(go())


def faux_brouter(facteur=1.0, pente=lambda cap: 0.0):
    def rep(m, u, kw):
        p = kw["params"]
        cap = int(p["direction"])
        return FakeResponse(200, rond(float(p["roundTripDistance"]) * facteur, cap, pente(cap)))
    return rep


def test_trois_boucles_a_la_bonne_distance_dans_trois_directions(data_dir, monkeypatch):
    g = _geo(data_dir, monkeypatch)
    net = install(g, faux_brouter(1.3))
    status, b = _get(g, {"terrain": "chemins", "sport": "trail"})
    assert status == 200 and b["ok"] and len(b["boucles"]) == 3
    assert all(abs(x["distance_km"] - 10) < .5 for x in b["boucles"])
    assert len({x["nom"] for x in b["boucles"]}) == 3 and len({x["id"] for x in b["boucles"]}) == 3
    assert all(x["temps_min"] == 80 or abs(x["temps_min"] - 80) < 5 for x in b["boucles"])  # 8 min/km par défaut
    assert b["credits"] == ["© OpenStreetMap (ODbL)"]
    assert all(c[1] == LOCAL + "/brouter" for c in net.calls)
    p = net.calls[0][2]["params"]
    assert p["profile"] == "igor-pied" and p["engineMode"] == "4" and p["profile:terrain"] == "2"
    assert "repasse" not in b["boucles"][0]


def test_la_montee_voulue_choisit_les_directions(data_dir, monkeypatch):
    g = _geo(data_dir, monkeypatch)
    install(g, faux_brouter(pente=lambda cap: 500 if 60 < cap < 200 else 10))
    _s, b = _get(g, {"montee": "500"})
    assert all(x["montee_m"] == 500 for x in b["boucles"][:2])


def test_d_autres_boucles_dans_d_autres_directions(data_dir, monkeypatch):
    g = _geo(data_dir, monkeypatch)
    net = install(g, faux_brouter())
    _get(g)
    caps = {c[2]["params"]["direction"] for c in net.calls}
    net.calls.clear()
    _get(g, {"tour": "1"})
    assert net.calls and not caps & {c[2]["params"]["direction"] for c in net.calls}


def test_la_meme_question_n_est_pas_recalculee(data_dir, monkeypatch):
    g = _geo(data_dir, monkeypatch)
    net = install(g, faux_brouter())
    a = _get(g)
    n = len(net.calls)
    assert _get(g) == a and len(net.calls) == n


@pytest.mark.parametrize("q", [{"lat": "95"}, {"km": "0"}, {"km": "51"}, {"km": "nan"}, {"montee": "-1"}, {"montee": "9000"}, {"terrain": "lave"},
                               {"sport": "ski"}, {"tour": "99"}, {"lat": ""}, {"km": ""}])
def test_mauvaises_questions(data_dir, monkeypatch, q):
    assert _get(_geo(data_dir, monkeypatch), q)[0] == 400


def test_sans_brouter_le_dit(data_dir, monkeypatch):
    status, b = _get(_geo(data_dir, monkeypatch, ""))
    assert status == 503 and b == {"ok": False, "error": "parcours pas encore installés"}


def test_brouter_injoignable_le_dit(data_dir, monkeypatch):
    g = _geo(data_dir, monkeypatch)
    install(g, lambda m, u, kw: FakeResponse(500, "x"))
    status, b = _get(g)
    assert status == 502 and b["ok"] is False


def test_nulle_part_ou_passer(data_dir, monkeypatch):
    g = _geo(data_dir, monkeypatch)
    install(g, lambda m, u, kw: FakeResponse(400, "from-position not mapped in existing datafile"))
    status, b = _get(g)
    assert status == 200 and b["boucles"] == []


def test_un_brouter_lent_rend_ce_qui_est_pret(data_dir, monkeypatch):
    import asyncio
    import time
    from igor_geo.areas import boucles as A

    class Lente(FakeResponse):
        async def __aenter__(self):
            await asyncio.sleep(30)

    monkeypatch.setattr(A, "ESSAIS_S", .1)
    monkeypatch.setattr(A, "TOTAL_S", .2)
    monkeypatch.setattr(A, "LIMITE_S", .4)
    g = _geo(data_dir, monkeypatch)
    vite = faux_brouter()
    install(g, lambda m, u, kw: vite(m, u, kw) if kw["params"]["direction"] in ("0", "180") else Lente())
    t = time.monotonic()
    status, b = _get(g)
    assert time.monotonic() - t < 3
    assert status == 200 and {x["nom"] for x in b["boucles"]} == {"Par le nord", "Par le sud"}


@pytest.mark.parametrize("v,ok", [("http://brouter:17777", True), ("http://10.0.0.5:17777/", True), ("http://exemple.fr:17777", False),
                                  ("http://localhost:17777", False), ("http://u:p@10.0.0.5", False), ("http://10.0.0.5/autre", False), ("http://203.0.113.9", False)])
def test_adresse_de_brouter(monkeypatch, v, ok):
    from igor_geo.areas import relais
    monkeypatch.setenv("BROUTER_LOCAL", v)
    assert (relais.brouter_local() is not None) is ok
    assert relais.allowed(v.rstrip("/") + "/brouter") is ok
    assert relais.allowed(v.rstrip("/") + "/brouter/profile") is False


def test_un_invite_a_son_plafond():
    from igor_geo import app
    assert "/geo/boucles" in app.PAID_ROUTES

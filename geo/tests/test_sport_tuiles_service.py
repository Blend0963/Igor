"""Les tuiles d'Igor Sport fabriquées chaque nuit (conception du 20 décembre 2026, croquis 156) : fabrication par un
faux Overpass de la maison et un faux tippecanoe, tuiles servies, état, parcours proches. Sans réseau."""
from __future__ import annotations

import asyncio
import gzip
import json
import os
import sqlite3

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install
from igor_geo.areas import sport_tuiles as T

LOCAL = "http://10.0.0.5:12345/api/interpreter"
DEUX_CASES = (45.0, 5.5, 45.5, 6.5)  # deux cases de 0,5°


def way(points):
    return {"type": "way", "ref": 1, "role": "", "geometry": [{"lat": a, "lon": b} for a, b in points]}


def rel(rid, lat, lon, route="hiking", nom="Boucle"):
    pts = [(lat, lon), (lat + 0.01, lon), (lat + 0.01, lon + 0.01), (lat, lon)]
    return {"type": "relation", "id": rid, "tags": {"type": "route", "route": route, "name": nom},
            "members": [way(pts)]}


class Overpass:
    """Le faux Overpass de la maison : la base, puis les relations selon la case demandée."""

    def __init__(self, base="2026-12-20T00:00:00Z"):
        self.base = base
        self.panne = False
        self.cases = 0

    def __call__(self, method, url, kw):
        assert url == LOCAL
        q = kw["data"]["data"]
        if "relation" not in q:
            return FakeResponse(200, {"osm3s": {"timestamp_osm_base": self.base}, "elements": []})
        self.cases += 1
        if self.panne and self.cases == 2:
            return FakeResponse(504, "<html>délai</html>")
        if "6.0000" in q.split("(")[-1].split(",")[1]:  # la case de l'est
            return FakeResponse(200, {"elements": [rel(2, 45.2, 6.2, "mtb"), rel(3, 45.1, 5.99, "running")]})
        return FakeResponse(200, {"elements": [rel(1, 45.2, 5.7), rel(3, 45.1, 5.99, "running")]})


def mbtiles(chemin, z=12, x=2100, y=1480):
    db = sqlite3.connect(chemin)
    db.execute("CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)")
    db.execute("INSERT INTO tiles VALUES (?,?,?,?)", (z, x, (1 << z) - 1 - y, gzip.compress(b"tuile")))
    db.commit()
    db.close()


class Faux:
    """Le faux `lancer` : écrit le fichier `-o` de chaque commande (un vrai petit MBTiles pour tile-join)."""

    def __init__(self, code=0):
        self.appels = 0
        self.code = code

    async def __call__(self, *cmd, **kw):
        self.appels += 1
        sortie = cmd[cmd.index("-o") + 1]
        if os.path.exists(sortie):
            os.unlink(sortie)
        if cmd[0] == "tile-join":
            mbtiles(sortie)
        else:
            open(sortie, "wb").close()
        code = self.code

        class Proc:
            returncode = code

            async def communicate(self):
                return b"", b""

            async def wait(self):
                return code
        return Proc()


@pytest.fixture
def geo(data_dir, monkeypatch):
    from igor_geo.core import Geo
    monkeypatch.setattr(T, "BOITE", DEUX_CASES)
    monkeypatch.setattr(T, "PAUSE_S", 0)
    return Geo(data_dir)


def get(g, path, level="carte"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get(path, headers=H(level))
            body = await r.read()
            return r.status, dict(r.headers), body
        finally:
            await c.close()
    return run(go())


def test_sans_overpass_local_rien_n_est_fabrique(geo, monkeypatch):
    monkeypatch.delenv("OVERPASS_LOCAL", raising=False)
    net = install(geo, lambda m, u, kw: FakeResponse(200, {}))
    e = run(T.fabriquer(geo, lancer=Faux()))
    assert e["fabrique"] is None and net.calls == []
    s, _h, b = get(geo, "/geo/sport/tuiles/etat")
    assert s == 200 and json.loads(b)["tuiles"] is False


def test_fabrication_puis_tuile(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    install(geo, Overpass())
    faux = Faux()
    e = run(T.fabriquer(geo, lancer=faux))
    assert e["parcours"] == 3 and e["erreur"] is None and e["base_osm"] == "2026-12-20T00:00:00Z" and faux.appels == 3
    dossier = geo.data_dir / "sport"
    lignes = (dossier / "departs.geojsonl").read_text(encoding="utf-8").splitlines()
    assert sorted(json.loads(l)["properties"]["id"] for l in lignes) == ["osm-r1", "osm-r2", "osm-r3"]
    s, h, b = get(geo, "/geo/sport/tuiles/12/2100/1480.pbf")
    assert s == 200 and h["Content-Encoding"] == "gzip" and h["Content-Type"] == "application/x-protobuf"
    assert "max-age=86400" in h["Cache-Control"] and b == b"tuile"  # le client d'essai décompresse
    s, _h, b = get(geo, "/geo/sport/tuiles/etat")
    d = json.loads(b)
    assert d["ok"] and d["tuiles"] and d["parcours"] == 3 and d["pays"] == ["france"]


def test_tuile_absente_204(geo):
    assert get(geo, "/geo/sport/tuiles/3/0/0.pbf")[0] == 204  # pas encore de fichier


@pytest.mark.parametrize("chemin", ["/geo/sport/tuiles/15/0/0.pbf", "/geo/sport/tuiles/2/4/0.pbf",
                                    "/geo/sport/tuiles/2/0/-1.pbf", "/geo/sport/tuiles/a/0/0.pbf"])
def test_tuile_hors_bornes_400(geo, chemin):
    assert get(geo, chemin)[0] == 400


def test_case_en_panne_garde_l_ancienne(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    op = Overpass()
    install(geo, op)
    run(T.fabriquer(geo, lancer=Faux()))
    tuiles = geo.data_dir / "sport" / "sport.mbtiles"
    avant = tuiles.stat().st_mtime_ns
    op.base, op.panne, op.cases = "2026-12-21T00:00:00Z", True, 0
    faux = Faux()
    e = run(T.fabriquer(geo, lancer=faux))
    assert e["erreur"] and e["parcours"] == 3 and e["base_osm"] == "2026-12-20T00:00:00Z" and faux.appels == 0
    assert tuiles.stat().st_mtime_ns == avant


def test_commande_en_echec_garde_l_ancienne(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    op = Overpass()
    install(geo, op)
    run(T.fabriquer(geo, lancer=Faux()))
    op.base = "2026-12-21T00:00:00Z"
    e = run(T.fabriquer(geo, lancer=Faux(code=1)))
    assert e["erreur"] and e["base_osm"] == "2026-12-20T00:00:00Z"
    assert get(geo, "/geo/sport/tuiles/12/2100/1480.pbf")[0] == 200


def test_base_inchangee_pas_de_refabrication(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    install(geo, Overpass())
    faux = Faux()
    run(T.fabriquer(geo, lancer=faux))
    run(T.fabriquer(geo, lancer=faux))
    assert faux.appels == 3


def test_base_illisible_rien_ne_change(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    install(geo, lambda m, u, kw: FakeResponse(200, "<html>erreur</html>"))
    e = run(T.fabriquer(geo, lancer=Faux()))
    assert e["fabrique"] is None and e["erreur"]


def test_proches_niveau_site_seulement(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    install(geo, Overpass())
    run(T.fabriquer(geo, lancer=Faux()))
    assert get(geo, "/geo/sport/proches?lat=45.2&lon=5.7", level="carte")[0] == 403
    s, _h, b = get(geo, "/geo/sport/proches?lat=45.2&lon=5.7", level="site")
    d = json.loads(b)
    assert s == 200 and [p["id"] for p in d["parcours"]] == ["osm-r1"]
    assert d["parcours"][0]["d"] == "rando" and len(d["parcours"][0]["points"]) >= 2
    assert get(geo, "/geo/sport/proches?lat=45.2&lon=5.7&rayon_km=9", level="site")[0] == 400


def test_proches_sans_index_liste_vide(geo):
    s, _h, b = get(geo, "/geo/sport/proches?lat=45.2&lon=5.7", level="site")
    assert s == 200 and json.loads(b)["parcours"] == []


def test_fabriquer_par_l_appel_niveau_tout(geo, monkeypatch):
    monkeypatch.delenv("OVERPASS_LOCAL", raising=False)

    async def go(level):
        c = await client_for(geo)
        try:
            r = await c.post("/geo/call/sport_tuiles_fabriquer", json={}, headers=H(level))
            return r.status
        finally:
            await c.close()
    assert run(go("carte")) == 403
    assert run(go("tout")) == 200


def test_l_appel_lance_en_fond_et_repond_tout_de_suite(geo, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", LOCAL)
    install(geo, Overpass())

    async def go():
        lent = asyncio.Event()

        async def fab(g, **kw):
            await lent.wait()
            return T.lire_etat(g)
        monkeypatch.setattr(T, "fabriquer", fab)
        c = await client_for(geo)
        try:
            r1 = await (await c.post("/geo/call/sport_tuiles_fabriquer", json={}, headers=H("tout"))).json()
            r2 = await (await c.post("/geo/call/sport_tuiles_fabriquer", json={}, headers=H("tout"))).json()
            lent.set()
            await asyncio.sleep(0)
            return r1, r2
        finally:
            await c.close()
    r1, r2 = run(go())
    assert r1["lancee"] is True and r2["lancee"] is False and r2["enCours"] is True

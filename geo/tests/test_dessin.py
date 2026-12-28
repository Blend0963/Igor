"""Le dessin d'un quartier pour la fenêtre du PC : le décodage des tuiles (borné), le dessin en mètres, la route."""
from __future__ import annotations

import gzip
import json
import struct
import time

import pytest

from conftest import H, client_for, run
from fakes import FakeResp, FakeSession, ranged
from igor_geo import dessin as D

LAT, LON = 47.9, 1.9


def _v(n):
    r = bytearray()
    while n > 127:
        r.append(n & 127 | 128)
        n >>= 7
    r.append(n)
    return bytes(r)


def _c(n, data):
    return _v(n << 3 | 2) + _v(len(data)) + data


def _zz(n):
    return n << 1 if n >= 0 else (-n << 1) - 1


def _geom(traces, ferme):
    g, x, y = [], 0, 0
    for t in traces:
        g += [9, _zz(t[0][0] - x), _zz(t[0][1] - y), (len(t) - 1) << 3 | 2]
        x, y = t[0]
        for a, b in t[1:]:
            g += [_zz(a - x), _zz(b - y)]
            x, y = a, b
        if ferme:
            g.append(15)
    return b"".join(_v(n) for n in g)


def tuile(couches):
    """couches : {nom: [(type, propriétés en texte, traces)]}"""
    r = b""
    for nom, objets in couches.items():
        cles, valeurs, corps = [], [], b""
        for sorte, p, traces in objets:
            marques = b""
            for k, v in p.items():
                cles.append(k), valeurs.append(v)
                marques += _v(len(cles) - 1) + _v(len(valeurs) - 1)
            corps += _c(2, _c(2, marques) + _v(3 << 3) + _v(sorte) + _c(4, _geom(traces, sorte == 3)))
        r += _c(3, _c(1, nom.encode()) + corps + b"".join(_c(3, k.encode()) for k in cles) + b"".join(_c(4, _c(1, v.encode())) for v in valeurs) + _v(5 << 3) + _v(4096) + _v(15 << 3) + _v(2))
    return r


def _ici():
    """Le point en unités de sa tuile."""
    px, py, m = D._place(LAT, LON)
    return (int(px), int(py)), round((px % 1) * 4096), round((py % 1) * 4096), m / 4096


def _exemple():
    xy, x, y, m = _ici()
    k = lambda metres: round(metres / m)          # noqa: E731
    carre = lambda a, b, c: [(x + k(a), y + k(b)), (x + k(a + c), y + k(b)), (x + k(a + c), y + k(b + c)), (x + k(a), y + k(b + c))]   # noqa: E731
    return xy, tuile({
        "roads": [(2, {"kind": "minor_road", "name": "Rue \u202eInventée\n"}, [[(x - k(50), y), (x + k(50), y)]]),
                  (2, {"kind": "path", "name": "Sentier"}, [[(x, y), (x, y + k(30))]]),
                  (2, {"kind": "ferry"}, [[(x, y), (x + k(9), y)]])],
        "buildings": [(3, {"kind": "building"}, [carre(10, 10, 20), carre(15, 15, 5)])],
        "landuse": [(3, {"kind": "park"}, [carre(-40, 10, 20)]), (3, {"kind": "industrial"}, [carre(-40, 10, 20)])],
        "water": [(3, {"kind": "lake"}, [carre(-40, -40, 20)]), (1, {"kind": "ocean"}, [[(x, y)]])],
        "places": [(1, {"name": "Secret"}, [[(x, y)]])],
    })


def test_le_dessin_est_en_metres_autour_du_point_et_ne_dit_pas_ou_l_on_est():
    xy, t = _exemple()
    d = D.dessiner(LAT, LON, 200, {xy: gzip.compress(t)})
    assert set(d) == {"rayon", "eau", "vert", "bati", "routes"}
    assert [(r["c"], r.get("n")) for r in d["routes"]] == [(2, "Rue Inventée"), (3, None)]
    assert d["routes"][0]["p"] == pytest.approx([-50, 0, 50, 0], abs=1)
    assert len(d["bati"]) == 1 and len(d["bati"][0]) == 2 and d["bati"][0][0] == pytest.approx([10, 10, 30, 10, 30, 30, 10, 30], abs=1)
    assert len(d["vert"]) == 1 and len(d["eau"]) == 1
    assert "47.9" not in json.dumps(d) and "Secret" not in json.dumps(d)


def test_ce_qui_est_hors_du_cadre_n_est_pas_rendu_et_le_nombre_de_points_est_borne(monkeypatch):
    xy, t = _exemple()
    assert D.dessiner(LAT + 0.002, LON, 60, {xy: t})["bati"] == []
    monkeypatch.setattr(D, "POINTS_MAX", 5)
    d = D.dessiner(LAT, LON, 200, {xy: t})
    assert len(d["routes"]) == 2 and d["bati"] == []          # les rues d'abord


def test_une_tuile_abimee_ou_une_bombe_est_refusee():
    xy, t = _exemple()
    for k in range(1, len(t), 7):                              # coupée n'importe où : une erreur nette, ou moins d'objets
        try:
            D.dessiner(LAT, LON, 200, {xy: t[:k]})
        except ValueError:
            pass
    for faux in (b"\xff" * 50, b"\x1f\x8bnon", gzip.compress(b"\0" * (D.TUILE_MAX + 2)), _c(3, _c(1, b"roads") + _c(2, _c(4, _v((1 << 29) << 3 | 2))))):
        with pytest.raises(ValueError):
            D.dessiner(LAT, LON, 200, {xy: faux})


def test_une_tuile_compressee_abimee_leve_toujours_la_meme_erreur():
    xy, t = _exemple()
    bon = gzip.compress(t)
    for k in range(10, len(bon)):
        for bit in (1, 16, 128):
            mal = bon[:k] + bytes([bon[k] ^ bit]) + bon[k + 1:]
            try:
                D.dessiner(LAT, LON, 200, {xy: mal})
            except ValueError:
                pass


def test_une_petite_tuile_piegee_ne_coute_pas_cher():
    """Une longue valeur citée des milliers de fois : lue une seule fois. Et trop de nombres : refusée."""
    longue = _c(4, _c(1, b"a" * 2_000_000))
    objet = _c(2, _c(2, b"\0\0" * 4000) + _c(4, _v(9) + b"\0\0"))
    piege = gzip.compress(_c(3, _c(1, b"roads") + _c(3, b"kind") + longue + objet))
    debut = time.monotonic()
    assert list(D.lire_tuile(piege, {"roads"})) and time.monotonic() - debut < 0.5
    with pytest.raises(ValueError):
        list(D.lire_tuile(_c(3, _c(1, b"roads") + _c(2, _c(2, b"\0" * (D.LUS_MAX + 1)))), {"roads"}))


def test_un_sommaire_piege_est_refuse():
    import fallback as F
    from igor_geo.areas.dessin import _sommaire
    e = [(5, 0, 10, 1), (9, 10, 3, 2)]
    assert _sommaire(gzip.compress(F.write_directory(e)), 2) == e == _sommaire(F.write_directory(e), 1)
    for faux in (gzip.compress(b"\0" * (D.TUILE_MAX + 9)), gzip.compress(_v(1 << 40)), gzip.compress(F.write_directory(e))[:-9]):
        with pytest.raises((ValueError, IndexError)):
            _sommaire(faux, 2)


def _geo(data_dir, handler):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    g.http = FakeSession(handler)
    return g


def _planete(tuiles):
    import fallback as F
    entrees, data = [], b""
    for (x, y), t in sorted(tuiles.items(), key=lambda e: F.tile_id(D.ZOOM, *e[0])):
        entrees.append((F.tile_id(D.ZOOM, x, y), len(data), len(t), 1))
        data += t
    feuille = F.write_directory(entrees)
    racine = F.write_directory([(entrees[0][0], 0, len(feuille), 0)])
    tete = b"PMTiles" + bytes([3]) + struct.pack("<11Q", 127, len(racine), 0, 0, 127 + len(racine), len(feuille), 127 + len(racine) + len(feuille), len(data), 1, 1, 1) + bytes([1, 1, 2, 1, 0, 15])
    return tete + b"\0" * (127 - len(tete)) + racine + feuille + data


def test_la_route_lit_les_seules_tuiles_utiles_puis_les_garde(data_dir):
    import fallback as F
    planete = _planete({xy: gzip.compress(_exemple()[1]) for xy in D.tuiles(LAT, LON, 200)})
    demandes = []

    def h(url, kw):
        demandes.append(url)
        if url == F.BUILDS_URL:
            return FakeResp(200, json.dumps([{"key": "20261201.pmtiles"}]))
        return ranged(planete, kw)

    async def go():
        c = await client_for(_geo(data_dir, h))
        try:
            corps = {"lat": LAT, "lon": LON, "rayon": 200}
            for niveau in ("tout", "carte"):
                assert (await c.post("/geo/internal/dessin", json=corps, headers=H(niveau))).status == 403
            r = await c.post("/geo/internal/dessin", json=corps, headers=H("site"))
            assert r.status == 200 and (await r.json())["dessin"]["routes"]
            n = len(demandes)
            assert n and (await c.post("/geo/internal/dessin", json=corps, headers=H("site"))).status == 200
            assert len(demandes) == n                           # la seconde fois : rien n'est redemandé
            for faux in ({}, {**corps, "x": 1}, {**corps, "lat": "a"}, {**corps, "lat": True}, {**corps, "rayon": 5}, {**corps, "rayon": 99999}, []):
                assert (await c.post("/geo/internal/dessin", json=faux, headers=H("site"))).status == 400, faux
        finally:
            await c.close()
    run(go())


def test_une_tuile_abimee_n_est_pas_gardee(data_dir):
    import fallback as F
    bonne = gzip.compress(_exemple()[1])
    etat = {"planete": _planete({xy: bonne[:12] + bytes([bonne[12] ^ 255]) + bonne[13:] for xy in D.tuiles(LAT, LON, 200)})}

    async def go():
        c = await client_for(_geo(data_dir, lambda url, kw: FakeResp(200, '[{"key":"a.pmtiles"}]') if url == F.BUILDS_URL else ranged(etat["planete"], kw)))
        try:
            corps = {"lat": LAT, "lon": LON, "rayon": 200}
            assert (await c.post("/geo/internal/dessin", json=corps, headers=H("site"))).status == 502
            etat["planete"] = _planete({xy: bonne for xy in D.tuiles(LAT, LON, 200)})
            assert (await c.post("/geo/internal/dessin", json=corps, headers=H("site"))).status == 200
        finally:
            await c.close()
    run(go())


def test_source_injoignable_ou_fausse(data_dir):
    for reponse in (FakeResp(500, ""), FakeResp(200, "[]"), FakeResp(200, '[{"key":"a.pmtiles"}]')):
        async def go():
            c = await client_for(_geo(data_dir, lambda url, kw: reponse))
            try:
                assert (await c.post("/geo/internal/dessin", json={"lat": LAT, "lon": LON, "rayon": 200}, headers=H("site"))).status == 503
            finally:
                await c.close()
        run(go())

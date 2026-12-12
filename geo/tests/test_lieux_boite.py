"""Les lieux d'un genre dans une boîte (`GET /geo/places/box`) : Overpass simulé, garde-fous,
forme de la réponse, cache, secours TomTom ; et la bibliothèque vide dite par places/near."""
from __future__ import annotations

import asyncio
import json
import re

from conftest import H, client_for, run
from fake_net import FakeResponse, install

# Une petite boîte à Lyon (s, o, n, e) : environ 2,2 km de diagonale.
BOX = "45.755,4.825,45.770,4.845"


def _pharmacies():
    return {"elements": [
        {"type": "node", "id": 11, "lat": 45.7641, "lon": 4.8357,
         "tags": {"amenity": "pharmacy", "name": "Grande Pharmacie de la Place des Terreaux et du Rhône",
                  "opening_hours": "Mo-Sa 08:30-19:30", "phone": "+33 4 00 00 00 00", "website": "https://exemple.invalid",
                  "addr:housenumber": "3", "addr:street": "Place des Terreaux", "addr:postcode": "69001", "addr:city": "Lyon"}},
        {"type": "way", "id": 22, "center": {"lat": 45.7600, "lon": 4.8300},
         "tags": {"shop": "chemist", "name": "Droguerie du Centre"}},
        {"type": "node", "id": 33, "lat": 45.9, "lon": 4.9, "tags": {"amenity": "pharmacy", "name": "Hors de la boîte"}},
        {"type": "node", "id": 44, "lat": 45.7620, "lon": 4.8340, "tags": {"amenity": "cafe", "name": "Pas demandé"}},
        {"type": "node", "id": 55, "lat": 45.7622, "lon": 4.8342, "tags": {"amenity": "pharmacy"}},
    ]}


def _query_of(kw) -> str:
    return kw["data"]["data"]


def _box(c, q, level="carte"):
    async def go():
        r = await c.get("/geo/places/box?" + q, headers=H(level))
        return r.status, await r.json()
    return go()


def test_box_returns_full_names_hours_address_sorted_by_distance(data_dir):
    import places as P
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, _pharmacies()))

    async def go():
        c = await client_for(g)
        try:
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy,chemist&n=60")
            assert st == 200 and b["ok"] is True and b["source"] == "overpass"
            assert b["sortes"] == ["pharmacy", "chemist"] and b["ignored"] == [] and b["reduced"] is False
            names = [p["name"] for p in b["places"]]
            # Hors de la boîte et le café ne viennent pas ; la pharmacie sans nom vient (nom vide).
            assert "Hors de la boîte" not in names and "Pas demandé" not in names
            assert "Grande Pharmacie de la Place des Terreaux et du Rhône" in names  # nom complet, jamais tronqué à 18
            assert len(b["places"]) == 3 and b["total"] == 3 and b["truncated"] is False
            ds = [p["d"] for p in b["places"]]
            assert ds == sorted(ds)
            grande = next(p for p in b["places"] if p["id"] == "n11")
            assert grande["class"] == "pharmacy" and grande["subclass"] == "pharmacy"
            assert grande["lat"] == 45.7641 and grande["lon"] == 4.8357
            assert grande["opening_hours"] == "Mo-Sa 08:30-19:30" and grande["phone"].startswith("+33")
            assert grande["website"] == "https://exemple.invalid"
            assert grande["address"] == "3 Place des Terreaux, 69001 Lyon"
            assert isinstance(grande["rank"], int)
            droguerie = next(p for p in b["places"] if p["id"] == "w22")
            assert droguerie["subclass"] == "chemist" and droguerie["lat"] == 45.76  # le centre d'une voie
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 1
    m, u, kw = net.calls[0]
    assert m == "POST" and u in P.OVERPASS and kw["allow_redirects"] is False
    q = _query_of(kw)
    assert '"amenity"~"^(pharmacy)$"' in q and '"shop"~"^(chemist)$"' in q
    assert "out tags center" in q and "[timeout:" in q
    assert "(45.75,4.82,45.77,4.85)" in q  # la boîte arrondie vers l'extérieur (0,01°), dans l'ordre d'Overpass


def test_box_bad_bbox_is_400(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))

    async def go():
        c = await client_for(g)
        try:
            for bb in ("", "1,2,3", "a,b,c,d", "45,4,44,5", "45,5,46,4", "45,4,45,5", "-91,4,45,5", "45,4,91,5",
                       "45,-181,46,5", "45,4,46,181", "nan,4,46,5", "45,4,inf,5", "1,2,3,4,5"):
                st, b = await _box(c, f"bbox={bb}&s=pharmacy")
                assert st == 400, bb
                assert b["ok"] is False and b["error"], bb
        finally:
            await c.close()
    run(go())
    assert net.calls == []  # jamais demandé à Overpass


def test_box_sortes_are_a_closed_list(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))

    async def go():
        c = await client_for(g)
        try:
            # Rien de connu : 400, rien n'est demandé.
            for s in ("", "pharmacie", 'pharmacy"];node(1);out;', "pharmacy)$\"](1,1,2,2);", "PHARMACY"):
                st, b = await _box(c, f"bbox={BOX}&s={s}")
                assert st == 400, s
                assert b["ok"] is False
            assert net.calls == []
            # Un mélange : les inconnues sont ignorées et dites, jamais mises dans la requête.
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy,evil%22%5D;out;,chemist")
            assert st == 200 and b["sortes"] == ["pharmacy", "chemist"] and b["ignored"] == ['evil"];out;']
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 1
    q = _query_of(net.calls[0][2])
    assert "evil" not in q and "out;" not in q.replace("out tags center", "")


def test_box_too_big_is_reduced_around_its_centre(data_dir):
    from igor_geo.areas import lieux_boite as LB
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": [
        {"type": "node", "id": 1, "lat": 46.0, "lon": 5.0, "tags": {"amenity": "pharmacy", "name": "Au centre"}},
        {"type": "node", "id": 2, "lat": 45.2, "lon": 4.2, "tags": {"amenity": "pharmacy", "name": "Trop loin"}}]}))

    async def go():
        c = await client_for(g)
        try:
            st, b = await _box(c, "bbox=45,4,47,6&s=pharmacy")  # ~270 km de diagonale
            assert st == 200 and b["reduced"] is True
            s, w, n, e = b["bbox"]
            assert s < 46.0 < n and w < 5.0 < e  # autour du centre
            assert LB.diag_km((s, w, n, e)) <= LB.MAX_DIAG_KM + 0.01
            assert [p["name"] for p in b["places"]] == ["Au centre"]
        finally:
            await c.close()
    run(go())
    q = _query_of(net.calls[0][2])
    s, w, n, e = (float(v) for v in re.findall(r"\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)", q)[-1])
    assert LB.diag_km((s, w, n, e)) < LB.MAX_DIAG_KM + 3  # réduite avant d'être demandée (plus l'arrondi)


def test_box_n_is_bounded(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    many = {"elements": [{"type": "node", "id": i, "lat": 45.756 + (i % 100) * 0.0001, "lon": 4.826 + (i // 100) * 0.0001,
                          "tags": {"amenity": "pharmacy", "name": f"P{i}"}} for i in range(300)]}
    install(g, lambda m, u, kw: FakeResponse(200, many))

    async def go():
        c = await client_for(g)
        try:
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy&n=5000")
            assert st == 200 and len(b["places"]) == 200 and b["total"] == 300 and b["truncated"] is True
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy&n=0")
            assert st == 200 and len(b["places"]) == 1
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy")
            assert st == 200 and len(b["places"]) == 60  # 60 par défaut
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy&n=abc")
            assert st == 400
        finally:
            await c.close()
    run(go())


def test_box_is_cached_by_rounded_box(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, _pharmacies()))

    async def go():
        c = await client_for(g)
        try:
            assert (await _box(c, f"bbox={BOX}&s=pharmacy,chemist"))[0] == 200
            # Presque la même boîte, sortes dans l'autre ordre : le cache sert.
            st, b = await _box(c, "bbox=45.7551,4.8251,45.7699,4.8449&s=chemist,pharmacy&n=2")
            assert st == 200 and len(b["places"]) == 2
            # Une autre sorte : une nouvelle demande.
            assert (await _box(c, f"bbox={BOX}&s=bakery"))[0] == 200
        finally:
            await c.close()
    run(go())
    assert len(net.calls) == 2


def test_box_overpass_down_is_502_and_not_cached(data_dir):
    import places as P
    from igor_geo.core import Geo
    (data_dir / "geo.env").write_text((data_dir / "geo.env").read_text().replace("traffic_key=TT\n", ""), encoding="utf-8")
    g = Geo(data_dir)
    answers = {"n": 0}

    def answer(m, u, kw):
        answers["n"] += 1
        if answers["n"] == 1:
            return FakeResponse(429, b"busy")
        if answers["n"] == 2:
            return FakeResponse(200, {"remark": "runtime error: Query timed out", "elements": []})
        if answers["n"] == 3:
            raise asyncio.TimeoutError()
        return FakeResponse(200, _pharmacies())
    net = install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy")
            assert st == 502 and b["ok"] is False and b["places"] == []
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy")  # la panne n'est pas gardée
            assert st == 200 and b["places"]
        finally:
            await c.close()
    run(go())
    assert [u for _, u, _ in net.calls[:3]] == list(P.OVERPASS)  # miroir après miroir


class _JsonResponse(FakeResponse):
    def __init__(self, status, body):
        super().__init__(status, body)
        self._body = body

    async def json(self, content_type=None):
        return self._body

    async def text(self):
        return json.dumps(self._body)


def test_box_falls_back_on_tomtom_without_showing_the_key(data_dir):
    import places as P
    from igor_geo.core import Geo
    g = Geo(data_dir)

    def answer(m, u, kw):
        if u in P.OVERPASS:
            return FakeResponse(504, b"gateway")
        assert u.startswith("https://api.tomtom.com/search/2/categorySearch/")
        return _JsonResponse(200, {"results": [
            {"id": "abc", "position": {"lat": 45.763, "lon": 4.835},
             "poi": {"name": "Pharmacie Lafayette Bellecour et Presqu'île"}, "address": {"municipality": "Lyon"}},
            {"id": "far", "position": {"lat": 46.5, "lon": 4.835}, "poi": {"name": "Loin"}}]})
    net = install(g, answer)

    async def go():
        c = await client_for(g)
        try:
            st, b = await _box(c, f"bbox={BOX}&s=pharmacy,chemist")
            assert st == 200 and b["source"] == "tomtom"
            assert [p["name"] for p in b["places"]] == ["Pharmacie Lafayette Bellecour et Presqu'île"]
            p = b["places"][0]
            assert p["id"] == "ttabc" and p["subclass"] == "pharmacy" and p["addr:city"] == "Lyon"
            assert "TT" not in json.dumps(b)  # la clé ne sort jamais
        finally:
            await c.close()
    run(go())
    tomtom = [kw for _, u, kw in net.calls if "tomtom" in u]
    assert len(tomtom) == 1  # pharmacy et chemist : un seul genre TomTom
    assert tomtom[0]["params"]["key"] == "TT"


def test_box_level_and_budget(data_dir):
    from igor_geo import app as A
    from igor_geo.core import Geo
    g = Geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    assert "/geo/places/box" in A.PAID_ROUTES

    async def go():
        c = await client_for(g)
        try:
            assert (await c.get(f"/geo/places/box?bbox={BOX}&s=pharmacy")).status == 404  # sans le secret
            assert (await c.get(f"/geo/places/box?bbox={BOX}&s=pharmacy", headers=H("carte"))).status == 200
        finally:
            await c.close()
    run(go())


def test_box_busy_is_503_without_asking(data_dir, monkeypatch):
    from igor_geo.areas import lieux_boite as LB
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    monkeypatch.setattr(LB, "QUEUE_S", 0.05)

    async def go():
        c = await client_for(g)
        try:
            st = LB._state(g)
            for _ in range(LB.CONCURRENT):
                await st["sem"].acquire()  # deux recherches déjà en cours
            s, b = await _box(c, f"bbox={BOX}&s=pharmacy")
            assert s == 503 and b["ok"] is False and b["places"] == []
        finally:
            await c.close()
    run(go())
    assert net.calls == []


def test_query_is_built_from_the_table_only():
    from igor_geo.areas import lieux_boite as LB
    q = LB.build_query((45.0, 4.0, 45.1, 4.1), ["subway", "fuel", "beach"], 10, 2000)
    assert 'nwr["railway"="station"]["station"="subway"](45,4,45.1,4.1);' in q
    assert '"amenity"~"^(fuel)$"' in q and '"natural"~"^(beach)$"' in q
    for name, sels in LB.SORTES.items():
        assert LB.SAFE.match(name), name
        for sel in sels:
            for k, v in sel:
                assert LB.SAFE.match(k) and LB.SAFE.match(v), (name, k, v)


def test_places_near_and_status_say_when_the_library_is_empty(data_dir):
    import places as P
    from igor_geo.areas import lieux
    from igor_geo.core import Geo
    g = Geo(data_dir)

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/places/near?p=48.99,2.26&r=500", headers=H("carte"))).json()
            assert b["ok"] is True and b["places"] == [] and b["library"] == "empty"
            b = await (await c.get("/geo/places/status", headers=H("carte"))).json()
            assert b["ok"] is True and b["library"] == "empty"
            db = lieux.places_db(g)
            cell = (2.25, 48.75, 2.5, 49.0)
            db.seed([cell])
            db.store(cell, P.parse([{"type": "node", "id": 1, "lat": 48.99, "lon": 2.26, "tags": {"amenity": "cafe", "name": "C"}}]), P.now())
            b = await (await c.get("/geo/places/near?p=48.99,2.26&r=500", headers=H("carte"))).json()
            assert b["library"] == "ready" and [p["name"] for p in b["places"]] == ["C"]
            b = await (await c.get("/geo/places/status", headers=H("carte"))).json()
            assert b["library"] == "ready"
        finally:
            await c.close()
    run(go())


def test_parse_keeps_the_first_matching_sorte_and_drops_unnamed_duplicates():
    from igor_geo.areas import lieux_boite as LB
    rows = LB.parse_elements([
        {"type": "node", "id": 1, "lat": 1.0, "lon": 2.0, "tags": {"amenity": "pharmacy", "shop": "chemist", "name": "A", "name:fr": "A fr"}},
        {"type": "node", "id": 1, "lat": 1.0, "lon": 2.0, "tags": {"amenity": "pharmacy", "name": "A"}},
        {"type": "relation", "id": 2, "tags": {"amenity": "pharmacy"}},  # sans position
        "pas un élément",
    ], ["chemist", "pharmacy"])
    assert len(rows) == 1 and rows[0]["subclass"] == "chemist" and rows[0]["name_fr"] == "A fr"

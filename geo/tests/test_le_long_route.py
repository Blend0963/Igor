"""Le long du trajet, la route (`POST /geo/call/route_le_long`, croquis 157, § 4.1) : l'Overpass de la maison d'abord,
les miroirs ensuite, TomTom en dernier ; prix du ministère ; cache par tronçon ; quota par appareil ; état d'Overpass."""
from __future__ import annotations

import time

from conftest import H, client_for, run
from fake_net import FakeResponse, install

MAISON = "http://overpass/api/interpreter"
# Une route droite vers l'est, à 48,5° N : environ 59 km de 2,0° E à 2,8° E.
LIGNE = [[round(2.0 + i * 0.01, 4), 48.5] for i in range(81)]
DEPART = 1796378400000  # vendredi 4 décembre 2026, 9 h à Paris


def _overpass():
    return {"elements": [
        {"type": "node", "id": 1, "lat": 48.5005, "lon": 2.1350,
         "tags": {"amenity": "fuel", "name": "Total Access", "brand": "TotalEnergies", "opening_hours": "24/7"}},
        {"type": "node", "id": 2, "lat": 48.5010, "lon": 2.4000,
         "tags": {"shop": "bakery", "name": "Boulangerie du Pont", "opening_hours": "Mo-Su 06:00-20:00"}},
        {"type": "node", "id": 3, "lat": 48.6000, "lon": 2.2000, "tags": {"amenity": "fuel", "name": "Trop loin"}},
    ]}


class FakeCar:
    def __init__(self, along=None, stations=None):
        self.along_calls = []
        self.fuel_calls = 0
        self._along = along or {}
        self._stations = stations or []

    async def tomtom_along(self, kind, line, key):
        self.along_calls.append((kind, len(line)))
        return self._along.get(kind, [])

    async def fuel(self, lat, lon, radius):
        self.fuel_calls += 1
        return self._stations


def _geo(data_dir, monkeypatch, answer, *, maison=True, car=None, tomtom=False):
    from igor_geo.core import Geo
    if maison:
        monkeypatch.setenv("OVERPASS_LOCAL", MAISON)
    else:
        monkeypatch.delenv("OVERPASS_LOCAL", raising=False)
    g = Geo(data_dir)
    if not tomtom:
        g._env["traffic_key"] = ""  # sans clé TomTom (conftest en pose une)
    net = install(g, answer)
    g.store["car_client"] = car or FakeCar()
    return g, net


def _demande(**kw):
    d = {"v": 1, "points": LIGNE, "depart_ms": DEPART, "vitesse_kmh": 90, "genres": ["carburant", "boulangeries"]}
    d.update(kw)
    return d


def _ask(g, data, level="carte", who="device:abc|autoradio", n=1):
    async def go():
        c = await client_for(g)
        try:
            out = []
            for _ in range(n):
                r = await c.post("/geo/call/route_le_long", json=data, headers=H(level, who=who))
                out.append((r.status, await r.json(content_type=None)))
            return out
        finally:
            await c.close()
    got = run(go())
    return got if n > 1 else got[0]


def test_la_maison_repond_d_abord(data_dir, monkeypatch):
    stations = [{"id": "75001", "lat": 48.50052, "lon": 2.13505, "brand": "Total", "prices": {"gazole": 1.79, "sp95": 1.89}, "maj": "2026-12-04"}]
    g, net = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, _overpass()), car=FakeCar(stations=stations))
    st, b = _ask(g, _demande())
    assert st == 200 and b["ok"] is True
    assert b["sources"] == ["maison"] and b["degrade"] is False
    assert {u for _, u, _ in net.calls} == {MAISON}
    noms = [l["nom"] for l in b["lieux"]]
    assert noms == ["Total Access", "Boulangerie du Pont"]  # dans l'ordre de la route, le lieu à 11 km de la route laissé
    total = b["lieux"][0]
    assert total["genre"] == "carburant" and total["prix"]["gazole"] == 1.79 and total["ouvert"] is True
    assert 9000 < total["along_m"] < 11000 and total["estime"] is True and total["source"] == "osm"
    assert isinstance(b["a"], int)


def test_maison_en_panne_puis_un_miroir(data_dir, monkeypatch):
    import places as P
    g, net = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(502, "x") if u == MAISON else FakeResponse(200, _overpass()))
    st, b = _ask(g, _demande(genres=["boulangeries"]))
    assert st == 200 and [l["nom"] for l in b["lieux"]] == ["Boulangerie du Pont"]
    assert b["sources"] == ["miroir"] and b["degrade"] is True
    urls = [u for _, u, _ in net.calls]
    assert urls[0] == MAISON and any(u in P.OVERPASS for u in urls)


def test_rien_d_overpass_alors_tomtom(data_dir, monkeypatch):
    along = {"bakery": [{"id": "tt1", "name": "Paul", "brand": "Paul", "lat": 48.5004, "lon": 2.3000, "opening_hours": "", "detour_s": 240}]}
    car = FakeCar(along=along)
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(504, ""), car=car, tomtom=True)
    st, b = _ask(g, _demande(genres=["boulangeries"]))
    assert st == 200 and b["sources"] == ["tomtom"] and b["degrade"] is True
    (paul,) = b["lieux"]
    assert paul["source"] == "tomtom" and paul["detour_min"] == 4.0 and paul["estime"] is False and paul["ouvert"] is None
    assert car.along_calls and car.along_calls[0][0] == "bakery"


def test_rien_du_tout_reste_une_reponse(data_dir, monkeypatch):
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(504, ""))  # ni Overpass, ni clé TomTom
    st, b = _ask(g, _demande())
    assert st == 200 and b["ok"] is True and b["lieux"] == [] and b["sources"] == [] and b["degrade"] is True


def test_un_tronçon_garde_10_minutes(data_dir, monkeypatch):
    g, net = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, _overpass()))
    (s1, b1), (s2, b2) = _ask(g, _demande(), n=2)
    assert s1 == s2 == 200 and b1["lieux"] == b2["lieux"]
    assert len(net.calls) == 3  # trois tronçons de 25 km, une seule fois chacun


def test_la_position_coupe_ce_qui_est_derriere(data_dir, monkeypatch):
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, _overpass()))
    st, b = _ask(g, _demande(position=[2.2, 48.5]))
    assert st == 200 and [l["nom"] for l in b["lieux"]] == ["Boulangerie du Pont"]
    assert 13000 < b["lieux"][0]["along_m"] < 16000


def test_filtres_et_carburant_choisi(data_dir, monkeypatch):
    stations = [{"id": "9", "lat": 48.5003, "lon": 2.5, "brand": "Leclerc", "prices": {"sp95": 1.70}, "maj": "x"}]
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, _overpass()), car=FakeCar(stations=stations))
    st, b = _ask(g, _demande(genres=["carburant"], carburant="gazole", max=5))
    # Leclerc ne vend pas de gazole : la station du ministère ajoutée sans équivalent OSM est laissée.
    assert st == 200 and [l["nom"] for l in b["lieux"]] == ["Total Access"]
    st, b = _ask(g, _demande(genres=["carburant"], carburant="sp95"))
    assert [l["nom"] for l in b["lieux"]] == ["Total Access", "Leclerc"]


def test_demandes_refusees(data_dir, monkeypatch):
    g, net = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, _overpass()))
    for bad in (_demande(points=[[2.0, 48.5]] * 401), _demande(genres=["casinos"]), _demande(genres=[]),
                _demande(v=2), _demande(points=[[2.0, 95.0], [2.1, 48.5]]), _demande(max=61),
                _demande(q="x" * 81), _demande(inconnu=1)):
        st, _ = _ask(g, bad)
        assert st == 400, bad
    assert net.calls == []


def test_l_enseigne_ne_sort_pas_de_la_requete(data_dir, monkeypatch):
    g, net = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    st, _ = _ask(g, _demande(genres=["restos"], q='Mc"Do);out;'))
    assert st == 200
    q = net.calls[0][2]["data"]["data"]
    assert '"name"~"mc do out' in q and ');out;"' not in q


def test_dix_par_minute_par_appareil(data_dir, monkeypatch):
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    got = _ask(g, _demande(), n=11)
    assert [s for s, _ in got[:10]] == [200] * 10 and got[10][0] == 429
    assert _ask(g, _demande(), who="device:autre|telephone")[0] == 200


def test_les_compteurs_de_la_maison(data_dir, monkeypatch):
    from igor_geo.areas import le_long as LL
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, _overpass()))
    _ask(g, _demande())
    c = LL.compteurs(g)
    assert c["maison"] == 1 and c["miroir"] == 0 and c["tomtom"] == 0
    g.store["le_long_compteurs"].append((time.time() - 8 * 86400, "miroir"))
    assert LL.compteurs(g)["miroir"] == 0  # plus vieux que 7 jours


def test_etat_d_overpass_niveau_site(data_dir, monkeypatch, tmp_path):
    def answer(m, u, kw):
        if u.endswith("/api/timestamp"):
            return FakeResponse(200, "2026-12-21T07:45:00Z\n")
        return FakeResponse(200, {"elements": [{"type": "area", "id": 3600007444}]})
    etat = tmp_path / "etat.json"
    etat.write_text('{"pays": ["France"], "disque": {"utilise_go": 61, "libre_go": 80}, "secret": "non"}')
    monkeypatch.setenv("OVERPASS_ETAT", str(etat))
    g, _ = _geo(data_dir, monkeypatch, answer)

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/overpass/etat", headers=H("tout"))
            assert r.status == 403
            r = await c.get("/geo/overpass/etat", headers=H("site"))
            return r.status, await r.json()
        finally:
            await c.close()
    st, b = run(go())
    assert st == 200 and b["repond"] is True and isinstance(b["ms"], int)
    assert b["donnees_du"] == "2026-12-21T07:45:00Z"
    assert b["pays"] == ["France"] and b["disque"] == {"utilise_go": 61, "libre_go": 80} and "secret" not in b
    assert set(b["part_maison"]) == {"maison", "miroir", "tomtom"}


def test_etat_sans_maison_ni_fichier(data_dir, monkeypatch):
    monkeypatch.delenv("OVERPASS_ETAT", raising=False)
    g, net = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, {}), maison=False)

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/overpass/etat", headers=H("site"))
            return r.status, await r.json()
        finally:
            await c.close()
    st, b = run(go())
    assert st == 200 and b["repond"] is None and b["pays"] is None and b["disque"] is None and net.calls == []


def test_etat_lu_dans_le_dossier_d_igor_geo(data_dir, monkeypatch):
    """Sans OVERPASS_ETAT : `overpass-etat.json` du dossier d'igor-geo (écrit par la minuterie de vm-igor), aucun montage."""
    monkeypatch.delenv("OVERPASS_ETAT", raising=False)
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, {}), maison=False)
    (g.data_dir / "overpass-etat.json").write_text('{"pays": ["France"], "disque": {"utilise_go": 61.5, "libre_go": 80, "total_go": 147}}')

    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/overpass/etat", headers=H("site"))
            return r.status, await r.json()
        finally:
            await c.close()
    st, b = run(go())
    assert st == 200 and b["pays"] == ["France"] and b["disque"] == {"utilise_go": 61.5, "libre_go": 80, "total_go": 147}


def test_etat_construction_en_cours(data_dir, monkeypatch):
    """« construction » : seulement {depuis: AAAA-MM-JJTHH:MM} bien formé ; sinon null."""
    monkeypatch.delenv("OVERPASS_ETAT", raising=False)
    g, _ = _geo(data_dir, monkeypatch, lambda m, u, kw: FakeResponse(200, {}), maison=False)
    fichier = g.data_dir / "overpass-etat.json"

    async def lire():
        c = await client_for(g)
        try:
            r = await c.get("/geo/overpass/etat", headers=H("site"))
            return await r.json()
        finally:
            await c.close()
    fichier.write_text('{"pays": ["france"], "construction": {"depuis": "2026-12-21T07:45", "pid": 12}}')
    assert run(lire())["construction"] == {"depuis": "2026-12-21T07:45"}
    for faux in ('null', '{"depuis": "<script>"}', '"oui"', '{"depuis": 3}'):
        fichier.write_text('{"construction": %s}' % faux)
        assert run(lire())["construction"] is None

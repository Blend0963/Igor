"""Wikipédia en français pour un lieu (GET /geo/place/wiki) : Wikipédia et Wikidata simulés."""
from __future__ import annotations

from urllib.parse import urlsplit

from conftest import H, client_for, run
from fake_net import FakeResponse, install


def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir, env={})


def _page(title, extract="Un résumé.", **more):
    return {"query": {"pages": [{"title": title, "extract": extract, **more}]}}


def _ask(g, query):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get("/geo/place/wiki?" + query, headers=H("carte"))
            return r.status, await r.json()
        finally:
            await c.close()
    return run(go())


def test_etiquette_francaise_donne_son_article(data_dir):
    g = _geo(data_dir)

    def answer(m, u, kw):
        assert urlsplit(u).netloc == "fr.wikipedia.org" and kw["params"]["titles"] == "Tour Eiffel" and kw["params"]["redirects"] == "1"
        return FakeResponse(200, _page("Tour Eiffel", "La tour Eiffel est une tour de fer puddlé."))
    net = install(g, answer)
    for _ in range(2):
        status, b = _ask(g, "wikipedia=fr:Tour%20Eiffel&wikidata=Q243&name=Tour%20Eiffel")
        assert status == 200 and b == {"ok": True, "lang": "fr", "title": "Tour Eiffel", "url": "https://fr.wikipedia.org/wiki/Tour_Eiffel",
                                       "extract": "La tour Eiffel est une tour de fer puddlé.", "repli": False}
    assert len(net.calls) == 1  # gardé longtemps
    assert all(kw["allow_redirects"] is False for _, _, kw in net.calls)


def test_wikidata_donne_l_article_francais_d_une_etiquette_anglaise(data_dir):
    g = _geo(data_dir)

    def answer(m, u, kw):
        host = urlsplit(u).netloc
        if host == "www.wikidata.org":
            assert kw["params"]["ids"] == "Q84" and kw["params"]["sitefilter"] == "frwiki"
            return FakeResponse(200, {"entities": {"Q84": {"sitelinks": {"frwiki": {"title": "Londres"}}}}})
        assert host == "fr.wikipedia.org" and kw["params"]["titles"] == "Londres"
        return FakeResponse(200, _page("Londres", "Londres est la capitale."))
    net = install(g, answer)
    status, b = _ask(g, "wikipedia=en:London&wikidata=Q84")
    assert b["ok"] and b["lang"] == "fr" and b["title"] == "Londres" and b["repli"] is False and b["url"] == "https://fr.wikipedia.org/wiki/Londres"
    assert [urlsplit(u).netloc for _, u, _ in net.calls] == ["www.wikidata.org", "fr.wikipedia.org"]


def test_langlinks_puis_repli_dans_la_langue_trouvee(data_dir):
    g = _geo(data_dir)
    state = {"fr": True}

    def answer(m, u, kw):
        host, p = urlsplit(u).netloc, kw["params"]
        assert host in ("en.wikipedia.org", "fr.wikipedia.org")
        if host == "en.wikipedia.org" and p.get("prop") == "langlinks":
            assert p["lllang"] == "fr"
            return FakeResponse(200, {"query": {"pages": [{"title": "Big Ben", "langlinks": [{"lang": "fr", "title": "Big Ben (fr)"}] if state["fr"] else []}]}})
        if host == "fr.wikipedia.org":
            return FakeResponse(200, _page("Big Ben (fr)", "Big Ben est une cloche."))
        return FakeResponse(200, _page("Big Ben", "Big Ben is a bell."))
    install(g, answer)
    _, b = _ask(g, "wikipedia=en:Big%20Ben")
    assert b["lang"] == "fr" and b["title"] == "Big Ben (fr)" and b["repli"] is False
    state["fr"] = False
    _, b = _ask(g, "wikipedia=en:Big%20Ben&name=autre")  # une autre clé de cache
    assert b == {"ok": True, "lang": "en", "title": "Big Ben", "url": "https://en.wikipedia.org/wiki/Big_Ben", "extract": "Big Ben is a bell.", "repli": True}


def test_sans_etiquette_recherche_en_francais(data_dir):
    g = _geo(data_dir)

    def answer(m, u, kw):
        p = kw["params"]
        assert urlsplit(u).netloc == "fr.wikipedia.org"
        if p.get("list") == "search":
            assert p["srsearch"] == "Château d'Igor Ville"
            return FakeResponse(200, {"query": {"search": [{"title": "Château d'Igor"}]}})
        return FakeResponse(200, _page("Château d'Igor", "Un château."))
    install(g, answer)
    _, b = _ask(g, "name=Ch%C3%A2teau%20d%27Igor&city=Ville")
    assert b["ok"] and b["url"] == "https://fr.wikipedia.org/wiki/Ch%C3%A2teau_d%27Igor" and b["repli"] is False


def test_rien_trouve_et_reseau_absent(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"query": {"search": [], "pages": [{"title": "X", "missing": True}]}}))
    status, b = _ask(g, "wikipedia=fr:Nulle%20part&name=Nulle%20part")
    assert status == 200 and b == {"ok": False, "error": "rien"}
    n = len(net.calls)
    assert _ask(g, "wikipedia=fr:Nulle%20part&name=Nulle%20part")[1] == {"ok": False, "error": "rien"} and len(net.calls) == n  # gardé un temps

    g2 = _geo(data_dir)
    net2 = install(g2, lambda m, u, kw: FakeResponse(503, "panne"))
    assert _ask(g2, "name=Lieu")[1] == {"ok": False, "error": "injoignable"}
    assert _ask(g2, "name=Lieu")[1] == {"ok": False, "error": "injoignable"} and len(net2.calls) == 2  # une panne n'est pas gardée


def test_demandes_refusees_sans_rien_demander(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(500))
    for q in ("", "wikidata=Q1%2Fx", "wikipedia=" + "a" * 300 + "&name=x", "name=" + "x" * 200):
        status, b = _ask(g, q)
        assert status == 400 and b == {"ok": False, "error": "wikipedia, wikidata ou name"}, q
    assert net.calls == []


def test_une_langue_etrange_ne_devient_jamais_un_hote(data_dir):
    """« evil.example/x:Page » ou « fr.evil:Page » : l'étiquette est ignorée, seule la recherche sur fr part."""
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"query": {"search": []}}))
    for tag in ("evil.example%2Fx:Page", "fr.evil:Page", "FR@evil:Page", "xn--a:Page", "a:Page"):
        _ask(g, "wikipedia=" + tag + "&name=Lieu%20" + tag[:3])
    assert net.calls and all(urlsplit(u).netloc == "fr.wikipedia.org" for _, u, _ in net.calls)


def test_le_relais_ne_joint_que_wikipedia_et_wikidata():
    from igor_geo.areas import relais
    assert relais.allowed("https://fr.wikipedia.org/w/api.php") and relais.allowed("https://zh-min-nan.wikipedia.org/w/api.php")
    assert relais.allowed("https://www.wikidata.org/w/api.php")
    for bad in ("https://fr.wikipedia.org.evil.example/w/api.php", "https://evil.wikipedia.org.example/x", "http://fr.wikipedia.org/w/api.php",
                "https://a.b.wikipedia.org/x", "https://wikipedia.org/x", "https://upload.wikimedia.org/x", "https://query.wikidata.org/x",
                "https://fr.wikipedia.org:8443/x", "https://user@fr.wikipedia.org/x"):
        assert not relais.allowed(bad), bad


def test_tavily_demande_en_francais():
    import extras as X
    b = X.tavily_body("Musée Rodin", "Paris", "Musée")
    assert b["query"] == "En français, en bref : qu'est-ce que « Musée Rodin » (Musée) à Paris ?" and b["country"] == "france"
    assert X.tavily_body("Chez Igor")["query"] == "En français, en bref : qu'est-ce que « Chez Igor » ?"
    assert len(X.tavily_body("n" * 300, "c" * 300, "k" * 300)["query"]) <= 200


def test_etiquettes_gardees_en_plus():
    import places as P
    rows = P.parse([{"type": "node", "id": 1, "lat": 48.9, "lon": 2.2, "tags": {
        "amenity": "charging_station", "name": "Borne", "wheelchair": "yes", "fee": "no", "capacity": "4", "cuisine": "x",
        "socket:type2": "2", "socket:type2:output": "22 kW", "socket:" + "x" * 80: "1", "autre": "non"}}])
    import json
    info = json.loads(rows[0][7])
    assert info["wheelchair"] == "yes" and info["fee"] == "no" and info["capacity"] == "4"
    assert info["socket:type2"] == "2" and info["socket:type2:output"] == "22 kW"
    assert "autre" not in info and not any(len(k) > 40 for k in info)

"""Igor Sport (croquis 148) : pistes de ski colorées, sommets nommés, logos des marques. Sans réseau ;
pistes, sommets et marques inventés."""
from __future__ import annotations

import asyncio
import struct
import zlib

from conftest import H, client_for, run
from fake_net import FakeResponse, install
from igor_geo import sport as SP
from igor_geo import marques_base as MB


def way(wid, points, **tags):
    return {"type": "way", "id": wid, "tags": tags, "geometry": [{"lat": a, "lon": b} for a, b in points]}


def png(w=8, h=8) -> bytes:
    raw = b"".join(b"\x00" + b"\xff\x00\x00" * w for _ in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


# ----- pur -----

def test_couleurs_des_pistes_a_la_francaise():
    assert SP.niveau("novice") == "vert" and SP.niveau("easy") == "bleu"
    assert SP.niveau("intermediate") == "rouge" and SP.niveau("advanced") == "noir"
    assert SP.niveau("expert") == "noir" and SP.niveau("freeride") == "noir"
    assert SP.niveau("") == "" and SP.niveau("n'importe") == ""
    assert SP.COULEURS["vert"] != SP.COULEURS["bleu"] != SP.COULEURS["rouge"]


def test_requete_pistes_demande_pistes_et_remontees():
    q = SP.requete_pistes((6.0, 45.0, 6.35, 45.25))
    assert '"piste:type"~"^(downhill|nordic|skitour)$"' in q
    assert '"aerialway"' in q and '"route"="piste"' in q and "out geom" in q and "out tags" not in q


def test_parse_pistes_types_niveaux_et_remontees():
    els = [
        way(1, [(45.10, 6.10), (45.11, 6.11)], **{"piste:type": "downhill", "piste:difficulty": "intermediate", "piste:name": "La Rouge\u202e"}),
        way(2, [(45.12, 6.10), (45.13, 6.11)], **{"piste:type": "nordic", "piste:difficulty": "easy", "name": "Boucle"}),
        way(3, [(45.14, 6.10), (45.15, 6.11)], **{"piste:type": "skitour"}),
        way(4, [(45.10, 6.12), (45.14, 6.12)], aerialway="chair_lift", name="TSD des Essais"),
        way(5, [(45.10, 6.13), (45.11, 6.13)], highway="footway"),  # rien à voir
        way(6, [(45.10, 6.14)], **{"piste:type": "downhill"}),  # un seul point
        {"type": "relation", "id": 9, "tags": {"route": "piste", "piste:type": "downhill", "piste:difficulty": "advanced", "name": "Noire"},
         "members": [{"type": "way", "ref": 1, "geometry": [{"lat": 45.1, "lon": 6.1}, {"lat": 45.105, "lon": 6.105}]},
                     {"type": "way", "ref": 77, "geometry": [{"lat": 45.2, "lon": 6.2}, {"lat": 45.21, "lon": 6.21}]}]},
    ]
    gj = SP.geojson_pistes(SP.parse_pistes(els))
    par_id = {f["properties"]["id"]: f for f in gj["features"]}
    assert set(par_id) == {"w1", "w2", "w3", "w4", "r9"}
    p1 = par_id["w1"]["properties"]
    assert p1["sorte"] == "alpin" and p1["niveau"] == "rouge" and p1["couleur"] == SP.COULEURS["rouge"] and p1["nom"] == "La Rouge"
    assert par_id["w2"]["properties"]["sorte"] == "fond" and par_id["w2"]["properties"]["niveau"] == "bleu"
    assert par_id["w3"]["properties"]["sorte"] == "rando"
    assert par_id["w4"]["properties"]["sorte"] == "remontee" and par_id["w4"]["properties"]["remontee"] == "telesiege"
    # la relation ne redessine pas le chemin 1, déjà là
    assert par_id["r9"]["geometry"]["coordinates"] == [[[6.2, 45.2], [6.21, 45.21]]]
    assert par_id["r9"]["properties"]["niveau"] == "noir"


def test_altitude_lue_avec_tolerance():
    assert SP.altitude("4808") == 4808 and SP.altitude("4808.7 m") == 4809 and SP.altitude("1 234") == 1234
    assert SP.altitude("") is None and SP.altitude("haut") is None and SP.altitude("99999") is None


def test_parse_sommets_cols_refuges():
    els = [
        {"type": "node", "id": 1, "lat": 45.8326, "lon": 6.86517, "tags": {"natural": "peak", "name": "Mont d'Essai", "ele": "4808"}},
        {"type": "node", "id": 2, "lat": 45.9, "lon": 6.9, "tags": {"natural": "peak", "ele": "2100"}},  # sans nom : gardé (altitude)
        {"type": "node", "id": 3, "lat": 45.9, "lon": 6.9, "tags": {"natural": "peak"}},  # ni nom ni altitude : oublié
        {"type": "node", "id": 4, "lat": 45.7, "lon": 6.8, "tags": {"mountain_pass": "yes", "name": "Col Inventé", "ele": "2001"}},
        {"type": "node", "id": 5, "lat": 45.75, "lon": 6.85, "tags": {"tourism": "alpine_hut", "name": "Refuge du Test"}},
        {"type": "node", "id": 6, "lat": 45.75, "lon": 6.85, "tags": {"tourism": "hotel", "name": "Non"}},
    ]
    s = SP.parse_sommets(els)
    assert [x["id"] for x in s] == ["n1", "n2", "n4", "n5"]
    assert s[0] == {"id": "n1", "sorte": "sommet", "nom": "Mont d'Essai", "alt": 4808, "lat": 45.8326, "lon": 6.86517}
    assert s[2]["sorte"] == "col" and s[3]["sorte"] == "refuge" and s[3]["alt"] is None


def test_cases_d_une_boite():
    assert SP.cases((6.0, 45.0, 6.4, 45.4)) == ["180/24", "180/25", "181/24", "181/25"]
    assert len(SP.cases((6.01, 45.01, 6.49, 45.49))) <= 9


def test_nom_de_marque():
    assert SP.nom_marque("  Salomon ") == "salomon"
    assert SP.nom_marque("Black Diamond") == "black diamond"
    assert SP.nom_marque("x") is None and SP.nom_marque("a" * 61) is None and SP.nom_marque("<script>") is None


def test_choix_du_logo_dans_wikidata():
    ents = {"entities": {
        "Q1": {"claims": {}},
        "Q2": {"claims": {"P154": [{"mainsnak": {"datavalue": {"value": "Logo Essai.svg"}}}]}},
    }}
    assert SP.fichier_logo(ents, ["Q1", "Q2"]) == ("Q2", "Logo Essai.svg")
    assert SP.fichier_logo({"entities": {}}, ["Q1"]) is None
    assert SP.fichier_logo("illisible", ["Q1"]) is None


def test_vignette_seulement_chez_upload_wikimedia():
    ok = {"query": {"pages": {"1": {"imageinfo": [{"thumburl": "https://upload.wikimedia.org/a/b/Logo.svg/256px-Logo.svg.png"}]}}}}
    assert SP.vignette(ok) == "https://upload.wikimedia.org/a/b/Logo.svg/256px-Logo.svg.png"
    ailleurs = {"query": {"pages": {"1": {"imageinfo": [{"thumburl": "https://exemple.org/x.png"}]}}}}
    assert SP.vignette(ailleurs) is None and SP.vignette({}) is None
    http = {"query": {"pages": {"1": {"imageinfo": [{"thumburl": "http://upload.wikimedia.org/x.png"}]}}}}
    assert SP.vignette(http) is None


# ----- les adresses -----

def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def _get(g, path, query=None, level="carte", raw=False):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get(path, params=query or {}, headers=H(level, who="device:t|telephone"))
            if raw:
                return r.status, r.content_type, await r.read()
            return r.status, (await r.json() if r.content_type == "application/json" else await r.text())
        finally:
            await c.close()
    return run(go())


async def _attendre(g):
    for _ in range(50):
        en_vol = g.store.get("sport_en_vol") or {}
        if not en_vol:
            return
        await asyncio.sleep(0.02)


def test_pistes_en_attente_puis_servies(data_dir):
    g = _geo(data_dir)
    els = [way(1, [(45.10, 6.10), (45.11, 6.11)], **{"piste:type": "downhill", "piste:difficulty": "easy"})]
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": els}))

    async def go():
        c = await client_for(g)
        try:
            h = H("carte", who="device:t|telephone")
            r = await c.get("/geo/pistes", params={"t": "10/529/366"}, headers=h)
            b1 = await r.json()
            await _attendre(g)
            r = await c.get("/geo/pistes", params={"t": "10/529/366"}, headers=h)
            return b1, await r.json()
        finally:
            await c.close()
    b1, b2 = run(go())
    assert b1["pending"] is True
    assert b2["ok"] and b2["geojson"]["features"][0]["properties"]["couleur"] == SP.COULEURS["bleu"]
    assert len(net.calls) == 1


def test_pistes_refuse_un_autre_zoom(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    assert _get(g, "/geo/pistes", {"t": "12/1/1"})[0] == 400
    assert _get(g, "/geo/pistes", {"t": "nimporte"})[0] == 400


def test_sommets_boite_trop_grande_refusee(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    assert _get(g, "/geo/sommets", {"bbox": "6,45,7,46"})[0] == 400
    assert _get(g, "/geo/sommets", {"bbox": "6,45,x,46"})[0] == 400
    assert _get(g, "/geo/sommets", {"bbox": "6,46,6.2,45.9"})[0] == 400


def test_sommets_en_attente_puis_tries_et_filtres(data_dir):
    g = _geo(data_dir)
    els = [
        {"type": "node", "id": 1, "lat": 45.10, "lon": 6.10, "tags": {"natural": "peak", "name": "Petit", "ele": "1500"}},
        {"type": "node", "id": 2, "lat": 45.11, "lon": 6.11, "tags": {"natural": "peak", "name": "Grand", "ele": "3000"}},
        {"type": "node", "id": 3, "lat": 45.30, "lon": 6.30, "tags": {"natural": "peak", "name": "Hors boîte", "ele": "3500"}},
        {"type": "node", "id": 4, "lat": 45.12, "lon": 6.12, "tags": {"mountain_pass": "yes", "name": "Col"}},
    ]
    install(g, lambda m, u, kw: FakeResponse(200, {"elements": els}))

    async def go():
        c = await client_for(g)
        try:
            h = H("carte", who="device:t|telephone")
            q = {"bbox": "6.05,45.05,6.2,45.2"}
            b1 = await (await c.get("/geo/sommets", params=q, headers=h)).json()
            await _attendre(g)
            b2 = await (await c.get("/geo/sommets", params=q, headers=h)).json()
            return b1, b2
        finally:
            await c.close()
    b1, b2 = run(go())
    assert b1["pending"] is True and b1["lieux"] == []
    assert b2["ok"] and not b2.get("pending")
    assert [x["nom"] for x in b2["lieux"]] == ["Grand", "Petit", "Col"]


def test_logo_trouve_garde_et_servi_en_png(data_dir):
    g = _geo(data_dir)
    image = png()

    def answer(m, u, kw):
        p = kw.get("params") or {}
        if "wikidata.org" in u and p.get("action") == "wbsearchentities":
            assert p.get("search") == "Salomon"
            return FakeResponse(200, {"search": [{"id": "Q1", "label": "Salomon"}, {"id": "Q2", "label": "Salomon"}, {"id": "Q3", "label": "Salomon Brothers"}]})
        if "wikidata.org" in u and p.get("action") == "wbgetentities":
            return FakeResponse(200, {"entities": {"Q1": {"claims": {}}, "Q2": {"claims": {"P154": [{"mainsnak": {"datavalue": {"value": "Logo.svg"}}}]}}}})
        if "commons.wikimedia.org" in u:
            assert p.get("titles") == "File:Logo.svg"
            return FakeResponse(200, {"query": {"pages": {"1": {"imageinfo": [{"thumburl": "https://upload.wikimedia.org/x/256px-Logo.svg.png"}]}}}})
        if u.startswith("https://upload.wikimedia.org/"):
            return FakeResponse(200, image, {"Content-Type": "image/png"})
        raise AssertionError(u)
    net = install(g, answer)
    st, ct, body = _get(g, "/geo/marque/logo", {"nom": "Salomon"}, raw=True)
    assert st == 200 and ct == "image/png" and body == image
    n = len(net.calls)
    st, ct, body = _get(g, "/geo/marque/logo", {"nom": "  salomon"}, raw=True)
    assert st == 200 and body == image and len(net.calls) == n  # gardé


def test_logo_hors_de_la_base_404_sans_reseau(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"search": []}))
    assert _get(g, "/geo/marque/logo", {"nom": "Marque Inventée"})[0] == 404
    assert len(net.calls) == 0


def test_logo_sans_libelle_exact_404_et_retenu(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"search": [{"id": "Q9", "label": "Hoka One One Inc. (homonyme)"}]}))
    assert _get(g, "/geo/marque/logo", {"nom": "Hoka"})[0] == 404
    n = len(net.calls)
    assert _get(g, "/geo/marque/logo", {"nom": "hoka"})[0] == 404
    assert len(net.calls) == n


def test_logo_qid_connu_verifie_par_son_libelle(data_dir):
    g = _geo(data_dir)
    image = png()
    vus = []

    def answer(m, u, kw):
        p = kw.get("params") or {}
        vus.append(p.get("action") or u)
        if p.get("action") == "wbgetentities" and p.get("ids") == "Q483915":
            return FakeResponse(200, {"entities": {"Q483915": {"labels": {"en": {"value": "Nike"}},
                                      "claims": {"P154": [{"mainsnak": {"datavalue": {"value": "Logo Nike.svg"}}}]}}}})
        if "commons" in u:
            assert p.get("titles") == "File:Logo Nike.svg"
            return FakeResponse(200, {"query": {"pages": {"1": {"imageinfo": [{"thumburl": "https://upload.wikimedia.org/n.png"}]}}}})
        if u.startswith("https://upload.wikimedia.org/"):
            return FakeResponse(200, image)
        raise AssertionError(u)
    install(g, answer)
    st, ct, body = _get(g, "/geo/marque/logo", {"nom": "Nike"}, raw=True)
    assert st == 200 and body == image and "wbsearchentities" not in vus


def test_logo_qid_dont_le_libelle_ne_correspond_pas_n_est_pas_pris(data_dir):
    g = _geo(data_dir)

    def answer(m, u, kw):
        p = kw.get("params") or {}
        if p.get("action") == "wbgetentities" and p.get("ids") == "Q483915":
            return FakeResponse(200, {"entities": {"Q483915": {"labels": {"fr": {"value": "Autre chose"}},
                                      "claims": {"P154": [{"mainsnak": {"datavalue": {"value": "Faux.svg"}}}]}}}})
        if p.get("action") == "wbsearchentities":
            return FakeResponse(200, {"search": []})
        raise AssertionError(u)
    install(g, answer)
    assert _get(g, "/geo/marque/logo", {"nom": "Nike"})[0] == 404


def test_logo_pas_png_refuse(data_dir):
    g = _geo(data_dir)

    def answer(m, u, kw):
        p = kw.get("params") or {}
        if p.get("action") == "wbsearchentities":
            return FakeResponse(200, {"search": [{"id": "Q2", "label": "Hoka"}]})
        if p.get("action") == "wbgetentities":
            return FakeResponse(200, {"entities": {"Q2": {"claims": {"P154": [{"mainsnak": {"datavalue": {"value": "L.svg"}}}]}}}})
        if "commons" in u:
            return FakeResponse(200, {"query": {"pages": {"1": {"imageinfo": [{"thumburl": "https://upload.wikimedia.org/l.png"}]}}}})
        return FakeResponse(200, b"<html>pas une image</html>")
    install(g, answer)
    assert _get(g, "/geo/marque/logo", {"nom": "Hoka"})[0] == 404


def test_logo_nom_refuse(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {}))
    assert _get(g, "/geo/marque/logo", {"nom": "<x>"})[0] == 400
    assert _get(g, "/geo/marque/logo", {})[0] == 400


# ----- croquis 149 E : la marque cherchée, le code-barres lu -----

def test_base_de_marques_d_igor():
    for n, q, so, sp in MB.MARQUES:
        assert SP.nom_marque(n) is not None, n
        assert q is None or MB.QID.match(q), n
        assert so and all(x in MB.SORTES for x in so), n
        assert sp and all(x in MB.SPORTS for x in sp), n
    assert len({MB.plier(n) for n, *_ in MB.MARQUES}) == len(MB.MARQUES)  # aucun doublon
    assert MB.fiche("volkl")["nom"] == "Völkl" and MB.fiche("Inventée") is None
    tentes = [m["nom"] for m in MB.liste(sorte="tente")]
    assert "MSR" in tentes and "Hoka" not in tentes
    assert [m["nom"] for m in MB.liste(q="sal")][0] == "Salomon"
    assert MB.liste(sorte="kayak", sport="velo") == []
    assert MB.exacts({"search": [{"id": "Q1", "label": "Petzl"}, {"id": "Q2", "label": "Petzl SA"}, {"id": "P3", "label": "Petzl"}]}, "petzl") == ["Q1"]
    assert MB.exacts("illisible", "x") == [] and MB.libelle_correspond({}, "Q1", "x") is False


def test_code_barre_verifie():
    assert SP.code_barre("3017620422003") == "3017620422003"   # EAN-13 juste
    assert SP.code_barre(" 3017620422003 ") == "3017620422003"
    assert SP.code_barre("3017620422004") is None              # clé fausse
    assert SP.code_barre("96385074") == "96385074"             # EAN-8
    assert SP.code_barre("036000291452") == "036000291452"     # UPC-A
    assert SP.code_barre("12345") is None and SP.code_barre("abc") is None and SP.code_barre(None) is None
    assert SP.code_barre("3017620422003" * 3) is None


def test_produit_lu_des_deux_sources():
    opf = {"status": 1, "product": {"product_name": "Speedcross 6", "brands": "Salomon,Amer Sports"}}
    assert SP.produit_opf(opf) == {"nom": "Speedcross 6", "marque": "Salomon"}
    assert SP.produit_opf({"status": 0}) is None and SP.produit_opf({"status": 1, "product": {}}) is None
    upc = {"code": "OK", "items": [{"title": "Salomon Speedcross 6 Trail Running Shoes", "brand": "Salomon"}]}
    assert SP.produit_upc(upc) == {"nom": "Salomon Speedcross 6 Trail Running Shoes", "marque": "Salomon"}
    assert SP.produit_upc({"code": "OK", "items": []}) is None and SP.produit_upc("x") is None


def test_marque_cherchee_dans_la_base_sans_reseau(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(500, {}))
    st, b = _get(g, "/geo/marque/cherche", {"q": "Salo"})
    assert st == 200 and b["ok"] and b["marques"][0] == {"nom": "Salomon", "qid": None, "description": "Chaussures, Vêtements, Sac, Bâtons, Ski"}
    assert _get(g, "/geo/marque/cherche", {"q": "ni", "sport": "course"})[1]["marques"][0]["qid"] == "Q483915"
    assert _get(g, "/geo/marque/cherche", {"q": "<"})[0] == 400
    assert _get(g, "/geo/marque/cherche", {"q": "sa", "sorte": "fusee"})[0] == 400
    st, b = _get(g, "/geo/marques", {"sorte": "rechaud"})
    assert st == 200 and {m["nom"] for m in b["marques"]} == {"MSR", "Jetboil", "Primus", "Optimus"}
    assert {"id": "couchage", "nom": "Sac de couchage"} in b["sortes"]
    assert _get(g, "/geo/marques", {"sport": "golf"})[0] == 400
    assert len(net.calls) == 0


def test_produit_open_products_facts_puis_upcitemdb(data_dir):
    g = _geo(data_dir)
    vus = []

    def answer(m, u, kw):
        vus.append(u)
        if "openproductsfacts.org" in u:
            assert u.endswith("/3017620422003.json")
            return FakeResponse(200, {"status": 0})
        if "upcitemdb.com" in u:
            assert (kw.get("params") or {}).get("upc") == "3017620422003"
            return FakeResponse(200, {"code": "OK", "items": [{"title": "Bâtons Trail", "brand": "Black Diamond"}]})
        raise AssertionError(u)
    net = install(g, answer)
    st, b = _get(g, "/geo/produit", {"code": "3017620422003"})
    assert st == 200 and b == {"ok": True, "produit": {"nom": "Bâtons Trail", "marque": "Black Diamond"}, "source": "upcitemdb"}
    n = len(net.calls)
    assert _get(g, "/geo/produit", {"code": "3017620422003"})[1]["produit"]["marque"] == "Black Diamond" and len(net.calls) == n
    assert _get(g, "/geo/produit", {"code": "3017620422004"})[0] == 400


def test_produit_inconnu_dit_null(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {"status": 0}) if "openproducts" in u else FakeResponse(200, {"code": "OK", "items": []}))
    st, b = _get(g, "/geo/produit", {"code": "96385074"})
    assert st == 200 and b["ok"] and b["produit"] is None


def test_produit_quota_upcitemdb_pas_garde(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"status": 0}) if "openproducts" in u else FakeResponse(429, {"code": "TOO_FAST"}))
    assert _get(g, "/geo/produit", {"code": "96385074"})[1]["produit"] is None
    n = len(net.calls)
    _get(g, "/geo/produit", {"code": "96385074"})
    assert len(net.calls) > n  # redemandé : le refus n'est pas retenu

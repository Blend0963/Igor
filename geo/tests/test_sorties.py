"""Les Sorties (croquis 145 D) : recherche par lieu et par sport, fiche, GPX, étapes. Sans réseau ;
lieux, sentiers et refuges inventés."""
from __future__ import annotations

import json

import pytest
import pathlib
import xml.etree.ElementTree as ET

from conftest import H, client_for, run
from fake_net import FakeResponse, install
from igor_geo import sorties as S

DONNEES = pathlib.Path(__file__).parent / "donnees"


def way(points):
    return {"type": "way", "ref": 1, "role": "", "geometry": [{"lat": a, "lon": b} for a, b in points]}


def relation(rid=42, ways=None, nom="Tour du Mont <Essai> & co", route="hiking"):
    ways = ways or [
        way([(45.10, 5.70), (45.11, 5.70), (45.11, 5.71)]),
        way([(45.10, 5.71), (45.11, 5.71)]),  # à l'envers : il faut le retourner
        way([(45.10, 5.71), (45.10, 5.70)]),
    ]
    return {"type": "relation", "id": rid, "tags": {"type": "route", "route": route, "name": nom, "network": "lwn"}, "members": ways}


def test_une_boucle_fermee_est_boucle():
    s = S.analyser(relation())
    assert s["id"] == "osm-r42" and s["complet"] and s["boucle"]
    assert 3.7 < s["distance_km"] < 3.9  # 2 × (1,11 + 0,79) km
    assert s["points"][0] == s["points"][-1]


def test_une_relation_a_membres_disjoints_n_est_pas_complete_et_n_a_pas_de_gpx():
    s = S.analyser(relation(ways=[way([(45.10, 5.70), (45.11, 5.70)]), way([(45.20, 5.90), (45.21, 5.90)])]))
    assert s["complet"] is False and s["boucle"] is False
    assert s["points"] == []
    assert S.gpx(s) is None


def test_relation_sans_geometrie_ignoree():
    assert S.analyser({"type": "relation", "id": 1, "tags": {"name": "x"}, "members": []}) is None
    assert S.analyser({"type": "node", "id": 1}) is None


def test_temps_estime():
    assert S.temps_estime(14.2, 650, 15, "randonnee") == 278
    assert S.temps_estime(10, 500, None, "course") == 60
    assert S.temps_estime(10, 500, None, "trekking") == 200


def test_decoupe_52_km_en_3_jours():
    pts = [(45.0 + i * 0.0045, 5.7) for i in range(0, 104)]  # ~0,5 km entre deux points : ~51,5 km
    s = S.analyser(relation(ways=[way(pts)]))
    e = S.etapes(s, jours=3)
    assert len(e) == 3
    assert abs(e[0]["km"] - e[1]["km"]) < 1.5 and abs(e[1]["km"] - e[2]["km"]) < 1.5
    assert abs(sum(x["km"] for x in e) - s["distance_km"]) < 0.2
    assert [x["jour"] for x in e] == [1, 2, 3]
    assert len(S.etapes(s, minutes_jour=330)) >= 2


def test_gpx_contient_un_trkpt_par_point_et_echappe_le_nom():
    s = S.analyser(relation())
    g = S.gpx(s)
    root = ET.fromstring(g)
    ns = {"g": "http://www.topografix.com/GPX/1/1"}
    assert len(root.findall(".//g:trkpt", ns)) == len(s["points"])
    assert root.find(".//g:name", ns).text == "Tour du Mont <Essai> & co"
    assert "<Essai>" not in g


def test_kayak_demande_route_canoe():
    q = S.requete("kayak", (45.0, 5.6, 45.2, 5.8))
    assert 'route"~"^(canoe)$"' in q and "out geom" in q and "out tags" not in q
    assert 'route"~"^(hiking|foot)$"' in S.requete("randonnee", (45.0, 5.6, 45.2, 5.8))


def test_refuges_pres_du_trace_et_nettoyes():
    s = S.analyser(relation())
    abris = S.refuges(json.loads((DONNEES / "refuges.json").read_text()), s["points"])
    noms = [a["nom"] for a in abris]
    assert "Cabane du Pré Inventé" in noms and "Refuge Très Loin" not in noms
    assert all("\u202e" not in n for n in noms)
    assert all(a["lien"] is None or a["lien"].startswith("https://www.refuges.info/") for a in abris)
    assert {a["sorte"] for a in abris} <= {"abri", "eau", "bivouac", "refuge"}


def test_refuges_illisible_sans_erreur():
    assert S.refuges("pas du json", [[45.1, 5.7]]) == []
    assert S.refuges({"features": [{"geometry": None}]}, [[45.1, 5.7]]) == []


# ----- les adresses -----

def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def _get(g, path, query=None, level="carte"):
    async def go():
        c = await client_for(g)
        try:
            r = await c.get(path, params=query or {}, headers=H(level, who="device:t|telephone"))
            ct = r.content_type
            return r.status, (await r.json() if ct == "application/json" else await r.text())
        finally:
            await c.close()
    return run(go())


def test_lieux_ambigus_5_au_plus_avec_region_et_pays(data_dir):
    g = _geo(data_dir)
    rows = [{"name": "Saint-Martin", "latitude": 45 + k / 10, "longitude": 5 + k / 10, "admin1": f"Région {k}", "country": "France"} for k in range(9)]
    install(g, lambda m, u, kw: FakeResponse(200, {"results": rows}))
    status, b = _get(g, "/geo/sorties/lieux", {"q": "Saint-Martin"})
    assert status == 200 and len(b["lieux"]) == 5
    assert all(x["detail"].endswith("France") and x["detail"].startswith("Région") for x in b["lieux"])


def test_liste_triee_avec_temps_et_cache(data_dir):
    g = _geo(data_dir)
    proche = relation(rid=1, nom="Proche")
    loin = relation(rid=2, nom="Loin", ways=[way([(45.3, 5.9), (45.31, 5.9)])])
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": [loin, proche]}))
    status, b = _get(g, "/geo/sorties", {"lat": "45.105", "lon": "5.705", "rayon_km": "30", "sport": "randonnee", "allure": "12"})
    assert status == 200
    assert [x["nom"] for x in b["sorties"]] == ["Proche", "Loin"]
    assert b["sorties"][0]["temps_min"] > 0 and "points" not in b["sorties"][0]
    assert b["credits"] == ["© OpenStreetMap (ODbL)"]
    _get(g, "/geo/sorties", {"lat": "45.105", "lon": "5.705", "rayon_km": "30", "sport": "randonnee"})
    assert len(net.calls) == 1


def test_max_rend_aussi_les_longues_plus_loin(data_dir):
    """Quarante parcours tout près cachaient la grande randonnée d'à côté : l'application demande tout, puis trie."""
    g = _geo(data_dir)
    pres = [relation(rid=k, nom=f"Près {k}") for k in range(1, 46)]
    longue = relation(rid=99, nom="La longue", ways=[way([(45.2, 5.8), (45.5, 5.8)])])
    install(g, lambda m, u, kw: FakeResponse(200, {"elements": [longue, *pres]}))
    q = {"lat": "45.105", "lon": "5.705", "rayon_km": "30", "sport": "randonnee"}
    b = _get(g, "/geo/sorties", q)[1]
    assert len(b["sorties"]) == 40 and b["total"] == 46 and "La longue" not in [x["nom"] for x in b["sorties"]]
    b = _get(g, "/geo/sorties", {**q, "max": "400"})[1]
    assert len(b["sorties"]) == 46 and max(b["sorties"], key=lambda x: x["distance_km"])["nom"] == "La longue"
    for m in ("0", "401", "tout"):
        assert _get(g, "/geo/sorties", {**q, "max": m})[0] == 400


def test_liste_refuse_les_mauvaises_questions(data_dir):
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    for q in [{"lat": "91", "lon": "5", "sport": "randonnee"}, {"lat": "45", "lon": "5", "sport": "parapente"}, {"lat": "45", "lon": "5", "sport": "vtt", "rayon_km": "80"}]:
        assert _get(g, "/geo/sorties", q)[0] == 400
    assert net.calls == []


def test_fiche_gpx_et_etapes(data_dir):
    g = _geo(data_dir)

    def answer(m, u, kw):
        if "overpass" in u:
            return FakeResponse(200, {"elements": [relation()]})
        if "refuges.info" in u:
            return FakeResponse(200, (DONNEES / "refuges.json").read_text())
        return FakeResponse(200, {"elevations": [{"z": 1500 + i} for i in range(150)]})
    install(g, answer)
    status, f = _get(g, "/geo/sortie/osm-r42")
    assert status == 200 and f["complet"] and f["gpx"] is True
    assert "© OpenStreetMap (ODbL)" in f["credits"] and "refuges.info (CC BY-SA)" in f["credits"]
    assert any(a["nom"] == "Cabane du Pré Inventé" for a in f["abris"])
    status, g_txt = _get(g, "/geo/sortie/osm-r42.gpx")
    assert status == 200 and g_txt.startswith("<?xml")
    status, e = _get(g, "/geo/sortie/osm-r42/etapes", {"jours": "2"})
    assert status == 200 and len(e["etapes"]) == 2
    assert _get(g, "/geo/sortie/osm-rx")[0] == 400


def test_fiche_incomplete_sans_gpx_et_refuges_en_panne(data_dir):
    g = _geo(data_dir)
    coupee = relation(ways=[way([(45.10, 5.70), (45.11, 5.70)]), way([(45.20, 5.90), (45.21, 5.90)])])

    def answer(m, u, kw):
        if "overpass" in u:
            return FakeResponse(200, {"elements": [coupee]})
        return FakeResponse(500, "panne")
    install(g, answer)
    status, f = _get(g, "/geo/sortie/osm-r42")
    assert status == 200 and f["complet"] is False and f["gpx"] is False and f["abris"] == []
    assert f["etat"] == "tracé incomplet"
    assert _get(g, "/geo/sortie/osm-r42.gpx")[0] == 404


def test_ski_trois_sortes_par_piste_type():
    bbox = (45.0, 5.6, 45.2, 5.8)
    assert '["route"~"^(ski|piste)$"]["piste:type"="skitour"]' in S.requete("ski_rando", bbox)
    assert '["route"~"^(ski|piste)$"]["piste:type"="nordic"]' in S.requete("ski_fond", bbox)
    assert '["route"~"^(piste)$"]["piste:type"="downhill"]' in S.requete("ski", bbox)
    assert "piste:type" not in S.requete("randonnee", bbox)


def test_ski_de_randonnee_compte_la_montee():
    plat = S.temps_estime(10, 0, None, "ski_rando")
    assert S.temps_estime(10, 1000, None, "ski_rando") > plat
    assert S.temps_estime(10, 0, None, "ski_fond") < plat


def test_deux_questions_en_meme_temps_une_seule_lecture(data_dir):
    """Overpass est lent : la deuxième question rejoint la lecture en cours au lieu d'en relancer une."""
    import asyncio
    from igor_geo.areas import sorties as A
    g = _geo(data_dir)
    appels = []

    async def lent(geo, requete):
        appels.append(requete)
        await asyncio.sleep(0.05)
        return {"elements": [relation(rid=1, nom="Proche")]}

    async def go():
        vieux = A._overpass
        A._overpass = lent
        try:
            return await asyncio.gather(A._toutes(g, "course", 45.105, 5.705, 15.0), A._toutes(g, "course", 45.105, 5.705, 15.0))
        finally:
            A._overpass = vieux
    a, b = run(go())
    assert len(appels) == 1 and a == b and a[0]["nom"] == "Proche"


def test_la_lecture_finit_et_se_garde_si_le_demandeur_part(data_dir):
    """Le site coupe à 20 s : la lecture continue quand même et la question suivante trouve la réponse gardée."""
    import asyncio
    from igor_geo.areas import sorties as A
    g = _geo(data_dir)
    appels = []

    async def lent(geo, requete):
        appels.append(requete)
        await asyncio.sleep(0.05)
        return {"elements": [relation(rid=1, nom="Proche")]}

    async def go():
        vieux = A._overpass
        A._overpass = lent
        try:
            attente = asyncio.ensure_future(A._toutes(g, "course", 45.105, 5.705, 15.0))
            await asyncio.sleep(0.01)
            attente.cancel()  # le site a coupé
            await asyncio.sleep(0.1)
            return await A._toutes(g, "course", 45.105, 5.705, 15.0)
        finally:
            A._overpass = vieux
    r = run(go())
    assert len(appels) == 1 and r[0]["nom"] == "Proche"
    assert g.store["sorties_encours"] == {}


# --- Carte Igor Sport (plan du 20 décembre 2026, tâche 1) : la fin du 500, l'Overpass de la maison en premier ---

def test_overpass_html_donne_ok_false(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, "<html><body>runtime error</body></html>"))
    status, b = _get(g, "/geo/sorties", {"lat": "45.2", "lon": "5.7", "sport": "trail"})
    assert status == 502 and b == {"ok": False, "error": "sentiers indisponibles"}


def test_overpass_json_sans_elements_donne_liste_vide(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, {"version": 0.6}))
    status, b = _get(g, "/geo/sorties", {"lat": "45.2", "lon": "5.7", "sport": "trail"})
    assert status == 200 and b["sorties"] == []


def test_fiche_overpass_illisible_donne_404(data_dir):
    g = _geo(data_dir)
    install(g, lambda m, u, kw: FakeResponse(200, "pas du json"))
    assert _get(g, "/geo/sortie/osm-r42")[0] == 404


def test_overpass_local_essaye_en_premier(data_dir, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", "http://10.0.0.5:12345/api/interpreter")
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": []}))
    assert _get(g, "/geo/sorties", {"lat": "45.2", "lon": "5.7", "sport": "trail"})[0] == 200
    assert net.calls[0][1] == "http://10.0.0.5:12345/api/interpreter" and len(net.calls) == 1


def test_overpass_local_en_panne_passe_aux_miroirs(data_dir, monkeypatch):
    monkeypatch.setenv("OVERPASS_LOCAL", "http://192.168.1.9/api/interpreter")
    g = _geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(504, "x") if "192.168" in u else FakeResponse(200, {"elements": []}))
    assert _get(g, "/geo/sorties", {"lat": "45.2", "lon": "5.7", "sport": "trail"})[0] == 200
    assert "192.168" in net.calls[0][1] and "overpass" in net.calls[1][1]


@pytest.mark.parametrize("v", ["http://exemple.fr/api/interpreter", "http://localhost/api/interpreter",
                               "http://203.0.113.9/api/interpreter", "http://u:p@10.0.0.5/api/interpreter",
                               "http://10.0.0.5/autre", "ftp://10.0.0.5/api/interpreter", "https://osm.exemple.fr/api/interpreter",
                               "https://198.51.100.4/api/interpreter", "http://osm.lan/api/interpreter",
                               "http://localhost:80/api/interpreter"])
def test_overpass_local_refuse(monkeypatch, v):
    from igor_geo.areas import relais
    monkeypatch.setenv("OVERPASS_LOCAL", v)
    assert relais.overpass_local() is None
    assert relais.allowed(v) is False


@pytest.mark.parametrize("v", ["http://10.0.1.2:12345/api/interpreter", "https://osm.lan/api/interpreter",
                               "https://osm/api/interpreter", "https://172.16.0.4/api/interpreter", "http://172.31.255.1/api/interpreter",
                               "http://overpass/api/interpreter"])
def test_overpass_local_admis(monkeypatch, v):
    from igor_geo.areas import relais
    monkeypatch.setenv("OVERPASS_LOCAL", v)
    assert relais.overpass_local() == v and relais.allowed(v)
    assert relais.overpass_urls()[0] == v


def test_overpass_local_lu_dans_geo_env(data_dir, monkeypatch):
    """Le réglage vit dans geo.env (comme les clés) : igor-geo le lit au démarrage et à chaque relecture."""
    monkeypatch.setenv("OVERPASS_LOCAL", "")  # rendu tel quel après l'essai
    from igor_geo.areas import relais
    from igor_geo.core import Geo
    with open(data_dir / "geo.env", "a", encoding="utf-8") as f:
        f.write("OVERPASS_LOCAL=http://10.0.0.7/api/interpreter\n")
    Geo(data_dir)
    assert relais.overpass_local() == "http://10.0.0.7/api/interpreter"
    (data_dir / "geo.env").write_text((data_dir / "geo.env").read_text(encoding="utf-8").replace("10.0.0.7", "10.0.0.8"), encoding="utf-8")
    g = Geo(data_dir)
    g.reload_env()
    assert relais.overpass_local() == "http://10.0.0.8/api/interpreter"


def test_balise_dit_le_type_du_parcours():
    b = S.balise
    r = {"route": "hiking"}
    assert b({**r, "ref": "GR 20"}) == "gr" and b({**r, "network": "nwn"}) == "gr"
    assert b({**r, "osmc:symbol": "red:white:red_lower"}) == "gr"
    assert b({**r, "ref": "GRP Tour du Queyras"}) == "grp" and b({**r, "name": "GR de Pays des Bauges"}) == "grp"
    assert b({**r, "osmc:symbol": "red:yellow:red_lower"}) == "grp" and b({**r, "osmc:symbol": "yellow:red:yellow_lower"}) == "grp"
    assert b({**r, "ref": "PR 12", "network": "lwn"}) == "pr" and b({**r, "osmc:symbol": "yellow:white:yellow_bar"}) == "pr"
    # Un autre balisage : la couleur que dit OpenStreetMap, prise dans une liste fermée.
    assert b({**r, "osmc:symbol": "blue:white:blue_bar"}) == "bleu"
    assert b({**r, "osmc:symbol": "<script>:white"}) == "" and b({**r, "osmc:symbol": 3}) == "" and b(r) == "" and b(None) == ""
    # « GROS BOIS » n'est pas un GR, un réseau régional seul ne dit rien.
    assert b({**r, "ref": "GROS BOIS", "network": "rwn"}) == ""


def test_balise_du_ski_et_du_velo():
    b = S.balise
    assert b({"route": "piste", "piste:type": "nordic", "piste:difficulty": "easy"}) == "fond-bleu"
    assert b({"route": "ski", "piste:type": "nordic"}) == "fond"
    assert b({"route": "piste", "piste:type": "skitour", "piste:difficulty": "advanced"}) == "rando"
    assert b({"route": "ski"}) == ""
    assert b({"route": "mtb"}) == "vtt" and b({"route": "bicycle"}) == "route"
    assert b({"route": "running"}) == "" and b({"route": "canoe"}) == ""


def test_analyser_porte_la_balise():
    el = {"type": "relation", "id": 5, "tags": {"route": "hiking", "ref": "GR 5"},
          "members": [{"type": "way", "geometry": [{"lat": 45.0, "lon": 6.0}, {"lat": 45.01, "lon": 6.0}]}]}
    assert S.analyser(el)["balise"] == "gr"

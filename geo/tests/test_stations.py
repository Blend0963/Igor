"""Croquis 188 : les stations de ski, une épingle chacune, et le domaine d'une seule. Sans réseau ; noms inventés."""
from __future__ import annotations

import asyncio

from conftest import H, client_for, run
from fake_net import FakeResponse, install
from igor_geo import stations as ST
from test_sport import _attendre, _geo, _get, way


def carre(wid, x, y, cote, **tags):
    pts = [(y, x), (y, x + cote), (y + cote, x + cote), (y + cote, x), (y, x)]
    return way(wid, pts, landuse="winter_sports", **tags)


def piste(wid, lon, lat, sorte="downhill"):
    return {"type": "way", "id": wid, "tags": {"piste:type": sorte}, "center": {"lat": lat, "lon": lon}}


BASE = [carre(1, 6.0, 45.0, 0.1, name="Domaine skiable du Val des Crêtes"), carre(2, 6.5, 45.0, 0.1, name="Plateau Blanc"),
        carre(3, 7.0, 45.0, 0.1, name="Sans piste"), carre(4, 6.0, 45.0, 0.1),
        piste(11, 6.02, 45.02), piste(12, 6.04, 45.04), piste(13, 6.05, 45.05, "nordic"), piste(14, 6.55, 45.05, "nordic"), piste(15, 6.3, 45.3)]


def test_une_station_par_contour_nomme_avec_ses_comptes():
    l = {s["nom"]: s for s in ST.parse_stations(BASE)}
    assert set(l) == {"Domaine skiable du Val des Crêtes", "Plateau Blanc"}
    val = next(s for s in l.values() if s["id"] == "w1")
    assert (val["alpin"], val["fond"]) == (2, 1)
    assert abs(val["lon"] - 6.03667) < 1e-4  # au milieu des pistes, pas du contour
    assert (l["Plateau Blanc"]["alpin"], l["Plateau Blanc"]["fond"]) == (0, 1)
    assert set(ST.publique(val)) == {"id", "nom", "lat", "lon", "alpin", "fond", "boite"}


def test_une_piste_coupee_en_morceaux_ne_compte_qu_une_fois():
    m = lambda i, nom, diff: {**piste(i, 6.02, 45.02), "tags": {"piste:type": "downhill", "name": nom, "piste:difficulty": diff}}
    s = ST.parse_stations([BASE[0], m(1, "Le Lac", "easy"), m(2, "le lac", "easy"), m(3, "Le Lac", "advanced"), piste(4, 6.02, 45.02), piste(5, 6.02, 45.02)])
    assert s[0]["alpin"] == 2  # les deux morceaux sans nom sont des liaisons


def test_les_morceaux_sans_nom_ne_gonflent_pas_le_compte():
    assert ST.compte(["le lac|bleu", "le lac|bleu", "aigle|noir"] + [f"#{i}" for i in range(5)]) == 2
    assert ST.compte([f"#{i}" for i in range(9)]) == 9 and ST.compte(["a|"] + [f"#{i}" for i in range(9)]) == 10
    assert ST.compte([]) == 0


def test_la_meme_station_dessinee_deux_fois_ne_fait_qu_une_epingle():
    deux = [carre(1, 6.0, 45.0, 0.1, name="Essai"), carre(2, 5.99, 44.99, 0.12, name="Domaine Skiable Essai"), piste(11, 6.02, 45.02), piste(12, 6.04, 45.04)]
    assert [s["nom"] for s in ST.parse_stations(deux)] == ["Essai"]
    # Le même nom, l'une dans l'autre : la plus grande ; le même nom ailleurs, ou ses pistes à elle : les deux restent.
    dans = [carre(1, 6.0, 45.0, 0.1, name="Mont Essai"), carre(2, 6.0, 45.0, 0.03, name="Mont-Essai"), piste(11, 6.02, 45.02), piste(12, 6.04, 45.04), piste(13, 6.05, 45.06)]
    assert [(s["id"], s["alpin"]) for s in ST.parse_stations(dans)] == [("w1", 3)]
    loin = [carre(1, 6.0, 45.0, 0.1, name="Essai"), carre(2, 6.5, 45.0, 0.1, name="Essai"), piste(11, 6.02, 45.02), piste(12, 6.52, 45.02, "nordic")]
    assert len(ST.parse_stations(loin)) == 2
    # Un grand domaine relié garde ses stations à part.
    relie = [carre(1, 6.0, 45.0, 0.2, name="Les Grands"), carre(2, 6.0, 45.0, 0.1, name="Val Petit"), piste(11, 6.02, 45.02), piste(12, 6.04, 45.04), piste(13, 6.15, 45.15)]
    assert len(ST.parse_stations(relie)) == 2


def test_le_nom_perd_son_prefixe_seulement_quand_il_reste_un_nom_juste():
    n = lambda x: ST.nom_station({"name": x})
    assert n("Domaine skiable de La Combe") == "La Combe" and n("Domaine nordique d'Essai") == "Essai"
    assert n("Domaine skiable du Grand Essai") == "Domaine skiable du Grand Essai"
    assert n("Domaine skiable de Villages") == "Domaine skiable de Villages"
    assert n("Les Trois Combes") == "Les Trois Combes" and n("Domaine skiable") == "Domaine skiable"
    assert n("Val\u202e des Crêtes") == "Val des Crêtes"


def test_une_reunion_de_stations_ne_double_pas_ses_stations():
    site = lambda i, nom, *refs: {"type": "relation", "id": i, "tags": {"site": "piste", "name": nom}, "members": [{"type": "way", "ref": r} for r in refs]}
    ids = [s["id"] for s in ST.parse_stations(BASE + [site(90, "Les Trois Combes", 11, 12, 14), site(91, "Col du Loup", 15)])]
    assert "r91" in ids and "r90" not in ids


def test_un_contour_en_plusieurs_bouts_et_son_trou():
    g = lambda *p: [{"lat": b, "lon": a} for a, b in p]
    r = {"type": "relation", "id": 5, "tags": {"landuse": "winter_sports", "name": "Morceaux"}, "members": [
        {"type": "way", "role": "outer", "geometry": g((6.0, 45.0), (6.1, 45.0), (6.1, 45.1))},
        {"type": "way", "role": "outer", "geometry": g((6.0, 45.0), (6.0, 45.1), (6.1, 45.1))},
        {"type": "way", "role": "inner", "geometry": g((6.04, 45.04), (6.06, 45.04), (6.06, 45.06), (6.04, 45.06), (6.04, 45.04))}]}
    s = ST.parse_stations([r, piste(1, 6.02, 45.02), piste(2, 6.05, 45.05)])
    assert len(s) == 1 and s[0]["alpin"] == 1
    # Un contour resté ouvert n'en est pas un.
    ouvert = {**r, "members": r["members"][:1]}
    assert ST.parse_stations([ouvert, piste(1, 6.02, 45.02)]) == []


def test_le_domaine_ne_garde_que_ses_pistes_et_ses_remontees():
    s = next(x for x in ST.parse_stations(BASE) if x["id"] == "w1")
    f = lambda i, sorte, *p: {"id": i, "props": {"sorte": sorte}, "lines": [[list(q) for q in p]]}
    feats = [f("w11", "alpin", (6.02, 45.02), (6.03, 45.03)), f("w99", "alpin", (6.2, 45.02), (6.21, 45.03)),
             f("w12", "alpin", (6.09, 45.05), (6.12, 45.05)),  # part de la station
             f("w50", "remontee", (6.102, 45.05), (6.2, 45.05)), f("w51", "remontee", (6.2, 45.05), (6.3, 45.05))]
    assert [x["id"] for x in ST.de_la_station(s, feats)] == ["w11", "w12", "w50"]


def test_ce_qui_est_illisible_est_oublie():
    assert ST.parse_stations([None, 3, {"type": "way"}, {"type": "way", "id": 1, "tags": {"landuse": "winter_sports", "name": "A" * 3}}]) == []


def test_le_service_attend_puis_sert_la_liste_et_une_station(data_dir):
    g = _geo(data_dir)
    dom = [way(11, [(45.02, 6.02), (45.03, 6.03)], **{"piste:type": "downhill", "piste:difficulty": "easy"}),
           way(99, [(45.02, 6.2), (45.03, 6.21)], **{"piste:type": "downhill"})]
    net = install(g, lambda m, u, kw: FakeResponse(200, {"elements": BASE if "winter_sports" in kw["data"]["data"] else dom}))

    async def go():
        c = await client_for(g)
        try:
            h = H("carte", who="device:t|telephone")

            async def lit(p, **q):
                r = await c.get(p, params=q, headers=h)
                return r.status, await r.json()
            a = await lit("/geo/stations")
            await _attendre(g)
            b = await lit("/geo/stations")
            c1 = await lit("/geo/station", id="w1")
            await _attendre(g)
            return a, b, c1, await lit("/geo/station", id="w1"), await lit("/geo/station", id="w777"), await lit("/geo/station", id="1;out")
        finally:
            await c.close()
    a, b, c1, c2, inconnue, faux = run(go())
    assert a[1]["pending"] is True and a[1]["stations"] == []
    assert [s["id"] for s in b[1]["stations"]] == ["w1", "w2"]
    assert "contour" not in b[1]["stations"][0] and "pending" not in b[1]
    assert c1[1]["pending"] is True and c1[1]["geojson"] is None
    assert [f["properties"]["id"] for f in c2[1]["geojson"]["features"]] == ["w11"] and c2[1]["station"]["id"] == "w1"
    assert inconnue[0] == 404 and faux[0] == 400
    assert len(net.calls) == 2

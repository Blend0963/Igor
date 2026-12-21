"""Le long du trajet (croquis 157) : la partie pure (tronçons, requête Overpass, lieux placés sur la route, heure de
passage, prix rapprochés, filtres)."""
from __future__ import annotations

import datetime as dt

import pytest

from igor_geo import le_long as L

# Une ligne droite vers l'est, à 48,8° de latitude : 0,01° de longitude ≈ 734 m.
LIGNE = [[2.0 + i * 0.01, 48.8] for i in range(0, 301)]  # ≈ 220 km
PARIS = "Europe/Paris"
VENDREDI_10H = int(dt.datetime(2026, 12, 4, 9, 0, tzinfo=dt.timezone.utc).timestamp() * 1000)


def test_q_nettoye_et_les_enseignes_connues():
    assert L.nettoie_q("  McDo  ") == "mcdonald"
    assert L.nettoie_q("Burger King") == "burger king"
    assert L.nettoie_q('Total"];out;(node(1)') == "total out node 1"
    assert L.nettoie_q("x" * 80) == "x" * 40
    assert L.nettoie_q("  ") is None and L.nettoie_q(None) is None


def test_troncons_150_km_au_plus():
    cum = L.cumul(LIGNE)
    tr = L.troncons(LIGNE, cum)
    assert len(tr) == 6 and tr[0][0] == 0
    assert tr[-1][1] == pytest.approx(150000, abs=1)
    assert all(len(t[2]) <= 60 for t in tr)
    # Chaque tronçon recouvre un peu le suivant : un lieu à la frontière n'est pas perdu.
    assert tr[1][2][0][0] < tr[0][2][-1][0]


def test_requete_fermee_et_q_dans_une_expression_litterale():
    q = L.requete(["carburant", "restos"], LIGNE[:5], "mcdonald")
    assert q.startswith("[out:json][timeout:20];")
    assert 'nwr["amenity"="fuel"]["name"~"mcdonald",i](around:1000,' in q
    assert 'nwr["amenity"="fuel"](around:1000,' in L.requete(["carburant"], LIGNE[:5], None)
    assert '["name"~"mcdonald",i]' in q and '["brand"~"mcdonald",i]' in q
    assert 'way["highway"~"^(services|rest_area)$"]' in q
    with pytest.raises(KeyError):
        L.requete(["inconnu"], LIGNE[:5], None)


def _osm(id_, lon, lat, tags):
    return {"type": "node", "id": id_, "lon": lon, "lat": lat, "tags": tags}


def test_lieux_places_sur_la_route_avec_l_heure_de_passage():
    body = {"elements": [
        _osm(1, 2.30, 48.801, {"amenity": "fuel", "brand": "TotalEnergies", "opening_hours": "Mo-Su 06:00-12:00"}),
        _osm(2, 2.60, 48.80, {"amenity": "fuel", "name": "Station B", "opening_hours": "Mo-Su 06:00-10:30"}),
        _osm(3, 2.0005, 48.80, {"amenity": "fuel", "name": "Derrière"}),       # au départ : ignoré
        _osm(4, 2.40, 48.83, {"amenity": "fuel", "name": "Trop loin"}),        # 3,3 km de la route
        _osm(5, 2.50, 48.801, {"amenity": "restaurant", "name": "McDonald's"}),
    ]}
    cum = L.cumul(LIGNE)
    lieux, aires = L.lire(body, ["carburant"], None)
    assert {l["id"] for l in lieux} == {"node1", "node2", "node3", "node4"}
    places = L.placer(lieux, aires, LIGNE, cum, depart_ms=VENDREDI_10H, vitesse_kmh=90, fuseau=PARIS)
    assert [p["nom"] for p in places] == ["TotalEnergies", "Station B"]
    a, b = places
    assert a["genre"] == "carburant" and a["along_m"] == pytest.approx(22000, rel=0.02)
    assert a["off_m"] < 150 and a["detour_min"] >= 0 and a["estime"] is True
    # 22 km à 90 km/h : passage vers 10 h 15, ouvert jusqu'à midi ; B à 44 km, vers 10 h 29, ferme à 10 h 30.
    assert a["ouvert"] is True and a["ferme_a"] == "12:00"
    assert b["ouvert"] is True and b["ferme_a"] == "10:30"
    places2 = L.placer(lieux, aires, LIGNE, cum, depart_ms=VENDREDI_10H, vitesse_kmh=60, fuseau=PARIS)
    assert places2[1]["ouvert"] is False and places2[1]["ouvre_a"] == "demain 06:00"
    # L'enseigne demandée : seulement ce qui la porte.
    r, _ = L.lire(body, ["restos"], "mcdonald")
    assert [x["nom"] for x in r] == ["McDonald's"]


def test_aire_d_autoroute_reconnue():
    body = {"elements": [
        _osm(7, 2.30, 48.8, {"amenity": "fuel", "brand": "Esso"}),
        {"type": "way", "id": 9, "center": {"lat": 48.8, "lon": 2.30}, "bounds": {"minlat": 48.799, "minlon": 2.298, "maxlat": 48.801, "maxlon": 2.302},
         "tags": {"highway": "services", "name": "Aire de la Forêt"}},
    ]}
    lieux, aires = L.lire(body, ["carburant"], None)
    p = L.placer(lieux, aires, LIGNE, L.cumul(LIGNE), depart_ms=VENDREDI_10H, vitesse_kmh=110, fuseau=PARIS)[0]
    assert p["aire"] == "Aire de la Forêt" and p["autoroute"] is True


def test_prix_rapproches_a_100_m_et_station_seule_ajoutee():
    lieux = [{"id": "node1", "genre": "carburant", "nom": "Total", "marque": "Total", "lat": 48.8, "lon": 2.30, "horaires": ""}]
    stations = [
        {"id": "75001", "lat": 48.8004, "lon": 2.3005, "brand": "Total", "prices": {"gazole": 1.79, "sp95": 1.89}, "updated": "2026-12-04"},
        {"id": "75002", "lat": 48.8001, "lon": 2.70, "brand": "Leclerc", "prices": {"gazole": 1.69}, "updated": "2026-12-04"},
        {"id": "75003", "lat": 48.86, "lon": 2.90, "brand": "Loin", "prices": {"gazole": 1.5}},
    ]
    out = L.avec_prix(lieux, stations, LIGNE)
    assert out[0]["prix"]["gazole"] == 1.79 and out[0]["prix"]["sp95"] == 1.89
    assert [x["nom"] for x in out] == ["Total", "Leclerc"]
    assert out[1]["genre"] == "carburant" and out[1]["prix"]["gazole"] == 1.69 and out[1]["id"] == "mef75002"


def test_filtres_et_plafond():
    ls = [{"along_m": i * 1000, "detour_min": d, "ouvert": o} for i, (d, o) in enumerate([(1, True), (6, True), (0, False), (2, None)])]
    assert [x["along_m"] for x in L.filtrer(ls, ouvert_au_passage=True, sans_detour=False, max_=60)] == [0, 1000, 3000]
    assert [x["along_m"] for x in L.filtrer(ls, ouvert_au_passage=False, sans_detour=True, max_=60)] == [0, 2000, 3000]
    assert len(L.filtrer(ls, ouvert_au_passage=False, sans_detour=False, max_=2)) == 2

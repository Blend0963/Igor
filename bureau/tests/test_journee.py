"""Le panneau de l'heure (croquis 221) : la commande `heure` de la prise de la surcouche, et ses règles d'affichage."""
import os
import re

import pytest

from igor_bureau.client import Silence, SiteErreur
from pages_banc import HOSTILE, Banc
from test_surcouche_js import NODE, SERVICES, js

OCC = {"id": "e1", "evenement": "e1", "calendrier": "c1", "titre": "Dentiste " + HOSTILE, "debut": 1700000000000, "fin": 1700003600000,
       "journee": False, "lieu": "Cabinet", "notes": "SECRET", "alerteMin": 30}
CAL = [{"id": "c1", "nom": "Perso", "couleur": "#e5323b", "montre": True}, {"id": "c2", "nom": "Masqué", "couleur": "#ffffff", "montre": False}]


def banc(tmp_path, **kw):
    b = Banc(tmp_path, **kw)
    b.pose("GET", "/site/app/agenda/evenements", {"fuseau": "Europe/Paris", "occurrences": [OCC, {**OCC, "id": "e2", "calendrier": "c2"}, {**OCC, "id": "e3", "calendrier": "inconnu"}]})
    b.pose("GET", "/site/app/agenda/calendriers", {"calendriers": CAL})
    b.j = lambda **a: b.bureau.commander({"commande": "heure", **a}, lambda o: None)
    return b


def test_agenda_reduit_colore_et_sans_calendrier_masque(tmp_path):
    b = banc(tmp_path)
    r = b.j(quoi="agenda", de="2026-12-01", a="2027-01-03")
    assert r["ok"] and [o["couleur"] for o in r["occurrences"]] == ["#e5323b", None]
    assert set(r["occurrences"][0]) == {"titre", "debut", "fin", "journee", "lieu", "couleur"}
    assert "SECRET" not in str(r) and "\x1b" not in str(r) and "\u202e" not in str(r)
    assert [d[0] for d in b.parti()] == ["GET", "GET"]


def test_rappels_actifs_a_venir_tries(tmp_path):
    b = banc(tmp_path)
    un = {"id": "r1", "texte": "Poubelles", "quand": 200, "etat": "actif", "ou": ["maison"]}
    b.pose("GET", "/site/app/rappels", {"rappels": [un, {**un, "id": "r2", "quand": 100, "texte": "Garage"}, {**un, "id": "r3", "etat": "suspendu"}, {**un, "id": "r4", "etat": "passe"}, {**un, "id": "r5", "quand": None},
                                                       {**un, "id": "r6", "quand": 150, "condition": {"entite": "x"}}]})
    assert b.j(quoi="rappels") == {"ok": True, "rappels": [{"texte": "Garage", "quand": 100}, {"texte": "Poubelles", "quand": 200}]}
    b.pose("GET", "/site/app/rappels", {"rappels": [{**un, "id": f"r{i}"} for i in range(60)]})
    assert len(b.j(quoi="rappels")["rappels"]) == 20


def test_meteo_quatre_jours_et_valeurs_fausses(tmp_path):
    b = banc(tmp_path)
    j = {"date": "2026-12-27", "min": 2.4, "max": 6, "code": 3, "lever": 1}
    b.pose("GET", "/site/app/meteo", {"lieu": {"nom": "Maison"}, "departement": "75", "jours": [j, {"date": "x"}, "y", {"date": "2026-12-28", "min": "froid", "max": 900, "code": 400}] + [j] * 9})
    r = b.j(quoi="meteo")
    assert r["jours"][:2] == [{"date": "2026-12-27", "min": 2.4, "max": 6, "code": 3}, {"date": "2026-12-28", "min": None, "max": None, "code": None}]
    assert len(r["jours"]) == 4 and set(r) == {"ok", "jours"}
    assert b.parti() == [("GET", "/site/app/meteo?lieu=maison", None)]


@pytest.mark.parametrize("args", [{}, {"quoi": "notes"}, {"quoi": ["agenda"]}, {"quoi": "agenda"}, {"quoi": "agenda", "de": "2026-01-01", "a": "2026-12-31"},
                                  {"quoi": "agenda", "de": "2026-12-01&x=1", "a": "2026-12-02"}, {"quoi": "meteo", "lieu": "ici"}, {"quoi": "rappels", "id": "r1"}])
def test_formes_fermees(tmp_path, args):
    b = banc(tmp_path)
    assert b.j(**args) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == []


@pytest.mark.parametrize("quoi", ["agenda", "rappels", "meteo"])
def test_verrouille_borne_hors_ligne(tmp_path, quoi):
    a = {"quoi": quoi, **({"de": "2026-12-01", "a": "2026-12-02"} if quoi == "agenda" else {})}
    for n, session in enumerate(("verrouille", "veille", None)):
        b = banc(tmp_path / str(n), session=session)
        assert b.j(**a) == {"ok": False, "erreur": "verrouille"} and b.parti() == []
    b = banc(tmp_path / "borne", admin=False)
    assert b.j(**a) == {"ok": False, "erreur": "pas_le_droit"} and b.parti() == []
    b = banc(tmp_path / "panne")
    b.site.erreur = Silence("rien")
    assert b.j(**a) == {"ok": False, "erreur": "hors_ligne"}
    b.site.erreur = SiteErreur(503, {"error": "SECRET"})
    assert b.j(**a) == {"ok": False, "erreur": "igor_indisponible"}


def test_ni_la_fenetre_maison_ni_celle_des_pages_n_ont_cette_commande(tmp_path):
    b = banc(tmp_path)
    for prise in (b.bureau.commander_fenetre, b.bureau.commander_pages):
        assert prise({"commande": "heure", "quoi": "rappels", "page": "rappels"}, None) == {"ok": False, "erreur": "commande_inconnue"}


# ----- les règles d'affichage (surcouche/services/heure.js) -----
sans_node = pytest.mark.skipif(NODE is None, reason="node absent")


@pytest.fixture(autouse=True)
def fuseau(monkeypatch):
    monkeypatch.setenv("TZ", "Europe/Paris")


def ms(*a):
    import datetime
    import zoneinfo
    return int(datetime.datetime(*a, tzinfo=zoneinfo.ZoneInfo("Europe/Paris")).timestamp() * 1000)


@sans_node
def test_la_grille_commence_un_lundi_et_tient_en_semaines_entieres():
    g = js("heure.js", "grille", 2026, 11)
    assert len(g) == 35 and g[0] == {"cle": "2026-11-30", "jour": 30, "hors": True} and g[1]["cle"] == "2026-12-01" and g[-1]["cle"] == "2027-01-03"
    assert len(js("heure.js", "grille", 2027, 1)) == 28 and len(js("heure.js", "grille", 2026, 7)) == 42       # février 2027, août 2026
    for m in range(12):                                                                                          # les changements d'heure n'y font rien
        cles = [c["cle"] for c in js("heure.js", "grille", 2026, m)]
        assert len(set(cles)) == len(cles) and cles == sorted(cles)


@sans_node
def test_mois_voisin_et_jour_voisin():
    assert js("heure.js", "moisVoisin", 2026, 11, 1) == {"annee": 2027, "mois": 0}
    assert js("heure.js", "moisVoisin", 2026, 0, -1) == {"annee": 2025, "mois": 11}
    assert js("heure.js", "jourVoisin", "2026-03-28", 1) == "2026-03-29" and js("heure.js", "jourVoisin", "2026-03-29", 1) == "2026-03-30"
    assert js("heure.js", "jourVoisin", "2027-01-01", -7) == "2026-12-25"


@sans_node
def test_le_jour_choisi_suit_le_mois_regarde():
    """Sinon le jour choisi sort de la période lue, et le panneau dirait à tort « Aucun événement »."""
    assert js("heure.js", "jourDuMois", 2027, 1, "2026-12-27") == "2027-02-01"
    assert js("heure.js", "jourDuMois", 2026, 11, "2026-12-27") == "2026-12-27"
    assert "Regles.jourDuMois(" in (SERVICES / "Journee.qml").read_text()


@sans_node
def test_les_rendez_vous_d_un_jour():
    soir = {"titre": "Nuit", "debut": ms(2026, 12, 28, 23), "fin": ms(2026, 12, 29, 1), "journee": False}
    entier = {"titre": "Congé", "debut": ms(2026, 12, 29), "fin": ms(2026, 12, 30), "journee": True}
    matin = {"titre": "Dentiste", "debut": ms(2026, 12, 29, 9, 30), "fin": ms(2026, 12, 29, 10, 15), "journee": False}
    sans_fin = {"titre": "Appel", "debut": ms(2026, 12, 29), "fin": None, "journee": False}
    tous = [matin, soir, entier, sans_fin]
    assert [o["titre"] for o in js("heure.js", "duJour", tous, "2026-12-29")] == ["Congé", "Nuit", "Appel", "Dentiste"]
    assert [o["titre"] for o in js("heure.js", "duJour", tous, "2026-12-28")] == ["Nuit"]
    assert js("heure.js", "duJour", tous, "2026-12-30") == []               # la fin d'une journée entière est exclue
    egaux = [{**matin, "titre": t} for t in "DBAC"]
    assert [o["titre"] for o in js("heure.js", "duJour", egaux, "2026-12-29")] == ["A", "B", "C", "D"]
    assert js("heure.js", "horaires", matin, "2026-12-29") == {"de": "09:30", "a": "10:15"}
    assert js("heure.js", "horaires", soir, "2026-12-29") == {"de": "En cours", "a": "01:00"}
    assert js("heure.js", "horaires", soir, "2026-12-28") == {"de": "23:00", "a": ""}
    assert js("heure.js", "horaires", entier, "2026-12-29") == {"de": "Journée", "a": "entière"}
    assert js("heure.js", "horaires", sans_fin, "2026-12-29") == {"de": "00:00", "a": ""}


@sans_node
def test_textes():
    assert js("heure.js", "titreMois", 2026, 11) == "Décembre 2026"
    assert js("heure.js", "titreJour", "2026-12-29") == "Mardi 29 décembre"
    assert js("heure.js", "titreJour", "2027-01-01") == "Vendredi 1er janvier"
    assert js("heure.js", "jourRappel", ms(2026, 12, 27, 20), "2026-12-27") == "Aujourd'hui"
    assert js("heure.js", "jourRappel", ms(2026, 12, 28, 9), "2026-12-27") == "Demain"
    assert js("heure.js", "jourRappel", ms(2026, 12, 29, 20), "2026-12-27") == "Mardi 29 décembre"
    assert js("heure.js", "jourMeteo", "2026-12-27", "2026-12-27") == "Aujourd'hui" and js("heure.js", "jourMeteo", "2026-12-28", "2026-12-27") == "Lundi"
    assert js("heure.js", "degres", -0.4) == "0°" and js("heure.js", "degres", None) == "–" and js("heure.js", "degres", -2) == "\u22122°"
    assert [js("heure.js", "mot", c) for c in (0, 2, 3, 61, 75, 95, 45, None)] == ["Ensoleillé", "Éclaircies", "Nuageux", "Pluie", "Neige", "Orage", "Brouillard", ""]


@sans_node
def test_quatre_jours_de_meteo_a_partir_d_aujourd_hui():
    """Un relevé d'hier encore gardé ne décale rien : la première carte est toujours aujourd'hui."""
    jours = [{"date": f"2026-12-{j}", "min": 1, "max": 2, "code": 3} for j in (26, 27, 28, 29, 30, 31)]
    assert [j["date"][-2:] for j in js("heure.js", "aVenir", jours, "2026-12-27")] == ["27", "28", "29", "30"]
    assert js("heure.js", "aVenir", None, "2026-12-27") == []


@sans_node
def test_le_ciel_a_toujours_un_pictogramme_connu():
    connus = set(re.findall(r"^    (\w+): \"<", (SERVICES.parent / "composants" / "Icones.js").read_text(), re.M))
    assert {js("heure.js", "ciel", c) for c in (0, 2, 45, 61, 75, 81, 86, 95)} == {"soleil", "nuage", "brouillard", "pluie", "neige", "orage"}
    for c in [None, "x", 7, *range(0, 100, 7)]:
        assert js("heure.js", "ciel", c) in connus


def test_le_panneau_est_branche():
    qml = {n: (SERVICES.parent / n).read_text() for n in ("barre/Barre.qml", "panneaux/Calque.qml", "services/Bureau.qml", "services/Journee.qml")}
    assert '"heure"' in qml["services/Bureau.qml"] and 'basculer("heure")' in qml["barre/Barre.qml"] and "heure.visible" in qml["panneaux/Calque.qml"]
    assert "Process" not in qml["services/Journee.qml"] and "execDetached" not in qml["services/Journee.qml"]

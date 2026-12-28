"""Les pages « Bourse », « Actualités », « Coûts » et « Retrouver mon téléphone » vues du service. Chiffres inventés."""
import json

import pytest

from igor_bureau.client import SiteErreur
from pages_banc import HOSTILE, Banc

LIEN = "https://exemple.invalid/article?x=1"


def test_bourse_reduite_et_sans_rien_d_inconnu(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/bourse", {"ok": True, "favoris": ["Valeur A", "Valeur B"] * 10, "introuvables": ["Valeur C"], "note": "indicatif", "graphique": {"x": 1},
                                      "valeurs": [{"nom": "Valeur A " + HOSTILE, "symbole": "VLA", "cours": 12.5, "devise": "EUR", "variation_pct": -1.2, "ouvert": True, "mini": list(range(500)), "lien": LIEN}] * 20})
    r = b.c("bourse", "bourse")
    assert set(r) == {"ok", "valeurs", "favoris", "introuvables", "periodes"} and len(r["valeurs"]) == 8 and len(r["favoris"]) == 8
    v = r["valeurs"][0]
    assert set(v) == {"nom", "symbole", "cours", "devise", "variation", "ouvert", "valeur_du", "mini"} and v["valeur_du"] is None and len(v["mini"]) == 60 and "\x1b" not in v["nom"]
    assert r["periodes"] == ["jour", "3jours", "semaine", "mois", "6mois", "an", "5ans"]


def test_bourse_la_date_d_un_fonds_non_cote_et_rien_d_autre(tmp_path):
    b = Banc(tmp_path)
    fonds = {"nom": "Fonds A1", "symbole": "FR0000000010", "cours": 105.9, "devise": "EUR", "variation_pct": None, "ouvert": False, "mini": []}
    b.pose("GET", "/site/app/bourse", {"ok": True, "valeurs": [{**fonds, "valeur_du": "2026-09-30"}, {**fonds, "valeur_du": "2026-09-30\n" + HOSTILE}, {**fonds, "valeur_du": 3}]})
    assert [v["valeur_du"] for v in b.c("bourse", "bourse")["valeurs"]] == ["2026-09-30", None, None]


def test_bourse_serie_bornee_et_periode_fermee(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/bourse/serie", {"ok": True, "nom": "Valeur A", "symbole": "VLA", "devise": "EUR", "cours": 12.5, "variation_pct": 0.4, "ouvert": False, "periode": "mois",
                                            "points": [{"t": 1000 + i, "o": 1, "h": 2, "l": 0.5, "c": 1.5} for i in range(2000)] + [{"t": "x", "c": 1}, {"t": 1, "c": float("inf")}]})
    r = b.c("bourse", "bourse_serie", nom="Valeur A", periode="mois")
    assert b.parti() == [("GET", "/site/app/bourse/serie?nom=Valeur+A&periode=mois", None)]
    assert len(r["serie"]["points"]) == 600 and r["serie"]["points"][0] == {"t": 1000, "c": 1.5} and r["serie"]["periode"] == "mois"
    for mauvais in ({"nom": "Valeur A", "periode": "siecle"}, {"nom": "x" * 41, "periode": "mois"}, {"nom": "Valeur A"}, {"nom": "Valeur A", "periode": "mois", "source": "x"}):
        assert b.c("bourse", "bourse_serie", **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 1


def test_aucun_lien_ne_passe_bourse_et_actualites(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/bourse/actus", {"ok": True, "actus": [{"titre": "Un titre " + LIEN, "source": "Le Journal", "quand": "2026-12-27T08:00:00Z", "lien": LIEN, "url": LIEN, "image": LIEN}] * 30})
    b.pose("GET", "/site/app/actualites", {"ok": True, "themes": [{"id": "monde", "nom": "Monde", "lien": LIEN, "titres": [{"titre": "Un titre", "source": "Le Journal", "quand": "2026-12-27T08:00:00Z", "lien": LIEN, "image": LIEN}] * 40}] * 30})
    actus, actualites = b.c("bourse", "bourse_actus", nom="Valeur A"), b.c("actualites", "actualites")
    assert len(actus["actus"]) == 6 and set(actus["actus"][0]) == {"titre", "source", "quand"}
    assert len(actualites["themes"]) == 10 and len(actualites["themes"][0]["titres"]) == 12
    assert set(actualites["themes"][0]) == {"id", "nom", "titres"} and set(actualites["themes"][0]["titres"][0]) == {"titre", "source", "quand"}
    # Nulle part un champ de lien ni d'image ; un lien écrit DANS un titre reste du texte (la page ne l'ouvre pas).
    for cle in ("lien", "url", "image", "href", "src"):
        assert f'"{cle}"' not in json.dumps(actus) + json.dumps(actualites)
    assert b.c("actualites", "actualites", theme="monde") == {"ok": False, "erreur": "requete_invalide"}


def test_bourse_chercher_portefeuille_en_lecture_et_suivre(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/bourse/chercher", {"ok": True, "resultats": [{"valeur": "Valeur D", "nom": "Valeur D SA", "place": "Paris", "type": "action", "lien": LIEN}] * 9})
    b.pose("GET", "/site/app/bourse/portefeuille", {"ok": True, "portefeuille": {"devise": "EUR", "manquantes": 0, "total": {"investi": 1000, "valeur": 1100, "plusValue": 100, "plusValuePct": 10, "jourPct": 0.5},
           "lignes": [{"valeur": "Valeur A", "parts": 10, "prixUnitaire": 100, "investi": 1000, "valeurActuelle": 1100, "plusValue": 100, "plusValuePct": 10, "jourPct": 0.5, "devise": "EUR", "compte": "FR76"}] * 12}})
    b.pose("PUT", "/site/app/bourse/valeurs", {"ok": True, "favoris": ["Valeur A", "Valeur D"]})
    assert len(b.c("bourse", "bourse_chercher", q="valeur")["resultats"]) == 6
    p = b.c("bourse", "bourse_portefeuille")["portefeuille"]
    assert len(p["lignes"]) == 8 and "compte" not in p["lignes"][0] and p["total"]["valeur"] == 1100
    assert b.c("bourse", "bourse_suivre", valeurs=["Valeur A", "Valeur D"]) == {"ok": True, "favoris": ["Valeur A", "Valeur D"]}
    assert b.parti()[-1] == ("PUT", "/site/app/bourse/valeurs", {"valeurs": ["Valeur A", "Valeur D"]})
    # Aucune commande n'écrit le portefeuille.
    from igor_bureau.pages import PAGES
    assert not [c for c in PAGES["bourse"] if "portefeuille" in c and c != "bourse_portefeuille"]
    assert not [d for d in b.parti() if d[0] != "GET" and "portefeuille" in d[1]]
    for commande, mauvais in (("bourse_chercher", {"q": "x" * 41}), ("bourse_chercher", {}), ("bourse_suivre", {"valeurs": ["x"] * 9}), ("bourse_suivre", {"valeurs": "x"}), ("bourse_suivre", {"valeurs": [3]}),
                              ("bourse_portefeuille", {"lignes": []})):
        assert b.c("bourse", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}


def test_couts_reduits_et_seuil(tmp_path):
    b = Banc(tmp_path)
    mois = {"mois": "2026-12", "total": 4.2, "alerte": 10, "enCours": True, "projection": 5.1, "precedent": 3.9, "appels": 812,
            "parPorte": [{"porte": "telephone " + HOSTILE, "eur": 2.0}] * 40, "parModele": [{"modele": "modele-a", "eur": 3.1, "jetonsEntree": 1000, "jetonsSortie": 200, "appels": 12, "sansTarif": False, "cle": "sk-x"}] * 80,
            "parJour": [{"jour": "2026-12-01", "eur": 0.1}] * 40, "douzeMois": [{"mois": "2026-01", "eur": 1.0}] * 20, "sansTarif": {"appels": 0, "modeles": []}, "jourLePlusCher": None}
    b.pose("GET", "/site/app/couts", mois)
    b.pose("GET", "/site/app/couts/tarifs", {"tarifs": [{"modele": "modele-a", "entree": 0.4, "sortie": 2.0, "origine": "defaut", "x": 1}] * 80, "cache": 0.1})
    b.pose("PUT", "/site/app/couts/alerte", {"alerte": 15})
    r = b.c("couts", "couts", mois="2026-12")
    assert b.parti() == [("GET", "/site/app/couts?mois=2026-12", None)]
    assert r["total"] == 4.2 and r["alerte"] == 10 and len(r["parPorte"]) == 20 and len(r["parModele"]) == 50 and len(r["parJour"]) == 31 and len(r["douzeMois"]) == 12
    assert set(r["parModele"][0]) == {"modele", "eur", "appels", "sansTarif", "local"} and "\x1b" not in r["parPorte"][0]["porte"]
    assert len(b.c("couts", "couts_tarifs")["tarifs"]) == 50
    assert b.c("couts", "couts_alerte", eur=15) == {"ok": True, "alerte": 15}
    assert b.c("couts", "couts_alerte", eur=None)["ok"]
    assert b.parti()[-2:] == [("PUT", "/site/app/couts/alerte", {"eur": 15}), ("PUT", "/site/app/couts/alerte", {"eur": None})]
    for commande, mauvais in (("couts", {"mois": "2026-13"}), ("couts", {"mois": "décembre"}), ("couts_alerte", {}), ("couts_alerte", {"eur": -1}), ("couts_alerte", {"eur": "15"}), ("couts_alerte", {"eur": True}),
                              ("couts_alerte", {"eur": 1e9}), ("couts_tarifs", {"tarifs": {}})):
        assert b.c("couts", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    # Aucune commande n'écrit les tarifs.
    assert not [d for d in b.parti() if d[0] != "GET" and "tarifs" in d[1]]


def test_telephone_les_quatre_commandes_du_volet_et_des_formes_fermees(tmp_path):
    b = Banc(tmp_path)
    r = b.c("telephone", "telephone")
    assert r["ok"] and r["telephone"]["batterie"] == 64
    assert b.c("telephone", "telephone", position=True)["position"]["etat"] == "fraiche"
    assert b.c("telephone", "sonner") == {"ok": True, "etat": "sonne"}
    assert b.c("telephone", "silence") == {"ok": True}
    assert b.c("telephone", "attente", active=True) == {"ok": True, "attente": True}
    for commande, mauvais in (("telephone", {"position": "oui"}), ("telephone", {"appareil": "x"}), ("sonner", {"fort": True}), ("attente", {}), ("attente", {"active": 1})):
        assert b.c("telephone", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    b.site.tel = None
    assert b.c("telephone", "telephone") == {"ok": False, "erreur": "aucun_telephone"}

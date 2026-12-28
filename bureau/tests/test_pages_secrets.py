"""« Réglages d'Igor » en lecture : devant un site BAVARD (qui rendrait des valeurs de secrets), rien ne passe que
« présente / absente ». Et aucune commande d'écriture n'existe, nulle part, vers `/reglages`."""
import json
import re
from pathlib import Path

from igor_bureau.pages import PAGES
from pages_banc import HOSTILE, Banc

SECRET = "sk-VALEUR-TRES-SECRETE-0123456789"
BAVARD = {
    "valeurs": {"proprietaire": "camille", "langue": "fr", "resume_matin": True, "bourse_valeurs": ["Valeur A", "Valeur B"], "seuil": 12, "cle_api_oubliee": SECRET, "jeton_ha": SECRET,
                "mot_de_passe_nextcloud": SECRET, "hors_schema": SECRET, "objet": {"valeur": SECRET}, "long": "x" * 900, "hostile": HOSTILE},
    "secrets": {"mistral": SECRET, "ntfy": "reglee", "meteo": "vide", "ha": {"valeur": SECRET}, "autre": True},
    "schema": [{"cle": "proprietaire", "famille": "Igor", "titre": "Propriétaire", "aide": "x", "type": "texte", "defaut": "", "redemarrage": False},
               {"cle": "langue", "famille": "Igor", "titre": "Langue", "type": "choix", "defaut": SECRET, "redemarrage": True},
               {"cle": "resume_matin", "famille": "Matin", "titre": "Résumé du matin", "type": "bool"}, {"cle": "bourse_valeurs", "famille": "Bourse", "titre": "Valeurs", "type": "liste"},
               {"cle": "seuil", "famille": "Coûts", "titre": "Seuil", "type": "nombre"}, {"cle": "cle_api_oubliee", "famille": "Igor", "titre": "Une clé rangée par erreur", "type": "texte"},
               {"cle": "jeton_ha", "famille": "Igor", "titre": "Jeton", "type": "texte"}, {"cle": "mot_de_passe_nextcloud", "famille": "Igor", "titre": "Mot de passe", "type": "texte"},
               {"cle": "objet", "famille": "Igor", "titre": "Objet", "type": "texte"}, {"cle": "long", "famille": "Igor", "titre": "Long", "type": "texte"}, {"cle": "hostile", "famille": "Igor", "titre": "Hostile " + HOSTILE, "type": "texte"}],
    "secretsSchema": [{"cle": "mistral", "titre": "Clé Mistral", "aide": SECRET, "valeur": SECRET}, {"cle": "ntfy", "titre": "Jeton ntfy"}, {"cle": "meteo", "titre": "Clé météo"}, {"cle": "ha", "titre": "Jeton HA"}, {"cle": "autre", "titre": "Autre"}],
    "historique": [{"par": "camille", "valeur": SECRET}], "redemarrageAttendu": True, "valeur": SECRET, "token": SECRET,
}


def test_devant_un_site_bavard_aucune_valeur_de_secret_ne_passe(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/reglages/coeur", BAVARD)
    b.pose("GET", "/site/app/reglages/cles", {"ok": True, "keys": [{"name": "mapbox", "label": "Mapbox", "group": "Cartes", "set": True, "value": SECRET}, {"name": "tomtom", "label": "TomTom", "set": SECRET},
                                                                {"name": "here", "label": "HERE", "set": False, "apercu": SECRET[-4:]}]})
    r, cles = b.c("reglages", "reglages"), b.c("reglages", "reglages_cles")
    tout = json.dumps([r, cles, b.morceaux], ensure_ascii=False) + b.journal.tout()
    assert SECRET not in tout and SECRET[-4:] not in tout and "sk-" not in tout
    assert set(r) == {"ok", "familles", "secrets", "redemarrageAttendu"} and r["redemarrageAttendu"] is True
    assert r["secrets"] == [{"cle": "mistral", "libelle": "Clé Mistral", "present": True}, {"cle": "ntfy", "libelle": "Jeton ntfy", "present": True}, {"cle": "meteo", "libelle": "Clé météo", "present": False},
                            {"cle": "ha", "libelle": "Jeton HA", "present": True}, {"cle": "autre", "libelle": "Autre", "present": True}]
    valeurs = {v["cle"]: v for f in r["familles"] for v in f["valeurs"]}
    assert [f["nom"] for f in r["familles"]] == ["Igor", "Matin", "Bourse", "Coûts"]
    assert valeurs["proprietaire"]["valeur"] == "camille" and valeurs["resume_matin"]["valeur"] == "Activé" and valeurs["bourse_valeurs"]["valeur"] == "Valeur A, Valeur B" and valeurs["seuil"]["valeur"] == "12"
    # Un réglage dont le nom sent le secret n'est jamais montré, même rangé parmi les réglages ordinaires.
    for cle in ("cle_api_oubliee", "jeton_ha", "mot_de_passe_nextcloud"):
        assert valeurs[cle]["valeur"] == "(masqué)"
    assert "hors_schema" not in valeurs and valeurs["objet"]["valeur"] == "" and len(valeurs["long"]["valeur"]) == 200 and "\x1b" not in json.dumps(r)
    assert set(valeurs["langue"]) == {"cle", "libelle", "valeur", "redemarrage"} and valeurs["langue"]["redemarrage"] is True
    assert cles == {"ok": True, "cles": [{"nom": "Mapbox", "groupe": "Cartes", "present": True}, {"nom": "TomTom", "groupe": "", "present": False}, {"nom": "HERE", "groupe": "", "present": False}]}


def test_les_reglages_n_ont_que_des_lectures(tmp_path):
    assert PAGES["reglages"] == ("reglages", "reglages_cles")
    b = Banc(tmp_path)
    for commande in PAGES["reglages"]:
        assert b.c("reglages", commande, valeur="x") == {"ok": False, "erreur": "requete_invalide"}
        assert b.c("reglages", commande, cle="mistral") == {"ok": False, "erreur": "requete_invalide"}
        b.c("reglages", commande)
    assert b.parti() and all(d[0] == "GET" and d[2] is None for d in b.parti())


def test_aucune_ecriture_vers_les_reglages_dans_tout_le_service():
    """Dans le code du service entier : `/reglages` n'apparaît que dans le module de lecture, et seulement en GET."""
    paquet = Path(__file__).resolve().parents[1] / "igor_bureau"
    for fichier in paquet.rglob("*.py"):
        source = fichier.read_text(encoding="utf-8")
        if "/reglages" in source:
            assert fichier.name == "reglages.py", fichier
            assert not re.search(r'"(PUT|POST|PATCH|DELETE)"', source), "une écriture vers les réglages"


def test_le_client_ne_laisse_passer_qu_une_adresse_de_page_bien_formee():
    import pytest
    from fauxsite import FauxOuvrir, Reponse
    from igor_bureau.client import Site
    from igor_bureau.signature import Cle
    ouvrir = FauxOuvrir(Reponse(200, {"ok": True}), Reponse(204))
    site = Site("igor.exemple.fr", ouvrir=ouvrir, cle=Cle.creer(), device_id="a" * 24)
    assert site.page("GET", "/site/app/memoire?q=th%C3%A9&categorie=identity") == {"ok": True}
    assert site.page("DELETE", "/site/app/notes/n-12345678") == {}
    d = ouvrir.demandes[0]
    assert d["url"] == "https://igor.exemple.fr/site/app/memoire?q=th%C3%A9&categorie=identity" and any(k.lower().startswith("x-igor") for k in d["entetes"])
    for chemin in ("/site/api/memoire", "/site/app/../api/x", "//ailleurs.exemple/site/app/x", "/site/app/notes/a b", "/site/app/x#y", "/site/app/x?y=z w", "https://ailleurs.exemple/site/app/x", "/site/app/x\r\nHost: y", "/site/app/"):
        with pytest.raises(ValueError):
            site.page("GET", chemin)
    with pytest.raises(ValueError):
        site.page("TRACE", "/site/app/memoire")
    assert len(ouvrir.demandes) == 2

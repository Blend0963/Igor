"""Une réponse composée d'Igor réduite à des blocs simples (igor_bureau/blocs.py), de l'en-tête jusqu'à la prise."""
import json
import pathlib

import pytest

from igor_bureau.blocs import ENTETE, PIECES, TAILLE_MAX, composition_propre
from igor_bureau.client import SiteErreur
from test_client import Reponse, site, verifie
from test_fils import FIL, banc
from igor_bureau.signature import Cle

EXEMPLES = pathlib.Path(__file__).resolve().parents[2] / "server" / "src" / "home-mind-server" / "src" / "pieces" / "exemples"
JETON = "AbCdEfGhIjKlMnOpQrStUv"
T = {"id": "p0000000001", "type": "tableau", "sorte": "composee", "ref": {"titre": "Factures", "colonnes": ["Mois", "Montant"], "lignes": [["Octobre", 62.5], ["Novembre"]]}, "donnees": {}}


def compo(*pieces, **plus):
    return {"v": 1, "phrase": "", "pieces": list(pieces), "suite": [], **plus}


def exemple(nom):
    if not EXEMPLES.is_dir():
        pytest.skip("le dossier bureau/ seul")
    return composition_propre(json.loads((EXEMPLES / f"{nom}.json").read_text(encoding="utf-8")))


@pytest.mark.parametrize("nom,forme", [("tableau", "tableau"), ("graphique-valeurs", "graphe"), ("texte", "texte"), ("question", "question"), ("recette", "etapes"),
                                       ("meteo", "lignes"), ("passages", "lignes"), ("appareils", "lignes"), ("commandes", "lignes")])
def test_les_exemples_du_contrat_se_dessinent(nom, forme):
    assert [b["t"] for b in exemple(nom)["blocs"]] == [forme]


def test_les_exemples_portent_ce_qu_on_doit_lire():
    meteo = exemple("meteo")
    assert meteo["blocs"][0]["grand"] == "8°" and meteo["blocs"][0]["sous"] == "Couvert · ressentie 5°"
    assert meteo["blocs"][0]["lignes"][0] == {"nom": "Ven. 12", "detail": "Pluie", "etat": "3° / 9°", "actif": None, "jeton": ""}
    assert meteo["blocs"][0]["boutons"] == [] and meteo["suite"][0]["libelle"] == "Et demain ?"          # « local » n'existe pas ici
    appareils = exemple("appareils")
    assert [(x["nom"], x["etat"], x["actif"], len(x["jeton"])) for x in appareils["blocs"][0]["lignes"]] == [("Salon", "Allumé", True, 22), ("Cuisine", "Éteint", False, 22)]
    assert appareils["suite"] == [{"libelle": "Tout éteindre", "jeton": "ZzCdEfGhIjKlMnOpQrStUv", "texte": ""}]
    assert exemple("passages")["blocs"][0]["lignes"][0]["etat"] == "3 min (+2)"
    assert exemple("graphique-valeurs")["blocs"][0]["series"] == [{"nom": "Électricité", "valeurs": [12, 9.5, 11]}]


def test_un_tableau_garde_ses_colonnes_et_ses_nombres_a_la_francaise():
    b = composition_propre(compo(T))["blocs"][0]
    assert b["lignes"] == [["Octobre", "62,5"], ["Novembre", ""]] and b["boutons"] == []


@pytest.mark.parametrize("brute", [None, 3, "x", [], {}, {"v": 2, "pieces": [T]}, compo(), compo({"type": "tableau"}), compo({**T, "ref": 3}), compo({**T, "type": ["tableau"]}),
                                   compo({**T, "ref": {"colonnes": [], "lignes": [[]]}}), {"v": 1, "pieces": "x", "suite": "y"}])
def test_une_composition_de_mauvaise_forme_ne_donne_rien(brute):
    assert composition_propre(brute) is None


@pytest.mark.parametrize("genre", ["vignette", "page", "camera", "explorer", "onglet", "fiche", "musique", "formulaire", "inconnu"])
def test_une_piece_non_annoncee_est_jetee(genre):
    assert genre not in PIECES and composition_propre(compo({**T, "type": genre, "donnees": {"url": "https://exemple.invalid", "config": {}}})) is None


def test_les_textes_sont_nettoyes_et_les_boutons_de_forme_fermee():
    sale = {**T, "ref": {"titre": "A\x1b[2J\u202eB", "colonnes": ["<b>x</b>"], "lignes": [["\x07y\nz"]]},
            "boutons": [{"libelle": "Aller", "genre": "ouvrir", "cible": {"url": "https://exemple.invalid"}}, {"libelle": "Agir", "genre": "action", "jeton": "../x"},
                        {"libelle": "Oui", "genre": "action", "jeton": JETON, "service": "lock.unlock", "texte": "light.turn_off : light.salon\x1b"}, {"libelle": "Encore", "genre": "demande", "texte": "Encore\x1b"}]}
    b = composition_propre(compo(sale))["blocs"][0]
    assert b["titre"] == "A[2JB" and b["colonnes"] == ["<b>x</b>"] and b["lignes"] == [["y z"]]
    assert b["boutons"] == [{"libelle": "Oui", "jeton": JETON, "texte": "light.turn_off : light.salon"}, {"libelle": "Encore", "texte": "Encore"}]


def test_la_taille_est_bornee():
    gros = {**T, "ref": {"titre": "", "colonnes": ["c"] * 50, "lignes": [["é" * 5000] * 50] * 500}}
    c = composition_propre(compo(*[gros] * 40))
    assert c is None or len(json.dumps(c, ensure_ascii=False).encode()) <= TAILLE_MAX + 1024
    petits = composition_propre(compo(*[T] * 40, suite=[{"libelle": "x", "genre": "demande", "texte": "y"}] * 40))
    assert len(petits["blocs"]) == 6 and len(petits["suite"]) == 4


def test_ce_que_le_texte_dessine_deja_n_est_pas_montre_deux_fois():
    g = {"type": "graphique-valeurs", "ref": {"type": "pie", "labels": ["a", "b"], "series": [{"name": "", "data": [1, None]}]}}
    assert composition_propre(compo(g), "Voici :\n```chart\n{}\n```") is None
    assert composition_propre(compo(g), "Voici.")["blocs"][0]["genre"] == "pie"


# --- le client : l'en-tête part, la composition revient -----------------------------------------------------

def test_le_pc_annonce_ce_qu_il_dessine_et_rend_la_composition():
    cle, recues = Cle.creer(), []
    s, o = site(Reponse(200, lignes=[json.dumps({"fin": {"answer": "Voilà.", "composition": compo(T)}}) + "\n"]), cle=cle)
    assert s.parler("mes factures", lambda m: None, compose=recues.append) == "Voilà." and recues == [compo(T)]
    verifie(cle, o.demandes[0], "/site/app/igor/ask", "POST")
    assert {k.lower(): v for k, v in o.demandes[0]["entetes"].items()}["x-igor-pieces"] == ENTETE


def test_un_bouton_n_envoie_que_son_jeton():
    s, o = site(Reponse(200, corps={"ok": True, "message": "Fait."}))
    assert s.piece_agir(JETON) == {"ok": True, "message": "Fait."} and json.loads(o.demandes[0]["corps"]) == {"jeton": JETON}
    for faux in ("", None, "x", JETON + "\n", "../" + JETON[3:]):
        with pytest.raises(ValueError):
            s.piece_agir(faux)
    assert len(o.demandes) == 1


# --- la prise ----------------------------------------------------------------------------------------------

def test_la_prise_rend_les_blocs_dans_la_conversation_et_dans_un_fil(tmp_path):
    b, s = banc(tmp_path)
    s.composition = compo(T)
    r = b.commander({"commande": "parler", "texte": "mes factures"}, lambda o: None)
    assert r["ok"] and r["composition"]["blocs"][0]["titre"] == "Factures"
    s.fin_fil = {"texte": "Voilà.", "interrompu": False, "composition": compo(T)}
    assert b.commander({"commande": "fil_message", "id": FIL, "texte": "x"}, lambda o: True)["composition"]["blocs"][0]["t"] == "tableau"
    s.reponse_fil = {"id": FIL, "titre": "T", "messages": [{"role": "user", "texte": "x", "a": 1, "composition": compo(T)}, {"role": "assistant", "texte": "y", "a": 2, "composition": compo(T)}]}
    m = b.commander({"commande": "fil", "id": FIL}, lambda o: None)["fil"]["messages"]
    assert "composition" not in m[0] and m[1]["composition"]["blocs"][0]["t"] == "tableau"


def test_la_prise_agit_sans_jamais_confirmer(tmp_path):
    b, s = banc(tmp_path)
    s.reponse_agir = {"ok": True, "message": "Salon\x1b éteint"}
    assert b.commander({"commande": "piece_agir", "jeton": JETON}, lambda o: None) == {"ok": True, "message": "Salon éteint"}
    s.reponse_agir = {"ok": False, "confirmer": "Ouvrir le portail ?", "nonce": JETON}
    assert b.commander({"commande": "piece_agir", "jeton": JETON}, lambda o: None) == {"ok": False, "erreur": "a_confirmer"}
    n = len(s.appels)
    for faux in ({"jeton": "x"}, {}, {"jeton": JETON, "confirme": True}, {"jeton": JETON, "nonce": JETON}, {"jeton": JETON, "valeur": 3}):
        assert b.commander({"commande": "piece_agir", **faux}, lambda o: None) == {"ok": False, "erreur": "requete_invalide"}
    b._ecran_verrouille = lambda: True
    assert b.commander({"commande": "piece_agir", "jeton": JETON}, lambda o: None)["erreur"] == "verrouille" and len(s.appels) == n


@pytest.mark.parametrize("statut,code", [(404, "expire"), (403, "pas_le_droit"), (429, "trop_de_demandes"), (502, "igor_indisponible")])
def test_un_bouton_refuse_se_dit_en_code_court(tmp_path, statut, code):
    b, s = banc(tmp_path)

    def refuser(jeton):
        raise SiteErreur(statut)
    s.piece_agir = refuser
    assert b.commander({"commande": "piece_agir", "jeton": JETON}, lambda o: None) == {"ok": False, "erreur": code}

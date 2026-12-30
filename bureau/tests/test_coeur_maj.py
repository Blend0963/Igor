"""Mettre à jour le serveur d'Igor depuis le volet : la commande `igor_maj` de la prise de la surcouche, et ce que la ligne en dit."""
import pytest

from igor_bureau.client import SiteErreur
from pages_banc import HOSTILE, Banc
from test_surcouche_js import NODE, js

ETAT = {"id": "0123456789abcdef", "phase": "repos", "code": "ok", "de": "0.129.0", "vers": "0.130.0", "depuis": 1, "retour": "aucun"}
VUE = {"installee": "0.130.0", "disponible": "0.131.0", "verifiee_a": 1, "a_jour": False, "service": "pret", "etat": ETAT, "journal": [{"par": "SECRET"}]}
JETON = "a" * 32
L, P, I = "/site/app/maj/igor/etat", "/site/app/maj/igor/preparer", "/site/app/maj/igor/lancer"


def banc(tmp_path, reponse=True, **kw):
    b = Banc(tmp_path, question=lambda *a: (b.questions.append(a[:2]), reponse)[1], **kw)
    b.questions = []
    b.pose("GET", L, {"ok": True, "igor": VUE})
    b.pose("POST", P, {"ok": True, "jeton": JETON, "de": "0.130.0", "vers": "0.131.0", "expire_dans_s": 120})
    b.pose("POST", I, {"ok": True, "id": "fedcba9876543210", "vers": "0.131.0"})
    b.m = lambda **a: b.bureau.commander({"commande": "igor_maj", **a}, lambda o: None)
    return b


def test_l_etat_reduit(tmp_path):
    b = banc(tmp_path)
    assert b.m(quoi="etat") == {"ok": True, "installee": "0.130.0", "disponible": "0.131.0", "aJour": False, "service": "pret", "enCours": False,
                                "id": ETAT["id"], "code": "ok", "phase": "repos", "vers": "0.130.0"}
    assert b.parti() == [("GET", L, None)] and b.questions == []
    b.pose("GET", L, {"igor": {**VUE, "etat": {**ETAT, "phase": "redemarrage"}}})
    assert b.m(quoi="etat")["enCours"] is True


@pytest.mark.parametrize("igor", [None, "x", {}, {"installee": HOSTILE, "disponible": 3, "service": HOSTILE, "a_jour": "oui", "etat": {"id": HOSTILE, "phase": HOSTILE, "code": [], "vers": "9"}}])
def test_un_etat_faux_ne_montre_rien(tmp_path, igor):
    b = banc(tmp_path)
    b.pose("GET", L, {"igor": igor})
    assert b.m(quoi="etat") == {"ok": True, "installee": None, "disponible": None, "aJour": False, "service": "absent", "enCours": False,
                                "id": None, "code": None, "phase": None, "vers": None}


def test_installer_pose_la_question_du_service_puis_lance(tmp_path):
    b = banc(tmp_path)
    assert b.m(quoi="installer") == {"ok": True, "id": "fedcba9876543210", "vers": "0.131.0"}
    assert b.parti() == [("POST", P, {}), ("POST", I, {"jeton": JETON})]
    (sorte, detail), = b.questions
    assert sorte == "action" and "0.130.0" in detail["question"] and "0.131.0" in detail["question"] and JETON not in str(detail)


def test_sans_accord_rien_ne_part(tmp_path):
    b = banc(tmp_path, reponse=False)
    assert b.m(quoi="installer") == {"ok": False, "erreur": "annule"}
    assert [d[1] for d in b.parti()] == [P]
    b = Banc(tmp_path)             # une installation sans la fenêtre de question
    assert b.bureau.commander({"commande": "igor_maj", "quoi": "installer"}, None) == {"ok": False, "erreur": "sans_confirmation"} and b.parti() == []


@pytest.mark.parametrize("statut, mot, code", [(409, "à jour", "maj_a_jour"), (409, "en cours", "maj_en_cours"), (409, "intervention", "maj_intervention"), (503, "service absent", "maj_intervention"),
                                               (502, "version illisible", "maj_illisible"), (429, "too soon", "trop_de_demandes"), (403, "not allowed", "pas_le_droit"), (403, "jeton refusé", "maj_expiree"),
                                               (409, HOSTILE, "conflit"), (500, None, "igor_indisponible")])
def test_les_refus_du_site_en_codes_courts(tmp_path, statut, mot, code):
    for chemin in (P, I):
        b = banc(tmp_path)
        b.pose("POST", chemin, SiteErreur(statut, {"error": mot}))
        assert b.m(quoi="installer") == {"ok": False, "erreur": code}


def test_une_reponse_perdue_au_lancement_ne_dit_pas_non_lancee(tmp_path):
    for chemin, code in ((P, "hors_ligne"), (I, "maj_incertaine")):
        b = banc(tmp_path)
        b.pose("POST", chemin, SiteErreur(0, None))
        assert b.m(quoi="installer") == {"ok": False, "erreur": code}


@pytest.mark.parametrize("faux", [{"jeton": "x"}, {"de": HOSTILE}, {"vers": None}])
def test_une_preparation_fausse_ne_demande_rien(tmp_path, faux):
    b = banc(tmp_path)
    b.pose("POST", P, {"jeton": JETON, "de": "0.130.0", "vers": "0.131.0", **faux})
    assert b.m(quoi="installer")["ok"] is False and b.questions == [] and len(b.parti()) == 1


@pytest.mark.parametrize("args", [{}, {"quoi": "lancer"}, {"quoi": ["etat"]}, {"quoi": "installer", "vers": "0.1.0"}, {"quoi": "etat", "jeton": JETON}])
def test_formes_fermees(tmp_path, args):
    b = banc(tmp_path)
    assert b.m(**args) == {"ok": False, "erreur": "requete_invalide"} and b.parti() == []


@pytest.mark.parametrize("quoi", ["etat", "installer"])
def test_verrouille_ou_borne_rien_ne_part(tmp_path, quoi):
    for kw, code in (({"session": "verrouille"}, "verrouille"), ({"admin": False}, "pas_le_droit")):
        b = banc(tmp_path, **kw)
        assert b.m(quoi=quoi) == {"ok": False, "erreur": code} and b.parti() == [] and b.questions == []


def test_aucune_fenetre_n_a_cette_commande(tmp_path):
    b = banc(tmp_path)
    for prise in (b.bureau.commander_fenetre, b.bureau.commander_pages, b.bureau.commander_homelab):
        assert prise({"commande": "igor_maj", "quoi": "installer", "page": "homelab"}, None) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.parti() == []


# ----- la ligne du volet -----
O = {"installee": "0.130.0", "disponible": "0.131.0", "aJour": False, "service": "pret", "enCours": False, "id": "a", "code": "ok", "phase": "repos", "vers": "0.130.0"}
S = {"id": "b", "vers": "0.131.0"}


@pytest.mark.skipif(NODE is None, reason="node absent")
@pytest.mark.parametrize("o, suivi, detail, bouton, fini", [
    (O, None, "Version 0.131.0 disponible", True, ""),
    ({**O, "aJour": True, "disponible": "0.130.0"}, None, "À jour", False, ""),
    ({**O, "disponible": None}, None, "Dernière version non vérifiée", False, ""),
    ({**O, "service": "ancien"}, None, "Version 0.131.0 à installer sur le serveur", False, ""),
    (O, S, "Mise à jour demandée", False, ""),
    ({**O, "enCours": True, "phase": "telechargement", "id": "b"}, S, "Téléchargement en cours", False, ""),
    ({**O, "enCours": True, "phase": "redemarrage"}, None, "Redémarrage en cours", False, ""),
    ({**O, "installee": "0.131.0", "aJour": True, "id": "b", "phase": "fait"}, S, "À jour", False, "ok"),
    ({**O, "id": "b", "phase": "echec", "code": "image-absente", "vers": "0.131.0"}, S, "Version 0.131.0 pas encore publiée", True, "echec"),
    ({**O, "phase": "echec", "code": "retour-fait", "vers": "0.131.0"}, None, "Échec, version précédente rétablie", True, ""),
    ({**O, "phase": "echec", "code": "retour-fait", "vers": "0.130.0"}, None, "Version 0.131.0 disponible", True, ""),      # l'échec d'une autre version
    ({**O, "phase": "panne", "code": "inconnu", "vers": "0.131.0"}, None, "Échec de la mise à jour", True, "")])
def test_la_ligne(o, suivi, detail, bouton, fini):
    assert js("systeme.js", "serveurIgor", o, suivi) == {"nom": "Serveur d'Igor " + o["installee"], "detail": detail, "bouton": bouton, "fini": fini}


@pytest.mark.skipif(NODE is None, reason="node absent")
def test_pas_de_ligne_sans_version():
    assert js("systeme.js", "serveurIgor", None, None) is None and js("systeme.js", "serveurIgor", {**O, "installee": None}, None) is None

"""Le client du site : les routes du contrat (plan du lot 1), signées, en HTTPS."""
import base64
import json
import urllib.error

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from fauxsite import FauxOuvrir, Reponse
from igor_bureau.client import CodeFaux, Interrompu, Refuse, Silence, Site, SiteErreur, TropDEssais
from igor_bureau.signature import Cle, chaine

ID = "0123456789abcdef01234567"
T0 = 1_700_000_000.0


def site(*reponses, cle=None):
    o = FauxOuvrir(*reponses)
    return Site("Igor.Exemple.fr", ouvrir=o, now=lambda: T0, cle=cle or Cle.creer(), device_id=ID), o


def verifie(cle, demande, chemin, methode):
    h = demande["entetes"]
    assert demande["url"] == f"https://igor.exemple.fr{chemin}"
    assert demande["methode"] == methode
    texte = chaine(ID, methode, "igor.exemple.fr", chemin, int(h["X-Igor-Time"]), h["X-Igor-Nonce"], demande["corps"])
    pub = serialization.load_der_public_key(base64.b64decode(cle.publique_b64()))
    pub.verify(base64.b64decode(h["X-Igor-Signature"]), texte.encode(), ec.ECDSA(hashes.SHA256()))


def test_etat_poste_signe_tel_quel():
    cle = Cle.creer()
    s, o = site(Reponse(200, {"ok": True}), cle=cle)
    corps = {"presence": "actif", "maison": True, "batterie": 80, "enCharge": False, "visio": False}
    s.envoyer_etat(corps)
    verifie(cle, o.demandes[0], "/site/app/bureau/etat", "POST")
    assert json.loads(o.demandes[0]["corps"]) == corps
    assert o.demandes[0]["entetes"]["Content-Type"] == "application/json"


@pytest.mark.parametrize("appel,chemin,methode,corps", [
    (lambda s: s.telephone(), "/site/app/bureau/telephone", "GET", None),
    (lambda s: s.position(), "/site/app/bureau/telephone/position", "POST", {}),
    (lambda s: s.sonner(), "/site/app/bureau/telephone/sonner", "POST", {}),
    (lambda s: s.silence(), "/site/app/bureau/telephone/silence", "POST", {}),
    (lambda s: s.attente(True), "/site/app/bureau/telephone/attente", "POST", {"active": True}),
    (lambda s: s.concentration(), "/site/app/bureau/concentration", "GET", None),
    (lambda s: s.regler_concentration(True, 60), "/site/app/bureau/concentration", "POST", {"active": True, "duree": 60}),
    (lambda s: s.regler_concentration(True), "/site/app/bureau/concentration", "POST", {"active": True}),
    (lambda s: s.regler_concentration(False), "/site/app/bureau/concentration", "POST", {"active": False}),
])
def test_les_routes_du_contrat(appel, chemin, methode, corps):
    cle = Cle.creer()
    s, o = site(Reponse(200, {"x": 1}), cle=cle)
    assert appel(s) == {"x": 1}
    verifie(cle, o.demandes[0], chemin, methode)
    if corps is None:
        assert o.demandes[0]["corps"] == b""
    else:
        assert json.loads(o.demandes[0]["corps"]) == corps


@pytest.mark.parametrize("duree", [30, 0, -1, "60", True, 61])
def test_concentration_refuse_une_autre_duree(duree):
    s, o = site()
    with pytest.raises(ValueError):
        s.regler_concentration(True, duree)
    assert o.demandes == []


def test_la_position_attend_plus_longtemps_que_le_site():
    s, o = site(Reponse(200, {"etat": "hors_ligne", "position": None}))
    s.position()
    assert o.demandes[0]["timeout"] >= 30   # le site attend le téléphone 25 s


def test_aucun_telephone_est_une_erreur_404_lisible():
    s, _ = site(Reponse(404, {"error": "aucun_telephone"}))
    with pytest.raises(SiteErreur) as e:
        s.telephone()
    assert e.value.statut == 404 and e.value.corps == {"error": "aucun_telephone"}


def test_refuse_et_horloge():
    serveur = int(T0 * 1000) + 3_600_000
    s, o = site(Reponse(401, {"error": "clock", "serverTime": serveur}), Reponse(200, {"id": ID}), Reponse(401, {"error": "refused"}))
    assert s.moi() == {"id": ID}
    assert o.demandes[1]["entetes"]["X-Igor-Time"] == str(serveur)
    assert s.maintenant_ms() == serveur
    with pytest.raises(Refuse):
        s.moi()


@pytest.mark.parametrize("hote", ["exemple.fr/../x", "exemple.fr:8080", "", "exemple fr", "user@exemple.fr", "http://exemple.fr", "a..b"])
def test_hote_refuse(hote):
    with pytest.raises(ValueError):
        Site(hote, ouvrir=FauxOuvrir())


def test_appairer_non_signe_code_normalise():
    cle = Cle.creer()
    o = FauxOuvrir(Reponse(200, {"deviceId": ID}))
    s = Site("igor.exemple.fr", ouvrir=o)
    assert s.appairer("abc-def-ghi", cle) == ID
    d = o.demandes[0]
    assert d["url"] == "https://igor.exemple.fr/site/app/pair" and d["methode"] == "POST"
    assert json.loads(d["corps"]) == {"code": "ABCDEFGHI", "publicKey": cle.publique_b64()}
    assert "X-Igor-Signature" not in d["entetes"]


def test_appairer_les_refus():
    s = Site("igor.exemple.fr", ouvrir=FauxOuvrir(Reponse(403, {}), Reponse(429, {}), Reponse(200, {"deviceId": "../x"})))
    with pytest.raises(CodeFaux):
        s.appairer("ABCDEFGHI", Cle.creer())
    with pytest.raises(TropDEssais):
        s.appairer("ABCDEFGHI", Cle.creer())
    with pytest.raises(SiteErreur):
        s.appairer("ABCDEFGHI", Cle.creer())
    with pytest.raises(ValueError):
        s.appairer("ABC", Cle.creer())


def test_recu_par_paquets_de_100():
    s, o = site(Reponse(200, {}), Reponse(200, {}))
    s.recu([f"i{n}" for n in range(150)])
    assert [len(json.loads(d["corps"])["ids"]) for d in o.demandes] == [100, 50]
    assert o.demandes[0]["url"].endswith("/site/app/recu")


def test_evenements_signes_decoupes_et_silence():
    cle = Cle.creer()
    flux = Reponse(200, lignes=[": ouvert\n", "\n", "event: ordre\n", 'data: {"id":"1"}\n', "\n"], erreur_apres=TimeoutError("timed out"))
    s, o = site(flux, cle=cle)
    it = s.evenements()
    assert next(it) == ("ordre", {"id": "1"})
    with pytest.raises(Silence):
        next(it)
    verifie(cle, o.demandes[0], "/site/app/evenements", "GET")
    assert o.demandes[0]["timeout"] == 45


def test_reseau_coupe_leve_siteerreur():
    s, _ = site(urllib.error.URLError("pas de réseau"))
    with pytest.raises(SiteErreur):
        s.telephone()


# --- parler à Igor au clavier : la route du téléphone, POST /site/app/igor/ask, en flux ---

def test_parler_en_flux_rend_les_morceaux_puis_la_reponse():
    cle = Cle.creer()
    morceaux = []
    s, o = site(Reponse(200, lignes=['{"texte":"Bon"}\n', '{"texte":"jour."}\n', '{"fin":{"answer":"Bonjour.","actions":[]}}\n']), cle=cle)
    assert s.parler("salut à toi", morceaux.append) == "Bonjour."
    assert morceaux == ["Bon", "jour."]
    verifie(cle, o.demandes[0], "/site/app/igor/ask", "POST")
    # Un tour ÉCRIT : pas de `voix`, la réponse garde le style d'un fil.
    assert json.loads(o.demandes[0]["corps"]) == {"text": "salut à toi", "flux": True}


def test_une_question_dite_le_dit_au_site():
    s, o = site(Reponse(200, lignes=['{"answer":"Oui.","actions":[]}']))
    assert s.parler("tu es là ?", lambda t: None, voix=True) == "Oui."
    assert json.loads(o.demandes[0]["corps"]) == {"text": "tu es là ?", "flux": True, "voix": True}


@pytest.mark.parametrize("corps", ["", "<html>erreur</html>", {}])
def test_ce_qui_n_est_pas_un_son_est_refuse(corps):
    s, _ = site(Reponse(200, corps=corps))
    with pytest.raises(SiteErreur):
        s.dire("Bonjour.")


def test_parler_lit_une_reponse_d_un_bloc():
    s, _ = site(Reponse(200, lignes=['{"answer":"Fait.","actions":[]}']))
    assert s.parler("allume", lambda t: None) == "Fait."


@pytest.mark.parametrize("lignes", [['{"texte":"a"}\n', '{"erreur":"igor unavailable"}\n'], ['{"texte":"a"}\n'], ["pas du json\n"]])
def test_parler_sans_fin_est_une_erreur(lignes):
    s, _ = site(Reponse(200, lignes=lignes))
    with pytest.raises(SiteErreur):
        s.parler("x", lambda t: None)


@pytest.mark.parametrize("texte", ["", "   ", "x" * 2001, None, 3])
def test_parler_refuse_un_texte_vide_ou_trop_long(texte):
    s, o = site()
    with pytest.raises(ValueError):
        s.parler(texte, lambda t: None)
    assert o.demandes == []


@pytest.mark.parametrize("ligne", ['{"fin":{"answer":"","arrete":true}}', '{"answer":"","arrete":true}'])
def test_une_question_arretee_n_est_pas_une_erreur(ligne):
    s, _ = site(Reponse(200, lignes=['{"texte":"Il ét"}\n', ligne + "\n"]))
    with pytest.raises(Interrompu):
        s.parler("raconte", lambda t: None)


@pytest.mark.parametrize("corps, vrai", [({"arretes": 1}, True), ({"arretes": 0}, False), ({}, False)])
def test_arreter_la_question_en_cours(corps, vrai):
    cle = Cle.creer()
    s, o = site(Reponse(200, corps=corps), cle=cle)
    assert s.parler_arreter() is vrai
    verifie(cle, o.demandes[0], "/site/app/bureau/igor/arreter", "POST")

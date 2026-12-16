import base64
import json
import urllib.error

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from fauxsite import FauxOuvrir, Reponse
from igor_mur.client import CodeFaux, Refuse, Silence, Site, SiteErreur, TropDEssais
from igor_mur.signature import Cle, chaine

ID = "0123456789abcdef01234567"
T0 = 1_700_000_000.0


def site(*reponses, now=lambda: T0, cle=None):
    o = FauxOuvrir(*reponses)
    s = Site("Igor.Exemple.fr", ouvrir=o, now=now)
    s.cle = cle or Cle.creer()
    s.device_id = ID
    return s, o


def verifie(cle, demande, hote="igor.exemple.fr", chemin="/site/app/me"):
    h = demande["entetes"]
    assert demande["url"] == f"https://{hote}{chemin}"
    texte = chaine(ID, demande["methode"], hote, chemin, int(h["X-Igor-Time"]), h["X-Igor-Nonce"], demande["corps"])
    pub = serialization.load_der_public_key(base64.b64decode(cle.publique_b64()))
    pub.verify(base64.b64decode(h["X-Igor-Signature"]), texte.encode(), ec.ECDSA(hashes.SHA256()))


def test_moi_signe_avec_les_en_tetes():
    cle = Cle.creer()
    s, o = site(Reponse(200, {"id": ID, "role": "mur"}), cle=cle)
    assert s.moi()["role"] == "mur"
    d = o.demandes[0]
    assert d["methode"] == "GET"
    for e in ("X-Igor-Device", "X-Igor-Time", "X-Igor-Nonce", "X-Igor-Signature"):
        assert e in d["entetes"]
    assert d["entetes"]["X-Igor-Time"] == str(int(T0 * 1000))
    verifie(cle, d)


def test_refuse_tant_que_non_confirme():
    s, _ = site(Reponse(401, {"error": "refused"}))
    with pytest.raises(Refuse):
        s.moi()


def test_horloge_corrigee_une_seule_fois():
    cle = Cle.creer()
    serveur = int(T0 * 1000) + 3_600_000
    s, o = site(Reponse(401, {"error": "clock", "serverTime": serveur}), Reponse(200, {"id": ID}), cle=cle)
    assert s.moi() == {"id": ID}
    assert len(o.demandes) == 2
    assert o.demandes[0]["entetes"]["X-Igor-Time"] == str(int(T0 * 1000))
    assert o.demandes[1]["entetes"]["X-Igor-Time"] == str(serveur)
    assert o.demandes[0]["entetes"]["X-Igor-Nonce"] != o.demandes[1]["entetes"]["X-Igor-Nonce"]
    verifie(cle, o.demandes[1])


def test_horloge_deux_fois_abandonne():
    serveur = int(T0 * 1000) + 3_600_000
    c = Reponse(401, {"error": "clock", "serverTime": serveur})
    s, o = site(c, Reponse(401, {"error": "clock", "serverTime": serveur}))
    with pytest.raises(SiteErreur):
        s.moi()
    assert len(o.demandes) == 2


def test_decalage_garde_pour_les_demandes_suivantes():
    serveur = int(T0 * 1000) + 5000
    s, o = site(Reponse(401, {"error": "clock", "serverTime": serveur}), Reponse(200, {}), Reponse(200, {}))
    s.moi()
    s.moi()
    assert o.demandes[2]["entetes"]["X-Igor-Time"] == str(serveur)


@pytest.mark.parametrize("hote", ["exemple.fr/../x", "exemple.fr:8080", "", "exemple fr", "exemple.fr/", "-x.fr", "a..b", "user@exemple.fr", "http://exemple.fr"])
def test_hote_refuse(hote):
    with pytest.raises(ValueError):
        Site(hote, ouvrir=FauxOuvrir())


def test_tout_passe_en_https():
    s, o = site(Reponse(200, {}))
    s.moi()
    assert o.demandes[0]["url"].startswith("https://")


def test_appairer_normalise_le_code():
    cle = Cle.creer()
    o = FauxOuvrir(Reponse(200, {"deviceId": ID}))
    s = Site("igor.exemple.fr", ouvrir=o)
    assert s.appairer("abc-def-ghi", cle) == ID
    d = o.demandes[0]
    assert d["methode"] == "POST"
    assert d["url"] == "https://igor.exemple.fr/site/app/pair"
    assert json.loads(d["corps"]) == {"code": "ABCDEFGHI", "publicKey": cle.publique_b64()}
    assert "X-Igor-Signature" not in d["entetes"]
    assert d["entetes"]["Content-Type"] == "application/json"
    assert s.device_id == ID and s.cle is cle


@pytest.mark.parametrize("code", ["ABC", "ABCDEFGHIJ", "", "---"])
def test_appairer_code_de_mauvaise_longueur(code):
    s = Site("igor.exemple.fr", ouvrir=FauxOuvrir())
    with pytest.raises(ValueError):
        s.appairer(code, Cle.creer())


def test_appairer_mauvais_code_et_trop_d_essais():
    s = Site("igor.exemple.fr", ouvrir=FauxOuvrir(Reponse(403, {"error": "refused"}), Reponse(429, {"error": "x"})))
    with pytest.raises(CodeFaux):
        s.appairer("ABCDEFGHI", Cle.creer())
    with pytest.raises(TropDEssais):
        s.appairer("ABCDEFGHI", Cle.creer())


def test_appairer_identifiant_invalide():
    s = Site("igor.exemple.fr", ouvrir=FauxOuvrir(Reponse(200, {"deviceId": "../x"})))
    with pytest.raises(SiteErreur):
        s.appairer("ABCDEFGHI", Cle.creer())


def test_jeton_poste_signe_et_rend_l_url():
    cle = Cle.creer()
    s, o = site(Reponse(200, {"url": "/site/app/mur/ouvrir?j=abc"}), cle=cle)
    assert s.jeton() == "/site/app/mur/ouvrir?j=abc"
    d = o.demandes[0]
    assert d["methode"] == "POST"
    verifie(cle, d, chemin="/site/app/mur/jeton")


def test_recu_par_paquets_de_100():
    cle = Cle.creer()
    ids = [f"i{n}" for n in range(250)]
    s, o = site(Reponse(200, {}), Reponse(200, {}), Reponse(200, {}), cle=cle)
    s.recu(ids)
    assert [len(json.loads(d["corps"])["ids"]) for d in o.demandes] == [100, 100, 50]
    verifie(cle, o.demandes[0], chemin="/site/app/recu")
    s.recu([])
    assert len(o.demandes) == 3


def test_evenements_signes_et_decoupes():
    cle = Cle.creer()
    flux = Reponse(200, lignes=[": ouvert\n", "\n", "event: ordre\n", 'data: {"id":"1"}\n', "\n", ": \n", "\n", "event: etat\n", "data: {}\n", "\n"])
    s, o = site(flux, cle=cle)
    assert list(s.evenements()) == [("ordre", {"id": "1"}), ("etat", {})]
    d = o.demandes[0]
    assert d["methode"] == "GET"
    verifie(cle, d, chemin="/site/app/evenements")
    assert d["timeout"] == 45


def test_silence_apres_45_secondes():
    flux = Reponse(200, lignes=["event: x\n", "data: {}\n", "\n"], erreur_apres=TimeoutError("timed out"))
    s, _ = site(flux)
    it = s.evenements()
    assert next(it) == ("x", {})
    with pytest.raises(Silence):
        next(it)


def test_silence_a_l_ouverture():
    s, _ = site(urllib.error.URLError(TimeoutError("timed out")))
    with pytest.raises(Silence):
        list(s.evenements())


def test_evenements_refuse_leve_refuse():
    s, _ = site(Reponse(401, {"error": "refused"}))
    with pytest.raises(Refuse):
        list(s.evenements())


def test_evenements_corrige_l_horloge():
    serveur = int(T0 * 1000) + 600_000
    s, o = site(Reponse(401, {"error": "clock", "serverTime": serveur}), Reponse(200, lignes=["event: a\n", "data: {}\n", "\n"]))
    assert list(s.evenements()) == [("a", {})]
    assert len(o.demandes) == 2


def test_reseau_coupe_leve_siteerreur():
    s, _ = site(urllib.error.URLError("pas de réseau"))
    with pytest.raises(SiteErreur):
        s.moi()


def test_maintenant_ms_suit_le_decalage():
    serveur = int(T0 * 1000) + 5000
    s, _ = site(Reponse(401, {"error": "clock", "serverTime": serveur}), Reponse(200, {}))
    assert s.maintenant_ms() == int(T0 * 1000)
    s.moi()
    assert s.maintenant_ms() == serveur


# --- 0.96.0 : la réponse d'Igor en flux (lignes JSON) ---

def test_demander_flux_rend_les_morceaux_puis_la_reponse():
    morceaux = []
    s, o = site(Reponse(200, lignes=['{"texte":"Bon"}\n', '{"texte":"jour."}\n', '{"fin":{"answer":"Bonjour."}}\n']))
    assert s.demander_flux("salut", morceaux.append) == "Bonjour."
    assert morceaux == ["Bon", "jour."]
    corps = json.loads(o.demandes[0]["corps"])
    assert corps == {"text": "salut", "voix": True, "flux": True}


def test_demander_flux_lit_un_ancien_site_qui_repond_d_un_bloc():
    s, _ = site(Reponse(200, lignes=['{"answer":"Fait.","actions":[]}']))
    assert s.demander_flux("allume", lambda t: None) == "Fait."


@pytest.mark.parametrize("lignes", [['{"texte":"a"}\n', '{"erreur":"igor unavailable"}\n'], ['{"texte":"a"}\n'], ["pas du json\n"]])
def test_demander_flux_sans_fin_est_une_erreur(lignes):
    s, _ = site(Reponse(200, lignes=lignes))
    with pytest.raises(SiteErreur):
        s.demander_flux("x", lambda t: None)


def test_demander_flux_lit_si_l_on_peut_couper_la_parole():
    s, _ = site(Reponse(200, lignes=['{"fin":{"answer":"A."}}\n'], entetes={"X-Igor-Couper-Parole": "1"}),
                Reponse(200, lignes=['{"fin":{"answer":"B."}}\n'], entetes={"X-Igor-Couper-Parole": "0"}),
                Reponse(200, lignes=['{"fin":{"answer":"C."}}\n']))
    assert s.couper_parole is False
    s.demander_flux("a", lambda t: None)
    assert s.couper_parole is True
    s.demander_flux("b", lambda t: None)
    assert s.couper_parole is False
    s.demander_flux("c", lambda t: None)  # un site d'avant : jamais coupé
    assert s.couper_parole is False

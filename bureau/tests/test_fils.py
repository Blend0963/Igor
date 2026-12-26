"""Les fils de discussion vus du PC : les mêmes routes que le téléphone (`/site/app/fils…`), portées par le service.

Le site n'est pas cru sur parole : identifiants de bonne forme seulement, textes nettoyés et bornés, champs connus
seulement, flux borné en taille et en durée, aucune redirection. Rien de ce qui vient d'un fil n'est exécuté : ce
ne sont que des textes rendus à la prise."""
import json

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal
from fauxsite import FauxOuvrir, Reponse
from igor_bureau.capteurs import Releveur
from igor_bureau.client import FIL_TOUR_DUREE_S, Site, SiteErreur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.fils import FILS_MAX, MESSAGES_MAX, evenement_propre, fil_propre, id_fil_valide, resume_propre, resumes_propres
from igor_bureau.service import Bureau
from igor_bureau.signature import Cle

from test_client import verifie

ID = "0123456789abcdef01234567"
FIL = "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f"
ESC = "\x1b"
RESUME = {"id": FIL, "titre": "Vacances", "maj": 1_700_000_000_000, "mode": "fil", "memoire": "seule", "enCours": False,
          "extrait": "On part quand ?", "epingle": False, "messages": 4}


def site(*reponses, cle=None, horloge=None):
    o = FauxOuvrir(*reponses)
    kw = {"horloge": horloge} if horloge else {}
    return Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000.0, cle=cle or Cle.creer(), device_id=ID, **kw), o


def sse(*evenements):
    return [f"data: {json.dumps(e, ensure_ascii=False)}\n\n" for e in evenements]


# --- la forme de ce que le site rend ----------------------------------------------------------------------------

@pytest.mark.parametrize("valeur", ["", "abc", FIL.upper() + "x", FIL + "/../x", "../" + FIL, FIL + "?x=1", None, 12, ["a"], FIL[:-1] + "\n"])
def test_un_identifiant_de_fil_de_mauvaise_forme_est_refuse(valeur):
    assert id_fil_valide(valeur) is False


def test_un_identifiant_de_fil_est_un_uuid():
    assert id_fil_valide(FIL) is True


def test_un_resume_ne_garde_que_les_champs_connus_nettoyes():
    sale = {**RESUME, "titre": f"Va{ESC}[2Jcances\u202e\nici" + "x" * 300, "extrait": f"{ESC}]52;c;eA==\x07On part" + "y" * 300,
            "commande": "rm -rf ~", "url": "https://ailleurs.exemple", "projet": {"id": "p", "nom": "x"}}
    r = resume_propre(sale)
    assert set(r) == {"id", "titre", "maj", "enCours", "extrait", "epingle", "code", "messages"}
    assert ESC not in json.dumps(r, ensure_ascii=False) and "\n" not in r["titre"] and "\u202e" not in r["titre"]
    assert r["titre"].startswith("Va[2Jcances ici") and len(r["titre"]) == 120 and len(r["extrait"]) == 140
    assert r["code"] is False and resume_propre({**RESUME, "mode": "code"})["code"] is True


@pytest.mark.parametrize("change", [{"id": "x"}, {"id": None}, {"id": FIL + "\n"}])
def test_un_resume_sans_identifiant_juste_est_ecarte(change):
    assert resume_propre({**RESUME, **change}) is None


def test_un_resume_aux_valeurs_douteuses_devient_sur():
    r = resume_propre({"id": FIL, "titre": 3, "maj": "hier", "enCours": "oui", "extrait": None, "epingle": 1, "messages": float("nan")})
    assert r == {"id": FIL, "titre": "Nouveau fil", "maj": None, "enCours": False, "extrait": "", "epingle": False, "code": False, "messages": 0}


def test_la_liste_des_fils_est_bornee_et_sans_doublon():
    autres = [{**RESUME, "id": f"{i:08d}-7a4d-4e9b-9c1f-0a1b2c3d4e5f"} for i in range(500)]
    propres = resumes_propres([RESUME, RESUME, "x", None] + autres)
    assert len(propres) == FILS_MAX and propres[0]["id"] == FIL and propres[1]["id"] != FIL
    assert resumes_propres("pas une liste") == [] and resumes_propres(None) == []


def test_un_fil_ne_garde_que_ses_derniers_messages_nettoyes():
    messages = [{"id": f"m{i}", "role": "user" if i % 2 == 0 else "assistant", "texte": f"message {i}", "a": 1_700_000_000_000 + i} for i in range(100)]
    messages[-1] = {"id": "m99", "role": "assistant", "texte": f"Bon{ESC}[2Jjour\u202e\nligne 2" + "z" * 20000, "a": 5,
                    "etapes": [{"outil": f"web{ESC}", "resume": "cherche\nla météo", "commande": "x"}] * 50, "actions": [{"service": "x"}], "composition": {"x": 1}}
    messages[-2] = {"id": "m98", "role": "system", "texte": "caché"}
    f = fil_propre({"id": FIL, "titre": "T", "mode": "code", "enCours": True, "partiel": f"en cou{ESC}rs", "messages": messages, "modele": "x", "effort": "y"})
    assert set(f) == {"id", "titre", "code", "enCours", "partiel", "messages", "avant"}
    assert f["code"] is True and f["enCours"] is True and f["partiel"] == "en cours"
    assert len(f["messages"]) == MESSAGES_MAX and f["avant"] == 99 - MESSAGES_MAX       # 99 messages valables, le « system » est écarté
    dernier = f["messages"][-1]
    assert set(dernier) == {"moi", "texte", "a", "etapes"} and dernier["moi"] is False
    assert dernier["texte"].startswith("Bon[2Jjour\nligne 2") and len(dernier["texte"]) == 8000 and ESC not in dernier["texte"] and "\u202e" not in dernier["texte"]
    assert dernier["etapes"] == [{"outil": "web", "resume": "cherche la météo"}] * 10
    assert all(m["moi"] in (True, False) for m in f["messages"])


@pytest.mark.parametrize("brut", [None, "x", [], {"id": "pas-un-uuid", "messages": []}])
def test_un_fil_de_mauvaise_forme_n_est_pas_rendu(brut):
    assert fil_propre(brut) is None


@pytest.mark.parametrize("brut,propre", [
    ({"type": "texte", "morceau": f"Bon{ESC}[1mjour\u202e"}, {"texte": "Bon[1mjour"}),
    ({"type": "etape", "outil": "recherche\nweb", "resume": f"la météo{ESC}", "commande": "rm"}, {"etape": {"outil": "recherche web", "resume": "la météo"}}),
    ({"type": "etat", "texte": "Je cherche…\n"}, {"etat": "Je cherche…"}),
    ({"type": "titre", "titre": "Les vacances\u2066"}, {"titre": "Les vacances"}),
    ({"type": "executer", "commande": "rm -rf ~"}, None),
    ({"type": "ordre", "kind": "deverrouiller"}, None),
    ({"type": "texte", "morceau": 3}, None),
    ({"type": "texte", "morceau": ""}, None),
    ({"type": ["texte"]}, None),
    ("texte", None),
])
def test_un_evenement_du_flux_n_est_que_du_texte(brut, propre):
    assert evenement_propre(brut) == propre


# --- le client : les routes du téléphone, signées ---------------------------------------------------------------

def test_les_routes_des_fils_sont_celles_du_telephone():
    cle = Cle.creer()
    s, o = site(Reponse(200, {"fils": [RESUME]}), Reponse(200, {"id": FIL}), Reponse(200, {"id": FIL, "messages": []}), Reponse(204), cle=cle)
    assert s.fils("été & co", 20) == {"fils": [RESUME]}
    assert s.fil_nouveau() == FIL
    assert s.fil(FIL)["id"] == FIL
    s.fil_arreter(FIL)
    verifie(cle, o.demandes[0], "/site/app/fils?q=%C3%A9t%C3%A9%20%26%20co&n=20", "GET")
    verifie(cle, o.demandes[1], "/site/app/fils", "POST")
    assert json.loads(o.demandes[1]["corps"]) == {}
    verifie(cle, o.demandes[2], f"/site/app/fils/{FIL}", "GET")
    verifie(cle, o.demandes[3], f"/site/app/fils/{FIL}/arreter", "POST")


@pytest.mark.parametrize("appel", [lambda s: s.fil("../bureau/etat"), lambda s: s.fil_arreter(FIL + "/x"), lambda s: s.fil_message("x", "bonjour", lambda e: None),
                                   lambda s: s.fil_message(FIL, "", lambda e: None), lambda s: s.fil_message(FIL, "x" * 2001, lambda e: None),
                                   lambda s: s.fils("x" * 201), lambda s: s.fils("a", 0), lambda s: s.fils("a", 51), lambda s: s.fils(3)])
def test_rien_ne_part_pour_une_demande_de_mauvaise_forme(appel):
    s, o = site()
    with pytest.raises(ValueError):
        appel(s)
    assert o.demandes == []


def test_un_nouveau_fil_sans_identifiant_juste_est_une_erreur():
    s, _ = site(Reponse(200, {"id": "../x"}))
    with pytest.raises(SiteErreur):
        s.fil_nouveau()


def test_un_message_part_dans_le_fil_et_son_flux_est_rendu_au_fur_et_a_mesure():
    cle = Cle.creer()
    recus = []
    lignes = [": ping\n\n"] + sse({"type": "etat", "texte": "Je regarde"}, {"type": "etape", "outil": "meteo", "resume": "le temps demain"},
                                   {"type": "texte", "morceau": "Il fera "}, {"type": "texte", "morceau": "beau."}, {"type": "titre", "titre": "Le temps"},
                                   {"type": "inconnu", "x": 1}, {"type": "fin", "texte": "Il fera beau."})
    s, o = site(Reponse(200, lignes=lignes), cle=cle)
    assert s.fil_message(FIL, "  quel temps demain ?  ", recus.append) == {"texte": "Il fera beau.", "interrompu": False}
    assert recus == [{"type": "etat", "texte": "Je regarde"}, {"type": "etape", "outil": "meteo", "resume": "le temps demain"},
                     {"type": "texte", "morceau": "Il fera "}, {"type": "texte", "morceau": "beau."}, {"type": "titre", "titre": "Le temps"}, {"type": "inconnu", "x": 1}]
    verifie(cle, o.demandes[0], f"/site/app/fils/{FIL}/message", "POST")
    assert json.loads(o.demandes[0]["corps"]) == {"texte": "quel temps demain ?"}        # ni image, ni pièce, ni rien d'autre


def test_une_reponse_interrompue_le_dit():
    s, _ = site(Reponse(200, lignes=sse({"type": "texte", "morceau": "Il"}, {"type": "fin", "texte": "Il", "interrompu": True})))
    assert s.fil_message(FIL, "x", lambda e: None) == {"texte": "Il", "interrompu": True}


def test_une_erreur_dite_par_igor_est_rendue_comme_telle():
    s, _ = site(Reponse(200, lignes=sse({"type": "erreur", "message": "Igor n'a pas pu répondre."})))
    assert s.fil_message(FIL, "x", lambda e: None) == {"erreur": "Igor n'a pas pu répondre."}


@pytest.mark.parametrize("lignes", [[], sse({"type": "texte", "morceau": "a"}), ["data: pas du json\n\n"], ["data: [1]\n\n"]])
def test_un_flux_coupe_avant_la_fin_est_une_erreur(lignes):
    s, _ = site(Reponse(200, lignes=lignes))
    with pytest.raises(SiteErreur):
        s.fil_message(FIL, "x", lambda e: None)


@pytest.mark.parametrize("statut", [403, 404, 429])
def test_un_refus_du_site_garde_son_statut(statut):
    s, _ = site(Reponse(statut, {"error": "x"}))
    with pytest.raises(SiteErreur) as e:
        s.fil_message(FIL, "x", lambda e: None)
    assert e.value.statut == statut


def test_une_redirection_n_est_jamais_suivie_pour_un_fil():
    s, o = site(Reponse(302, entetes={"Location": "https://ailleurs.exemple/"}))
    with pytest.raises(SiteErreur):
        s.fil(FIL)
    assert len(o.demandes) == 1


def test_un_flux_sans_fin_est_coupe_par_sa_taille():
    gros = sse({"type": "texte", "morceau": "x" * 60_000}) * 40
    s, _ = site(Reponse(200, lignes=gros))
    with pytest.raises(SiteErreur):
        s.fil_message(FIL, "x", lambda e: None)


def test_une_ligne_de_flux_demesuree_est_refusee():
    s, _ = site(Reponse(200, lignes=["data: " + "x" * 600_000]))
    with pytest.raises(SiteErreur):
        s.fil_message(FIL, "x", lambda e: None)


def test_un_flux_qui_traine_est_coupe_par_sa_duree():
    t = [0.0]

    def horloge():
        t[0] += FIL_TOUR_DUREE_S / 3
        return t[0]
    s, _ = site(Reponse(200, lignes=[": ping\n\n"] * 50), horloge=horloge)
    with pytest.raises(SiteErreur):
        s.fil_message(FIL, "x", lambda e: None)


def test_un_fil_trop_gros_n_est_pas_lu_en_entier():
    s, _ = site(Reponse(200, {"id": FIL, "messages": [{"role": "user", "texte": "x" * 3_000_000}]}))
    with pytest.raises(SiteErreur):
        s.fil(FIL)


# --- le service : les commandes de la prise ---------------------------------------------------------------------

def banc(tmp_path, **kw):
    s = FauxSite()
    b = Bureau(s, Releveur(FauxCapteurs(), horloge=lambda: 1000.0, periodes={}), Reglages(wifi_maison=("maison",)), FichierEtat(tmp_path / "etat.json"),
               FaussesActions(), log=Journal(), horloge=lambda: 1000.0, **kw)
    return b, s


def test_la_prise_rend_la_liste_des_fils(tmp_path):
    b, s = banc(tmp_path)
    s.reponse_fils = {"fils": [{**RESUME, "titre": f"Va{ESC}cances", "secret": "x"}, {"id": "faux"}]}
    r = b.commander({"commande": "fils", "q": " vac "}, lambda o: None)
    assert r == {"ok": True, "fils": [resume_propre(RESUME)]}
    assert s.appels[-1] == ("fils", "vac", FILS_MAX)
    assert b.commander({"commande": "fils"}, lambda o: None)["ok"] is True and s.appels[-1] == ("fils", "", FILS_MAX)


@pytest.mark.parametrize("q", [3, ["a"], "x" * 201])
def test_la_prise_refuse_une_recherche_de_mauvaise_forme(tmp_path, q):
    b, s = banc(tmp_path)
    assert b.commander({"commande": "fils", "q": q}, lambda o: None) == {"ok": False, "erreur": "requete_invalide"}
    assert s.appels == []


def test_la_prise_rend_un_fil_et_en_cree_un(tmp_path):
    b, s = banc(tmp_path)
    s.reponse_fil = {"id": FIL, "titre": "T", "mode": "fil", "enCours": False, "messages": [{"role": "user", "texte": "Bonjour", "a": 1}, {"role": "assistant", "texte": "Bonjour.", "a": 2}]}
    r = b.commander({"commande": "fil", "id": FIL}, lambda o: None)
    assert r["ok"] is True and [m["moi"] for m in r["fil"]["messages"]] == [True, False]
    assert b.commander({"commande": "fil_nouveau"}, lambda o: None) == {"ok": True, "id": FIL}
    assert b.commander({"commande": "fil_arreter", "id": FIL}, lambda o: None) == {"ok": True}
    assert [a[0] for a in s.appels] == ["fil", "fil_nouveau", "fil_arreter"]


@pytest.mark.parametrize("commande", ["fil", "fil_arreter", "fil_message"])
@pytest.mark.parametrize("identifiant", [None, "", "x", "../bureau/etat", FIL + "/message", 3])
def test_la_prise_refuse_un_identifiant_de_fil_de_mauvaise_forme(tmp_path, commande, identifiant):
    b, s = banc(tmp_path)
    assert b.commander({"commande": commande, "id": identifiant, "texte": "bonjour"}, lambda o: None) == {"ok": False, "erreur": "requete_invalide"}
    assert s.appels == []


def test_la_prise_rend_le_flux_d_un_message_nettoye_puis_la_reponse(tmp_path):
    b, s = banc(tmp_path)
    s.flux_fil = [{"type": "etat", "texte": "Je regarde"}, {"type": "etape", "outil": "meteo", "resume": f"demain{ESC}[2J"}, {"type": "texte", "morceau": f"Il fera {ESC}]52;c;eA==\x07"},
                  {"type": "executer", "commande": "rm -rf ~"}, {"type": "texte", "morceau": "beau.\u202e"}, {"type": "titre", "titre": "Le temps"}]
    s.fin_fil = {"texte": f"Il fera beau.{ESC}[0m", "interrompu": False}
    lignes = []
    fin = b.commander({"commande": "fil_message", "id": FIL, "texte": "  quel temps ?  "}, lambda o: lignes.append(o) or True)
    assert lignes == [{"etat": "Je regarde"}, {"etape": {"outil": "meteo", "resume": "demain[2J"}}, {"texte": "Il fera ]52;c;eA=="}, {"texte": "beau."}, {"titre": "Le temps"}]
    assert fin == {"ok": True, "reponse": "Il fera beau.[0m", "interrompu": False}
    assert s.appels[-1] == ("fil_message", FIL, "quel temps ?")


@pytest.mark.parametrize("texte", [None, "", "   ", "x" * 2001, 3])
def test_la_prise_refuse_un_message_vide_ou_trop_long(tmp_path, texte):
    b, s = banc(tmp_path)
    assert b.commander({"commande": "fil_message", "id": FIL, "texte": texte}, lambda o: None) == {"ok": False, "erreur": "requete_invalide"}
    assert s.appels == []


def test_une_erreur_d_igor_dans_un_fil_est_dite_en_clair_et_nettoyee(tmp_path):
    b, s = banc(tmp_path)
    s.fin_fil = {"erreur": f"Igor Code est réservé{ESC}[2J au propriétaire\n" + "x" * 500}
    fin = b.commander({"commande": "fil_message", "id": FIL, "texte": "x"}, lambda o: None)
    assert fin["ok"] is False and fin["erreur"] == "igor_a_refuse" and fin["message"].startswith("Igor Code est réservé[2J au propriétaire") and len(fin["message"]) == 200


@pytest.mark.parametrize("statut,code", [(404, "introuvable"), (403, "pas_le_droit"), (429, "trop_de_demandes"), (0, "hors_ligne"), (500, "igor_indisponible")])
def test_les_refus_du_site_pour_un_fil_sont_des_codes_courts(tmp_path, statut, code):
    b, s = banc(tmp_path)
    s.erreur = SiteErreur(statut, {"error": "détail qui ne passe pas"})
    for requete in ({"commande": "fils"}, {"commande": "fil", "id": FIL}, {"commande": "fil_nouveau"}, {"commande": "fil_message", "id": FIL, "texte": "x"}, {"commande": "fil_arreter", "id": FIL}):
        assert b.commander(requete, lambda o: None) == {"ok": False, "erreur": code}


def test_un_refus_de_droit_pour_les_fils_ne_dit_pas_le_pc_refuse(tmp_path):
    b, s = banc(tmp_path)
    b.tic()
    s.erreur = SiteErreur(403, {"error": "not allowed"})
    b.commander({"commande": "fils"}, lambda o: None)
    assert b.commander({"commande": "etat"}, lambda o: None)["etat"]["site"] == "relie"


def test_un_volet_referme_arrete_la_lecture_du_flux(tmp_path):
    b, s = banc(tmp_path)
    s.flux_fil = [{"type": "texte", "morceau": "a"}, {"type": "texte", "morceau": "b"}, {"type": "texte", "morceau": "c"}]
    vus = []
    fin = b.commander({"commande": "fil_message", "id": FIL, "texte": "x"}, lambda o: (vus.append(o), False)[1])
    assert vus == [{"texte": "a"}] and fin["ok"] is False


def test_rien_de_ce_qui_vient_d_un_fil_n_est_execute(tmp_path, monkeypatch):
    """Le PC n'exécute jamais rien venant d'un fil : ni processus lancé, ni action, ni ordre."""
    import subprocess
    lances = []
    monkeypatch.setattr(subprocess, "run", lambda *a, **k: lances.append(a))
    monkeypatch.setattr(subprocess, "Popen", lambda *a, **k: lances.append(a))
    b, s = banc(tmp_path)
    s.flux_fil = [{"type": "ordre", "kind": "verrouiller"}, {"type": "etape", "outil": "shell", "resume": "rm -rf ~"}, {"type": "texte", "morceau": "$(reboot)"}]
    s.fin_fil = {"texte": "`reboot`", "interrompu": False}
    s.reponse_fil = {"id": FIL, "messages": [{"role": "assistant", "texte": "$(reboot)", "actions": [{"service": "lock.unlock"}]}]}
    b.commander({"commande": "fil_message", "id": FIL, "texte": "x"}, lambda o: True)
    b.commander({"commande": "fil", "id": FIL}, lambda o: None)
    assert lances == [] and b.ordres._actions.verrous == 0 and b.ordres._actions.notes == []


# --- l'état de la session, demandé au moment même ---------------------------------------------------------------

def test_la_prise_dit_l_etat_de_la_session_relu_a_l_instant(tmp_path):
    etats = iter(["actif", "verrouille"])
    b, s = banc(tmp_path, session=lambda: next(etats))
    assert b.commander({"commande": "session"}, lambda o: None) == {"ok": True, "presence": "actif"}
    assert b.commander({"commande": "session"}, lambda o: None) == {"ok": True, "presence": "verrouille"}


def test_une_session_illisible_n_est_pas_dite_active(tmp_path):
    def illisible():
        raise OSError("loginctl absent")
    b, s = banc(tmp_path, session=illisible)
    assert b.commander({"commande": "session"}, lambda o: None) == {"ok": True, "presence": None}
    b, s = banc(tmp_path, session=lambda: "n'importe quoi")
    assert b.commander({"commande": "session"}, lambda o: None) == {"ok": True, "presence": None}

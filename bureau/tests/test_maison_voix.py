"""La maison (tuiles de la pièce, recherche, action) et la voix (transcription d'un enregistrement local).

Le site n'est pas cru sur parole : seules les tuiles de bonne forme passent, réduites aux champs connus, textes
nettoyés ; l'enregistrement n'est lu que dans le dossier d'exécution, s'il est un fichier ordinaire de l'utilisateur,
et il est toujours supprimé."""
import json
import os
import stat
import struct
import tempfile
import threading
import urllib.parse
from pathlib import Path

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from fauxsite import FauxOuvrir, Reponse
from igor_bureau.capteurs import Releveur
from igor_bureau.client import VOIX_MAX, Site, SiteErreur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.maison import RESULTATS_MAX, TUILES_MAX, reponse_piece_propre, tuile_propre, tuiles_propres
from igor_bureau.service import Bureau
from igor_bureau.signature import Cle
from igor_bureau.voix import Enregistrement, PasDEnregistrement

ID = "0123456789abcdef01234567"
ESC = "\x1b"
LAMPE = {"id": "lampe-1", "type": "lampe", "nom": "Lampe du bureau", "piece": "Bureau", "actif": True, "valeur": 40, "texte": "40 %", "commandable": True}
# Un vrai en-tête WAV de 44 octets (PCM, mono, 16 kHz, 16 bits), puis 3 200 octets de silence.
WAV = (b"RIFF" + (36 + 3200).to_bytes(4, "little") + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16)
       + b"data" + (3200).to_bytes(4, "little") + bytes(3200))


def site(*reponses):
    o = FauxOuvrir(*reponses)
    return Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000.0, cle=Cle.creer(), device_id=ID), o


# --- la forme d'une tuile ---------------------------------------------------------------------------------------

def test_une_tuile_juste_passe_telle_quelle():
    assert tuile_propre(LAMPE) == LAMPE


def test_seuls_les_champs_connus_d_une_tuile_passent():
    sale = {**LAMPE, "commande": "rm -rf ~", "url": "https://ailleurs.exemple", "html": "<b>x</b>"}
    assert tuile_propre(sale) == LAMPE


def test_les_textes_d_une_tuile_sont_nettoyes_et_bornes():
    t = tuile_propre({**LAMPE, "nom": f"Lam{ESC}[2Jpe\u202e\ndu\tbureau" + "x" * 100, "texte": f"{ESC}]52;c;eA==\x07" + "y" * 100, "piece": "Bu\x9breau\u2066" + "z" * 100})
    assert ESC not in json.dumps(t, ensure_ascii=False) and "\u202e" not in t["nom"] and "\n" not in t["nom"] and "\t" not in t["nom"]
    assert t["nom"].startswith("Lam[2Jpe du bureau") and len(t["nom"]) == 60
    assert len(t["texte"]) == 40 and len(t["piece"]) == 40 and t["piece"].startswith("Bureau")


@pytest.mark.parametrize("change", [
    {"id": ""}, {"id": "x" * 81}, {"id": 12}, {"id": f"a{ESC}b"}, {"id": "a\nb"}, {"id": None},
    {"type": "serrure"}, {"type": "alarme"}, {"type": "camera"}, {"type": None}, {"type": ["lampe"]},
    {"nom": ""}, {"nom": "\x1b\x07"}, {"nom": 3},
])
def test_une_tuile_de_mauvaise_forme_est_ecartee(change):
    assert tuile_propre({**LAMPE, **change}) is None


@pytest.mark.parametrize("pas_une_tuile", [None, "lampe", 3, [], [LAMPE], True])
def test_autre_chose_qu_un_objet_n_est_pas_une_tuile(pas_une_tuile):
    assert tuile_propre(pas_une_tuile) is None


def test_les_valeurs_douteuses_d_une_tuile_deviennent_sures():
    t = tuile_propre({**LAMPE, "actif": "oui", "commandable": 1, "valeur": float("nan"), "texte": None, "piece": 4})
    assert t["actif"] is False and t["commandable"] is False and t["valeur"] is None and t["texte"] == "" and t["piece"] is None
    assert tuile_propre({**LAMPE, "valeur": 250})["valeur"] is None
    assert tuile_propre({**LAMPE, "valeur": -1})["valeur"] is None
    assert tuile_propre({**LAMPE, "valeur": True})["valeur"] is None
    assert tuile_propre({**LAMPE, "valeur": float("inf")})["valeur"] is None
    assert tuile_propre({**LAMPE, "valeur": 39.6})["valeur"] == 39.6
    # Un thermomètre dit des degrés : le négatif est permis, l'aberrant non.
    thermo = {**LAMPE, "type": "thermo", "valeur": -4.5}
    assert tuile_propre(thermo)["valeur"] == -4.5
    assert tuile_propre({**thermo, "valeur": 900})["valeur"] is None


def test_une_liste_de_tuiles_est_bornee_et_sans_doublon():
    beaucoup = [{**LAMPE, "id": f"l{i}"} for i in range(30)]
    assert len(tuiles_propres(beaucoup, TUILES_MAX)) == 6 and len(tuiles_propres(beaucoup, RESULTATS_MAX)) == 8
    assert [t["id"] for t in tuiles_propres([LAMPE, "x", None, {**LAMPE, "type": "serrure"}, LAMPE, {**LAMPE, "id": "l2"}], 6)] == ["lampe-1", "l2"]
    assert tuiles_propres({"0": LAMPE}, 6) == [] and tuiles_propres(None, 6) == []


def test_la_reponse_piece_est_reduite_a_sa_forme():
    r = reponse_piece_propre({"piece": f"Bu{ESC}reau", "tuiles": [LAMPE, {"id": "x"}], "autre": "chose"})
    assert r == {"piece": "Bureau", "tuiles": [LAMPE]}
    assert reponse_piece_propre({"piece": None, "tuiles": "non"}) == {"piece": None, "tuiles": []}
    assert reponse_piece_propre([1, 2]) == {"piece": None, "tuiles": []}


# --- le client : les routes du contrat --------------------------------------------------------------------------

def test_piece_est_une_demande_signee():
    s, o = site(Reponse(200, {"piece": "Bureau", "tuiles": [LAMPE]}))
    assert s.piece() == {"piece": "Bureau", "tuiles": [LAMPE]}
    d = o.demandes[0]
    assert d["methode"] == "GET" and d["url"] == "https://igor.exemple.fr/site/app/bureau/piece" and "X-Igor-Signature" in d["entetes"]


def test_chercher_encode_la_question_dans_l_adresse():
    s, o = site(Reponse(200, {"resultats": [LAMPE]}))
    assert s.maison_chercher(" lampe & salon/été ?#x ") == {"resultats": [LAMPE]}
    url = o.demandes[0]["url"]
    assert url.startswith("https://igor.exemple.fr/site/app/bureau/maison/chercher?q=")
    brut = url.split("?q=", 1)[1]
    assert all(c not in brut for c in " &/?#") and urllib.parse.unquote(brut) == "lampe & salon/été ?#x"


@pytest.mark.parametrize("q", ["", "   ", "x" * 61, None, 12, ["a"]])
def test_chercher_refuse_une_question_hors_bornes_sans_rien_envoyer(q):
    s, o = site()
    with pytest.raises(ValueError):
        s.maison_chercher(q)
    assert o.demandes == []


def test_action_envoie_le_corps_du_contrat():
    s, o = site(Reponse(200, {"ok": True, "tuile": LAMPE}), Reponse(200, {"ok": True, "tuile": LAMPE}))
    s.maison_action("lampe-1", "basculer")
    s.maison_action("lampe-1", "regler", 40)
    assert o.demandes[0]["url"] == "https://igor.exemple.fr/site/app/bureau/maison/action" and o.demandes[0]["methode"] == "POST"
    assert json.loads(o.demandes[0]["corps"]) == {"id": "lampe-1", "action": "basculer"}
    assert json.loads(o.demandes[1]["corps"]) == {"id": "lampe-1", "action": "regler", "valeur": 40}


@pytest.mark.parametrize("args", [
    ("", "basculer"), ("x" * 81, "basculer"), (12, "basculer"), ("a\nb", "basculer"), ("l", "ouvrir"), ("l", None), ("l", "deverrouiller"),
    ("l", "regler"), ("l", "regler", -1), ("l", "regler", 101), ("l", "regler", "40"), ("l", "regler", True), ("l", "regler", float("nan")),
    ("l", "basculer", 40),
])
def test_action_refuse_ce_qui_sort_du_contrat_sans_rien_envoyer(args):
    s, o = site()
    with pytest.raises(ValueError):
        s.maison_action(*args)
    assert o.demandes == []


def test_voix_envoie_le_son_tel_quel_signe_et_rend_le_texte():
    s, o = site(Reponse(200, {"text": "allume la lampe"}))
    assert s.voix(WAV) == {"texte": "allume la lampe"}
    d = o.demandes[0]
    assert d["url"] == "https://igor.exemple.fr/site/app/igor/stt" and d["methode"] == "POST"
    assert d["corps"] == WAV and d["entetes"]["Content-Type"] == "audio/wav" and "X-Igor-Signature" in d["entetes"]


@pytest.mark.parametrize("son", [b"", None, "RIFF", bytes(VOIX_MAX + 1)])
def test_voix_refuse_un_son_vide_ou_trop_gros_sans_rien_envoyer(son):
    s, o = site()
    with pytest.raises(ValueError):
        s.voix(son)
    assert o.demandes == []


def test_les_autres_demandes_restent_en_json():
    s, o = site(Reponse(200, {"attente": True}))
    s.attente(True)
    assert o.demandes[0]["entetes"]["Content-Type"] == "application/json"


# --- le service : les commandes de la prise ---------------------------------------------------------------------

class Banc:
    def __init__(self, **capteurs):
        self.dossier = Path(tempfile.mkdtemp()) / "igor"
        self.dossier.mkdir(mode=0o700)
        self.site = FauxSite()
        self.son = self.dossier / "voix.wav"
        self.bureau = Bureau(self.site, Releveur(FauxCapteurs(**capteurs), horloge=lambda: 0.0), Reglages(wifi_maison=("maison",), piece="Bureau"),
                             FichierEtat(self.dossier / "etat.json"), FaussesActions(), log=Journal(), horloge=lambda: 1000.0,
                             enregistrement=Enregistrement(self.son))
        self.bureau.tic()

    def commander(self, **requete):
        return self.bureau.commander(requete, lambda o: None)

    def poser_son(self, octets=WAV, mode=0o600):
        self.son.write_bytes(octets)
        os.chmod(self.son, mode)


def test_piece_rend_les_tuiles_nettoyees():
    b = Banc()
    b.site.reponse_piece = {"piece": "Bureau", "tuiles": [{**LAMPE, "nom": f"Lam{ESC}pe", "secret": "x"}, {"id": "s", "type": "serrure", "nom": "Porte"}]}
    assert b.commander(commande="piece") == {"ok": True, "piece": "Bureau", "tuiles": [{**LAMPE, "nom": "Lampe"}]}
    assert ("piece",) in b.site.appels


def test_la_piece_n_entre_pas_dans_le_fichier_d_etat():
    b = Banc()
    b.commander(commande="piece")
    b.bureau.tic()
    ecrit = (b.dossier / "etat.json").read_text()
    assert "Lampe" not in ecrit and "tuiles" not in ecrit and "Bureau" not in ecrit


def test_maison_cherche_et_rend_huit_resultats_au_plus():
    b = Banc()
    b.site.reponse_chercher = {"resultats": [{**LAMPE, "id": f"l{i}"} for i in range(20)]}
    r = b.commander(commande="maison", q="  lampe ")
    assert r["ok"] is True and len(r["resultats"]) == 8
    assert ("maison_chercher", "lampe") in b.site.appels


@pytest.mark.parametrize("q", [None, "", "  ", "x" * 61, 4, ["lampe"], {"a": 1}])
def test_maison_refuse_une_question_invalide_sans_appeler_le_site(q):
    b = Banc()
    assert b.commander(commande="maison", q=q) == {"ok": False, "erreur": "requete_invalide"}
    assert not [a for a in b.site.appels if a[0] == "maison_chercher"]


def test_maison_action_bascule_et_regle():
    b = Banc()
    assert b.commander(commande="maison_action", id="lampe-1", action="basculer") == {"ok": True, "tuile": LAMPE}
    assert b.commander(commande="maison_action", id="lampe-1", action="regler", valeur=62.4)["ok"] is True
    assert ("maison_action", "lampe-1", "basculer", None) in b.site.appels and ("maison_action", "lampe-1", "regler", 62) in b.site.appels


def test_maison_action_rend_une_tuile_nulle_si_le_site_en_rend_une_fausse():
    b = Banc()
    b.site.reponse_action = {"ok": True, "tuile": {"id": "x", "type": "serrure", "nom": "Porte"}}
    assert b.commander(commande="maison_action", id="lampe-1", action="basculer") == {"ok": True, "tuile": None}


@pytest.mark.parametrize("requete", [
    {"id": "", "action": "basculer"}, {"id": "x" * 81, "action": "basculer"}, {"id": 3, "action": "basculer"}, {"action": "basculer"},
    {"id": "l", "action": "deverrouiller"}, {"id": "l"}, {"id": "l", "action": "regler"}, {"id": "l", "action": "regler", "valeur": 101},
    {"id": "l", "action": "regler", "valeur": -1}, {"id": "l", "action": "regler", "valeur": "40"}, {"id": "l", "action": "regler", "valeur": True},
    {"id": "l", "action": "basculer", "valeur": 40}, {"id": "a\x1bb", "action": "basculer"},
])
def test_maison_action_refuse_ce_qui_sort_du_contrat_sans_appeler_le_site(requete):
    b = Banc()
    assert b.commander(commande="maison_action", **requete) == {"ok": False, "erreur": "requete_invalide"}
    assert not [a for a in b.site.appels if a[0] == "maison_action"]


@pytest.mark.parametrize("statut,code", [(403, "pas_le_droit"), (429, "trop_de_demandes"), (503, "igor_indisponible"), (400, "requete_invalide"), (0, "hors_ligne")])
def test_les_refus_du_site_deviennent_des_codes_courts(statut, code):
    b = Banc()
    b.site.erreur = SiteErreur(statut, {"error": "texte du site <b>à ne pas montrer</b>"})
    for requete in ({"commande": "piece"}, {"commande": "maison", "q": "lampe"}, {"commande": "maison_action", "id": "l", "action": "basculer"}):
        assert b.commander(**requete) == {"ok": False, "erreur": code}


def test_un_refus_de_la_maison_ne_dit_pas_le_pc_refuse():
    """403 sur la maison : le rôle n'a pas ce droit, mais le PC reste relié (la barre ne doit pas passer à « refusé »)."""
    b = Banc()
    b.site.erreur = SiteErreur(403, {})
    b.commander(commande="maison_action", id="l", action="basculer")
    b.commander(commande="piece")
    b.site.erreur = None
    assert b.commander(commande="etat")["etat"]["site"] == "relie"


# --- la voix ----------------------------------------------------------------------------------------------------

def test_voix_envoie_le_fichier_le_supprime_et_rend_le_texte():
    b = Banc()
    b.poser_son()
    b.site.reponse_voix = {"texte": f"allume{ESC}[2J la lampe\n" + "x" * 600, "autre": 1}
    r = b.commander(commande="voix")
    assert r["ok"] is True and r["texte"].startswith("allume[2J la lampe x") and len(r["texte"]) == 500 and set(r) == {"ok", "texte"}
    assert ("voix", WAV) in b.site.appels and not b.son.exists()


def test_voix_sans_fichier():
    b = Banc()
    assert b.commander(commande="voix") == {"ok": False, "erreur": "aucun_enregistrement"}
    assert not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_supprime_le_fichier_meme_si_le_site_refuse():
    b = Banc()
    for erreur in (SiteErreur(429, {}), SiteErreur(503, {}), SiteErreur(0, None, "x"), RuntimeError("panne")):
        b.poser_son()
        b.site.erreur = erreur
        assert b.commander(commande="voix")["ok"] is False
        assert not b.son.exists()


def test_voix_ne_suit_pas_un_lien_et_le_supprime():
    b = Banc()
    secret = b.dossier.parent / "secret.txt"
    secret.write_bytes(WAV)
    os.symlink(secret, b.son)
    assert b.commander(commande="voix") == {"ok": False, "erreur": "aucun_enregistrement"}
    assert not [a for a in b.site.appels if a[0] == "voix"]
    assert not os.path.lexists(b.son) and secret.exists()       # le lien est retiré, pas ce qu'il montrait


def test_voix_refuse_ce_qui_n_est_pas_un_fichier_ordinaire():
    b = Banc()
    os.mkfifo(b.son)
    fini = []
    fil = threading.Thread(target=lambda: fini.append(b.commander(commande="voix")), daemon=True)
    fil.start()
    fil.join(3)                                 # un tube nommé ne doit pas bloquer le service
    assert fini == [{"ok": False, "erreur": "aucun_enregistrement"}] and not os.path.lexists(b.son)
    b.son.mkdir()
    assert b.commander(commande="voix") == {"ok": False, "erreur": "aucun_enregistrement"}
    assert not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_refuse_un_fichier_trop_gros_et_le_supprime():
    b = Banc()
    b.poser_son(WAV + bytes(2 * 1024 * 1024))
    assert b.commander(commande="voix") == {"ok": False, "erreur": "son_illisible"}
    assert not b.son.exists() and not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_refuse_un_fichier_a_plusieurs_noms():
    """Un lien dur vers un autre fichier de l'utilisateur ne part pas au site."""
    b = Banc()
    autre = b.dossier.parent / "autre.wav"
    autre.write_bytes(WAV)
    os.link(autre, b.son)
    assert b.commander(commande="voix") == {"ok": False, "erreur": "aucun_enregistrement"}
    assert not b.son.exists() and autre.exists() and not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_refuse_ce_qui_n_est_pas_un_son_et_le_supprime():
    b = Banc()
    for contenu in (b"RIFF", b"un fichier texte quelconque\n" + bytes(100), b"RIFF\x00\x00\x00\x00AVI " + bytes(100)):
        b.poser_son(contenu)
        assert b.commander(commande="voix") == {"ok": False, "erreur": "son_illisible"}
        assert not b.son.exists()
    b.poser_son(b"")        # l'enregistreur n'a rien écrit : ce n'est pas un refus, il n'y a pas de son
    assert b.commander(commande="voix") == {"ok": False, "erreur": "aucun_enregistrement"} and not b.son.exists()
    assert not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_un_son_sans_rien_dedans_ne_part_pas():
    """Un appui trop court : l'en-tête seul. Rien à transcrire, rien n'est envoyé."""
    b = Banc()
    b.poser_son(WAV[:44])
    assert b.commander(commande="voix") == {"ok": True, "texte": ""}
    assert not b.son.exists() and not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_annuler_supprime_sans_rien_envoyer():
    b = Banc()
    b.poser_son()
    assert b.commander(commande="voix", annuler=True) == {"ok": True, "texte": ""}
    assert not b.son.exists() and not [a for a in b.site.appels if a[0] == "voix"]
    assert b.commander(commande="voix", annuler=True) == {"ok": True, "texte": ""}       # rien à supprimer : pareil


@pytest.mark.parametrize("session", ["verrouille", "veille"])
def test_voix_refusee_ecran_verrouille_et_le_fichier_est_supprime(session):
    b = Banc(session=session)
    b.poser_son()
    assert b.commander(commande="voix") == {"ok": False, "erreur": "pas_le_droit"}
    assert not b.son.exists() and not [a for a in b.site.appels if a[0] == "voix"]


@pytest.mark.parametrize("session", ["verrouille", "veille"])
def test_voix_refusee_si_l_ecran_vient_de_se_verrouiller(session):
    """Le relevé (toutes les 5 s) dit encore « actif », mais la session, relue à l'instant, est verrouillée."""
    b = Banc()
    b.bureau._session = lambda: session
    b.poser_son()
    assert b.commander(commande="voix") == {"ok": False, "erreur": "pas_le_droit"}
    assert not b.son.exists() and not [a for a in b.site.appels if a[0] == "voix"]


def test_voix_ne_lit_aucun_chemin_donne_par_la_requete():
    b = Banc()
    ailleurs = b.dossier.parent / "ailleurs.wav"
    ailleurs.write_bytes(WAV)
    r = b.commander(commande="voix", fichier=str(ailleurs), chemin=str(ailleurs), path=str(ailleurs))
    assert r == {"ok": False, "erreur": "aucun_enregistrement"} and ailleurs.exists()


def test_voix_une_seule_a_la_fois():
    b = Banc()
    b.poser_son()
    entree, sortie = threading.Event(), threading.Event()

    def lente(son):
        entree.set()
        sortie.wait(3)
        return {"texte": "un"}

    b.site.voix = lente
    recu = []
    fil = threading.Thread(target=lambda: recu.append(b.commander(commande="voix")), daemon=True)
    fil.start()
    assert entree.wait(3)
    assert b.commander(commande="voix") == {"ok": False, "erreur": "occupe"}
    sortie.set()
    fil.join(3)
    assert recu == [{"ok": True, "texte": "un"}]


def test_sans_enregistrement_configure_la_voix_est_inconnue_proprement():
    site_ = FauxSite()
    dossier = Path(tempfile.mkdtemp()) / "igor"
    bureau = Bureau(site_, Releveur(FauxCapteurs(), horloge=lambda: 0.0), Reglages(), FichierEtat(dossier / "etat.json"), FaussesActions(), log=Journal(), horloge=lambda: 1000.0)
    assert bureau.commander({"commande": "voix"}, lambda o: None) == {"ok": False, "erreur": "aucun_enregistrement"}


# --- l'enregistrement, seul -------------------------------------------------------------------------------------

def test_l_enregistrement_d_un_autre_utilisateur_n_est_pas_lu():
    dossier = Path(tempfile.mkdtemp())
    chemin = dossier / "voix.wav"
    chemin.write_bytes(WAV)
    e = Enregistrement(chemin, uid=lambda: os.getuid() + 1)
    with pytest.raises(PasDEnregistrement):
        e.prendre()
    assert not chemin.exists()


def test_l_enregistrement_est_lu_puis_supprime():
    dossier = Path(tempfile.mkdtemp())
    chemin = dossier / "voix.wav"
    chemin.write_bytes(WAV)
    assert Enregistrement(chemin).prendre() == WAV and not chemin.exists()


def test_le_journal_ne_recoit_ni_le_texte_ni_le_nom_des_appareils():
    b = Banc()
    b.poser_son()
    b.site.reponse_voix = {"texte": "ouvre le volet du salon"}
    b.commander(commande="voix")
    b.commander(commande="maison", q="salon")
    b.commander(commande="piece")
    b.site.erreur = SiteErreur(403, {})
    b.commander(commande="maison_action", id="lampe-1", action="basculer")
    journal = b.bureau._log.tout()
    assert "salon" not in journal and "Lampe" not in journal and "lampe-1" not in journal


# --- l'en-tête WAV finalisé (le site refuse une taille de bloc fausse, nulle ou impaire) -------------------------

def _tailles(son):
    p = son.index(b"data")
    return int.from_bytes(son[4:8], "little"), int.from_bytes(son[p + 4:p + 8], "little"), len(son) - p - 8


def test_un_son_deja_juste_n_est_pas_change():
    from igor_bureau.voix import finaliser
    assert finaliser(WAV) == WAV


def test_les_tailles_a_zero_d_un_enregistrement_coupe_sont_recalculees():
    """pw-record tué avant d'avoir fini : les tailles RIFF et `data` sont restées à zéro."""
    from igor_bureau.voix import finaliser
    coupe = WAV[:4] + bytes(4) + WAV[8:40] + bytes(4) + WAV[44:1044]
    juste = finaliser(coupe)
    assert _tailles(juste) == (len(juste) - 8, 1000, 1000) and juste[44:] == WAV[44:1044]


def test_des_tailles_trop_grandes_ou_impaires_sont_ramenees_a_la_verite():
    from igor_bureau.voix import finaliser
    menteur = WAV[:4] + (10 ** 9).to_bytes(4, "little") + WAV[8:40] + (10 ** 9).to_bytes(4, "little") + WAV[44:1045]      # 1001 octets de son
    juste = finaliser(menteur)
    assert _tailles(juste) == (len(juste) - 8, 1000, 1000)


def test_le_bloc_data_est_trouve_derriere_un_autre_bloc():
    from igor_bureau.voix import finaliser
    avec_liste = WAV[:36] + b"LIST" + (6).to_bytes(4, "little") + b"INFOab" + b"data" + bytes(4) + bytes(500)
    juste = finaliser(avec_liste)
    assert _tailles(juste) == (len(juste) - 8, 500, 500)


@pytest.mark.parametrize("son", [WAV[:44], WAV[:45], WAV[:36], WAV[:20], WAV[:36] + b"LIST" + (10 ** 6).to_bytes(4, "little") + bytes(40)])
def test_sans_son_il_n_y_a_rien_a_envoyer(son):
    from igor_bureau.voix import finaliser
    assert finaliser(son) is None


def test_le_service_envoie_l_en_tete_recalcule():
    b = Banc()
    b.poser_son(WAV[:4] + bytes(4) + WAV[8:40] + bytes(4) + WAV[44:1044])
    assert b.commander(commande="voix") == {"ok": True, "texte": "allume la lampe"}
    [envoye] = [a[1] for a in b.site.appels if a[0] == "voix"]
    assert _tailles(envoye) == (len(envoye) - 8, 1000, 1000)


@pytest.mark.parametrize("statut", [400, 413])
def test_un_refus_du_site_dit_qui_a_refuse(statut):
    b = Banc()
    b.poser_son()
    b.site.erreur = SiteErreur(statut, {"error": "bad request"})
    assert b.commander(commande="voix") == {"ok": False, "erreur": "voix_trop_lourde" if statut == 413 else "voix_refusee"}


def test_un_en_tete_etendu_ou_charge_de_blocs_part_sous_la_forme_simple():
    """Certains enregistreurs annoncent le même PCM par l'en-tête « étendu » (0xFFFE) : le site, strict, le refuserait."""
    import struct
    from igor_bureau.voix import finaliser
    pcm = bytes(range(200))
    sous_format = b"\x01\x00\x00\x00\x00\x00\x10\x00\x80\x00\x00\xaa\x00\x38\x9b\x71"
    etendu = (b"RIFF" + bytes(4) + b"WAVEfmt " + struct.pack("<IHHIIHHHHI", 40, 0xFFFE, 1, 16000, 32000, 2, 16, 22, 16, 4) + sous_format
              + b"data" + (200).to_bytes(4, "little") + pcm)
    juste = finaliser(etendu)
    assert juste[:44] == b"RIFF" + (236).to_bytes(4, "little") + WAV[8:40] + (200).to_bytes(4, "little") and juste[44:] == pcm


@pytest.mark.parametrize("octet,valeur", [(20, 3), (22, 2), (24, 0x44), (34, 32)])
def test_un_autre_format_est_dit_illisible_ici_sans_partir(octet, valeur):
    b = Banc()
    b.poser_son(WAV[:octet] + bytes([valeur]) + WAV[octet + 1:])
    assert b.commander(commande="voix") == {"ok": False, "erreur": "son_illisible"}
    assert not [a for a in b.site.appels if a[0] == "voix"]

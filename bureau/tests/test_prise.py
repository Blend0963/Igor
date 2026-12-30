"""La prise locale : un socket Unix en 600, des requêtes JSON d'une ligne, une réponse JSON par ligne."""
import json
import os
import socket
import stat
import tempfile
from pathlib import Path

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from igor_bureau.capteurs import Releveur
from igor_bureau.client import Interrompu, Refuse, SiteErreur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.prise import LIGNE_MAX, Prise
from igor_bureau.service import Bureau


@pytest.fixture
def banc():
    dossier = Path(tempfile.mkdtemp()) / "igor"
    site = FauxSite()
    bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0), Reglages(wifi_maison=("maison",)), FichierEtat(dossier / "etat.json"),
                    FaussesActions(), log=Journal(), horloge=lambda: 1000.0)
    prise = Prise(str(dossier / "prise"), bureau.commander, log=Journal())
    prise.ouvrir()
    bureau.tic()
    yield prise, site, bureau
    prise.fermer()


def demander(prise, requete, brut=None):
    with socket.socket(socket.AF_UNIX) as c:
        c.settimeout(3)
        c.connect(prise.chemin)
        c.sendall(brut if brut is not None else (json.dumps(requete) + "\n").encode())
        lignes = [json.loads(l) for l in c.makefile(encoding="utf-8")]
    return lignes


def test_prise_en_600_dans_un_dossier_en_700(banc):
    prise, _, _ = banc
    assert stat.S_IMODE(os.stat(prise.chemin).st_mode) == 0o600
    assert stat.S_IMODE(os.stat(os.path.dirname(prise.chemin)).st_mode) == 0o700
    assert stat.S_ISSOCK(os.stat(prise.chemin).st_mode)


def test_la_prise_survit_a_un_accept_refuse(tmp_path):
    """Plus un descripteur de libre (EMFILE) : la prise attend et reprend, au lieu de ne plus jamais répondre."""
    p = Prise(str(tmp_path / "igor" / "prise"), lambda r, e: {"ok": True})
    p.ouvrir()
    vrai = p._serveur

    class S:
        fois = 0
        def accept(self):
            S.fois += 1
            if S.fois < 3:
                raise OSError(24, "EMFILE")
            return vrai.accept()
        def shutdown(self, x): vrai.shutdown(x)
        def close(self): vrai.close()
    p._serveur = S()
    try:
        for _ in range(2):          # l'attente en cours rend la première connexion ; la seconde passe après deux refus
            with socket.socket(socket.AF_UNIX) as s:
                s.settimeout(5)
                s.connect(p.chemin)
                s.sendall(b'{"commande":"x"}\n')
                assert s.makefile().readline() == '{"ok":true}\n'
        assert S.fois >= 3
    finally:
        p.fermer()


def test_etat(banc):
    prise, _, _ = banc
    [r] = demander(prise, {"commande": "etat"})
    assert r["ok"] is True and r["etat"]["presence"] == "actif" and r["etat"]["version"] == 1
    assert "position" not in json.dumps(r)


def test_parler_rend_les_morceaux_puis_la_reponse(banc):
    prise, site, _ = banc
    lignes = demander(prise, {"commande": "parler", "texte": "quelle heure est-il ?"})
    assert lignes == [{"texte": "Bon"}, {"texte": "jour."}, {"ok": True, "reponse": "Bonjour."}]
    assert ("parler", "quelle heure est-il ?") in site.appels


def test_une_question_dite_au_micro_le_dit_au_site(banc):
    prise, site, _ = banc
    demander(prise, {"commande": "parler", "texte": "salut", "voix": True})
    demander(prise, {"commande": "parler", "texte": "salut", "voix": "oui"})
    assert ("parler", "salut", "voix") in site.appels and ("parler", "salut") in site.appels


def test_dire_joue_le_son_puis_repond(banc, monkeypatch):
    prise, site, service = banc
    joues = []
    monkeypatch.setattr(service._parole, "_jouer", lambda son, arret: joues.append(son) or True)
    assert demander(prise, {"commande": "dire", "texte": "**Bonjour**"}) == [{"debut": True}, {"ok": True, "issue": "dit"}]
    assert ("dire", "Bonjour.") in site.appels and joues[0][:3] == b"ID3"
    assert demander(prise, {"commande": "taire"}) == [{"ok": True}]


@pytest.mark.parametrize("texte", ["", "  ", 3, None])
def test_dire_sans_texte_valable(banc, texte):
    assert demander(banc[0], {"commande": "dire", "texte": texte}) == [{"ok": False, "erreur": "requete_invalide"}]


def test_dire_se_tait_si_l_etat_de_la_session_est_inconnu(banc, monkeypatch):
    prise, site, service = banc
    monkeypatch.setattr(service, "_session", lambda: None)
    assert demander(prise, {"commande": "dire", "texte": "Bonjour"}) == [{"ok": True, "issue": "coupe"}]


def test_arreter_une_question(banc, monkeypatch):
    prise, site, _ = banc
    assert demander(prise, {"commande": "parler_arreter"}) == [{"ok": True}]
    site.question_en_cours = False
    assert demander(prise, {"commande": "parler_arreter"}) == [{"ok": False, "erreur": "introuvable"}]

    def coupe(*_, **__):
        raise Interrompu()
    monkeypatch.setattr(site, "parler", coupe)
    assert demander(prise, {"commande": "parler", "texte": "raconte"})[-1] == {"ok": True, "reponse": "", "interrompu": True}


def test_dire_se_tait_pendant_une_reunion(banc, monkeypatch):
    prise, site, service = banc
    monkeypatch.setattr(service, "_visio", lambda: True)
    assert demander(prise, {"commande": "dire", "texte": "Bonjour"}) == [{"ok": True, "issue": "coupe"}]
    assert not [a for a in site.appels if a[0] == "dire"]


@pytest.mark.parametrize("texte", ["", "  ", 3, None, "x" * 2001])
def test_parler_sans_texte_valable(banc, texte):
    prise, site, _ = banc
    assert demander(prise, {"commande": "parler", "texte": texte}) == [{"ok": False, "erreur": "requete_invalide"}]
    assert not [a for a in site.appels if a[0] == "parler"]


def test_telephone_rend_ce_que_dit_le_site_a_l_utilisateur_seul(banc):
    prise, _, _ = banc
    [r] = demander(prise, {"commande": "telephone"})
    assert r["ok"] is True and r["telephone"]["sonnerie"] == "vibreur" and r["telephone"]["position"]["lat"] == 48.0


def test_telephone_position_fraiche(banc):
    prise, site, _ = banc
    [r] = demander(prise, {"commande": "telephone", "position": True})
    assert r == {"ok": True, "position": {"etat": "fraiche", "position": {"lat": 48.5, "lon": 2.5, "accuracy": 8, "at": T}}}
    assert ("position",) in site.appels


def test_sonner_silence_attente(banc):
    prise, site, _ = banc
    assert demander(prise, {"commande": "sonner"}) == [{"ok": True, "etat": "sonne"}]
    site.reponse_sonner = {"etat": "injoignable"}
    assert demander(prise, {"commande": "sonner"}) == [{"ok": True, "etat": "injoignable"}]
    assert demander(prise, {"commande": "silence"}) == [{"ok": True}]
    assert demander(prise, {"commande": "attente", "active": True}) == [{"ok": True, "attente": True}]
    assert demander(prise, {"commande": "attente", "active": "oui"}) == [{"ok": False, "erreur": "requete_invalide"}]
    assert ("attente", True) in site.appels and ("silence",) in site.appels


def test_concentration(banc):
    prise, site, bureau = banc
    assert demander(prise, {"commande": "concentration"}) == [{"ok": True, "concentration": {"active": False, "jusqua": None}}]
    assert demander(prise, {"commande": "concentration", "active": True, "duree": 60}) == [{"ok": True, "concentration": {"active": True, "jusqua": T + 3_600_000}}]
    assert ("regler_concentration", True, 60) in site.appels
    assert demander(prise, {"commande": "etat"})[0]["etat"]["concentration"]["active"] is True     # le fichier suit aussitôt
    assert demander(prise, {"commande": "concentration", "active": True}) == [{"ok": True, "concentration": {"active": True, "jusqua": None}}]
    assert demander(prise, {"commande": "concentration", "active": False}) == [{"ok": True, "concentration": {"active": False, "jusqua": None}}]
    for faux in ({"active": True, "duree": 30}, {"active": "oui"}, {"active": False, "duree": 60}, {"duree": 60}):
        assert demander(prise, {"commande": "concentration", **faux}) == [{"ok": False, "erreur": "requete_invalide"}]


@pytest.mark.parametrize("erreur,code", [
    (SiteErreur(404, {"error": "aucun_telephone"}), "aucun_telephone"), (SiteErreur(0, None, "site injoignable"), "hors_ligne"),
    (Refuse(401, {"error": "refused"}), "refuse"), (SiteErreur(403, {"error": "not allowed"}), "pas_le_droit"),
    (SiteErreur(429, {}), "trop_de_demandes"), (SiteErreur(502, {}), "igor_indisponible"), (RuntimeError("x"), "erreur"),
])
def test_les_erreurs_du_site_deviennent_des_codes(banc, erreur, code):
    prise, site, _ = banc
    site.erreur = erreur
    for commande in ("sonner", "telephone", "silence"):
        assert demander(prise, {"commande": commande}) == [{"ok": False, "erreur": code}]
    assert demander(prise, {"commande": "parler", "texte": "x"}) == [{"ok": False, "erreur": code}]


@pytest.mark.parametrize("requete", [{"commande": "verrouiller"}, {"commande": "executer", "args": ["reboot"]}, {"commande": "maj"}, {"commande": ""}, {"commande": 3}, {}])
def test_commande_inconnue(banc, requete):
    prise, site, _ = banc
    avant = list(site.appels)
    assert demander(prise, requete) == [{"ok": False, "erreur": "commande_inconnue"}]
    assert site.appels == avant


@pytest.mark.parametrize("brut", [b"pas du json\n", b"[1,2]\n", b'"etat"\n', b"\n", b"\xff\xfe\n"])
def test_requete_illisible(banc, brut):
    prise, _, _ = banc
    assert demander(prise, None, brut=brut) == [{"ok": False, "erreur": "requete_invalide"}]


def test_ligne_trop_longue(banc):
    prise, _, _ = banc
    brut = (json.dumps({"commande": "parler", "texte": "x" * (LIGNE_MAX + 10)}) + "\n").encode()
    assert demander(prise, None, brut=brut) == [{"ok": False, "erreur": "requete_invalide"}]


def test_la_prise_survit_a_un_client_qui_raccroche(banc):
    prise, _, _ = banc
    with socket.socket(socket.AF_UNIX) as c:
        c.connect(prise.chemin)
    assert demander(prise, {"commande": "etat"})[0]["ok"] is True


def test_rouvrir_par_dessus_une_vieille_prise_et_fermer_l_efface(banc):
    prise, _, bureau = banc
    autre = Prise(prise.chemin, bureau.commander, log=Journal())
    autre.ouvrir()
    assert demander(autre, {"commande": "etat"})[0]["ok"] is True
    autre.fermer()
    assert not os.path.exists(prise.chemin)


def test_refuse_d_ecraser_autre_chose_qu_une_prise(tmp_path):
    (tmp_path / "prise").write_text("un fichier")
    with pytest.raises(OSError):
        Prise(str(tmp_path / "prise"), lambda r, e: {"ok": True}, log=Journal()).ouvrir()
    assert (tmp_path / "prise").read_text() == "un fichier"

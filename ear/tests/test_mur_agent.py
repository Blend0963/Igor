import json
import os
import socket
import stat
import tempfile
import threading
from pathlib import Path

import pytest

from igor_mur.agent import Agent
from igor_mur.client import Refuse, SiteErreur, Silence

T = 1_700_000_000_000


class FauxSite:
    hote = "igor.exemple.fr"

    def __init__(self, scenarios=None, maintenant=T):
        self.maintenant = maintenant
        self.scenarios = list(scenarios or [])
        self.recus = []
        self.liens = 0

    def maintenant_ms(self):
        return self.maintenant

    def jeton(self):
        self.liens += 1
        return "/site/app/mur/ouvrir?j=abc123"

    def recu(self, ids):
        self.recus.append(list(ids))

    def evenements(self):
        s = self.scenarios.pop(0)
        for e in s["evenements"]:
            yield e
        if s.get("fin"):
            raise s["fin"]


def ordre(kind="ecran", value="off", at=T, id="o1"):
    return ("ordre", {"id": id, "at": at, "kind": kind, "value": value})


def prise_courte():
    return str(Path(tempfile.mkdtemp()) / "agent.sock")


def parler(chemin, commande, lignes=1):
    with socket.socket(socket.AF_UNIX) as c:
        c.settimeout(3)
        c.connect(chemin)
        c.sendall(commande.encode())
        f = c.makefile()
        return [f.readline() for _ in range(lignes)]


@pytest.fixture
def agent():
    site = FauxSite()
    a = Agent(site, prise=prise_courte())
    a.ouvrir_prise()
    yield a
    a.fermer()


def test_prise_en_0660(agent):
    assert stat.S_IMODE(os.stat(agent.prise).st_mode) == 0o660


def test_lien_est_une_url_https_complete(agent):
    [r] = parler(agent.prise, "lien\n")
    assert r.strip() == "https://igor.exemple.fr/site/app/mur/ouvrir?j=abc123"
    assert "/site/app/mur/ouvrir?j=" in r


def test_commande_inconnue_recoit_erreur(agent):
    assert parler(agent.prise, "reboot\n") == ["erreur\n"]
    assert parler(agent.prise, "\n") == ["erreur\n"]


def test_lien_en_echec_recoit_erreur():
    class Casse(FauxSite):
        def jeton(self):
            raise SiteErreur(500)

    a = Agent(Casse(), prise=prise_courte())
    a.ouvrir_prise()
    try:
        assert parler(a.prise, "lien\n") == ["erreur\n"]
    finally:
        a.fermer()


def test_lien_refuse_une_url_d_un_autre_site():
    class Autre(FauxSite):
        def jeton(self):
            return "https://autre.exemple/x"

    a = Agent(Autre(), prise=prise_courte())
    a.ouvrir_prise()
    try:
        assert parler(a.prise, "lien\n") == ["erreur\n"]
    finally:
        a.fermer()


def test_ecouter_recoit_les_ordres_en_json(agent):
    with socket.socket(socket.AF_UNIX) as c:
        c.settimeout(3)
        c.connect(agent.prise)
        c.sendall(b"ecouter\n")
        f = c.makefile()
        agent.attendre_ecouteurs(1)
        agent.diffuser({"kind": "ecran", "value": "off"})
        assert json.loads(f.readline()) == {"kind": "ecran", "value": "off"}


def test_ordre_frais_relaye_puis_recu():
    site = FauxSite()
    a = Agent(site, prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    a.traiter(*ordre(at=T - 5_000))
    assert vus == [{"kind": "ecran", "value": "off"}]
    assert site.recus == [["o1"]]


def test_ordre_vieux_de_121_secondes_ignore():
    site = FauxSite()
    a = Agent(site, prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    a.traiter(*ordre(at=T - 121_000))
    assert vus == []


def test_limites_de_fraicheur():
    a = Agent(FauxSite(), prise=prise_courte())
    assert a.frais(T - 120_000)
    assert not a.frais(T - 120_001)
    assert a.frais(T + 300_000)
    assert not a.frais(T + 300_001)


def test_ordre_sans_heure_ou_mal_forme_ignore():
    a = Agent(FauxSite(), prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    a.traiter("ordre", {"id": "o1", "kind": "ecran", "value": "off"})
    a.traiter("ordre", {"id": "o1", "at": "hier", "kind": "ecran", "value": "off"})
    a.traiter("ordre", {"id": "o1", "at": T, "kind": "ecran", "value": "bizarre"})
    a.traiter("ordre", {"id": "o1", "at": T, "kind": "ouvrir", "value": "x"})
    a.traiter("etat", {"entity_id": "x"})
    assert vus == []


def test_luminosite_relayee():
    a = Agent(FauxSite(), prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    a.traiter(*ordre(kind="luminosite", value=40))
    assert vus == [{"kind": "luminosite", "value": 40}]


def test_reconnexion_5_10_30_60():
    erreur = SiteErreur(500)
    scenarios = [{"evenements": [], "fin": erreur} for _ in range(6)] + [{"evenements": [], "fin": Silence()}]
    site = FauxSite(scenarios)
    a = Agent(site, prise=prise_courte())
    pauses = []
    arret = threading.Event()

    def dormir(s):
        pauses.append(s)
        if len(pauses) == 6:
            arret.set()
        return arret.is_set()

    a.boucle(arret, dormir=dormir)
    assert pauses == [5, 10, 30, 60, 60, 60]


def test_reconnexion_repart_a_5_apres_un_evenement():
    site = FauxSite([
        {"evenements": [], "fin": SiteErreur(500)},
        {"evenements": [], "fin": SiteErreur(500)},
        {"evenements": [("etat", {})], "fin": Silence()},
        {"evenements": [], "fin": Refuse(401)},
    ])
    a = Agent(site, prise=prise_courte())
    pauses = []
    arret = threading.Event()

    def dormir(s):
        pauses.append(s)
        if len(pauses) == 4:
            arret.set()
        return arret.is_set()

    a.boucle(arret, dormir=dormir)
    assert pauses == [5, 10, 5, 10]


def test_une_erreur_inattendue_ne_tue_pas_la_boucle():
    site = FauxSite([{"evenements": [], "fin": RuntimeError("boum")}, {"evenements": [], "fin": SiteErreur(500)}])
    a = Agent(site, prise=prise_courte(), log=lambda m: None)
    arret = threading.Event()
    pauses = []

    def dormir(s):
        pauses.append(s)
        if len(pauses) == 2:
            arret.set()
        return arret.is_set()

    a.boucle(arret, dormir=dormir)
    assert len(pauses) == 2


def test_boucle_traite_les_ordres_du_flux():
    site = FauxSite([{"evenements": [ordre(at=T)], "fin": Silence()}])
    a = Agent(site, prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    arret = threading.Event()
    a.boucle(arret, dormir=lambda s: arret.set() or True)
    assert vus == [{"kind": "ecran", "value": "off"}]
    assert site.recus == [["o1"]]


def test_lien_https_relaye_et_le_reste_ignore():
    a = Agent(FauxSite(), prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    a.traiter("ordre", {"id": "o1", "at": T, "kind": "lien", "value": "https://exemple.fr/page"})
    for mauvais in ("http://exemple.fr", "https://moi:mdp@exemple.fr/", "https://exemple.fr/a b", "javascript:alert(1)", "https://", 42):
        a.traiter("ordre", {"id": "o2", "at": T, "kind": "lien", "value": mauvais})
    assert vus == [{"kind": "lien", "value": "https://exemple.fr/page"}]


def test_ordre_veille_relaye():
    site = FauxSite()
    a = Agent(site, prise=prise_courte())
    vus = []
    a.diffuser = vus.append
    a.traiter(*ordre(value="veille"))
    assert vus == [{"kind": "ecran", "value": "veille"}]


def test_ordre_ecran_veille_est_accuse_au_site_et_journalise():
    """Le cœur attend cet accusé (5 s) pour le bouton ⏻ : l'agent l'envoie dès qu'il a relayé l'ordre."""
    site = FauxSite()
    journal = []
    a = Agent(site, prise=prise_courte(), log=journal.append)
    vus = []
    a.diffuser = vus.append
    a.traiter(*ordre(value="veille", id="o-veille"))
    assert vus == [{"kind": "ecran", "value": "veille"}]
    assert site.recus == [["o-veille"]]
    assert any("ordre écran « veille » reçu" in l for l in journal)
    assert any("accusé de réception de l'ordre écran" in l for l in journal)


def test_ordre_ecran_perime_est_quand_meme_accuse():
    site = FauxSite()
    a = Agent(site, prise=prise_courte(), log=lambda m: None)
    a.traiter("ordre", {"id": "vieux", "at": T - 10 * 60_000, "kind": "ecran", "value": "veille"})
    assert site.recus == [["vieux"]]


# --- la mise à jour demandée par le site (ordre `maj`, valeur `agent`) ------------------------------

def test_ordre_maj_pose_la_demande_sans_rien_relayer(tmp_path):
    site = FauxSite()
    journal = []
    a = Agent(site, prise=str(tmp_path / "agent.sock"), log=journal.append)
    vus = []
    a.diffuser = vus.append
    a.traiter(*ordre(kind="maj", value="agent", at=T - 1_000))
    demande = tmp_path / "maj-demandee"
    assert demande.is_file() and not demande.is_symlink()
    assert demande.read_text() == ""          # une simple demande : aucun contenu, aucun argument
    assert stat.S_IMODE(demande.stat().st_mode) == 0o644
    assert vus == []                          # jamais transmise au service d'écran
    assert site.recus == [["o1"]]
    assert any("mise à jour" in m for m in journal)


@pytest.mark.parametrize("valeur", ["", "on", "agent; rm -rf /", 1, None, ["agent"], "AGENT"])
def test_ordre_maj_avec_une_autre_valeur_ignore(tmp_path, valeur):
    site = FauxSite()
    a = Agent(site, prise=str(tmp_path / "agent.sock"), log=lambda m: None)
    a.traiter(*ordre(kind="maj", value=valeur))
    assert not (tmp_path / "maj-demandee").exists()
    assert site.recus == [["o1"]]


def test_ordre_maj_perime_ignore(tmp_path):
    a = Agent(FauxSite(), prise=str(tmp_path / "agent.sock"), log=lambda m: None)
    a.traiter(*ordre(kind="maj", value="agent", at=T - 121_000))
    assert not (tmp_path / "maj-demandee").exists()


def test_demande_maj_ne_suit_jamais_un_lien_symbolique(tmp_path):
    cible = tmp_path / "ailleurs"
    cible.write_text("intact")
    (tmp_path / "maj-demandee").symlink_to(cible)
    journal = []
    a = Agent(FauxSite(), prise=str(tmp_path / "agent.sock"), log=journal.append)
    assert a.demander_maj() is False
    assert cible.read_text() == "intact"
    assert "impossible" in journal[-1]


def test_demande_maj_deja_posee_reste_une_seule_demande(tmp_path):
    a = Agent(FauxSite(), prise=str(tmp_path / "agent.sock"), log=lambda m: None)
    assert a.demander_maj() is True
    assert a.demander_maj() is True
    assert [p.name for p in tmp_path.iterdir()] == ["maj-demandee"]


def test_commande_page_fermee_est_dite_au_site(agent):
    agent.site.pages = []
    agent.site.page = agent.site.pages.append
    assert parler(agent.prise, "page-fermee\n") == ["ok\n"]
    assert agent.site.pages == [False]


def test_page_fermee_site_en_panne_ne_plante_pas(agent):
    def casse(ouverte):
        raise SiteErreur(0, None, "injoignable")
    agent.site.page = casse
    assert parler(agent.prise, "page-fermee\n") == ["erreur\n"]


def test_ordre_fermer_page_relaye_sans_valeur():
    a = Agent(FauxSite(), prise="/inexistant")
    vus = []
    a.diffuser = vus.append
    a.traiter("ordre", {"id": "o9", "at": T, "kind": "fermer_page"})
    assert vus == [{"kind": "fermer_page"}]
    vus.clear()
    a.traiter("ordre", {"id": "o9", "at": T - 200_000, "kind": "fermer_page"})   # périmé
    assert vus == []

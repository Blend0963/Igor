"""Le socle des pages en fenêtre : le filtre PAR PAGE tenu par le service, l'écran verrouillé, le PC borné, les formes."""
import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.pages import PAGES
from igor_bureau.pages import commun
from igor_bureau.service import COMMANDES_FENETRE
from pages_banc import FIL, Banc

TOUTES = [(page, commande) for page, commandes in PAGES.items() for commande in commandes]


def test_les_douze_pages_et_aucune_commande_de_la_maison():
    assert set(PAGES) == {"fils", "memoire", "agenda", "notes", "musique", "rappels", "bourse", "actualites", "telephone", "couts", "homelab", "reglages"}
    for commandes in PAGES.values():
        assert not set(commandes) & (set(COMMANDES_FENETRE) - {"session"})
        assert not set(commandes) & {"parler", "voix", "etat", "concentration", "piece", "maison", "session"}


def test_une_commande_n_appartient_qu_a_une_page():
    vues = [c for commandes in PAGES.values() for c in commandes]
    assert len(vues) == len(set(vues))


@pytest.mark.parametrize("page,commande", TOUTES)
def test_une_page_ne_peut_appeler_que_ses_commandes(tmp_path, page, commande):
    b = Banc(tmp_path)
    for autre in PAGES:
        if autre != page:
            assert b.c(autre, commande) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.bureau.commander_pages({"commande": commande}, lambda o: None) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.bureau.commander_pages({"commande": commande, "page": ["fils"]}, lambda o: None) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.parti() == [] and b.site.appels == []


@pytest.mark.parametrize("commande", ["parler", "voix", "etat", "maison_vue", "maison_action", "maison_alarme", "concentration", "piece", "inconnue", None])
def test_rien_d_autre_ne_passe_la_prise_des_pages(tmp_path, commande):
    b = Banc(tmp_path)
    for page in list(PAGES) + [None, "maison"]:
        assert b.bureau.commander_pages({"commande": commande, "page": page, "texte": "ouvre la porte"}, lambda o: None) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.parti() == [] and b.site.appels == []


def test_la_fenetre_homelab_et_celle_des_pages_s_ouvrent_l_une_l_autre(tmp_path):
    b = Banc(tmp_path)
    b.temps = 10
    assert b.c("fils", "ouvrir_page", vers="homelab") == {"ok": True}
    for n, page in enumerate(["maison", "explorer", *(p for p in PAGES if p != "homelab")]):
        b.temps = 20 + 10 * n
        assert b.c("homelab", "ouvrir_page", vers=page) == {"ok": True}, page
    b.temps = 900
    for page, vers in (("homelab", "homelab"), ("homelab", "terminal"), ("fils", "notes")):
        assert b.c(page, "ouvrir_page", vers=vers)["ok"] is False
    # La page « Homelab » n'est plus servie par la prise des pages, pas même pour ouvrir.
    assert b.bureau.commander_pages({"commande": "ouvrir_page", "page": "homelab", "vers": "maison"}, None) == {"ok": False, "erreur": "requete_invalide"}


def test_session_est_servie_a_l_hote_sans_page(tmp_path):
    assert Banc(tmp_path).bureau.commander_pages({"commande": "session"}, lambda o: None) == {"ok": True, "presence": "actif"}


@pytest.mark.parametrize("page,commande", TOUTES)
@pytest.mark.parametrize("session", ["verrouille", "veille", None])
def test_ecran_verrouille_tout_est_refuse_et_rien_ne_part(tmp_path, page, commande, session):
    b = Banc(tmp_path, session=session)
    assert b.c(page, commande, id=FIL, texte="x") == {"ok": False, "erreur": "verrouille"}
    assert b.parti() == [] and b.site.appels == []


@pytest.mark.parametrize("page,commande", TOUTES)
def test_le_pc_borne_n_entre_dans_aucune_page(tmp_path, page, commande):
    b = Banc(tmp_path, admin=False)
    assert b.c(page, commande, id=FIL, texte="x") == {"ok": False, "erreur": "pas_le_droit"}
    assert b.parti() == [] and [a[0] for a in b.site.appels] == ["moi"]


def test_le_droit_est_relu_au_plus_une_fois_par_minute_et_jamais_garde_apres_un_refus(tmp_path):
    b = Banc(tmp_path)
    b.c("actualites", "actualites"); b.c("actualites", "actualites")
    assert [a[0] for a in b.site.appels].count("moi") == 1
    b.site.admin = False
    b.temps = 61.0
    assert b.c("actualites", "actualites")["erreur"] == "pas_le_droit"
    b.site.admin = True
    assert b.c("actualites", "actualites")["ok"] is True      # un refus n'est jamais gardé


def test_hors_ligne_le_droit_ne_se_devine_pas(tmp_path):
    b = Banc(tmp_path)
    b.site.erreur = SiteErreur(0, None, "x")
    assert b.c("memoire", "memoire") == {"ok": False, "erreur": "hors_ligne"}


@pytest.mark.parametrize("statut,code", [(0, "hors_ligne"), (403, "pas_le_droit"), (404, "introuvable"), (409, "conflit"), (413, "trop_long"),
                                         (429, "trop_de_demandes"), (500, "igor_indisponible"), (502, "igor_indisponible"), (400, "requete_invalide")])
def test_une_erreur_du_site_devient_un_code_court_jamais_son_texte(tmp_path, statut, code):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/actualites", SiteErreur(statut, {"error": "<b>le texte du site</b>"}))
    assert b.c("actualites", "actualites") == {"ok": False, "erreur": code}


def test_les_formes():
    with pytest.raises(ValueError):
        commun.arguments({"commande": "x", "page": "y", "chemin": "/etc/passwd"}, id=commun.ident)
    for mauvais in ["", "a/b", "../x", "a b", "é", "x" * 81, 3, None, ["a"], "a?b", "a%2f"]:
        with pytest.raises(ValueError):
            commun.ident(mauvais)
    assert commun.ident("Abc_-123") == "Abc_-123"
    assert commun.texte(20)("  bon\x1b[2Jjour ") == "bon[2Jjour"
    for mauvais in ["", "   ", "x" * 11, 4, None]:
        with pytest.raises(ValueError):
            commun.texte(10)(mauvais)
    with pytest.raises(ValueError):
        commun.entier(0, 5)(True)
    with pytest.raises(ValueError):
        commun.octets(4)("éééé")
    assert commun.nombre(float("nan")) is None and commun.nombre(True) is None and commun.nombre(3.5) == 3.5
    assert commun.elements([{"a": 1}] * 50, lambda x: x, 3) == [{"a": 1}] * 3
    assert commun.id_ou_rien("a/b") is None


def test_rien_n_est_journalise_ni_ecrit(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/memoire", {"faits": [{"id": "f1", "texte": "Camille aime le thé", "categorie": "preference"}]})
    b.c("memoire", "memoire")
    assert "Camille" not in b.journal.tout() and "thé" not in b.journal.tout()
    assert [p.name for p in tmp_path.iterdir()] in ([], ["etat.json"])

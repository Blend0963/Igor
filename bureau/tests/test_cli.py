"""La commande `igor` : elle ne parle qu'à la prise locale, jamais au site."""
import tempfile
from pathlib import Path

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from igor_bureau import cli
from igor_bureau.capteurs import Releveur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.prise import Prise
from igor_bureau.service import Bureau


@pytest.mark.parametrize("args,requete", [
    (["etat"], {"commande": "etat"}),
    (["telephone"], {"commande": "telephone"}),
    (["telephone", "position"], {"commande": "telephone", "position": True}),
    (["sonner"], {"commande": "sonner"}),
    (["silence"], {"commande": "silence"}),
    (["attente"], {"commande": "attente", "active": True}),
    (["attente", "non"], {"commande": "attente", "active": False}),
    (["concentration"], {"commande": "concentration", "active": True}),
    (["concentration", "60"], {"commande": "concentration", "active": True, "duree": 60}),
    (["concentration", "120"], {"commande": "concentration", "active": True, "duree": 120}),
    (["concentration", "fin"], {"commande": "concentration", "active": False}),
    (["concentration", "etat"], {"commande": "concentration"}),
    (["quelle heure est-il ?"], {"commande": "parler", "texte": "quelle heure est-il ?"}),
    (["allume", "la", "lampe"], {"commande": "parler", "texte": "allume la lampe"}),
    # Une phrase qui commence comme une commande reste une phrase.
    (["sonner", "chez", "le", "voisin"], {"commande": "parler", "texte": "sonner chez le voisin"}),
    (["concentration", "45"], {"commande": "parler", "texte": "concentration 45"}),
    (["--", "etat"], {"commande": "parler", "texte": "etat"}),
])
def test_analyse(args, requete):
    assert cli.analyser(args) == requete


@pytest.mark.parametrize("args", [[], ["-h"], ["--help"], ["  "]])
def test_sans_rien_c_est_le_mode_d_emploi(args):
    sorties = []
    assert cli.analyser(args) is None
    assert cli.main(args, env={"XDG_RUNTIME_DIR": "/nulle/part"}, sortie=sorties.append) == 2
    assert "igor" in "\n".join(sorties)


def lancer(args, reponses):
    """Lance la commande contre une fausse prise : `reponses` est la suite de lignes rendues."""
    sorties, vues = [], []

    def demander(chemin, requete):
        vues.append((chemin, requete))
        yield from reponses

    code = cli.main(args, env={"XDG_RUNTIME_DIR": "/run/user/1000"}, sortie=sorties.append, demander=demander, ecrire=sorties.append)
    return code, sorties, vues


def test_la_commande_passe_par_la_prise_du_dossier_d_execution():
    code, sorties, vues = lancer(["silence"], [{"ok": True}])
    assert code == 0 and vues == [("/run/user/1000/igor/prise", {"commande": "silence"})]
    assert sorties == ["La sonnerie est arrêtée."]


def test_parler_ecrit_au_fil_puis_finit_la_ligne():
    code, sorties, _ = lancer(["bonjour"], [{"texte": "Bon"}, {"texte": "jour."}, {"ok": True, "reponse": "Bonjour."}])
    assert code == 0 and "".join(sorties) == "Bonjour.\n"


def test_parler_d_un_bloc():
    code, sorties, _ = lancer(["bonjour"], [{"ok": True, "reponse": "Bonjour."}])
    assert code == 0 and "".join(sorties) == "Bonjour.\n"


def test_sonner_et_injoignable():
    assert lancer(["sonner"], [{"ok": True, "etat": "sonne"}])[1] == ["Le téléphone sonne. « igor silence » l'arrête."]
    code, sorties, _ = lancer(["sonner"], [{"ok": True, "etat": "injoignable"}])
    assert code == 1 and "injoignable" in sorties[0] and "igor attente" in sorties[0]


def test_telephone_lisible():
    tel = {"joignable": True, "position": {"lat": 48.0, "lon": 2.0, "accuracy": 12, "at": T}, "batterie": 64, "enCharge": True, "sonnerie": "vibreur", "vuA": T, "sonne": False, "attente": True}
    code, sorties, _ = lancer(["telephone"], [{"ok": True, "telephone": tel}])
    texte = "\n".join(sorties)
    assert code == 0 and "joignable" in texte and "64 %" in texte and "en charge" in texte and "vibreur" in texte and "48.0" in texte and "12 m" in texte
    assert "dès qu'il revient" in texte


def test_telephone_sans_rien():
    tel = {"joignable": False, "position": None, "batterie": None, "enCharge": None, "sonnerie": None, "vuA": None, "sonne": False, "attente": False}
    code, sorties, _ = lancer(["telephone"], [{"ok": True, "telephone": tel}])
    assert code == 0 and "injoignable" in "\n".join(sorties) and "Position inconnue" in "\n".join(sorties)


def test_concentration_dite():
    assert "jusqu'à l'arrêt" in lancer(["concentration"], [{"ok": True, "concentration": {"active": True, "jusqua": None}}])[1][0]
    assert "terminée" in lancer(["concentration", "fin"], [{"ok": True, "concentration": {"active": False, "jusqua": None}}])[1][0]
    assert "jusqu'à" in lancer(["concentration", "60"], [{"ok": True, "concentration": {"active": True, "jusqua": T}}])[1][0]


@pytest.mark.parametrize("code_erreur,mot", [("aucun_telephone", "téléphone"), ("hors_ligne", "joindre"), ("refuse", "appair"), ("pas_le_droit", "droit"),
                                              ("trop_de_demandes", "Trop"), ("igor_indisponible", "répondre"), ("un_code_inconnu", "erreur")])
def test_les_erreurs_sont_dites_en_francais(code_erreur, mot):
    code, sorties, _ = lancer(["sonner"], [{"ok": False, "erreur": code_erreur}])
    assert code == 1 and mot in sorties[0]


def test_service_arrete():
    def demander(chemin, requete):
        raise FileNotFoundError(chemin)
        yield
    sorties = []
    assert cli.main(["etat"], env={"XDG_RUNTIME_DIR": "/run/user/1000"}, sortie=sorties.append, demander=demander) == 1
    assert "systemctl --user" in sorties[0]


def test_reponse_coupee():
    code, sorties, _ = lancer(["bonjour"], [{"texte": "Bon"}])
    assert code == 1


def test_sans_dossier_d_execution():
    sorties = []
    assert cli.main(["etat"], env={}, sortie=sorties.append) == 1
    assert "XDG_RUNTIME_DIR" in sorties[0]


def test_de_bout_en_bout_par_une_vraie_prise():
    racine = Path(tempfile.mkdtemp())
    site = FauxSite()
    bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0), Reglages(wifi_maison=("maison",)), FichierEtat(racine / "igor" / "etat.json"),
                    FaussesActions(), log=Journal(), horloge=lambda: 1000.0)
    prise = Prise(str(racine / "igor" / "prise"), bureau.commander, log=Journal())
    prise.ouvrir()
    try:
        bureau.tic()
        sorties = []
        env = {"XDG_RUNTIME_DIR": str(racine)}
        assert cli.main(["dis", "bonjour"], env=env, sortie=sorties.append, ecrire=sorties.append) == 0
        assert "".join(sorties) == "Bonjour.\n" and ("parler", "dis bonjour") in site.appels
        sorties.clear()
        assert cli.main(["etat"], env=env, sortie=sorties.append) == 0
        assert "Igor est connecté" in "\n".join(sorties) and "80 %" in "\n".join(sorties)
        assert "version 142 du système (il y a 60 min), 12 gardées" in "\n".join(sorties)
        assert cli.main(["concentration", "120"], env=env, sortie=sorties.append) == 0
        assert ("regler_concentration", True, 120) in site.appels
    finally:
        prise.fermer()

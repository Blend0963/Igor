"""Igor à côté du terminal (igor_bureau/terminal.py) et le crochet de la page « Homelab ». Aucun accès aux machines d'ici."""
import json
import shutil
import socket

import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.prise import LIGNE_ENTIERE_MAX, Prise
from igor_bureau.terminal import nom_de_terminal
from pages_banc import Banc
from test_surcouche_js import js

BASE = "/site/app/bureau/homelab"


def banc(tmp_path, **kw):
    b = Banc(tmp_path, **kw)
    b.t = lambda quoi, **a: b.bureau.commander({"commande": "terminal", "quoi": quoi, **a}, lambda o: None)
    return b


def test_une_question_et_des_etapes_sures(tmp_path):
    b = banc(tmp_path)
    b.pose("POST", BASE + "/aide", {"texte": "Voyez\x1b[2J.", "etapes": [{"commande": "docker ps", "modifie": False}, {"commande": "docker restart web", "modifie": True}, {"commande": "ls"}, {"commande": "ls\nrm x", "modifie": False},
                                                                        {"commande": "ls \u202ex", "modifie": False}, {"commande": "a\u200bb"}, "x"], "autre": 1})
    r = b.t("aide", question="Pourquoi ?", machine="serveur-1", sorties=[{"commande": "docker ps", "texte": "web  Exited"}], fil=[{"de": "moi", "texte": "Bonjour"}])
    assert r == {"ok": True, "texte": "Voyez[2J.", "etapes": [{"commande": "docker ps", "modifie": False}, {"commande": "docker restart web", "modifie": True}, {"commande": "ls", "modifie": True}]}
    (methode, chemin, corps), = b.parti()
    assert (methode, chemin) == ("POST", BASE + "/aide") and set(corps) == {"question", "machine", "systeme", "sorties", "fil"}


@pytest.mark.parametrize("quoi, a", [("aide", {}), ("aide", {"question": "x"}), ("aide", {"question": "x", "machine": "m", "sorties": [{"commande": "a", "texte": "b", "x": 1}]}),
                                     ("aide", {"question": "x" * 1001, "machine": "m"}), ("aide", {"question": "x", "machine": "m", "sorties": [{"commande": "a", "texte": "b" * 8001}]}),
                                     ("aide", {"question": "x", "machine": "m", "adresse": "y"}), ("executer", {"x": "ls"}), ("procedure_ajouter", {"nom": "x"}), ("procedure_ajouter", {"nom": "x", "etapes": ["a\nb"]}),
                                     ("procedure_retirer", {"id": "../x"}), ("instantane", {"machine": "a/b"}), ("instantane", {}), (["aide"], {})])
def test_formes_fermees(tmp_path, quoi, a):
    b = banc(tmp_path)
    assert b.t(quoi, **a) == {"ok": False, "erreur": "requete_invalide"} and b.parti() == []


def test_les_procedures(tmp_path):
    b = banc(tmp_path)
    p = {"id": "p_0123456789ab", "nom": "Journaux", "etapes": [{"commande": "docker ps", "modifie": False}]}
    b.pose("GET", BASE + "/procedures", {"procedures": [p, {**p, "id": "x"}, {**p, "etapes": []}]})
    b.pose("POST", BASE + "/procedures", {"ok": True})
    b.pose("POST", BASE + "/procedures/retirer", {"ok": True})
    assert b.t("procedures") == {"ok": True, "procedures": [p]}
    assert b.t("procedure_ajouter", nom="Journaux", etapes=["docker ps"]) == {"ok": True}
    assert b.t("procedure_retirer", id="p_0123456789ab") == {"ok": True}
    assert b.parti()[1:] == [("POST", BASE + "/procedures", {"nom": "Journaux", "etapes": [{"commande": "docker ps"}]}), ("POST", BASE + "/procedures/retirer", {"id": "p_0123456789ab"})]


def test_l_instantane_de_la_machine_du_meme_nom(tmp_path):
    b = banc(tmp_path)
    ref = "c_0123456789ab"
    b.pose("GET", BASE, {"elements": [{"nom": "Vidéo", "actions": [{"nom": "Redémarrer", "ref": "c_000000000000"}, {"nom": "Créer un instantané", "ref": ref}]}, {"nom": "Autre", "actions": []}]})
    b.pose("POST", BASE + "/action", {"ok": True})
    assert b.t("instantane", machine="video") == {"ok": True} and b.parti()[-1] == ("POST", BASE + "/action", {"ref": ref})
    assert b.t("instantane", machine="autre") == {"ok": False, "erreur": "sans_instantane"}
    assert nom_de_terminal("  Été — Serveur 1 ") == "ete-serveur-1"


def test_les_gardes(tmp_path):
    assert banc(tmp_path, session="verrouille").t("procedures")["erreur"] == "verrouille"
    assert banc(tmp_path, admin=False).t("procedures")["erreur"] == "pas_le_droit"


def test_la_page_demande_un_terminal_par_son_nom(tmp_path):
    b = banc(tmp_path)
    b.temps = 10
    assert b.c("homelab", "terminal_ouvrir", nom="serveur-1") == {"ok": True}
    pose = json.loads((tmp_path / "etat.json").read_text())["ouvrir"]
    assert (pose["page"], pose["nom"]) == ("terminal", "serveur-1") and set(pose) == {"page", "nom", "a"}
    # La vraie suite du chemin : la règle de la surcouche lit cette demande, telle qu'elle est posée, et une seule fois.
    if shutil.which("node"):
        assert js("fenetre.js", "terminalDemande", pose, 0, pose["a"] + 900) == "serveur-1"
        assert js("fenetre.js", "terminalDemande", pose, pose["a"], pose["a"] + 900) == ""
    assert b.c("homelab", "terminal_ouvrir", nom="serveur-2") == {"ok": False, "erreur": "occupe"}
    b.temps, b.session = 20, "verrouille"
    assert b.c("homelab", "terminal_ouvrir", nom="serveur-2")["erreur"] == "verrouille"
    # Les prises des fenêtres web n'ont ni « terminal », ni rien qui y ressemble.
    b.session = "actif"
    for prise in (b.bureau.commander_pages, b.bureau.commander_fenetre, b.bureau.commander_explorer):
        assert prise({"commande": "terminal", "quoi": "procedures"}, None)["ok"] is False


def test_la_prise_entiere_porte_trois_sorties(tmp_path):
    p = Prise(str(tmp_path / "d/prise"), lambda r, e: {"ok": True, "n": len(r["x"])}, ligne_max=LIGNE_ENTIERE_MAX)
    p.ouvrir()
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(p.chemin)
        s.sendall((json.dumps({"x": "é" * 24000}, ensure_ascii=False) + "\n").encode())
        assert json.loads(s.makefile().readline()) == {"ok": True, "n": 24000}
    p.fermer()

"""Igor à côté du terminal (igor_bureau/terminal.py) derrière la commande `homelab_aide` de la fenêtre « Homelab ». Aucun accès aux machines d'ici."""
import json
import socket

import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.prise import LIGNE_HOMELAB_MAX, Prise
from igor_bureau.terminal import nom_de_terminal
from pages_banc import Banc

BASE = "/site/app/bureau/homelab"


def banc(tmp_path, **kw):
    b = Banc(tmp_path, **kw)
    b.t = lambda quoi, **a: b.c("homelab", "homelab_aide", quoi=quoi, **a)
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


def test_deux_machines_du_meme_nom_ne_se_confondent_pas(tmp_path):
    b = banc(tmp_path)
    vm = lambda i, hote, **plus: {"id": f"vm:{i}", "type": "vm", "nom": "vidéo", "hote": hote, "actions": [{"nom": "Créer un instantané", "ref": f"c_00000000000{i}"}], **plus}  # noqa: E731
    tout = [{"id": "h:1", "type": "hote", "nom": "Serveur 1"}, {"id": "h:2", "type": "hote", "nom": "Serveur 2"}, vm(1, "h:1"), vm(2, "h:2")]
    b.pose("GET", BASE, {"elements": tout})
    b.pose("POST", BASE + "/action", {"ok": True})
    assert b.t("instantane", machine="video") == {"ok": False, "erreur": "nom_ambigu"} and all(d[0] == "GET" for d in b.parti())
    assert b.t("instantane", machine="video", id="vm:2") == {"ok": True, "serveur": "Serveur 2"} and b.parti()[-1][2] == {"ref": "c_000000000002"}
    assert b.t("instantane", machine="autre", id="vm:2") == {"ok": False, "erreur": "sans_instantane"}      # l'identifiant ne dément pas le nom
    # L'autre n'en propose pas : le nom reste ambigu. Un conteneur Docker ou un appareil du même nom, lui, n'est pas une autre machine.
    b.pose("GET", BASE, {"elements": [*tout[:3], vm(2, "h:2", actions=[])]})
    assert b.t("instantane", machine="video") == {"ok": False, "erreur": "nom_ambigu"}
    b.pose("GET", BASE, {"elements": [*tout[:3], {"id": "ct:1", "type": "ct", "nom": "video", "hote": "vm:1"}, {"id": "a:1", "type": "appareil", "nom": "video"}]})
    assert b.t("instantane", machine="video") == {"ok": True, "serveur": "Serveur 1"}


def test_les_gardes(tmp_path):
    assert banc(tmp_path, session="verrouille").t("procedures")["erreur"] == "verrouille"
    assert banc(tmp_path, admin=False).t("procedures")["erreur"] == "pas_le_droit"


def test_seule_la_prise_de_homelab_a_l_aide(tmp_path):
    b = banc(tmp_path)
    b.pose("GET", BASE + "/procedures", {"procedures": []})
    assert b.t("procedures") == {"ok": True, "procedures": []}
    for prise in (b.bureau.commander, b.bureau.commander_pages, b.bureau.commander_fenetre, b.bureau.commander_explorer):
        for demande in ({"commande": "homelab_aide", "page": "homelab", "quoi": "procedures"}, {"commande": "homelab_aide", "page": "fils", "quoi": "procedures"}, {"commande": "terminal", "quoi": "procedures"}):
            assert prise(demande, None)["ok"] is False


def test_la_prise_de_homelab_porte_trois_sorties(tmp_path):
    p = Prise(str(tmp_path / "d/prise"), lambda r, e: {"ok": True, "n": len(r["x"])}, ligne_max=LIGNE_HOMELAB_MAX)
    p.ouvrir()
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(p.chemin)
        s.sendall((json.dumps({"x": "é" * 24000}, ensure_ascii=False) + "\n").encode())
        assert json.loads(s.makefile().readline()) == {"ok": True, "n": 24000}
    p.fermer()

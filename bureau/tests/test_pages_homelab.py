"""La page « Homelab » côté service : réponses réduites, formes fermées, et la question posée par le SERVICE pour ce qui coupe."""
import json

import pytest

from igor_bureau.client import SiteErreur
from pages_banc import HOSTILE, Banc
from test_pages_confirmation import Demande

BASE = "/site/app/bureau/homelab"
REF, VM = "c_0123456789ab", "h_0123456789"
ELEMENT = {"id": VM, "nom": "vm-a " + HOSTILE, "type": "vm", "etat": "on", "zone": "20", "hote": "h_9876543210", "cpu": 12, "memoire": 140, "adresse": "192.0.2.70",
           "entites": ["button.vm_a_start"], "infos": [{"nom": "Disque", "valeur": "40 %"}, "x"], "dormantes": 2,
           "actions": [{"ref": REF, "nom": "Redémarrer", "genre": "bouton", "coupe": True, "service": "button.press"}, {"ref": "button.vm_a", "nom": "Démarrer"}]}


def banc(tmp_path, reponse=True):
    q = Demande(reponse)
    b = Banc(tmp_path, question=q)

    def site(corps):
        if "confirme" not in corps:
            raise SiteErreur(409, {"question": "Redémarrer « vm-a » ?", "confirme": "j" * 32})
        return {"ok": True, "activees": 2}
    b.pose("POST", BASE + "/action", site)
    b.pose("POST", BASE + "/activer", site)
    return b, q


def test_le_modele_est_reduit(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", BASE, {"sources": {"reseau": "ok", "proxmox": "?"}, "resume": {"bloques": 9}, "aVoir": [{"id": VM, "titre": "vm-a travaille beaucoup", "valeur": "90 %"}, {"titre": ""}], "zones": [{"id": "20", "nom": "Services", "numero": "20"}],
                         "elements": [ELEMENT, {"id": "lock.porte", "nom": "x"}] + [{**ELEMENT, "id": "h_%010d" % i} for i in range(500)],
                         "tunnel": {"ref": "script.relancer", "nom": "x"}, "parefeu": [{"ref": REF, "nom": "Règle", "groupe": "autre", "actif": True, "entite": "switch.x"}]})
    r = b.c("homelab", "homelab")
    e = r["elements"][0]
    assert r["ok"] and len(r["elements"]) == 400 and r["tunnel"] is None and r["sources"] == {"reseau": "ok", "proxmox": "absente", "docker": "absente"}
    assert e["memoire"] is None and "\x1b" not in e["nom"] and e["dormantes"] == 2 and e["infos"] == [{"nom": "Disque", "valeur": "40 %"}]
    assert e["actions"] == [{"ref": REF, "nom": "Redémarrer", "genre": "bouton", "actif": None, "coupe": True}]
    assert r["parefeu"] == [{"ref": REF, "nom": "Règle", "groupe": "Autres réglages", "actif": True}] and len(r["aVoir"]) == 1
    assert "button." not in json.dumps(r) and "switch." not in json.dumps(r)


def test_reseau_et_dns(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", BASE + "/reseau", {"etat": "ok", "bavards": [{"nom": "PC", "octets": 5, "vers": ["a", 3]}], "echanges": [{"de": "PC", "vers": "x", "octets": -1, "ports": ["https"]}, {}], "refuses": [{"de": "PC", "vers": "x", "fois": 3}], "regles": [{"nom": "R", "active": True}]})
    r = b.c("homelab", "homelab_reseau")
    assert r["bavards"] == [{"nom": "PC", "octets": 5, "vers": ["a"]}] and len(r["echanges"]) == 1 and r["echanges"][0]["octets"] == 0 and r["refuses"][0]["fois"] == 3 and r["regles"][0]["active"]
    b.pose("GET", BASE + "/dns", {"etat": "ok", "requetes": [{"domaine": "pub.exemple.test", "etat": "bloquee", "client": "PC", "a": 5}] * 300, "resume": {"total": 3, "bloquees": 1, "clients": [{"nom": "PC", "total": 3}]}})
    d = b.c("homelab", "homelab_dns", q="pub", bloquees=True)
    assert b.parti()[-1] == ("GET", BASE + "/dns?q=pub&bloquees=1", None)
    assert len(d["requetes"]) == 200 and d["resume"]["clients"] == [{"nom": "PC", "total": 3, "bloquees": 0}]
    b.c("homelab", "homelab_dns", q="", bloquees=False)
    assert b.parti()[-1] == ("GET", BASE + "/dns", None)


@pytest.mark.parametrize("commande, chemin", [("homelab", ""), ("homelab_reseau", "/reseau"), ("homelab_dns", "/dns")])
def test_un_coeur_d_avant_la_page_se_dit(tmp_path, commande, chemin):
    b = Banc(tmp_path)

    def absente(_corps):
        raise SiteErreur(404, {"error": "not found"})
    b.pose("GET", BASE + chemin, absente)
    assert b.c("homelab", commande) == {"ok": False, "erreur": "coeur_ancien"}


def test_ce_qui_coupe_est_demande_par_le_service_puis_part_avec_le_jeton(tmp_path):
    b, q = banc(tmp_path)
    assert b.c("homelab", "homelab_agir", ref=REF) == {"ok": True}
    assert q.vues == [("action", {"question": "Redémarrer « vm-a » ?"})]
    assert b.parti() == [("POST", BASE + "/action", {"ref": REF}), ("POST", BASE + "/action", {"ref": REF, "confirme": "j" * 32})]
    assert b.c("homelab", "homelab_activer", id=VM) == {"ok": True, "activees": 2}


@pytest.mark.parametrize("reponse", [None, "oui", 1])
def test_sans_oui_rien_ne_part_et_la_page_n_apprend_ni_question_ni_jeton(tmp_path, reponse):
    b, _ = banc(tmp_path, reponse)
    assert b.c("homelab", "homelab_agir", ref=REF) == {"ok": False, "erreur": "annule"}
    assert len(b.parti()) == 1


def test_une_action_simple_ne_demande_rien_et_un_409_sans_question_est_un_conflit(tmp_path):
    b, q = banc(tmp_path)
    b.pose("POST", BASE + "/action", {"ok": True})
    assert b.c("homelab", "homelab_agir", ref=REF, sens="on") == {"ok": True} and q.vues == []
    b.pose("POST", BASE + "/action", SiteErreur(409, {"error": "x"}))
    assert b.c("homelab", "homelab_agir", ref=REF) == {"ok": False, "erreur": "conflit"} and q.vues == []


@pytest.mark.parametrize("commande,mauvais", [
    ("homelab_agir", {}), ("homelab_agir", {"ref": "button.vm_a_start"}), ("homelab_agir", {"ref": REF, "confirme": "x"}), ("homelab_agir", {"ref": REF, "sens": "toggle"}),
    ("homelab_activer", {"id": "x"}), ("homelab_corriger", {"id": VM}), ("homelab_corriger", {"id": VM, "type": "x"}), ("homelab_corriger", {"id": VM, "nom": "x" * 41}), ("homelab_dns", {"q": "x" * 101}), ("homelab", {"x": 1})])
def test_formes_fermees(tmp_path, commande, mauvais):
    b, _ = banc(tmp_path)
    assert b.c("homelab", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == []


def test_corriger(tmp_path):
    b = Banc(tmp_path)
    assert b.c("homelab", "homelab_corriger", id=VM, nom="Serveur web", zone=None) == {"ok": True}
    assert b.parti() == [("POST", BASE + "/corriger", {"id": VM, "nom": "Serveur web", "zone": None})]

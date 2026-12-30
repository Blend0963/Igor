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
    # Un cœur d'avant la 0.129.0 : ce qu'il ne dit pas est inconnu, pas « aucun ».
    assert r["schema"] is None and r["conteneurs"] is None and r["proxmox"] is None and r["dnsReglages"] is None and r["docker"] == r["coupures"] == r["nouveaux"] == []
    assert r["aVoir"][0]["genre"] is None and r["aVoir"][0]["ids"] == []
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


@pytest.mark.parametrize("commande, chemin", [("homelab", ""), ("homelab_reseau", "/reseau"), ("homelab_dns", "/dns"), ("homelab_trafic", "/trafic"), ("homelab_regles", "/regles")])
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
    ("homelab_activer", {"id": "x"}), ("homelab_corriger", {"id": VM}), ("homelab_corriger", {"id": VM, "type": "x"}), ("homelab_corriger", {"id": VM, "nom": "x" * 41}), ("homelab_dns", {"q": "x" * 101}), ("homelab", {"x": 1}),
    ("homelab_pause", {}), ("homelab_pause", {"minutes": 10}), ("homelab_pause", {"minutes": True}), ("homelab_pause", {"minutes": 5, "confirme": "x"}),
    ("homelab_domaine", {"domaine": "pub.exemple.test"}), ("homelab_domaine", {"autoriser": True}), ("homelab_domaine", {"domaine": "||pub^", "autoriser": True}), ("homelab_domaine", {"domaine": "a b.test", "autoriser": True}),
    ("homelab_domaine", {"domaine": "sanspoint", "autoriser": True}), ("homelab_domaine", {"domaine": "a.test\n", "autoriser": True}), ("homelab_domaine", {"domaine": "a." * 130 + "test", "autoriser": True}),
    ("homelab_maj", {}), ("homelab_maj", {"ids": []}), ("homelab_maj", {"ids": ["update.x"]}), ("homelab_maj", {"ids": [VM, VM]}), ("homelab_maj", {"ids": VM}), ("homelab_enregistrer", {}), ("homelab_enregistrer", {"ids": ["x"]}),
    ("homelab_trafic", {"x": 1}), ("homelab_regles", {"x": 1}), ("homelab_courbes", {"x": 1}), ("homelab_aide", {}), ("homelab_aide", {"quoi": "executer", "x": "ls"}), ("homelab_aide", {"quoi": ["aide"]})])
def test_formes_fermees(tmp_path, commande, mauvais):
    b, _ = banc(tmp_path)
    assert b.c("homelab", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == []


def test_corriger(tmp_path):
    b = Banc(tmp_path)
    assert b.c("homelab", "homelab_corriger", id=VM, nom="Serveur web", zone=None) == {"ok": True}
    assert b.parti() == [("POST", BASE + "/corriger", {"id": VM, "nom": "Serveur web", "zone": None})]


def test_les_blocs_de_la_0_129_sont_reduits(tmp_path):
    b = Banc(tmp_path)
    action = {"ref": REF, "nom": "Redémarrer", "genre": "bouton", "coupe": True, "entite": "button.x"}
    b.pose("GET", BASE, {
        "schema": {"internet": {"fibre": {"nom": "Internet", "etat": "on", "active": True, "debit": {"recu": 40, "envoye": 2}, "delai": 8, "perte": 0, "ip": "203.0.113.4"}, "mobile": {"etat": "on"}, "autre": {"nom": "x"}},
                   "routeur": {"nom": "OPNsense", "refus": 5, "cpu": 400}, "equipements": [{"id": VM, "nom": "x", "etat": "?"}, {"id": "sensor.x", "nom": "x"}], "wifi": {"n": 4}, "serveur": {"id": VM, "nom": "hote", "etat": "on", "machines": 3, "aVoir": 1},
                   "reseaux": [{"id": "20", "nom": "Services", "appareils": 3, "debit": {"recu": "x"}}], "echanges": [{"de": "PC", "vers": "Internet", "internet": True, "debit": 3.5}, {"de": "PC"}], "reste": 1},
        "conteneurs": [{"id": VM, "nom": "web " + HOSTILE, "hote": "h_9876543210", "pile": "pile", "etat": "pause", "cpu": 3, "memoireMo": 120.5, "redemarrages": 0, "image": "web:1", "majDispo": True, "actions": [action], "docker_id": "x"}, {"id": "x", "nom": "y"}, {"id": VM, "nom": "z", "etat": "?"}],
        "docker": [{"hote": VM, "imagesOctets": 5e9, "volumesOctets": None, "nettoyer": action}, {"hote": "x"}],
        "proxmox": [{"hote": VM, "stockages": [{"nom": "local", "utilise": 5, "total": 10}, {"nom": "vide", "utilise": 0, "total": 0}], "sauvegarde": {"quand": 1000, "ok": "oui"}}, {"hote": None, "stockages": []}] + [{"hote": VM}] * 9, "piles": [{"nom": "web", "hote": "sensor.x", "actions": [action, {"ref": "x"}]}, {"hote": VM}],
        "dnsReglages": {"protection": {**action, "genre": "bascule", "actif": True}, "reglages": [action, {}], "pause": {"possible": True, "jusqua": None}},
        "coupures": [{"zone": "20", "action": {**action, "genre": "bascule", "actif": False}}, {"zone": "20"}], "nouveaux": [VM, "x", 3], "aVoir": [{"titre": "Un appareil", "genre": "appareil", "ids": [VM, "x"]}, {"titre": "y", "genre": "z"}]})
    r = b.c("homelab", "homelab")
    s = r["schema"]
    assert s["internet"] == {"fibre": {"nom": "Internet", "etat": "on", "active": True, "debit": {"recu": 40, "envoye": 2}, "delai": 8, "perte": 0}}
    assert s["routeur"] == {"nom": "OPNsense", "refus": 5} and s["equipements"] == [{"id": VM, "nom": "x", "etat": "inconnu"}] and s["reseaux"] == [{"id": "20", "nom": "Services", "appareils": 3}]
    assert s["serveur"] == {"id": VM, "nom": "hote", "etat": "on", "machines": 3, "aVoir": 1} and len(s["echanges"]) == 1 and set(s) == {"internet", "routeur", "equipements", "wifi", "serveur", "reseaux", "echanges"}
    c = r["conteneurs"]
    assert len(c) == 2 and "\x1b" not in c[0]["nom"] and c[0]["etat"] == "pause" and c[0]["redemarrages"] == 0 and c[1]["etat"] == "inconnu" and c[1]["memoireMo"] is None and set(c[0]) == {"id", "nom", "hote", "pile", "etat", "raison", "cpu", "memoireMo", "redemarrages", "image", "majDispo", "actions"}
    assert r["docker"] == [{"hote": VM, "imagesOctets": 5e9, "volumesOctets": None, "nettoyer": c[0]["actions"][0]}]
    assert r["proxmox"][0] == {"hote": VM, "stockages": [{"nom": "local", "utilise": 5, "total": 10}], "sauvegarde": {"quand": 1000, "ok": None}} and len(r["proxmox"]) == 6 and r["proxmox"][1] == {"hote": None, "stockages": [], "sauvegarde": None}
    assert r["piles"][0]["hote"] is None and [a["ref"] for a in r["piles"][0]["actions"]] == [REF] and len(r["piles"]) == 1 and "entite" not in str(r["piles"])
    assert r["dnsReglages"]["protection"]["actif"] is True and len(r["dnsReglages"]["reglages"]) == 1 and r["dnsReglages"]["pause"] == {"possible": True, "jusqua": None}
    assert len(r["coupures"]) == 1 and r["nouveaux"] == [VM] and [(a["genre"], a["ids"]) for a in r["aVoir"]] == [("appareil", [VM]), (None, [])]
    assert "button." not in json.dumps(r) and "203.0.113" not in json.dumps(r)


def test_le_trafic_et_la_matrice(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", BASE + "/trafic", {"etat": "ok", "points": [{"t": 2000 + i, "recu": 3, "envoye": 1} for i in range(400)] + ["x"]})
    r = b.c("homelab", "homelab_trafic")
    assert r["etat"] == "ok" and len(r["points"]) == 288
    b.pose("GET", BASE + "/trafic", {"etat": "ok", "points": [{"t": 2, "recu": 3, "envoye": -1}]})
    assert b.c("homelab", "homelab_trafic") == {"ok": True, "etat": "absent", "points": []}
    b.pose("GET", BASE + "/regles", {"etat": "ok", "zones": [{"id": "10", "nom": "Bureau"}, {"id": "20", "nom": "Objets"}, {"id": ""}],
                                     "cases": [{"de": "10", "vers": "20", "etat": "tout", "detail": ["a"] * 9, "refus": 3}, {"de": "20", "vers": "internet", "etat": "peut-être"}, {"de": "99", "vers": "20", "etat": "tout"}]})
    r = b.c("homelab", "homelab_regles")
    assert len(r["zones"]) == 2 and r["cases"] == [{"de": "10", "vers": "20", "etat": "tout", "detail": ["a"] * 6, "refus": 3}, {"de": "20", "vers": "internet", "etat": "inconnu", "detail": [], "refus": 0}]


@pytest.mark.parametrize("commande,chemin,args", [("homelab_pause", "/pause", {"minutes": 5}), ("homelab_domaine", "/domaine", {"domaine": "pub.exemple.test", "autoriser": True}), ("homelab_maj", "/maj", {"ids": [VM]})])
def test_ce_qui_coupe_dans_les_nouvelles_commandes_passe_par_la_question_du_service(tmp_path, commande, chemin, args):
    b, q = banc(tmp_path)

    def site(corps):
        if "confirme" not in corps:
            raise SiteErreur(409, {"question": "Vraiment ?", "confirme": "j" * 32})
        return {"ok": True, "faites": 1, "instantanes": ["vm-a"], "refusees": ["x"], "entite": "update.x"}
    b.pose("POST", BASE + chemin, site)
    r = b.c("homelab", commande, **args)
    assert r == ({"ok": True, "faites": 1, "instantanes": ["vm-a"], "nonVerifies": [], "refusees": ["x"]} if commande == "homelab_maj" else {"ok": True})
    assert b.parti() == [("POST", BASE + chemin, args), ("POST", BASE + chemin, {**args, "confirme": "j" * 32})] and len(q.vues) == 1
    non, _ = banc(tmp_path, None)
    non.pose("POST", BASE + chemin, site)
    assert non.c("homelab", commande, **args) == {"ok": False, "erreur": "annule"} and len(non.parti()) == 1


def test_enregistrer_un_appareil(tmp_path):
    b = Banc(tmp_path)
    assert b.c("homelab", "homelab_enregistrer", ids=[VM]) == {"ok": True} and b.parti() == [("POST", BASE + "/enregistrer", {"ids": [VM]})]


def test_les_courbes_du_processeur(tmp_path):
    b = Banc(tmp_path)
    p = [{"t": 2, "v": 7.5}, {"t": 1, "v": 3}]
    b.pose("GET", BASE + "/courbes", {"courbes": {VM: [*p, {"t": 3}, {"t": 4, "v": 900}, "x"], "sensor.x y": p, VM[:-1]: [p[0]]}})
    assert b.c("homelab", "homelab_courbes") == {"ok": True, "courbes": {VM: [p[1], p[0]]}, "passerelles": {}}
    b.pose("GET", BASE + "/courbes", {})
    assert b.c("homelab", "homelab_courbes") == {"ok": True, "courbes": {}, "passerelles": {}}
    assert b.c("homelab", "homelab_courbes", heures=3) == {"ok": False, "erreur": "requete_invalide"}


def test_les_blocs_de_la_0131_et_rien_d_invente(tmp_path):
    b = Banc(tmp_path)
    neufs = ("serveurs", "stockage", "routeur", "passerelles", "adguard")
    b.pose("GET", BASE, {})
    assert not set(neufs) & set(b.c("homelab", "homelab"))
    b.pose("GET", BASE, {
        "elements": [{"id": VM, "nom": "A", "type": "vm", "etat": "on", "adresse": "192.0.2.7", "systeme": "Debian", "memoireTotale": 4e9, "debit": {"recu": 1, "envoye": 2}, "depuis": 5, "vers": "Vidéo"}],
        "zones": [{"id": "z", "nom": "Z", "debit": {"recu": 1, "envoye": 2}, "coupe": False, "ref": "c_0123456789ab", "appareils": 3}, {"id": "y", "nom": "Y", "coupe": "non", "ref": "x"}],
        "serveurs": [{"id": VM, "nom": "serveur-1", "cpu": 12, "memoire": 40, "memoireTotale": 64e9, "disque": 120, "depuis": 5}, {"nom": "x"}],
        "stockage": {"utilise": 5, "total": 10, "parts": [{"genre": "iso", "octets": 1}, {"genre": "?", "octets": 2}, {"genre": "iso"}]},
        "routeur": {"nom": "OPNsense", "version": "26.1", "temperature": 51, "cpu": 3, "connexions": 812, "mois": {"recu": 1}, "services": [{"nom": "Unbound", "marche": True, "ref": "c_0123456789ab"}, {"nom": "x"}], "autre": 1},
        "passerelles": [{"id": "wan", "nom": "Fibre", "genre": "fibre", "etat": "on", "delai": 4, "perte": 0, "secours": False}, {"id": "a", "nom": "B", "genre": "?"}],
        "adguard": {"requetes": 100, "bloquees": 20, "part": 20, "protection": True, "x": 1}})
    r = b.c("homelab", "homelab")
    e = r["elements"][0]
    assert (e["systeme"], e["memoireTotale"], e["debit"], e["depuis"], e["vers"]) == ("Debian", 4e9, {"recu": 1, "envoye": 2}, 5, "Vidéo")
    assert {k: r["zones"][0][k] for k in ("coupe", "ref", "appareils", "debit")} == {"coupe": False, "ref": "c_0123456789ab", "appareils": 3, "debit": {"recu": 1, "envoye": 2}}
    assert not {"coupe", "ref", "debit"} & set(r["zones"][1])
    assert r["serveurs"] == [{"id": VM, "nom": "serveur-1", "cpu": 12, "memoire": 40, "memoireTotale": 64e9, "depuis": 5}]
    assert r["stockage"] == {"utilise": 5, "total": 10, "parts": [{"genre": "autre", "octets": 2}, {"genre": "iso", "octets": 1}]}
    assert r["routeur"] == {"nom": "OPNsense", "version": "26.1", "temperature": 51, "cpu": 3, "connexions": 812, "services": [{"nom": "Unbound", "marche": True, "ref": "c_0123456789ab"}]}
    assert r["passerelles"] == [{"id": "wan", "nom": "Fibre", "genre": "fibre", "etat": "on", "delai": 4, "perte": 0, "secours": False}, {"id": "a", "nom": "B", "genre": "autre", "etat": "inconnu"}]
    assert r["adguard"] == {"requetes": 100, "bloquees": 20, "part": 20, "protection": True}


def test_une_mise_a_jour_a_le_temps_de_se_faire(tmp_path):
    b, delais = Banc(tmp_path), []
    vrai = b.site.page
    b.site.page = lambda *a, **k: (delais.append(k.get("delai")), vrai(*a, **k))[1]
    b.c("homelab", "homelab_maj", ids=[VM])
    b.c("homelab", "homelab")
    assert delais == [540, None]


def test_plusieurs_serveurs(tmp_path):
    b = Banc(tmp_path)
    un = {"id": VM, "nom": "serveur-1", "etat": "on", "cpu": 12, "machines": 3, "aVoir": 0, "adresse": "x"}
    b.pose("GET", BASE, {"schema": {"internet": {}, "equipements": [], "reseaux": [], "echanges": [], "serveur": un, "serveurs": [un, {"id": "sensor.x", "nom": "x"}] + [un] * 9}})
    s = b.c("homelab", "homelab")["schema"]
    assert len(s["serveurs"]) == 6 and s["serveurs"][0] == s["serveur"] == {k: un[k] for k in ("id", "nom", "etat", "cpu", "machines", "aVoir")}

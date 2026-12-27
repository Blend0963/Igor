"""Les deux gestes qui ne se rattrapent pas (supprimer un fil, tout effacer la mémoire) sont tenus par le SERVICE
(relecture de sécurité des pages en fenêtre, 27 déc. 2026).

Le service pose LUI-MÊME la question, par un programme à lui, HORS de la cloison de la fenêtre (question.py), et
n'exécute le geste que sur la réponse de ce programme-là : rien de ce que dit la prise des pages ne vaut accord. Un
client direct de cette prise (un hôte entièrement pris) ne peut donc plus rien effacer. La question NOMME le fil, par
un titre que le service lit au site (jamais donné par la page)."""
import json
import os
import socket
import stat
import threading
import time

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSitePages, Journal
from igor_bureau import __main__ as principal
from igor_bureau import question
from igor_bureau.capteurs import Releveur
from igor_bureau.client import SiteErreur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.service import Bureau
from pages_banc import FIL, HOSTILE, Banc


class Demande:
    """La question du service, simulée : note ce qu'on lui demande, rend ce qui est prévu."""

    def __init__(self, reponse=None, pendant=None):
        self.reponse, self.vues, self.pendant = reponse, [], pendant

    def __call__(self, sorte, detail, arreter):
        self.vues.append((sorte, dict(detail)))
        if self.pendant:
            self.pendant(arreter)
        return self.reponse


def banc(tmp_path, reponse=None, titre="Week-end à la montagne", **kw):
    q = Demande(reponse)
    b = Banc(tmp_path, question=q, **kw)
    b.site.reponse_fil = {"id": FIL, "titre": titre, "messages": [{"role": "user", "texte": "bonjour", "a": 1}]}
    return b, q


def supprimes(b):
    return [d for d in b.parti() if d[0] == "DELETE"]


# --- supprimer un fil -------------------------------------------------------------------------------------------

@pytest.mark.parametrize("plus", [{"accord": True}, {"accord": False}, {"preuve": "x"}, {"confirme": "x"}, {"titre": "Un autre fil"}])
def test_rien_de_ce_que_dit_la_prise_ne_vaut_accord(tmp_path, plus):
    b, q = banc(tmp_path, reponse=True)
    assert b.c("fils", "fil_supprimer", id=FIL, **plus) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == [] and q.vues == []


def test_sans_programme_de_question_rien_ne_se_supprime(tmp_path):
    b = Banc(tmp_path)
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "sans_confirmation"}
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "sans_confirmation"}
    assert b.parti() == [] and [a[0] for a in b.site.appels if a[0] != "moi"] == []


@pytest.mark.parametrize("reponse", [None, False, "oui", 1, "EFFACER", {"reponse": True}])
def test_sans_un_oui_franc_a_la_question_du_service_le_fil_reste(tmp_path, reponse):
    b, q = banc(tmp_path, reponse=reponse)
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "annule"}
    assert supprimes(b) == [] and q.vues == [("fil", {"titre": "Week-end à la montagne"})]


def test_la_question_nomme_le_fil_d_apres_le_site_et_le_oui_ne_vaut_que_pour_lui(tmp_path):
    b, q = banc(tmp_path, reponse=True, titre="Un très long titre " + "x" * 200 + HOSTILE)
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": True}
    assert supprimes(b) == [("DELETE", f"/site/app/fils/{FIL}", None)]
    sorte, detail = q.vues[0]
    assert sorte == "fil" and set(detail) == {"titre"} and len(detail["titre"]) <= question.TITRE_MAX and detail["titre"].endswith("…")
    assert detail["titre"].startswith("Un très long titre") and "\x1b" not in detail["titre"] and "\u202e" not in detail["titre"]
    assert ("fil", FIL) in b.site.appels            # le titre est LU au site pour CE fil, juste avant la question
    # Un fil que le site ne connaît pas (ou qui n'est pas celui demandé) : aucune question, rien ne part.
    b.site.reponse_fil = {"id": "22222222-2222-4222-8222-222222222222", "titre": "Un autre"}
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "igor_indisponible"}
    b.site.erreur = SiteErreur(404, {"error": "x"})
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "introuvable"}
    assert len(q.vues) == 1 and len(supprimes(b)) == 1


def test_l_ecran_verrouille_pendant_la_question_rien_ne_part(tmp_path):
    b, q = banc(tmp_path, reponse=True)
    q.pendant = lambda arreter: setattr(b, "session", "verrouille")
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "verrouille"}
    assert supprimes(b) == []


def test_la_question_recoit_de_quoi_se_refermer_au_verrouillage(tmp_path):
    b, q = banc(tmp_path, reponse=None)
    vus = []

    def pendant(arreter):
        vus.append(arreter())
        b.session = "verrouille"
        vus.append(arreter())

    q.pendant = pendant
    b.c("fils", "fil_supprimer", id=FIL)
    assert vus == [False, True]


def test_une_seule_question_a_la_fois_et_un_repit_apres_un_refus(tmp_path):
    b, q = banc(tmp_path, reponse=None)
    entree, sortie, rendu = threading.Event(), threading.Event(), []
    q.pendant = lambda arreter: (entree.set(), sortie.wait(5))
    fil = threading.Thread(target=lambda: rendu.append(b.bureau.commander_pages({"commande": "fil_supprimer", "page": "fils", "id": FIL}, lambda o: None)))
    fil.start()
    assert entree.wait(5)
    assert b.bureau.commander_pages({"commande": "fil_supprimer", "page": "fils", "id": FIL}, lambda o: None) == {"ok": False, "erreur": "occupe"}
    assert b.bureau.commander_pages({"commande": "memoire_effacer_confirmer", "page": "memoire"}, lambda o: None)["erreur"] in ("occupe", "expire")
    sortie.set()
    fil.join(5)
    assert rendu == [{"ok": False, "erreur": "annule"}] and len(q.vues) == 1
    # Après un refus, une page (ou un hôte) qui redemande aussitôt n'obtient pas une nouvelle fenêtre : cinq secondes de répit.
    q.pendant = None
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "occupe"} and len(q.vues) == 1
    b.temps += 5.1
    assert b.c("fils", "fil_supprimer", id=FIL) == {"ok": False, "erreur": "annule"} and len(q.vues) == 2
    assert supprimes(b) == []


# --- tout effacer la mémoire ------------------------------------------------------------------------------------

def memoire(tmp_path, reponse):
    b, q = banc(tmp_path, reponse=reponse)
    b.site.maintenant = 1_000_000
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "JETON-SECRET-1", "nombre": 42, "expire": 1_000_000 + 60_000})
    b.pose("POST", "/site/app/memoire/effacement/confirmer", {"efface": 42})
    return b, q


def test_tout_effacer_le_mot_est_tape_dans_la_question_du_service_et_le_jeton_ne_sort_jamais(tmp_path):
    b, q = memoire(tmp_path, "EFFACER")
    assert b.c("memoire", "memoire_effacer") == {"ok": True, "nombre": 42}
    assert "JETON" not in repr(b.morceaux) and "JETON" not in b.journal.tout()
    # Le mot ne peut pas venir de la prise.
    for mauvais in ({"mot": "EFFACER"}, {"mot": True}, {"accord": True}, {"jeton": "JETON-SECRET-1"}):
        assert b.c("memoire", "memoire_effacer_confirmer", **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert [d[1] for d in b.parti()] == ["/site/app/memoire/effacement"] and q.vues == []
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": True, "efface": 42}
    assert q.vues == [("memoire", {"nombre": 42})]
    assert b.parti()[-1] == ("POST", "/site/app/memoire/effacement/confirmer", {"jeton": "JETON-SECRET-1", "mot": "EFFACER"})
    # Le jeton ne sert qu'une fois : sans nouvelle demande, pas même une question.
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "expire"}
    assert len(b.parti()) == 2 and len(q.vues) == 1


@pytest.mark.parametrize("tape", [None, False, True, "", "effacer", "EFFACER ", "OUI"])
def test_tout_effacer_sans_le_mot_exact_rien_n_est_efface_et_la_demande_est_consommee(tmp_path, tape):
    b, q = memoire(tmp_path, tape)
    b.c("memoire", "memoire_effacer")
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "annule"}
    b.temps += 6
    q.reponse = "EFFACER"
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "expire"}
    assert [d[1] for d in b.parti()] == ["/site/app/memoire/effacement"]


def test_tout_effacer_le_jeton_expire_et_sans_demande_rien_ne_part(tmp_path):
    b, q = memoire(tmp_path, "EFFACER")
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "expire"}
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "J" * 20, "nombre": 3, "expire": 1_000_000 + 3_600_000})
    b.c("memoire", "memoire_effacer")
    b.site.maintenant += 61_000        # le service ne garde jamais un jeton plus d'une minute, quoi que dise le site
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "expire"}
    assert [d[1] for d in b.parti()] == ["/site/app/memoire/effacement"] and q.vues == []
    # La minute passe PENDANT la question : expiré, rien ne part.
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "J" * 20, "nombre": 3, "expire": b.site.maintenant + 60_000})
    b.c("memoire", "memoire_effacer")
    q.pendant = lambda arreter: setattr(b.site, "maintenant", b.site.maintenant + 61_000)
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "expire"}
    q.pendant = None
    # Un jeton de mauvaise forme n'est pas gardé ; un échec du site consomme le jeton.
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": {"x": 1}, "nombre": 3})
    assert b.c("memoire", "memoire_effacer") == {"ok": False, "erreur": "igor_indisponible"}
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "J" * 20, "nombre": 3, "expire": b.site.maintenant + 60_000})
    b.pose("POST", "/site/app/memoire/effacement/confirmer", SiteErreur(400, {"error": "demande expirée"}))
    b.c("memoire", "memoire_effacer")
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "requete_invalide"}
    assert b.c("memoire", "memoire_effacer_confirmer") == {"ok": False, "erreur": "expire"}
    assert not any(d[1].endswith("/confirmer") and d[2].get("jeton") != "J" * 20 for d in b.parti())


# --- la preuve : un client direct de la prise des pages (un hôte entièrement pris) ---------------------------------

def dire(prise, **requete):
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(10)
    s.connect(prise)
    s.sendall((json.dumps(requete) + "\n").encode())
    recu = b""
    while True:
        morceau = s.recv(65536)
        if not morceau:
            break
        recu += morceau
    s.close()
    return json.loads(recu.decode().strip().split("\n")[-1])


@pytest.mark.parametrize("avec_question", [True, False])
def test_un_client_direct_de_la_prise_des_pages_ne_peut_rien_effacer(tmp_path, avec_question):
    execution = tmp_path / "x"          # court : un chemin de prise fait 108 octets au plus
    q = Demande(None)                   # la vraie fenêtre s'ouvrirait, et personne n'y répond
    site = FauxSitePages()
    site.reponse_fil = {"id": FIL, "titre": "Week-end à la montagne", "messages": []}
    site.pages[("POST", "/site/app/memoire/effacement")] = {"jeton": "JETON-SECRET-1", "nombre": 42, "expire": site.maintenant + 60_000}
    bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0, periodes={}), Reglages(), FichierEtat(execution / "igor" / "etat.json"), FaussesActions(),
                    log=Journal(), horloge=lambda: 1000.0, session=lambda: "actif", question=q if avec_question else None)
    les_prises = principal.prises(execution / "igor", bureau)
    for p in les_prises:
        p.ouvrir()
    try:
        prise = str(execution / "igor" / "pages" / "prise")
        refus = "annule" if avec_question else "sans_confirmation"
        # Tout ce qu'un hôte pris peut écrire sur sa prise : l'accord, le mot, une preuve inventée, une autre page, sans page.
        assert dire(prise, commande="fil_supprimer", page="fils", id=FIL, accord=True) == {"ok": False, "erreur": "requete_invalide"}
        assert dire(prise, commande="fil_supprimer", page="fils", id=FIL, preuve="0" * 64) == {"ok": False, "erreur": "requete_invalide"}
        assert dire(prise, commande="fil_supprimer", page="memoire", id=FIL)["erreur"] == "commande_inconnue"
        assert dire(prise, commande="fil_supprimer", id=FIL)["erreur"] == "commande_inconnue"
        assert dire(prise, commande="fil_supprimer", page="fils", id=FIL) == {"ok": False, "erreur": refus}
        assert dire(prise, commande="memoire_effacer", page="memoire") == {"ok": True, "nombre": 42}
        assert dire(prise, commande="memoire_effacer_confirmer", page="memoire", mot="EFFACER") == {"ok": False, "erreur": "requete_invalide"}
        assert dire(prise, commande="memoire_effacer_confirmer", page="memoire", jeton="JETON-SECRET-1", mot="EFFACER") == {"ok": False, "erreur": "requete_invalide"}
        assert dire(prise, commande="memoire_effacer_confirmer", page="memoire")["erreur"] in (refus, "occupe")
    finally:
        for p in les_prises:
            p.fermer()
    # Rien n'a été effacé : ni suppression de fil, ni confirmation d'effacement n'est partie vers le site.
    assert [d for d in site.demandes if d[0] == "DELETE" or d[1].endswith("/confirmer")] == []
    assert [v[0] for v in q.vues] == (["fil"] if avec_question else [])     # (la seconde question tombe dans le répit)


# --- le programme de la question : lancé par le service, hors de la cloison ----------------------------------------

def programme(tmp_path, corps):
    chemin = tmp_path / "igor-question"
    chemin.write_text("#!/bin/sh\n" + corps + "\n", encoding="utf-8")
    chemin.chmod(0o700)
    return str(chemin)


def poser(tmp_path, corps, sorte="fil", detail=None, arreter=lambda: False, **kw):
    env = {"XDG_RUNTIME_DIR": str(tmp_path), "WAYLAND_DISPLAY": "wayland-7", "PATH": os.environ["PATH"], "SECRET_DU_BANC": "oui", "DBUS_SESSION_BUS_ADDRESS": "unix:x"}
    return question.Question(programme(tmp_path, corps), env=env, **kw)(sorte, detail or {"titre": "Week-end"}, arreter)


def test_la_question_lance_le_programme_avec_la_sorte_et_lui_donne_le_detail_sur_son_entree(tmp_path):
    vu = tmp_path / "vu"
    affichage = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    affichage.bind(str(tmp_path / "wayland-7"))
    assert poser(tmp_path, f'echo "$#:$1" > {vu}; cat >> {vu}; env >> {vu}; echo \'{{"reponse":true}}\'') is True
    lignes = vu.read_text(encoding="utf-8").split("\n")
    assert lignes[0] == "1:fil" and json.loads(lignes[1]) == {"titre": "Week-end"}
    # Le titre ne passe pas par la ligne de commande (visible dans la liste des processus) ; l'environnement est réduit.
    reste = "\n".join(lignes[2:])
    assert "WAYLAND_DISPLAY=wayland-7" in reste and "SECRET_DU_BANC" not in reste and "DBUS_SESSION" not in reste
    assert poser(tmp_path, 'cat > /dev/null; echo \'{"reponse":"EFFACER"}\'', "memoire", {"nombre": 3}) == "EFFACER"


def test_une_reponse_qui_met_du_temps_est_attendue(tmp_path):
    """Une personne met plusieurs secondes à répondre : la question est relue pas à pas, sans perdre la réponse."""
    assert poser(tmp_path, 'cat > /dev/null; sleep 0.7; echo \'{"reponse":true}\'', pas=0.1) is True
    assert poser(tmp_path, 'cat > /dev/null; sleep 0.7; echo \'{"reponse":"EFFACER"}\'', "memoire", {"nombre": 2}, pas=0.1) == "EFFACER"


@pytest.mark.parametrize("corps", ["exit 0", "echo oui", 'echo \'{"reponse":true}\'; exit 3', "echo '[true]'", 'echo \'{"reponse":1}\'', 'echo \'{"accord":true}\'',
                                   'echo \'{"reponse":true,"plus":1}\'', "head -c 100000 /dev/zero | tr '\\0' 'x'", 'echo \'{"reponse":"EFFACER"}\''])
def test_toute_autre_reponse_du_programme_est_un_refus(tmp_path, corps):
    assert poser(tmp_path, "cat > /dev/null; " + corps) is None


def test_une_sorte_inconnue_ou_un_programme_absent_rien_n_est_lance(tmp_path):
    assert poser(tmp_path, f"touch {tmp_path}/lance; echo '{{\"reponse\":true}}'", "autre") is None and not (tmp_path / "lance").exists()
    assert question.Question(str(tmp_path / "absent"), env={"XDG_RUNTIME_DIR": str(tmp_path)})("fil", {"titre": "x"}, lambda: False) is None


def test_la_question_se_referme_seule_apres_son_delai_et_au_verrouillage(tmp_path):
    pid = tmp_path / "pid"
    debut = time.monotonic()
    assert poser(tmp_path, f"echo $$ > {pid}; exec sleep 30", delai=0.6, pas=0.1) is None
    assert time.monotonic() - debut < 5
    with pytest.raises(ProcessLookupError):
        os.kill(int(pid.read_text()), 0)        # le programme a été arrêté, pas laissé derrière
    verrou = {"n": 0}

    def arreter():
        verrou["n"] += 1
        return verrou["n"] > 3

    debut = time.monotonic()
    assert poser(tmp_path, f"echo $$ > {pid}; exec sleep 30", arreter=arreter, pas=0.1) is None
    assert time.monotonic() - debut < 5
    with pytest.raises(ProcessLookupError):
        os.kill(int(pid.read_text()), 0)
    # Un « oui » rendu alors que l'écran vient de se verrouiller ne compte pas.
    assert poser(tmp_path, 'cat > /dev/null; sleep 0.4; echo \'{"reponse":true}\'', arreter=lambda: True, pas=0.1) is None


def test_l_ecran_de_la_question_est_celui_de_la_session(tmp_path):
    def prise(nom):
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.bind(str(tmp_path / nom))
        return s

    assert question.ecran({"XDG_RUNTIME_DIR": str(tmp_path)}) is None
    garde = [prise("wayland-1")]
    (tmp_path / "wayland-1.lock").write_text("")
    (tmp_path / "wayland-0").write_text("pas une prise")
    assert question.ecran({"XDG_RUNTIME_DIR": str(tmp_path)}) == "wayland-1"
    garde.append(prise("wayland-3"))
    assert question.ecran({"XDG_RUNTIME_DIR": str(tmp_path), "WAYLAND_DISPLAY": "wayland-3"}) == "wayland-3"
    for faux in ("../wayland-3", "/tmp/x", "wayland-9", "wayland-0"):
        assert question.ecran({"XDG_RUNTIME_DIR": str(tmp_path), "WAYLAND_DISPLAY": faux}) == "wayland-1"
    assert question.ecran({}) is None and stat.S_ISSOCK(os.stat(tmp_path / "wayland-1").st_mode)


def test_le_service_ne_prend_le_programme_que_par_un_chemin_absolu_de_son_environnement(tmp_path):
    p = programme(tmp_path, "exit 0")
    assert isinstance(principal.question_du_service({"IGOR_QUESTION": p, "XDG_RUNTIME_DIR": str(tmp_path)}), question.Question)
    for env in ({}, {"IGOR_QUESTION": ""}, {"IGOR_QUESTION": "igor-question"}, {"IGOR_QUESTION": "../x"}, {"IGOR_QUESTION": str(tmp_path / "absent")}, {"IGOR_QUESTION": str(tmp_path)}):
        assert principal.question_du_service(env) is None

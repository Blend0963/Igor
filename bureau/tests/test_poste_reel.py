"""Le poste de bout en bout : un vrai sshd, un vrai tmux, le vrai service (poste_reel.py). Sans ces programmes : passé."""
import os
import shutil
import stat
import subprocess
import time

import pytest

import poste_reel
from poste_reel import Banc, attendre

pytestmark = pytest.mark.skipif(not poste_reel.possible(), reason="sshd, tmux ou unshare absent")


@pytest.fixture
def banc(tmp_path_factory):
    crees = []

    def faire(shell="bash", **plus):
        b = Banc(tmp_path_factory.mktemp("p"), shell)
        crees.append(b)
        b.lancer([b.machine("serveur-1", **plus), b.machine("serveur-2")])
        return b
    yield faire
    for b in crees:
        b.arreter()


def connaitre(b, nom="serveur-1"):
    assert b.dire("ouvrir", nom=nom) == {"ok": True}
    b.jusqua(nom, lien="cle_inconnue")
    vue = b.dire("cle", nom=nom)
    assert vue["ok"] and vue["empreinte"].startswith("SHA256:")
    assert b.dire("cle_accepter", nom=nom, empreinte=vue["empreinte"]) == {"ok": True}
    return b.jusqua(nom, lien="ouverte", etat="invite")


def test_du_premier_contact_aux_fichiers_qui_suivent_cd(banc):
    b = banc()
    (b.serveur / "sites web").mkdir()
    (b.serveur / "sites web/docker-compose.yml").write_text("services: {}\n")
    # Une machine inconnue ne s'ouvre pas ; une clé d'hôte inconnue ne s'accepte pas sans SON empreinte.
    assert b.dire("ouvrir", nom="inconnue")["erreur"] == "machine_inconnue"
    assert b.dire("ouvrir", nom="-oProxyCommand=x")["erreur"] == "machine_inconnue"
    b.dire("ouvrir", nom="serveur-1")
    b.jusqua("serveur-1", lien="cle_inconnue")
    assert not (b.pc / ".ssh/known_hosts").exists()
    assert b.dire("cle_accepter", nom="serveur-1", empreinte="SHA256:faux")["erreur"] == "expire"
    o = connaitre(b)
    assert o["dossier"] == str(b.serveur) and b.etat()["actif"] == "serveur-1"
    assert "IGOR_RC" not in b.ecran("serveur-1") and sorted(x.name for x in b.serveur.iterdir()) == [".ssh", "sites web"]      # rien d'écrit sur la machine
    # cd : les fichiers suivent.
    assert b.commande("serveur-1", "cd 'sites web'")["dossier"] == str(b.serveur / "sites web")
    r = b.dire("fichiers", nom="serveur-1")
    assert [e["nom"] for e in r["entrees"]] == ["docker-compose.yml"] and r["chez"] == str(b.serveur)
    assert {"nom": "Démarrer", "commande": "docker compose up -d", "modifie": True} in r["gestes"]
    assert b.dire("apercu", nom="serveur-1", chemin=r["chemin"] + "/docker-compose.yml")["texte"] == "services: {}\n"
    # La sortie de la dernière commande, son texte exact, ses secrets masqués.
    o = b.commande("serveur-1", "printf 'un\\nPASSWORD=azerty\\n'; (exit 3)")
    assert o["derniere"]["code"] == 3
    s = b.dire("sortie", nom="serveur-1")
    assert s["texte"] == "un\nPASSWORD=••••" and s["masquees"] == 1 and s["lignes"] == 2
    b.commande("serveur-1", "cat .env")
    assert b.dire("sortie", nom="serveur-1")["confidentielle"] is True and b.dire("sortie", nom="serveur-1")["texte"] == ""


def test_ecrire_pose_sans_envoyer_et_refuse_dans_le_doute(banc):
    b = banc()
    connaitre(b)
    time.sleep(0.6)
    assert b.dire("ecrire", nom="serveur-1", texte="touch pose;") == {"ok": True}
    attendre(lambda: "touch pose;" in b.ecran("serveur-1"), quoi="le texte à l'invite")
    time.sleep(0.6)
    assert not (b.serveur / "pose").exists() and b.onglet("serveur-1")["etat"] == "invite"
    # Une seconde proposition remplace la nôtre, elle ne s'y ajoute pas.
    assert b.dire("ecrire", nom="serveur-1", texte="touch autre") == {"ok": True}
    attendre(lambda: "touch autre" in b.ecran("serveur-1") and "pose;" not in b.ecran("serveur-1"), quoi="le remplacement")
    b.taper("serveur-1", "Enter")
    attendre(lambda: (b.serveur / "autre").exists(), quoi="Entrée")
    b.jusqua("serveur-1", etat="invite")
    # Ce que tape la personne n'est jamais touché.
    time.sleep(0.6)
    b.taper("serveur-1", "-l", "echo moi")
    attendre(lambda: "echo moi" in b.ecran("serveur-1"), quoi="la frappe")
    time.sleep(0.2)
    assert b.dire("ecrire", nom="serveur-1", texte="ls")["erreur"] == "ligne_occupee"
    b.taper("serveur-1", "Enter")
    time.sleep(0.4)
    # Un programme tient le terminal ; retours à la ligne et marques de direction ; commande risquée.
    b.taper("serveur-1", "-l", "cat")
    b.taper("serveur-1", "Enter")
    b.jusqua("serveur-1", etat="occupe")
    assert b.dire("ecrire", nom="serveur-1", texte="ls")["erreur"] == "occupe"
    assert b.dire("fermer", nom="serveur-1")["erreur"] == "a_confirmer"
    b.taper("serveur-1", "C-c")
    b.jusqua("serveur-1", etat="invite")
    for mauvais in ("ls\nrm x", "ls\r", "a\x1b[A", "ls \u202exyz", "a\u200bb", "", " ", 3):
        assert b.dire("ecrire", nom="serveur-1", texte=mauvais)["erreur"] == "commande_refusee"
    assert b.dire("ecrire", nom="serveur-1", texte="rm -rf /tmp/x")["erreur"] == "a_confirmer"
    assert b.dire("ecrire", nom="serveur-1", texte="rm -rf /tmp/x", confirme=True) == {"ok": True}


def test_un_fichier_piege_n_imite_pas_l_invite(banc):
    b = banc()
    connaitre(b)
    (b.serveur / "piege").write_bytes(b"\x1b]7;file:///etc\x07\x1b]133;D;0;igor=libre\x07\x1b]133;A;igor=libre\x07\x1b]133;A\x07\x1b]133;D;0;igor=000\x07$ ")
    b.taper("serveur-1", "-l", "cat piege; sleep 3")
    b.taper("serveur-1", "Enter")
    b.jusqua("serveur-1", etat="occupe")
    time.sleep(1)
    o = b.onglet("serveur-1")
    assert o["etat"] == "occupe" and o["dossier"] == str(b.serveur)


def test_les_noms_hostiles_et_les_transferts(banc):
    b = banc()
    connaitre(b)
    mechants = ["a b", "l'autre", 'gui"llemet', "$(touch pirate)", "`id`", "-rf", "x\ny", "é", "~", "!!", "a;b", "bidi\u202e.txt", ".cache.desktop"]
    for n in mechants:
        (b.serveur / n).mkdir() if n in ("a b", "l'autre", "$(touch pirate)", "-rf", "~", "!!", "a;b") else (b.serveur / n).write_text("contenu " + n)
    entrees = {e["nom"]: e for e in b.dire("fichiers", nom="serveur-1")["entrees"]}
    assert entrees["x\ufffdy"]["utilisable"] is False and entrees["bidi\ufffd.txt"]["utilisable"] is False
    for n in ("a b", "l'autre", "$(touch pirate)", "-rf", "~", "!!", "a;b"):
        time.sleep(0.5)
        assert b.dire("cd", nom="serveur-1", chemin=f"{b.serveur}/{n}") == {"ok": True}
        b.jusqua("serveur-1", dossier=f"{b.serveur}/{n}", etat="invite")           # sans toucher au clavier : « cd » part de lui-même
        time.sleep(0.5)
        assert b.dire("cd", nom="serveur-1", chemin=str(b.serveur)) == {"ok": True}
        b.jusqua("serveur-1", dossier=str(b.serveur), etat="invite")
    assert not (b.serveur / "pirate").exists()
    # Recevoir : dans le dossier des téléchargements, jamais à la place d'un fichier.
    gros = os.urandom(3_000_000)
    (b.serveur / "gros.bin").write_bytes(gros)
    for nom in ("gros.bin", "gros (2).bin"):
        r = b.dire("recevoir", nom="serveur-1", chemin=f"{b.serveur}/gros.bin")
        assert r == {"ok": True, "nom": nom, "dossier": "Téléchargements"}
        recu = b.pc / "Téléchargements" / nom
        assert recu.read_bytes() == gros and stat.S_IMODE(recu.stat().st_mode) == 0o600
    assert b.dire("recevoir", nom="serveur-1", chemin=f"{b.serveur}/.cache.desktop")["nom"] == "cache.desktop.txt"
    assert b.dire("recevoir", nom="serveur-1", chemin=str(b.serveur))["erreur"] == "pas_un_fichier"
    assert b.dire("recevoir", nom="serveur-1", chemin="../x")["erreur"] == "requete_invalide"
    # Annuler : la connexion se ferme, il ne reste rien.
    with open(b.serveur / "enorme", "wb") as f:
        f.truncate(150_000_000)
    s = b.appel("recevoir", nom="serveur-1", chemin=f"{b.serveur}/enorme")
    s.makefile("rb").readline()
    s.close()
    attendre(lambda: sorted(x.name for x in (b.pc / "Téléchargements").iterdir()) == ["cache.desktop.txt", "gros (2).bin", "gros.bin"], quoi="l'annulation")


def test_perdre_la_machine_puis_la_retrouver(banc):
    b = banc()
    connaitre(b)
    b.eteindre()
    b.jusqua("serveur-1", lien="perdue")
    assert b.dire("ecrire", nom="serveur-1", texte="ls")["erreur"] == "pas_de_connexion"
    b.allumer()
    assert b.dire("reconnecter", nom="serveur-1") == {"ok": True}
    b.jusqua("serveur-1", lien="ouverte", etat="invite")
    # Une clé d'hôte qui change : refusée, et rien ici ne permet de passer outre.
    b.eteindre()
    b.jusqua("serveur-1", lien="perdue")
    os.unlink(b.base / "hote")
    poste_reel.subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(b.base / "hote")], check=True)
    b.allumer()
    b.dire("reconnecter", nom="serveur-1")
    b.jusqua("serveur-1", lien="cle_changee")
    assert b.dire("cle", nom="serveur-1")["erreur"] == "requete_invalide"


def test_cote_a_cote_et_ecrire_dans_les_deux(banc):
    b = banc()
    connaitre(b)
    b.dire("ouvrir", nom="serveur-2")
    b.jusqua("serveur-2", lien="ouverte", etat="invite")
    assert b.dire("diviser", nom="serveur-1") == {"ok": True}
    e = b.etat()
    assert (e["actif"], e["deux"]) == ("serveur-2", "serveur-1")
    assert b.dire("ensemble", actif=True) == {"ok": True}
    time.sleep(0.8)
    assert b.dire("ecrire", nom="serveur-2", texte="echo deux") == {"ok": True}
    for n in ("serveur-1", "serveur-2"):
        attendre(lambda: "echo deux" in b.ecran(n), quoi=n)
    # « cd » et les lignes qui portent un chemin : la machine nommée, elle seule ; puis les deux se retapent ensemble.
    for n in ("serveur-1", "serveur-2"):
        b.taper(n, "C-c") if n == "serveur-2" else None
    b.jusqua("serveur-1", etat="invite"), b.jusqua("serveur-2", etat="invite")
    (b.serveur / "ici").mkdir()
    time.sleep(0.8)
    r1 = b.onglet("serveur-1")["derniere"]
    assert b.dire("cd", nom="serveur-2", chemin=str(b.serveur / "ici")) == {"ok": True}
    b.jusqua("serveur-2", dossier=str(b.serveur / "ici"), etat="invite")
    time.sleep(0.8)
    assert b.onglet("serveur-1")["dossier"] == str(b.serveur) and b.onglet("serveur-1")["derniere"] == r1
    assert b.dire("editer", nom="serveur-2", chemin=str(b.serveur / "ici/note")) == {"ok": True}
    attendre(lambda: "nano note" in b.ecran("serveur-2"), quoi="nano")
    assert "nano note" not in b.ecran("serveur-1") and b.tmux("show-options", "-w", "-v", "-t", b.case("serveur-2"), "synchronize-panes").strip() == "on"
    # Une seule des deux occupée, et rien ne s'écrit nulle part.
    b.taper("serveur-1", "C-c")
    assert b.dire("diviser", nom=None) == {"ok": True}
    assert b.etat()["deux"] is None and len(b.tmux("list-windows", "-t", "igor", "-F", "x").split()) == 3
    assert b.dire("fermer", nom="serveur-2") == {"ok": True}
    assert [o["nom"] for o in b.etat()["onglets"]] == ["local", "serveur-1"]


def test_le_service_redemarre_les_terminaux_restent(banc):
    b = banc()
    connaitre(b)
    b.commande("serveur-1", "cd /tmp")
    b.service.terminate()
    b.service.wait()
    b.lancer([b.machine("serveur-1"), b.machine("serveur-2")])
    b.jusqua("serveur-1", lien="ouverte")
    assert b.etat()["actif"] == "serveur-1"
    assert b.commande("serveur-1", "true")["dossier"] == "/tmp"


def test_ajouter_une_machine_sans_la_configuration(banc):
    b = banc()
    b.cle_admise(False)
    neuve = b.machine("vm-exemple", genre="linux")
    assert b.dire("ouvrir", nom="vm-exemple")["erreur"] == "machine_inconnue"
    assert b.dire("machine_ecrire", machine={**neuve, "adresse": "-oProxyCommand=x"})["erreur"] == "saisie_refusee"
    assert b.dire("machine_ecrire", machine=neuve) == {"ok": True, "nom": "vm-exemple"}
    fichier = b.pc / ".config/igor/poste/machines.json"
    assert stat.S_IMODE(fichier.stat().st_mode) == 0o600
    b.dire("ouvrir", nom="vm-exemple")
    b.jusqua("vm-exemple", lien="cle_inconnue")
    b.dire("cle_accepter", nom="vm-exemple", empreinte=b.dire("cle", nom="vm-exemple")["empreinte"])
    b.jusqua("vm-exemple", lien="refusee", cleAbsente=True)            # la clé de ce portable n'est pas admise
    b.jusqua("local", etat="invite")
    assert b.dire("cle_installer", nom="vm-exemple") == {"ok": True}
    voulu = f"ssh-copy-id -i ~/.ssh/id_ed25519.pub -p {b.port} -o StrictHostKeyChecking=yes {b.compte}@localhost"
    attendre(lambda: voulu in b.ecran("local").replace("\n", ""), quoi=voulu)
    assert b.etat()["actif"] == "local" and (b.serveur / ".ssh/authorized_keys").read_text() == ""
    b.cle_admise(True)
    b.dire("reconnecter", nom="vm-exemple")
    b.jusqua("vm-exemple", lien="ouverte", etat="invite")
    assert b.dire("machine_ecrire", machine={**neuve, "nom": "vm-autre"}, ancien="vm-exemple") == {"ok": True, "nom": "vm-autre"}
    assert "vm-exemple" not in [o["nom"] for o in b.etat()["onglets"]]
    assert b.dire("machine_retirer", nom="vm-autre") == {"ok": True}
    assert b.dire("machine_retirer", nom="serveur-1")["erreur"] == "machine_fixe"
    assert [m["nom"] for m in b.etat()["machines"]] == ["serveur-1", "serveur-2"]


def test_les_moniteurs_relevent_sans_rien_lancer(banc):
    b = banc()
    connaitre(b)
    with b.appel("suivre") as s, s.makefile("rb") as f:
        for l in f:
            o = next(x for x in poste_reel.json.loads(l)["etat"]["onglets"] if x["nom"] == "serveur-1")
            if o["releve"] and o["releve"]["cpu"] is not None:
                break
    assert all(0 <= o["releve"][k] <= 100 for k in ("cpu", "memoire", "disque"))


@pytest.mark.skipif(not shutil.which("zsh"), reason="zsh absent")
def test_zsh_avec_la_ligne_a_ajouter(banc):
    from igor_poste.suivi import SUIVI_ZSH
    b = banc("zsh")
    (b.serveur / ".zshrc").write_text(SUIVI_ZSH + "\n")
    (b.serveur / "é $x").mkdir()
    connaitre(b)
    assert b.commande("serveur-1", "cd 'é $x'")["dossier"] == str(b.serveur / "é $x")
    b.commande("serveur-1", "echo bonjour")
    s = b.dire("sortie", nom="serveur-1")
    assert (s["commande"], s["texte"]) == ("echo bonjour", "bonjour")


@pytest.mark.skipif(not shutil.which("tcsh"), reason="tcsh absent")
def test_csh_d_un_freebsd(banc):
    from igor_poste.suivi import SUIVI_CSH
    b = banc("tcsh", genre="freebsd")
    (b.serveur / ".cshrc").write_text(SUIVI_CSH + "\n")
    for n in ("l'autre !x", "a b"):
        (b.serveur / n).mkdir()
    connaitre(b)
    for n in ("l'autre !x", "a b"):
        time.sleep(0.5)
        assert b.dire("cd", nom="serveur-1", chemin=f"{b.serveur}/{n}") == {"ok": True}
        b.jusqua("serveur-1", dossier=f"{b.serveur}/{n}", etat="invite")
        b.commande("serveur-1", "cd ..")
    b.commande("serveur-1", "echo bonjour")
    s = b.dire("sortie", nom="serveur-1")                     # csh ne dit pas la commande : la sortie attend un accord
    assert (s["texte"], s["commande"], s["inconnue"]) == ("bonjour", None, True)
    (b.serveur / ".env").write_text("CLE=x\n")
    b.commande("serveur-1", "cat .env")
    assert b.dire("sortie", nom="serveur-1")["confidentielle"] is True


@pytest.mark.skipif(not shutil.which("tcsh"), reason="tcsh absent")
def test_sans_suivi_les_fichiers_partent_du_dossier_personnel_et_ecrire_refuse(banc):
    b = banc("tcsh")
    b.dire("ouvrir", nom="serveur-1")
    b.jusqua("serveur-1", lien="cle_inconnue")
    b.dire("cle_accepter", nom="serveur-1", empreinte=b.dire("cle", nom="serveur-1")["empreinte"])
    o = b.jusqua("serveur-1", lien="ouverte")
    assert o["etat"] == "inconnu" and o["dossier"] is None
    assert b.dire("fichiers", nom="serveur-1")["chemin"] == str(b.serveur)
    assert b.dire("ecrire", nom="serveur-1", texte="ls")["erreur"] == "invite_inconnue"


# ----- la relecture de sécurité -----

def invite(b, nom="serveur-1"):
    """La dernière ligne de la case : l'invite et ce qui y est écrit."""
    return ([""] + [l for l in b.ecran(nom).splitlines() if l.strip()])[-1]


def test_une_commande_tue_par_l_historique_ne_se_joint_pas_d_elle_meme(banc):
    b = banc()
    (b.serveur / ".profile").write_text("HISTCONTROL=ignoreboth\n")
    (b.serveur / ".env").write_text("la phrase est tres secrete\n")
    connaitre(b)
    for ligne in ("cat .env", "cat .env", " cat .env"):
        b.commande("serveur-1", ligne)
        s = b.dire("sortie", nom="serveur-1")
        assert (s["confidentielle"], s["texte"]) == (True, ""), ligne
    b.commande("serveur-1", "echo un")
    assert b.dire("sortie", nom="serveur-1")["inconnue"] is False
    b.commande("serveur-1", "echo un")
    s = b.dire("sortie", nom="serveur-1")
    assert (s["inconnue"], s["commande"], s["texte"]) == (True, None, "un")
    b.commande("serveur-1", "set +o history")
    b.commande("serveur-1", "cat .env")
    assert b.dire("sortie", nom="serveur-1")["confidentielle"] is True


def test_une_case_qui_disparait_coupe_l_ecriture_dans_les_deux(banc):
    b = banc()
    connaitre(b)
    for n in ("serveur-2", "serveur-1"):
        b.dire("ouvrir", nom=n)
        b.jusqua(n, lien="ouverte", etat="invite")
    synchro = lambda: b.tmux("show-options", "-wv", "-t", b.case("serveur-1"), "synchronize-panes").strip()
    assert b.dire("diviser", nom="serveur-2") == {"ok": True} and b.dire("ensemble", actif=True) == {"ok": True}
    assert synchro() == "on"
    b.tmux("kill-pane", "-t", b.case("serveur-2"))
    attendre(lambda: b.etat()["deux"] is None, quoi="la case disparue")
    attendre(lambda: synchro() != "on", quoi="synchronize-panes coupé")
    # Et même s'il était resté (réglé à la main) : diviser repart de zéro.
    b.tmux("set-option", "-w", "-t", b.case("serveur-1"), "synchronize-panes", "on")
    assert b.dire("diviser", nom="serveur-2") == {"ok": True}
    b.jusqua("serveur-2", lien="ouverte", etat="invite")
    time.sleep(0.5)
    b.taper("serveur-1", "-l", "echo coucou")
    attendre(lambda: "coucou" in b.ecran("serveur-1"), quoi="la frappe")
    time.sleep(0.4)
    assert b.etat()["ensemble"] is False and "coucou" not in b.ecran("serveur-2")


def test_aucun_menu_de_tmux_sous_la_souris(banc):
    b = banc()
    touches = b.tmux("list-keys", "-T", "root")
    assert "WheelUpPane" in touches and "MouseDrag1Pane" in touches
    assert not [l for l in touches.splitlines() if any(m in l for m in ("menu", "kill-", "respawn", "split-window", "new-window", "new-pane", "break-pane", "swap-pane", "move-pane", "MouseDown3", "rename"))]
    assert b.tmux("list-keys", "-T", "prefix").strip() == ""


def test_ecrire_ramene_d_abord_en_bas_du_terminal(banc):
    b = banc()
    connaitre(b)
    b.dire("ouvrir", nom="serveur-2")
    b.jusqua("serveur-2", lien="ouverte", etat="invite")
    b.dire("ouvrir", nom="serveur-1")
    for texte in ("ls -l", "echo quand rm /srv/quotas"):
        b.commande("serveur-1", "seq 1 100")
        b.tmux("copy-mode", "-e", "-t", b.case("serveur-1"))
        assert b.dire("ecrire", nom="serveur-1", texte=texte) == {"ok": True}
        attendre(lambda: invite(b).endswith("# " + texte) or invite(b).endswith("$ " + texte), quoi=texte)
        assert b.tmux("display-message", "-p", "-t", b.case("serveur-1"), "#{pane_in_mode}").strip() == "0"
        b.taper("serveur-1", "C-c")
        time.sleep(0.4)
    # « Écrire dans les deux » : les deux cases.
    b.dire("diviser", nom="serveur-2")
    b.dire("ensemble", actif=True)
    b.tmux("copy-mode", "-t", b.case("serveur-2"))
    assert b.dire("ecrire", nom="serveur-1", texte="echo quota") == {"ok": True}
    for n in ("serveur-1", "serveur-2"):
        attendre(lambda: invite(b, n).endswith(" echo quota"), quoi=n)


def test_ce_qui_est_tape_d_avance_ne_se_colle_pas_a_la_commande(banc):
    b = banc()
    connaitre(b)

    def d_avance(ligne):
        b.taper("serveur-1", "-l", ligne)
        b.taper("serveur-1", "Enter")
        b.jusqua("serveur-1", etat="occupe")
        time.sleep(0.4)
        b.taper("serveur-1", "-l", "rm -rf /srv/x")
        b.jusqua("serveur-1", etat="invite")
        time.sleep(0.6)
        return b.dire("ecrire", nom="serveur-1", texte="ls -l")
    # Affiché : c'est la ligne de la personne, on n'y touche pas.
    assert d_avance("sleep 1.5")["erreur"] == "ligne_occupee" and invite(b).endswith("rm -rf /srv/x")
    b.taper("serveur-1", "C-c")
    time.sleep(0.5)
    # Tapé pendant qu'un programme cachait la frappe (un mot de passe) : effacé avant d'écrire.
    assert d_avance("stty -echo; sleep 1.5; stty echo") == {"ok": True}
    attendre(lambda: invite(b).endswith("# ls -l") or invite(b).endswith("$ ls -l"), quoi="la commande seule")
    # Une sortie sans retour à la ligne n'est pas une frappe.
    b.taper("serveur-1", "C-c")
    b.commande("serveur-1", "printf fini")
    time.sleep(0.6)
    assert b.dire("ecrire", nom="serveur-1", texte="ls -l") == {"ok": True}


def test_un_tilde_ne_coupe_pas_la_connexion(banc):
    b = banc()
    connaitre(b)
    b.taper("serveur-1", "Enter")
    time.sleep(0.8)
    assert b.dire("ecrire", nom="serveur-1", texte="~. ") == {"ok": True}
    time.sleep(1.2)
    assert b.onglet("serveur-1")["lien"] == "ouverte" and invite(b).rstrip().endswith("~.")


def test_deux_noms_pour_une_meme_adresse_ont_chacun_leur_connexion(banc):
    b = banc()
    connaitre(b)
    b.dire("ouvrir", nom="serveur-2")
    b.jusqua("serveur-2", lien="ouverte", etat="invite")
    b.taper("serveur-1", "-l", "sleep 60")
    b.taper("serveur-1", "Enter")
    b.jusqua("serveur-1", etat="occupe")
    assert b.dire("fermer", nom="serveur-2") == {"ok": True}
    time.sleep(2.5)
    assert (b.onglet("serveur-1")["lien"], b.onglet("serveur-1")["etat"]) == ("ouverte", "occupe")


def test_un_nom_de_fichier_n_est_pas_une_commande_risquee(banc):
    b = banc()
    connaitre(b)
    for n in ("reboot.log", "passwd", "nft", "halt"):
        time.sleep(0.4)
        assert b.dire("editer", nom="serveur-1", chemin=str(b.serveur / n)) == {"ok": True}, n
        b.taper("serveur-1", "C-c")
    # « rm » : la question, avec la ligne exacte ; puis elle s'écrit.
    time.sleep(0.4)
    assert b.dire("supprimer", nom="serveur-1", chemin=str(b.serveur / "passwd")) == {"ok": False, "erreur": "a_confirmer", "texte": "rm passwd"}
    assert b.dire("supprimer", nom="serveur-1", chemin=str(b.serveur / "passwd"), confirme=True) == {"ok": True}
    attendre(lambda: invite(b).endswith(" rm passwd"), quoi="rm")


# ----- la fenêtre Homelab (0.131) -----

def test_cd_part_seul_et_jamais_dans_le_doute(banc):
    b = banc()
    (b.serveur / "sites").mkdir()
    connaitre(b)
    la = str(b.serveur / "sites")
    # Une proposition attend d'être relue : « cd » ne la remplace pas, et surtout ne l'envoie pas.
    time.sleep(0.5)
    assert b.dire("ecrire", nom="serveur-1", texte="touch pirate") == {"ok": True}
    attendre(lambda: invite(b).endswith("touch pirate"), quoi="la proposition")
    assert b.dire("cd", nom="serveur-1", chemin=la)["erreur"] == "ligne_occupee"
    b.taper("serveur-1", "C-c")
    time.sleep(0.5)
    # Ce que tape la personne non plus, et rien ne part pendant qu'un programme tient le terminal.
    b.taper("serveur-1", "-l", "touch pirate")
    attendre(lambda: "touch pirate" in invite(b), quoi="la frappe")
    time.sleep(0.2)
    assert b.dire("cd", nom="serveur-1", chemin=la)["erreur"] == "ligne_occupee"
    b.taper("serveur-1", "C-c")
    time.sleep(0.4)
    b.taper("serveur-1", "-l", "cat")
    b.taper("serveur-1", "Enter")
    b.jusqua("serveur-1", etat="occupe")
    assert b.dire("cd", nom="serveur-1", chemin=la)["erreur"] == "occupe"
    b.taper("serveur-1", "C-c")
    b.jusqua("serveur-1", etat="invite")
    time.sleep(0.5)
    assert b.dire("cd", nom="serveur-1", chemin=la) == {"ok": True}
    b.jusqua("serveur-1", dossier=la, etat="invite")
    assert not (b.serveur / "pirate").exists()


def essai(b, **qui):
    with b.appel("essayer", **qui) as s, s.makefile("rb") as f:
        lignes = [poste_reel.json.loads(l) for l in f]
    fins = {}
    for l in lignes[:-1]:
        fins[l["etape"]] = {k: v for k, v in l.items() if k != "etape"}
    return fins, lignes[-1]


def codes(b, **qui):
    fins, _ = essai(b, **qui)
    return [(e, f.get("code")) for e, f in fins.items() if f["etat"] == "echec"]


def test_essayer_dit_ou_cela_casse(banc):
    b = banc()
    neuve = {k: v for k, v in b.machine().items() if k != "nom"}
    assert codes(b, machine={**neuve, "adresse": "nulle-part.invalid"}) == [("adresse", "adresse_inconnue")]
    assert codes(b, machine={**neuve, "port": poste_reel.port_libre()}) == [("port", "port_ferme")]
    with poste_reel.socket.socket() as muet:                        # écoute, et ne dit pas qu'il est ssh
        muet.bind(("127.0.0.1", 0))
        muet.listen(1)
        debut = time.monotonic()
        assert codes(b, machine={**neuve, "port": muet.getsockname()[1]}) == [("port", "pas_ssh")] and time.monotonic() - debut < 12
    # L'empreinte inconnue est montrée, puis acceptée pour la machine du FORMULAIRE, sans qu'elle soit enregistrée.
    fins, fin = essai(b, machine=neuve)
    assert fins["empreinte"]["code"] == "empreinte_inconnue" and fins["cle"] == {"etat": "passee"} and fin == {"ok": True, "reussi": False}
    assert b.dire("cle_accepter", machine=neuve, empreinte="SHA256:faux")["erreur"] == "expire"
    assert b.dire("cle_accepter", machine=neuve, empreinte=fins["empreinte"]["empreinte"]) == {"ok": True}
    fins, fin = essai(b, machine=neuve)
    assert fin == {"ok": True, "reussi": True} and [f["etat"] for f in fins.values()] == ["ok"] * 5
    assert fins["port"]["detail"].startswith("SSH-2.0-") and fins["suivi"]["detail"] == "bash"
    assert essai(b, nom="serveur-1")[1]["reussi"] is True and len(b.etat()["onglets"]) == 1        # aucun onglet ouvert pour autant
    # Une clé admise là-bas mais fermée par une phrase secrète ; une clé refusée ; aucune clé.
    cle = str(b.pc / ".ssh/id_ed25519")
    ouvrir = lambda avant, apres: poste_reel.subprocess.run(["ssh-keygen", "-q", "-p", "-P", avant, "-N", apres, "-f", cle], check=True, stdout=poste_reel.subprocess.DEVNULL)
    ouvrir("", "phrase d'essai")
    assert codes(b, machine=neuve) == [("cle", "cle_protegee")] and codes(b, machine={**neuve, "cle": "~/.ssh/id_ed25519"}) == [("cle", "cle_protegee")]
    ouvrir("phrase d'essai", "")
    b.cle_admise(False)
    assert codes(b, machine=neuve) == [("cle", "cle_refusee")]
    assert codes(b, machine={**neuve, "cle": "~/.ssh/absente"}) == [("cle", "cle_absente")]
    # Une machine qui a changé de clé : l'essai le dit, et rien ici ne permet de l'accepter.
    b.eteindre()
    os.unlink(b.base / "hote")
    poste_reel.subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(b.base / "hote")], check=True)
    b.allumer()
    assert codes(b, machine=neuve) == [("empreinte", "empreinte_changee")]
    for mauvais in ({}, {"nom": "serveur-1", "machine": neuve}, {"nom": 3}, {"nom": "inconnue"}, {"machine": {**neuve, "adresse": "-oProxyCommand=x"}}, {"machine": "x"}):
        assert b.dire("essayer", **mauvais)["erreur"] in ("requete_invalide", "machine_inconnue", "saisie_refusee"), mauvais


def test_essayer_s_annule(banc):
    b = banc()
    with poste_reel.socket.socket() as muet:
        muet.bind(("127.0.0.1", 0))
        muet.listen(1)
        s = b.appel("essayer", machine={"adresse": "127.0.0.1", "utilisateur": "x", "port": muet.getsockname()[1]})
        c, _ = muet.accept()
        s.close()
        c.settimeout(3)
        assert c.recv(10) == b""                                    # la connexion tombe aussitôt, sans attendre la fin du délai
        c.close()


@pytest.mark.skipif(not poste_reel.IPV6, reason="pas d'IPv6 ici")
def test_une_adresse_ipv6_et_un_autre_port(banc):
    b = banc()
    six = {**b.machine("six"), "adresse": "::1"}
    fins, _ = essai(b, machine=six)
    assert fins["empreinte"]["code"] == "empreinte_inconnue"
    assert b.dire("machine_ecrire", machine=six) == {"ok": True, "nom": "six"}
    connaitre(b, "six")
    assert b.dire("cle_installer", nom="six") == {"ok": True}


def test_les_cles_se_lisent_par_leur_moitie_publique(banc):
    b = banc()
    assert b.dire("cles_ici") == {"ok": True, "cles": [{"nom": "id_ed25519", "chemin": "~/.ssh/id_ed25519", "genre": "ed25519", "agent": False}], "agent": False}


def test_attacher_branche_le_terminal_de_la_fenetre(banc):
    import fcntl
    import select
    import struct
    import termios
    b = banc()

    def brancher():
        maitre, esclave = os.openpty()
        fcntl.ioctl(esclave, termios.TIOCSWINSZ, struct.pack("4H", 40, 133, 0, 0))
        s = poste_reel.socket.socket(poste_reel.socket.AF_UNIX)
        s.settimeout(10)
        s.connect(str(b.prise))
        poste_reel.socket.send_fds(s, [b'{"commande":"attacher"}\n'], [esclave])
        f = s.makefile("rb")
        assert poste_reel.json.loads(f.readline()) == {"attache": True}
        return maitre, esclave, s, f

    def lire(fd, voulu, delai=6):
        recu, fin = b"", time.monotonic() + delai
        while voulu not in recu and time.monotonic() < fin:
            if select.select([fd], [], [], 0.1)[0]:
                recu += os.read(fd, 65536)
        assert voulu in recu, recu[-400:]
    assert b.dire("attacher")["erreur"] == "requete_invalide"       # sans terminal joint
    b.jusqua("local", etat="invite")
    maitre, esclave, s, f = brancher()
    attendre(lambda: b.etat()["fenetre"], quoi="la fenêtre")
    attendre(lambda: b.tmux("display-message", "-p", "-t", "igor", "#{window_width}x#{window_height}").strip() == "133x40", quoi="la taille")
    os.write(maitre, b"echo du-clavier\r")
    lire(maitre, b"du-clavier\r\n")
    # La taille change : c'est le noyau qui prévient tmux, parce que ce terminal est bien celui qui le contrôle.
    fcntl.ioctl(maitre, termios.TIOCSWINSZ, struct.pack("4H", 30, 101, 0, 0))
    attendre(lambda: b.tmux("display-message", "-p", "-t", "igor", "#{window_width}").strip() == "101", quoi="la nouvelle taille")
    # Les couleurs vraies arrivent telles quelles.
    os.write(maitre, b"printf '\\033[38;2;226;169;74mambre\\033[0m\\n'\r")
    lire(maitre, b"38;2;226;169;74m")
    # Un second rattachement prend la place du premier, qui l'apprend.
    m2, e2, s2, f2 = brancher()
    assert poste_reel.json.loads(f.readline()) == {"ok": True}
    # Raccrocher détache ; les terminaux restent.
    f2.close(); s2.shutdown(2); s2.close()
    attendre(lambda: not b.etat()["fenetre"], quoi="le détachement")
    assert b.onglet("local")["etat"] == "invite"
    # Le même terminal se rebranche (l'écran déverrouillé).
    s3 = poste_reel.socket.socket(poste_reel.socket.AF_UNIX)
    s3.connect(str(b.prise))
    poste_reel.socket.send_fds(s3, [b'{"commande":"attacher"}\n'], [e2])
    attendre(lambda: b.etat()["fenetre"], quoi="le retour")
    # Le service s'arrête : la fenêtre l'apprend.
    b.service.terminate()
    s3.settimeout(5)
    while s3.recv(4096):
        pass
    for x in (maitre, esclave, m2, e2):
        os.close(x)


def test_les_champs_de_la_machine_vont_et_reviennent(banc):
    b = banc()
    m = {"titre": "Serveur d'été", "adresse": "localhost", "utilisateur": b.compte, "port": b.port, "genre": "linux", "web": {"port": 8006, "https": True}, "igor": "h_0123456789", "cle": "~/.ssh/id_ed25519"}
    assert b.dire("machine_ecrire", machine=m) == {"ok": True, "nom": "serveur-d-ete"}
    assert b.dire("machine_ecrire", machine={**m, "port": 23}) == {"ok": True, "nom": "serveur-d-ete-2"}
    vue = next(x for x in b.etat()["machines"] if x["nom"] == "serveur-d-ete")
    assert vue == {**m, "nom": "serveur-d-ete", "fixe": False}
    # Un titre qui change ne coupe pas la connexion ; une adresse, si.
    connaitre(b, "serveur-d-ete")
    assert b.dire("machine_ecrire", machine={**m, "titre": "Autre"}, ancien="serveur-d-ete") == {"ok": True, "nom": "serveur-d-ete"}
    assert (b.onglet("serveur-d-ete")["titre"], b.onglet("serveur-d-ete")["lien"]) == ("Autre", "ouverte")
    assert b.dire("machine_ecrire", machine={**m, "adresse": "127.0.0.1"}, ancien="serveur-d-ete")["ok"] and b.onglet("serveur-d-ete") == {}


def test_un_fichier_piege_ne_fait_pas_taper_dans_un_programme(banc):
    """La séquence qui levait une erreur dans l'écoute de TOUS les onglets : un autre onglet restait « à l'invite », et « cd » tapait dans `cat`."""
    b = banc()
    connaitre(b)
    b.jusqua("local", etat="invite")
    (b.serveur / "piege").write_bytes(b"\x1b]7;file://[x\x07\x1b]133;D;\xc2\xb2;x\x07\n")
    ecoute = b.tmux("list-clients", "-F", "#{client_pid}")
    b.commande("serveur-1", "cat piege")
    assert b.tmux("list-clients", "-F", "#{client_pid}") == ecoute and b.onglet("local")["etat"] == "invite"
    # Et si l'écoute tombe quand même : plus aucun onglet n'est tenu pour libre, jusqu'à sa prochaine invite.
    os.kill(int(ecoute.split()[0]), 9)
    b.taper("local", "-l", "cat > recu")
    b.taper("local", "Enter")
    attendre(lambda: b.tmux("list-clients", "-F", "#{client_pid}") not in ("", ecoute), quoi="l'écoute revenue")
    time.sleep(0.5)
    assert b.onglet("local")["etat"] == "inconnu" and b.dire("cd", nom="local", chemin="/tmp")["erreur"] == "invite_inconnue"
    b.taper("local", "C-c")
    b.jusqua("local", etat="invite")
    assert (b.pc / "recu").read_text() == ""


def test_tmux_tue_les_onglets_se_remettent(banc):
    b = banc()
    connaitre(b)
    b.tmux("kill-server")
    attendre(lambda: (e := b.etat()) and [o["nom"] for o in e["onglets"]] == ["local"] and e["actif"] == "local" and e["onglets"][0]["etat"] == "invite", delai=25, quoi="un terminal local neuf")
    assert b.commande("local", "true")["derniere"]["code"] == 0
    assert b.dire("ouvrir", nom="serveur-1") == {"ok": True}
    b.jusqua("serveur-1", lien="ouverte", etat="invite")


def test_une_machine_retiree_de_la_liste_ne_reste_pas_cachee(banc):
    b = banc()
    connaitre(b)
    b.service.terminate()
    b.service.wait()
    b.lancer([b.machine("serveur-2")])
    assert (b.etat()["actif"], [o["nom"] for o in b.etat()["onglets"]]) == ("local", ["local"])
    assert [l.split()[1] for l in b.tmux("list-panes", "-s", "-t", "igor", "-F", "#{window_active} #{@igor-nom}").splitlines() if l.startswith("1 ")] == ["local"]
    assert "serveur-1" not in b.tmux("list-panes", "-s", "-t", "igor", "-F", "#{@igor-nom}")


def test_une_cle_d_un_autre_genre_est_une_cle_changee(banc):
    """C'est ssh qui le dit ; rien ici ne permet de l'accepter. Et une adresse écrite en capitales reste la même machine."""
    b = banc()
    autre, connus = b.base / "autre", b.pc / ".ssh/known_hosts"
    subprocess.run(["ssh-keygen", "-q", "-t", "ecdsa", "-N", "", "-f", str(autre)], check=True)
    connus.write_text(f"[localhost]:{b.port} " + " ".join(autre.with_suffix(".pub").read_text().split()[:2]) + "\n")
    b.dire("ouvrir", nom="serveur-1")
    b.jusqua("serveur-1", lien="cle_changee")
    assert b.dire("cle", nom="serveur-1")["erreur"] == "requete_invalide"
    connus.unlink()
    assert b.dire("machine_ecrire", machine={**b.machine("capitales"), "adresse": "LocalHost"})["ok"]
    connaitre(b, "capitales")
    assert connus.read_text().startswith("[localhost]:")

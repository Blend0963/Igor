"""Le poste de bout en bout : un vrai sshd, un vrai tmux, le vrai service (poste_reel.py). Sans ces programmes : passé."""
import os
import shutil
import stat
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
        attendre(lambda: "cd " in b.ecran("serveur-1").rstrip().splitlines()[-1], quoi="cd")
        b.taper("serveur-1", "Enter")
        b.jusqua("serveur-1", dossier=f"{b.serveur}/{n}")
        time.sleep(0.5)
        assert b.dire("cd", nom="serveur-1", chemin=str(b.serveur)) == {"ok": True}
        time.sleep(0.2)
        b.taper("serveur-1", "Enter")
        b.jusqua("serveur-1", dossier=str(b.serveur))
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
        time.sleep(0.3)
        b.taper("serveur-1", "Enter")
        b.jusqua("serveur-1", dossier=f"{b.serveur}/{n}")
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
        for geste in ("cd", "editer"):
            time.sleep(0.4)
            assert b.dire(geste, nom="serveur-1", chemin=str(b.serveur / n)) == {"ok": True}, (geste, n)
            b.taper("serveur-1", "C-c")
    # « rm » : la question, avec la ligne exacte ; puis elle s'écrit.
    time.sleep(0.4)
    assert b.dire("supprimer", nom="serveur-1", chemin=str(b.serveur / "passwd")) == {"ok": False, "erreur": "a_confirmer", "texte": "rm passwd"}
    assert b.dire("supprimer", nom="serveur-1", chemin=str(b.serveur / "passwd"), confirme=True) == {"ok": True}
    attendre(lambda: invite(b).endswith(" rm passwd"), quoi="rm")

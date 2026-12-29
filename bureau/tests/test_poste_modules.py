"""igor_poste sans machine : la liste, les arguments de ssh, le guillemetage, le suivi, le masque, la prise."""
import json
import os
import pathlib
import shutil
import socket
import stat
import subprocess
import sys

import pytest

from igor_poste import commandes, fichiers, machines, masque, suivi, tmux
from igor_poste.annuaire import Annuaire
from igor_poste.machines import ListeFausse
from igor_poste.prise import Prise, dossier_prive

BONNE = {"nom": "serveur-1", "adresse": "serveur-1.exemple", "utilisateur": "admin"}


# --- la liste des machines ---------------------------------------------------------------------------------

@pytest.mark.parametrize("champ, valeur", [
    ("adresse", "-oProxyCommand=x"), ("adresse", "a b"), ("adresse", "a;b"), ("adresse", "a@b"), ("adresse", "$(x)"), ("adresse", ""), ("adresse", "a\n"), ("adresse", "-"),
    ("utilisateur", "-l"), ("utilisateur", "a b"), ("utilisateur", "root\n"), ("nom", "Local"), ("nom", "local"), ("nom", "-x"), ("nom", "a/b"), ("nom", "x\n"),
    ("port", 0), ("port", 70000), ("port", "22"), ("port", True), ("genre", "windows"), ("cle", "-x"), ("cle", "a b"), ("editeur", "rm -rf"), ("commande", "x"), ("titre", "a\x1b")])
def test_une_machine_mal_formee_est_refusee(champ, valeur):
    with pytest.raises(ListeFausse):
        machines.lire(json.dumps([{**BONNE, champ: valeur}]))


def test_ssh_porte_toujours_ses_gardes():
    m = machines.une(BONNE)
    for args in (machines.ssh_terminal(m, "/run/x", "amorce"), machines.ssh_partage(m, "/run/x", sftp=True), machines.ssh_partage(m, "/run/x", "sysctl")):
        for o in ("StrictHostKeyChecking=yes", "ForwardAgent=no", "ForwardX11=no", "ClearAllForwardings=yes", "PermitLocalCommand=no"):
            assert args[args.index(o) - 1] == "-o"
        assert args[args.index("--") + 1] == "serveur-1.exemple"
    assert "ProxyCommand=false" in machines.ssh_partage(m, "/run/x", sftp=True) and "ControlMaster=no" in machines.ssh_partage(m, "/run/x", "x")


def test_l_annuaire_ecrit_relit_et_se_refuse_a_ecraser(tmp_path):
    fixe = tmp_path / "nixos.json"
    fixe.write_text(json.dumps([BONNE]))
    f = tmp_path / "poste/machines.json"
    a = Annuaire(str(fixe), str(f))
    neuve = {"nom": "vm-exemple", "adresse": "vm.exemple", "utilisateur": "admin", "port": 2222, "genre": "freebsd"}
    assert a.ecrire(neuve).editeur == "ee"
    assert stat.S_IMODE(f.stat().st_mode) == 0o600 and stat.S_IMODE(f.parent.stat().st_mode) == 0o700 and os.listdir(f.parent) == ["machines.json"]
    assert [(m.nom, m.fixe) for m in Annuaire(str(fixe), str(f)).toutes().values()] == [("serveur-1", True), ("vm-exemple", False)]
    for saisie, ancien, code in ((neuve, None, "nom_pris"), ({**neuve, "nom": "serveur-1"}, None, "nom_pris"), ({**neuve, "nom": "local"}, None, "saisie_refusee"), ({**neuve, "nom": "x", "cle": "~/k"}, None, "saisie_refusee"),
                                 (neuve, "serveur-1", "machine_fixe"), (neuve, "absente", "machine_inconnue"), ("x", None, "saisie_refusee")):
        with pytest.raises(ListeFausse, match=code):
            a.ecrire(saisie, ancien)
    # NixOS l'emporte à nom égal ; un fichier trafiqué n'est ni suivi, ni écrasé.
    f.write_text(json.dumps([{**neuve, "nom": "serveur-1"}]))
    assert Annuaire(str(fixe), str(f)).toutes()["serveur-1"].adresse == "serveur-1.exemple"
    f.write_text(json.dumps([{**neuve, "adresse": "-oProxyCommand=x"}]))
    b = Annuaire(str(fixe), str(f))
    assert b.erreurs == ["fichier"] and list(b.toutes()) == ["serveur-1"]
    with pytest.raises(ListeFausse, match="liste_illisible"):
        b.ecrire(neuve)
    f.write_text("[]")
    f.chmod(0o666)
    assert Annuaire(None, str(f)).erreurs == ["fichier"]
    f.unlink()
    f.symlink_to(fixe)
    assert Annuaire(None, str(f)).erreurs == ["fichier"]


# --- écrire dans un terminal --------------------------------------------------------------------------------

HOSTILES = ["a b", "l'autre", 'gui"llemet', "$(touch pirate)", "`id`", "-rf", "é", "~", "~root", "!!", "a!b", "a;b", "*", "&& x", "a\\b", "#x", "{a,b}", "=ls", "-", "x\\!y'z", "+x"]


@pytest.mark.parametrize("shell, genre", [("bash", "linux"), ("zsh", "linux"), ("dash", "linux"), ("tcsh", "freebsd")])
def test_un_nom_cite_reste_un_nom(shell, genre, tmp_path):
    if not shutil.which(shell):
        pytest.skip(shell + " absent")
    for nom in HOSTILES:
        cite = commandes.cite(nom, genre)
        r = subprocess.run([shell, "-c", "printf '[%s]' " + cite], capture_output=True, cwd=tmp_path)
        rendu = r.stdout.decode()
        assert rendu in (f"[{nom}]", f"[./{nom}]") and not rendu.startswith("[-"), (shell, nom, cite, r.stderr)
    assert os.listdir(tmp_path) == []
    for nom in ("a\nb", "a\rb", "a\x1bb", "a\tb", "a\u202eb", "\ud800", ""):
        with pytest.raises(ValueError):
            commandes.cite(nom, genre)


def test_un_point_virgule_final_n_est_pas_une_commande_de_tmux():
    assert tmux.argument("ls;") == "ls\\;" and tmux.argument("a;b") == "a;b"


@pytest.mark.parametrize("ligne, attendu", [
    ("ls -la", False), ("sudo cat /etc/hosts", True), ("docker ps -a", False), ("docker compose logs --tail 50", False), ("docker compose -f a.yml ps", False), ("systemctl --failed", False), ("journalctl -n 50 -u x.service", False),
    ("cat a | grep b", True), ("ip a", False), ("df -h; free -h", True), ("git log --oneline", False), ("qm list", False), ("pfctl -si", False), ("find . -name x", False), ("sort a", False),
    ("docker restart x", True), ("docker compose up -d", True), ("rm x", True), ("ls > a", True), ("ls; rm x", True), ("ls && reboot", True), ("cat $(rm x)", True), ("ls `x`", True), ("find . -delete", True),
    ("sudo -i", True), ("X=1 ls", True), ("sort -o a b", True), ("date -s 1", True), ("inconnue", True), ("git -c a=b status", True), ("ls &", True), ("", True), ("ls\nrm", True), ("env sh", True), ("systemctl restart x", True),
    ("ip link set x down", True), ("sysctl -w a=b", True), ("journalctl --vacuum-size=1M", True), ("cat <(rm x)", True), ("ls 'a", True), ("tail -f x | sh", True)])
def test_lecture_ou_modification(ligne, attendu):
    assert commandes.modifie(ligne) is attendu


@pytest.mark.parametrize("ligne", ["rm -rf /tmp/x", "sudo rm -r x", "apt upgrade", "docker compose down", "docker system prune -a", "reboot", "qm stop 100", "nixos-rebuild switch", "dd if=a of=b", "x | sh", "systemctl stop x", "pfctl -d"])
def test_les_commandes_a_confirmer(ligne):
    assert commandes.risquee(ligne) and commandes.modifie(ligne)


def test_les_gestes_du_dossier():
    noms = [g["nom"] for g in commandes.gestes([".git", "docker-compose.yml", "a b.log", "x.service", "sauve.sh"], "linux")]
    assert noms == ["Démarrer", "État", "Voir le journal", "Télécharger les images", "Arrêter", "État du dépôt", "Récupérer", "Suivre a b.log"]
    assert commandes.gestes(["a b.log"], "linux")[0] == {"nom": "Suivre a b.log", "commande": "tail -f 'a b.log'", "modifie": True}
    assert [g["commande"] for g in commandes.gestes([], "freebsd")] == ["uptime", "df -h", "pfctl -si"]
    assert all(commandes.ecrivable(g["commande"]) for g in commandes.gestes(["-x.sh", "x\n.log"], "linux"))


# --- le suivi ---------------------------------------------------------------------------------------------------

class Horloge:
    t = 100.0

    def __call__(self):
        return self.t


def _suivi():
    h = Horloge()
    return suivi.Suivi("j", h), h


def test_le_suivi_coupe_en_morceaux():
    s, h = _suivi()
    brut = b"\x1b]133;D;0;igor=j\x07\x1b]7;file://h/a%20b/%C3%A9\x07\x1b]133;A;igor=j\x07$ "
    for i in range(len(brut)):
        s.recevoir(brut[i:i + 1])
    assert (s.etat, s.dossier, s.ligne) == ("invite", "/a b/é", "vide")
    h.t += 1
    s.recevoir(b"l")
    assert s.ligne == "saisie"
    s.recevoir(b"s\r\n\x1b]133;C;igor=j;cmd=ls\x07un\r\ndeux\r\n\x1b]133;D;2;igor=j\x07")
    assert s.derniere["commande"] == "ls" and s.derniere["code"] == 2 and suivi.texte_de_sortie(s.derniere["brut"]) == "un\ndeux"


def test_un_autre_jeton_ne_compte_pas():
    s, _ = _suivi()
    s.recevoir(b"\x1b]7;file:///etc\x07\x1b]133;A;igor=autre\x07\x1b]133;A\x07\x1b]133;A;igor=jj\x07")
    assert (s.etat, s.dossier) == ("inconnu", None)
    s.recevoir(b"\x1b]7;file:///a%0Ab\x07\x1b]133;A;igor=j\x07")
    assert (s.etat, s.dossier) == ("invite", None)                 # un dossier au nom piégé n'est pas retenu


def test_la_sortie_rejouee_comme_un_ecran():
    f = suivi.texte_de_sortie
    assert f(b"10%\r20%\r100%\r\nfini\r\n") == "100%\nfini"
    assert f(b"\x1b[31mrouge\x1b[0m \x1b]0;titre\x07ok\x1b]8;;http://x\x1b\\lien\x1b]8;;\x1b\\") == "rouge oklien"
    assert f(b"ab\bc\r\nx\x1b[2K\ry") == "ac\ny"
    assert f(b"un\r\ndeux\x1b[1A\r\x1b[Kneuf") == "neuf\ndeux"
    assert "\x1b" not in f(b"\x1b[999999999999C\x1bP+q\x1b\\a\x1b") and len(f(b"\x1b[99999C" * 50 + b"x")) < 2000
    assert f("a\u202eb".encode()) == "ab"
    assert f(b"x\n" * 10000).count("\n") < suivi.LIGNES_MAX


def test_l_amorce_tient_sur_une_ligne_sans_signe_pour_csh():
    a = suivi.amorce("0123")
    interieur = a.removeprefix("exec /bin/sh -c '").removesuffix("'")
    assert "\n" not in a and "'" not in interieur and "!" not in a and len(a) < 60000


@pytest.mark.parametrize("ligne", ["tree -R /srv", "cat /dev/watchdog", "head -c 1 /dev/sda", "tail /dev/tty", "cat //dev/x", "lsof -Db", "wg show wg0 private-key", "wg show wg0 preshared-keys", "wg show all dump"])
def test_une_lecture_qui_agit_ou_livre_une_cle_modifie(ligne):
    assert commandes.modifie(ligne)
    assert not any(commandes.modifie(l) for l in ("tree -L 2 /srv", "cat /srv/devis.txt", "lsof -i", "wg show", "wg show wg0 latest-handshakes"))


# --- les secrets --------------------------------------------------------------------------------------------------

def test_les_secrets_sont_masques():
    for brut, secret in (("PASSWORD=azerty", "azerty"), ('"api_key": "a b c"', "a b c"), ("postgres://u:motus@h/b", "motus"), ("Authorization: Bearer abcdefghij", "abcdefghij"), ("--token zzzz", "zzzz"),
                         ("-----BEGIN OPENSSH PRIVATE" + " KEY-----\nabc\n-----END OPENSSH PRIVATE" + " KEY-----", "abc"), ("PrivateKey = " + "A" * 43 + "=", "AAAA"), ("<password>x1y2</password>", "x1y2")):
        rendu, n = masque.masquer("avant\n" + brut + "\naprès")
        assert secret not in rendu and n >= 1 and rendu.startswith("avant\n") and rendu.endswith("\naprès"), brut
    f = "FAUX-secret"
    for brut in ("machine depot login moi password " + f, "requirepass " + f, "ENV PASSWORD " + f, "ENV DB_TOKEN " + f, "docker login -u moi -p " + f + " depot.exemple", "redis-cli -h hote -a " + f + " ping",
                 "smbclient //hote/partage -U moi%" + f, "CREATE USER moi IDENTIFIED BY '" + f + "';", "IDENTIFIED WITH mysql_native_password BY '" + f + "'", "snmp-server community " + f + " RO", "tskey-auth-" + f, "hf_" + "FAUXsecret" * 3,
                 "postgres://moi:a@" + f + "@hote/base", "postgres://moi:a/" + f + "/b@hote/base"):
        rendu, n = masque.masquer("avant\n" + brut + "\naprès")
        assert "secret" not in rendu and n >= 1 and rendu.startswith("avant\n") and rendu.endswith("\naprès"), brut
    bloc = "site:\n  password: |\n    un-secret\n\n    deux-secret\n  port: 80\nliste:\n- token: >-\n    trois-secret\n    quatre-secret\n- nom: visible\npasse: |\n  cinq-secret"
    rendu, n = masque.masquer(bloc)
    assert "secret" not in rendu and all(v in rendu for v in ("\n  port: 80\n", "\n- nom: visible\n")), rendu
    ordinaire = "CONTAINER ID   IMAGE\nweb   Up 3 hours\n/dev/sda1  40G  12G  31%\nid: 12"
    assert masque.masquer(ordinaire) == (ordinaire, 0)
    assert masque.confidentielle("sudo cat /etc/shadow") and masque.confidentielle("cat a/secrets.yaml") and not masque.confidentielle("docker logs web")


COEUR = pathlib.Path(__file__).parents[2] / "server/src/home-mind-server/src/site/homelab"


def test_les_memes_cas_que_le_coeur():
    """Le cœur et le poste classent et masquent pareil : les deux passent ces fichiers."""
    for cas in json.loads((COEUR / "cas-commandes.json").read_text()):
        assert commandes.modifie(cas["commande"]) is cas["modifie"], cas["commande"]
    for cas in json.loads((COEUR / "cas-secrets.json").read_text()):
        rendu, n = masque.masquer(cas["texte"])
        for secret in cas["doit_disparaitre"]:
            assert secret not in rendu, cas["texte"]
        assert (n > 0) == bool(cas["doit_disparaitre"]), cas["texte"]
        if not cas["doit_disparaitre"]:
            assert rendu == cas["texte"]


# --- les fichiers -------------------------------------------------------------------------------------------------

def test_les_chemins_et_les_noms(tmp_path):
    assert fichiers.chemin_propre("/a/../../b//c/") == "/b/c"
    for c in ("a", "", "/a\0b", "/a\nb", None, "/" + "a" * 5000):
        with pytest.raises(ValueError):
            fichiers.chemin_propre(c)
    assert fichiers.nom_local("/a/..") == "fichier" and fichiers.nom_local("/a/.bashrc") == "bashrc" and fichiers.nom_local("/a/x.desktop") == "x.desktop.txt"
    assert len(fichiers.nom_local("/" + "é" * 250).encode()) <= 200
    (tmp_path / "b").mkdir()
    (tmp_path / "A").write_text("x")
    (tmp_path / "lien").symlink_to(tmp_path / "b")
    os.mkfifo(tmp_path / "tuyau")
    entrees = fichiers.ranger(fichiers.Ici().lister(str(tmp_path))[0])
    assert [(e["nom"], e["dossier"]) for e in entrees] == [("b", True), ("lien", True), ("A", False), ("tuyau", False)]
    with pytest.raises(fichiers.SftpErreur, match="pas_un_fichier"):
        fichiers.Ici().lire(str(tmp_path / "tuyau"), 10)
    assert fichiers.apercu_de(b"\x7fELF\0\0", True)["texte"] is None and fichiers.apercu_de(b"a\x1b[31mb", True)["texte"] == "a[31mb"


# --- la prise -----------------------------------------------------------------------------------------------------

def _appeler(chemin):
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(chemin)
        s.sendall(b'{"commande":"x"}\n')
        return json.loads(s.makefile().readline())


def test_la_prise_n_ecoute_que_la_surcouche(tmp_path):
    ici = os.path.realpath(sys.executable)
    appels = []
    for i, (admis, oui) in enumerate(((ici, True), (os.path.dirname(ici), True), ("/usr/bin/autre", False), (ici[:-1], False), (None, False), ("", False), ("/", False))):
        p = Prise(str(tmp_path / f"p{i}"), lambda r, e: appels.append(r) or {"ok": True}, admis)
        p.ouvrir()
        assert stat.S_IMODE(os.stat(p.chemin).st_mode) == 0o600
        avant = len(appels)
        assert _appeler(p.chemin) == ({"ok": True} if oui else {"ok": False, "erreur": "refuse"}), admis
        assert len(appels) - avant == int(oui)
        p.fermer()


def test_le_dossier_de_la_prise_est_a_nous_seuls(tmp_path):
    d = tmp_path / "d"
    d.mkdir(mode=0o755)
    dossier_prive(str(d))
    assert stat.S_IMODE(d.stat().st_mode) == 0o700
    (tmp_path / "l").symlink_to(d)
    with pytest.raises(OSError):
        dossier_prive(str(tmp_path / "l"))


# --- le paquet : bibliothèque standard, aucun shell ici ---------------------------------------------------------------

def test_aucun_shell_ni_reseau_dans_le_paquet():
    import ast
    permis = set(sys.stdlib_module_names) | {"igor_bureau.texte", "igor_poste"}
    for f in (pathlib.Path(__file__).parent.parent / "igor_poste").glob("*.py"):
        arbre = ast.parse(f.read_text())
        for n in ast.walk(arbre):
            if isinstance(n, ast.Import):
                assert all(a.name.split(".")[0] in permis for a in n.names), f
            elif isinstance(n, ast.ImportFrom) and n.level == 0:
                assert n.module in permis or n.module.split(".")[0] in sys.stdlib_module_names, (f, n.module)
            elif isinstance(n, ast.keyword):
                assert n.arg != "shell", f
        texte = f.read_text()
        assert not any(x in texte for x in ("os.system", "AF_INET", "http.client", "urllib.request", "id_ed25519\"")), f

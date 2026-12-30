"""igor_poste sans machine : la liste, les arguments de ssh, le guillemetage, le suivi, le masque, la prise."""
import json
import os
import pathlib
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time

import pytest

from igor_poste import cles, commandes, essai, fichiers, machines, masque, poste, releves, sftp, suivi, tmux
from igor_poste.annuaire import Annuaire
from igor_poste.machines import ListeFausse
from igor_poste.prise import Prise, dossier_prive, est_homelab
from poste_reel import relais

BONNE = {"nom": "serveur-1", "adresse": "serveur-1.exemple", "utilisateur": "admin"}


# --- la liste des machines ---------------------------------------------------------------------------------

@pytest.mark.parametrize("champ, valeur", [
    ("adresse", "-oProxyCommand=x"), ("adresse", "a b"), ("adresse", "a;b"), ("adresse", "a@b"), ("adresse", "$(x)"), ("adresse", ""), ("adresse", "a\n"), ("adresse", "-"),
    ("utilisateur", "-l"), ("utilisateur", "a b"), ("utilisateur", "root\n"), ("nom", "Local"), ("nom", "local"), ("nom", "-x"), ("nom", "a/b"), ("nom", "x\n"),
    ("port", 0), ("port", 70000), ("port", "22"), ("port", True), ("genre", "windows"), ("cle", "-x"), ("cle", "a b"), ("editeur", "rm -rf"), ("commande", "x"), ("titre", "a\x1b"),
    ("web", {}), ("web", {"port": "80"}), ("web", {"port": 0}), ("web", {"port": 80, "https": 1}), ("web", {"port": 80, "url": "x"}), ("web", 80), ("igor", ""), ("igor", "a b"), ("igor", 3)])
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
    for saisie, ancien, code in ((neuve, None, "nom_pris"), ({**neuve, "nom": "serveur-1"}, None, "nom_pris"), ({**neuve, "nom": "local"}, None, "saisie_refusee"), ({**neuve, "nom": "x", "editeur": "vi"}, None, "saisie_refusee"), ({**neuve, "nom": "x", "cle": "-oX"}, None, "saisie_refusee"),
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


def test_une_ligne_redessinee_n_est_pas_une_frappe():
    s, h = _suivi()
    s.recevoir(b"\x1b]133;A;igor=j\x07moi@ici:~$ ")
    h.t += 1
    s.recevoir(b"\r\x1b[Kmoi@ici:~$ ")
    assert s.ligne == "vide"
    s.recevoir(b"l")
    assert s.ligne == "saisie"
    s.recevoir(b"\b\x1b[K")
    assert s.ligne == "vide"
    s.ecrit()
    s.recevoir(b"ls")
    h.t += 3
    s.recevoir(b"\r\x1b[Kmoi@ici:~$ ls")
    assert s.ligne == "notre"
    s.recevoir(b" -l")
    assert s.ligne == "saisie"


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
        try:
            s.sendall(b'{"commande":"x"}\n')
        except BrokenPipeError:             # refusé avant d'être lu
            pass
        return json.loads(s.makefile().readline())


@pytest.mark.parametrize("mots, oui", [
    (["-P", "-m", "igor_fenetre", "homelab"], True), (["-m", "igor_fenetre", "homelab", "--terminal"], True),
    (["-P", "-m", "igor_fenetre", "pages"], False), (["-P", "-m", "igor_fenetre", "maison"], False), (["-m", "igor_fenetre"], False), (["-m", "igor_fenetre", "homelab", "x"], False),
    (["-c", "x", "-m", "igor_fenetre", "homelab"], False), (["x.py", "-m", "igor_fenetre", "homelab"], False), (["-m", "igor_bureau", "homelab"], False), ([], False)])
def test_la_ligne_de_commande_de_la_fenetre(mots, oui):
    assert est_homelab(b"\0".join(m.encode() for m in ["/x/python3", *mots]) + b"\0") is oui


def test_la_prise_n_ecoute_que_la_fenetre_homelab(tmp_path):
    """Le programme ET sa ligne de commande : un vrai processus « homelab » passe, le même Python lancé autrement non."""
    ici = os.path.realpath(sys.executable)
    base, appels, lances = pathlib.Path(tempfile.mkdtemp(prefix="p")), [], []
    try:
        for i, (programme, mots, oui) in enumerate(((ici, ("homelab",), True), (ici, ("homelab", "--terminal"), True), (ici, ("pages",), False), (ici, (), False), (os.path.dirname(ici), ("homelab",), False),
                                                    ("/usr/bin/autre", ("homelab",), False), (None, ("homelab",), False), ("", ("homelab",), False), ("/", ("homelab",), False))):
            p = Prise(str(base / f"p{i}"), lambda r, e: appels.append(r) or {"ok": True}, programme)
            p.ouvrir()
            assert stat.S_IMODE(os.stat(p.chemin).st_mode) == 0o600
            avant, chemin = len(appels), p.chemin
            if mots:
                processus, chemin = relais(base, pathlib.Path(p.chemin), *mots)
                lances.append(processus)
            assert _appeler(str(chemin)) == ({"ok": True} if oui else {"ok": False, "erreur": "refuse"}), (programme, mots)
            assert len(appels) - avant == int(oui)
            p.fermer()
    finally:
        for x in lances:
            x.kill()
            x.wait()
        shutil.rmtree(base)


def test_un_descripteur_joint_ne_reste_jamais_ouvert(tmp_path, monkeypatch):
    monkeypatch.setattr(Prise, "_admis", lambda *a: True)
    recus = []
    p = Prise(str(tmp_path / "p"), lambda r, e: recus.append((e.fd, os.fstat(e.fd).st_ino)) or {"ok": True}, None)
    p.ouvrir()
    a, b = os.pipe()
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(p.chemin)
        socket.send_fds(s, [b'{"commande":"attacher"}\n'], [a])
        assert s.makefile().readline() == '{"ok":true}\n' and s.recv(1) == b""
    assert recus[0][1] == os.fstat(a).st_ino
    time.sleep(0.05)
    with pytest.raises(OSError):
        os.fstat(recus[0][0])
    os.close(a); os.close(b)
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


# ----- la relecture de sécurité ----------------------------------------------------------------------------

# Une machine qui répond toujours, et ne finit jamais : READDIR rend `MODE` (rien, « . » sans fin), READ rend zéro octet.
FAUX_SFTP = r"""
import struct, sys, time
i, o, mode = sys.stdin.buffer, sys.stdout.buffer, sys.argv[1]
u = lambda n: struct.pack(">I", n)
def dire(b): o.write(u(len(b)) + b); o.flush()
def lire():
    t = i.read(4)
    if len(t) < 4: sys.exit()
    return i.read(struct.unpack(">I", t)[0])
lire(); dire(b"\x02" + u(3))
while True:
    r = lire(); t, n = r[0], r[1:5]
    if t == 11 or t == 3: dire(b"\x66" + n + u(1) + b"h")
    elif t == 17: dire(b"\x69" + n + u(4) + u(0o100644))
    elif t == 5: dire(b"\x67" + n + (u(0) if mode == "vide" else u(1) + b"x"))
    elif t == 12:
        if mode == "lent": time.sleep(0.05)
        dire(b"\x68" + n + (u(0) if mode == "vide" else u(1) + u(1) + b"." + u(0) + u(0)))
    else: dire(b"\x65" + n + u(0) + u(0) * 2)
"""


@pytest.fixture
def faux_sftp(tmp_path):
    (tmp_path / "faux.py").write_text(FAUX_SFTP)
    ouverts = []

    def ouvrir(mode):
        ouverts.append(sftp.Sftp([sys.executable, "-I", str(tmp_path / "faux.py"), mode]))
        return fichiers.Labas(ouverts[-1])
    yield ouvrir
    for s in ouverts:
        s.fermer()


def test_une_machine_qui_ne_finit_jamais_ne_retient_rien(faux_sftp):
    debut = time.monotonic()
    with pytest.raises(sftp.SftpErreur, match="illisible"):
        faux_sftp("vide").lister("/x")
    with pytest.raises(sftp.SftpErreur, match="illisible"):
        faux_sftp("vide").lire("/x", 1000)
    assert faux_sftp("points").lister("/x") == ([], True)                       # « . » sans fin : un nombre de réponses, pas de noms retenus
    with pytest.raises(sftp.SftpErreur, match="trop_long"):
        faux_sftp("lent").lister("/x", sftp.Limite(0.4))
    with pytest.raises(sftp.SftpErreur, match="trop_long"):
        faux_sftp("octet").lire("/x", 10 ** 7, sftp.Limite(0.4))
    with pytest.raises(sftp.SftpErreur, match="annule"):
        faux_sftp("lent").lister("/x", sftp.Limite(60, lambda: time.monotonic() - debut > 0))
    assert time.monotonic() - debut < 8


def test_les_listes_abandonnees_rendent_leur_place(tmp_path, faux_sftp, monkeypatch):
    monkeypatch.setattr(Prise, "_admis", lambda *a: True)
    f = faux_sftp("lent")

    def commander(r, e):
        try:
            return {"ok": r["commande"] == "x" or bool(f.lister("/x", sftp.Limite(60, e.parti)))}
        except sftp.SftpErreur as x:
            return {"ok": False, "erreur": x.code}
    p = Prise(str(tmp_path / "p"), commander, None)
    p.ouvrir()
    for _ in range(16):
        with socket.socket(socket.AF_UNIX) as s:
            s.connect(p.chemin)
            s.sendall(b'{"commande":"fichiers"}\n')
            time.sleep(0.05)
    time.sleep(1.5)
    assert _appeler(p.chemin) == {"ok": True}
    p.fermer()


def test_une_commande_bavarde_est_coupee_pendant_la_lecture():
    debut = time.monotonic()
    rendu = releves.lancer([sys.executable, "-c", "import sys\nwhile True: sys.stdout.write('x' * 65536)"], 10)
    assert len(rendu) == releves.SORTIE_MAX and time.monotonic() - debut < 5
    assert releves.lancer([sys.executable, "-c", "import time; print('a', flush=True); time.sleep(30)"], 0.5) is None
    assert releves.lancer(["sh", "-c", "echo bon; exit 3"]) == "bon\n" and releves.lancer(["false"]) is None and releves.lancer(["/absent"]) is None


def test_un_fichier_envoye_n_est_pas_plus_ouvert_que_chez_soi(tmp_path):
    vus = []

    class Sftp:
        def creer(self, chemin, mode):
            vus.append(mode)
            return b"h"

        def ecrire(self, *a): pass

        def clore(self, p): pass
    for mode, voulu in ((0o600, 0o600), (0o640, 0o640), (0o755, 0o644), (0o400, 0o400)):
        f = tmp_path / f"f{mode:o}"
        f.write_text("x")
        f.chmod(mode)
        fichiers.envoyer(Sftp(), str(f), "/d", lambda *a: None)
        assert vus.pop() == voulu


def test_une_cle_montree_ne_sert_que_pour_son_adresse(tmp_path):
    ligne = "x ssh-ed25519 " + "A" * 68

    class R:
        stdout = ligne.encode()
    c = cles.Cles(str(tmp_path / "ssh/known_hosts"), str(tmp_path / "rien"), lancer=lambda *a, **k: R)
    avant = machines.une(BONNE)
    vue = c.relever(avant)
    apres = machines.une({**BONNE, "adresse": "ailleurs.exemple"})             # même nom, l'adresse a changé entre-temps
    assert c.accepter(apres, vue["empreinte"]) == "expire" and not (tmp_path / "ssh/known_hosts").exists()
    assert c.accepter(avant, vue["empreinte"]) is None
    assert (tmp_path / "ssh/known_hosts").read_text() == "serveur-1.exemple ssh-ed25519 " + "A" * 68 + "\n"


def test_ssh_sans_echappement_et_une_connexion_par_nom():
    a, b = machines.une(BONNE), machines.une({**BONNE, "nom": "serveur-2"})
    assert "EscapeChar=none" in machines.ssh_terminal(a, "/d", None) and "EscapeChar=none" in machines.ssh_partage(a, "/d", sftp=True)
    assert machines.prise_ssh("/d", a) != machines.prise_ssh("/d", b)
    # ssh ajoute 17 signes à ce chemin pendant qu'il le crée ; une prise Unix en tient 107.
    assert len(machines.prise_ssh("/run/user/4294967294/igor-poste", a)) + 17 <= 107


class _Annuaire:
    erreurs = ()

    def toutes(self):
        return {"serveur-1": machines.une(BONNE)}


class _Client:
    def __init__(self):
        self.la = True

    def __call__(self, o): pass

    def parti(self):
        return not self.la


def test_annuler_ferme_la_fenetre_du_choix(tmp_path, monkeypatch):
    monkeypatch.setenv("WAYLAND_DISPLAY", "w")
    (tmp_path / "faux-choix").write_text(f"#!/bin/sh\necho $$ > {tmp_path}/pid\nexec sleep 60\n")
    (tmp_path / "faux-choix").chmod(0o755)
    monkeypatch.setattr(poste, "CHOIX", [str(tmp_path / "faux-choix")])
    p = poste.Poste(_Annuaire(), str(tmp_path))
    p._onglets["serveur-1"] = poste.Onglet("serveur-1", p.machines["serveur-1"], "%1", "j")
    p._onglets["serveur-1"].lien = "ouverte"
    client, rendu = _Client(), []
    t = threading.Thread(target=lambda: rendu.append(p.commander({"commande": "envoyer", "nom": "serveur-1", "chemin": "/x"}, client)))
    t.start()
    for _ in range(100):
        if (tmp_path / "pid").exists() and (tmp_path / "pid").read_text().strip():
            break
        time.sleep(0.05)
    client.la = False
    t.join(3)
    assert rendu == [{"ok": False, "erreur": "annule"}]
    with pytest.raises(ProcessLookupError):
        os.kill(int((tmp_path / "pid").read_text()), 0)
    # Un fichier choisi, et une fenêtre fermée.
    monkeypatch.setattr(poste, "CHOIX", ["echo", "/a b/c"])
    assert poste._choisir(lambda: False) == "/a b/c"
    monkeypatch.setattr(poste, "CHOIX", ["sh", "-c", "sleep 0.7; exit 1"])
    assert poste._choisir(lambda: False) is None


def test_un_dossier_de_telechargement_impossible_se_dit(tmp_path):
    def refuse():
        raise PermissionError(13, "x")
    p = poste.Poste(_Annuaire(), str(tmp_path), telechargements=refuse)
    assert p.commander({"commande": "recevoir", "nom": "serveur-1", "chemin": "/x"}, _Client()) == {"ok": False, "erreur": "dossier_inaccessible"}

    class Sftp:
        def attributs(self, c):
            return {"mode": None, "taille": 1}
    with pytest.raises(sftp.SftpErreur, match="dossier_inaccessible"):
        fichiers.recevoir(Sftp(), "/x", str(tmp_path / "absent"), lambda *a: None)


# ----- la fenêtre Homelab (0.131) -----

def test_un_nom_se_fait_du_titre():
    assert [machines.nom_de(t, {"nas", "nas-2"}) for t in ("NAS", "Serveur d'été n°1", "Cœur", "local", "***", "x" * 60)] == ["nas-3", "serveur-d-ete-n1", "coeur", "local-2", "machine", "x" * 36]
    for t in ("NAS", "local", "é" * 50):
        assert machines.NOM.match(machines.nom_de(t, set()))


def test_les_nouveaux_champs_se_relisent_et_un_ancien_fichier_aussi(tmp_path):
    f = tmp_path / "poste/machines.json"
    a = Annuaire(None, str(f))
    m = {"titre": "Mon NAS", "adresse": "192.0.2.4", "utilisateur": "admin", "port": 22, "genre": "linux", "cle": "~/.ssh/id_x", "web": {"port": 5001, "https": False}, "igor": "h_0123456789"}
    assert a.ecrire(m).nom == "mon-nas"
    relue = Annuaire(None, str(f)).toutes()["mon-nas"]
    assert (relue.titre, relue.cle, relue.web, relue.igor) == ("Mon NAS", "~/.ssh/id_x", (5001, False), "h_0123456789")
    assert a.ecrire({**m, "titre": "Autre"}, "mon-nas").nom == "mon-nas"        # modifiée : elle garde son nom
    ancien = [{"nom": "vm-a", "adresse": "192.0.2.5", "utilisateur": "admin", "port": 22, "genre": "linux"}]
    f.write_text(json.dumps(ancien))
    assert list(Annuaire(None, str(f)).toutes()) == ["vm-a"]


def test_l_essai_a_les_gardes_du_terminal_et_ne_demande_rien():
    a = machines.ssh_essai(machines.une({**BONNE, "cle": "~/.ssh/id_x"}), essai.SONDE)
    for garde in machines.SURES + ("BatchMode=yes", "ControlMaster=no", "ControlPath=none", "IdentitiesOnly=yes"):
        assert garde in a and a[a.index(garde) - 1] == "-o"
    assert a[-3:] == ["--", "serveur-1.exemple", essai.SONDE] and "-t" not in a
    assert machines.ssh_essai(machines.une({**BONNE, "adresse": "2001:db8::4", "port": 2222}), "x")[-3:-1] == ["--", "2001:db8::4"]
    assert machines.une({**BONNE, "adresse": "2001:db8::4", "port": 2222}).hote_connu == "[2001:db8::4]:2222"


@pytest.mark.parametrize("code, dit, ici, cle, attendu", [
    (0, "", True, None, None), (255, 'Authenticated to x ([192.0.2.1]:22) using "publickey".', True, None, None),
    (255, "Offering public key: x\nServer accepts key: x\nPermission denied (publickey).", True, None, "cle_protegee"), (255, "Offering public key: x\nPermission denied", True, None, "cle_refusee"),
    (255, "Permission denied", False, None, "cle_absente"), (255, "Offering public key: agent\nPermission denied", False, None, "cle_refusee"), (255, "Offering public key: autre\nPermission denied", False, "~/.ssh/x", "cle_absente")])
def test_ce_que_ssh_dit_de_la_cle(code, dit, ici, cle, attendu):
    assert essai.juger_la_cle(machines.une({**BONNE, **({"cle": cle} if cle else {})}), code, dit, ici) == attendu


def test_la_sonde_lit_le_shell_et_ne_montre_rien_d_autre():
    assert essai._lire_la_sonde("bienvenue\nigor:/usr/bin/zsh\n/dossier/.zshrc\n") == ("zsh", {"bienvenue", ".zshrc"})
    assert essai._lire_la_sonde("") == ("", set())


def test_les_cles_ici_ne_lisent_que_les_moities_publiques(tmp_path):
    b64 = "A" * 68
    (tmp_path / "id_a.pub").write_text(f"ssh-ed25519 {b64} moi@ici")
    os.mkfifo(tmp_path / "id_a")       # l'ouvrir bloquerait l'essai
    (tmp_path / "seule.pub").write_text(f"ecdsa-sha2-nistp256 {b64}")                                  # sans moitié privée, et pas dans l'agent
    (tmp_path / "x y.pub").write_text(f"ssh-rsa {b64}")
    (tmp_path / "x y").write_text("")
    (tmp_path / "faux.pub").write_text("pas une clé")

    class R:
        returncode, stdout = 0, f"256 {cles.empreinte(b64)} moi (ED25519)\n".encode()
    assert cles.cles_ici(lambda *a, **k: R, str(tmp_path))["agent"] is True
    tenues = cles.cles_ici(lambda *a, **k: R, str(tmp_path))["cles"]
    assert tenues == [{"nom": "id_a", "chemin": "~/.ssh/id_a", "genre": "ed25519", "agent": True}, {"nom": "seule", "chemin": "~/.ssh/seule", "genre": "ecdsa", "agent": True}]
    R.returncode, R.stdout = 2, b""
    assert cles.cles_ici(lambda *a, **k: R, str(tmp_path)) == {"cles": [{"nom": "id_a", "chemin": "~/.ssh/id_a", "genre": "ed25519", "agent": False}], "agent": False}


def test_les_ports_publies_et_la_duree_de_marche():
    texte = ("web/running/0.0.0.0:8080->80/tcp, [::]:8080->80/tcp, 0.0.0.0:8443->443/tcp, 9000/tcp, 0.0.0.0:53->53/udp\n"
             "ici/running/127.0.0.1:5432->5432/tcp\nmort/exited/\nx;y/running/\n")
    assert releves.conteneurs(texte) == [{"nom": "ici", "marche": True, "ports": []}, {"nom": "mort", "marche": False, "ports": []}, {"nom": "web", "marche": True, "ports": [8080, 8443]}]
    assert releves.demarree("93784.52 1234.1\n", 0) == 93784 and releves.demarree("", 0) is None
    bsd = "1 2 3 4 90\n1000\n100\n100\n{ sec = 1700000000, usec = 5 } Tue Nov 14 22:13:20 2023\n"
    assert releves.demarree(bsd, 1700000100.5) == 100 and releves.freebsd(bsd) == ((10, 100), 20)
    assert releves.demarree(bsd, 5) is None


def _web(monkeypatch, tmp_path, commande, **champs):
    vus = []

    class P:
        def __init__(self, args, **k): vus.append(args)

        def wait(self, delai=None): return 0
    monkeypatch.setattr(poste.subprocess, "Popen", P)
    a = _Annuaire()
    a.toutes = lambda: {n: machines.une({**BONNE, "nom": n, **c}) for n, c in {"nas": {"web": {"port": 5001}}, "nu": {}, "six": {"adresse": "2001:db8::4", "web": {"port": 80, "https": False}}}.items()}
    return poste.Poste(a, str(tmp_path)).commander({"commande": "web", **champs}, _Client()), vus


@pytest.mark.parametrize("champs, attendu", [
    ({"nom": "nas"}, "https://serveur-1.exemple:5001/"), ({"nom": "nas", "port": 5001}, "https://serveur-1.exemple:5001/"), ({"nom": "nas", "port": 8080}, "http://serveur-1.exemple:8080/"), ({"nom": "nu", "port": 8443}, "https://serveur-1.exemple:8443/"),
    ({"nom": "six"}, "http://[2001:db8::4]:80/"), ({"nom": "nu"}, "sans_web"), ({"nom": "absente"}, "machine_inconnue"), ({"nom": "local", "port": 80}, "machine_inconnue"), ({"nom": "nas", "port": "80"}, "requete_invalide"), ({"nom": "nas", "port": 0}, "requete_invalide"),
    ({"nom": "nas", "url": "https://x"}, "requete_invalide")])
def test_le_navigateur_n_ouvre_qu_une_adresse_de_la_liste(monkeypatch, tmp_path, champs, attendu):
    rendu, vus = _web(monkeypatch, tmp_path, "web", **champs)
    assert (vus == [["xdg-open", attendu]] and rendu == {"ok": True}) if "://" in attendu else (vus == [] and rendu["erreur"] == attendu)


# ----- la relecture de sécurité de la 0.131 -----

def _poste_local(tmp_path, **k):
    p = poste.Poste(_Annuaire(), str(tmp_path), **k)
    p._onglets["local"] = poste.Onglet("local", None, "%0", "j")
    return p


def test_un_fichier_confidentiel_ne_se_montre_pas(tmp_path):
    p = _poste_local(tmp_path)
    (tmp_path / ".ssh").mkdir()
    # « entete » : assemblé ici, pour qu'aucun fichier du dépôt ne ressemble à une vraie clé.
    entete = "-----BEGIN OPENSSH PRIVATE" + " KEY-----\nFAUSSE\n"
    for nom, contenu in {".ssh/id_ed25519": "x", ".env": "A=1", "notes.txt": "début\n" + entete, "ordinaire.txt": "bonjour"}.items():
        (tmp_path / nom).write_text(contenu)
    (tmp_path / "photo.txt").symlink_to(tmp_path / ".env")
    voir = lambda nom: p.commander({"commande": "apercu", "nom": "local", "chemin": str(tmp_path / nom)}, _Client())  # noqa: E731
    for nom in (".ssh/id_ed25519", ".env", "notes.txt", "photo.txt"):
        assert voir(nom) == {"ok": False, "erreur": "confidentiel"}, nom
    assert p.commander({"commande": "apercu", "nom": "local", "chemin": "/proc/self/environ"}, _Client()) == {"ok": False, "erreur": "confidentiel"}
    assert voir("ordinaire.txt")["texte"] == "bonjour" and voir("absent")["erreur"] == "introuvable"

    class Labas(fichiers.Labas):             # à distance aussi : c'est le chemin réel qui compte
        def __init__(self): self.lus = []
        def reel(self, chemin): return "/srv/app/.env"
        def lire(self, *a): raise AssertionError("lu quand même")
    o = p._onglets["serveur-1"] = poste.Onglet("serveur-1", p.machines["serveur-1"], "%1", "j")
    o.lien = "ouverte"
    p._acces = lambda o: Labas()
    assert p.commander({"commande": "apercu", "nom": "serveur-1", "chemin": "/srv/lisez-moi"}, _Client()) == {"ok": False, "erreur": "confidentiel"}


@pytest.mark.parametrize("brut", [b"\x1b]7;file://[x\x07", "\x1b]133;D;²;igor=j\x07".encode(), b"\x1b]133;D;" + b"9" * 5000 + b";igor=j\x07"])
def test_une_sequence_piegee_ne_leve_rien(brut):
    s = suivi.Suivi("j")
    s.recevoir(b"\x1b]133;A;igor=j\x07" + brut)
    s.recevoir(b"\x1b]133;C;igor=j\x07")
    assert s.etat == "occupe"


def test_un_onglet_piege_ne_fait_pas_tomber_les_autres(tmp_path, capsys):
    p = _poste_local(tmp_path)
    o = p._onglets["local"]
    o.suivi.etat = "invite"
    o.suivi.recevoir = lambda brut: 1 / 0
    p._sortie("%0", b"x")
    assert o.suivi.etat == "inconnu" and "ZeroDivisionError" in capsys.readouterr().err
    o.suivi.etat = "invite"
    p._ecoute._chute()                       # tout ce qui s'est dit pendant la chute est perdu
    assert o.suivi.etat == "inconnu"


def test_l_ecoute_dit_sa_chute_et_repart(tmp_path):
    chutes, arret = [], threading.Event()

    class T:
        def _args(self, *mots): return ["sh", "-c", "echo '%output %1 x'; exit 0"]

    def sortie(case, brut): raise RuntimeError
    e = tmux.Ecoute(T(), sortie, lambda c: None, lambda: None, lambda: chutes.append(1) or (len(chutes) > 1 and arret.set()))
    f = threading.Thread(target=e.tourner, args=(arret,), daemon=True)
    f.start()
    f.join(6)
    assert len(chutes) == 2 and not f.is_alive() and not e.prete.is_set()


@pytest.mark.parametrize("faire", [
    lambda: releves.processeur("cpu " + "1" * 5000 + " 1 1 1 1"), lambda: releves.processeur("cpu  ² 1 1 1"), lambda: releves.memoire("MemTotal: " + "9" * 5000 + " kB\nMemAvailable: 1 kB"),
    lambda: releves.memoire("MemTotal: ٣ kB\nMemAvailable: 1 kB")])
def test_des_nombres_demesures_ne_sont_pas_des_mesures(faire):
    assert faire() is None


def test_des_nombres_demesures_d_un_freebsd():
    for x in ("²", "9" * 5000, "٣"):
        assert releves.freebsd(f"{x} 1 1 1 1\n1\n1\n1") == (None, None)


def test_une_machine_hostile_ne_tue_pas_les_releves(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(poste, "RELEVE_S", 0)
    p = _poste_local(tmp_path)
    o = p._onglets["serveur-1"] = poste.Onglet("serveur-1", p.machines["serveur-1"], "%1", "j")
    o.lien, p._actif, p._deux, p._suiveurs, vus = "ouverte", "serveur-1", "local", 1, []

    def un(o):
        vus.append(o.nom)
        if o.machine:
            raise ValueError("SECRET-DE-LA-MACHINE")
    p._relever_un = un
    f = threading.Thread(target=p._relever, daemon=True)
    f.start()
    for _ in range(60):
        if vus.count("serveur-1") > 1 and vus.count("local") > 1:
            break
        time.sleep(0.05)
    assert f.is_alive() and vus.count("serveur-1") > 1 and vus.count("local") > 1
    p._arret.set()
    f.join(3)
    dit = capsys.readouterr().err
    assert dit.count("ValueError") == 1 and "SECRET" not in dit


def test_tmux_mort_on_repart(tmp_path, monkeypatch):
    class T:
        neuves, mort = 0, True
        def cases(self):
            if self.mort: raise tmux.TmuxErreur("mort")
            return [dict(case="%7", mort="0", code="-", fenetre="@1", active="1", devant="1", nom="local", jeton="j")]
        def demarrer(self, *a): self.neuves += 1; self.mort = False; return "%7"
        def ensemble(self, *a): pass
        def marquer(self, *a): pass
        def montrer(self, *a): pass
        def relancer(self, *a): pass
        def fenetres(self): return 0
    t = T()
    p = _poste_local(tmp_path, tmux=t)
    o = p._onglets["serveur-1"] = poste.Onglet("serveur-1", p.machines["serveur-1"], "%1", "j")
    o.lien, p._actif, p._deux, p._ensemble = "ouverte", "serveur-1", "local", True
    monkeypatch.setattr(p, "_couper", lambda o: None)
    p._ecoute.prete.set()
    f = threading.Thread(target=p._veiller, daemon=True)
    p._a_ranger.set()
    f.start()
    for _ in range(120):
        if t.neuves and p._onglets.get("local") and p._onglets["local"].case == "%7" and p._actif == "local":
            break
        time.sleep(0.05)
    etat = p._dit()
    p._arret.set(); p._a_ranger.set(); f.join(3)
    assert t.neuves == 1 and [o["nom"] for o in etat["onglets"]] == ["local"] and (etat["actif"], etat["deux"], etat["ensemble"]) == ("local", None, False)


def test_la_prise_survit_a_un_accept_refuse(tmp_path, monkeypatch):
    monkeypatch.setattr(Prise, "_admis", lambda *a: True)
    p = Prise(str(tmp_path / "p"), lambda r, e: {"ok": True}, None)
    p.ouvrir()
    vrai = p._s

    class S:
        fois = 0
        def accept(self):
            S.fois += 1
            if S.fois < 3: raise OSError(24, "EMFILE")
            return vrai.accept()
        def shutdown(self, x): vrai.shutdown(x)
        def close(self): vrai.close()
    p._s = S()
    with socket.socket(socket.AF_UNIX) as s:       # l'accept en cours rend cette connexion ; les suivants échouent deux fois
        s.connect(p.chemin); s.sendall(b'{"commande":"x"}\n'); s.makefile().readline()
    assert _appeler(p.chemin) == {"ok": True} and S.fois >= 3
    fil = next(t for t in threading.enumerate() if t.name == "prise" and t._args == () and t._target == p._accepter)
    p.fermer()
    fil.join(2)
    assert not fil.is_alive()


def test_l_appelant_est_refuse_avant_d_etre_lu(tmp_path, monkeypatch):
    monkeypatch.setattr(Prise, "_admis", lambda *a: False)
    p = Prise(str(tmp_path / "p"), lambda r, e: {"ok": True}, None)
    p.ouvrir()
    with socket.socket(socket.AF_UNIX) as s:
        s.settimeout(2)
        s.connect(p.chemin)                        # rien n'est envoyé : le refus vient quand même
        assert json.loads(s.makefile().readline()) == {"ok": False, "erreur": "refuse"}
    p.fermer()


def test_un_seul_descripteur_et_pour_attacher_seulement(tmp_path, monkeypatch):
    monkeypatch.setattr(Prise, "_admis", lambda *a: True)
    recus, vrai, tenus = [], socket.recv_fds, []
    monkeypatch.setattr("igor_poste.prise.socket.recv_fds", lambda *a: (lambda r: tenus.extend(r[1]) or r)(vrai(*a)))
    p = Prise(str(tmp_path / "p"), lambda r, e: recus.append(e.fd) or {"ok": True}, None)
    p.ouvrir()
    a, b = os.pipe()
    for commande, n in (("attacher", 1), ("ecrire", 0)):
        tenus.clear()
        with socket.socket(socket.AF_UNIX) as s:
            s.connect(p.chemin)
            for i in range(5):
                socket.send_fds(s, [b" "], [a])
                time.sleep(0.02)
            s.sendall(b'{"commande":"%s"}\n' % commande.encode())
            assert s.makefile().readline() == '{"ok":true}\n' and s.recv(1) == b""
        time.sleep(0.05)
        assert (recus.pop() is not None) == bool(n) and len(tenus) == 5
        for fd in set(tenus):
            with pytest.raises(OSError):
                os.fstat(fd)
    os.close(a); os.close(b)
    p.fermer()


def test_une_erreur_imprevue_se_repond(tmp_path, monkeypatch, capsys):
    p = _poste_local(tmp_path)
    p._acces = lambda o: 1 / 0
    assert p.commander({"commande": "fichiers", "nom": "local"}, _Client()) == {"ok": False, "erreur": "erreur"}
    monkeypatch.setattr(Prise, "_admis", lambda *a: True)
    q = Prise(str(tmp_path / "p"), lambda r, e: 1 / 0, None)
    q.ouvrir()
    assert _appeler(q.chemin) == {"ok": False, "erreur": "erreur"}
    q.fermer()
    assert "ZeroDivisionError" in capsys.readouterr().err


def test_le_choix_impossible_n_est_pas_un_choix_annule(tmp_path, monkeypatch):
    monkeypatch.setenv("WAYLAND_DISPLAY", "w")
    p, lignes = _poste_local(tmp_path), []
    p._onglets["serveur-1"] = poste.Onglet("serveur-1", p.machines["serveur-1"], "%1", "j")

    class C(_Client):
        def __call__(self, o): lignes.append(o)

    def envoyer(*choix):
        monkeypatch.setattr(poste, "CHOIX", list(choix))
        return p.commander({"commande": "envoyer", "nom": "serveur-1", "chemin": "/x"}, C())["erreur"]
    assert envoyer("/absent/zenity") == "choix_impossible"
    assert envoyer("sh", "-c", "echo 'cannot open display' >&2; exit 1") == "choix_impossible"
    assert envoyer("sh", "-c", "sleep 0.7; echo 'Failed to open display' >&2; exit 1") == "choix_impossible"
    monkeypatch.setattr(poste, "ATTEND_S", 0.2)
    assert envoyer("sh", "-c", "sleep 0.9; echo 'Gtk-WARNING: x' >&2; exit 1") == "annule" and {"attend": True} in lignes
    monkeypatch.delenv("WAYLAND_DISPLAY"); monkeypatch.delenv("DISPLAY", raising=False)
    assert envoyer("echo", "/a") == "choix_impossible"        # aucun écran : rien n'est même lancé


def test_une_case_sans_machine_se_ferme_au_demarrage(tmp_path):
    faits = []

    class T:
        def cases(self): return [dict(case=c, mort="0", code="-", fenetre="@1", active="1", devant=d, nom=n, jeton="j") for c, d, n in (("%0", "0", "local"), ("%1", "1", "retiree"), ("%2", "0", "serveur-1"))]
        def demarrer(self, *a): return None
        def __getattr__(self, nom): return lambda *a: faits.append((nom, *a))
    p = poste.Poste(_Annuaire(), str(tmp_path), tmux=T())
    p._reprendre()
    assert set(p._onglets) == {"local", "serveur-1"} and p._actif == "local"
    assert ("fermer", "%1") in faits and faits[-1] == ("montrer", "%0")
    # Une liste illisible n'est pas une liste vide : rien ne se ferme.
    faits.clear()
    p = poste.Poste(_Annuaire(), str(tmp_path), tmux=T())
    p.annuaire.erreurs = ("nixos",)
    p._reprendre()
    assert not any(f[0] == "fermer" for f in faits) and faits[-1] == ("montrer", "%0")


def test_le_verrou_de_l_ecran_se_lit_dans_proc(tmp_path):
    for n, nom in (("12", "bash"), ("self", "hyprlock"), ("13", "hyprlock-autre")):
        (tmp_path / n).mkdir()
        (tmp_path / n / "comm").write_text(nom + "\n")
    (tmp_path / "14").mkdir()                       # un processus parti entre-temps
    assert poste.ecran_verrouille(str(tmp_path)) is False
    (tmp_path / "12/comm").write_text("hyprlock\n")
    assert poste.ecran_verrouille(str(tmp_path)) is True and poste.ecran_verrouille(str(tmp_path / "absent")) is True


def test_une_ipv6_a_une_seule_ecriture():
    for a in ("2001:DB8:0:0:0:0:0:4", "2001:db8::0004", "2001:db8::4"):
        assert machines.une({**BONNE, "adresse": a}).adresse == "2001:db8::4"
    for a in ("::::", "2001:db8", "1:2:3:4:5:6:7:8:9"):
        with pytest.raises(ListeFausse):
            machines.une({**BONNE, "adresse": a})


@pytest.mark.parametrize("dit, code", [("@ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @\nHost key verification failed.", "empreinte_changee"),
                                       ("No ED25519 host key is known for x and you have requested strict checking.\nHost key verification failed.", "empreinte_inconnue")])
def test_une_empreinte_non_verifiee_n_est_pas_une_empreinte_changee(monkeypatch, dit, code):
    class C:
        def connue(self, m): return True
        def relever(self, m, d): return {"genre": "ssh-ed25519", "empreinte": "SHA256:x"}
    monkeypatch.setattr(essai, "adresses", lambda *a: [(0, 0, 0, "", ("192.0.2.1", 22))])
    monkeypatch.setattr(essai, "banniere", lambda *a: "SSH-2.0-x")
    lignes = []
    assert essai.essayer(machines.une(BONNE), C(), lignes.append, lambda: False, courir=lambda *a: (255, "", dit)) is False
    assert [l for l in lignes if l["etat"] == "echec"] == [{"etape": "empreinte", "etat": "echec", "code": code, **({"genre": "ssh-ed25519", "empreinte": "SHA256:x"} if code == "empreinte_inconnue" else {})}]

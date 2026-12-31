"""« igor-suite » (ce qui reste à faire après l'installation) et « installer-igor.sh maj ».

La phrase du disque est essayée avec le VRAI cryptsetup, sur des fichiers LUKS2 de test, dans un vrai terminal (pty).
Le reste l'est avec de fausses commandes : rien n'est construit, aucun compte ni disque de cette machine n'est touché."""
import os
import pty
import re
import select
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[1]
SUITE = RACINE / "nixos" / "igor-suite.sh"
INSTALLER = RACINE / "nixos" / "installer-igor.sh"
avec_cryptsetup = pytest.mark.skipif(shutil.which("cryptsetup") is None, reason="cryptsetup absent : la phrase du disque n'est pas essayée")

WG = "[Interface]\r\nPrivateKey = CLE-DE-TEST\r\nAddress = 192.0.2.2/32\r\nDNS = 192.0.2.1\r\n\r\n[Peer]\r\nPublicKey = AUTRE-CLE-DE-TEST\r\nAllowedIPs = 0.0.0.0/0, ::/0\r\nEndpoint = 203.0.113.7:51820\r\n"


def igor_nix():
    """Le igor.nix que l'installateur écrit vraiment."""
    texte = re.search(r"igor\.nix\" <<FIN\n(.*?)\nFIN\n", INSTALLER.read_text(), re.S).group(1)
    return texte.replace("$compte", "camille").replace("$piece", "Bureau").replace("$liste_wifi", "") + "\n"


@pytest.fixture
def poste(tmp_path):
    d = tmp_path / "nixos"
    d.mkdir()
    (d / "igor.nix").write_text(igor_nix())
    (d / "configuration.nix").write_text("{ }\n")
    (d / "hardware-configuration.nix").write_text("{ }\n")
    (tmp_path / "amorce").write_text("demarrage-1\n")
    (tmp_path / "vconsole").write_text("KEYMAP=fr-latin9\n")
    (tmp_path / "maison").mkdir()
    b = tmp_path / "bin"
    b.mkdir()
    fausses = {
        "id": 'echo 0', "nixos-rebuild": f'echo "$@" >> {tmp_path}/appels; exit ${{RATE:-0}}', "nix": f'echo "nix $@" >> {tmp_path}/appels; exit ${{RATE_NIX:-0}}',
        "git": f'printf "%s\\trefs/heads/master\\n" {"a" * 40}',
        "passwd": f'echo "passwd $@" >> {tmp_path}/appels', "getent": f'echo "camille:x:1000:100::{tmp_path}/maison:/bin/sh"',
        "runuser": f'case "$4" in rm) shift 3; exec "$@" ;; esac; echo "runuser $@" >> {tmp_path}/appels', "lsblk": 'echo "$LSBLK"', "systemctl": "exit 0", "fprintd-list": "exit 0",
        "fprintd-enroll": f'echo "enroll $@" >> {tmp_path}/appels', "fprintd-verify": "exit 0", "fwupdmgr": "exit 0",
    }
    for nom, corps in fausses.items():
        (b / nom).write_text(f"#!/bin/sh\n{corps}\n")
        (b / nom).chmod(0o755)
    return tmp_path


def lancer(poste, script, *args, reponses=(), **env):
    """Joue « reponses » (motif attendu, texte tapé) dans un vrai terminal ; rend (code, tout ce qui s'est affiché)."""
    e = {**os.environ, "PATH": f"{poste}/bin:{os.environ['PATH']}", "IGOR_SUITE_DOSSIER": str(poste / "nixos"), "IGOR_SUITE_TUNNEL": str(poste / "igor/maison.conf"),
         "IGOR_SUITE_MEMOIRE": str(poste / "memoire"), "IGOR_SUITE_AMORCE": str(poste / "amorce"), "IGOR_SUITE_VCONSOLE": str(poste / "vconsole"),
         "IGOR_SUITE_PROFILS": str(poste / "profils"), "IGOR_SUITE_IMAGES": str(poste / "images"), "IGOR_DOSSIER": str(poste / "nixos"), **env}
    pid, fd = pty.fork()
    if pid == 0:
        os.execvpe("bash", ["bash", str(script), *args], e)
    vu, depuis, file, fin = "", 0, list(reponses), time.time() + 40
    while time.time() < fin:
        if select.select([fd], [], [], 0.2)[0]:
            try:
                morceau = os.read(fd, 4096)
            except OSError:
                break
            if not morceau:
                break
            vu += morceau.decode(errors="replace")
        elif file and re.search(file[0][0], vu[depuis:]):
            depuis = len(vu)
            os.write(fd, (file.pop(0)[1] + "\n").encode())
    else:
        os.kill(pid, 9)
        os.waitpid(pid, 0)
        pytest.fail(f"bloqué ; reste à répondre {file} ; affiché :\n{vu}")
    code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
    assert not file, f"jamais demandé : {file} ; affiché :\n{vu}"
    return code, vu


def appels(poste):
    f = poste / "appels"
    return f.read_text() if f.exists() else ""


# ----- la phrase du disque -----

VIEILLE, NEUVE = "vieille phrase", "phrase neuve é"


def volume(poste, nom, phrase=VIEILLE):
    f = poste / nom
    with f.open("wb") as h:
        h.truncate(20 * 1024 * 1024)
    subprocess.run(["cryptsetup", "luksFormat", "-q", "--type", "luks2", "--pbkdf", "pbkdf2", "--pbkdf-force-iterations", "1000", str(f), "-"], input=phrase.encode(), check=True)
    return f


def ouvre(f, phrase):
    return subprocess.run(["cryptsetup", "open", "--test-passphrase", str(f), "--key-file", "-"], input=phrase.encode(), capture_output=True).returncode == 0


@pytest.fixture
def deux(poste):
    a, b = volume(poste, "a.img"), volume(poste, "b.img")
    (poste / "nixos/hardware-configuration.nix").write_text(f'{{\n  boot.initrd.luks.devices."luks-a".device = "{a}";\n}}\n')
    (poste / "nixos/configuration.nix").write_text(f'{{\n  boot.initrd.luks.devices."luks-b".device = "{b}";\n}}\n')
    return poste, a, b


P = "Enter passphrase for"


@avec_cryptsetup
def test_la_phrase_s_ajoute_partout_puis_l_ancienne_se_retire_apres_un_redemarrage(deux):
    poste, a, b = deux
    ajout = [("existing|any", VIEILLE), ("new passphrase", NEUVE), ("Verify", NEUVE)]
    code, vu = lancer(poste, SUITE, "disque", reponses=[(r"passer \(p\)", "a"), *ajout, *ajout, (P, NEUVE), (P, NEUVE)])
    assert code == 0, vu
    assert all(ouvre(f, p) for f in (a, b) for p in (VIEILLE, NEUVE))
    # Tant que le portable n'a pas redémarré, l'ancienne ne se retire pas : rien n'est même demandé.
    code, vu = lancer(poste, SUITE, "disque")
    assert code == 0 and "qu'après ce redémarrage" in vu
    (poste / "amorce").write_text("demarrage-2\n")
    code, vu = lancer(poste, SUITE, "disque", reponses=[
        ("ce démarrage-ci", "oui"), (P, NEUVE), (P, VIEILLE), (P, NEUVE), (P, VIEILLE), ("tapez RETIRER", "RETIRER"), ("remaining passphrase|" + P, NEUVE), ("remaining passphrase|" + P, NEUVE)])
    assert code == 0, vu
    assert all(ouvre(f, NEUVE) and not ouvre(f, VIEILLE) for f in (a, b))
    assert NEUVE not in vu and VIEILLE not in vu
    assert not (poste / "memoire/phrase-verifiee").exists()


@avec_cryptsetup
def test_rien_n_est_retire_au_moindre_doute(deux):
    poste, a, b = deux
    subprocess.run(["bash", "-c", f"cryptsetup luksAddKey -q --pbkdf pbkdf2 --pbkdf-force-iterations 1000 --key-file <(printf %s \"$1\") {a} <(printf %s \"$2\")", "x", VIEILLE, NEUVE], check=True)  # sur le premier volume seulement
    (poste / "memoire").mkdir()
    (poste / "memoire/phrase-verifiee").write_text("demarrage-0\n")
    # Pas ouverte avec la nouvelle au démarrage : on s'arrête là.
    lancer(poste, SUITE, "disque", reponses=[("ce démarrage-ci", "non"), ("en choisir une autre", "non")])
    assert (poste / "memoire/phrase-verifiee").exists()
    # La nouvelle n'ouvre pas le second volume : rien n'est retiré du premier non plus.
    code, vu = lancer(poste, SUITE, "disque", reponses=[("ce démarrage-ci", "oui"), (P, NEUVE), (P, VIEILLE), (P, NEUVE), (P, NEUVE), (P, NEUVE)])
    assert code != 0 and "je ne retire rien" in vu
    # Elle est alors à ajouter : on ne reste pas coincé. (Le témoin est remis ici pour la suite.)
    assert not (poste / "memoire/phrase-verifiee").exists()
    (poste / "memoire/phrase-verifiee").write_text("demarrage-0\n")
    # Deux fois la même phrase.
    code, vu = lancer(poste, SUITE, "disque", reponses=[("ce démarrage-ci", "oui"), (P, NEUVE), (P, NEUVE)])
    assert code != 0 and "la même phrase" in vu
    assert ouvre(a, VIEILLE) and ouvre(a, NEUVE) and ouvre(b, VIEILLE)


@avec_cryptsetup
def test_refusee_au_demarrage_on_peut_en_choisir_une_autre(deux):
    poste, a, b = deux
    (poste / "memoire").mkdir()
    (poste / "memoire/phrase-verifiee").write_text("demarrage-0\n")
    lancer(poste, SUITE, "disque", reponses=[("ce démarrage-ci", "non"), ("en choisir une autre", "oui")])
    code, vu = lancer(poste, SUITE, "disque", reponses=[(r"passer \(p\)", "p")])
    assert code == 0 and ouvre(a, VIEILLE) and ouvre(b, VIEILLE)


@avec_cryptsetup
def test_phrases_interverties_sur_un_volume_et_anciennes_versions_signalees(deux):
    poste, a, b = deux
    for f in (a, b):
        subprocess.run(["bash", "-c", f"cryptsetup luksAddKey -q --pbkdf pbkdf2 --pbkdf-force-iterations 1000 --key-file <(printf %s \"$1\") {f} <(printf %s \"$2\")", "x", VIEILLE, NEUVE], check=True)
    (poste / "memoire").mkdir()
    (poste / "memoire/phrase-verifiee").write_text("demarrage-0\n")
    code, vu = lancer(poste, SUITE, "disque", reponses=[("ce démarrage-ci", "oui"), (P, NEUVE), (P, VIEILLE), (P, VIEILLE), (P, NEUVE), ("certain de l'ordre", "non")])
    assert code != 0 and "interverties" in vu
    (poste / "profils/system-1-link/etc").mkdir(parents=True)
    (poste / "profils/system-1-link/etc/vconsole.conf").write_text("KEYMAP=fr\n")
    code, vu = lancer(poste, SUITE, "disque", reponses=[("ce démarrage-ci", "oui"), (P, NEUVE), (P, VIEILLE), (P, NEUVE), (P, VIEILLE), ("tapez RETIRER", "")])
    assert "1 version(s) du système" in vu and "Rien n'est retiré" in vu
    assert all(ouvre(f, p) for f in (a, b) for p in (VIEILLE, NEUVE))


@avec_cryptsetup
def test_une_phrase_deja_ajoutee_a_un_seul_volume_est_signalee(deux):
    poste, a, b = deux
    subprocess.run(["bash", "-c", f"cryptsetup luksAddKey -q --pbkdf pbkdf2 --pbkdf-force-iterations 1000 --key-file <(printf %s \"$1\") {a} <(printf %s \"$2\")", "x", VIEILLE, NEUVE], check=True)
    code, vu = lancer(poste, SUITE, "disque", reponses=[(r"passer \(p\)", "v"), (P, NEUVE), (P, NEUVE), (P, NEUVE), (P, NEUVE)])
    assert code != 0 and "n'ouvre pas ce volume" in vu
    assert not (poste / "memoire/phrase-verifiee").exists()


def test_l_ancienne_carte_de_clavier_est_signalee_avant_de_choisir_une_phrase(poste):
    (poste / "vconsole").write_text("KEYMAP=fr\n")
    code, vu = lancer(poste, SUITE, "motdepasse", reponses=[("lettres sans accent", "")])
    assert code == 0 and "installer-igor.sh maj" in vu and "passwd" not in appels(poste)


# ----- le tunnel -----

def test_le_tunnel_se_depose_se_complete_et_s_allume_sans_montrer_la_cle(poste):
    origine = poste / "portable.conf"
    origine.write_bytes(WG.encode())
    code, vu = lancer(poste, SUITE, "tunnel", reponses=[("Où est ce fichier", str(origine)), ("Effacer l'original", "oui"), ("coupe-circuit \\?", "")])
    conf = poste / "igor/maison.conf"
    assert code == 0, vu
    assert "CLE-DE-TEST" not in vu
    assert conf.stat().st_mode & 0o777 == 0o600 and not origine.exists()
    texte = conf.read_text()
    assert "\r" not in texte and "[Interface]\nFwMark = 51820\n" in texte and "[Peer]\nPersistentKeepalive = 25\n" in texte
    nix = (poste / "nixos/igor.nix").read_text()
    assert nix.replace("enable = true;\n    fichier", "enable = false;\n    fichier") == igor_nix()  # une seule ligne a changé
    assert "boot --flake" in appels(poste)


def test_une_construction_ratee_remet_igor_nix_comme_avant(poste):
    (poste / "igor").mkdir()
    (poste / "igor/maison.conf").write_text(WG.replace("\r", "").replace("[Interface]", "[Interface]\nFwMark = 51820") + "PersistentKeepalive = 25\n")
    code, vu = lancer(poste, SUITE, "tunnel", reponses=[("Le remplacer", ""), ("coupe-circuit \\?", "oui")], RATE="1")
    assert code != 0 and "revenu comme avant" in vu
    assert (poste / "nixos/igor.nix").read_text() == igor_nix()
    assert not list((poste / "nixos").glob(".igor.nix.*"))


@pytest.mark.parametrize("ligne", ["PostUp = touch /tmp/x", "Po\0stUp = touch /tmp/x", "  postdown=x", "Endpoint = maison.example:51820"])
def test_un_fichier_douteux_n_allume_rien(poste, ligne):
    (poste / "igor").mkdir()
    base = WG.replace("\r", "").replace("[Interface]", "[Interface]\nFwMark = 51820") + "PersistentKeepalive = 25\n"
    (poste / "igor/maison.conf").write_text(base.replace("Endpoint = 203.0.113.7:51820", ligne) if ligne.startswith("End") else base.replace("DNS", ligne + "\nDNS"))
    code, vu = lancer(poste, SUITE, "tunnel", reponses=[("Le remplacer", "")])
    assert code != 0 and appels(poste) == "" and (poste / "nixos/igor.nix").read_text() == igor_nix()


def test_le_dossier_du_tunnel_reste_lisible_de_la_session(poste):
    """/etc/igor porte aussi la configuration de Hyprland et du verrouillage."""
    (poste / "igor").mkdir(mode=0o755)
    (poste / "igor").chmod(0o755)
    (poste / "p.conf").write_text(WG)
    lancer(poste, SUITE, "tunnel", reponses=[("Où est ce fichier", str(poste / "p.conf")), ("Effacer l'original", ""), ("coupe-circuit \\?", "non")])
    assert (poste / "igor").stat().st_mode & 0o777 == 0o755 and (poste / "p.conf").exists()


def test_le_fichier_en_place_ne_se_perd_pas(poste):
    (poste / "igor").mkdir()
    conf = poste / "igor/maison.conf"
    bon = WG.replace("\r", "").replace("[Interface]", "[Interface]\nFwMark = 51820").replace("[Peer]", "[Peer]\nPersistentKeepalive = 25")
    conf.write_text(bon)
    # Donné comme origine : rien n'est copié, ni proposé à l'effacement.
    code, _ = lancer(poste, SUITE, "tunnel", reponses=[("Le remplacer", "oui"), ("Où est ce fichier", str(conf)), ("coupe-circuit \\?", "non")])
    assert code == 0 and conf.read_text() == bon
    # Un mauvais fichier ne le remplace pas, et n'est pas proposé à l'effacement.
    (poste / "faux.conf").write_text("bonjour\n")
    code, vu = lancer(poste, SUITE, "tunnel", reponses=[("Le remplacer", "oui"), ("Où est ce fichier", str(poste / "faux.conf"))])
    assert "rien n'a changé" in vu and conf.read_text() == bon and (poste / "faux.conf").exists()
    # Un bon le remplace, l'ancien est gardé.
    (poste / "neuf.conf").write_text(WG.replace("192.0.2.2", "192.0.2.3"))
    lancer(poste, SUITE, "tunnel", reponses=[("Le remplacer", "oui"), ("Où est ce fichier", str(poste / "neuf.conf")), ("Effacer", ""), ("coupe-circuit \\?", "non")])
    assert "192.0.2.3" in conf.read_text() and (poste / "igor/maison.conf.avant").read_text() == bon


# ----- les modules, l'appairage, le parcours entier -----

def test_les_modules_choisis_s_allument_et_eux_seuls(poste):
    code, vu = lancer(poste, SUITE, "modules", reponses=[("igor-maj", "oui"), ("USBGuard, un appareil", "non")])
    assert code == 0, vu
    code, vu = lancer(poste, SUITE, "vm", reponses=[("banque", "oui"), ("machine jetable", ""), ("que l.on garde", "")])
    assert code == 0 and "Whonix ne sort que par le tunnel" in vu
    attendu = igor_nix().replace("miseAJour.enable = false;", "miseAJour.enable = true;").replace("navigateurIsole.enable = false;", "navigateurIsole.enable = true;")
    assert (poste / "nixos/igor.nix").read_text() == attendu


def test_l_appairage_se_fait_sous_le_compte_jamais_en_root(poste):
    code, vu = lancer(poste, SUITE, "appairer", reponses=[("sous les yeux", "oui")])
    assert code == 0, vu
    assert f"runuser -u camille -- env -u XDG_CONFIG_HOME HOME={poste}/maison igor-bureau appairer" in appels(poste)


def test_flatpak_s_ajoute_a_un_igor_nix_plus_ancien_que_lui(poste):
    f = poste / "nixos/igor.nix"
    f.write_text("".join(l for l in igor_nix().splitlines(True) if "applications.flatpak" not in l))
    code, vu = lancer(poste, SUITE, "applis", reponses=[("Bazaar \\?", "oui")])
    assert code == 0, vu
    assert "  igor.bureau = {\n    applications.flatpak = true;\n" in f.read_text() and "boot --flake" in appels(poste)


def test_un_bloc_complique_ne_recoit_pas_de_reglage_en_double(poste):
    f = poste / "nixos/igor.nix"
    avant = "".join(l for l in igor_nix().splitlines(True) if "applications." not in l).replace("igor.bureau = {\n", "igor.bureau = {\n    applications = {\n      distrobox = true;\n    };\n")
    f.write_text(avant)
    code, vu = lancer(poste, SUITE, "applis", reponses=[("Bazaar \\?", "oui")])
    assert code != 0 and "écrivez vous-même" in vu and f.read_text() == avant


def test_une_inscription_ratee_se_refait_avant_tout(poste):
    (poste / "bin/nixos-rebuild").write_text(f'#!/bin/sh\necho "$@" >> {poste}/appels\n[ "$1" = build ] || [ -e {poste}/repare ]\n')
    code, vu = lancer(poste, SUITE, "modules", reponses=[("igor-maj", "oui"), ("USBGuard, un appareil", "non")])
    assert code != 0 and "NE REDÉMARREZ PAS" in vu
    assert "pas encore en service" in lancer(poste, SUITE, "etat")[1]
    code, vu = lancer(poste, SUITE, "tunnel")
    assert code != 0 and "Le tunnel de la maison" not in vu
    (poste / "repare").touch()
    code, vu = lancer(poste, SUITE, "tunnel", reponses=[("Où est ce fichier", "")])
    assert code == 0 and "Construit" in vu and not (poste / "memoire/a-inscrire").exists()


def test_flathub_puis_flatseal(poste):
    (poste / "bin/flatpak").write_text(f"""#!/bin/sh
echo "flatpak $@" >> {poste}/appels
case "$1" in remotes) [ -e {poste}/remote ] && echo flathub; exit 0 ;; remote-add) touch {poste}/remote ;; info) exit 1 ;; esac
""")
    (poste / "bin/flatpak").chmod(0o755)
    code, vu = lancer(poste, SUITE, "applis", reponses=[("Ajouter Flathub", ""), ("Flatseal, qui", "")])
    assert code == 0, vu
    assert "remote-add --system --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo" in appels(poste)
    assert "install --system --assumeyes flathub com.github.tchx84.Flatseal" in appels(poste)


avec_gpg = pytest.mark.skipif(os.geteuid() != 0 or not all(map(shutil.which, ("gpg", "setpriv", "xz"))), reason="root, gpg, setpriv ou xz absent")


@avec_gpg
def test_whonix_ne_s_installe_qu_avec_la_signature_de_la_cle_donnee():
    # Hors du dossier de pytest, que le compte sans droits ne peut pas traverser.
    base = Path(tempfile.mkdtemp(dir="/var/tmp"))
    base.chmod(0o755)
    try:
        (base / "bin").mkdir()
        (base / "bin/igor-whonix-installer").write_text(f'#!/bin/sh\necho "$1 $(cat "$2")" >> {base}/installe\n')
        (base / "bin/igor-whonix-installer").chmod(0o755)
        (base / "Whonix-Gateway-X.qcow2").write_text("G")
        (base / "Whonix-Workstation-X.qcow2").write_text("W")
        subprocess.run(["tar", "-cJf", "a.xz", "Whonix-Gateway-X.qcow2", "Whonix-Workstation-X.qcow2"], cwd=base, check=True)
        (base / "g").mkdir(mode=0o700)
        g = lambda *a: subprocess.run(["gpg", "--homedir", str(base / "g"), "--batch", "--quiet", "--pinentry-mode", "loopback", "--passphrase", "", *a], check=True, capture_output=True, text=True).stdout
        g("--quick-gen-key", "essai@example.org", "default", "default", "never")
        fpr = re.search(r"fpr:+([0-9A-F]{40}):", g("--with-colons", "--fingerprint", "essai@example.org")).group(1)
        (base / "cle").write_text(g("--armor", "--export", "essai@example.org"))
        g("--armor", "--detach-sign", "-o", str(base / "a.asc"), str(base / "a.xz"))
        script = RACINE / "nixos/igor-suite-whonix.sh"

        def essai(empreinte, *suite):
            return lancer(base, script, reponses=[("est l'archive", str(base / "a.xz")), ("sa signature", str(base / "a.asc")), ("est la clé", str(base / "cle")), ("L'empreinte", empreinte), *suite])

        assert essai("1234")[0] != 0
        code, vu = essai("A" * 40)
        assert code != 0 and "n'a pas l'empreinte" in vu
        code, vu = essai(" ".join(fpr[i:i + 4] for i in range(0, 40, 4)).lower(), ("bonne version", "non"))
        assert code == 0 and not (base / "installe").exists()
        code, vu = essai(fpr, ("bonne version", "oui"))
        assert code == 0, vu
        assert (base / "installe").read_text() == "passerelle G\nposte W\n"
        (base / "installe").unlink()
        # Interrompu à mi-chemin : l'image déjà en place est gardée, l'autre est installée.
        (base / "images").mkdir()
        (base / "images/passerelle.qcow2").write_text("G")
        code, vu = essai(fpr, ("bonne version", "oui"))
        assert code == 0 and (base / "installe").read_text() == "poste W\n"
        (base / "installe").unlink()
        # La même clé, révoquée : gpg dit encore « valable », pas nous.
        bonne = (base / "cle").read_text()
        rev = (base / f"g/openpgp-revocs.d/{fpr}.rev").read_text().replace(":-----BEGIN", "-----BEGIN")
        (base / "rev").write_text(rev)
        g("--import", str(base / "rev"))
        (base / "cle").write_text(g("--armor", "--export", "essai@example.org"))
        code, vu = essai(fpr)
        assert code != 0 and "révoquée" in vu and not (base / "installe").exists()
        (base / "cle").write_text(bonne)
        with (base / "a.xz").open("ab") as h:
            h.write(b"x")
        code, vu = essai(fpr)
        assert code != 0 and "SIGNATURE REFUSÉE" in vu and not (base / "installe").exists()
        assert not list((base / "memoire").glob("whonix.*"))
    finally:
        subprocess.run(["gpgconf", "--homedir", str(base / "g"), "--kill", "all"], capture_output=True)
        shutil.rmtree(base)


def test_tout_passer_ne_change_rien(poste):
    code, vu = lancer(poste, SUITE, reponses=[("de « camille »", ""), ("root", ""), ("doigt maintenant", "non"), ("Où est ce fichier", ""), ("sous les yeux", ""), *([("Ajouter Flathub", "non")] if shutil.which("flatpak") else []),
                                              ("igor-maj", ""), ("USBGuard, un appareil", ""), ("banque", ""), ("machine jetable", ""), ("que l.on garde", ""), ("BIOS et du lecteur", "")])
    assert code == 0, vu
    assert "Ce qui reste à la main" in vu and appels(poste) == "" and (poste / "nixos/igor.nix").read_text() == igor_nix()


@avec_cryptsetup
def test_la_cle_fido_ajoute_son_bloc_avec_tous_les_volumes(deux):
    poste, _, _ = deux
    code, vu = lancer(poste, SUITE, "cle", reponses=[("Préparer le démarrage", "oui")])
    nix = (poste / "nixos/igor.nix").read_text()
    assert code == 0, vu
    assert 'disque = "luks-a";' in nix and 'autresDisques = [ "luks-b" ];' in nix and nix.rstrip().endswith("  };\n}")
    if shutil.which("nix-instantiate"):
        subprocess.run(["nix-instantiate", "--parse", str(poste / "nixos/igor.nix")], check=True, capture_output=True)


def test_ni_le_service_ni_la_surcouche_ne_connaissent_igor_suite():
    for d in ("igor_bureau", "surcouche", "fenetre"):
        for f in (RACINE / d).rglob("*"):
            if f.suffix in (".py", ".qml", ".js"):
                assert "igor-suite" not in f.read_text(), f


# ----- installer-igor.sh maj -----

ANCIEN = '{\n  inputs.igor.url = "github:Blend0963/Igor?dir=bureau&ref=claude/igor-pages-fenetre";\n}\n'


def ancien(poste):
    (poste / "nixos/flake.nix").write_text(ANCIEN)
    vieux = igor_nix().replace('lib.mkForce "fr-latin9"', 'lib.mkDefault "fr"')
    (poste / "nixos/igor.nix").write_text(vieux)
    return vieux


def test_maj_corrige_le_clavier_et_suit_la_version_publiee(poste):
    ancien(poste)
    code, vu = lancer(poste, INSTALLER, "maj")
    assert code == 0, vu
    assert (poste / "nixos/igor.nix").read_text() == igor_nix()
    assert 'igor.url = "github:Blend0963/Igor?dir=bureau";' in (poste / "nixos/flake.nix").read_text()
    assert "nix flake update igor" in appels(poste) and "switch --flake" in appels(poste)
    assert f"--override-input igor github:Blend0963/Igor/{'a' * 40}?dir=bureau" in appels(poste)


def test_maj_sans_reponse_de_git_laisse_nix_demander(poste):
    ancien(poste)
    (poste / "bin/git").write_text("#!/bin/sh\nexit 128\n")
    code, vu = lancer(poste, INSTALLER, "maj")
    assert code == 0 and "nix flake update igor" in appels(poste) and "--override-input" not in appels(poste), vu


@pytest.mark.parametrize("rate", [{"RATE": "1"}, {"RATE_NIX": "1"}])
def test_maj_ratee_remet_tout_comme_avant(poste, rate):
    vieux = ancien(poste)
    code, vu = lancer(poste, INSTALLER, "maj", **rate)
    assert code != 0 and "revenu comme avant" in vu
    assert (poste / "nixos/igor.nix").read_text() == vieux and (poste / "nixos/flake.nix").read_text() == ANCIEN


def test_maj_interrompue_remet_tout_comme_avant(poste):
    vieux = ancien(poste)
    (poste / "bin/nix").write_text(f"#!/bin/sh\ntouch {poste}/nixos/flake.lock\nkill -INT 0\nsleep 5\n")
    code, _ = lancer(poste, INSTALLER, "maj")
    assert code != 0
    assert (poste / "nixos/igor.nix").read_text() == vieux and (poste / "nixos/flake.nix").read_text() == ANCIEN
    assert not (poste / "nixos/flake.lock").exists()


def test_maj_construite_mais_mal_mise_en_service_ne_pretend_pas_n_avoir_rien_change(poste):
    ancien(poste)
    (poste / "bin/nixos-rebuild").write_text('#!/bin/sh\n[ "$1" = build ]\n')
    code, vu = lancer(poste, INSTALLER, "maj")
    assert code != 0 and "mise en service a échoué" in vu and "rien n'a changé" not in vu
    assert "fr-latin9" in (poste / "nixos/igor.nix").read_text()

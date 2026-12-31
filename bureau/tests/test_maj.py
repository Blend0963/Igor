"""La mise à jour assistée (« igor-maj ») : le relevé quotidien, la notification, et la mise à jour à blanc.

Les garde-fous : ni le service ni le site ne lancent « igor-maj » (pas de commande de prise, pas d'ordre, pas d'appel
dans le paquet) ; le service ne fait que LIRE le relevé ; la surcouche ne lance qu'une commande fixe, sans argument.

La commande est essayée À BLANC : de fausses commandes nix, nixos-rebuild, sudo, nvd, git et notify-send sont mises
devant les vraies. Rien n'est construit, rien n'est installé, aucun réseau n'est joint."""
import ast
import json
import os
import pty
import re
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from igor_bureau import ordres
from igor_bureau.capteurs import Releve, Releveur
from igor_bureau.config import Reglages
from igor_bureau.etat import CHEMIN_MISE_A_JOUR, CHEMIN_VERROU, FichierEtat, contenu_fichier, corps_etat, lire_mise_a_jour
from igor_bureau.service import Bureau

RACINE = Path(__file__).resolve().parents[1]
SCRIPT = RACINE / "nixos" / "igor-maj.sh"
PAQUET = {p.name: p.read_text() for p in (RACINE / "igor_bureau").glob("*.py")}
SURCOUCHE = {str(p.relative_to(RACINE)): p.read_text() for p in (RACINE / "surcouche").rglob("*") if p.suffix in (".qml", ".js")}
sans_outils = pytest.mark.skipif(shutil.which("bash") is None or shutil.which("jq") is None, reason="bash ou jq absent : igor-maj non essayé")

A, B, C = "a" * 40, "b" * 40, "c" * 40


# ----- le service : il lit, et rien d'autre -----

def bureau(tmp_path, maj):
    t = 1000.0
    return Bureau(FauxSite(), Releveur(FauxCapteurs(), horloge=lambda: t, periodes={}), Reglages(wifi_maison=("maison",), piece="bureau"),
                  FichierEtat(tmp_path / "etat.json"), FaussesActions(), log=Journal(), horloge=lambda: t, hors_tunnel=lambda: False, mise_a_jour=maj)


def test_le_releve_se_lit_dans_un_fichier_du_systeme_et_ne_garde_que_des_formes_sures(tmp_path):
    assert CHEMIN_MISE_A_JOUR == "/var/lib/igor-maj/etat.json"
    f = tmp_path / "etat.json"
    assert lire_mise_a_jour(f) is None
    f.write_text(json.dumps({"version": 1, "verifie": 1_700_000_000, "depuis": 1_699_740_800, "entrees": ["igor", "nixpkgs"], "verrou": "x"}))
    assert lire_mise_a_jour(f) == {"verifie": 1_700_000_000_000, "depuis": 1_699_740_800_000, "entrees": ["igor", "nixpkgs"], "nonSuivies": 0}
    f.write_text(json.dumps({"version": 1, "verifie": 1_700_000_000, "depuis": None, "entrees": []}))
    assert lire_mise_a_jour(f) == {"verifie": 1_700_000_000_000, "depuis": None, "entrees": [], "nonSuivies": 0}
    # Des entrées que le relevé n'a pas su vérifier : leur nombre passe (borné), pour ne pas dire « à jour ».
    f.write_text(json.dumps({"version": 1, "verifie": 1_700_000_000, "depuis": None, "entrees": [], "nonSuivies": 2}))
    assert lire_mise_a_jour(f)["nonSuivies"] == 2
    f.write_text(json.dumps({"version": 1, "verifie": 1_700_000_000, "depuis": None, "entrees": [], "nonSuivies": "<b>"}))
    assert lire_mise_a_jour(f)["nonSuivies"] == 0
    # Un nom que le service ne montre pas n'efface pas l'annonce : « depuis » reste.
    f.write_text(json.dumps({"version": 1, "verifie": 1_700_000_000, "depuis": 1_699_740_800, "entrees": ["x" * 41]}))
    assert lire_mise_a_jour(f) == {"verifie": 1_700_000_000_000, "depuis": 1_699_740_800_000, "entrees": [], "nonSuivies": 0}
    # Pas encore vérifié (ou relevé périmé par un verrou qui a changé).
    f.write_text(json.dumps({"version": 1, "verifie": None, "depuis": None, "entrees": []}))
    assert lire_mise_a_jour(f) == {"verifie": None, "depuis": None, "entrees": [], "nonSuivies": 0}
    # Des noms étranges, trop nombreux, ou un « depuis » sans entrée : rien d'inventé.
    f.write_text(json.dumps({"version": 1, "verifie": True, "depuis": 5, "entrees": ["ok", "<b>non</b>", 3, "x" * 80, "$(rm)"] + ["n"] * 30}))
    lu = lire_mise_a_jour(f)
    assert lu["verifie"] is None and lu["entrees"][0] == "ok" and len(lu["entrees"]) == 9 and set(lu["entrees"][1:]) == {"n"}
    f.write_text(json.dumps({"version": 1, "verifie": 10, "depuis": 5, "entrees": []}))
    assert lire_mise_a_jour(f)["depuis"] is None
    for mauvais in ("", "pas du json", "[]", json.dumps({"version": 2, "verifie": 1}), "x" * 20_000):
        f.write_text(mauvais)
        assert lire_mise_a_jour(f) is None, mauvais[:20]
    # Un lien ou un dossier à la place du fichier : rien.
    (tmp_path / "vrai.json").write_text(json.dumps({"version": 1, "verifie": 1, "depuis": None, "entrees": []}))
    (tmp_path / "lien").symlink_to(tmp_path / "vrai.json")
    assert lire_mise_a_jour(tmp_path / "lien") is None
    (tmp_path / "dossier").mkdir()
    assert lire_mise_a_jour(tmp_path / "dossier") is None
    # Un tube à la place du fichier : la lecture n'attend pas (le service ne se fige pas).
    os.mkfifo(tmp_path / "tube")
    assert lire_mise_a_jour(tmp_path / "tube") is None


def test_un_releve_d_un_autre_verrou_n_annonce_plus_rien(tmp_path):
    """Une mise à jour faite sans que le relevé ait été refait (pendant la pause du tunnel, hors ligne) : le volet
    ne doit plus annoncer de mises à jour, ni dire « à jour »."""
    assert CHEMIN_VERROU == "/etc/nixos/flake.lock"
    import hashlib
    verrou_ = tmp_path / "flake.lock"
    verrou_.write_text("ancien verrou\n")
    f = tmp_path / "etat.json"
    f.write_text(json.dumps({"version": 1, "verifie": 1_700_000_000, "depuis": 1_699_740_800, "entrees": ["igor"], "nonSuivies": 0,
                             "verrou": hashlib.sha256(verrou_.read_bytes()).hexdigest()}))
    assert lire_mise_a_jour(f, verrou_)["depuis"] == 1_699_740_800_000
    verrou_.write_text("nouveau verrou\n")
    assert lire_mise_a_jour(f, verrou_) == {"verifie": None, "depuis": None, "entrees": [], "nonSuivies": 0}
    # Verrou illisible (ailleurs que sur le portable) : le relevé est rendu tel quel.
    assert lire_mise_a_jour(f, tmp_path / "absent")["depuis"] == 1_699_740_800_000
    # Le verrou n'est que lu.
    corps = PAQUET["etat.py"].split("def _lire_borne", 1)[1].split("\ndef contenu_fichier", 1)[0]
    assert "O_RDONLY" in corps and "O_NOFOLLOW" in corps and "O_NONBLOCK" in corps
    assert "O_WRONLY" not in corps and "O_RDWR" not in corps and "O_CREAT" not in corps and "unlink" not in corps


def test_le_fichier_d_etat_porte_le_releve_et_rien_ne_part_au_site(tmp_path):
    vide = Releve(None, None, None, None, None)
    assert contenu_fichier(vide, Reglages(), "relie", {}, None, T)["miseAJour"] is None
    releve = {"verifie": 1_700_000_000_000, "depuis": 1_699_740_800_000, "entrees": ["igor"]}
    for maj in (None, releve):
        b = bureau(tmp_path, lambda: maj)
        b.tic()
        assert json.loads((tmp_path / "etat.json").read_text())["miseAJour"] == maj
        assert b.commander({"commande": "etat"}, lambda o: None)["etat"]["miseAJour"] == maj
        envoye = json.dumps(b._site.etats)
        assert "miseAJour" not in envoye and "verifie" not in envoye and "igor-maj" not in envoye
    assert "miseAJour" not in (corps_etat(Releve("actif", None, None, None, None), Reglages()) or {})


def test_une_lecture_qui_echoue_ne_fait_pas_tomber_le_service(tmp_path):
    def casse():
        raise OSError("illisible")
    b = bureau(tmp_path, casse)
    b.tic()
    assert json.loads((tmp_path / "etat.json").read_text())["miseAJour"] is None


def test_aucune_commande_de_la_prise_ne_lance_la_mise_a_jour(tmp_path):
    b = bureau(tmp_path, lambda: None)
    for commande in ("maj", "mise_a_jour", "mettre_a_jour", "miseAJour", "igor-maj", "verifier", "update", "nixos-rebuild"):
        assert b.commander({"commande": commande}, lambda o: None) == {"ok": False, "erreur": "commande_inconnue"}, commande
    # « igor_maj » met à jour le SERVEUR d'Igor, par le site (coeur_maj.py) ; elle ne touche pas à ce PC : aucun programme lancé.
    assert [nom for nom in re.findall(r'"(\w+)": self\._c_', PAQUET["service.py"]) if "maj" in nom or "jour" in nom] == ["igor_maj"]
    assert re.findall(r"^(?:import|from) .*", PAQUET["coeur_maj.py"], re.M) == ["import re", "from .pages.commun import Refus"]


def test_aucun_ordre_du_site_ne_lance_la_mise_a_jour():
    assert ordres.ORDRES == ("verrouiller", "concentration")


def test_le_paquet_ne_lance_rien_il_lit_un_fichier():
    for nom, texte in PAQUET.items():
        arbre = ast.parse(texte)
        notices = {id(n.value) for n in ast.walk(arbre) if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant)}
        chaines = [n.value for n in ast.walk(arbre) if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in notices]
        for chaine in chaines:
            if chaine in (CHEMIN_MISE_A_JOUR, CHEMIN_VERROU):
                continue
            # Seule la commande « igor » en parle, dans une phrase affichée ; elle ne lance aucun programme.
            assert nom == "cli.py" or "igor-maj" not in chaine, (nom, chaine)
            assert "nixos-rebuild" not in chaine and "flake" not in chaine and chaine not in ("nix", "sudo", "pkexec", "foot"), (nom, chaine)
    assert [nom for nom, texte in PAQUET.items() if CHEMIN_MISE_A_JOUR in texte] == ["etat.py"]
    assert "subprocess" not in PAQUET["cli.py"]
    assert [nom for nom, texte in PAQUET.items() if CHEMIN_VERROU in texte] == ["etat.py"]
    corps = PAQUET["etat.py"].split("def lire_mise_a_jour", 1)[1].split("\ndef ", 1)[0]
    assert "write" not in corps and "unlink" not in corps and "subprocess" not in corps and '"w' not in corps and "open(" not in corps


def test_la_surcouche_ne_lance_que_le_terminal_par_une_commande_fixe():
    appels = []
    for nom, texte in SURCOUCHE.items():
        # (La notification de démonstration cite la commande dans sa phrase : un texte affiché, rien de lancé.)
        code = "\n".join(l.split("//", 1)[0] for l in texte.replace("ou la commande igor-maj.", "").splitlines())
        for m in re.finditer(r"\[([^\]]*igor-maj[^\]]*)\]", code):
            appels.append((nom, [mot.strip().strip("\"'") for mot in m.group(1).split(",")]))
        assert code.count("igor-maj") == len(re.findall(r"\[[^\]]*igor-maj[^\]]*\]", code)), nom
        assert "nixos-rebuild" not in code and "flake" not in code, nom
    assert [mots for _, mots in appels] == [["igor-maj-verifier"], ["igor-maj-terminal"]]


def test_le_module_donne_a_la_commande_un_chemin_et_des_dossiers_fixes():
    nix = (RACINE / "nixos" / "maj.nix").read_text()
    # La fenêtre : un terminal et une commande du magasin, aucun argument transmis.
    fenetre = nix.split("  fenetre = ", 1)[1].split("  enferme = ", 1)[0]
    assert "foot" in fenetre and "/bin/igor-maj\n" in fenetre
    assert "$@" not in fenetre and "$1" not in fenetre and "$*" not in fenetre
    # Les variables d'essai ne passent pas de la session à la commande.
    for variable in re.findall(r"IGOR_MAJ_[A-Z]+", SCRIPT.read_text()):
        assert re.search(rf"(unset|export)[^\n]*\b{variable}\b", nix), variable
    # Le relevé tourne sous un compte à lui, jamais en root.
    assert re.search(r'User = "igor-maj"', nix) and "NoNewPrivileges = true" in nix


# ----- igor-maj à blanc -----

def test_la_mise_en_service_trouve_ses_outils():
    # « nixos-rebuild switch » appelle « systemd-run » par son nom : sans lui dans le PATH fixe, la version est créée
    # mais n'est pas mise en service (vu sur le vrai portable, le 27 décembre 2026).
    chemin = (RACINE / "nixos" / "maj.nix").read_text().split("lib.makeBinPath [", 1)[1].split("];", 1)[0]
    paquets = {l.split("#")[0].strip() for l in chemin.splitlines()} - {""}
    assert {"config.systemd.package", "config.nix.package", "config.system.build.nixos-rebuild", "pkgs.coreutils"} <= paquets


def verrou(igor=A, nixpkgs=B, extra=None, archive=False):
    noeuds = {
        "root": {"inputs": {"igor": "igor", "nixpkgs": "nixpkgs"}},
        "igor": {"locked": {"type": "github", "owner": "Exemple", "repo": "Igor", "rev": igor, "lastModified": 1_780_000_000, "narHash": "sha256-AAA"},
                 "original": {"type": "github", "owner": "Exemple", "repo": "Igor", "dir": "bureau"}},
        "nixpkgs": {"locked": {"type": "github", "owner": "NixOS", "repo": "nixpkgs", "rev": nixpkgs, "lastModified": 1_781_000_000, "narHash": "sha256-BBB"},
                    "original": {"type": "github", "owner": "NixOS", "repo": "nixpkgs", "ref": "nixos-unstable"}},
        # Figée sur un commit : elle ne bouge jamais, on ne la regarde pas.
        "figee": {"locked": {"type": "github", "owner": "x", "repo": "y", "rev": C}, "original": {"type": "github", "owner": "x", "repo": "y", "rev": C}},
    }
    if archive:   # une archive : igor-maj ne sait pas la suivre
        noeuds["archive"] = {"locked": {"type": "tarball", "url": "https://exemple.invalid/a.tar.xz", "narHash": "sha256-CCC"}, "original": {"type": "tarball", "url": "https://exemple.invalid/a.tar.xz"}}
    noeuds.update(extra or {})
    noeuds["root"]["inputs"] = {nom: nom for nom in noeuds if nom != "root"}
    # Une entrée d'une entrée (figée par le verrou du dépôt d'Igor) et une entrée qui en suit une autre : jamais suivies.
    noeuds["igor"]["inputs"] = {"indirecte": "indirecte", "nixpkgs": ["nixpkgs"]}
    noeuds["indirecte"] = {"locked": {"type": "github", "owner": "autre", "repo": "indirecte", "rev": C}, "original": {"type": "github", "owner": "autre", "repo": "indirecte"}}
    noeuds["root"]["inputs"]["suit"] = ["igor", "nixpkgs"]
    return json.dumps({"nodes": noeuds, "root": "root", "version": 7}, indent=2) + "\n"


FAUX = {
    # git ls-remote -- <adresse> <motifs…> : répond d'après la table ; pas de table : hors ligne.
    "git": r'''#!/usr/bin/env bash
echo "git $*" >> "$FAUX/journal"
env | grep -o '^GIT_[A-Z_]*' | sort | tr '\n' ' ' > "$FAUX/git-env"
[ -f "$FAUX/distant" ] || exit 128
while [ $# -gt 0 ] && [ "$1" != "--" ]; do shift; done
grep -F "$2 " "$FAUX/distant" | while read -r _ rev ref; do printf '%s\t%s\n' "$rev" "$ref"; done
''',
    "nix": r'''#!/usr/bin/env bash
echo "nix $* [dans $PWD, compte $(cat "$FAUX/compte" 2>/dev/null || echo moi)]" >> "$FAUX/journal"
case "$1 $2" in
  "flake update")
    cible="$PWD"; [ "${3:-}" = --flake ] && cible="$4"
    [ -f "$FAUX/hors-ligne" ] && { echo "error: unable to download: Could not resolve host" >&2; exit 1; }
    if [ -f "$FAUX/compte" ] && [ -f "$FAUX/prochain2" ]; then cp "$FAUX/prochain2" "$cible/flake.lock"; [ -f "$FAUX/bouge" ] || cp "$FAUX/prochain2" "$FAUX/prochain"; else cp "$FAUX/prochain" "$cible/flake.lock"; fi ;;
  "build --no-link")
    [ -f "$FAUX/echec" ] && { echo "error: builder for '/nix/store/xxx-paquet.drv' failed with exit code 1" >&2; exit 1; }
    cat "$FAUX/construit" ;;
  "store diff-closures") echo "diff-closures $3 $4" ;;
esac
''',
    "nvd": '#!/usr/bin/env bash\necho "nvd $*" >> "$FAUX/journal"\n[ -f "$FAUX/sans-nvd" ] && exit 127\necho "[U.]  paquet-exemple  1.0 -> 1.1"\n',
    # sudo : note, puis lance la commande « en root » (le témoin « compte » le dit aux autres faux).
    "sudo": '#!/usr/bin/env bash\necho "sudo $*" >> "$FAUX/journal"\n[ "$1" = -k ] && exit 0\n[ "$1" = -H ] && shift\n[ -f "$FAUX/sudo-refuse" ] && { echo "sudo: 3 incorrect password attempts" >&2; exit 1; }\necho root > "$FAUX/compte"\n"$@"; code=$?\nrm -f "$FAUX/compte"\nexit $code\n',
    "nixos-rebuild": r'''#!/usr/bin/env bash
echo "nixos-rebuild $* [compte $(cat "$FAUX/compte" 2>/dev/null || echo moi)]" >> "$FAUX/journal"
[ -f "$FAUX/bascule-echoue" ] && { echo "error: activation a échoué" >&2; exit 1; }
if [ -f "$FAUX/bascule-autre" ]; then ln -sfn "$FAUX/autre" "$FAUX/courant"; else ln -sfn "$(cat "$FAUX/construit")" "$FAUX/courant"; fi
ln -sfn system-44-link "$FAUX/profils/system"
''',
    # Les essais tournent parfois en root (conteneur) : la commande, elle, refuse root (essayé plus bas).
    "id": '#!/usr/bin/env bash\n[ -f "$FAUX/root" ] && echo 0 || echo 1000\n',
    "notify-send": '#!/usr/bin/env bash\nprintf "%s\\n" "$@" >> "$FAUX/notifs"\n',
}


class Banc:
    def __init__(self, t: Path):
        self.t = t
        self.faux = t / "faux"
        self.nixos = t / "etc-nixos"
        for d in (self.faux, self.nixos, t / "bin", self.faux / "profils", t / "run"):
            d.mkdir(parents=True)
        for nom, texte in FAUX.items():
            (t / "bin" / nom).write_text(texte)
            (t / "bin" / nom).chmod(0o755)
        (self.nixos / "flake.lock").write_text(verrou())
        (self.nixos / "flake.nix").write_text("{ }\n")
        (self.nixos / "igor.nix").write_text("{ }\n")
        # Deux systèmes fabriqués : celui en service (version 43) et le nouveau, avec un autre noyau.
        for nom, noyau in (("ancien", "noyau-6.1"), ("nouveau", "noyau-6.2")):
            (self.faux / nom).mkdir()
            (self.faux / noyau).mkdir()
            for f in ("kernel", "initrd", "kernel-modules"):
                (self.faux / noyau / f).write_text("")
                (self.faux / nom / f).symlink_to(self.faux / noyau / f)      # comme dans le magasin : des liens
        (self.faux / "courant").symlink_to(self.faux / "ancien")
        (self.faux / "demarre").symlink_to(self.faux / "ancien")
        (self.faux / "profils" / "system").symlink_to("system-43-link")
        (self.faux / "construit").write_text(str(self.faux / "nouveau") + "\n")
        (self.faux / "prochain").write_text(verrou(igor=C))
        (self.faux / "journal").write_text("")
        self.distant({"Exemple/Igor HEAD": A, "NixOS/nixpkgs refs/heads/nixos-unstable": B})

    def distant(self, table):
        if table is None:
            (self.faux / "distant").unlink(missing_ok=True)
            return
        (self.faux / "distant").write_text("".join(f"https://github.com/{cle.split()[0]} {rev} {cle.split()[1]}\n" for cle, rev in table.items()))

    def env(self, **plus):
        e = {"PATH": f"{self.t / 'bin'}:{os.environ['PATH']}", "FAUX": str(self.faux), "HOME": str(self.t), "TMPDIR": str(self.t), "LC_ALL": "C.UTF-8",
             "XDG_RUNTIME_DIR": str(self.t / "run"),
             "IGOR_MAJ_DOSSIER": str(self.nixos), "IGOR_MAJ_PROFIL": str(self.faux / "profils" / "system"), "IGOR_MAJ_COURANT": str(self.faux / "courant"),
             "IGOR_MAJ_DEMARRE": str(self.faux / "demarre"), "IGOR_MAJ_PAUSE": str(self.t / "pause"), "IGOR_MAJ_RELEVE": str(self.t / "etat.json")}
        e.update(plus)
        return e

    def lancer(self, *args, clavier=None, **plus):
        """Lance igor-maj ; `clavier` : ce qui est tapé dans un (pseudo-)terminal. Sans lui, pas de terminal."""
        if clavier is None:
            r = subprocess.run(["bash", str(SCRIPT), *args], env=self.env(**plus), capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
            return r.returncode, r.stdout + r.stderr
        maitre, esclave = pty.openpty()
        try:
            os.write(maitre, clavier.encode())
            r = subprocess.run(["bash", str(SCRIPT), *args], env=self.env(**plus), stdin=esclave, capture_output=True, text=True, timeout=60)
        finally:
            os.close(maitre)
            os.close(esclave)
        return r.returncode, r.stdout + r.stderr

    def journal(self):
        return (self.faux / "journal").read_text()

    def verrou(self):
        return (self.nixos / "flake.lock").read_text()


@pytest.fixture
def banc(tmp_path):
    return Banc(tmp_path)


@sans_outils
def test_verifier_a_jour_puis_des_mises_a_jour_sans_rien_ecrire(banc):
    avant = banc.verrou()
    code, sortie = banc.lancer("--verifier")
    assert code == 0 and "À jour" in sortie and "2 entrées" in sortie, sortie
    banc.distant({"Exemple/Igor HEAD": C, "NixOS/nixpkgs refs/heads/nixos-unstable": B})
    code, sortie = banc.lancer("--verifier")
    assert code == 0 and "Des mises à jour sont disponibles : igor." in sortie, sortie
    # Rien n'est écrit : ni le verrou, ni un état ; ni nix, ni sudo, ni nixos-rebuild ne sont appelés.
    assert banc.verrou() == avant and sorted(p.name for p in banc.nixos.iterdir()) == ["flake.lock", "flake.nix", "igor.nix"]
    journal = banc.journal()
    assert "sudo" not in journal and "nixos-rebuild" not in journal and "nix " not in journal
    # Ce qui est demandé au dépôt : la branche suivie, par https, après « -- ».
    assert "ls-remote -- https://github.com/NixOS/nixpkgs refs/heads/nixos-unstable" in journal
    assert "ls-remote -- https://github.com/Exemple/Igor HEAD" in journal
    assert "x/y" not in journal and "exemple.invalid" not in journal and "indirecte" not in journal
    banc.distant({"Exemple/Igor HEAD": C, "NixOS/nixpkgs refs/heads/nixos-unstable": A})
    assert "Des mises à jour sont disponibles : igor, nixpkgs." in banc.lancer("--verifier")[1]


@sans_outils
def test_hors_ligne_ou_reponse_etrange_silence(banc):
    etat = banc.t / "ecrit.json"
    banc.distant(None)
    code, sortie = banc.lancer("--verifier")
    assert code == 3 and "disponibles" not in sortie
    code, sortie = banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))
    assert code == 3 and sortie == "" and not etat.exists()
    # Une seule entrée sans réponse (ou une réponse qui n'est pas une révision) : tout le relevé est abandonné.
    banc.distant({"Exemple/Igor HEAD": C})
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 3 and not etat.exists()
    banc.distant({"Exemple/Igor HEAD": "pas-une-revision", "NixOS/nixpkgs refs/heads/nixos-unstable": B})
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 3 and not etat.exists()


@sans_outils
def test_le_releve_garde_la_date_de_premiere_detection(banc):
    etat = banc.t / "ecrit.json"
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 0
    e = json.loads(etat.read_text())
    assert e["version"] == 1 and e["depuis"] is None and e["entrees"] == [] and abs(e["verifie"] - time.time()) < 60
    assert etat.stat().st_mode & 0o777 == 0o644
    # Moins de vingt heures après un relevé réussi : rien n'est redemandé au réseau.
    (banc.faux / "journal").write_text("")
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 0 and banc.journal() == ""
    # Trois jours plus tard, une branche a avancé…
    vieux = dict(e, verifie=e["verifie"] - 3 * 86400)
    etat.write_text(json.dumps(vieux))
    banc.distant({"Exemple/Igor HEAD": C, "NixOS/nixpkgs refs/heads/nixos-unstable": B})
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 0
    e = json.loads(etat.read_text())
    assert e["entrees"] == ["igor"] and abs(e["depuis"] - time.time()) < 60
    # … et trois jours après, une autre aussi : la date de première détection reste.
    etat.write_text(json.dumps(dict(e, verifie=e["verifie"] - 3 * 86400, depuis=e["depuis"] - 3 * 86400)))
    banc.distant({"Exemple/Igor HEAD": C, "NixOS/nixpkgs refs/heads/nixos-unstable": A})
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 0
    f = json.loads(etat.read_text())
    assert f["entrees"] == ["igor", "nixpkgs"] and f["depuis"] == e["depuis"] - 3 * 86400
    # Hors ligne : l'état reste tel quel.
    etat.write_text(json.dumps(dict(f, verifie=f["verifie"] - 86400)))
    garde = etat.read_text()
    banc.distant(None)
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 3 and etat.read_text() == garde
    # Hors ligne ET le verrou a changé depuis (mise à jour faite) : l'annonce est retirée, pas de fausse alerte.
    (banc.nixos / "flake.lock").write_text(verrou(igor=C, nixpkgs=A))
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 3
    g = json.loads(etat.read_text())
    assert g["entrees"] == [] and g["depuis"] is None and g["verifie"] is None
    assert lire_mise_a_jour(etat) == {"verifie": None, "depuis": None, "entrees": [], "nonSuivies": 0}


@sans_outils
def test_le_releve_demande_n_attend_pas_le_lendemain(banc):
    etat = banc.t / "ecrit.json"
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 0
    banc.distant({"Exemple/Igor HEAD": A, "NixOS/nixpkgs refs/heads/nixos-unstable": C})
    assert banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))[0] == 0 and json.loads(etat.read_text())["entrees"] == []
    assert banc.lancer("--verifier", "--maintenant", IGOR_MAJ_ETAT=str(etat))[0] == 0
    assert json.loads(etat.read_text())["entrees"] == ["nixpkgs"]
    assert [p.name for p in banc.t.glob("ecrit.json*")] == ["ecrit.json"]
    # Pendant la pause du coupe-circuit, même demandé, rien ne sort.
    (banc.t / "pause").write_text("")
    (banc.faux / "journal").write_text("")
    assert banc.lancer("--verifier", "--maintenant", IGOR_MAJ_ETAT=str(etat))[0] == 3 and banc.journal() == ""
    assert banc.lancer("--verifier", "--autre")[0] == 2 and banc.lancer("--maintenant")[0] == 2


def test_le_bouton_verifier_ne_peut_lancer_que_le_releve():
    nix = (RACINE / "nixos" / "maj.nix").read_text()
    regle = nix.split("polkit.addRule", 1)[1].split("''", 1)[0]
    assert regle.count("polkit.Result.YES") == 1 and 'action.lookup("unit") == "${uniteDemandee}"' in regle and 'action.lookup("verb") == "start"' in regle
    assert "subject.local && subject.active" in regle and "cfg.utilisateur" in regle
    commande = nix.split("  verifier = ", 1)[1].split("  enferme = ", 1)[0]
    assert "$@" not in commande and "$1" not in commande and "sudo" not in commande and "--no-ask-password" in commande


@sans_outils
def test_un_verrou_piege_ne_fait_rien_lancer(banc):
    piege = {
        "tiret": {"locked": {"rev": A}, "original": {"type": "github", "owner": "--upload-pack=touch PIRATE", "repo": "x"}},
        "ext": {"locked": {"rev": A}, "original": {"type": "git", "url": "ext::sh -c touch% PIRATE"}},
        "fichier": {"locked": {"rev": A}, "original": {"type": "git", "url": "file:///etc"}},
        "ssh": {"locked": {"rev": A}, "original": {"type": "git", "url": "ssh://exemple.invalid/x"}},
        "branche": {"locked": {"rev": A}, "original": {"type": "github", "owner": "a", "repo": "b", "ref": "--upload-pack=x"}},
        "nom $(touch PIRATE)": {"locked": {"rev": A}, "original": {"type": "github", "owner": "a", "repo": "b"}},
    }
    (banc.nixos / "flake.lock").write_text(verrou(extra=piege))
    code, sortie = banc.lancer("--verifier")
    assert code == 0 and "2 entrées suivies" in sortie and "6 entrée(s) du verrou n'ont pas pu être vérifiées" in sortie, sortie
    journal = banc.journal()
    assert journal.count("ls-remote") == 2 and "PIRATE" not in journal and "ext::" not in journal and "upload-pack" not in journal
    assert not list(banc.t.rglob("PIRATE"))


@sans_outils
def test_la_notification_dit_depuis_combien_de_jours_une_fois_par_jour(banc):
    notifs = banc.faux / "notifs"
    releve = banc.t / "etat.json"
    marque = subprocess.run(["sha256sum", str(banc.nixos / "flake.lock")], capture_output=True, text=True).stdout.split()[0]
    maintenant = int(time.time())
    # Pas de relevé, ou un relevé « à jour » : silence.
    assert banc.lancer("--avis")[0] == 0 and not notifs.exists()
    releve.write_text(json.dumps({"version": 1, "verifie": maintenant, "depuis": None, "entrees": [], "verrou": marque}))
    assert banc.lancer("--avis")[0] == 0 and not notifs.exists()
    releve.write_text(json.dumps({"version": 1, "verifie": maintenant, "depuis": maintenant - 3 * 86400 - 500, "entrees": ["igor"], "verrou": marque}))
    assert banc.lancer("--avis")[0] == 0
    texte = notifs.read_text()
    assert "Mises à jour disponibles" in texte and "Depuis 3 jours" in texte
    # Sous un nom que les notifications demandées par le site (« Igor ») ne portent pas.
    assert texte.splitlines()[:2] == ["-a", "Igor · système"]
    from igor_bureau import actions
    assert "Igor · système" not in Path(actions.__file__).read_text()
    # Une seconde fois dans la journée : rien de plus.
    assert banc.lancer("--avis")[0] == 0 and notifs.read_text() == texte
    # Le verrou a changé depuis le relevé (mise à jour faite) : silence.
    notifs.unlink()
    (banc.t / "run" / "igor-maj-avis").unlink()
    (banc.nixos / "flake.lock").write_text(verrou(igor=C))
    assert banc.lancer("--avis")[0] == 0 and not notifs.exists()
    assert "sudo" not in banc.journal() and "nix" not in banc.journal()


@sans_outils
def test_sans_terminal_la_mise_a_jour_est_refusee(banc):
    avant = banc.verrou()
    code, sortie = banc.lancer()
    assert code == 2 and "terminal" in sortie
    assert banc.journal() == "" and banc.verrou() == avant
    # En root (« sudo igor-maj ») : refusé aussi, même dans un terminal.
    (banc.faux / "root").write_text("")
    code, sortie = banc.lancer(clavier="o\no\n")
    assert code == 2 and "sans sudo" in sortie and banc.journal() == "" and banc.verrou() == avant
    (banc.faux / "root").unlink()
    # Un argument inconnu : refusé, rien n'est lancé.
    for arg in ("--oui", "-y", "portable", "--verifier --oui"):
        code, _ = banc.lancer(*arg.split())
        assert code == 2 and banc.journal() == "", arg


@sans_outils
def test_affichage_puis_refus_rien_n_est_change(banc):
    avant = banc.verrou()
    code, sortie = banc.lancer(clavier="n\n")
    assert code == 1, sortie
    # Ce qui avance dans le verrou, puis ce qui change dans le système, puis la question.
    assert re.search(r"igor : aaaaaaa \(\d{4}-\d\d-\d\d\) → ccccccc", sortie), sortie
    assert "nixpkgs :" not in sortie
    assert sortie.index("1. Ce qui avance") < sortie.index("2. Construction") < sortie.index("3. Ce qui change") < sortie.index("paquet-exemple  1.0 -> 1.1") < sortie.index("Installer cette mise à jour ?")
    assert "Le noyau change" in sortie and "branche principale" in sortie and "droits d'administrateur" in sortie
    assert sortie.rstrip().endswith("Rien n'est changé.")
    journal = banc.journal()
    assert "sudo" not in journal and "nixos-rebuild" not in journal
    assert banc.verrou() == avant and "etc-nixos," not in journal
    # La préparation s'est faite dans une copie, effacée ensuite.
    assert re.search(r"nix flake update --flake \S+/nixos --override-input", journal) and str(banc.nixos) not in journal
    assert re.search(rf"--flake {re.escape(str(banc.t / 'run'))}/igor-maj\.\w+/nixos --override-input", journal)      # dans le dossier de la session
    assert not [p for p in banc.t.rglob("*") if p.name.startswith(("tmp.", "igor-maj."))]
    # Entrée seule, ou autre chose que « o » : c'est non.
    for clavier in ("\n", "y\n", "non\n", "ok\n"):
        assert banc.lancer(clavier=clavier)[0] == 1 and "sudo" not in banc.journal(), clavier


@sans_outils
def test_construction_echouee_rien_n_est_change(banc):
    avant = banc.verrou()
    (banc.faux / "echec").write_text("")
    code, sortie = banc.lancer(clavier="o\no\n")
    assert code == 1
    assert "error: builder for '/nix/store/xxx-paquet.drv' failed with exit code 1" in sortie       # l'erreur, telle quelle
    assert "RIEN n'est changé" in sortie and "version 43" in sortie
    assert "Installer cette mise à jour" not in sortie
    assert "sudo" not in banc.journal() and banc.verrou() == avant
    # Hors ligne au moment de prendre l'état des branches : pareil.
    (banc.faux / "echec").unlink()
    (banc.faux / "hors-ligne").write_text("")
    code, sortie = banc.lancer(clavier="o\n")
    assert code == 1 and "Could not resolve host" in sortie and "Rien n'est changé" in sortie
    assert "sudo" not in banc.journal() and banc.verrou() == avant


@sans_outils
def test_succes_les_commandes_du_guide_puis_version_en_service(banc):
    code, sortie = banc.lancer(clavier="o\n")
    assert code == 0, sortie
    lignes = [l for l in banc.journal().splitlines() if l.startswith(("sudo", "nixos-rebuild", "nix flake"))]
    # Exactement les commandes du guide, dans l'ordre, avec sudo, dans /etc/nixos.
    # (« -H » : root avec son propre dossier personnel ; « sudo -k » à la fin : l'autorisation est rendue.)
    # Les révisions sont celles lues par git : Nix n'a pas à les demander à api.github.com.
    fixe = f"--override-input igor github:Exemple/Igor/{A}?dir=bureau --override-input nixpkgs github:NixOS/nixpkgs/{B}"
    assert f"{fixe} [" in lignes[0]
    assert lignes[1:] == [
        f"sudo -H nix flake update {fixe}",
        f"nix flake update {fixe} [dans {banc.nixos}, compte root]",
        f"sudo -H nixos-rebuild switch --flake {banc.nixos}#portable",
        f"nixos-rebuild switch --flake {banc.nixos}#portable [compte root]",
        "sudo -k",
    ], lignes
    assert "compte moi" in lignes[0]
    assert banc.verrou() == verrou(igor=C)
    assert "Version 44 en service : c'est bien le système qui vous a été montré." in sortie
    assert "Un redémarrage est conseillé" in sortie
    assert sortie.index("Installer cette mise à jour ?") < sortie.index("4. Installation")
    # Sans nvd, le détail vient de nix lui-même.
    banc2 = Banc(banc.t / "second")
    (banc2.faux / "sans-nvd").write_text("")
    for f in ("kernel", "initrd", "kernel-modules"):
        (banc2.faux / "nouveau" / f).unlink()
        (banc2.faux / "nouveau" / f).symlink_to(banc2.faux / "noyau-6.1" / f)
    code, sortie = banc2.lancer(clavier="o\n")
    assert code == 0 and "diff-closures" in sortie and "Pas besoin de redémarrer." in sortie and "Le noyau change" not in sortie


@sans_outils
def test_deja_a_jour_rien_n_est_demande(banc):
    (banc.faux / "prochain").write_text(verrou())
    (banc.faux / "construit").write_text(str(banc.faux / "ancien") + "\n")
    code, sortie = banc.lancer(clavier="")
    assert code == 0 and "Le système est à jour" in sortie and "Installer" not in sortie
    assert "sudo" not in banc.journal()


@sans_outils
def test_authentification_refusee_ou_bascule_echouee_le_dit(banc):
    avant = banc.verrou()
    (banc.faux / "sudo-refuse").write_text("")
    code, sortie = banc.lancer(clavier="o\n")
    assert code == 1 and "incorrect password" in sortie and "version 43 en service" in sortie and "Version 44" not in sortie
    assert banc.verrou() == avant and "nixos-rebuild" not in banc.journal()
    (banc.faux / "sudo-refuse").unlink()
    (banc.faux / "bascule-echoue").write_text("")
    code, sortie = banc.lancer(clavier="o\n")
    assert code == 1 and "activation a échoué" in sortie and "Le système n'est pas changé : version 43 en service" in sortie
    assert "Version 44 en service" not in sortie
    # Dans les deux cas, l'autorisation de sudo est rendue à la sortie.
    assert banc.journal().splitlines()[-1] == "sudo -k"


@sans_outils
def test_le_systeme_installe_n_est_pas_celui_montre_le_dit(banc):
    (banc.faux / "autre").mkdir()
    (banc.faux / "bascule-autre").write_text("")
    code, sortie = banc.lancer(clavier="o\n")
    assert code == 1 and "ce n'est PAS le système qui vous a été montré" in sortie, sortie
    assert str(banc.faux / "nouveau") in sortie and str(banc.faux / "autre") in sortie
    assert "c'est bien le système" not in sortie and banc.journal().splitlines()[-1] == "sudo -k"


@sans_outils
def test_les_reglages_git_de_la_session_ne_passent_pas(banc):
    code, _ = banc.lancer("--verifier", GIT_ALLOW_PROTOCOL="file:ext", GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="protocol.ext.allow",
                          GIT_CONFIG_VALUE_0="always", GIT_SSH_COMMAND="touch PIRATE", GIT_PROXY_COMMAND="touch PIRATE", GIT_EXEC_PATH="/tmp")
    assert code == 0
    assert (banc.faux / "git-env").read_text().split() == ["GIT_ASKPASS", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM", "GIT_TERMINAL_PROMPT"]
    assert "http.followRedirects=false" in banc.journal()


@sans_outils
def test_une_entree_qu_on_ne_sait_pas_suivre_empeche_de_dire_a_jour(banc):
    etat = banc.t / "ecrit.json"
    # Une archive, un nom de plus de 40 caractères, une branche avec un espace (jamais « réparée » en une autre branche).
    extra = {"n" * 41: {"locked": {"rev": A}, "original": {"type": "github", "owner": "a", "repo": "b"}},
             "espace": {"locked": {"rev": A}, "original": {"type": "github", "owner": "a", "repo": "b", "ref": "ma in"}}}
    (banc.nixos / "flake.lock").write_text(verrou(archive=True, extra=extra))
    code, sortie = banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))
    assert code == 0 and "À jour" not in sortie and "3 entrée(s) du verrou n'ont pas pu être vérifiées" in sortie, sortie
    assert banc.journal().count("ls-remote") == 2 and "main" not in banc.journal()
    e = json.loads(etat.read_text())
    assert e["nonSuivies"] == 3 and e["entrees"] == [] and e["depuis"] is None
    assert lire_mise_a_jour(etat)["nonSuivies"] == 3
    # Avec du nouveau ailleurs : l'annonce reste, et le compte aussi.
    etat.unlink()
    banc.distant({"Exemple/Igor HEAD": C, "NixOS/nixpkgs refs/heads/nixos-unstable": B})
    code, sortie = banc.lancer("--verifier", IGOR_MAJ_ETAT=str(etat))
    assert "disponibles : igor." in sortie and "3 autre(s)" in sortie and json.loads(etat.read_text())["nonSuivies"] == 3
    # La surcouche ne dit « Système à jour » que sans entrée non vérifiée.
    qml = SURCOUCHE["surcouche/services/Systeme.qml"]
    assert 'majVerifiee && majNonSuivies === 0 && !majEnPause ? "À jour"' in qml and qml.count('"À jour"') == 1


@sans_outils
def test_une_branche_illisible_ne_passe_pas_pour_a_jour(banc):
    # Vu le 31 décembre 2026 : quota de GitHub épuisé derrière le VPN, « le verrou est déjà au dernier état » était faux.
    avant = banc.verrou()
    banc.distant(None)
    code, sortie = banc.lancer(clavier="o\n")
    assert code == 1 and "n'a pas pu être lu" in sortie and "déjà au dernier état" not in sortie
    assert "nix" not in [l.split()[0] for l in banc.journal().splitlines()] and banc.verrou() == avant


@sans_outils
def test_les_branches_avancent_pendant_la_preparation_on_recommence_en_montrant_le_nouvel_etat(banc):
    # Ce que « sudo nix flake update » prend n'est plus ce qui a été montré (une fusion entre-temps) : l'ancien verrou est
    # remis, l'autorisation rendue, et tout est montré de nouveau. Rien ne s'installe sans une seconde confirmation.
    avant = banc.verrou()
    (banc.faux / "prochain2").write_text(verrou(igor=C, nixpkgs=A))
    code, sortie = banc.lancer(clavier="o\no\n")
    assert code == 0 and sortie.count("Installer cette mise à jour ?") == 2 and "Version 44 en service" in sortie, sortie
    assert banc.verrou() == verrou(igor=C, nixpkgs=A)
    journal = banc.journal()
    assert journal.count("sudo -H nixos-rebuild") == 1
    remis = journal.index("sudo -H tee")
    assert remis < journal.index("sudo -k") < journal.index("nix flake update --flake", remis) < journal.index("sudo -H nixos-rebuild")
    # Refusée la seconde fois : rien n'est resté en chemin, pas même le verrou.
    banc2 = Banc(banc.t / "second")
    (banc2.faux / "prochain2").write_text(verrou(igor=C, nixpkgs=A))
    code, sortie = banc2.lancer(clavier="o\nn\n")
    assert code == 1 and "Rien n'est changé." in sortie and banc2.verrou() == avant and "nixos-rebuild" not in banc2.journal()
    assert not list((banc2.t / "run").iterdir())                   # les copies de travail sont effacées


@sans_outils
def test_des_branches_qui_avancent_sans_cesse_on_s_arrete_au_bout_de_trois_fois(banc):
    avant = banc.verrou()
    (banc.faux / "prochain2").write_text(verrou(igor=C, nixpkgs=A))
    (banc.faux / "bouge").write_text("")
    code, sortie = banc.lancer(clavier="o\n" * 9)
    assert code == 1 and sortie.count("Installer cette mise à jour ?") == 3 and "Rien n'est changé" in sortie
    assert banc.verrou() == avant and "nixos-rebuild" not in banc.journal() and banc.journal().splitlines()[-1] == "sudo -k"


@sans_outils
def test_un_verrou_qui_ne_se_remet_pas_le_dit(banc):
    (banc.faux / "prochain2").write_text(verrou(igor=C, nixpkgs=A))
    (banc.t / "bin" / "tee").write_text("#!/usr/bin/env bash\nexit 1\n")
    (banc.t / "bin" / "tee").chmod(0o755)
    code, sortie = banc.lancer(clavier="o\no\n")
    assert code == 1 and "n'a pas pu être remis" in sortie and "toute reconstruction" in sortie
    assert sortie.count("Installer cette mise à jour ?") == 1 and "nixos-rebuild" not in banc.journal()


@sans_outils
def test_pendant_la_pause_du_tunnel_la_mise_a_jour_avertit_et_demande(banc):
    (banc.t / "pause").write_text("depuis=1\n")
    code, sortie = banc.lancer(clavier="n\n")
    assert code == 1 and "À DÉCOUVERT" in sortie and "igor-tunnel reprise" in sortie
    assert banc.journal() == ""                                   # rien n'a touché au réseau
    code, sortie = banc.lancer(clavier="o\nn\n")
    assert code == 1 and "À DÉCOUVERT" in sortie and "nix flake update --flake" in banc.journal() and "sudo" not in banc.journal()
    # « --verifier » pendant la pause : il ne vérifie pas, et le dit ; l'unité du système non plus, en silence.
    (banc.faux / "journal").write_text("")
    code, sortie = banc.lancer("--verifier")
    assert code == 3 and "rien n'est vérifié" in sortie and "igor-tunnel reprise" in sortie and banc.journal() == ""
    code, sortie = banc.lancer("--verifier", IGOR_MAJ_ETAT=str(banc.t / "ecrit.json"))
    assert code == 3 and sortie == "" and banc.journal() == "" and not (banc.t / "ecrit.json").exists()
    assert "Vérification suspendue" in SURCOUCHE["surcouche/services/Systeme.qml"]
    # Sans pause : aucun avertissement.
    (banc.t / "pause").unlink()
    assert "DÉCOUVERT" not in banc.lancer(clavier="n\n")[1] and "pause" not in banc.lancer("--verifier")[1]


@sans_outils
def test_une_pause_commencee_pendant_la_preparation_est_vue_avant_d_installer(banc):
    # Le faux nvd met le coupe-circuit en pause : la question est reposée avant sudo.
    (banc.t / "bin" / "nvd").write_text(f'#!/usr/bin/env bash\necho "[U.] paquet"\n: > "{banc.t / "pause"}"\n')
    code, sortie = banc.lancer(clavier="o\nn\n")
    assert code == 1 and "vient d'être mis en pause" in sortie and "sudo" not in banc.journal()
    (banc.t / "pause").unlink()
    code, sortie = banc.lancer(clavier="o\no\n")
    assert code == 0 and "vient d'être mis en pause" in sortie and "Version 44 en service" in sortie

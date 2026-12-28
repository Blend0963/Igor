"""Le renouvellement quotidien des cloisons (nixos/igor-cloisons-maj.sh), avec de fausses commandes nix et git."""

import os
import subprocess
import time
from pathlib import Path

import pytest

NIXOS = Path(__file__).resolve().parents[1] / "nixos"
SCRIPT = NIXOS / "igor-cloisons-maj.sh"
JET = "/nix/store/" + "a" * 32 + "-igor-jetable-interieur"
NAV = "/nix/store/" + "b" * 32 + "-igor-navigateur-interieur"
R1, R2 = "1" * 40, "2" * 40

GIT = """#!/bin/sh
cat "$BANC/revision" 2> /dev/null || exit 128
"""
NIX = r"""#!/bin/bash
echo "$*" >> "$BANC/journal"
case "$*" in *interieurs.jetable*) nom=igor-jetable; vu=$(cat "$BANC/jetable") ;; *) nom=igor-navigateur; vu=$(cat "$BANC/navigateur") ;; esac
case "$*" in
  *"#lib.version") cat "$BANC/version" ;;
  *" eval "*) printf %s "$vu" ;;
  *" build "*)
    [ -e "$BANC/casse-$nom" ] && exit 1
    [ -e "$BANC/lent" ] && { touch "$BANC/pause"; exec sleep 30; }
    while [ $# -gt 0 ]; do [ "$1" = --out-link ] && mkdir -p "$BANC/neuf-$nom" && ln -sfn "$BANC/neuf-$nom" "$2"; shift; done ;;
esac
exit 0
"""


class Banc:
    def __init__(self, t):
        self.t = t
        self.etat = t / "etat"
        self.etat.mkdir()
        (t / "bin").mkdir()
        for nom, corps in (("git", GIT), ("nix", NIX)):
            (t / "bin" / nom).write_text(corps)
            (t / "bin" / nom).chmod(0o755)
        (t / "jetable").write_text(JET)
        (t / "navigateur").write_text(NAV)
        (t / "version").write_text("26.11.20261220.abcdef0")
        self.distante(R1)

    def distante(self, r):
        (self.t / "revision").write_text(f"{r}\trefs/heads/nixos-unstable\n")

    def lancer(self, jet=JET, **plus):
        (self.t / "journal").write_text("")
        return subprocess.run(["bash", str(SCRIPT)], capture_output=True, text=True, timeout=20, env={
            "PATH": f"{self.t / 'bin'}:{os.environ['PATH']}", "BANC": str(self.t), "CLOISONS_ETAT": str(self.etat),
            "CLOISONS_DOSSIER": "/etc/nixos", "CLOISONS_MACHINE": "portable", "CLOISONS_PAUSE": str(self.t / "pause"),
            "CLOISONS_INTERIEURS": f"jetable={jet} navigateur={NAV}",
            "CLOISONS_MAGASIN": str(self.t), "CLOISONS_PLACE": "0", "CLOISONS_PAS": "0.05", "CLOISONS_DATE": "20261201", **plus})

    def lu(self, nom):
        return (self.etat / nom).read_text().strip() if (self.etat / nom).exists() else None

    @property
    def nix(self):
        return (self.t / "journal").read_text()

    def liens(self):
        return sorted(p.name for p in self.etat.iterdir() if p.is_symlink())


@pytest.fixture
def banc(tmp_path):
    return Banc(tmp_path)


DEUX = sorted(Path(p).name for p in (JET, NAV))


def test_une_nouvelle_version_se_pose_seule(banc):
    r = banc.lancer()
    assert r.returncode == 0, r.stderr
    assert banc.liens() == DEUX and banc.lu("date") == "20261220" and banc.lu("cause") is None
    assert all(banc.lu(f"{n}.revision") == R1 for n in DEUX)
    builds = [l for l in banc.nix.splitlines() if " build " in l]
    assert len(builds) == 2 and all(f"github:NixOS/nixpkgs/{R1}" in l and "--no-write-lock-file" in l and "cloisons.interieurs." in l for l in builds)


def test_deja_a_jour_rien_ne_se_construit(banc):
    banc.lancer()
    (banc.etat / "verifie").write_text("5\n")
    r = banc.lancer()
    assert r.returncode == 0 and banc.nix == ""
    assert int((banc.etat / "verifie").read_text()) > 5
    banc.distante(R2)
    banc.lancer()
    assert R2 in banc.nix


def test_construction_ratee_l_ancienne_reste_l_autre_avance_et_la_cause_se_dit(banc):
    banc.lancer()
    (banc.etat / "verifie").write_text("5\n")
    banc.distante(R2)
    (banc.t / "casse-igor-navigateur").touch()
    r = banc.lancer()
    assert r.returncode == 1 and banc.liens() == DEUX
    assert banc.lu(f"{Path(NAV).name}.revision") == R1 and banc.lu(f"{Path(JET).name}.revision") == R2
    assert banc.lu("verifie") == "5" and banc.lu("cause") == "construction"
    # Réparé : seule la cloison en retard est refaite, et la cause s'efface.
    (banc.t / "casse-igor-navigateur").unlink()
    assert banc.lancer().returncode == 0 and "interieurs.jetable" not in banc.nix
    assert banc.lu("cause") is None and int(banc.lu("verifie")) > 5


@pytest.mark.parametrize("version, plus", [("26.11.20261130.abcdef0", {}), ("26.11.20261210.abcdef0", {"CLOISONS_DATE": "20261215"}), ("26.11.20261210.abcdef0", {"CLOISONS_DATE": ""})])
def test_jamais_une_version_plus_vieille(banc, version, plus):
    banc.lancer()
    banc.distante(R2)
    (banc.t / "version").write_text(version)
    assert banc.lancer(**plus).returncode == 1
    assert " build " not in banc.nix and banc.lu("cause") == "recul"


def test_date_illisible_ou_disque_presque_plein_rien(banc):
    (banc.t / "version").write_text("n'importe quoi")
    assert banc.lancer().returncode == 1 and " build " not in banc.nix
    assert banc.lancer(CLOISONS_PLACE="99999999").returncode == 0 and banc.nix == "" and banc.lu("cause") == "place"


def test_une_pause_en_pleine_construction_l_arrete(banc):
    (banc.t / "lent").touch()
    debut = time.monotonic()
    r = banc.lancer()
    assert time.monotonic() - debut < 10                 # nix lui-même s'arrête, pas seulement le script
    assert r.returncode == 0 and "pause" in r.stdout and banc.liens() == []
    assert banc.nix.count(" build ") == 1


def test_hors_ligne_ou_reponse_etrange_rien(banc):
    (banc.t / "revision").unlink()
    assert banc.lancer().returncode == 0 and banc.nix == ""
    (banc.t / "revision").write_text("; touch PIRATE\tx\n")
    assert banc.lancer().returncode == 0 and banc.nix == ""


def test_pause_du_tunnel_rien_ne_sort(banc):
    (banc.t / "pause").touch()
    assert banc.lancer().returncode == 0 and banc.nix == ""


def test_etc_nixos_en_chantier_on_attend(banc):
    (banc.t / "jetable").write_text("/nix/store/" + "c" * 32 + "-igor-jetable-interieur")
    assert banc.lancer().returncode == 0
    assert " build " not in banc.nix and banc.liens() == []


def test_apres_une_mise_a_jour_du_systeme_les_vieux_liens_partent(banc):
    banc.lancer()
    neuf = "/nix/store/" + "d" * 32 + "-igor-jetable-interieur"
    (banc.t / "jetable").write_text(neuf)
    assert banc.lancer(jet=neuf).returncode == 0
    assert banc.liens() == sorted([Path(neuf).name, Path(NAV).name])


def test_l_unite_n_a_pas_de_droits_et_le_systeme_reste_a_confirmer():
    nix = (NIXOS / "cloisons-maj.nix").read_text()
    assert "cloisons.interieurs" in nix and "cloisons.commandes" not in nix     # ce qui enferme ne se renouvelle pas seul
    for mot in ('User = "igor-cloisons"', "NoNewPrivileges = true", 'CapabilityBoundingSet = ""', "!/run/igor-tunnel/pause"):
        assert mot in nix
    code = "\n".join(l for l in SCRIPT.read_text().splitlines() if not l.lstrip().startswith("#"))
    for interdit in ("nixos-rebuild", "sudo", "flake update", "switch"):
        assert interdit not in code

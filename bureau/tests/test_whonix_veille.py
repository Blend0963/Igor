"""La veille de la passerelle Whonix : à l'heure, reliée, et jamais au milieu d'une mise à jour.

Essayé avec de faux « systemctl » et « wg » et de faux fichiers du noyau : aucune machine Whonix ici."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

from test_whonix_etat import ENTETE, RACINE, prise

PROGRAMME = RACINE / "nixos" / "igor-whonix-veille.py"
ECRAN = "/run/igor-whonix/passerelle/ecran.sock"
UNIX = "Num       RefCount Protocol Flags    Type St Inode Path\n"
RELIE = prise("08080808:01BB")


class Banc:
    def __init__(self, t):
        self.t = t
        (t / "bin").mkdir()
        for nom, corps in {
            "systemctl": 'echo "$*" >> "$FAUX/journal"\n[ "$1" = show ] && cat "$FAUX/unite-${!#}" 2>/dev/null\nexit 0',
            "wg": 'echo "$*" >> "$FAUX/journal-wg"\ncat "$FAUX/poignees" 2>/dev/null',
        }.items():
            f = t / "bin" / nom
            f.write_text("#!/usr/bin/env bash\n" + corps + "\n")
            f.chmod(0o755)
        self.passerelle()
        self.poignee(20)
        (t / "tcp").write_text(ENTETE + RELIE)
        (t / "unix").write_text(UNIX + f"0000: 00000002 00000000 00010000 0001 01 1234 {ECRAN}\n")

    def passerelle(self, etat="active", tourne=3600, ecart=0):
        """Allumée depuis « tourne » secondes de marche ; l'heure du portable a avancé d'« ecart » de plus."""
        self._unite("igor-whonix-passerelle.service", etat, time.time() - tourne - ecart, time.monotonic() - tourne)

    def _unite(self, nom, etat, mur, montre):
        (self.t / f"unite-{nom}").write_text(f"ActiveState={etat}\nActiveEnterTimestamp=@{int(mur)}\nActiveEnterTimestampMonotonic={int(montre * 1e6)}\n")

    def poignee(self, age):
        (self.t / "poignees").write_text(f"CLEPUBLIQUE=\t{int(time.time()) - age}\n")

    def memoire(self, **m):
        (self.t / "run").mkdir(exist_ok=True)
        depart = (self.t / "unite-igor-whonix-passerelle.service").read_text().split("Monotonic=")[1].strip()
        m = {"depart": depart, "sans": None, "essais": 0, "vue": False, "fenetre": None, "nous": False, **m}
        (self.t / "run" / "memoire.json").write_text(json.dumps(m))

    def lancer(self):
        (self.t / "journal").unlink(missing_ok=True)
        env = {"PATH": f"{self.t / 'bin'}:{os.environ['PATH']}", "FAUX": str(self.t), "IGOR_VEILLE_DOSSIER": str(self.t / "run"),
               "IGOR_VEILLE_TCP": str(self.t / "tcp"), "IGOR_VEILLE_PRISES": str(self.t / "unix"), "IGOR_VEILLE_PAUSE": str(self.t / "pause"),
               "IGOR_VEILLE_POSTES": "igor-whonix-poste-1.service"}
        r = subprocess.run([sys.executable, str(PROGRAMME)], env=env, capture_output=True, text=True, timeout=30)
        assert r.returncode == 0 and r.stderr == "", r.stderr
        ordres = [l for l in (self.t / "journal").read_text().splitlines() if not l.startswith("show ")]
        etat = self.t / "run" / "etat"
        return ordres, etat.read_text().strip() if etat.exists() else ""


REDEMARRE = ["try-restart igor-whonix-passerelle.service"]


@pytest.fixture
def banc(tmp_path):
    return Banc(tmp_path)


def test_a_l_heure_et_reliee_on_n_y_touche_pas(banc):
    assert banc.lancer() == ([], "rien")


@pytest.mark.parametrize("ecart, attendu", [(20, []), (300, REDEMARRE), (900, REDEMARRE), (30000, REDEMARRE), (-3600, REDEMARRE)])
def test_une_heure_decrochee_la_redemarre_meme_si_une_vieille_liaison_reste(banc, ecart, attendu):
    banc.passerelle(ecart=ecart)
    assert banc.lancer() == (attendu, "horloge" if attendu else "rien")


@pytest.mark.parametrize("occupe", ["fenetre", "modele"])
def test_jamais_pendant_une_mise_a_jour(banc, occupe):
    banc.passerelle(ecart=9000)
    if occupe == "fenetre":
        with (banc.t / "unix").open("a") as f:
            f.write(f"0000: 00000003 00000000 00000000 0001 03 1235 {ECRAN}\n")
    else:
        banc._unite("igor-whonix-modele.service", "active", time.time(), time.monotonic())
    assert banc.lancer() == ([], "remis")


@pytest.mark.parametrize("etat, ecart, mot", [("active", 5, "rien"), ("active", 300, "heure"), ("inactive", 300, "rien")])
def test_un_navigateur_reste_ouvert_pendant_la_veille_est_signale_jamais_ferme(banc, etat, ecart, mot):
    banc._unite("igor-whonix-poste-1.service", etat, time.time() - 600 - ecart, time.monotonic() - 600)
    assert banc.lancer()[0] == []
    assert (banc.t / "run" / "postes").read_text().strip() == mot


def test_eteinte_elle_le_reste(banc):
    banc.passerelle(etat="inactive", ecart=9000)
    (banc.t / "tcp").write_text(ENTETE)
    assert banc.lancer() == ([], "rien")


def lue(banc):
    return json.loads((banc.t / "run" / "memoire.json").read_text())


def test_sans_aucune_liaison_deux_essais_puis_on_le_dit(banc):
    (banc.t / "tcp").write_text(ENTETE)
    assert banc.lancer()[0] == []                                    # on attend d'abord
    for deja in (0, 1):
        banc.memoire(sans=time.monotonic() - 400, essais=deja)
        assert banc.lancer() == (REDEMARRE, "reconnexion")
        banc.passerelle(tourne=100 - deja)                           # elle a redémarré : le compte reste, c'était nous
        banc.lancer()
        assert lue(banc)["essais"] == deja + 1
    banc.memoire(sans=time.monotonic() - 400, essais=2)
    assert banc.lancer() == ([], "abandon")
    banc.passerelle(tourne=50)                                       # rallumée à la main : on repart de zéro
    assert banc.lancer() == ([], "rien") and lue(banc)["essais"] == 0


def test_tor_au_repos_n_est_pas_en_panne(banc):
    banc.lancer()
    (banc.t / "tcp").write_text(ENTETE)
    banc.memoire(vue=True, sans=time.monotonic() - 4000)
    assert banc.lancer() == ([], "repos")


@pytest.mark.parametrize("depuis, attendu", [(60, ([], "remis")), (180, (REDEMARRE, "horloge"))])
def test_fenetre_fermee_elle_redemarre_seule_deux_minutes_apres(banc, depuis, attendu):
    banc.passerelle(ecart=9000)
    banc.memoire(fenetre=time.monotonic() - depuis)
    assert banc.lancer() == attendu


@pytest.mark.parametrize("cas", ["pause", "muette", "jamais"])
def test_sans_la_maison_ce_n_est_pas_la_faute_de_tor(banc, cas):
    (banc.t / "tcp").write_text(ENTETE)
    banc.memoire(sans=time.monotonic() - 4000, essais=0)
    if cas == "pause":
        (banc.t / "pause").touch()
    else:
        banc.poignee(4000) if cas == "muette" else (banc.t / "poignees").write_text("CLEPUBLIQUE=\t0\n")
    assert banc.lancer()[0] == []
    assert lue(banc)["sans"] is None


def test_une_memoire_abimee_ne_bloque_rien(banc):
    (banc.t / "run").mkdir()
    (banc.t / "run" / "memoire.json").write_text("[1")
    assert banc.lancer() == ([], "rien")


def test_fermer_la_fenetre_de_la_passerelle_ne_demande_rien_celle_des_autres_si():
    n = (RACINE / "nixos" / "whonix.nix").read_text()
    ecran = n[n.index("      ecran)\n"):n.index("      modele)\n")]
    assert "ask-quit=false" in ecran and "ask-quit" not in n.replace(ecran, "")


def test_le_module_l_allume_avec_le_portable_et_veille_au_reveil():
    n = (RACINE / "nixos" / "whonix.nix").read_text()
    allumage = n[n.index("igor-whonix-allumage = "):n.index("igor-whonix-veille = {")]
    assert 'after = [ "wg-quick-maison.service" ]' in allumage      # jamais avant le tunnel
    assert "igor-whonix-allumage = lib.mkIf cfg.demarrageAuto" in n and "u // { restartIfChanged = false; }" in n
    assert "powerManagement.resumeCommands" in n and "igor-whonix-veille.service" in n
    assert 'hl.bind("SUPER + SHIFT + T"' in (RACINE / "nixos" / "hyprland.nix").read_text()
    assert '["Navigateur Tor jetable", ["Super", "Maj", "T"]]' in (RACINE / "surcouche" / "panneaux" / "Raccourcis.js").read_text()

"""Les trois commandes de la musique (nixos/musique/), avec de faux programmes : touches, écran verrouillé, bordure."""
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

import pytest

BUREAU = Path(__file__).resolve().parents[1]
NIXOS = BUREAU / "nixos"


class Banc:
    def __init__(self, d: Path):
        self.d, self.run, self.bin, self.journal = d, d / "run", d / "bin", d / "journal"
        (self.run / "igor/musique").mkdir(parents=True), self.bin.mkdir()
        self.env = {"PATH": f"{self.bin}:/usr/bin:/bin", "XDG_RUNTIME_DIR": str(self.run), "IGOR_VERROU_PIECES": "/pieces", "LC_ALL": "C.UTF-8"}

    def faux(self, nom, corps=""):
        f = self.bin / nom
        f.write_text(f'#!/bin/sh\nprintf "%s\\n" "{nom} $*" >> {self.journal}\n{corps}\n')
        f.chmod(0o755)

    def lance(self, script, *args, **env):
        return subprocess.run(["bash", str(NIXOS / "musique" / f"{script}.sh"), *args], capture_output=True, text=True, env={**self.env, **env}, timeout=20)

    def dits(self):
        return [l for l in (self.journal.read_text().splitlines() if self.journal.exists() else []) if "-a -f" not in l]

    def lecteurs(self, *lignes):
        self.faux("playerctl", 'case "$*" in "-a -f"*) printf \'%s\' "' + "".join("\t".join(l) + "\n" for l in lignes) + '" ;; esac')

    def titre(self, *lignes):
        (self.run / "igor/musique/titre").write_text("\n".join(lignes))


@pytest.fixture
def banc(tmp_path):
    return Banc(tmp_path)


# --- les touches ---

def test_un_logiciel_d_ici_qui_joue_garde_la_touche(banc):
    banc.lecteurs(("Paused", "vlc", "file:///a"), ("Playing", "firefox.instance_1", "https://exemple.invalid/x"))
    banc.faux("igor")
    assert banc.lance("igor-musique-touche", "basculer").returncode == 0
    assert banc.dits() == ["playerctl -p firefox.instance_1 play-pause"]


def test_sinon_la_musique_de_la_maison(banc):
    banc.lecteurs(("Paused", "vlc", "file:///a"))
    banc.faux("igor")
    banc.lance("igor-musique-touche", "suivant")
    assert banc.dits() == ["igor musique suivant"]


def test_le_lecteur_d_igor_sur_ce_pc_passe_par_igor(banc):
    banc.lecteurs(("Playing", "mpv.instance-a", f"file://{banc.run}/igor/son-a-3"))
    banc.faux("igor")
    banc.lance("igor-musique-touche", "precedent")
    assert banc.dits() == ["igor musique precedent"]


def test_une_video_mise_en_pause_par_la_touche_repart_au_second_appui(banc):
    banc.faux("igor")
    banc.lecteurs(("Playing", "firefox.instance_1", "https://exemple.invalid/x"))
    banc.lance("igor-musique-touche", "basculer")
    banc.lecteurs(("Paused", "vlc", "file:///a"), ("Paused", "firefox.instance_1", "https://exemple.invalid/x"))
    banc.lance("igor-musique-touche", "basculer")
    assert banc.dits() == ["playerctl -p firefox.instance_1 play-pause"] * 2
    banc.lance("igor-musique-touche", "basculer")       # une fois reprise, elle n'est plus retenue
    assert banc.dits()[2:] == ["igor musique basculer"]


@pytest.mark.parametrize("apres", ["parti", "vieux", "musique d'ici"])
def test_un_lecteur_retenu_s_oublie(banc, apres):
    banc.faux("igor")
    banc.lecteurs(("Playing", "vlc", "file:///a"))
    banc.lance("igor-musique-touche", "basculer")
    if apres == "vieux":
        os.utime(banc.run / "igor-touche", (1, 1))
    banc.lecteurs(*{"parti": [("Paused", "autre", "u")], "vieux": [("Paused", "vlc", "file:///a")],
                    "musique d'ici": [("Paused", "vlc", "file:///a"), ("Playing", "mpv", f"file://{banc.run}/igor/son-a-3")]}[apres])
    banc.lance("igor-musique-touche", "basculer")
    assert banc.dits()[1:] == ["igor musique basculer"]


def test_igor_muet_n_attend_pas(banc):
    banc.lecteurs(("Paused", "vlc", "file:///a"))
    banc.faux("igor", "exec sleep 15")
    depart = time.time()
    banc.lance("igor-musique-touche", "basculer")
    assert time.time() - depart < 6 and banc.dits()[-1] == "playerctl -p vlc play-pause"


def test_sans_igor_le_dernier_logiciel_comme_avant(banc):
    banc.lecteurs(("Paused", "vlc", "file:///a"))
    banc.faux("igor", "exit 1")
    banc.lance("igor-musique-touche", "basculer")
    assert banc.dits() == ["igor musique basculer", "playerctl -p vlc play-pause"]


def test_un_nom_de_lecteur_etrange_est_ignore(banc):
    banc.lecteurs(("Playing", "-x", "u"), ("Playing", "a b", "u"))
    banc.faux("igor")
    banc.lance("igor-musique-touche", "basculer")
    assert banc.dits() == ["igor musique basculer"]


def test_au_verrou_un_bouton_invisible_ne_fait_rien(banc):
    banc.lecteurs(("Paused", "vlc", "file:///a"))
    banc.faux("igor")
    banc.lance("igor-musique-touche", "verrou", "basculer")
    assert banc.dits() == []
    banc.titre("Titre", "Artiste", "lecture")
    banc.lance("igor-musique-touche", "verrou", "basculer")
    assert banc.dits() == ["igor musique basculer"]
    banc.lecteurs(("Playing", "vlc", "file:///a"))      # la carte montre la musique d'Igor : ses boutons sont pour elle
    banc.lance("igor-musique-touche", "verrou", "suivant")
    assert banc.dits()[1:] == ["igor musique suivant"]


@pytest.mark.parametrize("args", [(), ("stop",), ("verrou", "x"), ("--help",)])
def test_un_geste_inconnu_est_refuse(banc, args):
    banc.titre("t", "a", "lecture")
    assert banc.lance("igor-musique-touche", *args).returncode == 2 and banc.dits() == []


# --- l'écran verrouillé ---

def test_sans_musique_l_ecran_de_toujours(banc):
    dit = lambda *a: banc.lance("igor-musique-verrou", *a).stdout.strip()      # noqa: E731
    assert (dit("titre"), dit("artiste"), dit("carte"), dit("pochette"), dit("fond", "/relief.jpg")) == ("", "", "/pieces/vide.png", "/pieces/vide.png", "/relief.jpg")


def test_le_texte_ne_peut_pas_etre_une_balise(banc):
    banc.titre('<span size="999">&A</span> $TIME \\n', "x" * 90, "pause")
    dit = lambda *a: banc.lance("igor-musique-verrou", *a).stdout.strip()      # noqa: E731
    assert not set("<>&$\\") & set(dit("titre")) and len(dit("titre")) <= 30
    assert dit("artiste") == "x" * 39 + "…"
    assert dit("carte") == "/pieces/musique-pause.png" and dit("pochette") == "/pieces/musique-sans.png"


def _attend(f, s=8):
    fin = time.time() + s
    while not f() and time.time() < fin:
        time.sleep(.05)
    return f()


def test_la_pochette_est_refaite_a_part_puis_montree(banc):
    banc.titre("t", "a", "lecture")
    (banc.run / "igor/musique/pochette-abc.jpg").write_bytes(b"x")
    banc.faux("magick", 'for a; do :; done; echo faux > "${a#png:}"; prec=; for a; do case "$a" in jpeg:*/fond) echo faux > "${a#jpeg:}";; esac; done')
    depart = time.time()
    assert banc.lance("igor-musique-verrou", "pochette").stdout.strip() == "/pieces/musique-sans.png"
    assert time.time() - depart < 2
    pret = banc.run / "igor-verrou/pochette-abc.png"
    assert _attend(pret.exists)
    assert banc.lance("igor-musique-verrou", "pochette").stdout.strip() == str(pret)
    assert banc.lance("igor-musique-verrou", "fond", "/relief.jpg").stdout.strip() == str(banc.run / "igor-verrou/fond-abc.jpg")
    assert "jpeg:" + str(banc.run / "igor/musique/pochette-abc.jpg") + "[0]" in banc.dits()[0] and "-limit time" in banc.dits()[0]
    assert (banc.run / "igor-verrou").stat().st_mode & 0o077 == 0


    (banc.run / "igor/musique/titre").unlink()          # plus de musique : aucune copie ne reste
    banc.lance("igor-musique-verrou", "carte")
    assert list((banc.run / "igor-verrou").iterdir()) == []


FAUX_MAGICK = 'sleep ${LENT:-0}; for a; do :; done; echo faux > "${a#png:}"; for a; do case "$a" in jpeg:*/fond) echo faux > "${a#jpeg:}";; esac; done'


def test_la_premiere_image_du_verrou_est_la_bonne(banc):
    depart = lambda **e: banc.lance("igor-musique-verrou", "depart", "/relief.jpg", **e).stdout.split()      # noqa: E731
    banc.faux("magick", FAUX_MAGICK)
    assert depart() == ["/pieces/vide.png", "/pieces/vide.png", "/relief.jpg"] and banc.dits() == []
    banc.titre("t", "a", "lecture")
    (banc.run / "igor/musique/pochette-abc.jpg").write_bytes(b"x")
    banc.lance("igor-musique-verrou", "preparer")
    pret = banc.run / "igor-verrou"
    assert (pret / "pochette-abc.png").exists() and (pret / "fond-abc.jpg").exists()          # prête dès le retour de la commande
    banc.lance("igor-musique-verrou", "preparer")
    assert depart() == ["/pieces/musique-lecture.png", str(pret / "pochette-abc.png"), str(pret / "fond-abc.jpg")] and len(banc.dits()) == 1


def test_le_verrou_n_attend_pas_plus_d_une_seconde(banc):
    banc.faux("magick", FAUX_MAGICK)
    banc.titre("t", "a", "pause")
    (banc.run / "igor/musique/pochette-abc.jpg").write_bytes(b"x")
    avant = time.time()
    r = banc.lance("igor-musique-verrou", "depart", "/relief.jpg", LENT="3").stdout.split()
    assert time.time() - avant < 1.8 and r == ["/pieces/musique-pause.png", "/pieces/musique-sans.png", "/relief.jpg"]


def test_verrouiller_ne_depend_jamais_de_la_musique():
    v = (NIXOS / "verrou.nix").read_text()
    script = v[v.index("verrouiller = "):v.index("hypridleConf = ")]
    assert "timeout -k 0.2 1.8 ${musique} depart" in script and script.index("export IGOR_VERROU_FOND=") < script.index("${musique} depart") < script.index("exec ${hyprlock}")
    assert "set -e" not in script and script.count("exit") == 1


def test_une_image_illisible_n_est_essayee_qu_une_fois(banc):
    banc.titre("t", "a", "lecture")
    (banc.run / "igor/musique/pochette-abc.png").write_bytes(b"x")
    banc.faux("magick", "exit 1")
    banc.lance("igor-musique-verrou", "pochette")
    assert _attend((banc.run / "igor-verrou/refus-abc").exists)
    assert banc.lance("igor-musique-verrou", "pochette").stdout.strip() == "/pieces/musique-sans.png"
    assert len(banc.dits()) == 1


@pytest.mark.parametrize("nom", ["pochette-a b.jpg", "pochette-abc.svg", "pochette-$(x).png", "pochette-.jpg"])
def test_un_fichier_etrange_n_est_jamais_ouvert(banc, nom):
    banc.titre("t", "a", "lecture")
    (banc.run / "igor/musique" / nom).write_bytes(b"x")
    banc.faux("magick")
    banc.lance("igor-musique-verrou", "pochette")
    time.sleep(.2)
    assert banc.dits() == []


def test_le_verrou_ne_montre_que_des_commandes_fixes():
    v = (NIXOS / "verrou.nix").read_text()
    assert set(re.findall(r'geste = "(\w+)"', v)) == {"precedent", "basculer", "suivant"}
    assert v.count("onclick = ${touche} ${geste}") == 1 and "igor-musique-touche verrou" in v
    assert "immediate_render" not in v and "grace" not in v          # aucun délai de grâce ajouté au passage


# --- les touches du clavier et la bordure ---

def test_les_touches_multimedia_passent_par_la_commande():
    h = (NIXOS / "hyprland.nix").read_text()
    for touche, geste in (("Prev", "precedent"), ("Play", "basculer"), ("Pause", "basculer"), ("Next", "suivant")):
        assert re.search(rf'"XF86Audio{touche}",\s+lancer\(\$\{{q "\$\{{lecteur\}} {geste}"\}}\), \{{ locked = true \}}', h), touche


def test_la_bordure_ne_prend_qu_une_couleur(banc):
    banc.faux("hyprctl")
    for faux in ("", "rouge", "be4f9", "be4f95;x", 'be4f95")', "BE4F95"):
        assert banc.lance("igor-bordure", faux, HYPRLAND_INSTANCE_SIGNATURE="x").returncode == 2
    assert banc.dits() == []
    banc.lance("igor-bordure", "be4f95", HYPRLAND_INSTANCE_SIGNATURE="x")
    banc.lance("igor-bordure", "rendre", HYPRLAND_INSTANCE_SIGNATURE="x")
    pose, rend = banc.dits()
    assert pose.startswith("hyprctl eval if not igor_bordure then") and 'rgb(be4f95)' in pose
    assert rend.startswith("hyprctl eval if igor_bordure then")


def test_hors_de_hyprland_la_bordure_ne_fait_rien(banc):
    banc.faux("hyprctl")
    assert banc.lance("igor-bordure", "be4f95").returncode == 0 and banc.dits() == []


@pytest.mark.skipif(not shutil.which("luac") and not shutil.which("luac5.4"), reason="luac absent")
def test_la_bordure_est_du_lua(banc):
    for quoi in ("be4f95", "rendre"):
        code = banc.lance("igor-bordure", quoi, IGOR_BORDURE_DIRE="1").stdout
        assert subprocess.run([shutil.which("luac5.4") or "luac", "-p", "-"], input=code, text=True).returncode == 0


def test_la_memoire_du_service_est_bornee():
    s = (NIXOS / "service.nix").read_text()
    assert 'MemoryHigh = "256M"' in s and 'MemoryMax = "384M"' in s


def test_le_paquet_apporte_le_lecteur_et_ses_commandes():
    p = (NIXOS / "paquet.nix").read_text()
    assert "mpvScripts.mpris}/share/mpv/scripts/mpris.so" in p and "IGOR_MPV_MPRIS" in p and re.search(r"^\s+mpv #", p, re.M)

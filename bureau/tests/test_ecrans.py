"""Les écrans : ce qui est retenu, l'essai de 15 secondes, et ce qui entre (ou pas) dans la configuration de Hyprland."""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time

import pytest

from test_surcouche_js import NODE, js

BUREAU = pathlib.Path(__file__).resolve().parent.parent
PROGRAMME = BUREAU / "nixos" / "machines" / "igor-ecrans.py"
avec_node = pytest.mark.skipif(NODE is None, reason="node absent")
PORTABLE = {"name": "eDP-1", "description": "BOE 0x0BCA", "model": "0x0BCA", "width": 2256, "height": 1504, "refreshRate": 59.999, "scale": 1.5, "mirrorOf": "none", "availableModes": ["2256x1504@60.00Hz"]}
EXTERNE = {"name": "HDMI-A-1", "description": 'Marque Modele"} os.execute("id") -- \\', "model": "Modele", "width": 1920, "height": 1080, "refreshRate": 60.0, "scale": 1.0, "mirrorOf": "none",
           "availableModes": ["1920x1080@60.00Hz", "2560x1440@59.95Hz", "1920x1080@60.00Hz", "2560x1440@143.97Hz", "n'importe quoi"]}


@pytest.fixture
def ecrans(tmp_path):
    bac = tmp_path / "bin"
    bac.mkdir()
    (tmp_path / "ms.json").write_text(json.dumps([EXTERNE, PORTABLE]))
    f = bac / "hyprctl"
    f.write_text(f'#!/bin/sh\necho "$@" >> "{tmp_path}/appels"\n[ "$1" = reload ] || cat "{tmp_path}/ms.json"\n')
    f.chmod(0o755)
    env = {**os.environ, "PATH": f"{bac}:{os.environ['PATH']}", "XDG_CONFIG_HOME": str(tmp_path / "conf"), "IGOR_ECRANS_DELAI": "0.6"}

    def lancer(*args, attendre=True):
        p = subprocess.Popen([sys.executable, str(PROGRAMME), *args], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if not attendre:
            return p
        out, err = p.communicate(timeout=30)
        return p.returncode, out, err
    lancer.lua = lambda: (tmp_path / "conf/hypr/igor-ecrans.lua").read_text()
    lancer.choix = tmp_path / "conf/igor-ecrans"
    lancer.env = env
    return lancer


def essai_puis_garder(ecrans, *args):
    ecrans.env["IGOR_ECRANS_DELAI"] = "10"
    p = ecrans("regler", *args, attendre=False)
    fin = time.monotonic() + 8
    while not (ecrans.choix / "avant.json").exists() and p.poll() is None and time.monotonic() < fin:
        time.sleep(0.02)
    assert ecrans("garder")[0] == 0
    p.communicate(timeout=20)
    return p.returncode


def test_la_liste_met_le_portable_d_abord_et_range_les_resolutions(ecrans):
    l = json.loads(ecrans("liste")[1])
    assert [e["titre"] for e in l] == ["Portable", "Modele"] and l[0]["interne"]
    assert l[1]["modes"] == ["2560x1440@143.97", "2560x1440@59.95", "1920x1080@60.00"]
    assert "1.25" in l[1]["echelles"] and "1.75" not in l[1]["echelles"]     # 1920/1.75 ne tombe pas juste


def test_trois_ecrans_ont_chacun_leur_ligne_et_leurs_choix(ecrans, tmp_path):
    jumeau = {**EXTERNE, "name": "DP-2", "description": "Marque Modele 2"}
    (tmp_path / "ms.json").write_text(json.dumps([EXTERNE, PORTABLE, jumeau]))
    assert [e["titre"] for e in json.loads(ecrans("liste")[1])] == ["Portable", "Modele (DP-2)", "Modele (HDMI-A-1)"]
    ecrans("regler", "HDMI-A-1", "place=gauche")
    ecrans("regler", "DP-2", "place=dessus")
    assert [e["place"] for e in json.loads(ecrans("liste")[1])] == ["droite", "dessus", "gauche"]
    assert "auto-left" in ecrans.lua() and "auto-up" in ecrans.lua()


def test_la_place_se_pose_tout_de_suite_et_se_retient(ecrans):
    assert ecrans("regler", "HDMI-A-1", "place=gauche")[0] == 0
    assert 'position = "auto-left"' in ecrans.lua() and "mirror" not in ecrans.lua()
    assert json.loads(ecrans("liste")[1])[1]["place"] == "gauche"


def test_sans_reponse_la_resolution_d_avant_revient(ecrans):
    ecrans("regler", "HDMI-A-1", "place=gauche")
    assert ecrans("regler", "HDMI-A-1", "mode=2560x1440@59.95")[0] == 4
    assert "2560x1440" not in ecrans.lua() and "auto-left" in ecrans.lua()
    assert not (ecrans.choix / "avant.json").exists()


def test_garder_retient_la_resolution(ecrans):
    assert essai_puis_garder(ecrans, "HDMI-A-1", "mode=2560x1440@59.95") == 0
    assert 'mode = "2560x1440@59.95"' in ecrans.lua()


def test_recopier_vise_l_ecran_du_portable(ecrans):
    assert essai_puis_garder(ecrans, "HDMI-A-1", "recopie=oui") == 0
    assert 'mirror = "eDP-1"' in ecrans.lua()
    assert ecrans("regler", "HDMI-A-1", "recopie=non")[0] == 0
    assert "mirror" not in ecrans.lua()


def test_la_surcouche_tuee_pendant_l_essai_ne_l_empeche_pas_de_finir(ecrans):
    ecrans.env["IGOR_ECRANS_DELAI"] = "1.5"
    p = ecrans("regler", "HDMI-A-1", "mode=2560x1440@59.95", attendre=False)
    fin = time.monotonic() + 8
    while not (ecrans.choix.parent / "hypr/igor-ecrans.lua").exists() and time.monotonic() < fin:
        time.sleep(0.02)
    p.kill()
    p.wait()
    assert "os.time() <" in ecrans.lua()
    while (ecrans.choix / "avant.json").exists() and time.monotonic() < fin:
        time.sleep(0.05)
    assert "2560x1440" not in ecrans.lua() and "os.time" not in ecrans.lua()


@pytest.mark.skipif(not (shutil.which("lua") or shutil.which("luajit")), reason="lua absent")
@pytest.mark.parametrize("heure, attendu", [(0, "2560x1440@59.95"), (3600, "1920x1080@60.00")])
def test_le_fichier_d_un_essai_oublie_rend_l_ancien_affichage(ecrans, tmp_path, heure, attendu):
    """Portable éteint pendant l'essai : la session suivante relit le même fichier, plus tard."""
    assert essai_puis_garder(ecrans, "HDMI-A-1", "mode=1920x1080@60.00") == 0
    ecrans.env["IGOR_ECRANS_DELAI"] = "20"
    p = ecrans("regler", "HDMI-A-1", "mode=2560x1440@59.95", attendre=False)
    fin = time.monotonic() + 8
    while "os.time" not in ecrans.lua() and time.monotonic() < fin:
        time.sleep(0.02)
    (tmp_path / "essai.lua").write_text(ecrans.lua())
    ecrans("garder")
    p.communicate(timeout=20)
    code = f"local t=os.time; os.time=function() return t()+{heure} end; hl={{monitor=function(m) print(m.mode) end}}; dofile('{tmp_path}/essai.lua')"
    assert subprocess.run([shutil.which("lua") or shutil.which("luajit"), "-e", code], capture_output=True, text=True).stdout.split() == [attendu]


def test_un_guillemet_dans_le_nom_ne_perd_pas_les_reglages_et_deux_jumeaux_restent_distincts(ecrans, tmp_path):
    (tmp_path / "ms.json").write_text(json.dumps([PORTABLE, {**EXTERNE, "description": 'Dell 27" X'}]))
    ecrans("regler", "HDMI-A-1", "place=gauche")
    assert 'output = "desc:Dell 27"' in ecrans.lua()
    jumeau = {**EXTERNE, "description": "Sans numero"}
    (tmp_path / "ms.json").write_text(json.dumps([PORTABLE, jumeau, {**jumeau, "name": "DP-2"}]))
    ecrans("regler", "DP-2", "place=dessus")
    assert 'output = "DP-2"' in ecrans.lua() and "Sans numero" not in ecrans.lua()


def test_un_essai_coupe_net_est_defait_a_la_lecture_suivante(ecrans):
    ecrans.env["IGOR_ECRANS_DELAI"] = "20"
    p = ecrans("regler", "HDMI-A-1", "mode=2560x1440@59.95", attendre=False)
    fin = time.monotonic() + 8
    while time.monotonic() < fin and not (ecrans.choix / "choix.json").exists():
        time.sleep(0.02)
    assert ecrans("regler", "HDMI-A-1", "place=gauche")[0] == 3      # un seul essai à la fois
    p.kill(); p.communicate()
    ecrans("liste")
    assert "2560x1440" not in ecrans.lua()


@pytest.mark.parametrize("args", [("HDMI-A-1", "mode=9999x9999@60"), ("HDMI-A-1", "echelle=1.75"), ("HDMI-A-1", 'mode=1"}'), ("eDP-1", "place=gauche"), ("eDP-1", "recopie=oui"), ("DP-9", "place=gauche"), ("HDMI-A-1", "disabled=true")])
def test_ce_que_l_ecran_ne_propose_pas_est_refuse(ecrans, args):
    assert ecrans("regler", *args)[0] == 2
    assert not (ecrans.choix / "choix.json").exists()


def test_le_nom_d_un_ecran_ne_sort_jamais_de_sa_chaine_lua(ecrans):
    ecrans("regler", "HDMI-A-1", "place=dessus")
    ligne = ecrans.lua().splitlines()[1]
    assert ligne == 'hl.monitor({ output = "desc:Marque Modele", mode = "preferred", position = "auto-up", scale = "auto" })'


@avec_node
@pytest.mark.parametrize("demande, bon", [("place=gauche", True), ("mode=1920x1080@60.00", True), ("mode=auto", True), ("echelle=1.333333", True), ("place=ici", False), ("mode=1920x1080@60; id", False), ("", False), (None, False)])
def test_la_surcouche_ne_passe_que_des_demandes_connues(demande, bon):
    assert js("ecrans.js", "commande", "HDMI-A-1", demande) == (["igor-ecrans", "regler", "HDMI-A-1", demande] if bon else None)
    assert js("ecrans.js", "commande", "--x y", demande) is None


@avec_node
def test_une_place_ne_demande_pas_de_confirmation_une_resolution_oui():
    assert [js("ecrans.js", "aConfirmer", d) for d in ("place=gauche", "recopie=non", "recopie=oui", "mode=auto", "echelle=1.5")] == [False, False, True, True, True]

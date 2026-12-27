"""Les machines d'un geste : la liste, ce qu'on peut lancer, le clic droit, et la place dans le lanceur."""
import json
import os
import pathlib
import subprocess
import sys

import pytest

from test_surcouche_js import NODE, js

BUREAU = pathlib.Path(__file__).resolve().parent.parent
PROGRAMME = BUREAU / "nixos" / "machines" / "igor-machines.py"
A = "11111111-2222-4333-8444-555555555555"
avec_node = pytest.mark.skipif(NODE is None, reason="node absent")


@pytest.fixture
def poste(tmp_path):
    q = tmp_path / "conf" / "libvirt" / "qemu"
    q.mkdir(parents=True)
    (q / "debian13.xml").write_text(f"<!-- libvirt --><domain type='kvm'><name>debian13</name><uuid>{A}</uuid><title>Banque &amp; impôts</title></domain>")
    (q / "casse.xml").write_text("<domain><name>x")
    (q / "piege.xml").write_text("<domain><name>x</name><uuid>--help</uuid></domain>")
    marche = tmp_path / "run" / "libvirt" / "qemu" / "run"
    marche.mkdir(parents=True)
    bac = tmp_path / "bin"
    bac.mkdir()
    for nom in ("igor-jetable", "igor-jetable-lien", "igor-jetable-tor", "igor-navigateur-banque", "igor-whonix", "gnome-boxes", "notify-send"):
        f = bac / nom
        f.write_text(f'#!/bin/sh\nprintf "%s\\n" {nom} "$@" >> "{tmp_path}/lance"\n[ ! -e "{tmp_path}/echec-{nom}" ] || {{ echo "pas <possible>" >&2; exit 1; }}\n')
        f.chmod(0o755)

    def lancer(*args, installes="jetable tor banque boxes"):
        env = {**os.environ, "PATH": f"{bac}:{os.environ['PATH']}", "XDG_CONFIG_HOME": str(tmp_path / "conf"), "XDG_RUNTIME_DIR": str(tmp_path / "run"), "IGOR_MACHINES": installes}
        r = subprocess.run([sys.executable, str(PROGRAMME), *args], env=env, capture_output=True, text=True, timeout=30)
        f = tmp_path / "lance"
        return r, f.read_text().splitlines() if f.exists() else []
    lancer.dossier, lancer.marche = tmp_path, marche
    return lancer


def test_la_liste_montre_les_machines_gardees_puis_les_autres(poste):
    l = json.loads(poste("liste")[0].stdout)
    assert [m["id"] for m in l] == [A, "jetable", "jetable-reseau", "lien", "tor", "banque", "creer"]
    assert (l[0]["nom"], l[0]["marche"]) == ("Banque & impôts", False)
    assert "igor-suite vm" in l[4]["detail"]             # Whonix sans ses images : la ligne dit quoi faire
    (poste.marche / "debian13.xml").touch()
    assert json.loads(poste("liste")[0].stdout)[0]["detail"] == "En marche"


def test_la_passerelle_s_allume_ou_s_eteint_selon_ce_qu_elle_fait(poste, tmp_path):
    os.environ["IGOR_MACHINES_IMAGES"] = str(tmp_path)
    try:
        for i in ("passerelle", "poste"):
            (tmp_path / f"{i}.qcow2").touch()
        for code, voulu in ((0, ["tor-arreter", "tor-redemarrer"]), (3, ["tor-allumer"])):
            f = tmp_path / "bin" / "systemctl"
            f.write_text(f"#!/bin/sh\nexit {code}\n")
            f.chmod(0o755)
            assert [m["id"] for m in json.loads(poste("liste", installes="tor")[0].stdout)] == ["tor", *voulu, "tor-maj-passerelle", "tor-maj-poste"]
    finally:
        del os.environ["IGOR_MACHINES_IMAGES"]


def test_seul_ce_qui_est_installe_est_montre_et_se_lance(poste):
    assert [m["id"] for m in json.loads(poste("liste", installes="banque")[0].stdout)] == ["banque"]
    r, lance = poste("ouvrir", "jetable", installes="banque")
    assert r.returncode == 2 and lance == []


@pytest.mark.parametrize("ident, attendu", [("jetable", ["igor-jetable"]), ("jetable-reseau", ["igor-jetable", "--reseau"]), ("tor", ["igor-jetable-tor"]), ("tor-allumer", ["igor-whonix", "demarrer"]), ("tor-arreter", ["igor-whonix", "arreter"]), ("tor-redemarrer", ["igor-whonix", "redemarrer"]), ("tor-maj-poste", ["igor-whonix", "maj", "poste"]),
                                            ("banque", ["igor-navigateur-banque"]), ("creer", ["gnome-boxes"]), (A, ["gnome-boxes", "--open-uuid", A])])
def test_chaque_machine_a_sa_commande_fixe(poste, ident, attendu):
    assert poste("ouvrir", ident)[1] == attendu


@pytest.mark.parametrize("piege", ["--help", "", "jetable; id", "11111111-2222-4333-8444-000000000000", "../x"])
def test_un_identifiant_inconnu_ne_lance_rien(poste, piege):
    r, lance = poste("ouvrir", piege)
    assert r.returncode == 2 and lance == []


def test_un_fichier_au_nom_piege_reste_un_argument(poste):
    assert poste("fichier", "/tmp/--reseau; id.pdf")[1] == ["igor-jetable", "--", "/tmp/--reseau; id.pdf"]


def test_un_echec_se_dit_par_une_notification(poste):
    (poste.dossier / "echec-igor-jetable-tor").touch()
    r, lance = poste("ouvrir", "tor")
    assert r.returncode == 1 and lance[1:] == ["notify-send", "--app-name=Igor", "--", "Navigateur Tor jetable", "pas &lt;possible>"]


@avec_node
@pytest.mark.parametrize("ident, bon", [("jetable", True), ("jetable-reseau", True), (A, True), ("--help", False), ("a b", False), ("", False), (None, False), (3, False), (A + "\n", False)])
def test_la_surcouche_ne_passe_qu_un_identifiant_strict(ident, bon):
    assert js("machines.js", "commande", ident) == (["igor-machines", "ouvrir", ident] if bon else None)


LISTE = [{"id": A, "nom": "Banque", "detail": "En marche"}, {"id": "tor", "nom": "Navigateur Tor jetable", "detail": "Whonix, tout par Tor"}]


@avec_node
@pytest.mark.parametrize("texte, combien", [("vm", 2), ("VM ", 2), ("mach", 2), ("machines", 2), ("virtu", 2), ("ma", 0), ("tor", 1), ("whonix", 1), ("banq", 1), ("ban", 1), ("firefox", 0), ("", 0), (None, 0)])
def test_le_lanceur_trouve_les_machines(texte, combien):
    assert len(js("machines.js", "pour", texte, LISTE)) == combien


@avec_node
@pytest.mark.parametrize("texte", ["", "{}", "[1, null, {\"id\": \"--x\", \"nom\": \"a\"}, {\"id\": \"tor\"}]"])
def test_une_liste_abimee_ne_montre_rien(texte):
    assert js("machines.js", "lire", texte) == []


def test_le_raccourci_est_le_meme_partout():
    assert '["Les machines", ["Super", "O"]]' in (BUREAU / "surcouche/panneaux/Raccourcis.js").read_text()
    assert 'hl.bind("SUPER + O", lancer(${surcouche "machines"}))' in (BUREAU / "nixos/hyprland.nix").read_text()


def test_le_clic_droit_dans_firefox_ne_vaut_que_pour_un_lien_web():
    t = (BUREAU / "nixos/machines/firefox-igor.js").read_text()
    assert t.startswith("//")                       # la première ligne d'un tel fichier est ignorée par Firefox
    assert "/^https?:\\/\\//i.test(g.linkURL" in t and 'runwAsync(["lien", lien], 2)' in t


@avec_node
def test_entree_ne_ferme_jamais_tor_d_elle_meme():
    arret = [{"id": "tor-redemarrer", "nom": "Redémarrer la passerelle Tor"}, {"id": "tor-arreter", "nom": "Éteindre la passerelle Tor"}]
    assert js("machines.js", "parDefaut", arret) is None and js("machines.js", "parDefaut", []) is None
    assert js("machines.js", "parDefaut", arret + LISTE)["id"] == A
    q = (BUREAU / "surcouche/panneaux/Lanceur.qml").read_text()
    assert "machines[0]" not in q

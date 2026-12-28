"""Les machines d'un geste : la liste, ce qu'on peut lancer, le clic droit, et la place dans le lanceur."""
import json
import os
import pathlib
import socket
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
    for nom in ("igor-jetable", "igor-jetable-lien", "igor-jetable-tor", "igor-navigateur-banque", "igor-whonix", "gnome-boxes", "notify-send", "zenity"):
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
    assert [m["id"] for m in l] == [A, "jetable-fichier", "jetable", "jetable-reseau", "lien", "tor", "banque", "creer", "creer-iso"]
    assert (l[0]["nom"], l[0]["marche"]) == ("Banque & impôts", False)
    assert "igor-suite vm" in l[5]["detail"]             # Whonix sans ses images : la ligne dit quoi faire
    (poste.marche / "debian13.xml").touch()
    assert json.loads(poste("liste")[0].stdout)[0]["detail"] == "Allumée"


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


def _choix(poste, chemin):
    f = poste.dossier / "bin" / "zenity"
    f.write_text(f"#!/bin/sh\nprintf '%s\\n' '{chemin}'\n" if chemin else "#!/bin/sh\nexit 1\n")
    f.chmod(0o755)


@pytest.mark.parametrize("ident, attendu", [("jetable-fichier", ["igor-jetable", "--"]), ("creer-iso", ["gnome-boxes"])])
def test_un_fichier_se_choisit_puis_s_ouvre(poste, ident, attendu):
    f = poste.dossier / "--piège; id.iso"
    f.touch()
    _choix(poste, f)
    assert poste("ouvrir", ident)[1] == [*attendu, str(f)]


@pytest.mark.parametrize("ident", ["jetable-fichier", "creer-iso"])
@pytest.mark.parametrize("chemin", [None, "relatif.iso", "/n/existe/pas"])
def test_sans_fichier_choisi_rien_ne_s_ouvre(poste, ident, chemin):
    _choix(poste, chemin)
    r, lance = poste("ouvrir", ident)
    assert lance == [] and r.returncode == 0


def _prise(dossier):
    dossier.mkdir(parents=True)
    s = socket.socket(socket.AF_UNIX)
    ici = os.getcwd()
    os.chdir(dossier)                    # un chemin de prise est court (108 caractères)
    try:
        s.bind("wayland-0")
    finally:
        os.chdir(ici)
    s.listen(4)
    return s


def test_ce_qui_est_ouvert_se_voit_et_un_reste_ne_trompe_pas(poste):
    def ouverts():
        return {m["id"] for m in json.loads(poste("liste")[0].stdout) if m["marche"]}
    c = poste.dossier / "run" / "igor-cloisons"
    assert ouverts() == set()
    prises = [_prise(c / "navigateur-isole"), _prise(c / "jetable.aaaaaaaa")]
    assert ouverts() == {"banque", "jetable-fichier"}
    prises.append(_prise(c / "jetable.bbbbbbbb"))
    (c / "jetable.bbbbbbbb" / "reseau").touch()
    assert ouverts() == {"banque", "jetable-fichier", "jetable-reseau"}
    for s in prises:
        s.close()                        # tué net : le dossier reste, plus personne n'écoute
    assert ouverts() == set()


def test_l_etat_des_mises_a_jour(poste, tmp_path):
    d = tmp_path / "maj"
    nom = "a" * 32 + "-igor-jetable-interieur"
    os.environ["IGOR_MACHINES_MAJ"] = str(d)
    os.environ["IGOR_MACHINES_SUIVIES"] = nom
    try:
        assert json.loads(poste("maj")[0].stdout) is None
        d.mkdir()
        (d / "installe").touch()
        assert json.loads(poste("maj")[0].stdout)["verifie"] == 0
        (d / "verifie").write_text("1798480000\n")
        (d / "cause").write_text("place\n")
        r = json.loads(poste("maj")[0].stdout)
        assert (r["verifie"], r["cause"]) == (1798480000, "place") and r["installe"] > 0
        assert r["attente"] is True
        (d / nom).symlink_to("/nix/store/x")
        assert json.loads(poste("maj")[0].stdout)["attente"] is False
        os.environ["IGOR_MACHINES_SUIVIES"] = ""
        assert json.loads(poste("maj")[0].stdout) is None
        os.environ["IGOR_MACHINES_SUIVIES"] = nom
        (d / "verifie").write_text("$(id)")
        (d / "cause").write_text("<b>x</b>")
        r = json.loads(poste("maj")[0].stdout)
        assert (r["verifie"], r["cause"]) == (0, "")
    finally:
        del os.environ["IGOR_MACHINES_MAJ"], os.environ["IGOR_MACHINES_SUIVIES"]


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
    assert r.returncode == 1 and lance[1:] == ["notify-send", "--app-name=Igor", "--", "Navigateur Tor", "pas &lt;possible>"]


@avec_node
@pytest.mark.parametrize("ident, bon", [("jetable", True), ("jetable-reseau", True), (A, True), ("--help", False), ("a b", False), ("", False), (None, False), (3, False), (A + "\n", False)])
def test_la_surcouche_ne_passe_qu_un_identifiant_strict(ident, bon):
    assert js("machines.js", "commande", ident) == (["igor-machines", "ouvrir", ident] if bon else None)


LISTE = [{"id": A, "nom": "Banque", "detail": "En marche"}, {"id": "tor", "nom": "Navigateur Tor", "detail": "Whonix, tout par Tor"}]


@avec_node
@pytest.mark.parametrize("texte, combien", [("vm", 2), ("VM ", 2), ("mach", 2), ("machines", 2), ("virtu", 2), ("ma", 0), ("tor", 1), ("whonix", 1), ("banq", 1), ("ban", 1), ("firefox", 0), ("", 0), (None, 0)])
def test_le_lanceur_trouve_les_machines(texte, combien):
    assert len(js("machines.js", "pour", texte, LISTE)) == combien


@avec_node
@pytest.mark.parametrize("texte", ["", "{}", "[1, null, {\"id\": \"--x\", \"nom\": \"a\"}, {\"id\": \"tor\"}]"])
def test_une_liste_abimee_ne_montre_rien(texte):
    assert js("machines.js", "lire", texte) == []


def test_le_raccourci_est_le_meme_partout():
    assert '["Machines virtuelles", ["Super", "O"]]' in (BUREAU / "surcouche/panneaux/Raccourcis.js").read_text()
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


# ----- le panneau « Machines virtuelles » (croquis 228) -----
def _liste(*ids):
    return [{"id": i, "nom": i, "detail": "", "marche": i in ("banque", A), "groupe": "Permanentes" if i == A else ""} for i in ids]


@avec_node
def test_le_panneau_dit_ce_que_chaque_machine_atteint():
    c = js("machines.js", "cartes", _liste(A, "jetable-fichier", "jetable", "jetable-reseau", "lien", "tor", "banque", "creer", "creer-iso"), "")
    assert [(x["titre"], x["id"]) for x in c] == [("Machine jetable", "jetable-fichier"), ("Navigateur jetable", "jetable-reseau"), ("Navigateur Tor", "tor"), ("Navigateur isolé", "banque"), (A, A)]
    acces = {x["id"]: [(a["mot"], a["oui"]) for a in x["acces"]] for x in c}
    assert acces["jetable-fichier"] == [("Internet", False), ("Maison", False), ("Copie du fichier", True)]
    assert acces["jetable-reseau"] == [("Internet", True), ("Maison", False), ("Fichiers", False)]
    assert acces["tor"] == [("Tor", True), ("Maison", False), ("Fichiers", False)]
    assert acces["banque"] == [("Internet", True), ("Maison", True), ("Fichiers", False)]
    assert acces[A] == [("Internet", True), ("Maison", True), ("Partage", True)]
    assert {x["id"]: x["garde"] for x in c} == {"jetable-fichier": False, "jetable-reseau": False, "tor": False, "banque": True, A: True}
    assert [x["etat"] for x in c] == ["", "", "", "Ouvert", "Allumée"]
    assert [x["bouton"]["id"] for x in c] == ["jetable-fichier", "lien", "tor", "banque", A]


@avec_node
def test_le_panneau_ne_montre_que_ce_qui_est_installe():
    assert [x["id"] for x in js("machines.js", "cartes", _liste("banque"), "")] == ["banque"] and js("machines.js", "cartes", [], "") == []


@avec_node
@pytest.mark.parametrize("etat, postes, mot, bouton", [
    ("absent", 0, "", "tor"), ("reliee", 0, "", "tor"), ("repos", 0, "", "tor"), ("reliee", 1, "Ouvert", "tor"), ("arret", 1, "Ouvert", "tor"),
    ("arret", 0, "Passerelle éteinte", "tor"), ("demarre", 0, "Démarrage", "tor"), ("coupee", 0, "Tunnel coupé", "page-whonix"), ("bloquee", 0, "Tor bloqué", "page-whonix")])
def test_la_carte_tor_dit_l_etat_de_la_passerelle(etat, postes, mot, bouton):
    c = js("machines.js", "cartes", _liste("tor"), {"etat": etat, "postes": postes})[0]
    assert (c["etat"], c["bouton"]["id"]) == (mot, bouton)


def test_un_double_appui_n_ouvre_rien():
    t = (BUREAU / "surcouche/panneaux/PanneauMachines.qml").read_text()
    assert "if (!ouvert || retenue.running) return;" in t and "retenue.restart()" in t


JOUR = 86400


@avec_node
@pytest.mark.parametrize("maj, mot, ton", [
    (None, "", ""),
    ({"verifie": 0, "installe": 10 * JOUR, "cause": ""}, "Mise à jour en attente", ""),
    ({"verifie": 10 * JOUR, "installe": 1, "cause": ""}, "À jour", "vert"),
    ({"verifie": 10 * JOUR, "installe": 1, "cause": "", "attente": True}, "Mise à jour en attente", ""),
    ({"verifie": 8 * JOUR, "installe": 1, "cause": "reseau"}, "Vérifié il y a 2 jours", ""),
    ({"verifie": 2 * JOUR, "installe": 1, "cause": "place"}, "Mise à jour en retard de 8 jours : disque plein", "ambre"),
    ({"verifie": 0, "installe": 1, "cause": "construction"}, "Mise à jour en retard de 10 jours : échec de préparation", "ambre"),
    ({"verifie": 99 * JOUR, "installe": 1, "cause": ""}, "Mise à jour en attente", ""),
])
def test_le_panneau_dit_si_les_mises_a_jour_se_font(maj, mot, ton):
    assert js("machines.js", "majMot", maj, 10 * JOUR + 60) == {"mot": mot, "ton": ton}


def test_super_o_et_le_lanceur_ouvrent_le_panneau():
    assert 'function machines(): void { Bureau.basculer("machines"); }' in (BUREAU / "surcouche/Commandes.qml").read_text()
    lanceur = (BUREAU / "surcouche/panneaux/Lanceur.qml").read_text()
    assert 'entrer("machines")' not in lanceur and lanceur.count('Bureau.ouvrir("machines")') == 1
    assert 'Machines {' in (BUREAU / "surcouche/panneaux/Calque.qml").read_text().replace("PanneauMachines {", "Machines {")

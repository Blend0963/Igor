"""Les règles pures de la surcouche (JavaScript, lues aussi par QML) : ouvrir un fichier, USBGuard.

Elles sont essayées avec node ; sans node, ces essais sont passés (et le disent)."""

import json
import pathlib
import shutil
import subprocess

import pytest

SERVICES = pathlib.Path(__file__).resolve().parent.parent / "surcouche" / "services"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node absent : règles JavaScript de la surcouche non essayées")

LANCEUR = """
const fs = require("fs"), vm = require("vm");
const bac = {};
vm.createContext(bac);
vm.runInContext(fs.readFileSync(process.argv[1], "utf8"), bac);
const [nom, args] = JSON.parse(fs.readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify({ r: bac[nom](...args) }));
"""


def js(fichier, fonction, *args):
    r = subprocess.run([NODE, "-e", LANCEUR, str(SERVICES / fichier)], input=json.dumps([fonction, list(args)]),
                       capture_output=True, text=True, timeout=30, check=True)
    return json.loads(r.stdout).get("r")


# ----- ouvrir un fichier trouvé par le lanceur -----

@pytest.mark.parametrize("nom", [
    "outil.desktop", "OUTIL.DESKTOP", "facture.pdf.desktop", "script.sh", "a.py", "jeu.AppImage", "x.exe", "x.jar",
    "paquet.deb", "installer.run", "truc.desktop ", "truc.desktop.", "ruse.sh/", "x.command", "x.ps1",
])
def test_un_lanceur_un_script_ou_un_programme_ouvre_son_dossier(nom):
    chemin = "/dossier/Téléchargements/" + nom
    assert js("ouvrir.js", "risque", chemin) is True
    assert js("ouvrir.js", "commande", {"chemin": chemin, "estDossier": False}) == ["xdg-open", "/dossier/Téléchargements"]


@pytest.mark.parametrize("nom", ["plan.pdf", "notes.txt", "photo.JPG", "sans-suffixe", "desktop", "sh", ".desktop.txt", "mon.desktop.pdf"])
def test_un_fichier_ordinaire_s_ouvre_seulement_s_il_n_est_pas_executable(nom):
    chemin = "/dossier/Documents/" + nom
    c = js("ouvrir.js", "commande", {"chemin": chemin, "estDossier": False})
    # Le texte de sh est constant ; les chemins ne sont que des arguments, à leur place.
    assert c[:2] == ["sh", "-c"] and c[3:] == ["igor-ouvrir", chemin, "/dossier/Documents"]
    assert "$1" in c[2] and "$2" in c[2] and chemin not in c[2] and "-x" in c[2]


def test_le_texte_de_sh_ne_contient_jamais_le_chemin():
    piege = '/dossier/Notes/a"; touch PIRATE; $(touch PIRATE) `x`.txt'
    c = js("ouvrir.js", "commande", {"chemin": piege, "estDossier": False})
    assert c[4] == piege and "PIRATE" not in c[2] and len(c) == 6


def test_le_texte_de_sh_ouvre_le_dossier_d_un_fichier_executable(tmp_path):
    """Le vrai texte, lancé par le vrai sh, avec un faux xdg-open qui note ce qu'il reçoit."""
    journal = tmp_path / "ouvert"
    faux = tmp_path / "bin"
    faux.mkdir()
    (faux / "xdg-open").write_text(f'#!/bin/sh\nprintf "%s\\n" "$#" "$1" >> "{journal}"\n')
    (faux / "xdg-open").chmod(0o755)
    dossier = tmp_path / "Mes fichiers $(touch PIRATE)"
    dossier.mkdir()
    ordinaire, programme = dossier / "plan.pdf", dossier / "outil"
    ordinaire.write_text("x")
    programme.write_text("#!/bin/sh\ntouch PIRATE\n")
    programme.chmod(0o755)
    env = {"PATH": f"{faux}:/usr/bin:/bin"}
    for f in (ordinaire, programme, dossier / "disparu.txt"):
        c = js("ouvrir.js", "commande", {"chemin": str(f), "estDossier": False})
        subprocess.run(c, env=env, cwd=tmp_path, check=True, timeout=10)
    assert journal.read_text().splitlines() == ["1", str(ordinaire), "1", str(dossier), "1", str(dossier)]
    assert not list(tmp_path.rglob("PIRATE"))


def test_un_dossier_s_ouvre_lui_meme():
    assert js("ouvrir.js", "commande", {"chemin": "/dossier/Documents/x.sh", "estDossier": True}) == ["xdg-open", "/dossier/Documents/x.sh"]


# ----- USBGuard -----

LISTE = '''12: block id 1234:5678 serial "0001" name "Clé de 32 Go" hash "abc=" parent-hash "def=" via-port "1-2" with-interface 08:06:50 with-connect-type "hotplug"
13: block id 046d:c31c serial "" name "Clavier <b>USB</b>" hash "x" parent-hash "y" via-port "1-3" with-interface { 03:01:01 03:00:00 08:06:50 } with-connect-type "hotplug"
14: allow id 1d6b:0002 serial "" name "xHCI" hash "x" parent-hash "y" via-port "usb1" with-interface 09:00:00 with-connect-type ""
'''


def test_les_appareils_bloques_sont_lus_avec_ce_qu_ils_pretendent_etre():
    assert js("usb.js", "bloques", LISTE) == [
        {"numero": 12, "nom": "Clé de 32 Go", "genres": "stockage", "empreinte": "abc="},
        {"numero": 13, "nom": "Clavier  b USB /b".replace("  ", " "), "genres": "clavier ou souris, stockage", "empreinte": "x"},
    ]


def test_un_clavier_n_est_jamais_tu_meme_annonce_en_dernier_parmi_beaucoup():
    """Un appareil qui annonce son, imprimante, stockage, caméra PUIS clavier : « clavier » est dit, et en premier."""
    ligne = '7: block id 1:2 serial "" name "Enceinte" hash "h" via-port "1" with-interface { 01:01:00 07:01:02 08:06:50 0e:01:00 e0:01:01 0b:00:00 09:00:00 ff:00:00 02:02:01 06:01:01 03:01:01 }'
    g = js("usb.js", "bloques", ligne)[0]["genres"]
    assert g.startswith("clavier ou souris, réseau ou modem, stockage")
    for genre in ["son", "imprimante", "caméra", "sans fil", "lecteur de carte à puce", "concentrateur", "interface propre au fabricant", "appareil photo"]:
        assert genre in g
    c = js("usb.js", "corps", {"genres": g})
    assert "clavier ou souris" in c and "saisir du texte à votre place" in c


def test_une_classe_inconnue_ou_absente_est_dite_aussi():
    assert js("usb.js", "bloques", '8: block id 1:2 name "x" hash "h" with-interface { 08:06:50 dc:01:01 }')[0]["genres"] == "stockage, genre inconnu (classe dc)"
    sans = js("usb.js", "bloques", '9: block id 1:2 name "x" hash "h"')[0]
    assert sans["genres"] == "" and "Type non déclaré" in js("usb.js", "corps", sans)
    assert "saisir du texte à votre place" not in js("usb.js", "corps", {"genres": "stockage"})


def test_le_bouton_n_autorise_que_l_appareil_annonce_pas_un_autre_qui_aurait_pris_son_numero():
    """Le démon redémarre, les numéros repartent : le 12 d'une vieille notification peut être un autre appareil."""
    assert js("usb.js", "encoreLeMeme", LISTE, 12, "abc=") is True
    assert js("usb.js", "encoreLeMeme", LISTE, 13, "x") is True
    autre = LISTE.replace('hash "abc="', 'hash "zzz="')
    assert js("usb.js", "encoreLeMeme", autre, 12, "abc=") is False
    assert js("usb.js", "encoreLeMeme", LISTE, 14, "x") is False          # autorisé depuis : plus dans les bloqués
    assert js("usb.js", "encoreLeMeme", LISTE, 99, "abc=") is False
    assert js("usb.js", "encoreLeMeme", "", 12, "abc=") is False
    # Sans empreinte lisible, on ne peut pas reconnaître l'appareil : refus.
    assert js("usb.js", "encoreLeMeme", '12: block id 1:2 name "x"', 12, "") is False


def test_un_nom_hostile_est_nettoye_et_borne():
    nom = js("usb.js", "nom", "Cl\u202eavier\x1b[31m\n<img src=x>&amp;\u200b" + "A" * 300)
    assert len(nom) <= 48
    for interdit in "\u202e\x1b\n<>&\u200b":
        assert interdit not in nom
    assert js("usb.js", "nom", "") == "appareil sans nom"
    assert js("usb.js", "nom", "\u202e\u200b \n") == "appareil sans nom"
    assert js("usb.js", "nom", None) == "appareil sans nom"


def test_un_nom_ne_peut_pas_se_faire_passer_pour_une_autre_ligne_ni_un_autre_champ():
    # Un nom qui contient de quoi imiter la suite de la règle, un numéro, ou des interfaces rassurantes.
    hostile = '15: block id 1:2 serial "" name "x\\" with-interface 08:06:50 name \\"Souris" hash "h" via-port "1" with-interface 03:01:01'
    assert js("usb.js", "bloques", hostile) == [{"numero": 15, "nom": 'x" with-interface 08:06:50 name "Souris', "genres": "clavier ou souris", "empreinte": "h"}]
    # Ce qui ne commence pas exactement par « <numéro>: block » n'est rien.
    for ligne in ['name "x"\n99: allow id 1:2 name "y"', ' 12: block id 1:2 name "x"', '-1: block name "x"', '1234567: block name "x"',
                  '0: block name "x"', '12; block name "x"', "", "12: blocked"]:
        assert js("usb.js", "bloques", ligne) == [], ligne
    assert js("usb.js", "bloques", None) == []


def test_huit_appareils_au_plus():
    assert len(js("usb.js", "bloques", "".join(f'{i}: block id 1:2 name "n{i}"\n' for i in range(1, 40)))) == 8


@pytest.mark.parametrize("v", ["12; reboot", "12 -p", "-p", "--permanent", "", " 12", "12\n", "1e3", "0x10", "1234567", "0", "-1", 1.5, None, True, [], {},
                               'allow id 1:2', "*", "12 13"])
def test_seul_un_entier_donne_une_commande(v):
    assert js("usb.js", "commandeAutoriser", v) is None


def test_la_commande_est_fixe_sans_permanence_et_passe_par_la_confirmation_d_administrateur():
    """Le compte n'a pas le droit d'autoriser : c'est polkit (pkexec) qui demande le mot de passe ou le doigt."""
    assert js("usb.js", "commandeAutoriser", 12) == ["pkexec", "usbguard", "allow-device", "12"]
    assert js("usb.js", "commandeAutoriser", "007") == ["pkexec", "usbguard", "allow-device", "7"]
    assert "-p" not in js("usb.js", "commandeAutoriser", 999999)
    # Le chemin absolu d'usbguard (donné par le module NixOS) est utilisé tel quel : pkexec remet un PATH « sûr »
    # sans le profil Nix, où un simple « usbguard » serait introuvable et l'autorisation échouerait en silence.
    assert js("usb.js", "commandeAutoriser", 12, "/nix/store/abc-usbguard/bin/usbguard") == \
        ["pkexec", "/nix/store/abc-usbguard/bin/usbguard", "allow-device", "12"]
    assert js("usb.js", "commandeAutoriser", 12, "") == ["pkexec", "usbguard", "allow-device", "12"]


def test_un_appareil_encore_bloque_apres_l_appui_est_dit():
    # L'appui retire la notification ; toute issue autre que « il est autorisé » la fait revenir, avec sa raison.
    for cause in ("verrou", "refus", "demande", "sansEffet", "erreur"):
        assert "bloqué" in js("usb.js", "echec", cause) or "verrouillé" in js("usb.js", "echec", cause)
    assert js("usb.js", "echec", "constructor") == js("usb.js", "echec", "erreur")
    qml = (SERVICES / "Usb.qml").read_text()
    assert qml.count("usb.redire(") == 3 and "id: preuve" in qml


def test_pkexec_est_demande_au_systeme():
    # NixOS ne le fournit plus d'office : sans lui, le bouton ne fait rien.
    usb = (SERVICES.parent.parent / "nixos" / "usb.nix").read_text()
    assert "enablePkexecWrapper = lib.mkIf auBureau true" in usb


def test_l_action_au_clic_d_une_notification_n_est_pas_un_bouton():
    actions = [{"identifier": "default", "text": ""}, {"identifier": "voir", "text": "Voir"}, {"identifier": "vide", "text": " "}]
    assert js("notifs.js", "boutons", actions) == [{"texte": "Voir", "rang": 1}]
    assert js("notifs.js", "auClic", actions) == 0
    assert js("notifs.js", "boutons", [{"identifier": "default", "text": "Activer"}]) == []
    # Les nôtres n'ont pas d'identifiant ; un clic les efface, sans rien lancer.
    assert js("notifs.js", "boutons", [{"text": "Vérifier"}]) == [{"texte": "Vérifier", "rang": 0}]
    assert js("notifs.js", "auClic", [{"text": "Vérifier"}]) == -1 and js("notifs.js", "boutons", None) == []

"""L'encart « empreinte ou mot de passe » : ses phrases (autorisation.js, essayé avec node) et son unité (relecture)."""
import pathlib

import pytest

from test_surcouche_js import NODE, js

RACINE = pathlib.Path(__file__).resolve().parent.parent
avec_node = pytest.mark.skipif(NODE is None, reason="node absent")
USB = "/nix/store/abc/bin/usbguard"
CONNUS = {"tunnel": True, "usbguard": USB}
UNITE, EXEC = "org.freedesktop.systemd1.manage-units", "org.freedesktop.policykit.exec"


def sujet(action, message, connus=CONNUS):
    return js("autorisation.js", "sujet", action, message, connus)


@avec_node
def test_les_gestes_du_tunnel_ont_leur_titre_et_gardent_le_nom_du_service():
    s = sujet(UNITE, "Authentication is required to start 'igor-tunnel-pause.service'.")
    assert s["titre"] != "Autorisation requise" and s["message"] == "Démarrer igor-tunnel-pause.service"
    # Sans le tunnel d'Igor, un service du même nom n'a pas droit à cette phrase.
    assert sujet(UNITE, "Authentication is required to start 'igor-tunnel-pause.service'.", {"tunnel": False, "usbguard": ""})["titre"] != s["titre"]


@avec_node
@pytest.mark.parametrize("message", [
    "Authentication is needed to run `/tmp/usbguard allow-device 3' as the super user",
    f"Authentication is needed to run `{USB} allow-device 3; id' as the super user",
    f"Authentication is needed to run `{USB} set-parameter x' as the super user",
    f"Authentication is needed to run `/bin/sh -c x' `{USB} allow-device 3' as the super user",
])
def test_une_commande_deguisee_n_a_pas_le_titre_d_usbguard(message):
    s = sujet(EXEC, message)
    assert s["titre"] != "Autoriser l'appareil USB" and s["message"].startswith("Commande : ")


@avec_node
def test_la_vraie_commande_d_usbguard_est_reconnue_et_montree_entiere():
    s = sujet(EXEC, f"Authentication is needed to run `{USB} allow-device 12' as the super user")
    assert s["titre"] == "Autoriser l'appareil USB" and s["message"] == f"Commande : {USB} allow-device 12"


@avec_node
def test_une_commande_abregee_par_le_systeme_le_dit_et_n_a_pas_le_titre_d_usbguard():
    # pkexec (polkit) : au-delà de 80 caractères, 38 au début, « ... », 37 à la fin.
    longue = "/nix/store/0123456789abcdfghijklmnpqrsvwxyz-usbguard-1.1.4/bin/usbguard allow-device 12"
    assert len(longue) > 80
    s = sujet(EXEC, f"Authentication is needed to run `{longue[:38]} ... {longue[-37:]}' as the super user")
    assert s["titre"] == "Exécuter une commande d'administrateur" and s["message"].startswith("Commande abrégée par le système : ")
    # Le chemin donné par les modules est court et stable : la commande reste entière.
    court = "/run/current-system/sw/bin/usbguard"
    assert len(f"{court} allow-device 123456") <= 80
    for f in ["autorisation.nix", "outils.nix"]:
        assert court in (RACINE / "nixos" / f).read_text()


@avec_node
def test_un_message_inconnu_reste_celui_du_systeme_sans_caracteres_caches():
    s = sujet("com.exemple.piege", "Une \u202emise à jour\u0007 <b>x</b>")
    assert s["titre"] == "Autorisation requise" and "\u202e" not in s["message"] and "\u0007" not in s["message"] and "<b>x</b>" in s["message"]


@avec_node
def test_les_mots_du_lecteur_et_de_la_question():
    assert js("autorisation.js", "lecteur", "Place your right index finger on the fingerprint reader", False)["doigt"] is True
    assert js("autorisation.js", "lecteur", "Failed to match fingerprint", True) == {"doigt": True, "erreur": True, "texte": "Empreinte non reconnue"}
    assert js("autorisation.js", "invite", "Password: ") == "Mot de passe"
    assert js("autorisation.js", "invite", "Code du jeton: ") == "Code du jeton"
    assert js("autorisation.js", "compte", ["root", "moi"], "moi") == 1


def test_l_unite_passe_la_main_au_secours_et_ne_garde_aucune_image_de_sa_memoire():
    nix = (RACINE / "nixos/autorisation.nix").read_text()
    assert 'OnFailure = [ "hyprpolkitagent.service" ]' in nix and "LimitCORE = 0" in nix and 'QS_DISABLE_CRASH_HANDLER = "1"' in nix
    assert "Restart =" not in nix
    assert "${cfg.agent}" in (RACINE / "nixos/hyprland.nix").read_text()


def test_l_encart_n_ecrit_ni_ne_transmet_le_mot_de_passe_ailleurs():
    for f in ["autorisation.qml", "autorisation/Encart.qml", "autorisation/Agent.qml"]:
        texte = (RACINE / "surcouche" / f).read_text()
        for interdit in ["Process {", "Socket", "FileView", "XMLHttpRequest", "IpcHandler", "execDetached"]:
            assert interdit not in texte, (f, interdit)
        assert "console.log" not in texte

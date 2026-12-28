"""Les retours du 28 décembre 2026 sur le portable : notifications, logo de « Coûts », gestes à trois doigts."""
import re
from pathlib import Path

BUREAU = Path(__file__).resolve().parents[1]
lire = lambda chemin: (BUREAU / chemin).read_text(encoding="utf-8")
sans_commentaires = lambda t: "\n".join(l.split("#", 1)[0] for l in t.splitlines())


def test_mako_n_est_jamais_dans_les_paquets_du_systeme():
    """Son paquet se déclare au bus : il serait lancé à la première notification et garderait la place de la surcouche."""
    for f in (BUREAU / "nixos").glob("*.nix"):
        for ligne in sans_commentaires(f.read_text(encoding="utf-8")).splitlines():
            if re.search(r"\bmako\b", ligne):
                assert "lib.getExe pkgs.mako" in ligne, (f.name, ligne)


def test_l_avis_du_tunnel_attend_le_service_des_notifications():
    t = lire("nixos/tunnel-etat.nix")
    assert "ExecStartPre" in t and "NameHasOwner s org.freedesktop.Notifications" in t


def test_chaque_page_du_lanceur_a_un_pictogramme_qui_existe():
    traits = set(re.findall(r"^    (\w+): \"<", lire("surcouche/composants/Icones.js"), re.M))
    table = re.search(r"pictosPages: \(\{(.*?)\}\)", lire("surcouche/panneaux/Lanceur.qml")).group(1)
    pictos = dict(re.findall(r"(\w+): \"(\w+)\"", table))
    assert pictos["couts"] == "euro" and set(pictos.values()) <= traits


def test_les_trois_doigts_haut_et_bas_vont_jusqu_a_la_surcouche():
    hypr, outils, commandes = lire("nixos/hyprland.nix"), lire("nixos/outils.nix"), lire("surcouche/Commandes.qml")
    for sens, geste in (("up", "gesteHaut"), ("down", "gesteBas")):
        assert re.search(rf'direction = "{sens}", action = function\(\) hl\.dispatch\(lancer\(\$\{{surcouche "{geste}"\}}\)\)', hypr)
        assert re.search(rf"\|{geste}\|", outils) and f"function {geste}(): void" in commandes

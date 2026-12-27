"""L'apparence du portable (croquis 223) : fenêtres sans contour, un seul verre à la fois, accent ambre, verrou muet.

Relecture des fichiers du module ; la configuration elle-même est lue par le vrai Hyprland (nixos/essai-surcouche.sh) et
les variables de Firefox sont cherchées dans le vrai Firefox (nixos/essai-habillage.sh). Rien ici ne dit l'allure."""
import re
from pathlib import Path

NIXOS = Path(__file__).resolve().parents[1] / "nixos"
HYPRLAND = "\n".join(l.split("--", 1)[0] for l in (NIXOS / "hyprland.nix").read_text().splitlines())
HABILLAGE = (NIXOS / "habillage.nix").read_text()
VERROU = (NIXOS / "verrou.nix").read_text()


def test_les_fenetres_n_ont_pas_de_contour_et_se_tirent_quand_meme_par_le_bord():
    assert "border_size = 0" in HYPRLAND and "border_size = 1" not in HYPRLAND
    assert "active_border" not in HYPRLAND
    for reglage in ("rounding = 16", "gaps_in = 6", "gaps_out = 12", "dim_inactive = true", "dim_strength = 0.14",
                    "resize_on_border = true", "extend_border_grab_area = 12"):
        assert HYPRLAND.count(reglage) == 1, reglage


def test_l_ombre_tombe_et_se_renforce_sous_la_fenetre_active():
    ombre = HYPRLAND.split("shadow = {", 1)[1].split("}", 1)[0]
    active = int(re.search(r'color = "rgba\(000000(..)\)"', ombre).group(1), 16)
    autres = int(re.search(r'color_inactive = "rgba\(000000(..)\)"', ombre).group(1), 16)
    assert active > autres > 0
    x, y = map(int, re.search(r'offset = "(\d+) (\d+)"', ombre).groups())
    assert x == 0 and y > 0


def test_aucune_fenetre_n_est_transparente():
    assert "opacity" not in HYPRLAND


def test_les_videos_et_les_images_ne_sont_pas_assombries():
    regles = [l for l in HYPRLAND.splitlines() if "no_dim = true" in l]
    assert len(regles) == 2 and "Picture-in-Picture" in regles[0] and "mpv|vlc|imv" in regles[1]


def test_le_flou_ne_vaut_que_pour_le_verre_vivant_et_le_secours_des_panneaux():
    regle = next(l for l in HYPRLAND.splitlines() if l.strip().startswith("for calque, seuil"))
    assert dict(re.findall(r'\["([a-z-]+)"\] = ([0-9.]+)', regle)) == {
        "igor-notifications": "0.5", "igor-indicateur": "0.5", "igor-panneaux": "0.6"}
    assert HYPRLAND.count("blur = true") == 1 and "popups = false" in HYPRLAND and "brightness = 0.85" in HYPRLAND
    assert "igor-barre" not in HYPRLAND


def test_firefox_est_ambre_et_aucun_site_n_est_touche():
    assert 'ambre = "e2a94a"' in HABILLAGE and 'surAmbre = "1a1408"' in HABILLAGE and 'mat = "1d1d1d"' in HABILLAGE
    for jeton in ("--color-accent-primary: #${c.ambre}", "--button-text-color-primary: #${c.surAmbre}", "--focus-outline-color: #${c.ambre}",
                  "--toolbox-background-color: #${c.mat}", "--toolbar-background-color: #${c.mat}"):
        assert jeton in HABILLAGE, jeton
    pages = re.findall(r'"([a-z]+)"', HABILLAGE.split("pagesFirefox = [", 1)[1].split("]", 1)[0])
    assert "preferences" in pages and "newtab" in pages
    assert not {"blank", "srcdoc", ""} & set(pages)
    assert re.findall(r"@-moz-document (.*?) \$\{p\}|url-prefix\(\"([^\"]*)", HABILLAGE)[0][1] == "about:${p}"


def test_ni_feuille_n_a_de_contour_clair():
    for ligne in HABILLAGE.splitlines():
        m = re.match(r"\s*--([a-z-]*(?:border|separator)-color[a-z-]*): (.*?) !important", ligne)
        if m:
            # Transparent, ou un gris à peine plus clair que la surface ; seules les cases à cocher gardent un bord visible.
            assert m.group(2) in ("transparent", "#${c.bosseHaut}") or m.group(1) in ("panel-separator-color", "border-color-interactive"), ligne


def test_le_verrou_a_le_fond_du_bureau_et_un_champ_sans_contour():
    assert "relief = ../surcouche/fond/relief.jpg;" in VERROU and "lib.optionalString (builtins.pathExists relief)" in VERROU
    champ = VERROU.split("input-field {", 1)[1].split("\n    }", 1)[0]
    assert re.search(r"outer_color = (\S+)", champ).group(1) == re.search(r"inner_color = (\S+)", champ).group(1)
    assert "color = rgb(121212)" in VERROU.split("background {", 1)[1].split("}", 1)[0]      # l'image manque : uni
    # Rien de privé : l'heure, la date, et la seule ligne d'Igor. Ni copie de l'écran, ni image de l'utilisateur.
    assert re.findall(r"^\s+text = (.*)$", VERROU, re.M) == ["$TIME", 'cmd[update:60000] date +"%A %-d %B"', "cmd[update:10000] ${ligne}"]
    assert "screenshot" not in VERROU and "$USER" not in VERROU
    # Le message vu à l'échec est français et sobre, pas « Ce n'est pas ça » : le croquis 223 veut du professionnel.
    assert "Non reconnu, réessayez" in VERROU
    # Aucun libellé ne réclame les messages d'empreinte d'hyprlock, codés en anglais et non traduisibles.
    for jeton in ("$FPRINTPROMPT", "$FPRINTFAIL", "$FAIL", "$PAMPROMPT"):
        assert jeton not in VERROU, jeton

"""L'apparence du portable (croquis 223) : fenêtres sans contour, un seul verre à la fois, accent ambre, verrou muet.

Relecture des fichiers du module ; la configuration elle-même est lue par le vrai Hyprland (nixos/essai-surcouche.sh) et
les variables de Firefox sont cherchées dans le vrai Firefox (nixos/essai-habillage.sh). Rien ici ne dit l'allure."""
import re
from pathlib import Path

import pytest

BUREAU = Path(__file__).resolve().parents[1]
NIXOS = BUREAU / "nixos"
HYPRLAND = "\n".join(l.split("--", 1)[0] for l in (NIXOS / "hyprland.nix").read_text().splitlines())
HABILLAGE = (NIXOS / "habillage.nix").read_text()
VERROU = (NIXOS / "verrou.nix").read_text()


def test_les_fenetres_n_ont_pas_de_contour_et_se_tirent_quand_meme_par_le_bord():
    assert "border_size = 0" in HYPRLAND and "border_size = 1" not in HYPRLAND
    assert "active_border" not in HYPRLAND
    for reglage in ("rounding = 16", "gaps_in = 6", "gaps_out = 12", "dim_inactive = true", "dim_strength = 0.07",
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
        "igor-notifications": "0.5", "igor-indicateur": "0.5", "igor-panneaux": "0.6", "igor-autorisation": "0.5"}
    assert HYPRLAND.count("blur = true") == 1 and "popups = false" in HYPRLAND and "brightness = 0.60" in HYPRLAND
    assert "igor-barre" not in HYPRLAND


def test_firefox_est_ambre_et_aucun_site_n_est_touche():
    assert 'ambre = "e2a94a"' in HABILLAGE and 'surAmbre = "1a1408"' in HABILLAGE and 'mat = "272727"' in HABILLAGE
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
    assert "relief = ../surcouche/fond/relief.jpg;" in VERROU and "avecFond = builtins.pathExists relief;" in VERROU and "fond = lib.optionalString avecFond" in VERROU
    champ = VERROU.split("input-field {", 1)[1].split("\n    }", 1)[0]
    assert "outer_color = rgba(00000000)" in champ and 'then "rgba(00000000)" else "rgb(272727)"' in champ      # (posé dans le champ en creux ; image absente : uni)
    assert "color = rgb(121212)" in VERROU.split("background {", 1)[1].split("}", 1)[0]      # l'image manque : uni
    # Rien de privé : l'heure, la date, la ligne d'Igor, et la musique qui joue (croquis 239). Ni copie de l'écran, ni image de l'utilisateur.
    assert sorted(re.findall(r"^\s+text = (.*)$", VERROU, re.M)) == sorted(["$TIME", """cmd[update:60000] ${pkgs.coreutils}/bin/date +"%A %-d %B" | ${pkgs.gnused}/bin/sed 's/./\\U&/'""", "cmd[update:2000] ${musique} ${quoi}", "cmd[update:10000] ${ligne}"])
    assert "screenshot" not in VERROU and "$USER" not in VERROU
    # Le message vu à l'échec est français et sobre, pas « Ce n'est pas ça » : le croquis 223 veut du professionnel.
    assert ">Non reconnu<" in VERROU
    # Aucun libellé ne réclame les messages d'empreinte d'hyprlock, codés en anglais et non traduisibles.
    for jeton in ("$FPRINTPROMPT", "$FPRINTFAIL", "$FAIL", "$PAMPROMPT"):
        assert jeton not in VERROU, jeton


def test_l_ecran_verrouille_ne_commande_que_la_veille():
    # Valider le mot de passe, mettre en veille ; et depuis le croquis 239 les trois touches multimédia (tests/test_musique_bureau.py). Ni redémarrer ni éteindre : un clic ferait perdre un travail. Rien de la maison ni d'Igor.
    assert re.findall(r'clic = "([^"]+)"', VERROU) == ["${pkgs.wtype}/bin/wtype -k Return", "${systemctl} suspend"]
    noms = set(re.findall(r'piece \{ nom = "(\w+)"', VERROU))
    musique = {"vide", "musique-lecture", "musique-pause", "musique-sans"}
    assert noms | musique == {f.stem for f in (BUREAU / "surcouche/fond/verrou").glob("*.png")}
    assert VERROU.count("onclick = ") == 2


def test_le_verrouillage_part_meme_si_l_echelle_est_illisible():
    script = VERROU.split('writeShellScript "igor-verrouiller"', 1)[1].split("  '';", 1)[0]
    assert "conf=/etc/igor/hyprlock.conf" in script and "timeout 1 ${hyprctl}" in script and "|| echelle=100" in script
    assert script.rstrip().endswith('exec ${hyprlock} --config "$conf"')


# ----- retours du 27 décembre 2026 : fenêtres qui se détachent, pile, mouvements -----

def _code(*chemin):
    texte = (BUREAU / "surcouche").joinpath(*chemin).read_text()
    return "\n".join(l.split("//", 1)[0] for l in texte.splitlines())


def test_une_fenetre_sans_la_main_reste_plus_claire_que_le_fond_d_ecran():
    image = pytest.importorskip("PIL.Image")
    histo = image.open(BUREAU / "surcouche" / "fond" / "relief.jpg").convert("L").histogram()
    total, cumul, clair = sum(histo), 0, 0
    for valeur, n in enumerate(histo):
        cumul += n
        if cumul >= 0.995 * total:
            clair = valeur
            break
    mat = int(re.search(r'mat = "(..)', HABILLAGE).group(1), 16)
    sombre = float(re.search(r"dim_strength = ([0-9.]+)", HYPRLAND).group(1))
    assert mat * (1 - sombre) >= clair + 5, (mat, clair)


def test_la_pile_a_la_hauteur_des_pictogrammes():
    pile = _code("composants", "Pile.qml")
    assert float(re.search(r"haut: ([0-9.]+)", pile).group(1)) <= 15
    assert "height: 18" not in pile


def test_toute_animation_suit_les_durees_du_theme():
    # IGOR_SANS_ANIMATION doit tout couper : aucune durée écrite en dur dans une animation.
    for f in (BUREAU / "surcouche").rglob("*.qml"):
        if "banc" in f.parts or "Theme.animations" in f.read_text():      # (ceux-là se coupent eux-mêmes)
            continue
        for ligne in f.read_text().splitlines():
            ligne = ligne.split("//", 1)[0]
            if re.search(r"(Number|Color)Animation", ligne) and "duration:" in ligne:
                assert re.search(r"duration: .*(Theme\.(court|moyen|long_|lent)|duree)", ligne), (f.name, ligne)


def test_la_question_du_bas_se_croise_et_oui_attend_d_etre_en_place():
    bas = _code("panneaux", "Rapide.qml").split("id: bas", 1)[1]
    assert "visible: rapide.aConfirmer" not in bas           # plus de bascule sèche
    oui = bas.split('texte: "Annuler"', 1)[0].rsplit("Row {", 1)[1]
    assert "enabled: bas.demande && bas.croise > 0.95" in oui


def test_une_notification_garde_ses_mots_en_partant_et_la_fenetre_l_attend():
    notifs, fenetre = _code("services", "Notifs.qml"), _code("panneaux", "Notifications.qml")
    figer = notifs.split("function figer()", 1)[1].split("\n        }", 1)[0]
    for champ in re.findall(r"^        property \w+ (\w+):", notifs, re.M):
        assert champ in ("n", "part") or f"{champ} = {champ};" in figer, champ
    assert "visible: Notifs.cartes.length > 0" in fenetre and "fenetre.prete &&" in fenetre


def test_les_points_des_espaces_ne_se_redessinent_pas_d_un_bloc():
    assert "model: points.places" in _code("composants", "Points.qml")
    assert "Repeater" not in _code("barre", "EspacesHyprland.qml")


def test_les_signes_qui_ouvrent_les_reglages_ne_font_qu_un_bouton():
    barre = _code("barre", "Barre.qml")
    assert barre.count('fenetre.basculer("rapide")') == 1
    groupe = barre.split("id: reglages", 1)[1]
    assert "enabled: false" in groupe and "Pile {" in groupe and "onActive" not in groupe
    assert "reprendreTunnel" not in groupe and '"whonix"' not in groupe      # ce qui agit autrement reste dehors


def test_le_chiffre_de_la_pile_est_toujours_noir_et_lisible():
    pile = _code("composants", "Pile.qml")
    def lum(c):
        v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        return sum(p * (x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for p, x in zip((0.2126, 0.7152, 0.0722), v))
    vide, encre = (re.search(rf'color {n}: "(#\w{{6}})"', pile).group(1) for n in ("vide", "encre"))
    assert (lum(vide) + 0.05) / (lum(encre) + 0.05) >= 4.5
    assert pile.count("text: pile.niveau") == 1 and "color: pile.encre" in pile and "#ffffff" not in pile

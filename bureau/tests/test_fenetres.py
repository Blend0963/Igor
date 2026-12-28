"""Ce qui est isolé porte un liseré ; le navigateur isolé a le clavier et la finesse du bureau ; les logiciels X11 sont nets."""
from pathlib import Path

RACINE = Path(__file__).resolve().parents[1]
FENETRES = (RACINE / "nixos" / "fenetres.nix").read_text()
CLOISONS = (RACINE / "nixos" / "cloisons.nix").read_text()


def test_chaque_cloison_a_sa_couleur():
    assert "./fenetres.nix" in (RACINE / "nixos" / "hyprland.nix").read_text()
    for allumee in ("navigateurIsole", "machineJetable", "whonix", "machines"):
        assert f"lib.optional p.{allumee}.enable {{ nom" in FENETRES
    couleurs = [x.split('"')[1] for x in FENETRES.split("couleur = ")[1:]]
    assert len(couleurs) == 4 == len(set(couleurs))


def test_le_nom_de_la_fenetre_est_donne_du_dehors():
    # Par le lanceur, au compositeur hors de la cloison : jamais par ce qui tourne dedans.
    for nom in ("igor-navigateur-isole", "igor-machine-jetable"):
        assert f"IGOR_NOM_FENETRE={nom}" in CLOISONS and f'classe = "{nom}"' in FENETRES


def test_le_navigateur_isole_a_le_clavier_et_la_finesse_du_bureau():
    lanceur = CLOISONS[CLOISONS.index('IGOR_ECHELLE="$echelle"'):CLOISONS.index("-- ${cloison}")]
    assert "XKB_DEFAULT_LAYOUT=${lib.escapeShellArg clavier.disposition}" in lanceur
    assert "XKB_DEFAULT_VARIANT=${lib.escapeShellArg clavier.variante}" in lanceur
    assert "${lib.getExe pkgs.cage}" not in CLOISONS


def test_un_raccourci_pour_le_copier_coller_isole():
    assert 'hl.bind("SUPER + SHIFT + C"' in FENETRES
    assert FENETRES.index("if not ok or not f then") < FENETRES.index("presse-papiers vers")    # dans le doute, rien ne part
    assert "p.navigateurIsole.enable && p.navigateurIsole.pressePapiers" in FENETRES
    assert '["Copier-coller isolé", ["Super", "Maj", "C"]]' in (RACINE / "surcouche" / "panneaux" / "Raccourcis.js").read_text()
    assert "navigateurIsole.pressePapiers" in (RACINE / "nixos" / "igor-suite.sh").read_text()


def test_les_logiciels_x11_sont_nets_sans_la_variable_qui_les_empechait_de_s_ouvrir():
    assert "force_zero_scaling = true" in FENETRES and "Xft.dpi" in FENETRES
    for f in (RACINE / "nixos").glob("*.nix"):
        for ligne in f.read_text().splitlines():
            assert "ELECTRON_OZONE_PLATFORM_HINT" not in ligne.split("#")[0], f.name

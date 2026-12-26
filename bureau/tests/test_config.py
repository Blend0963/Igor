"""La configuration locale : dossier en 700, fichiers en 600, réglages lus sans jamais faire tomber le service."""
import os
import stat

import pytest

from igor_bureau import config


def mode(chemin):
    return stat.S_IMODE(os.lstat(chemin).st_mode)


def test_dossier_de_configuration_selon_l_environnement(tmp_path):
    assert config.dossier_config({"XDG_CONFIG_HOME": str(tmp_path), "HOME": "/x"}) == tmp_path / "igor"
    assert config.dossier_config({"HOME": str(tmp_path)}) == tmp_path / ".config" / "igor"
    assert config.dossier_config({"IGOR_BUREAU_CONFIG": str(tmp_path / "a"), "HOME": "/x"}) == tmp_path / "a"


def test_dossier_d_execution_exige_xdg_runtime_dir(tmp_path):
    assert config.dossier_execution({"XDG_RUNTIME_DIR": str(tmp_path)}) == tmp_path / "igor"
    with pytest.raises(config.ErreurConfig):
        config.dossier_execution({})          # jamais de repli vers /tmp
    with pytest.raises(config.ErreurConfig):
        config.dossier_execution({"XDG_RUNTIME_DIR": "relatif"})


def test_preparer_dossier_en_700_meme_s_il_existait_ouvert(tmp_path):
    d = tmp_path / "igor"
    d.mkdir(mode=0o755)
    config.preparer_dossier(d)
    assert mode(d) == 0o700
    config.preparer_dossier(tmp_path / "neuf" / "igor")
    assert mode(tmp_path / "neuf" / "igor") == 0o700


def test_preparer_dossier_refuse_un_lien(tmp_path):
    (tmp_path / "vrai").mkdir()
    (tmp_path / "lien").symlink_to(tmp_path / "vrai")
    with pytest.raises(config.ErreurConfig):
        config.preparer_dossier(tmp_path / "lien")


def test_appareil_enregistre_en_600_et_relu(tmp_path):
    config.enregistrer_appareil(tmp_path, "igor.exemple.fr", "0123456789abcdef01234567")
    assert mode(tmp_path / "appareil.json") == 0o600
    assert config.lire_appareil(tmp_path) == ("igor.exemple.fr", "0123456789abcdef01234567")


@pytest.mark.parametrize("contenu", ['{"hote":"igor.exemple.fr","deviceId":"../x"}', '{"hote":"a b","deviceId":"0123456789abcdef01234567"}', "pas du json", "[]"])
def test_appareil_illisible_est_une_erreur_claire(tmp_path, contenu):
    (tmp_path / "appareil.json").write_text(contenu)
    with pytest.raises(config.ErreurConfig):
        config.lire_appareil(tmp_path)


def test_pas_appaire_est_une_erreur_claire(tmp_path):
    with pytest.raises(config.ErreurConfig):
        config.lire_appareil(tmp_path)


def test_reglages_lus(tmp_path):
    (tmp_path / "bureau.toml").write_text('wifi_maison = ["Maison", "Maison-5G"]\npiece = "bureau"\ninstantanes = "/.snapshots"\nprocessus_verrou = ["hyprlock"]\n')
    r = config.lire_reglages(tmp_path)
    assert r.wifi_maison == ("Maison", "Maison-5G") and r.piece == "bureau"
    assert r.processus_verrou == ("hyprlock",)       # « instantanes », réglage d'avant NixOS, est ignoré sans erreur
    assert not hasattr(r, "instantanes")


@pytest.mark.parametrize("contenu", [None, "ceci n'est pas du toml [", 'wifi_maison = "Maison"\npiece = 3\ninstantanes = "relatif"\nprocessus_verrou = [1]\n', f'piece = "{"x" * 41}"\n'])
def test_reglages_absents_ou_faux_valent_les_valeurs_par_defaut(tmp_path, contenu):
    if contenu is not None:
        (tmp_path / "bureau.toml").write_text(contenu)
    r = config.lire_reglages(tmp_path)
    assert r == config.Reglages()
    assert r.wifi_maison == () and r.piece is None and r.processus_verrou == ()


def test_modele_de_reglages_pose_en_600_sans_ecraser(tmp_path):
    config.poser_modele(tmp_path)
    assert mode(tmp_path / "bureau.toml") == 0o600
    assert config.lire_reglages(tmp_path) == config.Reglages()   # le modèle n'est fait que de commentaires
    (tmp_path / "bureau.toml").write_text('piece = "salon"\n')
    config.poser_modele(tmp_path)
    assert config.lire_reglages(tmp_path).piece == "salon"


def test_resserrer_remet_les_fichiers_en_600(tmp_path):
    for nom in ("appareil.json", "bureau.toml", "cle.pem"):
        (tmp_path / nom).write_text("x")
        os.chmod(tmp_path / nom, 0o644)
    config.resserrer(tmp_path)
    assert [mode(tmp_path / n) for n in ("appareil.json", "bureau.toml", "cle.pem")] == [0o600] * 3

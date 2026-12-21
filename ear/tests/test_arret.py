"""O2 : les mots d'arrêt sans le nom (croquis 165, planche V)."""
import pytest

from igor_ear.arret import mot_d_arret
from igor_ear.coupure import DEMANDE, REPRENDRE, TAIRE, trancher, trancher_arret


@pytest.mark.parametrize("texte", ["Stop.", "stop stop", "Arrête !", "Arrêtez.", "Tais-toi.", "Chut.", "Ça suffit.",
                                   "C'est bon.", "C'est bon, merci.", "Stop Igor.", "Igor, tais-toi !", "Ok, ça suffit",
                                   "Bon, c'est bon.", "Arrête-toi"])
def test_les_mots_d_arret(texte):
    assert mot_d_arret(texte)
    assert mot_d_arret(texte, en_parole=True)


@pytest.mark.parametrize("texte", ["Merci.", "Merci beaucoup.", "Merci Igor !", "Oui merci."])
def test_merci_seulement_pendant_qu_igor_parle(texte):
    assert mot_d_arret(texte, en_parole=True)
    assert not mot_d_arret(texte)


@pytest.mark.parametrize("texte", ["", "Igor", "Ok", "Arrête la musique", "Stop le chauffage", "C'est bon pour demain ?",
                                   "Merci de fermer les volets", "Ça suffit pas", "C'est bon le gâteau",
                                   "Éteins la cuisine"])
def test_pas_des_mots_d_arret(texte):
    assert not mot_d_arret(texte)
    assert not mot_d_arret(texte, en_parole=True)


def test_d_autres_noms():
    assert mot_d_arret("Mado, stop", noms=["mado"])


def jamais(_):
    return False


def test_pendant_qu_igor_parle_merci_et_c_est_bon_le_font_taire():
    for texte in ("Merci.", "C'est bon."):
        assert trancher(texte, sa_voix=jamais, nomme=jamais, juge=None, ressemble=jamais)[0] == TAIRE


def test_merci_dit_par_igor_lui_meme_ne_le_fait_pas_taire():
    assert trancher("Merci.", sa_voix=lambda t: True, nomme=jamais, juge=None, ressemble=jamais)[0] == REPRENDRE


def test_une_demande_qui_finit_par_merci_reste_une_demande():
    v = trancher("Ferme les volets, merci", sa_voix=jamais, nomme=jamais, juge=None, ressemble=lambda t: True)
    assert v[0] == DEMANDE


def test_mots_d_arret_seuls_quand_la_coupure_est_eteinte():
    """Réglage « Couper la parole » éteint : seuls les mots d'arrêt comptent ; une demande ne coupe rien."""
    assert trancher_arret("Stop", sa_voix=jamais) == (TAIRE, "silence")
    assert trancher_arret("merci", sa_voix=jamais) == (TAIRE, "silence")
    assert trancher_arret("t'es toi", sa_voix=jamais) == (TAIRE, "silence")
    assert trancher_arret("Igor, éteins la cuisine", sa_voix=jamais)[0] == REPRENDRE
    assert trancher_arret("merci", sa_voix=lambda t: True) == (REPRENDRE, "sa_voix")
    assert trancher_arret("", sa_voix=jamais) == (REPRENDRE, "vide")

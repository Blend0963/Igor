"""O4 : l'empreinte de la voix (ResNet34 de WeSpeaker par sherpa-onnx), facultative ; tout reste sur cette machine."""
import os
import stat
import time

import numpy as np
import pytest

from igor_ear import locuteur as L


def calcul(audio):
    """Un faux modèle : la « voix » est la valeur de l'échantillon, plus un peu de bruit déterministe."""
    v = np.zeros(8)
    v[int(audio[0]) % 8] = 1.0
    v[(int(audio[0]) + 1) % 8] = 0.3
    return v


def voix(n, secondes=1.5):
    return np.full(int(16000 * secondes), float(n), dtype=np.float32)


def apprise(tmp_path, n=15):
    e = L.Empreinte(tmp_path / "voix", calcul=calcul)
    assert e.apprendre((voix(2) for _ in range(n)), n=n, dire=lambda t: None) == n
    return e


def test_la_note_est_la_moyenne_des_trois_meilleures_ressemblances():
    refs = np.array([[1, 0], [0.8, 0.6], [0.6, 0.8], [0, 1]], dtype=np.float32)
    assert L.note(refs, np.array([1.0, 0.0])) == pytest.approx((1 + 0.8 + 0.6) / 3)


def test_apprendre_puis_noter(tmp_path):
    e = apprise(tmp_path)
    assert e.apprise()
    assert e.score(voix(2)) == pytest.approx(1.0)
    assert e.score(voix(5)) < 0.1


def test_l_empreinte_reste_privee(tmp_path):
    e = apprise(tmp_path)
    assert stat.S_IMODE(os.stat(e.fichier).st_mode) == 0o600
    assert stat.S_IMODE(os.stat(e.fichier.parent).st_mode) == 0o700
    # Seuls des nombres sont gardés : jamais le son.
    assert np.load(e.fichier).shape == (15, 8)


def test_les_phrases_trop_courtes_ne_comptent_pas(tmp_path):
    e = L.Empreinte(tmp_path / "voix", calcul=calcul)
    phrases = [voix(2, 0.3), voix(2), voix(2, 0.5), voix(2)]
    assert e.apprendre(iter(phrases), n=2, dire=lambda t: None) == 2


def test_apprentissage_interrompu_rien_n_est_garde(tmp_path):
    e = L.Empreinte(tmp_path / "voix", calcul=calcul)
    assert e.apprendre(iter([voix(2)] * 3), n=15, dire=lambda t: None) == 0
    assert not e.apprise()


def test_effacer(tmp_path):
    e = apprise(tmp_path)
    assert e.effacer() is True
    assert not e.apprise() and e.score(voix(2)) is None
    assert e.effacer() is False


def test_sans_voix_apprise_pas_de_note(tmp_path):
    e = L.Empreinte(tmp_path / "voix", calcul=calcul)
    assert e.score(voix(2)) is None


def test_sans_sherpa_onnx_l_oreille_marche_comme_avant(tmp_path, monkeypatch):
    apprise(tmp_path)
    monkeypatch.setattr(L, "_sherpa", lambda: None)
    e = L.Empreinte(tmp_path / "voix", modele=tmp_path / "absent.onnx")
    assert not e.disponible()
    n = L.Noteur(e)
    assert n(voix(2)) is None


def test_le_noteur_calcule_a_cote(tmp_path):
    n = L.Noteur(apprise(tmp_path))
    f = n(voix(2))
    assert f.result(timeout=2) == pytest.approx(1.0)


def test_le_noteur_ignore_un_son_trop_court(tmp_path):
    assert L.Noteur(apprise(tmp_path))(voix(2, 0.2)) is None


def test_le_noteur_ne_s_engorge_pas(tmp_path):
    e = apprise(tmp_path)
    lent = L.Empreinte(e.dossier, calcul=lambda a: (time.sleep(0.3), calcul(a))[1])
    n = L.Noteur(lent)
    premiers = [n(voix(2)) for _ in range(2)]
    assert all(f is not None for f in premiers)
    assert n(voix(2)) is None  # deux en cours : la suivante n'est pas notée


def test_une_voix_apprise_pendant_que_l_oreille_tourne_est_prise(tmp_path):
    e = L.Empreinte(tmp_path / "voix", calcul=calcul)
    n = L.Noteur(e)
    assert n(voix(2)) is None
    L.Empreinte(tmp_path / "voix", calcul=calcul).apprendre(iter([voix(2)] * 15), n=15, dire=lambda t: None)
    assert n(voix(2)).result(timeout=2) == pytest.approx(1.0)

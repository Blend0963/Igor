"""Lot « la maison qui écoute » : réglages, sourdine à la source, commandes apprendre-voix / effacer-voix."""
import io

import numpy as np
import pytest

from igor_ear import audio as A
from igor_ear.config import load


def ecrire(tmp_path, texte):
    c = tmp_path / "config.toml"
    c.write_text(texte, encoding="utf-8")
    return c


def test_reglages_par_defaut(tmp_path):
    s = load(ecrire(tmp_path, ""))
    assert s.stop_words is True
    assert s.voix_empreinte is True and s.ordres_sans_nom is False and s.seuil_ordres == 0.5
    assert s.voix_modele.endswith("wespeaker_en_voxceleb_resnet34_LM.onnx")


def test_reglages_voix(tmp_path):
    s = load(ecrire(tmp_path, '[igor]\nmots_arret = false\n[voix]\nempreinte = false\nordres_sans_nom = true\n'
                              'seuil_ordres = 0.55\nmodele = "/opt/m.onnx"\ndossier = "/var/v"\n'))
    assert s.stop_words is False and s.voix_empreinte is False and s.ordres_sans_nom is True
    assert s.seuil_ordres == 0.55 and s.voix_modele == "/opt/m.onnx" and s.voix_dossier == "/var/v"


def test_seuil_hors_bornes(tmp_path):
    with pytest.raises(ValueError):
        load(ecrire(tmp_path, "[voix]\nseuil_ordres = 1.5\n"))


# --- la sourdine ferme le micro à la source ---------------------------------------------

class Proc:
    instances = []

    def __init__(self, cmd, stdout=None, stderr=None):
        self.stdout = io.BytesIO(b"\x00\x01" * 512 * 50)
        self.stderr = io.BytesIO(b"")
        self.tue = False
        Proc.instances.append(self)

    def kill(self):
        self.tue = True

    def wait(self):
        return 0


def test_en_sourdine_parec_est_arrete_puis_relance(monkeypatch):
    Proc.instances = []
    monkeypatch.setattr(A.subprocess, "Popen", Proc)
    muet = [False]
    attentes = []

    def dormir(s):
        attentes.append(s)
        muet[0] = len(attentes) < 3  # rouvert après trois attentes

    g = A.frames("default", ferme=lambda: muet[0], dormir=dormir)
    next(g)
    muet[0] = True
    next(g)  # la trame suivante ne vient qu'après la réouverture
    assert Proc.instances[0].tue is True and len(Proc.instances) == 2
    assert len(attentes) == 3 and all(a <= 0.25 for a in attentes)


# --- les commandes ---------------------------------------------------------------------

def test_effacer_voix(tmp_path, monkeypatch, capsys):
    from igor_ear import __main__ as M
    from igor_ear.locuteur import Empreinte

    c = ecrire(tmp_path, f'[voix]\ndossier = "{tmp_path / "v"}"\n')
    monkeypatch.setattr(M, "CONFIG", c)
    monkeypatch.setattr(M, "load", lambda: load(c))
    e = Empreinte(tmp_path / "v", calcul=lambda a: np.ones(4))
    e.apprendre(iter([np.ones(16000, dtype=np.float32)] * 15), dire=lambda t: None)
    assert M.main(["effacer-voix"]) == 0
    assert not e.apprise() and "effacée" in capsys.readouterr().out
    assert M.main(["effacer-voix"]) == 0


def test_apprendre_voix_sans_sherpa_explique_quoi_installer(tmp_path, monkeypatch, capsys):
    from igor_ear import __main__ as M
    from igor_ear import locuteur as L

    c = ecrire(tmp_path, f'[voix]\ndossier = "{tmp_path / "v"}"\n')
    monkeypatch.setattr(M, "load", lambda: load(c))
    monkeypatch.setattr(L, "_sherpa", lambda: None)
    assert M.main(["apprendre-voix"]) == 2
    assert "sherpa-onnx" in capsys.readouterr().err


def test_apprendre_voix_garde_les_empreintes(tmp_path, monkeypatch):
    from igor_ear import locuteur as L
    from igor_ear.voix_cli import apprendre_voix

    c = ecrire(tmp_path, f'[voix]\ndossier = "{tmp_path / "v"}"\nmodele = "{tmp_path / "m.onnx"}"\n')
    monkeypatch.setattr(L, "_sherpa", lambda: object())
    monkeypatch.setattr(L, "telecharger_modele", lambda chemin, dire: None)
    vrai = L.Empreinte
    monkeypatch.setattr(L, "Empreinte", lambda dossier, modele, threads=1: vrai(dossier, calcul=lambda a: np.ones(4)))
    dits = []
    phrases = iter([np.ones(16000, dtype=np.float32)] * 15)
    assert apprendre_voix(load(c), phrases=phrases, dire=dits.append) == 0
    assert (tmp_path / "v" / "empreintes-resnet34.npy").is_file()
    assert apprendre_voix(load(c), phrases=iter([]), dire=dits.append) == 1 and dits[-1].startswith("Interrompu")

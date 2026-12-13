import json
import socket
import subprocess
import tempfile
import threading
from pathlib import Path

from igor_mur.ecran import Ecran


class Executeur:
    def __init__(self, *codes):
        self.codes = list(codes)
        self.appels = []

    def __call__(self, args, **kw):
        self.appels.append(args)
        c = self.codes.pop(0) if self.codes else 0
        if isinstance(c, Exception):
            raise c
        return subprocess.CompletedProcess(args, c, "", "")


def test_off_appelle_gdbus_set_active_true():
    ex = Executeur(0)
    assert Ecran(executer=ex).appliquer("off")
    assert len(ex.appels) == 1
    a = ex.appels[0]
    assert a[0] == "gdbus" and "--session" in a
    assert a[a.index("--dest") + 1] == "org.gnome.ScreenSaver"
    assert a[a.index("--object-path") + 1] == "/org/gnome/ScreenSaver"
    assert a[a.index("--method") + 1] == "org.gnome.ScreenSaver.SetActive"
    assert a[-1] == "true"


def test_on_appelle_set_active_false():
    ex = Executeur(0)
    assert Ecran(executer=ex).appliquer("on")
    assert ex.appels[0][-1] == "false"
    assert len(ex.appels) == 1


def test_repli_mutter_si_screensaver_echoue():
    ex = Executeur(1, 0)
    assert Ecran(executer=ex).appliquer("off")
    a = ex.appels[1]
    assert a[a.index("--dest") + 1] == "org.gnome.Mutter.DisplayConfig"
    assert a[a.index("--object-path") + 1] == "/org/gnome/Mutter/DisplayConfig"
    assert a[a.index("--method") + 1] == "org.freedesktop.DBus.Properties.Set"
    assert a[-3:] == ["org.gnome.Mutter.DisplayConfig", "PowerSaveMode", "<int32 3>"]


def test_rallumage_apres_repli_remet_mutter_a_0():
    ex = Executeur(1, 0, 0, 0)
    e = Ecran(executer=ex)
    e.appliquer("off")
    assert e.appliquer("on")
    assert ex.appels[2][-1] == "false"
    assert ex.appels[-1][-3:] == ["org.gnome.Mutter.DisplayConfig", "PowerSaveMode", "<int32 0>"]


def test_on_sans_extinction_par_mutter_ne_touche_pas_mutter():
    ex = Executeur(0, 0)
    e = Ecran(executer=ex)
    e.appliquer("off")
    e.appliquer("on")
    assert len(ex.appels) == 2


def test_gdbus_absent_ou_trop_long_ne_leve_pas():
    ex = Executeur(FileNotFoundError(), subprocess.TimeoutExpired("gdbus", 10))
    assert Ecran(executer=ex).appliquer("off") is False
    assert len(ex.appels) == 2


def test_valeur_inconnue_ignoree():
    ex = Executeur()
    assert Ecran(executer=ex).appliquer("peut-etre") is False
    assert ex.appels == []


def test_ligne_ecran_et_luminosite():
    ex = Executeur(0)
    journal = []
    e = Ecran(executer=ex, log=journal.append)
    e.traiter(json.dumps({"kind": "ecran", "value": "off"}))
    assert len(ex.appels) == 1
    e.traiter(json.dumps({"kind": "luminosite", "value": 40}))
    assert len(ex.appels) == 1
    assert any("luminosit" in m for m in journal)


def test_lignes_invalides_ignorees():
    ex = Executeur()
    e = Ecran(executer=ex)
    for ligne in ["", "pas du json", "[1]", '{"kind": 3}', '{"kind":"ecran"}', '{"kind":"autre","value":"off"}']:
        e.traiter(ligne)
    assert ex.appels == []


def test_servir_lit_la_prise_et_se_reconnecte():
    dossier = tempfile.mkdtemp()
    chemin = str(Path(dossier) / "a.sock")
    srv = socket.socket(socket.AF_UNIX)
    srv.bind(chemin)
    srv.listen(2)
    recu = []

    def serveur():
        for n in range(2):
            c, _ = srv.accept()
            recu.append(c.makefile().readline())
            c.sendall((json.dumps({"kind": "ecran", "value": "off" if n == 0 else "on"}) + "\n").encode())
            c.close()

    t = threading.Thread(target=serveur, daemon=True)
    t.start()
    arret = threading.Event()
    ex = Executeur(0, 0)
    appeler = ex.__call__

    def executer(args, **kw):
        r = appeler(args, **kw)
        if len(ex.appels) >= 2:
            arret.set()
        return r

    Ecran(executer=executer).servir(chemin, arret, pause=0.01)
    t.join(2)
    assert recu == ["ecouter\n", "ecouter\n"]
    assert [a[-1] for a in ex.appels] == ["true", "false"]


def test_lien_ouvert_dans_le_navigateur_sans_shell(monkeypatch):
    from igor_mur.ecran import Ecran
    appels = []
    monkeypatch.setenv("IGOR_MUR_NAVIGATEUR", "firefox --new-window")
    e = Ecran(executer=lambda args, **k: appels.append(args), log=lambda m: None)
    e.traiter('{"kind":"lien","value":"https://exemple.fr/a"}')
    e.traiter('{"kind":"lien","value":"http://exemple.fr/a"}')
    e.traiter('{"kind":"lien","value":"https://exemple.fr/a; rm -rf ~"}')
    assert appels == [["firefox", "--new-window", "https://exemple.fr/a"]]

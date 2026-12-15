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
    # « on » du cœur : ScreenSaver, puis Mutter remis sous tension (le réveil automatique, 14 décembre).
    assert [a[-1] for a in ex.appels][:2] == ["true", "false"]


def test_lien_ouvert_dans_le_navigateur_sans_shell(monkeypatch):
    from igor_mur.ecran import Ecran
    appels = []
    monkeypatch.setenv("IGOR_MUR_NAVIGATEUR", "firefox --new-window")
    e = Ecran(executer=lambda args, **k: appels.append(args), log=lambda m: None, chercher=lambda n: None)
    e.traiter('{"kind":"lien","value":"https://exemple.fr/a"}')
    e.traiter('{"kind":"lien","value":"http://exemple.fr/a"}')
    e.traiter('{"kind":"lien","value":"https://exemple.fr/a; rm -rf ~"}')
    assert appels == [["firefox", "--new-window", "https://exemple.fr/a"]]


# --- « Éteindre l'écran », réveil au toucher, re-veille de la maison éteinte ---------------------------

class Horloge:
    """Le temps d'inactivité de la session, tel que Mutter le donnerait (ms)."""
    def __init__(self):
        self.idle = 0


def _ecran_veille(h):
    ex = Executeur()
    e = Ecran(executer=ex, log=lambda m: None, inactivite=lambda: h.idle)
    return e, ex


def _derniers(ex):
    return [a[-1] for a in ex.appels]


def test_bouton_veille_eteint_et_le_toucher_rallume_pour_de_bon():
    h = Horloge()
    e, ex = _ecran_veille(h)
    h.idle = 200                     # le doigt vient de quitter le bouton
    e.traiter('{"kind":"ecran","value":"veille"}')
    assert _derniers(ex) == ["true"]
    h.idle = 1200; e.pas()           # premier relevé : rien
    h.idle = 2200; e.pas()
    assert _derniers(ex) == ["true"]
    h.idle = 300; e.pas()            # un toucher : l'inactivité est retombée
    assert _derniers(ex) == ["true", "false"]
    h.idle = 31_000; e.pas()         # la maison ne dort pas : l'écran reste allumé
    assert _derniers(ex) == ["true", "false"]


def test_maison_eteinte_le_toucher_rallume_30_s_puis_reveille():
    h = Horloge()
    e, ex = _ecran_veille(h)
    h.idle = 500_000
    e.traiter('{"kind":"ecran","value":"off"}')
    h.idle = 501_000; e.pas()
    h.idle = 100; e.pas()            # toucher
    assert _derniers(ex) == ["true", "false"]
    h.idle = 29_000; e.pas()
    assert _derniers(ex) == ["true", "false"]
    h.idle = 30_500; e.pas()         # 30 s sans toucher : de nouveau éteint
    assert _derniers(ex) == ["true", "false", "true"]
    h.idle = 31_500; e.pas()
    h.idle = 50; e.pas()             # et ainsi de suite
    assert _derniers(ex)[-1] == "false"


def test_ordre_on_du_coeur_met_fin_a_la_maison_eteinte():
    h = Horloge()
    e, ex = _ecran_veille(h)
    e.traiter('{"kind":"ecran","value":"off"}')
    e.traiter('{"kind":"ecran","value":"on"}')
    n = len(ex.appels)
    h.idle = 60_000; e.pas()
    assert len(ex.appels) == n       # plus de re-veille


def test_sans_mesure_d_inactivite_rien_ne_bouge():
    ex = Executeur()
    e = Ecran(executer=ex, log=lambda m: None, inactivite=lambda: None)
    e.traiter('{"kind":"ecran","value":"off"}')
    e.pas(); e.pas()
    assert _derniers(ex) == ["true"]


def test_lecture_de_l_inactivite_par_mutter():
    from igor_mur.ecran import lire_inactivite
    vu = []

    def ex(args, **k):
        vu.append(args)
        return subprocess.CompletedProcess(args, 0, "(uint64 4321,)\n", "")
    assert lire_inactivite(ex) == 4321
    assert vu[0][vu[0].index("--method") + 1] == "org.gnome.Mutter.IdleMonitor.GetIdletime"
    assert lire_inactivite(lambda a, **k: subprocess.CompletedProcess(a, 1, "", "")) is None
    assert lire_inactivite(lambda a, **k: subprocess.CompletedProcess(a, 0, "rien", "")) is None


def test_la_methode_essayee_et_son_resultat_sont_journalises():
    journal = []
    ex = Executeur(1, 0)
    Ecran(executer=ex, log=journal.append).appliquer("off")
    assert any("GNOME ScreenSaver.SetActive(true) : échec (code 1" in l for l in journal)
    assert any("repli Mutter PowerSaveMode=3" in l and "ok" in l for l in journal)


def test_un_ordre_veille_est_journalise_a_la_reception():
    journal = []
    ex = Executeur(0)
    Ecran(executer=ex, log=journal.append).ordre_ecran("veille")
    assert any("ordre « veille » reçu" in l for l in journal)
    assert any("SetActive(true) : ok" in l for l in journal)


def test_un_gdbus_absent_est_journalise_sans_planter():
    journal = []
    ex = Executeur(FileNotFoundError("gdbus"), FileNotFoundError("gdbus"))
    assert not Ecran(executer=ex, log=journal.append).appliquer("off")
    assert any("FileNotFoundError" in l for l in journal)


def test_ordre_on_du_coeur_force_mutter_a_0_meme_eteint_par_screensaver():
    # 14 décembre : le tactile meurt avec l'écran (plus de HDMI) ; le réveil vient du cœur et doit rallumer pour de bon.
    h = Horloge()
    e, ex = _ecran_veille(h)
    h.idle = 500_000
    e.traiter('{"kind":"ecran","value":"off"}')     # éteint par ScreenSaver (pas par le repli)
    e.traiter('{"kind":"ecran","value":"on"}')
    assert ex.appels[-1][-3:] == ["org.gnome.Mutter.DisplayConfig", "PowerSaveMode", "<int32 0>"]
    assert any(a[-1] == "false" for a in ex.appels)


def test_reveil_automatique_pendant_la_maison_eteinte_pas_de_recoupe_a_30_s():
    h = Horloge()
    e, ex = _ecran_veille(h)
    h.idle = 500_000
    e.traiter('{"kind":"ecran","value":"off"}')
    h.idle = 501_000; e.pas()
    e.traiter('{"kind":"ecran","value":"on"}')     # volet rouvert : personne n'a touché, l'inactivité reste haute
    n = len(ex.appels)
    for idle in (502_000, 530_000, 600_000):
        h.idle = idle; e.pas()
    assert len(ex.appels) == n                      # ni re-veille de 30 s, ni « toucher » imaginaire


# --- la fenêtre web : Chromium en mode application (croquis 136) --------------------------------------

import os  # noqa: E402


class FauxProcessus:
    def __init__(self, args):
        self.args = args
        self.fin = threading.Event()
        self.signaux = []
        self.sourd = False   # ignore la demande polie

    def wait(self, timeout=None):
        if not self.fin.wait(timeout):
            raise subprocess.TimeoutExpired(self.args, timeout)
        return 0

    def poll(self):
        return 0 if self.fin.is_set() else None

    def terminate(self):
        self.signaux.append("term")
        if not self.sourd:
            self.fin.set()

    def kill(self):
        self.signaux.append("kill")
        self.fin.set()


class Lanceur:
    def __init__(self):
        self.processus = []
        self.kw = []

    def __call__(self, args, **kw):
        p = FauxProcessus(args)
        self.processus.append(p)
        self.kw.append(kw)
        return p


def _fenetre(monkeypatch, rapports=None, installe="/usr/bin/chromium"):
    monkeypatch.delenv("IGOR_MUR_PAGE_NAVIGATEUR", raising=False)
    monkeypatch.delenv("IGOR_MUR_NAVIGATEUR", raising=False)
    monkeypatch.delenv("IGOR_MUR_ECRAN_TAILLE", raising=False)
    lanceur = Lanceur()
    rapports = [] if rapports is None else rapports
    e = Ecran(executer=Executeur(), log=lambda m: None, popen=lanceur, chercher=lambda n: installe if n == "chromium" else None,
              rapporter=lambda: rapports.append("ferme"))
    return e, lanceur, rapports


def _arg(args, prefixe):
    return next(a[len(prefixe):] for a in args if a.startswith(prefixe))


def test_page_ouverte_dans_chromium_en_mode_application(monkeypatch):
    e, l, _ = _fenetre(monkeypatch)
    assert e.ouvrir("https://exemple.fr/a?b=1")
    args = l.processus[0].args
    assert args[0] == "/usr/bin/chromium"
    assert "--app=https://exemple.fr/a?b=1" in args
    assert "--class=igor-page" in args
    assert "--no-first-run" in args and "--no-default-browser-check" in args and "--force-dark-mode" in args
    assert "--disable-features=Translate" in args
    assert not any("no-sandbox" in a for a in args)
    assert _arg(args, "--window-size=") == "720,1280"
    assert _arg(args, "--window-position=") == "180,320"
    profil = _arg(args, "--user-data-dir=")
    assert os.path.isdir(profil)
    assert l.kw[0].get("shell") in (None, False)
    e.fermer_page()
    assert not os.path.exists(profil)


def test_taille_de_l_ecran_reglable(monkeypatch):
    e, l, _ = _fenetre(monkeypatch)
    monkeypatch.setenv("IGOR_MUR_ECRAN_TAILLE", "1200x900")
    e.ouvrir("https://exemple.fr/")
    assert _arg(l.processus[0].args, "--window-size=") == "800,600"
    assert _arg(l.processus[0].args, "--window-position=") == "200,150"
    e.fermer_page()


def test_navigateur_de_page_force(monkeypatch):
    e, l, _ = _fenetre(monkeypatch)
    monkeypatch.setenv("IGOR_MUR_PAGE_NAVIGATEUR", "/opt/c/chrome")
    e.ouvrir("https://exemple.fr/")
    assert l.processus[0].args[0] == "/opt/c/chrome"
    e.fermer_page()


def test_une_seule_fenetre_la_nouvelle_ferme_l_ancienne(monkeypatch):
    e, l, rapports = _fenetre(monkeypatch)
    e.ouvrir("https://exemple.fr/1")
    premier = l.processus[0]
    profil1 = _arg(premier.args, "--user-data-dir=")
    e.ouvrir("https://exemple.fr/2")
    assert premier.signaux == ["term"] and premier.fin.is_set()
    assert not os.path.exists(profil1)
    assert _arg(l.processus[1].args, "--user-data-dir=") != profil1
    assert rapports == []   # remplacée, pas fermée : le site ne doit pas croire la page fermée
    e.fermer_page()


def test_fermeture_par_l_utilisateur_efface_le_profil_et_le_dit_au_site(monkeypatch):
    e, l, rapports = _fenetre(monkeypatch)
    e.ouvrir("https://exemple.fr/")
    p = l.processus[0]
    profil = _arg(p.args, "--user-data-dir=")
    p.fin.set()   # le geste, la croix ou un plantage
    e._fil.join(3)
    assert not os.path.exists(profil)
    assert rapports == ["ferme"]


def test_ordre_fermer_page(monkeypatch):
    e, l, rapports = _fenetre(monkeypatch)
    e.traiter('{"kind":"lien","value":"https://exemple.fr/"}')
    p = l.processus[0]
    profil = _arg(p.args, "--user-data-dir=")
    e.traiter('{"kind":"fermer_page"}')
    assert p.signaux == ["term"]
    assert not os.path.exists(profil)
    e.traiter('{"kind":"fermer_page"}')   # rien d'ouvert : sans effet
    assert len(l.processus) == 1


def test_fenetre_figee_tuee_apres_la_demande_polie(monkeypatch):
    import igor_mur.ecran as m
    monkeypatch.setattr(m, "FERME_S", 0.05)
    e, l, _ = _fenetre(monkeypatch)
    e.ouvrir("https://exemple.fr/")
    l.processus[0].sourd = True
    e.fermer_page()
    assert l.processus[0].signaux == ["term", "kill"]


def test_chromium_absent_repli_sur_le_navigateur_regle(monkeypatch):
    appels = []
    monkeypatch.delenv("IGOR_MUR_PAGE_NAVIGATEUR", raising=False)
    monkeypatch.setenv("IGOR_MUR_NAVIGATEUR", "firefox --new-window")
    lanceur = Lanceur()
    e = Ecran(executer=lambda a, **k: appels.append(a), log=lambda m: None, popen=lanceur, chercher=lambda n: None)
    assert e.ouvrir("https://exemple.fr/a")
    assert appels == [["firefox", "--new-window", "https://exemple.fr/a"]]
    assert lanceur.processus == []


def test_lien_refuse_ne_lance_rien(monkeypatch):
    e, l, _ = _fenetre(monkeypatch)
    for v in ("http://exemple.fr/", "file:///etc/passwd", "https://a b", None):
        assert e.ouvrir(v) is False
    assert l.processus == []


def test_lancement_impossible(monkeypatch):
    monkeypatch.delenv("IGOR_MUR_PAGE_NAVIGATEUR", raising=False)
    def casse(args, **kw):
        raise OSError("non")
    e = Ecran(executer=Executeur(), log=lambda m: None, popen=casse, chercher=lambda n: "/usr/bin/chromium")
    assert e.ouvrir("https://exemple.fr/") is False
    assert e._page is None

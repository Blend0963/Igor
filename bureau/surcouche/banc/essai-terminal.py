"""L'espace « Terminal » pour de vrai : la vraie surcouche (Quickshell), le vrai foot, le vrai igor-poste, un vrai `sshd`
local et un vrai `tmux`, dans un compositeur sans écran (sway). La souris clique, le clavier tape ; le service d'Igor est
faux (il note ce qu'il reçoit). Hyprland n'est pas là : sway pose la fenêtre dans le trou, à la même place.

    nix shell nixpkgs#{quickshell,sway,grim,wtype,foot,tmux,openssh} -c python3 surcouche/banc/essai-terminal.py DOSSIER_DES_CAPTURES
"""
import json
import os
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

ICI = pathlib.Path(__file__).resolve().parent
BUREAU = ICI.parent.parent
sys.path[:0] = [str(BUREAU / "tests"), str(BUREAU)]
from poste_reel import Banc, _tuer, attendre  # noqa: E402

LARGEUR, HAUTEUR = 1280, 720
captures = pathlib.Path(sys.argv[1]).resolve()
captures.mkdir(parents=True, exist_ok=True)


def sortie(*args):
    return subprocess.run(args, capture_output=True, text=True, check=True).stdout.split()


class Scene(Banc):
    def dresser(self):
        t, run = self.base, self.execution
        polices = sortie("nix", "build", "--no-link", "--print-out-paths", "nixpkgs#barlow", "nixpkgs#rubik") + os.environ.get("IGOR_BANC_MONO", "").split()
        (t / "fonts.conf").write_text('<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>' + "".join(f"<dir>{p}/share/fonts</dir>" for p in polices)
                                      + f"<alias><family>Noto Sans Mono</family><prefer><family>DejaVu Sans Mono</family></prefer></alias><cachedir>{t}/cache</cachedir></fontconfig>")
        mesa = [p for p in sortie("nix", "build", "--no-link", "--print-out-paths", "nixpkgs#mesa")][0]
        os.environ.update({
            "XDG_RUNTIME_DIR": str(run), "XDG_CACHE_HOME": f"{t}/cache", "XDG_STATE_HOME": f"{t}/state", "XDG_DATA_HOME": f"{t}/data", "FONTCONFIG_FILE": f"{t}/fonts.conf",
            "LC_ALL": "C.UTF-8", "WLR_BACKENDS": "headless", "WLR_RENDERER": "pixman", "WLR_LIBINPUT_NO_DEVICES": "1", "QT_QPA_PLATFORM": "wayland", "LIBGL_ALWAYS_SOFTWARE": "1",
            "__EGL_VENDOR_LIBRARY_DIRS": f"{mesa}/share/glvnd/egl_vendor.d", "LIBGL_DRIVERS_PATH": f"{mesa}/lib/dri", "GBM_BACKENDS_PATH": f"{mesa}/lib/gbm"})
        os.environ.pop("HYPRLAND_INSTANCE_SIGNATURE", None)
        (t / "sway.conf").write_text(f"output HEADLESS-1 resolution {LARGEUR}x{HAUTEUR}\noutput * bg #141416 solid_color\nfocus_follows_mouse no\n"
                                     'for_window [app_id="igor-terminal"] floating enable, border none, resize set 706 324, move absolute position 240 116\n')
        self.sway = subprocess.Popen(["sway", "-c", str(t / "sway.conf")], stdout=open(t / "sway.log", "w"), stderr=subprocess.STDOUT, start_new_session=True)
        os.environ["WAYLAND_DISPLAY"] = attendre(lambda: next((p.name for p in run.glob("wayland-*") if p.suffix == ""), None), quoi="sway")
        os.environ["SWAYSOCK"] = str(attendre(lambda: next(iter(run.glob("sway-ipc*")), None), quoi="swaymsg"))
        # Ce que nixos/poste.nix met sur le chemin de la surcouche, et la palette de nixos/habillage.nix pour foot.
        (t / "bin").mkdir()
        (t / "bin/igor-poste").write_text(f'#!{shutil.which("bash")}\nexport PYTHONPATH={BUREAU}\nexec {sys.executable} -m igor_poste "$@"\n')
        if os.environ.get("IGOR_BANC_POSTE"):             # la commande construite par le module (igor.poste.commande)
            (t / "bin/igor-poste").write_text(f'#!{shutil.which("bash")}\nexec {os.environ["IGOR_BANC_POSTE"]} "$@"\n')
        (t / "bin/igor-poste").chmod(0o700)
        os.environ["PATH"] = f"{t}/bin:" + os.environ["PATH"]
        (self.pc / ".config/foot").mkdir(parents=True)
        (self.pc / ".config/foot/foot.ini").write_text("[main]\nfont=DejaVu Sans Mono:size=9\npad=14x12\n[colors-dark]\nbackground=272727\nforeground=ece7de\n")
        self.faux_igor()

    # ----- un faux service d'Igor : l'état, et la réponse à « aide » -----
    def faux_igor(self):
        self.recu, self.dossier = [], self.execution / "igor"
        self.dossier.mkdir(mode=0o700)
        self.ecrire_etat()
        s = socket.socket(socket.AF_UNIX)
        s.bind(str(self.dossier / "prise"))
        s.listen(8)

        def servir():
            while True:
                c, _ = s.accept()
                r = json.loads(c.makefile("rb").readline() or b"{}")
                if r.get("commande") == "terminal":
                    self.recu.append(r)
                    o = {"ok": True, "texte": "Le dossier contient un fichier de configuration.", "etapes": [{"commande": "touch ne-doit-pas-partir-seul", "modifie": True}, {"commande": "ls -la", "modifie": False}]}
                else:
                    o = {"ok": False, "erreur": "hors_ligne"}
                try:
                    c.sendall((json.dumps(o) + "\n").encode())
                except OSError:
                    pass
                c.close()
        threading.Thread(target=servir, daemon=True).start()

    def ecrire_etat(self, **plus):
        e = {"version": 1, "maj": int(time.time() * 1000), "site": "relie", "presence": "actif", "maison": True, "batterie": 80, "enCharge": False, "visio": False,
             "concentration": {"active": False, "jusqua": None}, "ligne": "", **plus}
        (self.dossier / "etat.tmp").write_text(json.dumps(e))
        os.replace(self.dossier / "etat.tmp", self.dossier / "etat.json")

    def surcouche(self):
        self.qs = self._comptes(self.pc, shutil.which("bash"), ["quickshell", "-p", str(BUREAU / "surcouche/shell.qml")], {"IGOR_POSTE_LA": "1", "IGOR_TERMINAL_ECRAN": "HEADLESS-1"})
        time.sleep(7)

    # ----- la souris, le clavier, l'œil -----
    def clic(self, x, y):
        subprocess.run([sys.executable, str(ICI / "pointeur.py"), str(LARGEUR), str(HAUTEUR), str(x), str(y), "gauche"], check=True, capture_output=True)
        time.sleep(0.8)

    def clavier(self, texte, entree=True):
        subprocess.run(["wtype", "-s", "300", "-d", "15", texte, *(["-k", "Return"] if entree else [])], check=True)
        time.sleep(1.2)

    def photo(self, nom):
        subprocess.run(["grim", str(captures / f"reel-{nom}.png")], check=True)

    def voir(self):
        """L'état, demandé à tmux : la prise, elle, n'écoute que Quickshell."""
        return self.tmux("list-panes", "-s", "-t", "igor", "-F", "#{@igor-nom} #{window_active}")


def main():
    b = Scene(pathlib.Path(tempfile.mkdtemp(prefix="it-", dir=os.environ.get("TMPDIR", "/tmp"))))
    ok = True

    def verifier(quoi, vrai):
        nonlocal ok
        ok &= bool(vrai)
        print(("bon    : " if vrai else "ÉCHEC  : ") + quoi, flush=True)
    try:
        b.dresser()
        projet = b.serveur / "projet"
        (projet / "donnees").mkdir(parents=True)
        (projet / "docker-compose.yml").write_text("services:\n  site:\n    image: exemple/site:3\n")
        (projet / "nom <b>piégé<b> $(touch PIRATE).txt").write_text("x")
        qs = os.path.realpath(shutil.which("quickshell"))
        paquet = qs.split("/bin/")[0]
        # Le vrai réglage : la prise n'écoute que le paquet de Quickshell.
        (b.base / "machines.json").write_text(json.dumps([b.machine("serveur-1", titre="Serveur 1")]))
        b.service = b._comptes(b.pc, shutil.which("bash"), [str(b.base / "bin/igor-poste"), "service"],
                               {"IGOR_POSTE_SURCOUCHE": paquet, "IGOR_POSTE_MACHINES": str(b.base / "machines.json"), "SSH_AUTH_SOCK": ""})
        attendre(b.prise.exists, quoi="igor-poste")
        verifier("un autre programme que la surcouche est refusé", b.dire("machine_ecrire", machine={}) == {"ok": False, "erreur": "refuse"})
        b.surcouche()
        # Le raccourci (« igor-surcouche terminal ») ouvre le vrai terminal.
        subprocess.run(["quickshell", "-p", str(BUREAU / "surcouche/shell.qml"), "ipc", "call", "igor", "terminal"], check=True, capture_output=True)
        # La page « Homelab » demande une machine alors que l'espace est en vue : une proposition, et rien d'autre.
        b.ecrire_etat(ouvrir={"page": "terminal", "nom": "vm-exemple", "a": int(time.time() * 1000)})
        attendre(lambda: "igor-terminal" in subprocess.run(["swaymsg", "-t", "get_tree"], capture_output=True, text=True).stdout, quoi="foot")
        time.sleep(1.5)
        b.photo("0-proposition")
        # « Ouvrir » : elle est inconnue. Le formulaire, avec son seul nom, et aucune connexion.
        b.clic(520, 469)
        b.photo("1-machine-inconnue")
        verifier("une machine inconnue n'ouvre aucun onglet", "vm-exemple" not in b.voir())
        # On la remplit au clavier : adresse, Entrée, compte ; le port ; « Enregistrer ».
        b.clic(1110, 249)
        b.clavier("localhost")
        b.clavier(b.compte, entree=False)
        b.clic(1010, 405)
        subprocess.run(["wtype", "-s", "300", "-k", "BackSpace", "-k", "BackSpace"], check=True)
        b.clavier(str(b.port), entree=False)
        b.photo("2-formulaire")
        b.clic(1025, 547)
        attendre(lambda: "vm-exemple" in b.voir(), quoi="l'onglet de la machine ajoutée")
        time.sleep(2.5)
        b.photo("3-premiere-connexion")
        garde = json.loads((b.pc / ".config/igor/poste/machines.json").read_text())
        verifier("la machine ajoutée est enregistrée", garde[0]["nom"] == "vm-exemple" and garde[0]["port"] == b.port)
        verifier("aucune clé acceptée seule", not (b.pc / ".ssh/known_hosts").exists())
        b.clic(1045, 192)                                 # « Voir l'empreinte »
        time.sleep(1.5)
        b.photo("4-empreinte")
        verifier("voir l'empreinte ne l'accepte pas", not (b.pc / ".ssh/known_hosts").exists())
        b.clic(1070, 302)                                 # « Accepter l'empreinte »
        attendre(lambda: (b.pc / ".ssh/known_hosts").exists(), quoi="known_hosts")
        time.sleep(4)
        # Le clavier est revenu au vrai terminal ; la liste suit « cd ».
        b.clic(590, 300)
        b.clavier("cd ~/projet && ls")
        time.sleep(2)
        b.photo("5-suivi")
        verifier("la commande tapée a tourné sur la machine", "docker-compose.yml" in b.ecran("vm-exemple"))
        # Igor : joindre la sortie, relire, demander, écrire l'étape.
        b.clic(806, 82)
        b.clic(1040, 619)                                 # « Joindre la sortie »
        time.sleep(1)
        b.photo("6-sortie-jointe")
        verifier("rien n'est parti à Igor avant la question", b.recu == [])
        b.clic(1090, 669)
        b.clavier("que contient ce dossier ?")
        time.sleep(2)
        b.photo("7-igor")
        r = b.recu[-1] if b.recu else {}
        verifier("Igor reçoit la question et la sortie montrée", r.get("quoi") == "aide" and "docker-compose.yml" in (r.get("sorties") or [{}])[0].get("texte", ""))
        print("reçu par Igor :", json.dumps(r, ensure_ascii=False)[:400])
        b.clic(1203, 353)                                 # « Écrire » de la première étape
        time.sleep(1)
        b.photo("8-ecrite")
        verifier("« Écrire » pose la commande", "touch ne-doit-pas-partir-seul" in b.ecran("vm-exemple"))
        verifier("… sans l'envoyer", not (projet / "ne-doit-pas-partir-seul").exists())
        b.clic(590, 330)                                  # (sous Hyprland, le clavier y revient de lui-même)
        b.clavier("")
        time.sleep(1.5)
        verifier("Entrée, tapée par la personne, l'envoie", (projet / "ne-doit-pas-partir-seul").exists())
        b.photo("9-executee")
        # Un fichier : son début, à droite. Un dossier : la liste y va, et « cd » s'écrit.
        b.clic(421, 595)
        time.sleep(1)
        b.photo("10-fichier")
        b.clic(308, 595)
        time.sleep(1)
        b.photo("11-dossier")
        verifier("un dossier choisi écrit « cd »", "cd " in b.ecran("vm-exemple").strip().splitlines()[-1])
        # Une seconde machine à côté : son empreinte est celle déjà acceptée.
        b.clic(100, 187)
        attendre(lambda: "serveur-1" in b.voir(), quoi="le second onglet")
        time.sleep(4)
        b.clic(875, 82)
        time.sleep(1.5)
        b.photo("12-cote-a-cote")
        verifier("deux terminaux dans la même fenêtre", b.tmux("list-panes", "-t", "igor", "-F", "x").split() == ["x", "x"])
        verifier("le nom piégé n'a rien lancé", not list(b.base.rglob("PIRATE")))
        journal = (b.base / "pc.log").read_text(errors="replace")
        faux = [l for l in journal.splitlines() if any(m in l for m in ("terminal/", "poste.js", "Poste.qml", "TypeError", "ReferenceError", "Traceback"))]
        verifier("aucune erreur de la surcouche", not faux)
        print("\n".join(faux[:12]))
    except AssertionError:
        b.photo("echec")
        print((b.base / "pc.log").read_text(errors="replace")[-3000:])
        raise
    finally:
        b.arreter()
        if hasattr(b, "sway"):
            _tuer(b.sway)
        shutil.rmtree(b.base, ignore_errors=True)
    return 0 if ok else 1


sys.exit(main())

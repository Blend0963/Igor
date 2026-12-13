"""L'écran du mur : allumé et éteint par les ordres du site, dans la session GNOME de l'utilisateur `mur`.

Il ouvre aussi les pages que le site demande (ordre `lien`, https seulement : le navigateur du mur, B2) dans
une fenêtre à part du vrai navigateur (`IGOR_MUR_NAVIGATEUR`, par défaut `xdg-open`), jamais par un shell.
À ESSAYER SUR L'ORDINATEUR DU MUR : la fenêtre à part au-dessus du kiosque n'a été essayée qu'avec un faux lanceur.

Le service se branche sur la prise de l'agent (commande `ecouter`) et reçoit des lignes JSON
`{"kind":"ecran","value":"off"}`. Il tourne dans la session de l'utilisateur, car `gdbus --session`
doit parler au bus de cette session.
"""
import json
import os
import shlex
import socket
import subprocess
import sys

DELAI_S = 10


def _gdbus(*args: str) -> list:
    return ["gdbus", "call", "--session", *args]


SCREENSAVER = ["--dest", "org.gnome.ScreenSaver", "--object-path", "/org/gnome/ScreenSaver", "--method", "org.gnome.ScreenSaver.SetActive"]
MUTTER = ["--dest", "org.gnome.Mutter.DisplayConfig", "--object-path", "/org/gnome/Mutter/DisplayConfig",
          "--method", "org.freedesktop.DBus.Properties.Set", "org.gnome.Mutter.DisplayConfig", "PowerSaveMode"]


class Ecran:
    def __init__(self, executer=subprocess.run, log=None):
        self._executer = executer
        self._log = log or (lambda m: print(m, file=sys.stderr, flush=True))
        self._par_mutter = False  # la dernière extinction est passée par le repli : le rallumage doit l'annuler

    def _lancer(self, args: list) -> bool:
        try:
            r = self._executer(args, capture_output=True, text=True, timeout=DELAI_S, check=False)
        except (OSError, subprocess.SubprocessError) as e:
            self._log(f"écran : {args[0]} a échoué ({e})")
            return False
        return r.returncode == 0

    def appliquer(self, valeur: str) -> bool:
        """« off » éteint, « on » rallume. Rend vrai si une des deux méthodes a répondu."""
        if valeur not in ("on", "off"):
            self._log(f"écran : valeur ignorée ({valeur!r})")
            return False
        eteindre = valeur == "off"
        bon = self._lancer(_gdbus(*SCREENSAVER, "true" if eteindre else "false"))
        if eteindre:
            self._par_mutter = False
            if not bon:
                # Session GNOME Kiosk : pas d'économiseur d'écran, on coupe par le gestionnaire d'affichage.
                bon = self._lancer(_gdbus(*MUTTER, "<int32 3>"))
                self._par_mutter = bon
        elif not bon or self._par_mutter:
            bon = self._lancer(_gdbus(*MUTTER, "<int32 0>")) or bon
            self._par_mutter = False
        if not bon:
            self._log(f"écran : impossible de passer à {valeur}")
        return bon

    def ouvrir(self, url) -> bool:
        """Ouvre une page https dans le vrai navigateur (une fenêtre à part)."""
        from .agent import lien_valide
        if not lien_valide(url):
            self._log("écran : lien refusé")
            return False
        commande = shlex.split(os.environ.get("IGOR_MUR_NAVIGATEUR") or "xdg-open")
        if not commande:
            return False
        try:
            self._executer([*commande, url], capture_output=True, text=True, timeout=DELAI_S, check=False)
        except (OSError, subprocess.SubprocessError) as e:
            self._log(f"écran : navigateur indisponible ({e})")
            return False
        return True

    def traiter(self, ligne: str) -> None:
        try:
            ordre = json.loads(ligne)
        except ValueError:
            return
        if not isinstance(ordre, dict) or not isinstance(ordre.get("kind"), str):
            return
        if ordre["kind"] == "ecran" and isinstance(ordre.get("value"), str):
            self.appliquer(ordre["value"])
        elif ordre["kind"] == "lien":
            self.ouvrir(ordre.get("value"))
        elif ordre["kind"] == "luminosite":
            self._log("écran : luminosité reçue, pas encore prise en charge (ignorée)")

    def servir(self, prise: str, arret, pause: float = 5.0) -> None:
        """S'abonne à l'agent ; se reconnecte tant que `arret` n'est pas levé."""
        while not arret.is_set():
            try:
                with socket.socket(socket.AF_UNIX) as s:
                    s.connect(prise)
                    s.sendall(b"ecouter\n")
                    for ligne in s.makefile(encoding="utf-8", errors="replace"):
                        self.traiter(ligne)
                        if arret.is_set():
                            return
            except OSError as e:
                self._log(f"écran : prise de l'agent indisponible ({e})")
            arret.wait(pause)

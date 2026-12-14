"""L'écran du mur : allumé et éteint par les ordres du site, dans la session GNOME de l'utilisateur `mur`.

Il ferme aussi le navigateur du kiosque quand le chien de garde de l'agent le demande (`relancer` : la page
est restée muette plus de 60 s ; kiosque.sh le relance). Il ouvre aussi les pages que le site demande (ordre `lien`, https seulement : le navigateur du mur, B2) dans
une fenêtre à part du vrai navigateur (`IGOR_MUR_NAVIGATEUR`, par défaut `xdg-open`), jamais par un shell.
À ESSAYER SUR L'ORDINATEUR DU MUR : la fenêtre à part au-dessus du kiosque n'a été essayée qu'avec un faux lanceur.

Le service se branche sur la prise de l'agent (commande `ecouter`) et reçoit des lignes JSON
`{"kind":"ecran","value":"off"}`. Il tourne dans la session de l'utilisateur, car `gdbus --session`
doit parler au bus de cette session.

Trois valeurs :
- `off` : « maison éteinte » (le cœur). Un toucher rallume l'écran, qui se rééteint après 30 s sans toucher,
  tant que le cœur n'a pas dit `on` (une lumière rallumée, la clé revenue).
- `veille` : le bouton « Éteindre l'écran » du mur. Un toucher rallume pour de bon (sauf si la maison dort).
- `on` : rallume (ScreenSaver, puis Mutter PowerSaveMode=0 dans tous les cas), et la maison ne dort plus. C'est le
  réveil automatique du cœur : le tactile du mur meurt avec l'écran, un toucher ne peut pas le rallumer.
Le toucher se voit au temps d'inactivité de la session (Mutter, `IdleMonitor.GetIdletime`), relevé chaque
seconde tant que l'écran est éteint ou que la maison dort : quand il retombe, quelqu'un a touché l'écran.
À ESSAYER SUR L'ORDINATEUR DU MUR : le relevé de Mutter n'a été essayé qu'avec de fausses réponses.
"""
import json
import os
import re
import shlex
import socket
import subprocess
import sys
import threading
import time

DELAI_S = 10
FIGE_S = 10          # un navigateur qui ne se ferme pas en 10 s après la demande polie est tué (SIGKILL)
REVEILLE_S = 30      # maison éteinte : l'écran rallumé au toucher se rééteint après 30 s sans toucher
RELEVE_S = 1.0       # le relevé de l'inactivité, tant qu'il sert
PROFILS = "~/.local/share/igor-mur/"   # les profils du navigateur du kiosque (kiosque.sh, dépôt de travail)


def _gdbus(*args: str) -> list:
    return ["gdbus", "call", "--session", *args]


SCREENSAVER = ["--dest", "org.gnome.ScreenSaver", "--object-path", "/org/gnome/ScreenSaver", "--method", "org.gnome.ScreenSaver.SetActive"]
MUTTER = ["--dest", "org.gnome.Mutter.DisplayConfig", "--object-path", "/org/gnome/Mutter/DisplayConfig",
          "--method", "org.freedesktop.DBus.Properties.Set", "org.gnome.Mutter.DisplayConfig", "PowerSaveMode"]

IDLE = ["--dest", "org.gnome.Mutter.IdleMonitor", "--object-path", "/org/gnome/Mutter/IdleMonitor/Core",
        "--method", "org.gnome.Mutter.IdleMonitor.GetIdletime"]
_UINT = re.compile(r"\(uint64 (\d+),\)")


def lire_inactivite(executer=subprocess.run):
    """Le temps depuis le dernier toucher (ms), ou None si Mutter ne répond pas."""
    try:
        r = executer(_gdbus(*IDLE), capture_output=True, text=True, timeout=DELAI_S, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    m = _UINT.search(r.stdout or "") if r.returncode == 0 else None
    return int(m.group(1)) if m else None


class Ecran:
    def __init__(self, executer=subprocess.run, log=None, inactivite=None, dormir=time.sleep):
        self._executer = executer
        self._dormir = dormir
        self._log = log or (lambda m: print(m, file=sys.stderr, flush=True))
        self._par_mutter = False  # la dernière extinction est passée par le repli : le rallumage doit l'annuler
        self._inactivite = inactivite or (lambda: lire_inactivite(self._executer))
        self._eteint = False      # éteint par un ordre ou par la re-veille
        self._sommeil = False     # « maison éteinte » : le cœur a dit off, pas encore on
        self._idle_prec = None    # le relevé précédent, tant que l'écran est éteint
        self._verrou = threading.Lock()

    def _lancer(self, args: list, methode: str = "") -> bool:
        """Lance la commande ; journalise la méthode essayée et son résultat (jamais de secret : seulement gdbus)."""
        nom = methode or args[0]
        try:
            r = self._executer(args, capture_output=True, text=True, timeout=DELAI_S, check=False)
        except (OSError, subprocess.SubprocessError) as e:
            self._log(f"écran : méthode {nom} : échec ({type(e).__name__}: {e})")
            return False
        bon = r.returncode == 0
        if bon:
            self._log(f"écran : méthode {nom} : ok")
        else:
            erreur = " ".join(str(getattr(r, "stderr", "") or "").split())[:120]
            self._log(f"écran : méthode {nom} : échec (code {r.returncode}{', ' + erreur if erreur else ''})")
        return bon

    def appliquer(self, valeur: str, forcer: bool = False) -> bool:
        """« off » éteint, « on » rallume. Rend vrai si une des deux méthodes a répondu.

        `forcer` (l'ordre « on » du cœur) : l'écran est aussi remis sous tension par Mutter (PowerSaveMode=0), même
        éteint par l'économiseur : GNOME a pu couper le signal HDMI de lui-même, et le tactile du mur meurt avec lui."""
        if valeur not in ("on", "off"):
            self._log(f"écran : valeur ignorée ({valeur!r})")
            return False
        eteindre = valeur == "off"
        bon = self._lancer(_gdbus(*SCREENSAVER, "true" if eteindre else "false"), f"GNOME ScreenSaver.SetActive({'true' if eteindre else 'false'})")
        if eteindre:
            self._par_mutter = False
            if not bon:
                # Session GNOME Kiosk : pas d'économiseur d'écran, on coupe par le gestionnaire d'affichage.
                bon = self._lancer(_gdbus(*MUTTER, "<int32 3>"), "repli Mutter PowerSaveMode=3 (éteint)")
                self._par_mutter = bon
        elif not bon or self._par_mutter or forcer:
            bon = self._lancer(_gdbus(*MUTTER, "<int32 0>"), "Mutter PowerSaveMode=0 (allumé)") or bon
            self._par_mutter = False
        if not bon:
            self._log(f"écran : impossible de passer à {valeur}")
        return bon

    def ordre_ecran(self, valeur: str) -> None:
        if valeur not in ("on", "off", "veille"):
            self._log(f"écran : valeur ignorée ({valeur!r})")
            return
        self._log(f"écran : ordre « {valeur} » reçu de l'agent")
        with self._verrou:
            if valeur == "on":
                # Le réveil automatique (une lumière, un volet, le vidéoprojecteur, la clé) : la maison ne dort plus,
                # donc plus de re-veille de 30 s, même si personne n'a touché l'écran.
                self._sommeil = False
                self._eteint = False
                self._idle_prec = None
                self.appliquer("on", forcer=True)
                return
            if valeur == "off":
                self._sommeil = True
            self._eteint = True
            self._idle_prec = None
            self.appliquer("off")

    def pas(self) -> None:
        """Un relevé : rallume au toucher ; la maison endormie, rééteint après 30 s sans toucher."""
        with self._verrou:
            if not (self._eteint or self._sommeil):
                return
            idle = self._inactivite()
            if idle is None:
                return
            if self._eteint:
                prec, self._idle_prec = self._idle_prec, idle
                if prec is not None and idle < prec:
                    self._eteint = False
                    self.appliquer("on")
            elif idle >= REVEILLE_S * 1000:
                self._eteint = True
                self._idle_prec = idle
                self.appliquer("off")

    def surveiller(self, arret, pause: float = RELEVE_S) -> None:
        while not arret.wait(pause):
            try:
                self.pas()
            except Exception as e:  # noqa: BLE001 - la surveillance ne doit jamais tomber
                self._log(f"écran : relevé impossible ({type(e).__name__})")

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

    def relancer(self) -> bool:
        """Le chien de garde de l'agent : ferme le navigateur du kiosque (comme Alt+F4) ; kiosque.sh le relance
        avec un lien neuf. Seulement le navigateur de cet utilisateur lancé sur un profil du kiosque (comme
        `arreter` de kiosque.sh : Firefox `--profile`, Chromium `--user-data-dir=`, sous PROFILS ; jamais la session
        GNOME Kiosk elle-même) ; `IGOR_MUR_RELANCE` pour une autre commande ; jamais par un shell.
        Un navigateur figé ignore la demande polie (SIGTERM) : toujours là après FIGE_S secondes, il est tué (SIGKILL)."""
        reglee = shlex.split(os.environ.get("IGOR_MUR_RELANCE") or "")
        motif = "(--profile |--user-data-dir=)" + re.escape(os.path.expanduser(PROFILS))
        qui = ["-u", str(os.getuid()), "-f", "--", motif]
        commande = reglee or ["pkill", *qui]
        try:
            r = self._executer(commande, capture_output=True, text=True, timeout=DELAI_S, check=False)
        except (OSError, subprocess.SubprocessError) as e:
            self._log(f"écran : relance du navigateur impossible ({type(e).__name__})")
            return False
        # pkill : 0 = fermé, 1 = rien à fermer (kiosque.sh relance de toute façon s'il tourne).
        if r.returncode != 0:
            self._log(f"écran : aucun navigateur du kiosque à fermer (code {r.returncode})")
            return False
        if not reglee and not self._attendre_fin(qui):
            # Un Firefox figé ignore SIGTERM : kiosque.sh attendrait sa fin pour toujours.
            try:
                self._executer(["pkill", "-KILL", *qui], capture_output=True, text=True, timeout=DELAI_S, check=False)
            except (OSError, subprocess.SubprocessError) as e:
                self._log(f"écran : navigateur figé, impossible de le tuer ({type(e).__name__})")
                return False
            self._log(f"écran : navigateur du kiosque figé (toujours là après {FIGE_S} s), tué ; kiosque.sh le relance")
            return True
        self._log("écran : navigateur du kiosque fermé, kiosque.sh le relance")
        return True

    def _attendre_fin(self, qui: list) -> bool:
        """Vrai si le navigateur s'est fermé dans les FIGE_S secondes (pgrep : 1 = plus rien)."""
        for _ in range(FIGE_S):
            try:
                r = self._executer(["pgrep", *qui], capture_output=True, text=True, timeout=DELAI_S, check=False)
            except (OSError, subprocess.SubprocessError):
                return True   # pas de pgrep : on ne tue rien à l'aveugle
            if r.returncode != 0:
                return True
            self._dormir(1)
        return False

    def traiter(self, ligne: str) -> None:
        try:
            ordre = json.loads(ligne)
        except ValueError:
            return
        if not isinstance(ordre, dict) or not isinstance(ordre.get("kind"), str):
            return
        if ordre["kind"] == "ecran" and isinstance(ordre.get("value"), str):
            self.ordre_ecran(ordre["value"])
        elif ordre["kind"] == "lien":
            self.ouvrir(ordre.get("value"))
        elif ordre["kind"] == "relancer":
            self.relancer()
        elif ordre["kind"] == "luminosite":
            self._log("écran : luminosité reçue, pas encore prise en charge (ignorée)")

    def servir(self, prise: str, arret, pause: float = 5.0, surveiller: bool = False) -> None:
        """S'abonne à l'agent ; se reconnecte tant que `arret` n'est pas levé."""
        if surveiller:
            threading.Thread(target=self.surveiller, args=(arret,), daemon=True).start()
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

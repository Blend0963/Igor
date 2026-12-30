"""tmux : les terminaux eux-mêmes. Un serveur à nous (sa prise dans notre dossier 0700, son réglage écrit ici), une session.

Chaque machine a UNE case ; une case garde son nom (`@igor-nom`) et son jeton de suivi, si bien qu'un redémarrage de ce
service retrouve tout : la session tmux continue sans lui. On agit par des listes d'arguments ; on écoute par le mode de
contrôle (`tmux -C`), qui rend la sortie brute des cases (suivi.py) sans compter dans la taille des fenêtres."""
import os
import re
import subprocess
import sys
import threading

from .journal import journal

SESSION = "igor"
CASE = re.compile(r"\A%[0-9]{1,9}\Z")
_OCTAL = re.compile(rb"\\([0-7]{3})")

REGLAGE = """# Écrit par igor-poste à chaque démarrage.
set -s exit-empty off
set -s escape-time 10
set -s set-clipboard off
set -s copy-command "@COPIER@"
set -g default-terminal "tmux-256color"
set -s terminal-features[90] "xterm-256color:RGB"
set -g status off
set -g mouse on
set -g history-limit 20000
set -g remain-on-exit on
set -g remain-on-exit-format ""
set -g allow-passthrough off
set -g allow-rename off
set -g allow-set-title off
set -g automatic-rename off
set -g set-titles off
set -g detach-on-destroy off
set -g destroy-unattached off
set -g window-size latest
set -g focus-events on
set -g update-environment ""
set -g pane-border-style "fg=#3a3936"
set -g pane-active-border-style "fg=#3a3936"
set -g prefix None
set -g prefix2 None
unbind-key -aq -T prefix
@SOURIS@"""
# Les menus de tmux (clic droit) et ses boutons savent fermer, relancer, diviser ou déplacer une case : sans objet ici, et
# hors de notre vue. La molette, le choix d'un texte et le partage de la place restent.
SANS = [m + "MouseDown3" + ou for m in ("", "M-") for ou in ("Pane", "Status", "StatusLeft", "StatusRight", "StatusDefault", "Empty", "Border", "ScrollbarUp", "ScrollbarSlider", "ScrollbarDown")] + [
    f"MouseDown1Control{n}" for n in range(10)] + [f"{m}-MouseDrag1{ou}" for m in "MC" for ou in ("Pane", "Border", "Empty")]
REGLAGE = REGLAGE.replace("@SOURIS@", "".join(f"unbind-key -q -T root {t}\n" for t in SANS))


RATTACHER = "import fcntl, os, sys, termios; fcntl.ioctl(0, termios.TIOCSCTTY, 0); os.execvp(sys.argv[1], sys.argv[1:])"


class TmuxErreur(Exception):
    pass


def argument(texte: str) -> str:
    """Un argument pour tmux : un « ; » final y sépare deux commandes, sauf précédé d'une barre oblique inverse."""
    return texte[:-1] + "\\;" if texte.endswith(";") else texte


class Tmux:
    def __init__(self, dossier: str, copier: str = "wl-copy", programme: str = "tmux"):
        self.prise = os.path.join(dossier, "tmux")
        self._reglage = os.path.join(dossier, "tmux.conf")
        self._copier, self._programme = copier, programme

    def _args(self, *mots) -> list:
        return [self._programme, "-S", self.prise, "-f", self._reglage, *mots]

    def faire(self, *mots) -> str:
        try:
            r = subprocess.run(self._args(*mots), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
        except (OSError, subprocess.TimeoutExpired) as e:
            raise TmuxErreur(type(e).__name__) from None
        if r.returncode:
            raise TmuxErreur(r.stderr.decode("utf-8", "replace").strip()[:200])
        return r.stdout.decode("utf-8", "replace")

    def demarrer(self, premiere: list, dossier: str) -> str | None:
        """Ouvre la session si elle n'existe pas ; rend la première case si elle vient de naître."""
        with open(self._reglage, "w", encoding="utf-8", opener=lambda c, d: os.open(c, d, 0o600)) as f:
            f.write(REGLAGE.replace("@COPIER@", self._copier))
        try:
            self.faire("has-session", "-t", "=" + SESSION)
        except TmuxErreur:
            return self.faire("new-session", "-d", "-P", "-F", "#{pane_id}", "-s", SESSION, "-x", "120", "-y", "32", "-c", dossier, "--", *map(argument, premiere)).strip()
        try:
            self.faire("source-file", self._reglage)
        except TmuxErreur:
            pass                                # l'ancien réglage reste en place
        return None

    def ouvrir(self, args: list, dossier: str) -> str:
        """Une case de plus, dans sa fenêtre, sans y aller."""
        return self.faire("new-window", "-d", "-P", "-F", "#{pane_id}", "-t", "=" + SESSION + ":", "-c", dossier, "--", *map(argument, args)).strip()

    def relancer(self, case: str, args: list, dossier: str) -> None:
        self.faire("respawn-pane", "-k", "-t", case, "-c", dossier, "--", *map(argument, args))

    def marquer(self, case: str, nom: str, jeton: str) -> None:
        self.faire("set-option", "-p", "-t", case, "@igor-nom", nom, ";", "set-option", "-p", "-t", case, "@igor-jeton", jeton)

    def cases(self) -> list:
        rendu = self.faire("list-panes", "-s", "-t", "=" + SESSION, "-F", "#{pane_id} #{pane_dead} #{?pane_dead_status,#{pane_dead_status},-} #{window_id} #{pane_active} #{window_active} #{?bracket_paste_flag,1,0} #{@igor-nom} #{@igor-jeton}")
        champs = ("case", "mort", "code", "fenetre", "active", "devant", "collage", "nom", "jeton")
        return [dict(zip(champs, l.split(" "))) for l in rendu.splitlines() if l.count(" ") == len(champs) - 1]

    def ecran(self, case: str) -> str:
        """Le texte de la case, lignes repliées recollées."""
        return self.faire("capture-pane", "-p", "-J", "-t", case)

    def montrer(self, case: str) -> None:
        self.faire("select-window", "-t", case, ";", "select-pane", "-t", case)

    def fermer(self, case: str) -> None:
        self.faire("kill-pane", "-t", case)

    def cote_a_cote(self, gauche: str, droite: str) -> None:
        self.faire("join-pane", "-d", "-h", "-l", "50%", "-s", droite, "-t", gauche)

    def separer(self, case: str) -> None:
        self.faire("break-pane", "-d", "-s", case)

    def ensemble(self, case: str, oui: bool) -> None:
        """Ce que la personne tape dans une case va aussi dans l'autre."""
        self.faire("set-option", "-w", "-t", case, "synchronize-panes", "on" if oui else "off")

    def ecrire(self, case: str, texte: str, vises: list, envoyer: bool = False, seule: bool = False) -> None:
        """Pose `texte` à l'invite, tel quel et sans retour à la ligne (`send-keys -l`). `vises` : les cases qui le recevront.
        `envoyer` : Entrée en plus ; seul `cd` le demande (poste.c_cd). `seule` : « Écrire dans les deux » est allumé, et la ligne
        ne vaut que pour cette case ; il s'éteint le temps de l'écrire.

        Une case remontée dans son défilement prendrait le texte pour des raccourcis : on l'en sort d'abord. Puis la ligne est
        effacée : celle que NOUS y avions écrite, ou ce qui a été tapé d'avance sans s'afficher (suivi.py voit le reste). Tout cela en un seul appel : rien ne se glisse entre."""
        sortir = [m for c in vises for m in ("copy-mode", "-q", "-t", c, ";")]
        def ensemble(v):
            return ("set-option", "-w", "-t", case, "synchronize-panes", v)
        self.faire(*sortir, *((*ensemble("off"), ";") if seule else ()), "send-keys", "-t", case, "C-u", ";", "send-keys", "-t", case, "-l", "--", argument(texte),
                   *((";", "send-keys", "-t", case, "Enter") if envoyer else ()), *((";", *ensemble("on")) if seule else ()))

    def fenetres(self) -> int:
        """Combien de vrais terminaux (la fenêtre Homelab) montrent la session."""
        return sum(1 for l in self.faire("list-clients", "-t", "=" + SESSION, "-F", "#{client_control_mode}").splitlines() if l == "0")

    def detacher(self) -> None:
        """Détache les vrais terminaux, et eux seuls : l'écoute (`tmux -C`) reste."""
        for l in self.faire("list-clients", "-t", "=" + SESSION, "-F", "#{client_control_mode} #{client_name}").splitlines():
            mode, _, client = l.partition(" ")
            if mode == "0" and client:
                try:
                    self.faire("detach-client", "-t", client)
                except TmuxErreur:
                    pass                        # parti entre-temps

    def attacher(self, fd: int) -> subprocess.Popen:
        """Le client tmux de la fenêtre, sur LE terminal qu'elle nous a passé (`fd`). Il a sa propre session POSIX, et `fd` pour
        terminal de contrôle : la taille qui change (SIGWINCH), Ctrl+C et la fin (SIGHUP) lui arrivent. Un petit Python pose cela
        puis devient tmux : `preexec_fn` n'est pas sûr dans un programme à plusieurs fils."""
        env = {**os.environ, "TERM": "xterm-256color"}
        return subprocess.Popen([sys.executable, "-I", "-S", "-c", RATTACHER, *self._args("attach-session", "-t", "=" + SESSION)],
                                stdin=fd, stdout=fd, stderr=fd, start_new_session=True, env=env)


class Ecoute:
    """Le mode de contrôle : `sortie(case, octets)`, `perdue(case)` (trop de sortie d'un coup), `change()` (une case est née, morte, active),
    `chute()` (l'écoute est tombée : ce que les cases disent d'ici à la suivante est perdu)."""

    def __init__(self, tmux: Tmux, sortie, perdue, change, chute):
        self._tmux, self._sortie, self._perdue, self._change, self._chute = tmux, sortie, perdue, change, chute
        self._p, self._verrou = None, threading.Lock()
        self.prete = threading.Event()          # la première case ne lance son shell qu'écoutée : sa première invite compte

    def tourner(self, arret: threading.Event) -> None:
        while not arret.is_set():
            try:
                self._une_fois()
            except Exception as e:  # noqa: BLE001 - sans l'écoute, plus aucun onglet ne se suit : elle repart quoi qu'il arrive
                journal("écoute de tmux", e)
            self.prete.clear()
            self._chute()
            if arret.wait(1):
                break

    def arreter(self) -> None:
        p = self._p
        if p is not None:
            p.terminate()

    def _dire(self, ligne: str) -> None:
        with self._verrou:
            self._p.stdin.write(ligne.encode() + b"\n")
            self._p.stdin.flush()

    def _une_fois(self) -> None:
        self._p = subprocess.Popen(self._tmux._args("-C", "attach-session", "-t", "=" + SESSION, "-f", "ignore-size,pause-after=3"),
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        try:
            self._dire("refresh-client -B 'igor:%*:#{pane_dead},#{pane_dead_status},#{pane_active},#{window_active},#{bracket_paste_flag}'")
            self._change()
            for ligne in self._p.stdout:
                self.prete.set()
                self._ligne(ligne.rstrip(b"\n"))
        finally:
            self._p.terminate()
            self._p.wait()
            self._p.stdout.close()
            try:
                self._p.stdin.close()
            except OSError:
                pass

    def _ligne(self, ligne: bytes) -> None:
        if ligne.startswith((b"%extended-output ", b"%output ")):
            tete, _, reste = ligne.partition(b" ")
            case, _, reste = reste.partition(b" ")
            if tete == b"%extended-output":
                reste = reste.partition(b" : ")[2]
            self._sortie(case.decode("ascii", "replace"), _OCTAL.sub(lambda m: bytes([int(m.group(1), 8) & 255]), reste))
        elif ligne.startswith(b"%pause "):
            case = ligne[7:].decode("ascii", "replace")
            if CASE.match(case):
                self._perdue(case)
                threading.Timer(1.0, self._reprendre, (case,)).start()
        elif ligne.startswith((b"%subscription-changed ", b"%window-close", b"%unlinked-window-close", b"%layout-change", b"%window-pane-changed", b"%session-window-changed")):
            self._change()

    def _reprendre(self, case: str) -> None:
        try:
            self._dire(f"refresh-client -A '{case}:continue'")
        except (OSError, ValueError, AttributeError):
            pass

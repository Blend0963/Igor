"""La prise de la fenêtre Homelab : `$XDG_RUNTIME_DIR/igor-poste/fenetre/prise`, un socket Unix en 600, seul dans son dossier
en 700 : c'est ce dossier, et lui seul, que la cloison de la fenêtre reçoit (fenetre/igor-fenetre.sh). Ni tmux, ni les
connexions ssh n'y sont. Aucun port.

Une connexion = une demande : UNE ligne JSON `{"commande": …}`, puis des lignes JSON ; la dernière porte `ok`. La liste des
commandes est dans poste.py. `attacher` porte en plus un descripteur (SCM_RIGHTS) : le terminal que la fenêtre dessine.
Le service d'Igor ne voit pas ce dossier (nixos/service.nix).

ELLE N'ÉCOUTE QUE LA FENÊTRE HOMELAB : le noyau dit quel processus appelle (SO_PEERCRED) ; son programme (/proc/<pid>/exe)
doit être le Python posé par NixOS pour les fenêtres (IGOR_POSTE_FENETRE), ET sa ligne de commande `-m igor_fenetre homelab`.
Les autres fenêtres d'Igor et le service d'Igor sont refusés ; sans ce réglage, tout le monde. Limite, franchement : c'est
une barrière contre l'erreur, pas contre un programme hostile de la même session. Il peut lancer lui-même ce Python avec
cette ligne, ou se connecter puis se changer en lui (`exec`). Un compte déjà pris n'a de toute façon pas besoin de nous : il
lancerait `ssh`."""
import json
import os
import select
import socket
import stat
import struct
import threading
import time

from .journal import journal

MODULE = (b"-m", b"igor_fenetre", b"homelab")           # ce que lance la cloison, après les options de Python
OPTIONS = {b"-P", b"-I", b"-s", b"-E", b"-B"}
LIGNE_MAX = 16 * 1024
CLIENTS_MAX = 16


def dossier_prive(chemin: str) -> None:
    """Crée le dossier en 700 ; refuse un lien, un dossier d'un autre ou ouvert aux autres."""
    try:
        os.mkdir(chemin, 0o700)
    except FileExistsError:
        pass
    s = os.lstat(chemin)
    if not stat.S_ISDIR(s.st_mode) or s.st_uid != os.getuid():
        raise OSError(f"{chemin} n'est pas un dossier à nous")
    if s.st_mode & 0o077:
        os.chmod(chemin, 0o700)


def est_homelab(ligne: bytes) -> bool:
    """`/proc/<pid>/cmdline` : `python -P -m igor_fenetre homelab [--terminal]`, et rien d'autre."""
    mots = ligne.rstrip(b"\0").split(b"\0")[1:]
    while mots and mots[0] in OPTIONS:
        mots.pop(0)
    return tuple(mots[:3]) == MODULE and mots[3:] in ([], [b"--terminal"])


class _Client:
    """Ce qu'une commande longue reçoit : `ecrire(objet)`, `ecrire.parti()` (la fenêtre a-t-elle raccroché ?), et `ecrire.fd` :
    le descripteur joint à la demande, fermé avec elle."""

    def __init__(self, c, fd=None):
        self._c, self.fd = c, fd

    def __call__(self, objet) -> None:
        Prise._dire(self._c, objet)

    def parti(self) -> bool:
        try:
            return bool(select.select([self._c], [], [], 0)[0]) and self._c.recv(1, socket.MSG_PEEK) == b""
        except (OSError, ValueError):
            return True


class Prise:
    def __init__(self, chemin: str, commander, programme: str | None):
        """`programme` : le Python de la fenêtre, le seul écouté."""
        self.chemin, self._commander = chemin, commander
        self._programme = os.path.realpath(programme) if programme and programme.startswith("/") else None
        self._places = threading.BoundedSemaphore(CLIENTS_MAX)
        self._s, self._ferme = None, False

    def ouvrir(self) -> None:
        try:
            if not stat.S_ISSOCK(os.lstat(self.chemin).st_mode):
                raise OSError("la prise existe et n'en est pas une")
            os.unlink(self.chemin)
        except FileNotFoundError:
            pass
        s, ancien = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM), os.umask(0o177)
        try:
            s.bind(self.chemin)
        finally:
            os.umask(ancien)
        s.listen(CLIENTS_MAX)
        self._s = s
        threading.Thread(target=self._accepter, daemon=True, name="prise").start()

    def _accepter(self) -> None:
        while True:
            try:
                c, _ = self._s.accept()
            except OSError:
                if self._ferme:
                    return
                time.sleep(0.2)                   # plus un descripteur de libre, un client déjà reparti : la prise, elle, reste
                continue
            if self._places.acquire(blocking=False):
                try:
                    threading.Thread(target=self._servir, args=(c,), daemon=True).start()
                    continue
                except RuntimeError:              # plus de fil disponible : ce client-là s'en va, la prise reste
                    self._places.release()
            c.close()

    def _admis(self, pid: int, uid: int) -> bool:
        if uid != os.getuid() or self._programme is None:
            return False
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                ligne = f.read(4096)
            return os.readlink(f"/proc/{pid}/exe") == self._programme and est_homelab(ligne)
        except OSError:
            return False

    @staticmethod
    def _lire(c) -> tuple:
        """`(ligne, fds)` : la demande, et le premier descripteur qui l'accompagne ; les autres sont fermés aussitôt."""
        brut, fds = b"", []
        try:
            while b"\n" not in brut and len(brut) <= LIGNE_MAX:
                bloc, recus, _, _ = socket.recv_fds(c, 4096, 1, socket.MSG_CMSG_CLOEXEC)
                for fd in recus:
                    if fds:
                        os.close(fd)
                    else:
                        fds.append(fd)
                if not bloc:
                    break
                brut += bloc
        except OSError:
            for fd in fds:
                os.close(fd)
            raise
        ligne, fin, _ = brut.partition(b"\n")
        return ligne + fin, fds

    @staticmethod
    def _dire(c, objet) -> None:
        c.sendall((json.dumps(objet, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace"))

    def _servir(self, c) -> None:
        fds = []
        try:
            pid, uid, _ = struct.unpack("3i", c.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
            c.settimeout(5)
            if not self._admis(pid, uid):         # rien n'est lu ; seul le refus se dit
                self._dire(c, {"ok": False, "erreur": "refuse"})
                return
            brut, fds = self._lire(c)
            try:
                requete = json.loads(brut) if len(brut) <= LIGNE_MAX and brut.endswith(b"\n") else None
            except ValueError:
                requete = None
            if not isinstance(requete, dict):
                self._dire(c, {"ok": False, "erreur": "requete_invalide"})
                return
            if requete.get("commande") != "attacher":        # la seule qui ait l'usage d'un descripteur
                while fds:
                    os.close(fds.pop())
            c.settimeout(20)                      # un client qui ne lit plus ne retient pas une place
            try:
                reponse = self._commander(requete, _Client(c, fds[0] if fds else None))
            except OSError:
                raise
            except Exception as e:  # noqa: BLE001 - la fenêtre reçoit toujours une réponse
                journal("commande", e)
                reponse = {"ok": False, "erreur": "erreur"}
            self._dire(c, reponse)
        except OSError:
            pass                                  # la fenêtre est partie : un transfert ou un suivi s'arrête ici
        finally:
            for fd in fds:
                os.close(fd)
            self._places.release()
            try:
                c.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            c.close()

    def fermer(self) -> None:
        self._ferme = True
        if self._s:
            try:
                self._s.shutdown(socket.SHUT_RDWR)            # réveille `accept`
            except OSError:
                pass
            self._s.close()
            try:
                os.unlink(self.chemin)
            except OSError:
                pass

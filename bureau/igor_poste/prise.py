"""La prise de la surcouche : `$XDG_RUNTIME_DIR/igor-poste/prise`, un socket Unix en 600 dans un dossier en 700. Aucun port.

Une connexion = une demande : UNE ligne JSON `{"commande": …}`, puis des lignes JSON ; la dernière porte `ok`. La liste des
commandes est dans poste.py. Le service d'Igor ne voit pas ce dossier (nixos/service.nix).

ELLE N'ÉCOUTE QUE LA SURCOUCHE : le noyau dit quel processus appelle (SO_PEERCRED), et son programme (/proc/<pid>/exe) doit
être le Quickshell posé par NixOS (IGOR_POSTE_SURCOUCHE). La fenêtre des pages et le service d'Igor sont refusés ;
sans ce réglage, tout le monde. Limite, franchement : c'est une barrière contre l'erreur, pas contre un programme hostile de la
même session. Il peut lancer lui-même un Quickshell, ou se connecter puis se changer en Quickshell (`exec`) avant qu'on le
regarde. Un compte déjà pris n'a de toute façon pas besoin de nous : il lancerait `ssh`."""
import json
import os
import select
import socket
import stat
import struct
import threading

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


class _Client:
    """Ce qu'une commande longue reçoit : `ecrire(objet)`, et `ecrire.parti()` (la surcouche a-t-elle raccroché ?)."""

    def __init__(self, c):
        self._c = c

    def __call__(self, objet) -> None:
        Prise._dire(self._c, objet)

    def parti(self) -> bool:
        try:
            return bool(select.select([self._c], [], [], 0)[0]) and self._c.recv(1, socket.MSG_PEEK) == b""
        except (OSError, ValueError):
            return True


class Prise:
    def __init__(self, chemin: str, commander, surcouche: str | None):
        """`surcouche` : le seul programme écouté, ou le dossier du paquet qui le contient."""
        self.chemin, self._commander = chemin, commander
        self._surcouche = os.path.realpath(surcouche) if surcouche and surcouche.startswith("/") else None
        self._places = threading.BoundedSemaphore(CLIENTS_MAX)
        self._s = None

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
                return
            if self._places.acquire(blocking=False):
                threading.Thread(target=self._servir, args=(c,), daemon=True).start()
            else:
                c.close()

    def _admis(self, pid: int, uid: int) -> bool:
        if uid != os.getuid() or self._surcouche in (None, "/"):
            return False
        try:
            programme = os.readlink(f"/proc/{pid}/exe")
        except OSError:
            return False
        return programme == self._surcouche or programme.startswith(self._surcouche + "/")

    @staticmethod
    def _dire(c, objet) -> None:
        c.sendall((json.dumps(objet, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace"))

    def _servir(self, c) -> None:
        try:
            pid, uid, _ = struct.unpack("3i", c.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
            c.settimeout(5)
            admis = self._admis(pid, uid)
            brut = c.makefile("rb").readline(LIGNE_MAX + 1)
            if not admis:                         # la demande est jetée sans être lue ; seul le refus se dit
                self._dire(c, {"ok": False, "erreur": "refuse"})
                return
            try:
                requete = json.loads(brut) if len(brut) <= LIGNE_MAX and brut.endswith(b"\n") else None
            except ValueError:
                requete = None
            if not isinstance(requete, dict):
                self._dire(c, {"ok": False, "erreur": "requete_invalide"})
                return
            c.settimeout(20)                      # un client qui ne lit plus ne retient pas une place
            self._dire(c, self._commander(requete, _Client(c)))
        except OSError:
            pass                                  # la surcouche est partie : un transfert ou un suivi s'arrête ici
        finally:
            self._places.release()
            try:
                c.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            c.close()

    def fermer(self) -> None:
        if self._s:
            self._s.close()
            try:
                os.unlink(self.chemin)
            except OSError:
                pass

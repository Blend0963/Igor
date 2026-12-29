"""Le strict nécessaire de SFTP (version 3), parlé directement à `ssh … -s sftp` par ses entrées et sorties.

Les chemins et les noms voyagent en binaire, avec leur longueur : aucun shell ne les lit, ni ici ni sur la machine. Ils
restent des données hostiles jusqu'au bout. Lire, lister, et créer un fichier QUI N'EXISTE PAS (`EXCL`) ; le seul fichier
que ce module sait effacer est celui qu'il vient de créer."""
import os
import select
import struct
import subprocess
import threading
import time

PAQUET_MAX = 256 * 1024 + 1024
BLOC = 32 * 1024
EN_VOL = 16                       # lectures demandées d'avance : un débit correct malgré l'aller-retour
DELAI_S = 15
GESTE_S = 30                      # une liste ou une lecture, en tout
INIT, VERSION, OPEN, CLOSE, READ, WRITE, LSTAT, OPENDIR, READDIR, REMOVE, REALPATH, STAT = 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 16, 17
STATUS, HANDLE, DATA, NAME, ATTRS, EXTENDED, EXTENDED_REPLY = 101, 102, 103, 104, 105, 200, 201
LIRE, ECRIRE, CREER, EXCLUSIF = 1, 2, 8, 32
CODES = {2: "introuvable", 3: "acces_refuse", 4: "refuse", 6: "coupe", 7: "coupe", 8: "non_pris_en_charge", 11: "existe"}


class SftpErreur(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class Limite:
    """Ce qu'un geste a le droit de durer, quoi que réponde la machine : un temps en tout, et tant que quelqu'un attend."""

    def __init__(self, delai: float = GESTE_S, parti=None):
        self._fin, self._parti = time.monotonic() + delai, parti

    def verifier(self) -> None:
        if self._parti is not None and self._parti():
            raise SftpErreur("annule")
        if time.monotonic() > self._fin:
            raise SftpErreur("trop_long")


def _chaine(b: bytes) -> bytes:
    return struct.pack(">I", len(b)) + b


class _Lecture:
    def __init__(self, b: bytes):
        self.b, self.i = b, 0

    def n(self, f: str, taille: int):
        if self.i + taille > len(self.b):
            raise SftpErreur("illisible")
        v = struct.unpack_from(f, self.b, self.i)[0]
        self.i += taille
        return v

    def u32(self):
        return self.n(">I", 4)

    def u64(self):
        return self.n(">Q", 8)

    def chaine(self) -> bytes:
        n = self.u32()
        if self.i + n > len(self.b):
            raise SftpErreur("illisible")
        v = self.b[self.i:self.i + n]
        self.i += n
        return v

    def attributs(self) -> dict:
        drapeaux, a = self.u32(), {"taille": None, "mode": None, "date": None}
        if drapeaux & 1:
            a["taille"] = self.u64()
        if drapeaux & 2:
            self.u64()
        if drapeaux & 4:
            a["mode"] = self.u32()
        if drapeaux & 8:
            self.u32()
            a["date"] = self.u32()
        if drapeaux & 0x80000000:
            for _ in range(min(self.u32(), 64)):
                self.chaine(), self.chaine()
        return a


class Sftp:
    """Une session ; une demande à la fois (verrou). `args` : la liste d'arguments de ssh (machines.ssh_partage)."""

    def __init__(self, args: list, delai: float = DELAI_S, lancer=subprocess.Popen):
        self._p = lancer(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0, start_new_session=True)
        self._delai, self._verrou, self._id, self._tampon = delai, threading.RLock(), 0, b""
        os.set_blocking(self._p.stdin.fileno(), False)
        os.set_blocking(self._p.stdout.fileno(), False)
        self.statvfs_connu = False
        try:
            self._envoyer(bytes([INIT]) + struct.pack(">I", 3))
            r = self._recevoir()
            if not r or r[0] != VERSION:
                raise SftpErreur("sans_fichiers")
            l = _Lecture(r[1:])
            l.u32()
            while l.i < len(l.b):
                nom, valeur = l.chaine(), l.chaine()
                self.statvfs_connu |= nom == b"statvfs@openssh.com" and valeur == b"2"
        except SftpErreur:
            self.fermer()
            raise SftpErreur("sans_fichiers") from None

    @property
    def vivant(self) -> bool:
        return self._p.poll() is None

    def fermer(self) -> None:
        for f in (self._p.stdin, self._p.stdout):
            try:
                f.close()
            except OSError:
                pass
        try:
            self._p.terminate()
            self._p.wait(2)
        except (OSError, subprocess.TimeoutExpired):
            self._p.kill()
            self._p.wait()

    # --- les paquets -----------------------------------------------------------------------------

    def _envoyer(self, corps: bytes) -> None:
        reste, fin = memoryview(_chaine(corps)), time.monotonic() + self._delai
        try:
            while reste:
                _, pret, _ = select.select([], [self._p.stdin], [], max(0, fin - time.monotonic()))
                if not pret:
                    raise SftpErreur("coupe")
                n = self._p.stdin.write(reste)
                reste = reste[n or 0:]
        except (OSError, ValueError):
            raise SftpErreur("coupe") from None

    def _octets(self, n: int) -> bytes:
        fin = time.monotonic() + self._delai
        try:
            while len(self._tampon) < n:
                pret, _, _ = select.select([self._p.stdout], [], [], max(0, fin - time.monotonic()))
                recu = self._p.stdout.read(256 * 1024) if pret else b""
                if not recu:
                    self.fermer()              # une réponse en retard ne sera pas prise pour celle d'après
                    raise SftpErreur("coupe")
                self._tampon += recu
        except (OSError, ValueError):
            raise SftpErreur("coupe") from None
        v, self._tampon = self._tampon[:n], self._tampon[n:]
        return v

    def _recevoir(self) -> bytes:
        n = struct.unpack(">I", self._octets(4))[0]
        if not 1 <= n <= PAQUET_MAX:
            self.fermer()                      # ce n'est pas du SFTP (un message d'accueil imprimé par un shell, sans doute)
            raise SftpErreur("illisible")
        return self._octets(n)

    def _poser(self, genre: int, corps: bytes) -> int:
        self._id = (self._id + 1) & 0xFFFFFFFF
        self._envoyer(bytes([genre]) + struct.pack(">I", self._id) + corps)
        return self._id

    def _reponse(self, attendu: int):
        r = self._recevoir()
        l = _Lecture(r[1:])
        if l.u32() != attendu:
            self.fermer()
            raise SftpErreur("illisible")
        return r[0], l

    def _demander(self, genre: int, corps: bytes, voulu: int):
        with self._verrou:
            t, l = self._reponse(self._poser(genre, corps))
        if t == STATUS:
            code = l.u32()
            if code == 0 and voulu == STATUS:
                return l
            if code == 1:
                raise EOFError
            raise SftpErreur(CODES.get(code, "refuse"))
        if t != voulu:
            raise SftpErreur("illisible")
        return l

    # --- les gestes -------------------------------------------------------------------------------

    def chemin_reel(self, chemin: str) -> str:
        l = self._demander(REALPATH, _chaine(os.fsencode(chemin)), NAME)
        l.u32()
        return l.chaine().decode("utf-8", "replace")

    def attributs(self, chemin: str) -> dict:
        return self._demander(STAT, _chaine(os.fsencode(chemin)), ATTRS).attributs()

    def lister(self, chemin: str, maxi: int, limite: Limite | None = None) -> tuple:
        """`([(nom en octets, attributs)], tronqué)`. Les liens sont donnés comme tels."""
        limite, vus = limite or Limite(), 0
        poignee = self._demander(OPENDIR, _chaine(os.fsencode(chemin)), HANDLE).chaine()
        entrees, tronque = [], False
        try:
            while True:
                limite.verifier()
                try:
                    l = self._demander(READDIR, _chaine(poignee), NAME)
                except EOFError:
                    break
                n = l.u32()
                if n == 0:                     # « rien, mais ce n'est pas fini » : jamais d'une vraie machine
                    raise SftpErreur("illisible")
                for _ in range(n):
                    nom, _long, a = l.chaine(), l.chaine(), l.attributs()
                    if nom not in (b".", b".."):
                        entrees.append((nom, a))
                vus += n
                if vus > maxi + 2:             # « . » et « .. » compris : autant de réponses au plus
                    tronque = True
                    del entrees[maxi:]
                    break
        finally:
            self._fermer(poignee)
        return entrees, tronque

    def _fermer(self, poignee: bytes) -> None:
        try:
            self._demander(CLOSE, _chaine(poignee), STATUS)
        except (SftpErreur, EOFError):
            pass

    def ouvrir(self, chemin: str) -> bytes:
        return self._demander(OPEN, _chaine(os.fsencode(chemin)) + struct.pack(">II", LIRE, 0), HANDLE).chaine()

    def creer(self, chemin: str, mode: int) -> bytes:
        return self._demander(OPEN, _chaine(os.fsencode(chemin)) + struct.pack(">III", ECRIRE | CREER | EXCLUSIF, 4, mode), HANDLE).chaine()

    def lire(self, chemin: str, maxi: int, limite: Limite | None = None) -> bytes:
        """Le début d'un fichier : `maxi` octets au plus, lus jusqu'à la fin même si sa taille est dite nulle (/proc)."""
        limite = limite or Limite()
        poignee, recu = self.ouvrir(chemin), b""
        try:
            while len(recu) < maxi:
                limite.verifier()
                try:
                    bloc = self._demander(READ, _chaine(poignee) + struct.pack(">QI", len(recu), min(BLOC, maxi - len(recu))), DATA).chaine()
                except EOFError:
                    break
                if not bloc:
                    raise SftpErreur("illisible")
                recu += bloc
        finally:
            self._fermer(poignee)
        return recu[:maxi]

    def verser(self, poignee: bytes, taille: int, prendre, maxi: int) -> int:
        """Lit un fichier ouvert, bloc après bloc, plusieurs demandes en vol ; `prendre(bloc)` peut lever pour arrêter."""
        fait, demande, vols = 0, 0, []
        with self._verrou:
            try:
                while True:
                    while len(vols) < EN_VOL and demande < max(taille, fait + 1):
                        vols.append((self._poser(READ, _chaine(poignee) + struct.pack(">QI", demande, BLOC)), demande))
                        demande += BLOC
                    if not vols:
                        return fait
                    numero, debut = vols.pop(0)
                    t, l = self._reponse(numero)
                    if t == STATUS:
                        code = l.u32()
                        if code != 1:
                            raise SftpErreur(CODES.get(code, "refuse"))
                        self._jeter(vols)
                        return fait
                    bloc = l.chaine()
                    if debut != fait or not bloc or fait + len(bloc) > maxi:
                        raise SftpErreur("trop_lourd" if fait + len(bloc) > maxi else "illisible")
                    prendre(bloc)
                    fait += len(bloc)
                    if len(bloc) < BLOC:           # une réponse courte : on redemande à partir de là
                        self._jeter(vols)
                        demande = fait
            except BaseException:
                self._jeter(vols)
                raise

    def _jeter(self, vols: list) -> None:
        while vols:
            numero, _ = vols.pop(0)
            try:
                self._reponse(numero)
            except SftpErreur:
                vols.clear()

    def ecrire(self, poignee: bytes, debut: int, bloc: bytes) -> None:
        self._demander(WRITE, _chaine(poignee) + struct.pack(">Q", debut) + _chaine(bloc), STATUS)

    def clore(self, poignee: bytes) -> None:
        self._demander(CLOSE, _chaine(poignee), STATUS)

    def effacer(self, chemin: str) -> None:
        self._demander(REMOVE, _chaine(os.fsencode(chemin)), STATUS)

    def place(self, chemin: str = "/") -> tuple | None:
        """(octets utilisés, octets en tout) du disque de `chemin`, si la machine sait le dire."""
        if not self.statvfs_connu:
            return None
        l = self._demander(EXTENDED, _chaine(b"statvfs@openssh.com") + _chaine(os.fsencode(chemin)), EXTENDED_REPLY)
        _bsize, frsize, blocs, libres, dispo = (l.u64() for _ in range(5))
        utilise = blocs - libres
        return utilise * frsize, (utilise + dispo) * frsize

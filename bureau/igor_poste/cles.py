"""Les clés d'HÔTE : reconnaître la machine avant de s'y fier.

`ssh` tourne toujours avec `StrictHostKeyChecking=yes` : devant une machine inconnue, il refuse, et ne demande rien. Alors
seulement, et sur un geste, on relève la clé que la machine présente (`ssh-keyscan`) et on MONTRE son empreinte ; la personne
la compare avec celle que la machine affiche chez elle, puis l'accepte. C'est exactement la clé montrée qui est ajoutée à
known_hosts, rien d'autre. Une clé qui a CHANGÉ ne s'accepte pas d'ici : c'est ce que verrait quelqu'un qu'on écoute.

Aucune clé privée n'est lue par ce module (ni par aucun autre du paquet) : `ssh` et l'agent s'en chargent."""
import base64
import binascii
import glob
import hashlib
import os
import re
import subprocess
import time

from .machines import CLE, Machine

SYSTEME = "/etc/ssh/ssh_known_hosts"
VALABLE_S = 300
CLES_MAX = 40
PUBLIQUE = re.compile(r"\A(?:sk-)?(?:ssh|ecdsa)-(ed25519|rsa|sha2)[A-Za-z0-9@.-]*\Z")
GENRES = ("ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521", "ssh-rsa")
LIGNE = re.compile(r"\A(\S+) (" + "|".join(GENRES) + r") ([A-Za-z0-9+/]{40,4000}={0,2})\Z")


# Ce que dit ssh. Seule la première est une alerte ; l'autre, seule, veut dire que ssh ne connaît pas encore cette machine.
CHANGEE = re.compile("REMOTE HOST IDENTIFICATION HAS CHANGED|REVOKED HOST KEY DETECTED")
NON_VERIFIEE = "Host key verification failed"


def empreinte(cle: str) -> str:
    """L'empreinte telle que l'écrit `ssh-keygen -lf` : « SHA256:… »."""
    return "SHA256:" + base64.b64encode(hashlib.sha256(base64.b64decode(cle, validate=True)).digest()).decode().rstrip("=")


def cles_ici(lancer=subprocess.run, dossier: str | None = None) -> dict:
    """Les clés de ce compte, par leurs moitiés PUBLIQUES (`~/.ssh/*.pub`) : `{"cles": [{nom, chemin, genre, agent}], "agent"}`.
    `agent` : un agent répond (et, pour une clé, il la tient). Une clé privée n'est jamais ouverte ; on regarde si son fichier existe."""
    dossier = dossier or os.path.expanduser("~/.ssh")
    try:
        r = lancer(["ssh-add", "-l", "-E", "sha256"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=3)
        agent, tenues = r.returncode in (0, 1), set(re.findall(r"SHA256:[A-Za-z0-9+/]{43}", r.stdout.decode("ascii", "replace")))
    except (OSError, subprocess.TimeoutExpired):
        agent, tenues = False, set()
    trouvees = []
    for f in sorted(glob.glob(os.path.join(glob.escape(dossier), "*.pub")))[:200]:
        nom, chemin = os.path.basename(f)[:-4], "~/.ssh/" + os.path.basename(f)[:-4]
        try:
            fd = os.open(f, os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC)
            with os.fdopen(fd, "rb") as g:
                mots = g.read(16 * 1024).decode("ascii", "replace").split()
            genre = PUBLIQUE.match(mots[0])
            tenue = empreinte(mots[1]) in tenues
        except (OSError, IndexError, ValueError):         # binascii.Error en est une
            continue
        if genre and CLE.match(chemin) and (tenue or os.path.exists(f[:-4])):
            trouvees.append({"nom": nom, "chemin": chemin, "genre": "ecdsa" if genre.group(1) == "sha2" else genre.group(1), "agent": tenue})
    return {"cles": sorted(trouvees, key=lambda c: (c["genre"] != "ed25519", c["nom"]))[:CLES_MAX], "agent": agent}


class Cles:
    def __init__(self, connus: str | None = None, systeme: str = SYSTEME, lancer=subprocess.run, horloge=time.monotonic):
        self.connus = connus or os.path.expanduser("~/.ssh/known_hosts")
        self._systeme, self._lancer, self._horloge = systeme, lancer, horloge
        self._vues = {}                         # nom dans known_hosts (l'adresse, donc) -> (genre, clé, quand) : la clé montrée, celle qu'on accepterait

    def _sortie(self, args: list, delai: float) -> str:
        try:
            return self._lancer(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=delai).stdout.decode("utf-8", "replace")
        except (OSError, subprocess.TimeoutExpired):
            return ""

    def connue(self, m: Machine) -> bool:
        return any(LIGNE_CONNUE.search(self._sortie(["ssh-keygen", "-F", m.hote_connu, "-f", f], 5)) for f in (self.connus, self._systeme) if os.path.isfile(f))

    def relever(self, m: Machine, delai: float = 25) -> dict | None:
        """`{"genre", "empreinte"}` de la clé que la machine présente à l'instant, ou None (muette)."""
        trouvees = {}
        for l in self._sortie(["ssh-keyscan", "-T", str(max(1, min(6, int(delai)))), "-p", str(m.port), "-t", "ed25519,ecdsa,rsa", "--", m.adresse], delai).splitlines():
            r = LIGNE.match(l.strip())
            if r:
                trouvees.setdefault(r.group(2), r.group(3))
        for genre in GENRES:
            if genre in trouvees:
                try:
                    vue = empreinte(trouvees[genre])
                except (binascii.Error, ValueError):
                    continue
                self._vues[m.hote_connu] = (genre, trouvees[genre], self._horloge())
                return {"genre": genre, "empreinte": vue}
        return None

    def accepter(self, m: Machine, empreinte_lue) -> str | None:
        """Ajoute à known_hosts LA clé montrée, si `empreinte_lue` est bien la sienne. Rend un code d'erreur, ou None."""
        genre, cle, quand = self._vues.get(m.hote_connu, (None, None, 0))
        if cle is None or not isinstance(empreinte_lue, str) or empreinte_lue != empreinte(cle) or not 0 <= self._horloge() - quand <= VALABLE_S:
            return "expire"
        if self.connue(m):
            return "cle_changee"
        try:
            os.makedirs(os.path.dirname(self.connus), mode=0o700, exist_ok=True)
            fd = os.open(self.connus, os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_CLOEXEC, 0o600)
            with os.fdopen(fd, "r+b") as f:
                fin = f.seek(0, os.SEEK_END)
                debut = b""
                if fin:
                    f.seek(fin - 1)
                    debut = b"" if f.read(1) == b"\n" else b"\n"
                f.write(debut + f"{m.hote_connu} {genre} {cle}\n".encode())
        except OSError:
            return "connus_illisible"           # posé en lecture seule par une configuration, par exemple
        self._vues.pop(m.hote_connu, None)
        return None


LIGNE_CONNUE = re.compile(r"^(?!#)\S+", re.M)

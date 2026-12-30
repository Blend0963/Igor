"""Processeur, mémoire, disque, durée de marche : relevés par la connexion que le terminal a ouverte, sans rien installer sur la machine.

Linux : trois lectures de fichiers (`/proc/stat`, `/proc/meminfo`, `/proc/uptime`) et une question sur le disque, par SFTP : aucune commande.
FreeBSD (OPNsense) : une seule commande, constante (`SYSCTL`). Les conteneurs : `docker ps`, constante elle aussi.
Une valeur que la machine ne donne pas est absente : ni zéro, ni estimation."""
import os
import re
import select
import subprocess
import time

from .commandes import CONTENEUR
from .sftp import SftpErreur

SYSCTL = ("sysctl", "-n", "kern.cp_time", "vm.stats.vm.v_page_count", "vm.stats.vm.v_active_count", "vm.stats.vm.v_wire_count", "kern.boottime")
DOCKER = ("docker", "ps", "--all", "--no-trunc", "--format", '"{{.Names}}/{{.State}}/{{.Ports}}"')
PORT_PUBLIE = re.compile(r"(\S+):([0-9]{1,5})->[0-9]{1,5}/tcp\Z")
PORTS_MAX = 60
SYSTEME = "/etc/os-release"
CONTENEURS_MAX = 100
SORTIE_MAX = 256 * 1024
NOMBRE = re.compile(r"\A[0-9]{1,18}\Z")        # ce que dit une machine est borné avant d'être un nombre : Python refuse d'en lire un de 5000 chiffres


def processeur(texte: str):
    """(occupé, total) depuis le démarrage, en battements ; `/proc/stat`."""
    m = re.match(r"cpu +((?:[0-9]{1,18} +){3,12}[0-9]{1,18})(?![0-9])", texte)
    if not m:
        return None
    n = [int(x) for x in m.group(1).split()[:8]]
    total, repos = sum(n), n[3] + (n[4] if len(n) > 4 else 0)
    return total - repos, total


def memoire(texte: str):
    v = {k: int(n) for k, n in re.findall(r"^(MemTotal|MemAvailable): +([0-9]{1,18}) kB", texte, re.M)}
    return round(100 * (1 - v["MemAvailable"] / v["MemTotal"])) if v.get("MemTotal") and "MemAvailable" in v else None


def part(avant, apres):
    """La charge entre deux relevés, en pour cent."""
    if not avant or not apres or apres[1] <= avant[1]:
        return None
    return max(0, min(100, round(100 * (apres[0] - avant[0]) / (apres[1] - avant[1]))))


def demarree(texte: str, maintenant: float):
    """Depuis combien de secondes la machine tourne : `/proc/uptime` (Linux), ou la ligne `kern.boottime` (FreeBSD)."""
    m = re.match(r"([0-9]{1,12})\.[0-9]+ ", texte)
    if m:
        return int(m.group(1))
    m = re.search(r"^\{ sec = ([0-9]{1,12}), usec", texte, re.M)
    return int(maintenant) - int(m.group(1)) if m and int(m.group(1)) <= maintenant else None


def freebsd(texte: str):
    texte = re.sub(r"^\{ sec = .*$", "", texte, flags=re.M)
    lignes = [l.split() for l in texte.strip().splitlines()]
    if not lignes or len(lignes[0]) != 5 or not all(NOMBRE.match(x) for l in lignes for x in l):
        return None, None
    cp = [int(x) for x in lignes[0]]
    pages = [int(l[0]) for l in lignes[1:4]]
    return (sum(cp) - cp[4], sum(cp)), round(100 * (pages[1] + pages[2]) / pages[0]) if len(pages) == 3 and pages[0] else None


def nom_du_systeme(texte: str):
    m = re.search(r'^PRETTY_NAME="?([^"\n]{1,60})"?$', texte, re.M)
    return m.group(1).split(" (")[0] if m and m.group(1).isprintable() else None


def conteneurs(texte: str) -> list:
    """`[{nom, marche, ports}]`. `ports` : ceux que Docker publie en TCP, et qu'on peut joindre d'ailleurs que de la machine."""
    liste = []
    for l in texte.splitlines()[:CONTENEURS_MAX]:
        nom, _, reste = l.strip().partition("/")
        etat, _, publies = reste.partition("/")
        if CONTENEUR.match(nom) and re.fullmatch(r"[a-z]{1,20}", etat):
            vus = {int(m.group(2)) for p in publies.split(", ") if (m := PORT_PUBLIE.match(p)) and not m.group(1).startswith(("127.", "[::1]", "::1"))}
            liste.append({"nom": nom, "marche": etat == "running", "ports": sorted(p for p in vus if 1 <= p <= 65535)})
    return sorted(liste, key=lambda c: c["nom"])


def lancer(args: list, delai: float = 10) -> str | None:
    """La sortie d'une commande, bornée PENDANT la lecture : au-delà, la commande est arrêtée."""
    fin, recu = time.monotonic() + delai, b""
    try:
        p = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError:
        return None
    try:
        while len(recu) < SORTIE_MAX:
            if not select.select([p.stdout], [], [], max(0, fin - time.monotonic()))[0]:
                return None
            bloc = os.read(p.stdout.fileno(), 64 * 1024)
            if not bloc:
                code = p.wait(max(0.1, fin - time.monotonic()))
                return recu.decode("utf-8", "replace") if code == 0 or recu else None
            recu += bloc
        return recu[:SORTIE_MAX].decode("utf-8", "replace")
    except (OSError, subprocess.TimeoutExpired):
        return None
    finally:
        p.stdout.close()
        if p.poll() is None:
            p.kill()
            p.wait()


class Moniteur:
    """Le relevé d'une machine. `lire(chemin, maxi)` ; `place()` ; `commande(*mots)` : un second canal, ou rien."""

    def __init__(self, genre: str, lire, place, commande=None):
        self._genre, self._lire, self._place, self._commande = genre, lire, place, commande
        self._avant = None
        self.systeme = self.depuis = None

    def _texte(self, chemin: str) -> str:
        try:
            return self._lire(chemin, 64 * 1024).decode("utf-8", "replace")
        except (SftpErreur, EOFError, OSError) as e:
            if isinstance(e, SftpErreur) and e.code == "coupe":
                raise
            return ""

    def relever(self) -> dict:
        if self.systeme is None:
            self.systeme = nom_du_systeme(self._texte(SYSTEME)) or ""
        if self._genre == "freebsd":
            dit = (self._commande(*SYSCTL) if self._commande else None) or ""
            cpu, ram = freebsd(dit)
        else:
            cpu, ram = processeur(self._texte("/proc/stat")), memoire(self._texte("/proc/meminfo"))
            dit = self._texte("/proc/uptime")
        self.depuis = demarree(dit, time.time())
        charge, self._avant = part(self._avant, cpu), cpu
        try:
            disque = self._place()
        except (SftpErreur, EOFError, OSError):
            disque = None
        return {"cpu": charge, "memoire": ram, "disque": round(100 * disque[0] / disque[1]) if disque and disque[1] else None}

    def conteneurs(self) -> list:
        return conteneurs((self._commande(*DOCKER) if self._commande and self._genre == "linux" else None) or "")

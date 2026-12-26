"""Les capteurs réels, pour Arch Linux (et tout Linux avec systemd).

ATTENTION : CE MODULE N'A PAS PU ÊTRE ESSAYÉ SUR UNE VRAIE MACHINE. Seules ses fonctions pures le sont (lecture de
fichiers dans un faux /sys et un faux /proc, analyse de sorties de commandes recopiées de leur documentation). À
vérifier sur le portable, capteur par capteur (voir bureau/README.md, « Ce qui reste à vérifier sur la machine »).

Rien ici ne dépend de Hyprland. Les commandes sont lancées par listes d'arguments, sans interpréteur, avec un délai ;
aucune ne reçoit de texte venu du réseau. Une commande absente ou en erreur lève : `Releveur` en fait une valeur manquante.

| Capteur  | Source                                                                              | Paquet Arch      |
|----------|-------------------------------------------------------------------------------------|------------------|
| session  | `loginctl show-session` (LockedHint, IdleHint) ; au besoin un processus de verrou   | systemd          |
| batterie | /sys/class/power_supply (ce que lit UPower)                                         | (noyau)          |
| visio    | caméra : un /dev/video* ouvert (vu dans /proc) ; micro : `pactl list source-outputs`| libpulse         |
| wifi     | `iw dev` (le nom du réseau)                                                         | iw               |
| machine  | disque : statvfs ; mises à jour : `checkupdates` ; instantané : le dossier réglé     | pacman-contrib   |
"""
import os
import re
import shutil
import subprocess
import time

from .capteurs import Batterie, Machine
from .config import Reglages

SESSION_ID = re.compile(r"^[A-Za-z0-9_]{1,32}$")
MAJS_TOUTES_LES_S = 3600


class Echec(Exception):
    """Une commande a fini par un code d'erreur."""

    def __init__(self, code: int):
        super().__init__(f"code {code}")
        self.code = code


def _lancer(args: list, delai: float = 5) -> str:
    """Lance une commande du système (liste d'arguments, jamais d'interpréteur) et rend sa sortie."""
    r = subprocess.run(args, capture_output=True, text=True, timeout=delai, check=False, stdin=subprocess.DEVNULL,
                       env={**os.environ, "LC_ALL": "C"})
    if r.returncode != 0:
        raise Echec(r.returncode)
    return r.stdout


# --- les fonctions pures (essayées) -------------------------------------------

def _lire_fichier(chemin: str) -> str | None:
    try:
        with open(chemin, encoding="utf-8", errors="replace") as f:
            return f.read(256).strip()
    except OSError:
        return None


def lire_batterie(racine_sys: str = "/sys") -> Batterie | None:
    """La batterie du portable (pas celle d'une souris ou d'un casque : `scope` vaut alors « Device »)."""
    dossier = os.path.join(racine_sys, "class", "power_supply")
    try:
        noms = sorted(os.listdir(dossier))
    except OSError:
        return None
    for nom in noms:
        d = os.path.join(dossier, nom)
        if _lire_fichier(os.path.join(d, "type")) != "Battery" or _lire_fichier(os.path.join(d, "scope")) == "Device":
            continue
        try:
            niveau = int(_lire_fichier(os.path.join(d, "capacity")) or "")
        except ValueError:
            continue
        if not 0 <= niveau <= 100:
            continue
        return Batterie(niveau, _lire_fichier(os.path.join(d, "status")) in ("Charging", "Full", "Not charging"))
    return None


def presence_de_logind(sortie: str) -> str | None:
    """`loginctl show-session <id> -p LockedHint -p IdleHint` → actif, verrouille ou veille."""
    v = dict(ligne.split("=", 1) for ligne in sortie.splitlines() if "=" in ligne)
    verrou, repos = v.get("LockedHint"), v.get("IdleHint")
    if verrou not in ("yes", "no") or repos not in ("yes", "no", None):
        return None
    if repos == "yes":
        return "veille"
    return "verrouille" if verrou == "yes" else "actif"


def ssid_de_iw(sortie: str) -> str | None:
    """Le nom du réseau dans la sortie de `iw dev` (une ligne « ssid … » sous l'interface reliée)."""
    for ligne in sortie.splitlines():
        ligne = ligne.strip()
        if ligne.startswith("ssid ") and ligne[5:]:
            return ligne[5:]
    return None


def micro_en_service(sortie: str) -> bool:
    """`pactl list source-outputs short` : une ligne par programme qui enregistre."""
    return any(ligne.strip() for ligne in sortie.splitlines())


def camera_en_service(racine_proc: str = "/proc") -> bool:
    """Un programme de l'utilisateur tient-il une caméra (/dev/video*) ouverte ? Les processus des autres comptes
    ne se lisent pas : ils sont sautés."""
    pids = [n for n in os.listdir(racine_proc) if n.isdigit()]     # /proc illisible : l'erreur remonte (caméra inconnue)
    for pid in pids:
        fds = os.path.join(racine_proc, pid, "fd")
        try:
            for fd in os.listdir(fds):
                try:
                    if os.readlink(os.path.join(fds, fd)).startswith("/dev/video"):
                        return True
                except OSError:
                    continue
        except OSError:
            continue
    return False


def processus_present(racine_proc: str, noms: tuple) -> bool:
    """Un des programmes nommés tourne-t-il ? (le nom court de /proc/<pid>/comm)"""
    if not noms:
        return False
    try:
        pids = [n for n in os.listdir(racine_proc) if n.isdigit()]
    except OSError:
        return False
    return any(_lire_fichier(os.path.join(racine_proc, pid, "comm")) in noms for pid in pids)


def dernier_instantane(dossier: str | None) -> int | None:
    """L'heure (ms) de l'entrée la plus récente du dossier des instantanés ; None s'il est absent, vide ou illisible."""
    if not dossier:
        return None
    try:
        heures = [e.stat(follow_symlinks=False).st_mtime for e in os.scandir(dossier)]
    except OSError:
        return None
    return int(max(heures) * 1000) if heures else None


def compter_majs(sortie: str) -> int:
    """`checkupdates` : une ligne par paquet à mettre à jour."""
    return sum(1 for ligne in sortie.splitlines() if ligne.strip())


# --- l'assemblage (NON essayé sur une vraie machine) --------------------------

class CapteursReels:
    def __init__(self, reglages: Reglages, lancer=_lancer, racine_sys: str = "/sys", racine_proc: str = "/proc", env=os.environ,
                 disque=shutil.disk_usage, horloge=time.monotonic, uid: int | None = None):
        self._reglages = reglages
        self._lancer = lancer
        self._sys = racine_sys
        self._proc = racine_proc
        self._env = env
        self._disque = disque
        self._horloge = horloge
        self._uid = os.getuid() if uid is None else uid
        self._majs = None           # (heure, nombre ou None)

    def _session_id(self) -> str:
        """La session graphique : celle de l'environnement si elle a une forme sage, sinon celle que logind
        donne pour l'utilisateur (`Display`). Un service de session n'appartient lui-même à aucune session."""
        identifiant = self._env.get("XDG_SESSION_ID") or ""
        if SESSION_ID.match(identifiant):
            return identifiant
        identifiant = self._lancer(["loginctl", "show-user", str(self._uid), "-p", "Display", "--value"]).strip()
        if not SESSION_ID.match(identifiant):
            raise LookupError("aucune session graphique")
        return identifiant

    def session(self) -> str | None:
        presence = presence_de_logind(self._lancer(["loginctl", "show-session", self._session_id(), "-p", "LockedHint", "-p", "IdleHint"]))
        if presence == "actif" and processus_present(self._proc, self._reglages.processus_verrou):
            return "verrouille"
        return presence

    def batterie(self) -> Batterie | None:
        return lire_batterie(self._sys)

    def visio(self) -> bool | None:
        try:
            camera = camera_en_service(self._proc)
        except OSError:
            camera = None
        try:
            micro = micro_en_service(self._lancer(["pactl", "list", "source-outputs", "short"]))
        except Exception:  # noqa: BLE001 - pactl absent ou serveur de son arrêté : le micro est inconnu
            micro = None
        if camera or micro:
            return True
        return None if camera is None and micro is None else False

    def wifi(self) -> str | None:
        return ssid_de_iw(self._lancer(["iw", "dev"]))

    def _compter_majs(self) -> int | None:
        maintenant = self._horloge()
        if self._majs is not None and maintenant - self._majs[0] < MAJS_TOUTES_LES_S:
            return self._majs[1]
        try:
            nombre = compter_majs(self._lancer(["checkupdates"], delai=120))
        except Echec as e:
            nombre = 0 if e.code == 2 else None      # 2 : rien à mettre à jour
        except Exception:  # noqa: BLE001 - checkupdates absent, réseau coupé : inconnu
            nombre = None
        self._majs = (maintenant, nombre)
        return nombre

    def machine(self) -> Machine | None:
        try:
            total, _, libre = self._disque("/")
        except OSError:
            total = libre = None
        return Machine(disque_libre=libre, disque_total=total, majs=self._compter_majs(), instantane=dernier_instantane(self._reglages.instantanes))

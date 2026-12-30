"""Les capteurs réels, pour NixOS (et, sauf la version du système, tout Linux avec systemd).

ATTENTION : CE MODULE N'A PAS PU ÊTRE ESSAYÉ SUR UNE VRAIE MACHINE. Seules ses fonctions pures le sont (lecture de
fichiers dans un faux /sys, un faux /proc et de faux profils de Nix, analyse de sorties de commandes recopiées de leur
documentation). À vérifier sur le portable, capteur par capteur (voir bureau/README.md, « À vérifier sur la machine »).

Rien ici ne dépend de Hyprland. Les commandes sont lancées par listes d'arguments, sans interpréteur, avec un délai ;
aucune ne reçoit de texte venu du réseau. Une commande absente ou en erreur lève : `Releveur` en fait une valeur manquante.

| Capteur  | Source                                                                               | Fourni par        |
|----------|--------------------------------------------------------------------------------------|-------------------|
| session  | `loginctl show-session` (LockedHint, IdleHint) ; au besoin un processus de verrou    | systemd           |
| batterie | /sys/class/power_supply (ce que lit UPower)                                          | (noyau)           |
| visio    | caméra : un /dev/video* ouvert (vu dans /proc) ; micro : `pactl list source-outputs` | pulseaudio (pactl)|
| wifi     | `iw dev` (le nom du réseau)                                                          | iw                |
| machine  | disque : statvfs ; version du système : les liens de /nix/var/nix/profiles           | (fichiers)        |

La version du système se lit sans privilège et sans commande : `system` est un lien vers `system-<n>-link` (la
version en service), et chaque `system-<n>-link` est une version gardée. Rien n'y est jamais écrit ni suivi au-delà
du nom du lien : ce que contient une version ne nous regarde pas.
"""
import os
import re
import shutil
import subprocess

from .capteurs import Batterie, Generation, Machine
from .config import Reglages

SESSION_ID = re.compile(r"^[A-Za-z0-9_]{1,32}$")
PROFILS_NIX = "/nix/var/nix/profiles"
LIEN_GENERATION = re.compile(r"^system-([0-9]{1,9})-link$")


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


def micro_en_service(sortie: str, sources: str = "") -> bool:
    """`pactl list source-outputs short` : une ligne par programme qui enregistre. Écouter ce qui SORT du PC (une source « .monitor »
    de `pactl list sources short` : le spectre de la musique) n'est pas se servir du micro."""
    retours = {c[0] for c in (x.split("\t") for x in sources.splitlines()) if len(c) > 1 and c[1].endswith(".monitor")}
    lignes = [x.split("\t") for x in sortie.splitlines() if x.strip()]
    return any(len(c) < 2 or c[1] not in retours for c in lignes)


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


def processus_present(racine_proc: str, noms: tuple, uid: int | None = None) -> bool:
    """Un des programmes nommés tourne-t-il ? (le nom court de /proc/<pid>/comm)
    Avec `uid` : seulement les programmes de ce compte (le propriétaire de /proc/<pid>) ; un programme du même nom
    lancé par un autre compte ne compte pas."""
    if not noms:
        return False
    try:
        pids = [n for n in os.listdir(racine_proc) if n.isdigit()]
    except OSError:
        return False
    for pid in pids:
        if _lire_fichier(os.path.join(racine_proc, pid, "comm")) not in noms:
            continue
        if uid is None:
            return True
        try:
            if os.stat(os.path.join(racine_proc, pid)).st_uid == uid:
                return True
        except OSError:
            continue
    return False


def lire_generations(dossier: str = PROFILS_NIX) -> tuple:
    """(la version du système en service, le nombre de versions gardées), lus dans les profils de Nix.
    Dossier absent ou illisible (une autre distribution) : (None, None). Lien `system` absent ou de forme
    inattendue : pas de version en service, mais le compte reste."""
    try:
        noms = os.listdir(dossier)
    except OSError:
        return None, None
    gardees = sum(1 for nom in noms if LIEN_GENERATION.match(nom))
    try:
        cible = LIEN_GENERATION.match(os.readlink(os.path.join(dossier, "system")))
    except OSError:
        cible = None
    if cible is None:
        return None, gardees
    try:
        # L'heure du lien lui-même (posé quand la version a été mise en place), pas celle de ce qu'il montre.
        date = int(os.lstat(os.path.join(dossier, cible.group(0))).st_mtime * 1000)
    except OSError:
        date = None
    return Generation(int(cible.group(1)), date), gardees


# --- l'assemblage (NON essayé sur une vraie machine) --------------------------

class CapteursReels:
    def __init__(self, reglages: Reglages, lancer=_lancer, racine_sys: str = "/sys", racine_proc: str = "/proc", env=os.environ,
                 disque=shutil.disk_usage, uid: int | None = None, profils: str = PROFILS_NIX):
        self._reglages = reglages
        self._lancer = lancer
        self._sys = racine_sys
        self._proc = racine_proc
        self._env = env
        self._disque = disque
        self._uid = os.getuid() if uid is None else uid
        self._profils = profils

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
        if presence == "actif" and processus_present(self._proc, self._reglages.processus_verrou, self._uid):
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
            sorties = self._lancer(["pactl", "list", "source-outputs", "short"])
            try:
                sources = self._lancer(["pactl", "list", "sources", "short"]) if sorties.strip() else ""
            except Exception:  # noqa: BLE001 - on ignore ce qui est écouté : dans le doute, c'est le micro
                sources = ""
            micro = micro_en_service(sorties, sources)
        except Exception:  # noqa: BLE001 - pactl absent ou serveur de son arrêté : le micro est inconnu
            micro = None
        if camera or micro:
            return True
        return None if camera is None and micro is None else False

    def wifi(self) -> str | None:
        return ssid_de_iw(self._lancer(["iw", "dev"]))

    def machine(self) -> Machine | None:
        try:
            total, _, libre = self._disque("/")
        except OSError:
            total = libre = None
        generation, gardees = lire_generations(self._profils)
        return Machine(disque_libre=libre, disque_total=total, generation=generation, generations=gardees)

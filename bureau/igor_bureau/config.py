"""Les dossiers et la configuration locale du service.

- `~/.config/igor/` (700) : `cle.pem` (la clé privée de l'appareil), `appareil.json` (l'adresse du site et
  l'identifiant, écrits par l'appairage) et `bureau.toml` (les réglages que l'utilisateur écrit lui-même). Tous en 600.
- `$XDG_RUNTIME_DIR/igor/` (700) : le fichier d'état et la prise. Sans `XDG_RUNTIME_DIR`, le service refuse de
  démarrer : jamais de repli vers un dossier partagé comme /tmp.
"""
import json
import re
import os
import stat
import tomllib
from dataclasses import dataclass
from pathlib import Path

from .client import DEVICE_ID, hote_valide

APPAREIL = "appareil.json"
REGLAGES = "bureau.toml"
CLE = "cle.pem"
PIECE_MAX = 40      # la borne du site
# La règle du site (il refuse le reste) : lettres (accents compris), chiffres, espaces, tirets et apostrophes.
PIECE = re.compile(r"^[^\W_](?:[^\W_]|[ '’-]){0,39}$")
SSID_MAX = 32

MODELE = """\
# Réglages du service d'Igor sur ce PC. Aucun secret ici (la clé est dans cle.pem, à côté).
# Après un changement : systemctl --user restart igor-bureau

# Les noms des réseaux Wi-Fi de la maison : « à la maison » se décide par eux, pas par le VPN.
# Sans cette liste, le PC n'est jamais dit « à la maison ».
# wifi_maison = ["NomDuWifi", "NomDuWifi-5G"]

# La pièce où se trouve ce PC quand il est à la maison (40 caractères au plus).
# piece = "bureau"

# Le dossier des instantanés du disque (pour « dernier instantané »), s'il est lisible par vous.
# instantanes = "/.snapshots"

# Les programmes dont la présence veut dire « écran verrouillé », si logind ne le dit pas seul.
# processus_verrou = ["hyprlock"]
"""


class ErreurConfig(Exception):
    """La configuration manque ou ne peut pas servir ; le message est fait pour l'utilisateur."""


@dataclass(frozen=True)
class Reglages:
    wifi_maison: tuple = ()
    piece: str | None = None
    instantanes: str | None = None
    processus_verrou: tuple = ()


def dossier_config(env=os.environ) -> Path:
    if env.get("IGOR_BUREAU_CONFIG"):
        return Path(env["IGOR_BUREAU_CONFIG"])
    if env.get("XDG_CONFIG_HOME"):
        return Path(env["XDG_CONFIG_HOME"]) / "igor"
    return Path(env.get("HOME") or os.path.expanduser("~")) / ".config" / "igor"


def dossier_execution(env=os.environ) -> Path:
    racine = env.get("XDG_RUNTIME_DIR") or ""
    if not racine.startswith("/"):
        raise ErreurConfig("XDG_RUNTIME_DIR n'est pas défini : le service d'Igor se lance dans une session d'utilisateur.")
    return Path(racine) / "igor"


def preparer_dossier(chemin) -> None:
    """Le dossier existe, est un vrai dossier (pas un lien) et n'est ouvert qu'à l'utilisateur (700)."""
    chemin = Path(chemin)
    if chemin.is_symlink():
        raise ErreurConfig(f"{chemin} est un lien : ce doit être un dossier.")
    chemin.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(chemin, 0o700)


def ecrire_prive(chemin, octets: bytes) -> None:
    """Écrit le fichier entier en 600 puis le renomme : jamais à moitié écrit, jamais lisible par d'autres."""
    chemin = Path(chemin)
    temporaire = chemin.with_name(f".{chemin.name}.{os.getpid()}.tmp")
    fd = os.open(temporaire, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(octets)
        os.replace(temporaire, chemin)
    except BaseException:
        try:
            os.unlink(temporaire)
        except OSError:
            pass
        raise


def enregistrer_appareil(dossier, hote: str, device_id: str) -> None:
    ecrire_prive(Path(dossier) / APPAREIL, (json.dumps({"hote": hote, "deviceId": device_id}) + "\n").encode())


def lire_appareil(dossier) -> tuple:
    """(l'adresse du site, l'identifiant de l'appareil), ou `ErreurConfig`."""
    try:
        v = json.loads((Path(dossier) / APPAREIL).read_text())
        hote, device_id = hote_valide(v["hote"]), v["deviceId"]
        if not isinstance(device_id, str) or not DEVICE_ID.match(device_id):
            raise ValueError("identifiant")
    except FileNotFoundError:
        raise ErreurConfig("Ce PC n'est pas appairé. Lancez : igor-bureau appairer <code>") from None
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise ErreurConfig("Le fichier de l'appairage est illisible. Relancez : igor-bureau appairer <code>") from None
    return hote, device_id


def _noms(valeur, longueur: int) -> tuple | None:
    if not isinstance(valeur, list) or not all(isinstance(n, str) and 0 < len(n) <= longueur for n in valeur) or len(valeur) > 20:
        return None
    return tuple(valeur)


def lire_reglages(dossier) -> Reglages:
    """Les réglages de `bureau.toml`. Un fichier absent ou illisible, une valeur de mauvaise forme : la valeur par défaut."""
    try:
        v = tomllib.loads((Path(dossier) / REGLAGES).read_text())
    except (OSError, ValueError):
        return Reglages()
    piece, instantanes = v.get("piece"), v.get("instantanes")
    return Reglages(
        wifi_maison=_noms(v.get("wifi_maison"), SSID_MAX) or (),
        piece=piece.strip() if isinstance(piece, str) and PIECE.match(piece.strip()) else None,
        instantanes=instantanes if isinstance(instantanes, str) and instantanes.startswith("/") else None,
        processus_verrou=_noms(v.get("processus_verrou"), 15) or (),
    )


def poser_modele(dossier) -> None:
    """Pose un `bureau.toml` commenté (600) s'il n'y en a pas ; ne touche jamais à celui de l'utilisateur."""
    chemin = Path(dossier) / REGLAGES
    if not chemin.exists() and not chemin.is_symlink():
        ecrire_prive(chemin, MODELE.encode())


def resserrer(dossier) -> None:
    """Remet en 600 la clé et la configuration si quelqu'un les a rouvertes (un éditeur, une copie)."""
    for nom in (CLE, APPAREIL, REGLAGES):
        chemin = Path(dossier) / nom
        try:
            st = os.lstat(chemin)
            if stat.S_ISREG(st.st_mode) and stat.S_IMODE(st.st_mode) != 0o600:
                os.chmod(chemin, 0o600)
        except OSError:
            pass

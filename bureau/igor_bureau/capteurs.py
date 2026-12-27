"""Les capteurs du PC, derrière une interface simple.

`Capteurs` dit ce qu'un jeu de capteurs doit savoir lire ; `capteurs_reels.py` le fait sur la vraie machine, les
essais le simulent. `Releveur` les interroge sans jamais faire confiance : un capteur absent, en panne ou qui rend
une valeur de mauvaise forme donne une valeur manquante (None), jamais une erreur.
"""
import time
from dataclasses import dataclass
from typing import Protocol

PRESENCES = ("actif", "verrouille", "veille")
# Toutes les combien de secondes relire chaque capteur (0 : à chaque relevé).
PERIODES = {"session": 0, "visio": 0, "batterie": 30, "wifi": 30, "machine": 60}
SSID_MAX = 32
GENERATION_MAX = 999_999_999


@dataclass(frozen=True)
class Batterie:
    niveau: int          # 0 à 100
    en_charge: bool


@dataclass(frozen=True)
class Generation:
    """La version du système en service (une « génération » de NixOS)."""
    numero: int
    date: int | None              # l'heure de sa mise en place, en millisecondes


@dataclass(frozen=True)
class Machine:
    disque_libre: int | None      # octets libres à la racine
    disque_total: int | None      # octets
    generation: Generation | None # la version du système en service ; None ailleurs que sous NixOS
    generations: int | None       # le nombre de versions gardées (celles où l'on peut revenir au démarrage)


@dataclass(frozen=True)
class Releve:
    presence: str | None          # actif, verrouille, veille
    batterie: Batterie | None
    visio: bool | None            # micro ou caméra en service
    wifi: str | None              # le nom du réseau ; ne quitte jamais le service
    machine: Machine | None


class Capteurs(Protocol):
    def session(self) -> str | None: ...
    def batterie(self) -> Batterie | None: ...
    def visio(self) -> bool | None: ...
    def wifi(self) -> str | None: ...
    def machine(self) -> Machine | None: ...


def _entier(v, maxi=None):
    if isinstance(v, bool) or not isinstance(v, int) or v < 0 or (maxi is not None and v > maxi):
        return None
    return v


def _session(v):
    return v if isinstance(v, str) and v in PRESENCES else None


def _batterie(v):
    if not isinstance(v, Batterie) or _entier(v.niveau, 100) is None or not isinstance(v.en_charge, bool):
        return None
    return v


def _visio(v):
    return v if isinstance(v, bool) else None


def _wifi(v):
    return v if isinstance(v, str) and 0 < len(v) <= SSID_MAX else None


def _machine(v):
    if not isinstance(v, Machine):
        return None
    g = v.generation
    if not isinstance(g, Generation) or _entier(g.numero, GENERATION_MAX) is None:
        g = None
    else:
        g = Generation(g.numero, _entier(g.date))
    return Machine(_entier(v.disque_libre), _entier(v.disque_total), g, _entier(v.generations, GENERATION_MAX))


_FORMES = {"session": _session, "batterie": _batterie, "visio": _visio, "wifi": _wifi, "machine": _machine}


class Releveur:
    """Interroge les capteurs à leur cadence et garde la dernière valeur de ceux qui sont lents."""

    def __init__(self, capteurs: Capteurs, horloge=time.monotonic, log=None, periodes=None):
        self._capteurs = capteurs
        self._horloge = horloge
        self._log = log or (lambda ligne: None)
        self._periodes = PERIODES if periodes is None else periodes
        self._lus = {}        # nom -> (heure, valeur)
        self._en_panne = set()

    def _lire(self, nom: str):
        maintenant = self._horloge()
        lu = self._lus.get(nom)
        if lu is not None and maintenant - lu[0] < self._periodes.get(nom, 0):
            return lu[1]
        try:
            valeur = _FORMES[nom](getattr(self._capteurs, nom)())
            if nom in self._en_panne:
                self._en_panne.discard(nom)
                self._log(f"capteur « {nom} » : de retour")
        except Exception as e:  # noqa: BLE001 - un capteur ne fait jamais tomber le service
            valeur = None
            if nom not in self._en_panne:
                self._en_panne.add(nom)
                # Le type de l'erreur seulement : son texte peut porter un chemin ou un nom de réseau.
                self._log(f"capteur « {nom} » : en panne ({type(e).__name__}), la valeur manque")
        self._lus[nom] = (maintenant, valeur)
        return valeur

    def relever(self) -> Releve:
        return Releve(presence=self._lire("session"), batterie=self._lire("batterie"), visio=self._lire("visio"),
                      wifi=self._lire("wifi"), machine=self._lire("machine"))

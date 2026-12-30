"""D'où viennent les machines : la configuration NixOS (`igor.poste.machines`, fixe) et `~/.config/igor/poste/machines.json`,
que seul le formulaire de la fenêtre Homelab écrit : prise.py n'écoute qu'elle, et le service d'Igor ne voit pas ce dossier
(nixos/service.nix). À nom égal, NixOS l'emporte.

Le fichier (0600, dossier 0700) est relu avec les mêmes règles qu'à l'écriture : une main étrangère qui y mettrait une option
de ssh à la place d'une adresse n'obtient rien, la liste entière est refusée, et jamais écrasée."""
import json
import os
import stat

from . import machines
from .machines import LOCAL, ListeFausse, Machine

CHAMPS = {"nom", "titre", "adresse", "utilisateur", "port", "genre", "cle", "web", "igor"}          # ce que le formulaire demande
TAILLE_MAX = 256 * 1024


def dite(m: Machine) -> dict:
    """La machine telle qu'elle s'écrit et se montre : ce qui n'est pas renseigné n'y est pas."""
    plus = {"titre": m.titre or None, "cle": m.cle, "web": {"port": m.web[0], "https": m.web[1]} if m.web else None, "igor": m.igor}
    return {"nom": m.nom, "adresse": m.adresse, "utilisateur": m.utilisateur, "port": m.port, "genre": m.genre, **{k: v for k, v in plus.items() if v is not None}}


class Annuaire:
    def __init__(self, nixos: str | None, fichier: str):
        self._fichier = fichier
        self.erreurs = []                       # "nixos", "fichier" : une liste illisible, dite à l'écran
        self._fixes, self._ajoutees = {}, {}
        if nixos:
            try:
                with open(nixos, encoding="utf-8") as f:
                    self._fixes = machines.lire(f.read(TAILLE_MAX))
            except (OSError, UnicodeDecodeError, ListeFausse):
                self.erreurs.append("nixos")
        try:
            self._ajoutees = self._relire()
        except (OSError, UnicodeDecodeError, ListeFausse):
            self.erreurs.append("fichier")

    def _relire(self) -> dict:
        try:
            fd = os.open(self._fichier, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
        except FileNotFoundError:
            return {}
        with os.fdopen(fd, encoding="utf-8") as f:
            s = os.fstat(fd)
            if not stat.S_ISREG(s.st_mode) or s.st_uid != os.getuid() or s.st_mode & 0o022:
                raise ListeFausse("le fichier des machines est modifiable par d'autres")
            return machines.lire(f.read(TAILLE_MAX), CHAMPS, fixe=False)

    def toutes(self) -> dict:
        return {**self._fixes, **{n: m for n, m in self._ajoutees.items() if n not in self._fixes}}

    def _modifiable(self, nom) -> None:
        if "fichier" in self.erreurs:
            raise ListeFausse("liste_illisible")
        if not isinstance(nom, str) or nom in self._fixes or nom not in self._ajoutees:
            raise ListeFausse("machine_fixe" if isinstance(nom, str) and nom in self._fixes else "machine_inconnue")

    def ecrire(self, saisie, ancien: str | None = None) -> Machine:
        """Ajoute, ou remplace `ancien`. Sans `nom` : celui qu'elle avait, ou un nom fait de son titre. `ListeFausse` porte un code court."""
        if "fichier" in self.erreurs:
            raise ListeFausse("liste_illisible")
        if ancien is not None:
            self._modifiable(ancien)
        if isinstance(saisie, dict) and saisie.get("nom") is None:
            titre = saisie.get("titre")
            saisie = {**saisie, "nom": ancien or machines.nom_de(titre if isinstance(titre, str) else "", self.toutes())}
        try:
            m = machines.une(saisie, CHAMPS, fixe=False)
        except ListeFausse:
            raise ListeFausse("saisie_refusee") from None
        if m.nom == LOCAL or m.nom in self._fixes or (m.nom in self._ajoutees and m.nom != ancien):
            raise ListeFausse("nom_pris")
        if ancien is None and len(self._ajoutees) >= machines.MACHINES_MAX:
            raise ListeFausse("trop_de_machines")
        neuves = {}
        for n, a in self._ajoutees.items():
            neuves[m.nom if n == ancien else n] = m if n == ancien else a
        neuves.setdefault(m.nom, m)
        self._poser(neuves)
        return m

    def retirer(self, nom) -> None:
        self._modifiable(nom)
        self._poser({n: a for n, a in self._ajoutees.items() if n != nom})

    def _poser(self, neuves: dict) -> None:
        texte = json.dumps([dite(m) for m in neuves.values()], ensure_ascii=False, indent=1) + "\n"
        dossier = os.path.dirname(self._fichier)
        provisoire = os.path.join(dossier, f".machines-{os.urandom(6).hex()}")
        try:
            os.makedirs(dossier, mode=0o700, exist_ok=True)
            fd = os.open(provisoire, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_CLOEXEC, 0o600)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    f.write(texte)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(provisoire, self._fichier)
            except BaseException:
                os.unlink(provisoire)
                raise
        except OSError:
            raise ListeFausse("ecriture_impossible") from None
        self._ajoutees = neuves

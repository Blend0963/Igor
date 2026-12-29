"""« Prendre une photo » : une image de la caméra, posée dans le dossier d'attente du service.

Le service ne voit pas vos dossiers (nixos/service.nix) : il pose l'image dans `$XDG_RUNTIME_DIR/igor/photos/` (700,
en mémoire), et une petite unité de votre session la range dans ~/Images/Caméra (nixos/photos.nix). Le nom est une
date écrite ici ; rien de la page n'y entre. Sans cette unité, le dossier se remplit et le service refuse au bout de dix."""
import os
import time
from pathlib import Path

from .config import ErreurConfig, ecrire_prive, preparer_dossier
from .salon import genre_image

EN_ATTENTE_MAX = 10
PAR_MINUTE = 10                 # rangées aussitôt, elles s'accumuleraient sinon sans fin dans vos images


class PhotoImpossible(Exception):
    pass


class Photos:
    def __init__(self, dossier, maintenant=time.localtime, horloge=time.monotonic):
        self._dossier = Path(dossier)
        self._maintenant = maintenant
        self._horloge = horloge
        self._prises = []

    def compter(self) -> None:
        """Avant de lire la caméra : dix photos par minute au plus."""
        t = self._horloge()
        self._prises = [x for x in self._prises if 0 <= t - x < 60]
        if len(self._prises) >= PAR_MINUTE:
            raise PhotoImpossible()
        self._prises.append(t)

    def poser(self, octets: bytes) -> None:
        suffixe = {"image/jpeg": "jpg", "image/png": "png"}.get(genre_image(octets))
        if suffixe is None:
            raise PhotoImpossible()
        try:
            preparer_dossier(self._dossier)
            if len(os.listdir(self._dossier)) >= EN_ATTENTE_MAX:
                raise PhotoImpossible()
            nom = time.strftime("%Y-%m-%d-%H%M%S", self._maintenant()) + "." + suffixe
            # Écrite à côté, puis posée d'un coup : l'unité qui range ne voit jamais un fichier à moitié écrit.
            attente = self._dossier.with_name("photo-en-cours")
            ecrire_prive(attente, octets)
            os.replace(attente, self._dossier / nom)
        except (OSError, ErreurConfig):
            raise PhotoImpossible() from None

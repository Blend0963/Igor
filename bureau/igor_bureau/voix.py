"""L'enregistrement de la voix : UN fichier, à UN endroit, lu une fois puis toujours supprimé.

La surcouche ouvre le micro sur un geste local (touche tenue) et écrit `$XDG_RUNTIME_DIR/igor/voix.wav`. Le service
ne lit que ce fichier-là : aucun chemin ne vient d'une requête, ni du site. Il n'est lu que s'il est un fichier
ordinaire (ni lien, ni tube, ni dossier), à l'utilisateur, à un seul nom (pas un lien dur vers autre chose), de
2 Mo au plus. Quoi qu'il arrive (refus, panne, site absent), ce qui porte ce nom est retiré.
Le service n'ouvre jamais le micro lui-même.
"""
import os
import stat

from .client import VOIX_MAX

NOM = "voix.wav"


def finaliser(son: bytes) -> bytes | None:
    """Le même son, avec les tailles de son en-tête recalculées d'après sa longueur réelle : un enregistreur arrêté
    brutalement les laisse à zéro, et le site refuse un bloc `data` de taille fausse, nulle ou impaire.
    None s'il n'y a aucun son (appui trop court, fichier coupé avant le bloc `data`)."""
    p = 12
    while p + 8 <= len(son):
        nom, taille = son[p:p + 4], int.from_bytes(son[p + 4:p + 8], "little")
        if nom == b"data":
            debut = p + 8
            longueur = (len(son) - debut) & ~1      # des échantillons de 16 bits : un nombre pair d'octets
            if longueur <= 0:
                return None
            fin = debut + longueur
            return son[:4] + (fin - 8).to_bytes(4, "little") + son[8:p + 4] + longueur.to_bytes(4, "little") + son[debut:fin]
        p += 8 + taille + (taille & 1)
    return None


class PasDEnregistrement(Exception):
    """Rien à lire : pas de fichier, ou pas un fichier que le service accepte de lire."""


class Enregistrement:
    def __init__(self, chemin, uid=os.getuid):
        self.chemin = str(chemin)
        self._uid = uid

    def effacer(self) -> None:
        try:
            os.unlink(self.chemin)      # un lien est retiré lui-même, jamais ce qu'il montre
        except OSError:
            pass

    def prendre(self) -> bytes:
        """Le son, puis le fichier est supprimé. `PasDEnregistrement` s'il n'y a rien de lisible, `ValueError` s'il
        est trop gros ou n'est pas un son WAV. Dans tous les cas, le fichier ne reste pas."""
        try:
            # O_NOFOLLOW : un lien n'est pas suivi ; O_NONBLOCK : un tube nommé ne bloque pas le service.
            try:
                fd = os.open(self.chemin, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
            except OSError:
                raise PasDEnregistrement() from None
            try:
                st = os.fstat(fd)
                if not stat.S_ISREG(st.st_mode) or st.st_uid != self._uid() or st.st_nlink != 1:
                    raise PasDEnregistrement()
                if st.st_size > VOIX_MAX:
                    raise ValueError("enregistrement trop gros")
                son = b""
                while len(son) <= VOIX_MAX:
                    morceau = os.read(fd, VOIX_MAX + 1 - len(son))
                    if not morceau:
                        break
                    son += morceau
            finally:
                os.close(fd)
        finally:
            self.effacer()
        if len(son) > VOIX_MAX or len(son) < 12 or son[:4] != b"RIFF" or son[8:12] != b"WAVE":
            raise ValueError("ce n'est pas un enregistrement")
        return son

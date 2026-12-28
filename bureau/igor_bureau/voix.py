"""L'enregistrement de la voix : UN fichier, à UN endroit, lu une fois puis toujours supprimé.

La surcouche ouvre le micro sur un geste local (touche tenue) et écrit `$XDG_RUNTIME_DIR/igor/voix.wav`. Le service
ne lit que ce fichier-là : aucun chemin ne vient d'une requête, ni du site. Il n'est lu que s'il est un fichier
ordinaire (ni lien, ni tube, ni dossier), à l'utilisateur, à un seul nom (pas un lien dur vers autre chose), de
2 Mo au plus. Quoi qu'il arrive (refus, panne, site absent), ce qui porte ce nom est retiré.
Le service n'ouvre jamais le micro lui-même.
"""
import os
import stat
import struct

from .client import VOIX_MAX

NOM = "voix.wav"


PCM, ETENDU = 1, 0xFFFE
FREQUENCE = 16000


class SonIllisible(ValueError):
    """Un fichier WAV que le site refuserait. Le texte ne dit que la forme du fichier, jamais ce qu'il contient."""


def finaliser(son: bytes) -> bytes | None:
    """Le même son, sous l'en-tête le plus simple (44 octets : `fmt ` puis `data`), aux tailles recalculées d'après sa
    longueur réelle : un enregistreur arrêté brutalement les laisse à zéro, un autre ajoute des blocs ou l'en-tête
    « étendu », et le site n'accepte que du PCM 16 bits, mono, 16 kHz, annoncé sans détour.
    None s'il n'y a aucun son (appui trop court, fichier coupé avant le bloc `data`) ; `SonIllisible` pour un autre format."""
    p, forme = 12, None
    while p + 8 <= len(son):
        nom, taille = son[p:p + 4], int.from_bytes(son[p + 4:p + 8], "little")
        debut = p + 8
        if nom == b"fmt " and debut + 16 <= len(son):
            format_, canaux, frequence, _, _, bits = struct.unpack_from("<HHIIHH", son, debut)
            # L'en-tête « étendu » porte le vrai format dans les deux premiers octets de son sous-format.
            if format_ == ETENDU and taille >= 40 and debut + 26 <= len(son):
                format_ = int.from_bytes(son[debut + 24:debut + 26], "little")
            forme = (format_, canaux, frequence, bits)
        elif nom == b"data":
            pcm = son[debut:len(son) - ((len(son) - debut) & 1)]      # des échantillons de 16 bits : un nombre pair d'octets
            if not pcm:
                return None
            if forme != (PCM, 1, FREQUENCE, 16):
                raise SonIllisible("format %s, %s canal, %s Hz, %s bits" % forme if forme else "sans format")
            return (b"RIFF" + (36 + len(pcm)).to_bytes(4, "little") + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, PCM, 1, FREQUENCE, 2 * FREQUENCE, 2, 16)
                    + b"data" + len(pcm).to_bytes(4, "little") + pcm)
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
        if not son:
            raise PasDEnregistrement()      # l'enregistreur n'a rien écrit : pas de micro, ou arrêté avant de commencer
        if len(son) > VOIX_MAX or len(son) < 12 or son[:4] != b"RIFF" or son[8:12] != b"WAVE":
            raise ValueError("ce n'est pas un enregistrement")
        return son

"""Les pièces jointes d'une conversation : des photos et des documents choisis sur ce PC, joints au prochain message.

Le chemin d'un fichier : la fenêtre demande (gestes.py) ; la surcouche lance `igor-bureau joindre JETON`, programme de
votre session, qui ouvre le choix du SYSTÈME (zenity) : c'est votre clic qui désigne le fichier, jamais la page ni ce
service. Il en pose une copie dans `$XDG_RUNTIME_DIR/igor/joints/JETON/` (en mémoire vive), le service la lit aussitôt,
l'efface du dossier, et ne rend à la fenêtre qu'un nom, une taille et un jeton : jamais un chemin, jamais le contenu.

Une photo (JPEG, PNG ou WebP, reconnue à ses premiers octets, pas à son nom) part comme image ; tout le reste part
comme document, dont le site lit le texte (site/fils-documents.ts). Quatre pièces et 8 Mo par message. Rien n'est écrit
sur le disque ni journalisé ; tout s'oublie à l'envoi, à l'écran verrouillé et au bout d'une heure.
"""
import os
import re
import secrets
import shutil
import stat
import subprocess
import threading
import time

from .maison import une_ligne

PIECES_MAX = 4
OCTETS_MAX = 8 * 1024 * 1024        # la borne du site, pour un message entier
GARDEES_MAX = 12                    # dans tout le service : trois conversations en préparation ; au-delà, les plus anciennes s'oublient
TOTAL_MAX = 3 * OCTETS_MAX
OUBLI_S = 3600
NOM_MAX = 120
JETON = re.compile(r"\A[0-9a-f]{32}\Z")
DOSSIER = "joints"
# Un nom de dossier peut contenir un retour à la ligne, pas deux « / » de suite : ce séparateur ne peut pas venir d'un chemin.
SEPARATEUR = "\n//\n"
CHOIX = ["zenity", "--file-selection", "--multiple", "--separator=" + SEPARATEUR, "--title=Joindre à la conversation"]


def genre_image(octets: bytes) -> str | None:
    if octets[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if octets[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if octets[:4] == b"RIFF" and octets[8:12] == b"WEBP":
        return "image/webp"
    return None


class Refuse(Exception):
    """Un code court : « trop_lourd », « trop_de_pieces », « fichier_illisible »."""


def _lire(chemin: str, reste: int, dir_fd=None, nofollow=0) -> bytes:
    """Un fichier ordinaire, non vide, de `reste` octets au plus ; ni tube, ni dossier, ni périphérique."""
    try:
        fd = os.open(chemin, os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC | nofollow, dir_fd=dir_fd)
    except OSError:
        raise Refuse("fichier_illisible") from None
    with os.fdopen(fd, "rb") as f:
        st = os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_size == 0:
            raise Refuse("fichier_illisible")
        if st.st_size > reste:
            raise Refuse("trop_lourd")
        octets = f.read(reste + 1)
    if len(octets) > reste:
        raise Refuse("trop_lourd")
    return octets


class Joints:
    """Côté service : les pièces en attente d'envoi, en mémoire."""

    def __init__(self, execution, horloge=time.monotonic):
        self._racine = os.path.join(str(execution), DOSSIER)
        self._horloge = horloge
        self._verrou = threading.Lock()
        self._pieces = {}               # jeton de pièce -> {"nom", "type", "octets", "a"}

    def prendre(self, jeton: str) -> list:
        """Lit puis efface ce que le choix a posé sous ce jeton ; rend `[{jeton, nom, taille, image}]`."""
        if JETON.match(jeton) is None:
            raise Refuse("fichier_illisible")
        dossier = os.path.join(self._racine, jeton)
        lues = []
        try:
            fd = os.open(dossier, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
        except OSError:
            return []
        try:
            reste = OCTETS_MAX
            for i, nom in enumerate(sorted(os.listdir(fd))):
                if i >= PIECES_MAX:
                    raise Refuse("trop_de_pieces")
                octets = _lire(nom, reste, fd, os.O_NOFOLLOW)
                reste -= len(octets)
                lues.append((une_ligne(nom[2:], NOM_MAX) or "Sans nom", octets))       # « 0-facture.pdf »
        finally:
            os.close(fd)
            shutil.rmtree(dossier, ignore_errors=True)
        rendues = []
        with self._verrou:
            self._oublier_vieilles()
            # Des pièces abandonnées (fenêtre fermée, conversation quittée) ne bloquent pas les suivantes.
            while self._pieces and (len(self._pieces) + len(lues) > GARDEES_MAX or sum(len(p["octets"]) for p in self._pieces.values()) + sum(len(o) for _, o in lues) > TOTAL_MAX):
                del self._pieces[next(iter(self._pieces))]
            for nom, octets in lues:
                j = secrets.token_hex(16)
                self._pieces[j] = {"nom": nom, "type": genre_image(octets), "octets": octets, "a": self._horloge()}
                rendues.append({"jeton": j, "nom": nom, "taille": len(octets), "image": genre_image(octets) is not None})
        return rendues

    def _oublier_vieilles(self) -> None:
        limite = self._horloge() - OUBLI_S
        self._pieces = {j: p for j, p in self._pieces.items() if p["a"] >= limite}

    def pour(self, jetons: list) -> list:
        """Les pièces d'un message. Une pièce oubliée ou inconnue arrête tout : on ne part pas sans elle."""
        with self._verrou:
            self._oublier_vieilles()
            if len(jetons) > PIECES_MAX or len(set(jetons)) != len(jetons):
                raise Refuse("trop_de_pieces")
            if any(j not in self._pieces for j in jetons):
                raise Refuse("piece_oubliee")
            pieces = [self._pieces[j] for j in jetons]
        if sum(len(p["octets"]) for p in pieces) > OCTETS_MAX:
            raise Refuse("trop_lourd")
        return pieces

    def oublier(self, jetons: list) -> None:
        with self._verrou:
            for j in jetons:
                self._pieces.pop(j, None)

    def vider(self) -> None:
        with self._verrou:
            self._pieces = {}
        shutil.rmtree(self._racine, ignore_errors=True)


def choisir(jeton: str, execution, demander, lancer=subprocess.run) -> int:
    """`igor-bureau joindre JETON`, hors du service : le choix du système, les copies, puis le service prévenu
    (`demander(requête)`). Rend le code de sortie."""
    if JETON.match(jeton or "") is None:
        return 2
    erreur, dossier = None, os.path.join(str(execution), DOSSIER, jeton)
    try:
        r = lancer(CHOIX, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL)
        rendu = r.stdout.decode("utf-8", "surrogateescape").removesuffix("\n") if r.returncode == 0 else ""
        chemins = rendu.split(SEPARATEUR) if rendu else []
        if not chemins:
            erreur = "annule"
        elif not all(c.startswith("/") for c in chemins):
            erreur = "fichier_illisible"
        elif len(chemins) > PIECES_MAX:
            erreur = "trop_de_pieces"
        else:
            os.makedirs(dossier, mode=0o700)
            reste = OCTETS_MAX
            for i, chemin in enumerate(chemins):
                octets = _lire(chemin, reste)
                reste -= len(octets)
                nom = une_ligne(os.path.basename(chemin), NOM_MAX).replace("/", " ").encode()[:240].decode("utf-8", "ignore") or "Sans nom"
                fd = os.open(os.path.join(dossier, f"{i}-{nom}"), os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_CLOEXEC, 0o600)
                with os.fdopen(fd, "wb") as f:
                    f.write(octets)
    except Refuse as e:
        erreur = str(e)
    except (OSError, ValueError):
        erreur = "fichier_illisible"
    if erreur is not None:
        shutil.rmtree(dossier, ignore_errors=True)
    try:
        demander({"commande": "geste_rendu", "genre": "joindre", "jeton": jeton, **({"erreur": erreur} if erreur else {})})
    except OSError:
        shutil.rmtree(dossier, ignore_errors=True)
        return 1
    return 0

"""Les fichiers sous le terminal : lister, montrer le début d'un texte, recevoir, envoyer.

Une même forme pour ce portable (`Ici`) et pour une machine (`Labas`, par SFTP). Un nom de fichier est une donnée hostile :
montré nettoyé, et sans chemin utilisable s'il n'est pas du texte ordinaire. Recevoir : toujours dans le dossier des
téléchargements, sous un nom réduit à son dernier morceau, jamais à la place d'un fichier. Envoyer : jamais à la place d'un
fichier non plus. Tous deux s'annulent, et ne laissent alors rien derrière eux."""
import errno
import os
import posixpath
import re
import stat
import unicodedata

from .masque import fichier_confidentiel
from .sftp import BLOC, Limite, SftpErreur

ENTREES_MAX = 2000
CHEMIN_MAX = 4096
APERCU_MAX = 64 * 1024
APERCU_LIGNES = 400
TRANSFERT_MAX = 8 * 1024 ** 3
RESERVE = 200 * 1024 ** 2             # on ne remplit jamais le disque de ce portable


class Annule(Exception):
    pass


def chemin_propre(chemin) -> str:
    """Un chemin absolu, remis en ordre (`..`, `//`) ; `ValueError` sinon."""
    if not isinstance(chemin, str) or not chemin.startswith("/") or len(chemin) > CHEMIN_MAX or any(unicodedata.category(c) in ("Cc", "Cs") for c in chemin):
        raise ValueError("chemin")
    return "/" + posixpath.normpath(chemin).lstrip("/")


def _nom(brut: bytes) -> tuple:
    """`(nom à montrer, nom utilisable ou None)`."""
    try:
        nom = brut.decode("utf-8")
    except UnicodeDecodeError:
        nom = None
    vu = nom if nom is not None else brut.decode("utf-8", "replace")
    propre = "".join("\ufffd" if unicodedata.category(c) in ("Cc", "Cf", "Cs", "Zl", "Zp") else c for c in vu)
    if propre != nom or "/" in propre or not propre.strip():
        nom = None
    return (propre if len(propre) <= 255 else propre[:254] + "…"), nom


def _entree(brut: bytes, mode, taille, date, dossier_vise=None) -> dict:
    vu, nom = _nom(brut)
    lien = mode is not None and stat.S_ISLNK(mode)
    dossier = dossier_vise if lien and dossier_vise is not None else mode is not None and stat.S_ISDIR(mode)
    return {"nom": vu, "utilisable": nom is not None, "dossier": bool(dossier), "lien": lien,
            "taille": taille if not dossier and not lien and isinstance(taille, int) else None, "date": date if isinstance(date, int) and date > 0 else None}


def ranger(entrees: list) -> list:
    """Les dossiers d'abord, puis par nom, sans tenir compte de la casse ni des accents."""
    def cle(e):
        return not e["dossier"], unicodedata.normalize("NFD", e["nom"].casefold())
    return sorted(entrees, key=cle)


def apercu(ou, chemin: str, limite=None) -> dict:
    """L'aperçu, sauf d'un fichier de secrets : son nom, le fichier où mène un lien, ou une clé privée dedans. C'est ce fichier-là qui est lu."""
    if fichier_confidentiel(chemin) or fichier_confidentiel(chemin := chemin_propre(ou.reel(chemin))):
        raise SftpErreur("confidentiel")
    octets, complet = ou.lire(chemin, APERCU_MAX, limite)
    if b"PRIVATE KEY-----" in octets:
        raise SftpErreur("confidentiel")
    return apercu_de(octets, complet)


def apercu_de(octets: bytes, complet: bool) -> dict:
    """Le début d'un fichier texte, ou `{"texte": None}` si ce n'en est pas un."""
    from igor_bureau.texte import texte_net
    if b"\0" in octets:
        return {"texte": None, "tronque": False}
    t = octets.decode("utf-8", "replace")
    if t.count("\ufffd") > max(4, len(t) // 50):
        return {"texte": None, "tronque": False}
    lignes = texte_net(t).split("\n")
    return {"texte": "\n".join(l[:500] for l in lignes[:APERCU_LIGNES]), "tronque": not complet or len(lignes) > APERCU_LIGNES}


class Ici:
    """Ce portable."""
    distant = False

    def personnel(self) -> str:
        return os.path.expanduser("~")

    def reel(self, chemin: str) -> str:
        return os.path.realpath(chemin)

    def lister(self, chemin: str, limite=None) -> tuple:
        entrees, tronque = [], False
        try:
            with os.scandir(os.fsencode(chemin)) as liste:
                for e in liste:
                    if len(entrees) == ENTREES_MAX:
                        tronque = True
                        break
                    try:
                        s = e.stat(follow_symlinks=False)
                        entrees.append(_entree(e.name, s.st_mode, s.st_size, int(s.st_mtime), e.is_dir() if stat.S_ISLNK(s.st_mode) else None))
                    except OSError:
                        entrees.append(_entree(e.name, None, None, None))
        except OSError as e:
            raise _dire(e) from None
        return entrees, tronque

    def lire(self, chemin: str, maxi: int, limite=None) -> tuple:
        try:
            fd = os.open(chemin, os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC)       # O_NONBLOCK : un tuyau ne nous arrête pas
            with os.fdopen(fd, "rb") as f:
                if not stat.S_ISREG(os.fstat(fd).st_mode):
                    raise SftpErreur("pas_un_fichier")
                lu = f.read(maxi + 1)
        except OSError as e:
            raise _dire(e) from None
        return lu[:maxi], len(lu) <= maxi


def _dire(e: OSError) -> SftpErreur:
    return SftpErreur({2: "introuvable", 13: "acces_refuse", 1: "acces_refuse", 20: "introuvable"}.get(e.errno, "erreur"))


class Labas:
    """Une machine, par SFTP."""
    distant = True

    def __init__(self, sftp):
        self.sftp, self._chez = sftp, None

    def personnel(self) -> str:
        if self._chez is None:
            self._chez = chemin_propre(self.sftp.chemin_reel("."))
        return self._chez

    def reel(self, chemin: str) -> str:
        return self.sftp.chemin_reel(chemin)

    def lister(self, chemin: str, limite: Limite | None = None) -> tuple:
        limite = limite or Limite()
        brutes, tronque = self.sftp.lister(chemin, ENTREES_MAX, limite)
        entrees, liens = [], 0
        for nom, a in brutes:
            vise = None
            if a["mode"] is not None and stat.S_ISLNK(a["mode"]) and liens < 60:        # où mène ce lien ? (borné : un aller-retour chacun)
                liens += 1
                limite.verifier()
                try:
                    mode = self.sftp.attributs(posixpath.join(chemin, os.fsdecode(nom)))["mode"]
                    vise = mode is not None and stat.S_ISDIR(mode)
                except (SftpErreur, EOFError):
                    vise = False
            entrees.append(_entree(nom, a["mode"], a["taille"], a["date"], vise))
        return entrees, tronque

    def lire(self, chemin: str, maxi: int, limite: Limite | None = None) -> tuple:
        a = self.sftp.attributs(chemin)
        if a["mode"] is not None and not stat.S_ISREG(a["mode"]):
            raise SftpErreur("pas_un_fichier")
        lu = self.sftp.lire(chemin, maxi + 1, limite)
        return lu[:maxi], len(lu) <= maxi


# --- recevoir, envoyer ---------------------------------------------------------------------------------------

_USUEL = re.compile(r'^\s*XDG_DOWNLOAD_DIR="(\$HOME/)?([^"$`\\]*)"\s*$', re.M)


def telechargements(env=os.environ) -> str:
    """Le dossier des téléchargements de la personne (user-dirs.dirs), créé s'il manque."""
    chez = os.path.expanduser("~")
    choisi = None
    try:
        with open(os.path.join(env.get("XDG_CONFIG_HOME") or os.path.join(chez, ".config"), "user-dirs.dirs"), encoding="utf-8") as f:
            m = _USUEL.search(f.read(64 * 1024))
            if m:
                choisi = os.path.join(chez, m.group(2)) if m.group(1) else m.group(2)
    except (OSError, UnicodeDecodeError):
        pass
    dossier = choisi if choisi and os.path.isabs(choisi) else next((d for d in (os.path.join(chez, n) for n in ("Téléchargements", "Downloads")) if os.path.isdir(d)), os.path.join(chez, "Téléchargements"))
    os.makedirs(dossier, mode=0o700, exist_ok=True)
    return dossier


def nom_local(chemin: str) -> str:
    """Le nom sous lequel un fichier reçu est rangé : le dernier morceau du chemin, sans rien qui en fasse un autre chemin,
    un fichier caché, ou un lanceur (`.desktop`)."""
    nom = "".join("_" if c == "/" or unicodedata.category(c) in ("Cc", "Cf", "Cs", "Zl", "Zp") else c for c in chemin.rstrip("/").rsplit("/", 1)[-1])
    nom = nom.strip().lstrip(".") or "fichier"
    while len(nom.encode()) > 200:
        nom = nom[1:]
    return nom + ".txt" if nom.lower().endswith(".desktop") else nom


def _libre(dfd: int, provisoire: str, nom: str) -> str:
    """Donne au fichier reçu son nom, ou « nom (2).ext »… Un lien dur échoue si le nom est pris : rien n'est écrasé."""
    base, ext = os.path.splitext(nom)
    for i in range(1, 1000):
        essai = nom if i == 1 else f"{base} ({i}){ext}"
        try:
            os.link(provisoire, essai, src_dir_fd=dfd, dst_dir_fd=dfd, follow_symlinks=False)
            os.unlink(provisoire, dir_fd=dfd)
            return essai
        except FileExistsError:
            continue
    raise SftpErreur("existe")


def recevoir(sftp, chemin: str, dossier: str, avance, maxi: int = TRANSFERT_MAX) -> str:
    """`avance(fait, total)` peut lever `Annule`. Rend le nom du fichier posé dans `dossier`."""
    a = sftp.attributs(chemin)
    if a["mode"] is not None and not stat.S_ISREG(a["mode"]):
        raise SftpErreur("pas_un_fichier")
    total = a["taille"] or 0
    try:
        place = os.statvfs(dossier)
        dfd = os.open(dossier, os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    except OSError:
        raise SftpErreur("dossier_inaccessible") from None
    provisoire = f".igor-{os.urandom(8).hex()}.partiel"
    try:
        maxi = min(maxi, place.f_bavail * place.f_frsize - RESERVE)
        if total > maxi:
            raise SftpErreur("trop_lourd")
        try:
            fd = os.open(provisoire, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600, dir_fd=dfd)
        except OSError as e:
            raise SftpErreur("disque_plein" if e.errno == errno.ENOSPC else "dossier_inaccessible") from None
        try:
            with os.fdopen(fd, "wb") as sortie:
                fait = 0

                def prendre(bloc):
                    nonlocal fait
                    sortie.write(bloc)
                    fait += len(bloc)
                    avance(fait, total)
                poignee = sftp.ouvrir(chemin)
                try:
                    sftp.verser(poignee, total, prendre, maxi)
                finally:
                    sftp._fermer(poignee)
            return _libre(dfd, provisoire, nom_local(chemin))
        except BaseException:
            try:
                os.unlink(provisoire, dir_fd=dfd)
            except OSError:
                pass
            raise
    finally:
        os.close(dfd)


def envoyer(sftp, source: str, dossier: str, avance, maxi: int = TRANSFERT_MAX) -> str:
    """Envoie un fichier choisi par la personne dans `dossier` ; refuse (« existe ») si le nom y est déjà pris."""
    nom = os.path.basename(source)
    if _nom(os.fsencode(nom))[1] is None:
        raise SftpErreur("nom_refuse")
    try:
        entree = open(source, "rb", opener=lambda c, d: os.open(c, d | os.O_NONBLOCK | os.O_CLOEXEC))
    except OSError as e:
        raise _dire(e) from None
    with entree:
        s = os.fstat(entree.fileno())
        if not stat.S_ISREG(s.st_mode):
            raise SftpErreur("pas_un_fichier")
        if s.st_size > maxi:
            raise SftpErreur("trop_lourd")
        cible = posixpath.join(chemin_propre(dossier), nom)
        try:
            poignee = sftp.creer(cible, s.st_mode & 0o666)        # privé ici, privé là-bas
        except SftpErreur as e:
            if e.code != "refuse":
                raise
            try:                                # OpenSSH dit « échec » pour un nom déjà pris : on regarde lequel des deux
                sftp.attributs(cible)
            except SftpErreur:
                raise e from None
            raise SftpErreur("existe") from None
        try:
            fait = 0
            while bloc := entree.read(BLOC):
                sftp.ecrire(poignee, fait, bloc)
                fait += len(bloc)
                if fait > maxi:
                    raise SftpErreur("trop_lourd")
                avance(fait, s.st_size)
            sftp.clore(poignee)
        except BaseException:
            sftp._fermer(poignee)
            try:
                sftp.effacer(cible)             # le nôtre : nous venons de le créer
            except (SftpErreur, EOFError):
                pass
            raise
    return nom

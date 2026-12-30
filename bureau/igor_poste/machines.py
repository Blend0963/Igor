"""Les machines : une liste FERMÉE (annuaire.py : la configuration NixOS, et ce que la personne a ajouté dans la fenêtre Homelab).

Rien de ce que demande une page n'atteint une ligne de commande sans être un NOM de cette liste ; tout le
reste (adresse, compte, port, clé) vient d'ici, vérifié à la lecture comme à l'écriture. Les options de `ssh` sont écrites ici aussi :
en tête de ligne, elles passent avant le `~/.ssh/config` de la personne (ssh garde la première valeur donnée)."""
import hashlib
import ipaddress
import json
import os
import re
import unicodedata
from dataclasses import dataclass

LOCAL = "local"
NOM = re.compile(r"\A[a-z0-9][a-z0-9-]{0,39}\Z")
ADRESSE = re.compile(r"\A[A-Za-z0-9]([A-Za-z0-9.-]{0,252}[A-Za-z0-9])?\Z|\A[0-9A-Fa-f:]{2,45}\Z")
COMPTE = re.compile(r"\A[A-Za-z_][A-Za-z0-9_.-]{0,31}\Z")
CLE = re.compile(r"\A(~|/)[A-Za-z0-9_./@+-]{1,200}\Z")
GENRES = ("linux", "freebsd")
MACHINES_MAX = 60
ELEMENT = re.compile(r"\A[A-Za-z0-9_.:-]{1,64}\Z")          # l'identifiant d'un élément de la page Homelab, côté Igor
CHAMPS = {"nom", "titre", "adresse", "utilisateur", "port", "genre", "cle", "suivi", "editeur", "web", "igor"}

# Ce que chaque appel de ssh porte, sans exception.
SURES = ("StrictHostKeyChecking=yes", "ForwardAgent=no", "ForwardX11=no", "ForwardX11Trusted=no", "ClearAllForwardings=yes",
         "PermitLocalCommand=no", "Tunnel=no", "EscapeChar=none", "UpdateHostKeys=no", "VisualHostKey=no")


class ListeFausse(ValueError):
    pass


@dataclass(frozen=True)
class Machine:
    nom: str
    adresse: str
    utilisateur: str
    port: int = 22
    genre: str = "linux"
    titre: str = ""
    cle: str | None = None
    suivi: bool = True          # poser le suivi de « cd » en se connectant (rien n'est écrit sur la machine)
    editeur: str = "nano"
    fixe: bool = True           # vient de la configuration NixOS : ne se modifie pas à l'écran
    web: tuple | None = None    # (port, https) de son interface web
    igor: str | None = None     # le même appareil, dans la liste d'Igor

    @property
    def hote_connu(self) -> str:
        """Le nom de la machine dans known_hosts, tel que ssh le cherche : en minuscules."""
        nom = self.adresse.lower()
        return nom if self.port == 22 else f"[{nom}]:{self.port}"


def _adresse(v: str) -> str:
    """Une IPv6 a plusieurs écritures ; ssh n'en cherche qu'une dans known_hosts, la courte."""
    if ":" not in v:
        return v
    try:
        return str(ipaddress.IPv6Address(v))
    except ValueError:
        raise ListeFausse("machine : « adresse » mal formée") from None


def _port(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 65535


def une(x, champs=CHAMPS, fixe: bool = True) -> Machine:
    if not isinstance(x, dict) or set(x) - champs:
        raise ListeFausse("machine : champ inconnu")

    def forme(cle, motif, defaut=None):
        v = x.get(cle, defaut)
        if not isinstance(v, str) or motif.match(v) is None:
            raise ListeFausse(f"machine : « {cle} » mal formé")
        return v
    nom = forme("nom", NOM)
    port, genre, titre, cle, suivi = x.get("port", 22), x.get("genre", "linux"), x.get("titre") or "", x.get("cle"), x.get("suivi")
    if nom == LOCAL or not _port(port) or genre not in GENRES:
        raise ListeFausse(f"machine {nom} : port ou genre")
    if not isinstance(titre, str) or len(titre) > 40 or not titre.isprintable():
        raise ListeFausse(f"machine {nom} : titre")
    if cle is not None and (not isinstance(cle, str) or CLE.match(cle) is None):
        raise ListeFausse(f"machine {nom} : clé")
    if suivi is not None and not isinstance(suivi, bool):
        raise ListeFausse(f"machine {nom} : suivi")
    web, igor = x.get("web"), x.get("igor")
    if web is not None and (not isinstance(web, dict) or set(web) - {"port", "https"} or not _port(web.get("port")) or not isinstance(web.get("https", True), bool)):
        raise ListeFausse(f"machine {nom} : web")
    if igor is not None and (not isinstance(igor, str) or ELEMENT.match(igor) is None):
        raise ListeFausse(f"machine {nom} : igor")
    return Machine(nom, _adresse(forme("adresse", ADRESSE)), forme("utilisateur", COMPTE), port, genre, titre, cle, suivi if suivi is not None else genre == "linux",
                   forme("editeur", re.compile(r"\A[a-z][a-z0-9-]{0,19}\Z"), "nano" if genre == "linux" else "ee"), fixe,
                   (web["port"], web.get("https", True)) if web is not None else None, igor)


def nom_de(titre: str, pris) -> str:
    """Un `nom` fait du titre : minuscules sans accents, chiffres, tirets ; unique parmi `pris`."""
    sans = unicodedata.normalize("NFKD", titre.replace("œ", "oe").replace("æ", "ae")).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", sans.replace("'", "-")).strip("-")[:36].strip("-") or "machine"
    return next(n for n in (base, *(f"{base}-{i}" for i in range(2, 999))) if n != LOCAL and n not in pris)


def lire(texte: str, champs=CHAMPS, fixe: bool = True) -> dict:
    """La liste, dans son ordre : nom -> Machine. Une seule entrée fausse et rien n'est chargé."""
    try:
        brut = json.loads(texte)
    except ValueError as e:
        raise ListeFausse("la liste n'est pas du JSON") from e
    if not isinstance(brut, list) or len(brut) > MACHINES_MAX:
        raise ListeFausse("la liste des machines")
    machines = {}
    for x in brut:
        m = une(x, champs, fixe)
        if m.nom in machines:
            raise ListeFausse(f"machine {m.nom} : deux fois")
        machines[m.nom] = m
    return machines


def prise_ssh(dossier: str, m: Machine) -> str:
    """Le chemin (court) de la connexion partagée d'une machine, dans notre dossier 0700. Le nom compte : deux noms pour une
    même adresse ont chacun leur connexion, et fermer l'un ne coupe pas l'autre."""
    empreinte = hashlib.sha256(f"{m.nom}\n{m.utilisateur}@{m.adresse}:{m.port}".encode()).hexdigest()[:16]
    return os.path.join(dossier, "ssh", empreinte)


def _options(*options) -> list:
    return [x for o in options for x in ("-o", o)]


def _vers(m: Machine) -> list:
    return ["-l", m.utilisateur, "-p", str(m.port)]


def _cle(m: Machine) -> list:
    return ["-i", os.path.expanduser(m.cle)] + _options("IdentitiesOnly=yes") if m.cle else []


def ssh_terminal(m: Machine, dossier: str, amorce: str | None) -> list:
    """Le terminal : `ssh` avec un vrai terminal, et la connexion partagée. `amorce` : la commande de suivi (suivi.py)."""
    return ["ssh", "-t", *_options(*SURES, "ControlMaster=auto", "ControlPath=" + prise_ssh(dossier, m), "ControlPersist=20",
                                   "ServerAliveInterval=15", "ServerAliveCountMax=3", "ConnectTimeout=12"),
            *_cle(m), *_vers(m), "--", m.adresse, *([amorce] if amorce else [])]


def ssh_essai(m: Machine, sonde: str) -> list:
    """L'essai (essai.py) : une connexion à elle, qui ne demande rien et ne laisse rien. `-v` : ssh dit pourquoi il échoue."""
    return ["ssh", "-T", "-v", *_options(*SURES, "BatchMode=yes", "ControlMaster=no", "ControlPath=none", "ConnectTimeout=8", "ConnectionAttempts=1"),
            *_cle(m), *_vers(m), "--", m.adresse, sonde]


def ssh_partage(m: Machine, dossier: str, *reste, sftp: bool = False) -> list:
    """Un second canal (fichiers, relevé), SEULEMENT par la connexion que le terminal a ouverte : sans elle, `ProxyCommand=false`
    fait échouer l'appel au lieu d'ouvrir une connexion de plus. `reste` : une commande CONSTANTE du code."""
    return ["ssh", "-T", *_options(*SURES, "ControlMaster=no", "ControlPath=" + prise_ssh(dossier, m), "ProxyCommand=false", "BatchMode=yes"),
            *_vers(m), *(["-s"] if sftp else []), "--", m.adresse, *(["sftp"] if sftp else reste)]


def ssh_ordre(m: Machine, dossier: str, ordre: str) -> list:
    """`check` (la connexion est-elle ouverte ?) ou `exit` (la fermer)."""
    assert ordre in ("check", "exit")
    return ["ssh", *_options("ControlPath=" + prise_ssh(dossier, m), "ProxyCommand=false"), "-O", ordre, *_vers(m), "--", m.adresse]


def installer_cle(m: Machine, publique: str | None) -> list:
    """Admettre la clé PUBLIQUE de ce portable sur la machine : `ssh-copy-id`, à relire et à lancer soi-même dans « Local »."""
    return ["ssh-copy-id", *(["-i", publique] if publique else []), "-p", str(m.port), "-o", "StrictHostKeyChecking=yes", f"{m.utilisateur}@{m.adresse}"]

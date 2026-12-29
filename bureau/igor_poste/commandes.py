"""Les commandes que nos boutons et Igor proposent : ce qu'on accepte d'écrire dans un terminal, ce qui modifie, ce qui
demande une confirmation, et les gestes d'un dossier.

« Écrire » pose une ligne à l'invite, SANS l'envoyer : la personne la relit et appuie elle-même sur Entrée. Ce qu'elle tape
elle-même dans le terminal n'est ni lu d'avance, ni arrêté : la confirmation ne vaut que pour ce qui passe par nos boutons.

`modifie` : vrai dès qu'un doute existe. C'est une aide contre l'erreur, pas une protection. Les mêmes cas sont essayés ici et dans le cœur (cas-commandes.json)."""
import re
import shlex

from igor_bureau.texte import texte_net

COMMANDE_MAX = 500

# --- ce qu'on accepte d'écrire -----------------------------------------------------------------------------

_INVISIBLES = re.compile("[\u00ad\u200b-\u200d\u2060-\u2064\ufeff\ufff9-\ufffb\U000e0000-\U000e007f]")


def ecrivable(texte) -> bool:
    """Une ligne, sans caractère de contrôle, sans marque de direction ni signe invisible : ce qu'on lit est ce qui s'écrit."""
    return (isinstance(texte, str) and 0 < len(texte) <= COMMANDE_MAX and texte.strip() != "" and "\n" not in texte and "\t" not in texte
            and texte_net(texte) == texte and _INVISIBLES.search(texte) is None and "\ufffd" not in texte
            and not any(0xD800 <= ord(c) <= 0xDFFF for c in texte))


def cite(mot: str, genre: str = "linux") -> str:
    """Un nom (de fichier, de dossier) mis dans une ligne de commande. `ValueError` s'il n'est pas écrivable."""
    if not ecrivable(mot):
        raise ValueError("nom")
    if mot[0] in "-+~=":
        mot = "./" + mot                       # jamais une option, un dossier personnel, ni « =commande » (zsh)
    if genre == "freebsd":                     # csh remplace « ! » même entre apostrophes
        return mot if re.fullmatch(r"[A-Za-z0-9_./@%+=:,-]+", mot) else "'" + mot.replace("'", "'\\''").replace("!", "\\!") + "'"
    return shlex.quote(mot)


# --- lecture ou modification -------------------------------------------------------------------------------
# La même liste blanche que le cœur (server/…/site/homelab/classement.ts) : UNE commande connue, des arguments simples,
# aucune option qui écrit. Un tube, un guillemet, sudo, une commande inconnue : réputé modifier.

def _sauf(motif):
    return lambda a: not any(re.search(motif, x) for x in a)


def _que(motif):
    return lambda a: all(re.search(motif, x) for x in a)


def _sous(noms: str, non: str | None = None):
    noms = set(noms.split())
    return lambda a: bool(a) and a[0] in noms and not (non and any(re.search(non, x) for x in a))


_COMPOSE = _sous("ps logs images ls top port version events config", r"^-\w*o|^--(o|lock|resolve)")


def _compose(a):
    while a and a[0] in ("-f", "-p", "--file", "--project-name"):
        a = a[2:]
    return _COMPOSE(a)


_DOCKER = {"container": _sous("ls list ps logs inspect stats top port"), "image": _sous("ls list inspect history"), "volume": _sous("ls inspect"), "network": _sous("ls inspect"),
           "system": _sous("df info events"), "compose": _compose}


def _docker(a):
    return _DOCKER[a[0]](a[1:]) if a and a[0] in _DOCKER else _sous("ps logs images stats top port version info events diff history search inspect")(a)


def _ip(a):
    m = [x for x in a if not x.startswith("-")]
    return not any(re.search(r"^-(b|n)", x) for x in a) and bool(m) and m[0] in ("a", "addr", "address", "r", "route", "l", "link", "n", "neigh", "rule") and (len(m) == 1 or m[1] in ("show", "list", "ls", "get"))


_LECTURES = {
    **dict.fromkeys("ls ll pwd wc stat du df free uptime uname whoami id groups ps pgrep ping dig nslookup host whereis which lsblk lscpu lsmem lsusb lsmod findmnt last w who nproc arch pveversion vmstat iostat "
                    "grep egrep fgrep zgrep readlink realpath basename dirname cmp md5sum sha1sum sha256sum getent tac nl cut echo printenv netstat".split(), lambda a: True),
    # Un périphérique : le lire peut agir (`/dev/watchdog`).
    **dict.fromkeys(("cat", "head", "tail"), _sauf(r"/dev(/|\Z)")), "lsof": _sauf(r"^-\w*D"),
    "date": _que(r"^(\+|-u\Z|-I|-R\Z)"), "hostname": _que(r"^-[fIiAs]\Z"), "mount": lambda a: not a, "sensors": _que(r"^-[ufjA]\Z"), "sort": _que(r"^(-[nrhkuVbfdgMtsc0-9,.]+|[^-].*)\Z"),
    "uniq": _que(r"^-"), "ss": _sauf(r"^(-\w*[KDF]|--[kdf])"), "dmesg": _que(r"^(-[THxewkudLP]+|--(ctime|human|decode|follow|kernel|userspace|level=[\w,]+|since=.*|until=.*))\Z"), "tree": _sauf(r"^(-\w*[oR]|--o)"),
    "find": _sauf(r"^-(delete|exec|ok|fprint|fls)"), "file": _sauf(r"^(-\w*C|--c)"), "sysctl": _que(r"^(-a|-n|[a-zA-Z0-9_.]+)\Z"),
    "journalctl": _que(r"^(-[a-zA-Z0-9]+|--(no-pager|since|until|unit|lines|priority|boot|follow|reverse|output|user|disk-usage|list-boots)(=.*)?|[^-].*)\Z"),
    "systemctl": lambda a: _que(r"^--(failed|all|no-pager|user)\Z")(a) or _sous("status list-units list-timers list-unit-files list-dependencies list-sockets is-active is-enabled is-failed show cat")(a),
    "service": lambda a: len(a) == 2 and a[1] == "status", "ip": _ip, "docker": _docker, "docker-compose": _compose,
    "git": _sous("status log diff show blame shortlog describe rev-parse ls-files", r"^(--ou|--ext|-O)"),
    "apt": _sous("list search show policy"), "apt-cache": _sous("search show policy depends rdepends"), "pkg": _sous("info search version"),
    "qm": _sous("list status config pending listsnapshot"), "pct": _sous("list status config pending listsnapshot"), "pvesm": _sous("status list"), "pvesh": _sous("get ls"),
    "zpool": _sous("status list iostat history"), "zfs": _sous("list get"), "wg": lambda a: not a or (a[0] == "show" and not any(x in ("private-key", "preshared-keys", "dump") for x in a)), "tailscale": _sous("status ip"),
    "pfctl": _que(r"^-s[a-zA-Z]*\Z|^(rules|nat|states|info|all|Tables|memory|timeouts)\Z"),
}


def modifie(ligne) -> bool:
    if not isinstance(ligne, str) or len(ligne) > COMMANDE_MAX or re.fullmatch(r"[A-Za-z0-9_./:=,@%+\- ]+", ligne) is None or not ligne.strip():
        return True
    nom, *args = ligne.split()
    return nom not in _LECTURES or not _LECTURES[nom](args)


# --- ce qui demande une confirmation, même si rien ne part sans Entrée ----------------------------------------

_RISQUES = [re.compile(m) for m in (
    r"\brm\b.*\s-\w*[rRf]|\brm\b.*\s--(recursive|force)", r"\bapt(-get)?\b.*\b(upgrade|full-upgrade|dist-upgrade|autoremove|remove|purge)\b", r"\bpkg\b.*\b(upgrade|delete|remove|autoremove)\b",
    r"\bcompose\b.*\b(down|rm|kill)\b", r"\bdocker\b.*\b(prune|rm|rmi|kill)\b", r"\b(pveupgrade|nixos-rebuild|opnsense-update|opnsense-revert|do-release-upgrade|freebsd-update)\b",
    r"\b(reboot|shutdown|poweroff|halt|init\s+[06])\b", r"\b(mkfs\S*|fdisk|parted|wipefs|shred|dd|sgdisk|cfdisk|lvremove|vgremove|pvremove)\b", r"\b(zfs|zpool)\b.*\b(destroy|rollback)\b",
    r"\b(qm|pct)\b.*\b(destroy|stop|shutdown|reboot|reset|rollback|delsnapshot|restore)\b", r"\bsystemctl\b.*\b(stop|disable|mask|isolate|reboot|poweroff|halt|kill)\b", r"\bpfctl\b.*\s-\w*[dF]",
    r"\b(chmod|chown)\b.*\s(-\w*R|--recursive)", r"\bfind\b.*-(delete|exec)", r"\b(userdel|deluser|passwd|visudo|iptables|nft|ufw)\b", r"\bgit\b.*\b(reset\s+--hard|clean|push\s+.*-f)",
    r"\btruncate\b", r"(^|[^>])>\s*/", r"\|\s*(sudo\s+)?(ba|z|da)?sh\b")]


def risquee(ligne: str) -> bool:
    return any(m.search(ligne) for m in _RISQUES)


# --- les gestes d'un dossier -------------------------------------------------------------------------------

COMPOSE = ("compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml")
UNITE = re.compile(r"\A[A-Za-z0-9][A-Za-z0-9@_.-]{0,80}\.(service|timer)\Z")
CONTENEUR = re.compile(r"\A[A-Za-z0-9][A-Za-z0-9_.-]{0,80}\Z")


def gestes(noms, genre: str, local: bool = False) -> list:
    """Ce que propose le dossier du terminal : `[{nom, commande, modifie}]`. `noms` : les fichiers du dossier (texte)."""
    noms = [n for n in noms if isinstance(n, str) and ecrivable(n) and len(n) <= 60]
    liste = []
    if any(c in noms for c in COMPOSE):
        liste += [("Démarrer", "docker compose up -d"), ("État", "docker compose ps"), ("Voir le journal", "docker compose logs --tail 50"),
                  ("Télécharger les images", "docker compose pull"), ("Arrêter", "docker compose down")]
    if ".git" in noms:
        liste += [("État du dépôt", "git status"), ("Récupérer", "git pull")]
    for n in [n for n in noms if n.endswith(".log")][:1]:
        liste.append((f"Suivre {n}", "tail -f " + cite(n, genre)))
    for n in [n for n in noms if UNITE.match(n)][:1]:
        liste += [(f"État de {n}", "systemctl status " + n), (f"Journal de {n}", "journalctl -n 50 -u " + n)] if genre == "linux" else []
    for n in [n for n in noms if n.endswith(".sh")][:2]:
        liste.append((f"Lancer {n}", cite("./" + n if not n.startswith("-") else n, genre)))
    if len(liste) < 2:
        if genre == "freebsd":
            liste += [("Durée de marche", "uptime"), ("Espace disque", "df -h"), ("États du pare-feu", "pfctl -si")]
        elif local:
            liste += [("Espace disque", "df -h"), ("Services en échec", "systemctl --failed")]
        else:
            liste += [("Espace disque", "df -h"), ("Services en échec", "systemctl --failed"), ("Mettre à jour", "sudo apt update && sudo apt upgrade")]
    return [{"nom": n, "commande": c, "modifie": modifie(c)} for n, c in liste[:8]]

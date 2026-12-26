"""Ce que le service fait sur la machine à la demande du site : verrouiller l'écran, montrer une notification.
Rien d'autre, et jamais de déverrouillage.

Les commandes sont des listes d'arguments, sans interpréteur. Le texte d'une notification (venu du réseau) est
nettoyé, borné, et passé après `--` : il ne peut être pris ni pour une option ni pour une commande.

NON ESSAYÉ SUR UNE VRAIE MACHINE : `notify-send` (paquet libnotify, avec un service de notifications qui tourne) et
`loginctl lock-session` (qui demande à la session de se verrouiller : c'est hypridle, ou un autre, qui lance le
verrouillage ; le service d'Igor ne verrouille rien lui-même).
"""
import os
import re
import subprocess

TITRE_MAX = 80
TEXTE_MAX = 1000
SESSION_ID = re.compile(r"^[A-Za-z0-9_]{1,32}$")
DELAI_S = 5


def texte_propre(valeur: str, maxi: int, lignes: bool = False) -> str:
    """Du texte seul : aucun caractère de contrôle, les retours à la ligne gardés seulement où on le demande."""
    propre = []
    for c in valeur.replace("\r\n", "\n").replace("\r", "\n").replace("\t", " "):
        if c == "\n":
            propre.append("\n" if lignes else " ")
        elif ord(c) >= 32 and not 127 <= ord(c) < 160:
            propre.append(c)
    return "".join(propre).strip()[:maxi]


def _sans_balisage(texte: str) -> str:
    """Le corps d'une notification peut être lu comme du balisage (liens, images) : ici, ce n'est que du texte."""
    return texte.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def commande_notification(titre: str, texte: str) -> list:
    titre = texte_propre(titre, TITRE_MAX) or "Igor"
    corps = _sans_balisage(texte_propre(texte, TEXTE_MAX, lignes=True))
    return ["notify-send", "--app-name=Igor", "--", titre, corps]


class Actions:
    def __init__(self, lancer=subprocess.run, env=os.environ, uid: int | None = None):
        self._lancer = lancer
        self._env = env
        self._uid = os.getuid() if uid is None else uid

    def _faire(self, args: list):
        return self._lancer(args, capture_output=True, text=True, timeout=DELAI_S, check=False, stdin=subprocess.DEVNULL)

    def notifier(self, titre: str, texte: str) -> bool:
        try:
            return self._faire(commande_notification(titre, texte)).returncode == 0
        except (OSError, subprocess.SubprocessError):
            return False

    def _session_id(self) -> str | None:
        identifiant = self._env.get("XDG_SESSION_ID") or ""
        if SESSION_ID.match(identifiant):
            return identifiant
        r = self._faire(["loginctl", "show-user", str(self._uid), "-p", "Display", "--value"])
        identifiant = (r.stdout or "").strip() if r.returncode == 0 else ""
        return identifiant if SESSION_ID.match(identifiant) else None

    def verrouiller(self) -> bool:
        """Demande à logind de verrouiller la session graphique de l'utilisateur."""
        try:
            identifiant = self._session_id()
            args = ["loginctl", "lock-session"] + ([identifiant] if identifiant else [])
            return self._faire(args).returncode == 0
        except (OSError, subprocess.SubprocessError):
            return False

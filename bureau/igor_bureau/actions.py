"""Ce que le service fait sur la machine à la demande du site : verrouiller l'écran, montrer une notification.
Rien d'autre, et jamais de déverrouillage.

Les commandes sont des listes d'arguments, sans interpréteur. Le texte d'une notification (venu du réseau) est
nettoyé, borné, et passé après `--` : il ne peut être pris ni pour une option ni pour une commande.

NON ESSAYÉ SUR UNE VRAIE MACHINE : `notify-send` (paquet libnotify, avec un service de notifications qui tourne) et
`loginctl lock-session` (qui demande à la session de se verrouiller : c'est hypridle, ou un autre, qui lance le
verrouillage ; le service d'Igor ne verrouille rien lui-même). C'est pourquoi `verrouiller` ne dit « fait » qu'après
avoir vu la session verrouillée : si personne n'a répondu à la demande (hypridle arrêté), c'est un échec.
"""
import os
import re
import subprocess
import time

from .texte import texte_net

TITRE_MAX = 80
TEXTE_MAX = 1000
SESSION_ID = re.compile(r"^[A-Za-z0-9_]{1,32}$")
DELAI_S = 5
VERIFIER_PENDANT_S = 4     # le temps laissé à l'écran de verrouillage pour apparaître
VERIFIER_TOUTES_LES_S = 0.25
# Les trois signes du balisage, remplacés par des signes voisins qui n'en sont pas.
SANS_BALISAGE = str.maketrans({"<": "‹", ">": "›", "&": "＆"})


def texte_propre(valeur: str, maxi: int, lignes: bool = False) -> str:
    """Du texte seul : aucun caractère de contrôle ni marque de direction (texte.py), les retours à la ligne gardés
    seulement où on le demande."""
    propre = texte_net(valeur.replace("\r\n", "\n").replace("\r", "\n").replace("\t", " "))
    if not lignes:
        propre = propre.replace("\n", " ")
    return propre.strip()[:maxi]


def _sans_balisage(texte: str) -> str:
    """Une notification peut être lue comme du balisage (liens, images) par un service de notifications de secours.
    Les signes `<`, `>` et `&` deviennent des signes voisins : rien n'est interprété, et rien n'est « échappé » non
    plus (la surcouche d'Igor affiche du texte brut : elle montrerait `&lt;` tel quel)."""
    return texte.translate(SANS_BALISAGE)


def commande_notification(titre: str, texte: str) -> list:
    titre = _sans_balisage(texte_propre(titre, TITRE_MAX)) or "Igor"
    corps = _sans_balisage(texte_propre(texte, TEXTE_MAX, lignes=True))
    return ["notify-send", "--app-name=Igor", "--", titre, corps]


class Actions:
    def __init__(self, lancer=subprocess.run, env=os.environ, uid: int | None = None, verrouille=None, dormir=time.sleep):
        """`verrouille` : une fonction sans argument qui dit si la session est verrouillée À CET INSTANT (logind, ou
        l'écran de verrouillage qui tourne). Sans elle, on ne peut que croire la commande."""
        self._lancer = lancer
        self._env = env
        self._uid = os.getuid() if uid is None else uid
        self._verrouille = verrouille
        self._dormir = dormir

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

    def est_verrouille(self) -> bool:
        """L'état réel de la session, demandé maintenant. Illisible : on ne la dit pas verrouillée."""
        if self._verrouille is None:
            return False
        try:
            return self._verrouille() is True
        except Exception:  # noqa: BLE001 - loginctl absent, session introuvable…
            return False

    def verrouiller(self) -> bool:
        """Demande à logind de verrouiller la session graphique de l'utilisateur, puis vérifie qu'elle l'est.
        Rend False si la commande échoue OU si, quelques secondes après, rien n'a verrouillé l'écran."""
        try:
            identifiant = self._session_id()
            args = ["loginctl", "lock-session"] + ([identifiant] if identifiant else [])
            if self._faire(args).returncode != 0:
                return False
        except (OSError, subprocess.SubprocessError):
            return False
        if self._verrouille is None:
            return True
        attendu = 0.0
        while True:
            if self.est_verrouille():
                return True
            if attendu >= VERIFIER_PENDANT_S:
                return False
            self._dormir(VERIFIER_TOUTES_LES_S)
            attendu += VERIFIER_TOUTES_LES_S

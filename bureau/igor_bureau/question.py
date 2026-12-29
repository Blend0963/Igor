"""La question du service : une fenêtre NATIVE, posée par le service lui-même, HORS de la cloison de la fenêtre « Igor ».

Deux gestes ne se rattrapent pas : supprimer un fil, tout effacer la mémoire. D'autres coupent quelque chose : arrêter une
machine, changer le pare-feu, relancer le tunnel, ouvrir la serrure. Le service ne les exécute que sur la
réponse de CE programme, qu'il lance lui-même (`igor-question`, bureau/fenetre/igor_fenetre/question.py) : rien de ce
qu'écrit la prise des pages ne vaut accord. Un hôte de fenêtre entièrement pris (il est dans sa cloison : ni bus de
session, ni autre prise) peut faire OUVRIR la question, pas y répondre. Limite, dite franchement : un programme de
votre session, hors de toute cloison, n'est arrêté par rien de ceci (il a déjà votre clé d'appareil).

Le contrat avec le programme, volontairement étroit :
  - il est lancé avec UN argument, la sorte (`fil`, `memoire` ou `action`) ; le détail (le titre du fil ou la question,
    que le service a lus au site ; le nombre de souvenirs) lui est donné sur son entrée, en une ligne de JSON : jamais sur la ligne de commande ;
  - il rend sur sa sortie UNE ligne de JSON, `{"reponse": true}` (fil, action) ou `{"reponse": "<le mot tapé>"}` (mémoire), et
    finit par le code 0. Toute autre sortie, tout autre code, le silence : un refus ;
  - une minute au plus ; refermé dès que l'écran se verrouille ; une réponse arrivée écran verrouillé ne compte pas.
Rien n'est gardé, rien n'est journalisé (ni le titre, ni la réponse).

NON ESSAYÉ SUR UNE VRAIE MACHINE : le programme lancé depuis l'unité systemd durcie du service, sous Hyprland.
"""
import json
import os
import re
import stat
import subprocess
import time

from .maison import une_ligne

SORTES = ("fil", "memoire", "action")
DELAI_S = 50
PAS_S = 0.25
TITRE_MAX = 80              # le titre du fil, dans la question
SORTIE_MAX = 256
ECRAN = re.compile(r"\Awayland-[0-9]{1,3}\Z")


def titre_court(titre) -> str:
    """Le titre d'un fil pour la question : une ligne, nettoyée, 80 signes au plus (coupée par « … »)."""
    propre = une_ligne(titre, 4 * TITRE_MAX)
    return propre if len(propre) <= TITRE_MAX else propre[:TITRE_MAX - 1].rstrip() + "…"


def ecran(env) -> str | None:
    """La prise Wayland de la session. Le service démarre souvent AVANT le compositeur : son environnement ne la
    nomme pas toujours. Sans nom valable, c'est la première prise `wayland-N` du dossier d'exécution."""
    dossier = env.get("XDG_RUNTIME_DIR") or ""
    if not dossier.startswith("/"):
        return None

    def est_prise(nom) -> bool:
        try:
            return ECRAN.match(nom) is not None and stat.S_ISSOCK(os.lstat(os.path.join(dossier, nom)).st_mode)
        except OSError:
            return False

    nomme = env.get("WAYLAND_DISPLAY") or ""
    if est_prise(nomme):
        return nomme
    try:
        return next((nom for nom in sorted(os.listdir(dossier)) if est_prise(nom)), None)
    except OSError:
        return None


class Question:
    def __init__(self, programme: str, env=os.environ, delai: float = DELAI_S, pas: float = PAS_S, lancer=subprocess.Popen, horloge=time.monotonic):
        self._programme = programme
        self._env = env
        self._delai, self._pas = delai, pas
        self._lancer = lancer
        self._horloge = horloge

    def _environnement(self) -> dict:
        """Le strict nécessaire pour ouvrir une fenêtre : ni bus de session, ni rien d'autre de l'environnement du service."""
        propre = {"LC_ALL": "C.UTF-8", "PATH": self._env.get("PATH") or "/usr/bin:/bin"}
        for nom in ("XDG_RUNTIME_DIR", "HOME"):
            if self._env.get(nom):
                propre[nom] = self._env[nom]
        affichage = ecran(self._env)
        if affichage:
            propre["WAYLAND_DISPLAY"] = affichage
        return propre

    def __call__(self, sorte: str, detail: dict, arreter=lambda: False):
        """Pose la question. Rend True (fil : « Supprimer », action : « Confirmer »), le mot tapé (mémoire), ou None : refus, fermeture,
        délai passé, écran verrouillé, programme absent ou qui répond autre chose."""
        if sorte not in SORTES:
            return None
        entree = (json.dumps(detail, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
        try:
            p = self._lancer([self._programme, sorte], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             env=self._environnement(), close_fds=True, cwd="/", start_new_session=True)
        except (OSError, ValueError):
            return None
        fin, sortie = self._horloge() + self._delai, None
        try:
            while True:
                try:
                    sortie, _ = p.communicate(entree, timeout=self._pas)
                    break
                except subprocess.TimeoutExpired:
                    entree = None           # déjà donnée : les tours suivants ne font qu'attendre la réponse
                    if self._horloge() >= fin or self._arret(arreter):
                        return None
        except (OSError, ValueError):
            return None
        finally:
            self._finir(p)
        if p.returncode != 0 or sortie is None or len(sortie) > SORTIE_MAX or self._arret(arreter):
            return None
        try:
            rendu = json.loads(sortie.decode("utf-8"))
        except (ValueError, RecursionError):
            return None
        if not isinstance(rendu, dict) or set(rendu) != {"reponse"}:
            return None
        reponse = rendu["reponse"]
        if sorte != "memoire":
            return True if reponse is True else None
        return reponse if isinstance(reponse, str) and len(reponse) <= 64 else None

    @staticmethod
    def _arret(arreter) -> bool:
        try:
            return arreter() is not False
        except Exception:  # noqa: BLE001 - on ne sait pas : on referme
            return True

    @staticmethod
    def _finir(p) -> None:
        """Le programme ne reste jamais derrière : arrêté, puis tué s'il insiste."""
        if p.poll() is None:
            try:
                p.terminate()
                p.wait(2)
            except subprocess.TimeoutExpired:
                p.kill()
                try:
                    p.wait(2)
                except subprocess.TimeoutExpired:
                    pass
            except OSError:
                pass
        for tuyau in (p.stdin, p.stdout):
            try:
                if tuyau:
                    tuyau.close()
            except OSError:
                pass

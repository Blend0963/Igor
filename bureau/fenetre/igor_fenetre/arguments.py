"""La ligne de commande de l'hôte et son environnement, vérifiés avant tout (sans Qt : cela s'essaie seul).

    igor-fenetre maison [--piece N]                   N : 1 à 9, le RANG d'une pièce, jamais son nom
    igor-fenetre pages [--page NOM] [--fil UUID]      NOM : une page de la table ; UUID : un fil (ouvre la page « fils »)
    igor-fenetre explorer                             aucun lieu ne passe par ici
    igor-fenetre homelab [--terminal]                 --terminal : sur l'onglet du terminal ; aucune machine ne passe par ici

Rien d'autre : aucune option de Qt ni de Chromium ne passe par la ligne de commande. L'hôte refuse de démarrer en
administrateur (Chromium y coupe son bac à sable) et refuse tout environnement qui couperait ce bac, ouvrirait un port
de débogage ou affaiblirait la page.
"""

import re

INTERDITS = ("no-sandbox", "disable-web-security", "remote-debugging", "disable-seccomp", "disable-setuid-sandbox", "disable-namespace-sandbox",
             "allow-file-access", "disable-site-isolation", "single-process", "no-zygote", "disable-gpu-sandbox", "remote-allow-origins",
             "load-extension", "user-data-dir", "proxy-server", "host-rules", "js-flags", "enable-logging", "log-net-log")
VARIABLES_INTERDITES = ("QTWEBENGINE_DISABLE_SANDBOX", "QTWEBENGINE_REMOTE_DEBUGGING", "QTWEBENGINE_DICTIONARIES_PATH", "QTWEBENGINE_PROCESS_PATH")


class Refus(Exception):
    pass


def lire(argv) -> int | None:
    """Le rang de la pièce demandée (ou None). Tout autre argument : `Refus`."""
    argv = list(argv)
    if argv == ["maison"]:
        return None
    if len(argv) == 3 and argv[0] == "maison" and argv[1] == "--piece" and argv[2] in tuple("123456789"):
        return int(argv[2])
    raise Refus("usage : igor-fenetre maison [--piece N]   (N : de 1 à 9)")


USAGE = "usage : igor-fenetre maison [--piece N] | igor-fenetre pages [--page NOM] [--fil UUID] | igor-fenetre explorer | igor-fenetre homelab [--terminal]"
UUID = re.compile(r"\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z")


def lire_tout(argv, pages=()) -> tuple:
    """`("maison", rang ou None)` ou `("pages", nom ou None, fil ou None)` ou `("explorer",)` ou `("homelab", terminal ?)`. `pages` : les noms de la table (ceux qui
    ont un document). Tout autre argument : `Refus`. Un fil ne va qu'avec la page « fils »."""
    argv = list(argv)
    if argv[:1] == ["maison"]:
        return ("maison", lire(argv))
    if argv == ["explorer"]:
        return ("explorer",)
    if argv in (["homelab"], ["homelab", "--terminal"]):
        return ("homelab", len(argv) == 2)
    if argv[:1] != ["pages"] or len(argv) not in (1, 3, 5):
        raise Refus(USAGE)
    page = fil = None
    for option, valeur in zip(argv[1::2], argv[2::2]):
        if option == "--page" and page is None and isinstance(valeur, str) and valeur in tuple(pages):
            page = valeur
        elif option == "--fil" and fil is None and isinstance(valeur, str) and UUID.match(valeur):
            fil = valeur
        else:
            raise Refus(USAGE)
    if fil is not None:
        if page not in (None, "fils") or "fils" not in tuple(pages):
            raise Refus(USAGE)
        page = "fils"
    return ("pages", page, fil)


def verifier_environnement(env, uid: int) -> None:
    if uid == 0:
        raise Refus("igor-fenetre ne se lance pas en administrateur : le moteur web y perdrait son bac à sable")
    for nom in VARIABLES_INTERDITES:
        if env.get(nom):
            raise Refus(f"igor-fenetre refuse de démarrer avec {nom} : le bac à sable du moteur web reste actif")
    drapeaux = (env.get("QTWEBENGINE_CHROMIUM_FLAGS") or "").lower()
    for mot in INTERDITS:
        if mot in drapeaux:
            raise Refus(f"igor-fenetre refuse l'option « {mot} » du moteur web")

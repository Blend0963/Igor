"""python3 -m igor_mur appairer --site HOTE CODE | service | lien | ecran | essai-ecran off|on | version"""
import argparse
import json
import os
import signal
import socket
import sys
import threading
import time
from pathlib import Path

from .agent import Agent, PRISE
from .client import CodeFaux, Refuse, Site, SiteErreur, TropDEssais, hote_valide
from .ecran import Ecran
from .signature import Cle

ETAT = "/var/lib/igor-mur-agent"
ATTENTE_CONFIRMATION_S = 600
PAUSE_CONFIRMATION_S = 3


def dossier_etat() -> Path:
    return Path(os.environ.get("IGOR_MUR_ETAT") or ETAT)


def chemin_prise() -> str:
    return os.environ.get("IGOR_MUR_PRISE") or PRISE


def _devenir_proprietaire(dossier: Path, os_=os) -> None:
    """Lancé en root pour l'appairage : on devient le compte qui possède le dossier d'état AVANT
    d'écrire quoi que ce soit, pour qu'un lien symbolique posé dans ce dossier ne fasse jamais
    écrire, changer les droits ni donner un fichier de root (relecture de sécurité, constat 4)."""
    if os_.geteuid() != 0:
        return
    try:
        st = os_.stat(dossier, follow_symlinks=False)
    except FileNotFoundError:
        raise SystemExit(f"Le dossier {dossier} n'existe pas : lancez d'abord l'installateur (--agent).")
    import stat as _stat
    if not _stat.S_ISDIR(st.st_mode):
        raise SystemExit(f"{dossier} doit être un dossier (pas un lien).")
    if st.st_uid == 0:
        return  # un dossier de root : seul root peut y poser un lien, rien à craindre
    os_.setgroups([])
    os_.setgid(st.st_gid)
    os_.setuid(st.st_uid)


def appairer(args, creer_site, dormir, sortie, monotone) -> int:
    _devenir_proprietaire(dossier_etat())
    try:
        hote = hote_valide(args.site)
        site = creer_site(args.site)
        cle = Cle.creer()
        site.appairer(args.code, cle)
    except CodeFaux:
        sortie("Le code est faux ou périmé. Demandez-en un nouveau dans Appareils, sur le site d'Igor.")
        return 1
    except TropDEssais:
        sortie("Trop d'essais. Attendez quelques minutes avant de recommencer.")
        return 1
    except (ValueError, SiteErreur) as e:
        sortie(f"Appairage impossible : {e}")
        return 1
    dossier = dossier_etat()
    dossier.mkdir(parents=True, exist_ok=True)
    cle.ecrire(dossier / "cle.pem")
    (dossier / "etat.json").write_text(json.dumps({"hote": hote, "deviceId": site.device_id}) + "\n")
    os.chmod(dossier / "etat.json", 0o600)
    sortie(f"Appareil enregistré. Empreinte : {cle.empreinte()}")
    sortie("Dans Appareils, sur le site d'Igor, vérifiez que cette empreinte est la même, puis confirmez l'appareil.")
    sortie("J'attends votre confirmation (10 minutes au plus)...")
    debut = monotone()
    while monotone() - debut < ATTENTE_CONFIRMATION_S:
        try:
            site.moi()
            sortie("Confirmé. Le mur est appairé.")
            return 0
        except Refuse:
            pass
        except SiteErreur as e:
            sortie(f"(le site ne répond pas : {e})")
        dormir(PAUSE_CONFIRMATION_S)
    sortie("Pas de confirmation reçue. Relancez l'appairage avec un nouveau code.")
    return 1


def charger_site(creer_site=Site) -> Site:
    dossier = dossier_etat()
    etat = json.loads((dossier / "etat.json").read_text())
    site = creer_site(etat["hote"])
    site.cle = Cle.lire(dossier / "cle.pem")
    site.device_id = etat["deviceId"]
    return site


def commande_prise(prise: str, commande: str) -> str:
    with socket.socket(socket.AF_UNIX) as s:
        s.settimeout(15)
        s.connect(prise)
        s.sendall((commande + "\n").encode())
        return s.makefile(encoding="utf-8").readline().strip()


def main(argv=None, creer_site=Site, dormir=time.sleep, sortie=print, monotone=time.monotonic) -> int:
    p = argparse.ArgumentParser(prog="igor_mur", description="L'agent du mur d'Igor")
    sub = p.add_subparsers(dest="commande", required=True)
    a = sub.add_parser("appairer", help="appaire cet appareil au site avec le code donné par le propriétaire")
    a.add_argument("--site", required=True, help="nom d'hôte du site d'Igor, sans https://")
    a.add_argument("code")
    sub.add_parser("service", help="l'agent (compte igor-mur-agent)")
    sub.add_parser("lien", help="affiche le lien d'ouverture du kiosque")
    sub.add_parser("ecran", help="le service d'écran (session de l'utilisateur mur)")
    e = sub.add_parser("essai-ecran", help="essai à la main : éteint (off) ou rallume (on) l'écran, dans la session GNOME de l'utilisateur mur")
    e.add_argument("valeur", choices=("off", "on"))
    sub.add_parser("version", help="affiche la version du paquet (lue par la mise à jour du mur)")
    args = p.parse_args(argv)

    if args.commande == "version":
        from . import __version__
        sortie(__version__)
        return 0

    if args.commande == "appairer":
        return appairer(args, creer_site, dormir, sortie, monotone)
    if args.commande == "essai-ecran":
        # Les mêmes méthodes que le service d'écran (économiseur de GNOME, puis repli Mutter), journal à l'écran.
        ok = Ecran(log=sortie).appliquer(args.valeur)
        sortie("Résultat : " + ("l'ordre est passé (regardez l'écran)" if ok else "AUCUNE méthode n'a répondu"))
        return 0 if ok else 1
    if args.commande == "lien":
        reponse = commande_prise(chemin_prise(), "lien")
        if not reponse.startswith("https://"):
            sortie("Pas de lien : l'agent n'a pas pu en obtenir un.")
            return 1
        sortie(reponse)
        return 0
    arret = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: arret.set())
    if args.commande == "ecran":
        Ecran().servir(chemin_prise(), arret, surveiller=True)
        return 0
    agent = Agent(charger_site(creer_site), prise=chemin_prise())
    agent.ouvrir_prise()
    threading.Thread(target=agent.garder, args=(arret,), daemon=True).start()
    try:
        agent.boucle(arret)
    finally:
        agent.fermer()
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""igor-bureau appairer [--site ADRESSE] [CODE] | service | joindre JETON | version"""
import argparse
import getpass
import os
import signal
import sys
import threading
import time

from . import __version__, config
from .actions import Actions
from .capteurs import Releveur
from .client import CodeFaux, Refuse, Site, SiteErreur, TropDEssais, hote_valide
from .etat import FichierEtat
from .porte import Porte
from .photos import Photos
from .prise import LIGNE_HOMELAB_MAX, Prise
from .question import Question
from .service import Bureau
from .signature import Cle
from .voix import NOM as NOM_VOIX, Enregistrement

ATTENTE_CONFIRMATION_S = 600
PAUSE_CONFIRMATION_S = 3


def sans_image_memoire() -> None:
    """Aucune image mémoire en cas de plantage : la dernière vue de la maison, le plan et le code de l'alarme, gardés
    en mémoire seulement, n'iraient pas au disque par ce chemin (en plus de LimitCORE=0 de l'unité systemd)."""
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    except (ImportError, OSError, ValueError):
        pass


def prises(execution, bureau, log=None) -> list:
    """Les prises du service : l'entière (la surcouche, la commande `igor`) ; celle de la fenêtre « Maison »,
    seule dans son dossier `fenetre/` (c'est ce dossier, et lui seul, que la cloison de la fenêtre reçoit) et où le
    service ne sert que les commandes de la fenêtre ; celle de la fenêtre des pages d'Igor, seule dans `pages/`, où
    le service ne sert que les commandes de la page nommée (filtre par page, pages/__init__.py) ; celle de la fenêtre
    « Explorer » (explorer.py), dans `explorer/`, avec sa porte vers les deux adresses de Mapbox (porte.py) ;
    la carte de la page « Téléphone » a la même porte, dans `pages/`,
    ouverte seulement tant que cette carte est montrée ; et celle de la fenêtre « Homelab », dans `homelab/`, qui ne
    sert que cette page."""
    return [Prise(str(execution / "prise"), bureau.commander, log=log),
            Prise(str(execution / "fenetre" / "prise"), bureau.commander_fenetre, log=log),
            Prise(str(execution / "pages" / "prise"), bureau.commander_pages, log=log),
            Porte(str(execution / "pages" / "porte"), bureau.porte_pages_permise, bureau.porte_pages_fermee, bureau.porte_retiree, log=log),
            Prise(str(execution / "explorer" / "prise"), bureau.commander_explorer, log=log),
            Porte(str(execution / "explorer" / "porte"), bureau.porte_permise, bureau.ecran_verrouille, bureau.porte_retiree, log=log),
            Prise(str(execution / "homelab" / "prise"), bureau.commander_homelab, log=log, ligne_max=LIGNE_HOMELAB_MAX)]


def question_du_service(env):
    """Le programme de la question native (supprimer un fil, tout effacer la mémoire), s'il est installé : un chemin
    ABSOLU vers un fichier, posé dans l'environnement du service par son unité (IGOR_QUESTION ; nixos/service.nix).
    Sans lui, ces deux gestes sont refusés depuis la fenêtre (« sans_confirmation »)."""
    chemin = env.get("IGOR_QUESTION") or ""
    if not chemin.startswith("/") or ".." in chemin.split("/") or not os.path.isfile(chemin) or not os.access(chemin, os.X_OK):
        return None
    return Question(chemin, env=env)


def _journal(ligne: str) -> None:
    print(ligne, file=sys.stderr, flush=True)     # journald, par systemd


def _hote_saisi(texte: str) -> str:
    """L'adresse telle qu'on la colle souvent : avec https:// devant et / derrière. Rien d'autre n'est toléré."""
    texte = (texte or "").strip()
    if texte.lower().startswith("https://"):
        texte = texte[8:]
    if texte.endswith("/"):
        texte = texte[:-1]
    return hote_valide(texte)


def appairer(args, creer_site, dormir, sortie, monotone, saisir, env, saisir_code=getpass.getpass) -> int:
    dossier = config.dossier_config(env)
    try:
        hote = _hote_saisi(args.site if args.site else saisir("Adresse du site d'Igor (sans https://) : "))
        site = creer_site(hote)
        # Sans code en argument, il est demandé sans écho : il ne paraît ni dans la liste des processus, ni dans
        # l'historique de l'interpréteur de commandes.
        code = args.code if args.code else saisir_code("Code d'appairage : ")
        cle = Cle.creer()             # la clé naît ici et ne quitte jamais cette machine
        site.appairer(code, cle)
    except CodeFaux:
        sortie("Le code est faux ou périmé. Demandez-en un nouveau dans Appareils, sur le site d'Igor.")
        return 1
    except TropDEssais:
        sortie("Trop d'essais. Attendez quelques minutes avant de recommencer.")
        return 1
    except (ValueError, SiteErreur, EOFError) as e:
        sortie(f"Appairage impossible : {e}")
        return 1
    try:
        config.preparer_dossier(dossier)
        cle.ecrire(dossier / config.CLE)
        config.enregistrer_appareil(dossier, hote, site.device_id)
        config.poser_modele(dossier)
    except (OSError, config.ErreurConfig) as e:
        sortie(f"Appairage impossible : la clé n'a pas pu être rangée dans {dossier} ({type(e).__name__}).")
        return 1
    sortie(f"Appareil enregistré. Empreinte : {cle.empreinte()}")
    sortie("Dans Appareils, sur le site d'Igor, vérifiez que cette empreinte est la même, puis confirmez l'appareil.")
    sortie("J'attends votre confirmation (10 minutes au plus)...")
    debut = monotone()
    while monotone() - debut < ATTENTE_CONFIRMATION_S:
        try:
            site.moi()
            sortie("Confirmé. Ce PC est appairé.")
            sortie(f"Réglages (Wi-Fi de la maison, pièce) : {dossier / config.REGLAGES}")
            sortie("Puis : systemctl --user enable --now igor-bureau")
            return 0
        except Refuse:
            pass
        except SiteErreur as e:
            sortie(f"(le site ne répond pas : {e})")
        dormir(PAUSE_CONFIRMATION_S)
    sortie("Pas de confirmation reçue. Relancez l'appairage avec un nouveau code.")
    return 1


def service(creer_site, sortie, env) -> int:
    from .enceinte_mpv import EnceintePC
    from .capteurs_reels import CapteursReels
    sans_image_memoire()
    try:
        dossier = config.dossier_config(env)
        hote, device_id = config.lire_appareil(dossier)
        execution = config.dossier_execution(env)
        config.resserrer(dossier)
        cle = Cle.lire(dossier / config.CLE)
        config.preparer_dossier(execution)
    except config.ErreurConfig as e:
        sortie(str(e))
        return 1
    except (OSError, ValueError):
        sortie("La clé de l'appareil est illisible. Relancez : igor-bureau appairer <code>")
        return 1
    reglages = config.lire_reglages(dossier)
    site = creer_site(hote)
    site.cle, site.device_id = cle, device_id
    capteurs = CapteursReels(reglages, env=env)
    # L'état réel de la session, relu au moment même : pour ne pas dire « verrouillé » quand rien n'a verrouillé, et
    # pour refuser la voix écran verrouillé sans attendre le prochain relevé.
    actions = Actions(env=env, verrouille=lambda: capteurs.session() == "verrouille")
    bureau = Bureau(site, Releveur(capteurs, log=_journal), reglages, FichierEtat(execution / "etat.json"), actions, log=_journal,
                    enregistrement=Enregistrement(execution / NOM_VOIX), session=capteurs.session, visio=capteurs.visio, question=question_du_service(env), photos=Photos(execution / "photos"))
    les_prises = prises(execution, bureau, log=_journal)
    arret = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: arret.set())
    Enregistrement(execution / NOM_VOIX).effacer()       # un enregistrement resté d'une session d'avant
    for prise in les_prises:
        prise.ouvrir()
    _journal(f"igor-bureau {__version__} : service lancé" + ("" if reglages.wifi_maison else " (aucun Wi-Fi de la maison réglé : ce PC ne sera jamais dit « à la maison »)"))
    threading.Thread(target=bureau.boucle_etat, args=(arret,), daemon=True, name="igor-etat").start()
    # Le flux attend le site dans son propre fil : l'arrêt (SIGTERM) n'a pas à attendre la fin d'une lecture.
    threading.Thread(target=bureau.boucle_flux, args=(arret,), daemon=True, name="igor-flux").start()
    # Ce PC, enceinte de la maison : ses propres fils, avec la même clé, qui ne quitte pas ce service.
    enceinte = EnceintePC(site, execution, log=_journal)
    if enceinte.lancer():
        bureau.partout.enceinte = enceinte
    try:
        arret.wait()
    finally:
        enceinte.fermer()
        for prise in les_prises:
            prise.fermer()
        bureau.fermer()
    return 0


def main(argv=None, creer_site=Site, dormir=time.sleep, sortie=print, monotone=time.monotonic, saisir=input, env=os.environ, uid=None,
         saisir_code=getpass.getpass) -> int:
    p = argparse.ArgumentParser(prog="igor-bureau", description="Igor sur le PC : le service de session et son appairage")
    sub = p.add_subparsers(dest="commande", required=True)
    a = sub.add_parser("appairer", help="appaire ce PC au site d'Igor avec le code donné dans Appareils")
    a.add_argument("--site", help="adresse du site d'Igor, sans https:// (demandée si absente)")
    a.add_argument("code", nargs="?", help="le code ; absent, il est demandé au clavier sans s'afficher")
    sub.add_parser("service", help="le service de session (lancé par systemd --user)")
    j = sub.add_parser("joindre", help="choisit des fichiers pour une conversation (lancé par la surcouche)")
    j.add_argument("jeton")
    sub.add_parser("version", help="affiche la version")
    args = p.parse_args(argv)
    if args.commande == "version":
        sortie(__version__)
        return 0
    if (os.geteuid() if uid is None else uid) == 0:
        sortie("Ne lancez pas igor-bureau en root : c'est un service de votre session, avec votre clé.")
        return 1
    if args.commande == "joindre":
        from .cli import demander_prise
        from .joints import choisir
        execution = config.dossier_execution(env)
        return choisir(args.jeton, execution, lambda r: list(demander_prise(str(execution / "prise"), r)))
    if args.commande == "appairer":
        return appairer(args, creer_site, dormir, sortie, monotone, saisir, env, saisir_code)
    return service(creer_site, sortie, env)


if __name__ == "__main__":
    sys.exit(main())

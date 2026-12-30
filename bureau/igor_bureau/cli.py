"""La commande `igor`, dans le terminal. Elle ne parle qu'à la prise locale du service, jamais au site :

    igor "une question pour Igor"     parler à Igor (la réponse s'écrit au fil de l'eau)
    igor etat                         ce que le service sait : lien avec Igor, présence, batterie, téléphone
    igor telephone                    où en est le téléphone (joignable, batterie, sonnerie, dernière position)
    igor telephone position           lui demander une position fraîche (25 s au plus)
    igor sonner                       le faire sonner, même en silencieux
    igor silence                      arrêter la sonnerie
    igor attente [non]                le faire sonner dès qu'il revient (24 h) ; « non » annule
    igor concentration [60|120|fin]   Igor garde ses messages : 1 h, 2 h, ou jusqu'à « fin » (12 h au plus)
    igor concentration etat           où en est la concentration
    igor musique [suivant|precedent]  met en pause ou reprend la musique, là où elle joue ; ou change de titre
"""
import json
import math
import os
import socket
import sys
import time

from .config import ErreurConfig, dossier_execution
from .texte import texte_net

DELAI_S = 130      # un tour d'Igor peut durer 100 s
USAGE = __doc__.split("\n\n", 1)[1].rstrip()

ERREURS = {
    "aucun_telephone": "Igor ne connaît pas de téléphone à votre nom.",
    "hors_ligne": "Impossible de joindre Igor (le site ne répond pas).",
    "refuse": "Igor ne reconnaît pas ce PC : il faut l'appairer (igor-bureau appairer <code>) ou le confirmer dans Appareils.",
    "pas_le_droit": "Ce PC n'a pas le droit de faire cela (le rôle de l'appareil ne le permet pas).",
    "trop_de_demandes": "Trop de demandes à la suite : attendez un peu.",
    "igor_indisponible": "Igor n'a pas pu répondre.",
    "requete_invalide": "La demande n'a pas été comprise.",
    "sans_musique": "Aucune musique ne joue dans la maison.",
    "occupe": "Le service d'Igor est occupé : réessayez dans un instant.",
}
SONNERIES = {"normal": "sonnerie normale", "vibreur": "en vibreur", "silencieux": "en silencieux"}


def analyser(args: list) -> dict | None:
    """Les arguments → la requête pour la prise ; None : le mode d'emploi. Une phrase reste une phrase."""
    args = [a for a in args if a.strip()]
    if not args or args[0] in ("-h", "--help"):
        return None
    if args[0] == "--":
        args = args[1:]
        return {"commande": "parler", "texte": " ".join(args)} if args else None
    if len(args) == 1 and args[0] in ("etat", "telephone", "sonner", "silence"):
        return {"commande": args[0]}
    if args == ["telephone", "position"]:
        return {"commande": "telephone", "position": True}
    if args[0] == "attente" and (len(args) == 1 or (len(args) == 2 and args[1] in ("oui", "non"))):
        return {"commande": "attente", "active": args[1:] != ["non"]}
    if args[0] == "musique" and (len(args) == 1 or (len(args) == 2 and args[1] in ("basculer", "suivant", "precedent"))):
        return {"commande": "musique_touche", "geste": args[1] if len(args) == 2 else "basculer"}
    if args[0] == "concentration" and len(args) <= 2:
        suite = args[1] if len(args) == 2 else None
        if suite is None:
            return {"commande": "concentration", "active": True}
        if suite in ("60", "120"):
            return {"commande": "concentration", "active": True, "duree": int(suite)}
        if suite == "fin":
            return {"commande": "concentration", "active": False}
        if suite == "etat":
            return {"commande": "concentration"}
    return {"commande": "parler", "texte": " ".join(args)}


def demander_prise(chemin: str, requete: dict):
    """Envoie la requête à la prise et rend ses lignes de réponse, une à une."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(DELAI_S)
        s.connect(chemin)
        s.sendall((json.dumps(requete, ensure_ascii=False) + "\n").encode())
        for ligne in s.makefile(encoding="utf-8"):
            try:
                objet = json.loads(ligne)
            except ValueError:
                continue
            if isinstance(objet, dict):
                yield objet


def _heure(ms) -> str:
    try:
        return time.strftime("%H:%M", time.localtime(ms / 1000))
    except (OverflowError, OSError, ValueError):
        return "une heure inconnue"


def _il_y_a(ms, maintenant_ms) -> str:
    s = max(0, int((maintenant_ms - ms) / 1000))
    if s < 90:
        return "à l'instant"
    if s < 5400:
        return f"il y a {round(s / 60)} min"
    if s < 172_800:
        return f"il y a {round(s / 3600)} h"
    return f"il y a {round(s / 86_400)} jours"


def _maj(texte: str) -> str:
    return texte[:1].upper() + texte[1:]


def _nombre(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and abs(v) < 1e15


def _dire_position(position, maintenant_ms) -> str:
    if not isinstance(position, dict) or not _nombre(position.get("lat")) or not _nombre(position.get("lon")):
        return "position inconnue"
    texte = f"position {position['lat']}, {position['lon']}"
    if _nombre(position.get("accuracy")):
        texte += f" (à {round(position['accuracy'])} m près)"
    if _nombre(position.get("at")):
        texte += f", {_il_y_a(position['at'], maintenant_ms)}"
    return texte


def _dire_batterie(niveau, en_charge) -> str | None:
    if not _nombre(niveau):
        return None
    return f"batterie {round(niveau)} %" + (", en charge" if en_charge is True else "")


def _dire_telephone(t: dict, maintenant_ms) -> list:
    lignes = ["Le téléphone est joignable." if t.get("joignable") is True else "Le téléphone est injoignable."]
    details = [d for d in (_dire_batterie(t.get("batterie"), t.get("enCharge")), SONNERIES.get(t.get("sonnerie"))) if d]
    if _nombre(t.get("vuA")):
        details.append(f"vu {_il_y_a(t['vuA'], maintenant_ms)}")
    if details:
        lignes.append(_maj(", ".join(details)) + ".")
    lignes.append(_maj(_dire_position(t.get("position"), maintenant_ms)) + ".")
    if t.get("sonne") is True:
        lignes.append("Il sonne en ce moment (« igor silence » l'arrête).")
    if t.get("attente") is True:
        lignes.append("Il sonnera dès qu'il revient (« igor attente non » annule).")
    return lignes


def _dire_concentration(c: dict) -> str:
    if not c.get("active"):
        return "Concentration terminée : Igor vous donne ses messages."
    if _nombre(c.get("jusqua")):
        return f"Concentration jusqu'à {_heure(c['jusqua'])} : Igor garde ses messages (sauf alarme et sécurité)."
    return "Concentration jusqu'à l'arrêt (« igor concentration fin ») : Igor garde ses messages (sauf alarme et sécurité)."


def _dire_etat(e: dict) -> list:
    lignes = [str(e.get("ligne") or "Igor est connecté")]
    presence = {"actif": "session ouverte", "verrouille": "écran verrouillé", "veille": "en veille"}.get(e.get("presence"), "présence inconnue")
    lignes.append(f"Ce PC : {presence}, {'à la maison' if e.get('maison') else 'hors de la maison'}" + (", en visio" if e.get("visio") else "") + ".")
    if e.get("horsTunnel") is True:
        lignes.append("HORS TUNNEL : le coupe-circuit est en pause, tout sort à découvert (« igor-tunnel reprise » pour reprendre).")
    batterie = _dire_batterie(e.get("batterie"), e.get("enCharge"))
    if batterie:
        lignes.append(_maj(batterie) + ".")
    m = e.get("machine")
    if isinstance(m, dict):
        details = []
        if _nombre(m.get("disqueLibre")):
            details.append(f"{round(m['disqueLibre'] / 1e9)} Go libres")
        g = m.get("generation")
        if isinstance(g, dict) and _nombre(g.get("numero")):
            version = f"version {round(g['numero'])} du système"
            if _nombre(g.get("date")) and _nombre(e.get("maj")):
                version += f" ({_il_y_a(g['date'], e['maj'])})"
            if _nombre(m.get("generations")):
                version += f", {round(m['generations'])} gardée" + ("s" if m["generations"] > 1 else "")
            details.append(version)
        if details:
            lignes.append("Machine : " + ", ".join(details) + ".")
    j = e.get("miseAJour")
    if isinstance(j, dict) and _nombre(j.get("depuis")):
        jours = max(0, int((time.time() * 1000 - j["depuis"]) // 86_400_000))
        depuis = "" if jours == 0 else " depuis 1 jour" if jours == 1 else f" depuis {jours} jours"
        lignes.append(f"Des mises à jour sont disponibles{depuis} (« igor-maj » dans un terminal pour les voir, puis les installer).")
    elif isinstance(j, dict) and _nombre(j.get("verifie")) and _nombre(j.get("nonSuivies")) and j["nonSuivies"] > 0:
        lignes.append(f"Mises à jour : rien de nouveau pour les entrées suivies, mais {round(j['nonSuivies'])} entrée(s) du verrou non vérifiée(s).")
    elif isinstance(j, dict) and _nombre(j.get("verifie")):
        lignes.append("Système à jour au dernier relevé (« igor-maj --verifier » pour vérifier maintenant).")
    t = e.get("telephone")
    if isinstance(t, dict):
        details = [d for d in ("joignable" if t.get("joignable") else "injoignable", _dire_batterie(t.get("batterie"), t.get("enCharge")), SONNERIES.get(t.get("sonnerie"))) if d]
        lignes.append("Téléphone : " + ", ".join(details) + ".")
    return [l for l in lignes if l]


def main(argv=None, env=os.environ, sortie=print, demander=demander_prise, ecrire=None) -> int:
    """`sortie(ligne)` écrit une ligne ; `ecrire(morceau)` écrit sans retour à la ligne (la réponse au fil de l'eau)."""
    if ecrire is None:
        def ecrire(morceau):
            sys.stdout.write(morceau)
            sys.stdout.flush()
    # Tout ce qui s'écrit dans le terminal passe par le nettoyage (texte.py) : une réponse d'Igor, donc du texte venu
    # du réseau, ne peut porter ni séquence d'échappement (OSC 52 compris) ni marque de direction.
    sortie_brute, ecrire_brut = sortie, ecrire

    def sortie(ligne):
        sortie_brute(texte_net(ligne))

    def ecrire(morceau):
        ecrire_brut(texte_net(morceau))

    requete = analyser(list(sys.argv[1:] if argv is None else argv))
    if requete is None:
        sortie(USAGE)
        return 2
    try:
        chemin = str(dossier_execution(env) / "prise")
    except ErreurConfig as e:
        sortie(str(e))
        return 1
    derniere, morceaux = None, 0
    try:
        for objet in demander(chemin, requete):
            if "ok" in objet:
                derniere = objet
                break
            if requete["commande"] == "parler" and isinstance(objet.get("texte"), str):
                ecrire(objet["texte"])
                morceaux += 1
    except (FileNotFoundError, ConnectionRefusedError):
        sortie("Le service d'Igor ne tourne pas. Pour le lancer : systemctl --user start igor-bureau")
        return 1
    except OSError:
        if morceaux:
            ecrire("\n")
        sortie("La liaison avec le service d'Igor a été coupée.")
        return 1
    if morceaux and (derniere is None or derniere.get("ok") is not True or requete["commande"] != "parler"):
        ecrire("\n")
    if derniere is None:
        sortie("Le service d'Igor n'a pas répondu jusqu'au bout.")
        return 1
    if derniere.get("ok") is not True:
        sortie(ERREURS.get(derniere.get("erreur"), "Une erreur est survenue dans le service d'Igor (voir : journalctl --user -u igor-bureau)."))
        return 1
    commande = requete["commande"]
    maintenant_ms = int(time.time() * 1000)
    if commande == "parler":
        ecrire("\n" if morceaux else str(derniere.get("reponse") or "") + "\n")
    elif commande == "etat":
        for ligne in _dire_etat(derniere.get("etat") or {}):
            sortie(ligne)
    elif commande == "telephone" and "position" in requete:
        p = derniere.get("position") or {}
        etat = {"fraiche": "Position fraîche", "ancienne": "Le téléphone n'a pas donné de position fraîche ; la dernière connue", "hors_ligne": "Le téléphone est injoignable ; la dernière connue"}.get(p.get("etat"), "Position")
        sortie(f"{etat} : {_dire_position(p.get('position'), maintenant_ms)}.")
    elif commande == "telephone":
        for ligne in _dire_telephone(derniere.get("telephone") or {}, maintenant_ms):
            sortie(ligne)
    elif commande == "sonner":
        if derniere.get("etat") != "sonne":
            sortie("Le téléphone est injoignable : il ne sonne pas. « igor attente » le fera sonner dès qu'il revient.")
            return 1
        sortie("Le téléphone sonne. « igor silence » l'arrête.")
    elif commande == "silence":
        sortie("La sonnerie est arrêtée.")
    elif commande == "attente":
        sortie("Le téléphone sonnera dès qu'il revient (pendant 24 h)." if derniere.get("attente") else "Le téléphone ne sonnera pas à son retour.")
    elif commande == "concentration":
        sortie(_dire_concentration(derniere.get("concentration") or {}))
    return 0


if __name__ == "__main__":
    sys.exit(main())

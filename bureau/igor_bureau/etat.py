"""L'état du bureau : ce qui part au site (contrat du lot 1) et le fichier que lisent la barre et hyprlock.

Le fichier d'état (`$XDG_RUNTIME_DIR/igor/etat.json`, 600, écrit entier puis renommé) ne contient rien de privé :
ni position, ni nom de réseau, ni pièce, ni texte de notification. Sa forme (version 1) :

    {"version": 1,
     "maj": 1700000000000,                    heure de l'écriture, en ms (heure du site)
     "site": "relie" | "hors_ligne" | "refuse",
     "presence": "actif" | "verrouille" | "veille" | null,
     "maison": true | false,
     "batterie": 0..100 | null, "enCharge": true | false | null,
     "visio": true | false | null,
     "concentration": {"active": bool, "jusqua": ms | null},
     "telephone": {"joignable": bool, "batterie": 0..100 | null, "enCharge": bool | null,
                   "sonnerie": "normal" | "vibreur" | "silencieux" | null, "vuA": ms | null,
                   "sonne": bool, "attente": bool} | null,
     "machine": {"disqueLibre": octets | null, "disqueTotal": octets | null,
                 "generation": {"numero": n, "date": ms | null} | null,     la version du système en service (NixOS)
                 "generations": n | null} | null,                           le nombre de versions gardées
     "horsTunnel": true | false,              la pause du coupe-circuit (« igor-tunnel pause »), LUE dans /run
     "miseAJour": {"verifie": ms | null,      le relevé quotidien des mises à jour (« igor-maj »), LU dans /var/lib :
                   "depuis": ms | null,       quand des mises à jour ont été vues pour la première fois (null : à jour)
                   "entrees": ["igor", …],    les entrées du verrou qui ont avancé
                   "nonSuivies": n} | null,   celles qu'on n'a pas su vérifier (n > 0 : on ne dit pas « à jour ») ; null : pas de relevé
     "ligne": "Igor est hors ligne"}          une ligne toute faite pour l'écran verrouillé
"""
import hashlib
import json
import math
import os
import re
import stat
import time
from pathlib import Path

from .capteurs import Releve
from .config import Reglages, ecrire_prive, preparer_dossier

VERSION = 1
SONNERIES = ("normal", "vibreur", "silencieux")
HEURE_MAX = 4_102_444_800_000     # 1er janvier 2100, en ms : au-delà, une heure venue du réseau est aberrante
ETATS_POSITION = ("fraiche", "ancienne", "hors_ligne")
LIENS = {"relie": "", "hors_ligne": "Igor est hors ligne", "refuse": "Ordinateur non appairé"}      # (relié : rien à dire)


def a_la_maison(releve: Releve, reglages: Reglages) -> bool:
    """« À la maison » se décide par le Wi-Fi (avec le VPN permanent, le réseau ne dit rien)."""
    return releve.wifi is not None and releve.wifi in reglages.wifi_maison


def corps_etat(releve: Releve, reglages: Reglages, sans_machine: bool = False) -> dict | None:
    """Le corps de `POST /site/app/bureau/etat`, ou None si la présence est inconnue (rien ne part : l'état se
    périme côté site, ce qui est la vérité). Hors de la maison : la présence et la batterie, rien d'autre."""
    if releve.presence is None:
        return None
    maison = a_la_maison(releve, reglages)
    corps = {"presence": releve.presence, "maison": maison}
    if releve.batterie is not None:
        corps["batterie"] = releve.batterie.niveau
        corps["enCharge"] = releve.batterie.en_charge
    # `visio` est obligatoire dans le schéma : inconnu ou hors de la maison, il vaut faux.
    corps["visio"] = bool(releve.visio) if maison else False
    if not maison:
        return corps
    if reglages.piece:
        corps["piece"] = reglages.piece
    m = releve.machine
    if m is not None and not sans_machine and m.disque_libre is not None and m.disque_total is not None:
        # Le schéma du site (strict) attend ces quatre champs. Sous NixOS il n'y a ni « mises à jour en attente »
        # ni instantané : ils partent nuls. La version du système, elle, reste sur le PC (fichier d'état).
        corps["machine"] = {"disqueLibre": m.disque_libre, "disqueTotal": m.disque_total, "majs": None, "instantane": None}
    return corps


def _nombre(v, maxi=HEURE_MAX):
    """Un entier positif borné, ou None : ni booléen, ni infini, ni « pas un nombre » (le JSON de Python les lit)."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 or v > maxi:
        return None
    return int(v)


def _reel(v, mini: float, maxi: float):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not mini <= v <= maxi:
        return None
    return v


def position_propre(p) -> dict | None:
    """Une position rendue par le site : quatre nombres, rien d'autre (aucun texte ne passe)."""
    if not isinstance(p, dict):
        return None
    lat, lon = _reel(p.get("lat"), -90, 90), _reel(p.get("lon"), -180, 180)
    if lat is None or lon is None:
        return None
    return {"lat": lat, "lon": lon, "accuracy": _reel(p.get("accuracy"), 0, 1e7), "at": _nombre(p.get("at"))}


def reponse_position_propre(r) -> dict:
    """La réponse à « position fraîche », réduite à ce qu'elle doit contenir."""
    r = r if isinstance(r, dict) else {}
    return {"etat": r.get("etat") if r.get("etat") in ETATS_POSITION else None, "position": position_propre(r.get("position"))}


def telephone_propre(tel) -> dict | None:
    """Du téléphone, seulement ce que la barre peut montrer : jamais la position, jamais un champ inconnu."""
    if not isinstance(tel, dict):
        return None
    return {
        "joignable": tel.get("joignable") is True,
        "batterie": _nombre(tel.get("batterie"), 100),
        "enCharge": tel.get("enCharge") if isinstance(tel.get("enCharge"), bool) else None,
        "sonnerie": tel.get("sonnerie") if tel.get("sonnerie") in SONNERIES else None,
        "vuA": _nombre(tel.get("vuA")),
        "sonne": tel.get("sonne") is True,
        "attente": tel.get("attente") is True,
    }


def concentration_propre(valeur) -> dict:
    """`{active, jusqua}` de forme sûre ; toute autre forme : pas de concentration."""
    if not isinstance(valeur, dict) or valeur.get("active") is not True:
        return {"active": False, "jusqua": None}
    return {"active": True, "jusqua": _nombre(valeur.get("jusqua")) or None}


def _heure(ms: int) -> str:
    try:
        return time.strftime("%H:%M", time.localtime(ms / 1000))
    except (OverflowError, OSError, ValueError, TypeError):
        return ""


def ligne(lien: str, concentration: dict, heure=_heure) -> str:
    """La ligne de l'écran verrouillé : ce qui ne va pas avec Igor, et la concentration. "" : tout va bien."""
    texte = LIENS.get(lien, LIENS["hors_ligne"])
    concentration = concentration_propre(concentration)
    if concentration["active"]:
        texte += (" · " if texte else "") + "Concentration"
        dite = heure(concentration["jusqua"]) if concentration["jusqua"] else ""
        if dite:
            texte += f" jusqu'à {dite}"
    return texte


def machine_propre(m) -> dict | None:
    """La machine telle que l'écrit le fichier d'état. `majs` (mises à jour en attente, d'avant NixOS) n'y est plus."""
    if m is None:
        return None
    g = m.generation
    return {"disqueLibre": m.disque_libre, "disqueTotal": m.disque_total,
            "generation": {"numero": g.numero, "date": g.date} if g else None, "generations": m.generations}


# La pause du coupe-circuit : un fichier que le système écrit (unité root « igor-tunnel-pause ») et que ce service ne
# fait que lire. Il ne peut ni la lancer ni l'arrêter : ni commande de prise, ni ordre du site (tests/test_tunnel.py).
CHEMIN_PAUSE_TUNNEL = "/run/igor-tunnel/pause"


def hors_tunnel(chemin=CHEMIN_PAUSE_TUNNEL) -> bool:
    """Vrai si le coupe-circuit est en pause (un vrai fichier est là ; ni lien, ni dossier)."""
    try:
        return stat.S_ISREG(os.lstat(chemin).st_mode)
    except OSError:
        return False


# Le relevé des mises à jour : un fichier que le système écrit une fois par jour (unité « igor-maj-verification », sous
# un compte à elle) et que ce service ne fait que lire. Il ne peut ni vérifier ni mettre à jour : ni commande de prise,
# ni ordre du site (tests/test_maj.py). Rien de ce relevé ne part au site.
CHEMIN_MISE_A_JOUR = "/var/lib/igor-maj/etat.json"
CHEMIN_VERROU = "/etc/nixos/flake.lock"       # seulement lu, pour savoir si le relevé parle encore du même verrou
_NOM_ENTREE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9._-]{0,39}")
SECONDES_MAX = HEURE_MAX // 1000


def _lire_borne(chemin, maxi: int) -> bytes | None:
    """Le contenu d'un vrai fichier (ni lien, ni tube, ni dossier), `maxi` octets au plus ; None sinon. Le fichier est
    ouvert sans suivre un lien ni attendre un tube, puis c'est ce qui est ouvert qui est examiné (pas de course)."""
    try:
        fd = os.open(chemin, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    except OSError:
        return None
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            return None
        brut = os.read(fd, maxi + 1)
        return brut if len(brut) <= maxi else None
    except OSError:
        return None
    finally:
        os.close(fd)


def lire_mise_a_jour(chemin=CHEMIN_MISE_A_JOUR, verrou=CHEMIN_VERROU) -> dict | None:
    """Le relevé, réduit à deux heures (en ms), une courte liste de noms simples et un compte ; None s'il n'y en a pas.
    Si le verrou a changé depuis le relevé (une mise à jour faite entre-temps), ce qu'il annonçait ne vaut plus :
    le relevé est rendu « pas encore vérifié », jamais « des mises à jour » ni « à jour »."""
    brut = _lire_borne(chemin, 8192)
    try:
        e = json.loads(brut) if brut is not None else None
    except ValueError:
        return None
    if not isinstance(e, dict) or e.get("version") != 1 or isinstance(e.get("version"), bool):
        return None
    marque = e.get("verrou")
    if isinstance(marque, str) and re.fullmatch(r"[0-9a-f]{64}", marque):
        actuel = _lire_borne(verrou, 4_000_000)
        if actuel is not None and hashlib.sha256(actuel).hexdigest() != marque:
            return {"verifie": None, "depuis": None, "entrees": [], "nonSuivies": 0}
    liste = e.get("entrees") if isinstance(e.get("entrees"), list) else []
    entrees = [n for n in liste if isinstance(n, str) and _NOM_ENTREE.fullmatch(n)][:9]
    verifie, depuis = _nombre(e.get("verifie"), SECONDES_MAX), _nombre(e.get("depuis"), SECONDES_MAX)
    # « depuis » vaut dès qu'une entrée est annoncée, même si son nom n'a pas la forme attendue (il n'est alors pas montré).
    return {"verifie": verifie * 1000 if verifie else None, "depuis": depuis * 1000 if depuis and liste else None, "entrees": entrees,
            "nonSuivies": _nombre(e.get("nonSuivies"), 99) or 0}


def contenu_fichier(releve: Releve, reglages: Reglages, lien: str, concentration: dict, telephone, maintenant_ms: int, hors_tunnel: bool = False, mise_a_jour: dict | None = None, ouvrir: dict | None = None, geste: dict | None = None) -> dict:
    return {
        "version": VERSION,
        "maj": maintenant_ms,
        "site": lien if lien in LIENS else "hors_ligne",
        "presence": releve.presence,
        "maison": a_la_maison(releve, reglages),
        "batterie": releve.batterie.niveau if releve.batterie else None,
        "enCharge": releve.batterie.en_charge if releve.batterie else None,
        "visio": releve.visio,
        "concentration": concentration_propre(concentration),
        "telephone": telephone_propre(telephone),
        "machine": machine_propre(releve.machine),
        "horsTunnel": hors_tunnel is True,
        "miseAJour": mise_a_jour if isinstance(mise_a_jour, dict) else None,
        "ouvrir": ouvrir,      # {page, a} : la fenêtre d'Igor demandée par l'autre, que la surcouche ouvre une fois ; {page: "terminal", nom, a} : le terminal d'une machine
        "geste": geste,        # {genre, jeton, a} : ce que la surcouche fait pour une fenêtre (gestes.py), une fois
        "ligne": ligne(lien, concentration_propre(concentration)),
    }


class FichierEtat:
    def __init__(self, chemin):
        self.chemin = Path(chemin)

    def ecrire(self, contenu: dict) -> None:
        preparer_dossier(self.chemin.parent)
        ecrire_prive(self.chemin, (json.dumps(contenu, ensure_ascii=False, separators=(",", ":")) + "\n").encode())

    def effacer(self) -> None:
        try:
            os.unlink(self.chemin)
        except OSError:
            pass

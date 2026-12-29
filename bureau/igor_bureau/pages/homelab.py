"""La page « Homelab » : les machines, le réseau et le DNS de la maison, et leurs commandes.

Le site rend un modèle sans aucun identifiant de Home Assistant : une commande est une référence opaque (`c_…`).
Ce qui coupe quelque chose (arrêter, redémarrer, le pare-feu, le tunnel) revient d'abord avec une question du site ;
c'est le SERVICE qui la pose, dans sa propre fenêtre, hors de la cloison (`Pages.confirmer`), puis refait l'appel avec
le jeton. Ni la question, ni le jeton ne passent par la page."""
import re

from .commun import Refus, arguments, booleen, dans, elements, ligne, moment, motif, naturel, nombre, nul_ou, objet, parmi, texte

BASE = "/site/app/bureau/homelab"
REF = re.compile(r"\Ac_[0-9a-f]{12}\Z")
ELEMENT = re.compile(r"\A[hra]_[a-z0-9]{6,16}\Z")
TYPES = ("vm", "ct", "hote", "reseau", "appareil")
ETATS = ("on", "off", "alerte", "absent", "inconnu")
SOURCES = ("ok", "injoignable", "absente")
MAXI = 1024 * 1024


def _id(v, forme=ELEMENT):
    return v if isinstance(v, str) and forme.match(v) is not None else None


def _pct(v):
    return nombre(v, 0, 100)


def _action(x):
    if not isinstance(x, dict) or _id(x.get("ref"), REF) is None or not ligne(x.get("nom"), 60):
        return None
    return {"ref": x["ref"], "nom": ligne(x["nom"], 60), "genre": dans(x.get("genre"), ("bouton", "bascule"), "bouton"),
            "actif": x["actif"] if isinstance(x.get("actif"), bool) else None, "coupe": x.get("coupe") is True}


def _info(x):
    if not isinstance(x, dict) or not ligne(x.get("nom"), 60) or not ligne(x.get("valeur"), 60):
        return None
    return {"nom": ligne(x["nom"], 60), "valeur": ligne(x["valeur"], 60)}


def _element(x):
    if not isinstance(x, dict) or _id(x.get("id")) is None or not ligne(x.get("nom"), 60):
        return None
    wifi, vpn = objet(x.get("wifi")), objet(x.get("vpn"))
    return {"id": x["id"], "nom": ligne(x["nom"], 60), "type": dans(x.get("type"), TYPES, "appareil"), "etat": dans(x.get("etat"), ETATS, "inconnu"),
            "zone": ligne(x.get("zone"), 40) or None, "hote": _id(x.get("hote")), "cpu": _pct(x.get("cpu")), "memoire": _pct(x.get("memoire")), "lxc": x.get("lxc") is True,
            "adresse": ligne(x.get("adresse"), 45), "mac": ligne(x.get("mac"), 17), "fabricant": ligne(x.get("fabricant"), 60),
            "wifi": {"nom": ligne(wifi.get("nom"), 40), "signal": nombre(wifi.get("signal"), -120, 0)} if wifi else None,
            "vpn": {"enligne": vpn.get("enLigne") is True} if vpn else None,
            "infos": elements(x.get("infos"), _info, 12), "actions": elements(x.get("actions"), _action, 16), "dormantes": naturel(x.get("dormantes"), 20)}


def _zone(x):
    if not isinstance(x, dict) or not ligne(x.get("id"), 40) or not ligne(x.get("nom"), 40):
        return None
    return {"id": ligne(x["id"], 40), "nom": ligne(x["nom"], 40), "numero": ligne(x.get("numero"), 6), "passerelle": ligne(x.get("passerelle"), 45), "distant": x.get("distant") is True}


def _voir(x):
    if not isinstance(x, dict) or not ligne(x.get("titre"), 120):
        return None
    return {"id": _id(x.get("id")), "titre": ligne(x["titre"], 120), "detail": ligne(x.get("detail"), 80), "valeur": ligne(x.get("valeur"), 12)}


def _reglage(x):
    if not isinstance(x, dict) or _id(x.get("ref"), REF) is None or not ligne(x.get("nom"), 80):
        return None
    return {"ref": x["ref"], "nom": ligne(x["nom"], 80), "groupe": dans(x.get("groupe"), ("Règles", "Redirections", "Services", "Autres réglages"), "Autres réglages"), "actif": x.get("actif") is True}


def _relever(p, chemin="", question=None):
    """Une lecture de la page. Elle ne vise jamais un élément précis : un 404, c'est un cœur d'Igor d'avant la 0.126.0."""
    try:
        return p.site("GET", BASE + chemin, question=question, maxi=MAXI)
    except Refus as e:
        if e.statut != 404:
            raise
        raise Refus("coeur_ancien", 404) from None


def _lire(p, requete, ecrire):
    arguments(requete)
    r = _relever(p)
    sources, t = objet(r.get("sources")), r.get("tunnel")
    tunnel = {"ref": t["ref"], "nom": ligne(t.get("nom"), 60) or "Relancer le tunnel", "encours": t.get("encours") is True, "quand": moment(t.get("quand"))} \
        if isinstance(t, dict) and _id(t.get("ref"), REF) else None
    return {"ok": True, "sources": {nom: dans(sources.get(nom), SOURCES, "absente") for nom in ("reseau", "proxmox", "docker")},
            "bloques": nombre(objet(r.get("resume")).get("bloques"), 0, 1e9), "aVoir": elements(r.get("aVoir"), _voir, 30),
            "zones": elements(r.get("zones"), _zone, 40), "elements": elements(r.get("elements"), _element, 400), "tunnel": tunnel, "parefeu": elements(r.get("parefeu"), _reglage, 400)}


def _mots(v, maxi, taille):
    return elements(v, lambda x: ligne(x, taille) or None, maxi)


def _bavard(x):
    return {"nom": ligne(x.get("nom"), 60), "octets": nombre(x.get("octets"), 0, 1e18) or 0, "vers": _mots(x.get("vers"), 3, 60)} if isinstance(x, dict) and ligne(x.get("nom"), 60) else None


def _echange(x):
    if not isinstance(x, dict) or not ligne(x.get("de"), 60) or not ligne(x.get("vers"), 60):
        return None
    return {"de": ligne(x["de"], 60), "vers": ligne(x["vers"], 60), "internet": x.get("internet") is True, "octets": nombre(x.get("octets"), 0, 1e18) or 0, "ports": _mots(x.get("ports"), 6, 60)}


def _refus(x):
    if not isinstance(x, dict) or not ligne(x.get("de"), 60) or not ligne(x.get("vers"), 60):
        return None
    return {"de": ligne(x["de"], 60), "vers": ligne(x["vers"], 60), "fois": naturel(x.get("fois")), "ports": _mots(x.get("ports"), 6, 60), "regles": _mots(x.get("regles"), 3, 60)}


def _regle(x):
    if not isinstance(x, dict) or not ligne(x.get("nom"), 100):
        return None
    return {"nom": ligne(x["nom"], 100), "active": x.get("active") is True, "action": ligne(x.get("action"), 12), "interface": ligne(x.get("interface"), 60),
            "de": ligne(x.get("de"), 60), "vers": ligne(x.get("vers"), 60), "port": ligne(x.get("port"), 40), "protocole": ligne(x.get("protocole"), 20)}


def _reseau(p, requete, ecrire):
    arguments(requete)
    r = _relever(p, "/reseau")
    return {"ok": True, "etat": dans(r.get("etat"), SOURCES, "absente"), "bavards": elements(r.get("bavards"), _bavard, 30), "echanges": elements(r.get("echanges"), _echange, 150),
            "refuses": elements(r.get("refuses"), _refus, 150), "regles": elements(r.get("regles"), _regle, 300), "notes": _mots(r.get("notes"), 6, 200)}


def _requete(x):
    if not isinstance(x, dict) or not ligne(x.get("domaine"), 120):
        return None
    return {"a": moment(x.get("a")), "client": ligne(x.get("client"), 60), "domaine": ligne(x["domaine"], 120), "type": ligne(x.get("type"), 10), "etat": dans(x.get("etat"), ("bloquee", "reecrite", "permise"), "permise"),
            "regle": ligne(x.get("regle"), 120), "reponse": ligne(x.get("reponse"), 120), "cache": x.get("cache") is True, "ms": nombre(x.get("ms"), 0, 1e6)}


def _compte(x):
    return {"nom": ligne(x.get("nom"), 120), "total": naturel(x.get("total")), "bloquees": naturel(x.get("bloquees"))} if isinstance(x, dict) and ligne(x.get("nom"), 120) else None


def _dns(p, requete, ecrire):
    a = arguments(requete, q=texte(100, 0), bloquees=booleen)
    question = {**({"q": a["q"]} if a.get("q") else {}), **({"bloquees": "1"} if a.get("bloquees") else {})}
    r = _relever(p, "/dns", question or None)
    s = r.get("resume")
    resume = {"total": naturel(s.get("total")), "bloquees": naturel(s.get("bloquees")), "cache": naturel(s.get("cache")), "depuis": moment(s.get("depuis")),
              "clients": elements(s.get("clients"), _compte, 20), "domaines": elements(s.get("domaines"), _compte, 20)} if isinstance(s, dict) else None
    return {"ok": True, "etat": dans(r.get("etat"), ("ok", "injoignable"), "injoignable"), "requetes": elements(r.get("requetes"), _requete, 200), "resume": resume}


def _agir(p, requete, ecrire):
    a = arguments(requete, ref=motif(REF), sens=parmi("on", "off"))
    if "ref" not in a:
        raise ValueError("ref")
    p.site_confirme(BASE + "/action", a)
    return {"ok": True}


def _activer(p, requete, ecrire):
    a = arguments(requete, id=motif(ELEMENT))
    if "id" not in a:
        raise ValueError("id")
    return {"ok": True, "activees": naturel(p.site_confirme(BASE + "/activer", a).get("activees"), 20)}


def _corriger(p, requete, ecrire):
    a = arguments(requete, id=motif(ELEMENT), nom=texte(40, 0), type=parmi(*TYPES), zone=nul_ou(texte(40)), retire=booleen)
    if "id" not in a or len(a) < 2:
        raise ValueError("id")
    p.site("POST", BASE + "/corriger", a)
    return {"ok": True}


COMMANDES = {"homelab": _lire, "homelab_reseau": _reseau, "homelab_dns": _dns, "homelab_agir": _agir, "homelab_activer": _activer, "homelab_corriger": _corriger}

"""La page « Homelab » : les machines, le réseau et le DNS de la maison, et leurs commandes.

Le site rend un modèle sans aucun identifiant de Home Assistant : une commande est une référence opaque (`c_…`).
Ce qui coupe quelque chose (arrêter, redémarrer, le pare-feu, le tunnel) revient d'abord avec une question du site ;
c'est le SERVICE qui la pose, dans sa propre fenêtre, hors de la cloison (`Pages.confirmer`), puis refait l'appel avec
le jeton. Ni la question, ni le jeton ne passent par la page.

Un cœur d'Igor d'avant la 0.129.0 ne rend ni conteneurs, ni stockages, ni réglages du DNS : ils valent None (inconnus),
jamais une liste vide qui se lirait « aucun »."""
import re

from .commun import Refus, arguments, booleen, dans, elements, entier, ligne, liste, moment, motif, naturel, nombre, nul_ou, objet, parmi, texte

BASE = "/site/app/bureau/homelab"
REF = re.compile(r"\Ac_[0-9a-f]{12}\Z")
ELEMENT = re.compile(r"\A[hra]_[a-z0-9]{6,16}\Z")
SORTIE = re.compile(r"\Ag_[a-z0-9]{6,16}\Z")
TYPES = ("vm", "ct", "hote", "reseau", "appareil")
ETATS = ("on", "off", "alerte", "absent", "inconnu")
SOURCES = ("ok", "injoignable", "absente")
MAXI = 1024 * 1024
DOMAINE = re.compile(r"\A(?=.{3,253}\Z)[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)+\Z")
PARTS_MAX = 40                      # les parts du stockage ; au-delà, « Autres »
MAJ_MAX, MAJ_DELAI_S = 60, 540      # un instantané, puis chaque conteneur : le site répond quand tout est fait


def _id(v, forme=ELEMENT):
    return v if isinstance(v, str) and forme.match(v) is not None else None


def _ids(v, maxi):
    return elements(v, _id, maxi)


def _pct(v):
    return nombre(v, 0, 100)


def _octets(v):
    return nombre(v, 0, 1e18)


def _bool(v):
    return v if isinstance(v, bool) else None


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
            "infos": elements(x.get("infos"), _info, 12), "actions": elements(x.get("actions"), _action, 16), "dormantes": naturel(x.get("dormantes"), 20),
            **_sans_vide(systeme=ligne(x.get("systeme"), 60) or None, memoireTotale=_octets(x.get("memoireTotale")), debit=_debit(x.get("debit")), depuis=moment(x.get("depuis")), vers=ligne(x.get("vers"), 60) or None)}


def _zone(x):
    if not isinstance(x, dict) or not ligne(x.get("id"), 40) or not ligne(x.get("nom"), 40):
        return None
    return {"id": ligne(x["id"], 40), "nom": ligne(x["nom"], 40), "numero": ligne(x.get("numero"), 6), "passerelle": ligne(x.get("passerelle"), 45), "distant": x.get("distant") is True,
            **_sans_vide(debit=_debit(x.get("debit")), coupe=_bool(x.get("coupe")), ref=_id(x.get("ref"), REF), appareils=naturel(x["appareils"], 10000) if nombre(x.get("appareils"), 0, 10000) is not None else None)}


def _voir(x):
    if not isinstance(x, dict) or not ligne(x.get("titre"), 120):
        return None
    return {"id": _id(x.get("id")), "titre": ligne(x["titre"], 120), "detail": ligne(x.get("detail"), 160), "valeur": ligne(x.get("valeur"), 12),
            "genre": dans(x.get("genre"), ("machine", "conteneur", "maj", "appareil", "routeur")), "ids": _ids(x.get("ids"), MAJ_MAX)}


def _reglage(x):
    if not isinstance(x, dict) or _id(x.get("ref"), REF) is None or not ligne(x.get("nom"), 80):
        return None
    return {"ref": x["ref"], "nom": ligne(x["nom"], 80), "groupe": dans(x.get("groupe"), ("Règles", "Redirections", "Services", "Autres réglages"), "Autres réglages"), "actif": x.get("actif") is True}


def _sans_vide(**champs):
    """Le schéma du réseau : une valeur que personne ne donne y est absente (toile-reseau-blocs.js le lit ainsi)."""
    return {cle: v for cle, v in champs.items() if v is not None}


def _debit(x):
    if not isinstance(x, dict):
        return None
    recu, envoye = nombre(x.get("recu"), 0, 1e6), nombre(x.get("envoye"), 0, 1e6)
    return {"recu": recu, "envoye": envoye} if recu is not None and envoye is not None else None


def _sortie(x):
    if not isinstance(x, dict) or not ligne(x.get("nom"), 40):
        return None
    return _sans_vide(nom=ligne(x["nom"], 40), etat=dans(x.get("etat"), ("on", "lent", "off", "inconnu"), "inconnu"), active=x.get("active") is True,
                      debit=_debit(x.get("debit")), delai=nombre(x.get("delai"), 0, 1e5), perte=_pct(x.get("perte")))


def _reseau_du_schema(x):
    if not isinstance(x, dict) or not ligne(x.get("id"), 40) or not ligne(x.get("nom"), 40):
        return None
    return _sans_vide(id=ligne(x["id"], 40), nom=ligne(x["nom"], 40), appareils=naturel(x.get("appareils"), 10000), debit=_debit(x.get("debit")))


def _en_cours(x):
    debit = nombre(x.get("debit"), 0, 1e6) if isinstance(x, dict) else None
    if debit is None or not ligne(x.get("de"), 60) or not ligne(x.get("vers"), 60):
        return None
    return _sans_vide(de=ligne(x["de"], 60), vers=ligne(x["vers"], 60), sous=ligne(x.get("sous"), 60) or None, internet=x.get("internet") is True, debit=debit)


def _equipement(x):
    if not isinstance(x, dict) or _id(x.get("id")) is None or not ligne(x.get("nom"), 60):
        return None
    return {"id": x["id"], "nom": ligne(x["nom"], 60), "etat": dans(x.get("etat"), ETATS, "inconnu")}


def _serveur(x):
    base = _equipement(x)
    return _sans_vide(**base, cpu=_pct(x.get("cpu")), machines=naturel(x.get("machines"), 1000), aVoir=naturel(x.get("aVoir"), 1000)) if base else None


def _schema(x):
    if not isinstance(x, dict):
        return None
    internet, routeur, wifi = objet(x.get("internet")), x.get("routeur"), x.get("wifi")
    return _sans_vide(
        internet=_sans_vide(**{nom: _sortie(internet.get(nom)) for nom in ("fibre", "mobile", "tunnel")}),
        routeur=_sans_vide(nom=ligne(routeur.get("nom"), 40) or "OPNsense", debit=_debit(routeur.get("debit")), refus=nombre(routeur.get("refus"), 0, 1e9),
                           cpu=_pct(routeur.get("cpu")), memoire=_pct(routeur.get("memoire"))) if isinstance(routeur, dict) else None,
        equipements=elements(x.get("equipements"), _equipement, 12), wifi={"n": naturel(wifi.get("n"), 10000)} if isinstance(wifi, dict) else None,
        serveur=_serveur(x.get("serveur")), serveurs=_liste_ou_rien(x.get("serveurs"), _serveur, 6),
        reseaux=elements(x.get("reseaux"), _reseau_du_schema, 40), echanges=elements(x.get("echanges"), _en_cours, 40))


def _conteneur(x):
    if not isinstance(x, dict) or _id(x.get("id")) is None or not ligne(x.get("nom"), 60):
        return None
    return {"id": x["id"], "nom": ligne(x["nom"], 60), "hote": _id(x.get("hote")), "pile": ligne(x.get("pile"), 60) or None,
            "etat": dans(x.get("etat"), ("on", "off", "pause", "alerte", "inconnu"), "inconnu"), "raison": dans(x.get("raison"), ("relances", "memoire", "sante"), None), "cpu": nombre(x.get("cpu"), 0, 1e5), "memoireMo": nombre(x.get("memoireMo"), 0, 1e8),
            "redemarrages": nombre(x.get("redemarrages"), 0, 1e6), "image": ligne(x.get("image"), 120) or None, "majDispo": x.get("majDispo") is True,
            "actions": elements(x.get("actions"), _action, 16)}


def _docker(x):
    if not isinstance(x, dict) or _id(x.get("hote")) is None:
        return None
    return {"hote": x["hote"], "imagesOctets": nombre(x.get("imagesOctets"), 0, 1e18), "volumesOctets": nombre(x.get("volumesOctets"), 0, 1e18), "nettoyer": _action(x.get("nettoyer"))}


def _pile(x):
    if not isinstance(x, dict) or not ligne(x.get("nom"), 60):
        return None
    return {"nom": ligne(x["nom"], 60), "hote": _id(x.get("hote")), "actions": elements(x.get("actions"), _action, 4)}


def _stockage(x):
    if not isinstance(x, dict) or not ligne(x.get("nom"), 40):
        return None
    utilise, total = nombre(x.get("utilise"), 0, 1e18), nombre(x.get("total"), 1, 1e18)
    return _sans_vide(nom=ligne(x["nom"], 40), utilise=utilise, total=total, partage=True if x.get("partage") is True else None) if utilise is not None and total is not None else None


def _proxmox(x):
    """Les stockages et la dernière sauvegarde d'un serveur ; il peut y en avoir plusieurs."""
    if not isinstance(x, dict):
        return None
    s = x.get("sauvegarde")
    return {"hote": _id(x.get("hote")), "stockages": elements(x.get("stockages"), _stockage, 20),
            "sauvegarde": {"quand": moment(s.get("quand")), "ok": s["ok"] if isinstance(s.get("ok"), bool) else None, **_sans_vide(duree=nombre(s.get("duree"), 0, 1e10))} if isinstance(s, dict) else None}


# --- les blocs de la 0.131 : un champ que le site ne donne pas est absent, jamais inventé ---

def _serveur_proxmox(x):
    if not isinstance(x, dict) or _id(x.get("id")) is None or not ligne(x.get("nom"), 60):
        return None
    return _sans_vide(id=x["id"], nom=ligne(x["nom"], 60), cpu=_pct(x.get("cpu")), memoire=_pct(x.get("memoire")), memoireTotale=_octets(x.get("memoireTotale")), disque=_pct(x.get("disque")), depuis=moment(x.get("depuis")))


def _place(x):
    """La place de Proxmox, et ce qui la prend."""
    if not isinstance(x, dict):
        return None
    utilise, total = _octets(x.get("utilise")), nombre(x.get("total"), 1, 1e18)

    def morceau(y):
        n = _octets(y.get("octets")) if isinstance(y, dict) else None
        return _sans_vide(genre=dans(y.get("genre"), ("machines", "sauvegardes", "iso", "autre"), "autre"), nom=ligne(y.get("nom"), 40) or None, octets=n) if n is not None else None
    parts = sorted(elements(x.get("parts"), morceau, 400), key=lambda y: -y["octets"])
    # Ce qui dépasse n'est pas jeté : la somme des parts reste la place prise.
    if len(parts) > PARTS_MAX:
        reste = parts[PARTS_MAX - 1:]
        parts = parts[:PARTS_MAX - 1] + [{"genre": "autre", "nom": "Autres", "octets": sum(y["octets"] for y in reste)}]
    return {"utilise": utilise, "total": total, "parts": parts} if None not in (utilise, total) else None


def _service(x):
    if not isinstance(x, dict) or not ligne(x.get("nom"), 60) or not isinstance(x.get("marche"), bool):
        return None
    return _sans_vide(nom=ligne(x["nom"], 60), marche=x["marche"], ref=_id(x.get("ref"), REF))


def _routeur(x):
    if not isinstance(x, dict):
        return None
    mois = objet(x.get("mois"))
    recu, envoye = _octets(mois.get("recu")), _octets(mois.get("envoye"))
    avis = nombre(x.get("avis"), 0, 1e6)
    return _sans_vide(nom=ligne(x.get("nom"), 40) or "OPNsense", version=ligne(x.get("version"), 60) or None, depuis=moment(x.get("depuis")), temperature=nombre(x.get("temperature"), -50, 200), cpu=_pct(x.get("cpu")), memoire=_pct(x.get("memoire")),
                      connexions=nombre(x.get("connexions"), 0, 1e9), avis=avis if avis is not None else ligne(x.get("avis"), 160) or None, mois=_sans_vide(recu=recu, envoye=envoye, depuis=moment(mois.get("depuis"))) if None not in (recu, envoye) else None,
                      debit=_debit(x.get("debit")), services=_liste_ou_rien(x.get("services"), _service, 60))


def _passerelle(x):
    if not isinstance(x, dict) or not ligne(x.get("id"), 60) or not ligne(x.get("nom"), 60):
        return None
    return _sans_vide(id=ligne(x["id"], 60), nom=ligne(x["nom"], 60), genre=dans(x.get("genre"), ("fibre", "mobile", "tunnel", "autre"), "autre"), etat=dans(x.get("etat"), ("on", "lent", "off", "inconnu"), "inconnu"),
                      delai=nombre(x.get("delai"), 0, 1e5), perte=_pct(x.get("perte")), debit=_debit(x.get("debit")), secours=_bool(x.get("secours")))


def _adguard(x):
    if not isinstance(x, dict):
        return None
    protection = x.get("protection")
    return _sans_vide(requetes=nombre(x.get("requetes"), 0, 1e12), bloquees=nombre(x.get("bloquees"), 0, 1e12), part=_pct(x.get("part")), protection=protection if isinstance(protection, bool) else None)


def _dns_reglages(x):
    if not isinstance(x, dict):
        return None
    pause = objet(x.get("pause"))
    return {"protection": _action(x.get("protection")), "reglages": elements(x.get("reglages"), _action, 12),
            "pause": {"possible": pause.get("possible") is True, "jusqua": moment(pause.get("jusqua"))}}


def _coupure(x):
    if not isinstance(x, dict) or not ligne(x.get("zone"), 40) or _action(x.get("action")) is None:
        return None
    return {"zone": ligne(x["zone"], 40), "action": _action(x["action"])}


def _liste_ou_rien(v, reduire, maxi):
    return elements(v, reduire, maxi) if isinstance(v, list) else None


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
            "zones": elements(r.get("zones"), _zone, 40), "elements": elements(r.get("elements"), _element, 400), "tunnel": tunnel, "parefeu": elements(r.get("parefeu"), _reglage, 400),
            "schema": _schema(r.get("schema")), "conteneurs": _liste_ou_rien(r.get("conteneurs"), _conteneur, 300), "docker": elements(r.get("docker"), _docker, 20), "piles": elements(r.get("piles"), _pile, 100), "proxmox": _liste_ou_rien(r.get("proxmox"), _proxmox, 6),
            "dnsReglages": _dns_reglages(r.get("dnsReglages")), "coupures": elements(r.get("coupures"), _coupure, 40), "nouveaux": _ids(r.get("nouveaux"), 100),
            **_sans_vide(serveurs=_liste_ou_rien(r.get("serveurs"), _serveur_proxmox, 12), stockage=_place(r.get("stockage")), routeur=_routeur(r.get("routeur")), passerelles=_liste_ou_rien(r.get("passerelles"), _passerelle, 12), adguard=_adguard(r.get("adguard")))}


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


def _point(x):
    if not isinstance(x, dict):
        return None
    t, recu, envoye = moment(x.get("t")), nombre(x.get("recu"), 0, 1e6), nombre(x.get("envoye"), 0, 1e6)
    return {"t": t, "recu": recu, "envoye": envoye} if None not in (t, recu, envoye) else None


def _trafic(p, requete, ecrire):
    arguments(requete)
    r = _relever(p, "/trafic")
    points = sorted(elements(r.get("points"), _point, 288), key=lambda x: x["t"])
    return {"ok": True, "etat": "ok" if r.get("etat") == "ok" and len(points) > 1 else "absent", "points": points}


def _matrice(p, requete, ecrire):
    """Qui peut joindre qui. Un doute reste un doute : ce que le site ne dit pas vaut « inconnu », jamais « bloqué »."""
    arguments(requete)
    r = _relever(p, "/regles")
    zones = elements(r.get("zones"), lambda x: {"id": ligne(x["id"], 40), "nom": ligne(x["nom"], 40)} if isinstance(x, dict) and ligne(x.get("id"), 40) and ligne(x.get("nom"), 40) else None, 40)
    connues = {z["id"] for z in zones}

    def case(x):
        if not isinstance(x, dict) or ligne(x.get("de"), 40) not in connues or ligne(x.get("vers"), 40) not in connues | {"internet"}:
            return None
        return {"de": ligne(x["de"], 40), "vers": ligne(x["vers"], 40), "etat": dans(x.get("etat"), ("tout", "partie", "bloque", "inconnu"), "inconnu"), "detail": _mots(x.get("detail"), 6, 160), "refus": naturel(x.get("refus"))}
    return {"ok": True, "etat": dans(r.get("etat"), SOURCES, "absente"), "zones": zones, "cases": elements(r.get("cases"), case, 1600)}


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


def _pause(p, requete, ecrire):
    a = arguments(requete, minutes=entier(0, 30))
    if a.get("minutes") not in (0, 5, 30):
        raise ValueError("minutes")
    p.site_confirme(BASE + "/pause", a)
    return {"ok": True}


def _domaine(p, requete, ecrire):
    a = arguments(requete, domaine=motif(DOMAINE), autoriser=booleen)
    if len(a) != 2:
        raise ValueError("domaine")
    p.site_confirme(BASE + "/domaine", a)
    return {"ok": True}


def _maj(p, requete, ecrire):
    a = arguments(requete, ids=liste(motif(ELEMENT), MAJ_MAX, 1))
    if "ids" not in a or len(set(a["ids"])) != len(a["ids"]):
        raise ValueError("ids")
    r = p.site_confirme(BASE + "/maj", a, MAJ_DELAI_S)
    faites = r.get("faites")
    return {"ok": True, "faites": len(faites[:MAJ_MAX]) if isinstance(faites, list) else naturel(faites, MAJ_MAX), "instantanes": _mots(r.get("instantanes"), 20, 60),
            "nonVerifies": _mots(r.get("nonVerifies"), 20, 60), "refusees": _mots(r.get("refusees"), MAJ_MAX, 60)}


def _enregistrer(p, requete, ecrire):
    a = arguments(requete, ids=liste(motif(ELEMENT), 100, 1))
    if "ids" not in a:
        raise ValueError("ids")
    p.site("POST", BASE + "/enregistrer", a)
    return {"ok": True}


def _courbe(v, maxi):
    """Une courbe `[{t, v}]` dans l'ordre du temps ; vide sans deux points au moins. Un point hors bornes est un trou."""
    def point(x):
        t, y = (moment(x.get("t")), nombre(x.get("v"), 0, maxi)) if isinstance(x, dict) else (None, None)
        return {"t": t, "v": y} if None not in (t, y) else None
    points = sorted(elements(v, point, 120), key=lambda x: x["t"])
    return points if len(points) > 1 else None


def _courbes(p, requete, ecrire):
    """Une heure : le processeur de chaque élément (`courbes`), le délai (ms) et le débit (Mbit/s) de chaque sortie (`passerelles`)."""
    arguments(requete)
    r = _relever(p, "/courbes")
    lues = {i: _courbe(v, 100) for i, v in list(objet(r.get("courbes")).items())[:800] if _id(i)}
    sorties = {i: _sans_vide(delai=_courbe(v.get("delai"), 1e5), debit=_courbe(v.get("debit"), 1e6)) for i, v in list(objet(r.get("passerelles")).items())[:24] if _id(i, SORTIE) and isinstance(v, dict)}
    return {"ok": True, "courbes": dict([(i, c) for i, c in lues.items() if c][:400]), "passerelles": {i: x for i, x in sorties.items() if x}}


def _aide(p, requete, ecrire):
    """Igor à côté du terminal : une question, des procédures, un instantané (terminal.py). Aucun accès aux machines."""
    from .. import terminal                 # (ici : terminal.py lit des formes de ce module-ci)
    quoi = requete.get("quoi")
    partie = terminal.PARTIES.get(quoi) if isinstance(quoi, str) else None
    if partie is None:
        raise ValueError("quoi")
    return partie(p, {k: v for k, v in requete.items() if k != "quoi"}, ecrire)


COMMANDES = {"homelab": _lire, "homelab_reseau": _reseau, "homelab_trafic": _trafic, "homelab_courbes": _courbes, "homelab_regles": _matrice, "homelab_dns": _dns, "homelab_agir": _agir, "homelab_activer": _activer, "homelab_corriger": _corriger,
             "homelab_pause": _pause, "homelab_domaine": _domaine, "homelab_maj": _maj, "homelab_enregistrer": _enregistrer, "homelab_aide": _aide}

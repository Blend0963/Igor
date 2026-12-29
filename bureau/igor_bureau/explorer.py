"""La fenêtre « Explorer » (`igor-fenetre explorer`), côté service : sa prise réservée (`…/igor/explorer/prise`) n'a que ces
commandes et « session ». Les gardes sont celles des pages d'Igor (`Pages.garder` : écran ouvert, PC administrateur,
erreurs en codes courts) ; une route fixe du site par commande ; des formes fermées ; une réponse réduite ; rien de gardé.

    explorer_carte       -> {"token","style","adresse"}      le jeton PUBLIC de Mapbox ; `adresse` est pour l'hôte seul (Referer)
    explorer_chercher    {q, lat, lon}                        -> {"lieux":[Lieu]}
    explorer_autour      {famille, lat, lon, rayon}           -> {"lieux":[Lieu]}
    explorer_fiche       {id}                                 -> {"horaires","telephone","adresse"}
    explorer_position    -> {"etat","position"}               celle du téléphone, demandée à l'instant, jamais gardée
    explorer_trajet      {lat, lon, nom}                      -> {"depart","modes"}   le site choisit le départ : ce téléphone
    explorer_reperes     -> {"maison","travail","voiture","lieux"}   les lieux de la personne de ce PC : le site choisit qui
    explorer_telephone   {lat, lon, nom, mode}                -> {"telephones":n}

Lieu : {"id"|null,"nom","sorte","adresse","lat","lon","distance"|null,"horaires"}.
"""
import re

from .etat import position_propre
from .pages.commun import ID, Refus, arguments, elements, entier, ident, ligne, moment, naturel, nombre, objet, parmi, texte

RACINE = "/site/app/bureau/explorer/"
FAMILLES = ("voir", "transports", "manger", "stations", "parkings", "parcs", "commerces", "sante", "hotels", "loisirs", "services", "auto")
MODES = ("voiture", "transports", "pied", "velo")
MODES_TELEPHONE = ("car", "transit", "pedestrian", "bicycle")
JETON = re.compile(r"\Apk\.[A-Za-z0-9._-]{20,400}\Z")
STYLE = re.compile(r"\Amapbox://styles/[A-Za-z0-9_-]{1,60}/[A-Za-z0-9_-]{1,60}\Z")
COULEUR = re.compile(r"\A#[0-9a-fA-F]{6}\Z")
HEURE = re.compile(r"\A\d{1,2}:\d{2}\Z")
REPONSE_MAX = 1024 * 1024
POINTS_MAX = 3000


def _coordonnee(maxi: float):
    def forme(v):
        if nombre(v, -maxi, maxi) is None:
            raise ValueError("coordonnée")
        return v
    return forme


_LAT, _LON, _NOM = _coordonnee(85), _coordonnee(180), texte(120)


def _tous(requete, **formes) -> dict:
    a = arguments(requete, **formes)
    if set(a) != set(formes):
        raise ValueError("argument manquant")
    return a


def _lieu(x):
    x = objet(x)
    lat, lon, nom = nombre(x.get("lat"), -90, 90), nombre(x.get("lon"), -180, 180), ligne(x.get("nom"), 120)
    if lat is None or lon is None or not nom:
        return None
    i, d = x.get("id"), nombre(x.get("distance"), 0, 1e8)
    return {"id": i if isinstance(i, str) and ID.match(i) else None, "nom": nom, "sorte": ligne(x.get("sorte"), 40), "adresse": ligne(x.get("adresse"), 160),
            "lat": lat, "lon": lon, "distance": None if d is None else int(d), "horaires": ligne(x.get("horaires"), 300)}


def _trace(v) -> list:
    return [[p[0], p[1]] for p in (v[:POINTS_MAX] if isinstance(v, list) else [])
            if isinstance(p, list) and len(p) == 2 and nombre(p[0], -180, 180) is not None and nombre(p[1], -90, 90) is not None]


def _motif(v, expression):
    return v if isinstance(v, str) and expression.match(v) else None


def _etape(x):
    x = objet(x)
    return {"pied": x.get("mode") == "pedestrian", "ligne": ligne(x.get("line"), 12), "couleur": _motif(x.get("color"), COULEUR), "encre": _motif(x.get("text_color"), COULEUR),
            "vers": ligne(x.get("headsign"), 50), "de": ligne(x.get("from"), 60), "a": ligne(x.get("to"), 60), "heure": _motif(x.get("dep"), HEURE),
            "duree": naturel(x.get("duration")), "distance": naturel(x.get("distance")), "trace": _trace(x.get("coords"))}


def _mode(x):
    x = objet(x)
    minutes = naturel(x.get("minutes"), 10 ** 6)
    if x.get("mode") not in MODES or not minutes:
        return None
    m = {"mode": x["mode"], "minutes": minutes}
    if m["mode"] != "transports":
        trace = _trace(x.get("tracé"))
        return {**m, "distance": naturel(x.get("distance_m")), "retard": naturel(x.get("retard_min"), 10 ** 4), "trace": trace} if len(trace) > 1 else None
    options = x.get("options") if isinstance(x.get("options"), list) else []
    o = objet(options[0]) if options else {}
    etapes = elements(o.get("legs"), _etape, 30)
    return {**m, "depart": _motif(o.get("dep"), HEURE), "arrivee": _motif(o.get("arr"), HEURE), "changements": naturel(o.get("transfers"), 20), "etapes": etapes} if etapes else None


def _carte(p, requete, ecrire):
    arguments(requete)
    try:
        r = p.site("GET", RACINE + "carte")
    except Refus as e:
        raise Refus("sans_carte") if e.code == "introuvable" else e
    if _motif(r.get("token"), JETON) is None:
        raise Refus("sans_carte")
    return {"ok": True, "token": r["token"], "style": _motif(r.get("style"), STYLE) or "mapbox://styles/mapbox/standard", "adresse": f"https://{p.client.hote}/"}


def _lieux(route: str, **formes):
    def faire(p, requete, ecrire):
        r = p.site("POST", RACINE + route, _tous(requete, **formes), maxi=REPONSE_MAX)
        return {"ok": True, "lieux": elements(r.get("lieux"), _lieu, 40)}
    return faire


def _fiche(p, requete, ecrire):
    r = p.site("POST", RACINE + "fiche", _tous(requete, id=ident))
    return {"ok": True, "horaires": ligne(r.get("horaires"), 300), "telephone": ligne(r.get("telephone"), 40), "adresse": ligne(r.get("adresse"), 160)}


def _position(p, requete, ecrire):
    arguments(requete)
    return {"ok": True, **p.bureau._c_telephone({"commande": "telephone", "position": True}, ecrire)["position"]}


def _point(x):
    lat, lon = nombre(objet(x).get("lat"), -85, 85), nombre(objet(x).get("lon"), -180, 180)
    return None if lat is None or lon is None else {"lat": lat, "lon": lon}


def _garde(x):
    p, nom = _point(x), ligne(objet(x).get("nom"), 120)
    return {**p, "nom": nom, "adresse": ligne(x.get("adresse"), 160)} if p and nom else None


def _reperes(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", RACINE + "reperes", maxi=REPONSE_MAX)
    v = _point(r.get("voiture"))
    return {"ok": True, "maison": _point(r.get("maison")), "travail": _point(r.get("travail")), "lieux": elements(r.get("lieux"), _garde, 200),
            "voiture": {**v, "depuis": moment(r["voiture"].get("depuis"))} if v else None}


def _trajet(p, requete, ecrire):
    a = _tous(requete, lat=_LAT, lon=_LON, nom=_NOM)
    try:
        r = p.site("POST", RACINE + "trajet", a, maxi=REPONSE_MAX)
    except Refus as e:
        raise Refus("sans_position") if e.code == "conflit" else e
    d = objet(r.get("depart"))
    depart = position_propre({**d, "at": d.get("a")})
    modes = elements(r.get("modes"), _mode, 4)
    if depart is None or not modes:
        raise Refus("igor_indisponible")
    return {"ok": True, "depart": depart, "modes": modes}


def _telephone(p, requete, ecrire):
    a = _tous(requete, lat=_LAT, lon=_LON, nom=_NOM, mode=parmi(*MODES_TELEPHONE))
    try:
        r = p.site("POST", RACINE + "telephone", a)
    except Refus as e:
        raise Refus("aucun_telephone") if e.code == "introuvable" else e
    return {"ok": True, "telephones": naturel(r.get("telephones"), 100)}


COMMANDES = {"explorer_carte": _carte, "explorer_chercher": _lieux("chercher", q=texte(120, 2), lat=_LAT, lon=_LON),
             "explorer_autour": _lieux("autour", famille=parmi(*FAMILLES), lat=_LAT, lon=_LON, rayon=entier(200, 8000)),
             "explorer_fiche": _fiche, "explorer_reperes": _reperes, "explorer_position": _position, "explorer_trajet": _trajet, "explorer_telephone": _telephone}


def commander(pages, requete, ecrire) -> dict:
    commande = requete.get("commande") if isinstance(requete, dict) else None
    if not isinstance(commande, str) or commande not in COMMANDES or "page" in requete:
        return {"ok": False, "erreur": "commande_inconnue"}
    return pages.garder(COMMANDES[commande], requete, ecrire)


def retire(pages) -> bool:
    """Igor a-t-il retiré son droit à ce PC ? Un site muet n'est pas un « non » : la carte ouverte reste ouverte."""
    return pages.garder(lambda p, r, e: {"ok": True}, {}, None).get("erreur") in ("pas_le_droit", "refuse")


def permis(pages) -> bool:
    """La porte (porte.py) peut-elle s'ouvrir ? Les mêmes gardes que les commandes : écran ouvert, PC administrateur."""
    return pages.garder(lambda p, r, e: {"ok": True}, {}, None).get("ok") is True

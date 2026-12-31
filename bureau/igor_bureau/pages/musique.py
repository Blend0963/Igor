"""La page « Musique », et la même musique dans la barre : ce qui joue partout dans la maison, le déplacer, la file, les paroles, la
bibliothèque, les stations. Le nettoyage est celui de ../partout.py et ../salon.py ; aucune adresse d'image ne sort, seulement des
identifiants, et les images reviennent en base 64.

Ranger la file : la page dit quel titre va à quelle place ; le SERVICE relit la file et envoie l'ordre entier, seulement si
elle n'a pas changé entre-temps. « Déplacer » vers ce PC est le seul geste qui prend l'enceinte à un autre PC.
"""
from datetime import date

from .. import salon
from ..client import DELAI_LISTE_S
from ..partout import ROUTE, SUITES
from .commun import Refus, arguments, bloc, booleen, elements, entier, ligne, motif, naturel, nombre, objet, parmi, texte

GENRES = ("telephone", "voiture", "pc", "maison")
LISTE_MAX, PAROLES_MAX = 200, 400
FILE_OCTETS = 512 * 1024
DELAI_DEPLACER_S = 65       # le site attend l'enceinte d'arrivée, et Music Assistant : une minute dans le pire cas
REFUS_409 = ("absente", "vide", "change", "remplace", "encours")      # « remplace » : un geste plus récent l'emporte ; « encours » : la liste se prépare encore
GARDER_409 = ("deja", "pleine")      # déjà dans cette playlist ; la liste est pleine
TYPES = salon.TYPES_MEDIA
ANNEE = salon.re.compile(r"\A[12][0-9]{3}\Z")
APROPOS_MAX = 4000
OUVRABLES = ("playlist", "album", "artist", "podcast")
_lecteur = motif(salon.re.compile(rf"\A{salon.LECTEUR.pattern}\Z"))
_uri = motif(salon.re.compile(rf"\A(?:{salon.URI.pattern})\Z", salon.re.I))
_image = motif(salon.re.compile(rf"\A{salon.IMAGE.pattern}\Z"))
_version = motif(salon.re.compile(r"\A[A-Za-z0-9_-]{1,64}\Z"))
_cle = motif(salon.re.compile(r"\A[a-z0-9-]{1,40}\Z"))
_igor = motif(salon.re.compile(r"\Aigor://playlist/[a-z0-9]{12}\Z"))      # une playlist gardée par Igor : la seule qui se change
_vrai = lambda v: booleen(v) or (_ for _ in ()).throw(ValueError("vrai"))      # noqa: E731


def _cible(v):
    return v if isinstance(v, str) and v in GENRES else _lecteur(v)


def _geste(p, route: str, corps: dict, sinon: str, delai=None) -> dict:
    """Un geste sur la musique partout. Un 409 est dit par son mot s'il est connu, `sinon` autrement. `encours` : le site a dit
    oui et Music Assistant finit seul ; la page relit un peu plus tard."""
    try:
        r = p.site("POST", ROUTE + route, corps, **({"delai": delai} if delai else {}))
    except Refus as e:
        if e.statut != 409:
            raise
        mot = e.corps.get("error")
        raise Refus(mot if isinstance(mot, str) and mot in REFUS_409 else sinon) from None
    finally:
        p.bureau.partout.perimer()
    return {"ok": True, **_encours(r)}


def _dit(f):
    """Le site répond, Music Assistant non : ce n'est pas Igor qui est hors ligne."""
    def g(p, requete, ecrire):
        try:
            return f(p, requete, ecrire)
        except Refus as e:
            mot = {502: {"injoignable": "ma_hors_ligne"}, 503: {"non_reglee": "non_regle"}}.get(e.statut, {}).get(e.corps.get("error") if isinstance(e.corps.get("error"), str) else None)
            raise Refus(mot) if mot else e from None
    return g


def _encours(r) -> dict:
    return {"encours": True} if isinstance(r, dict) and r.get("encours") is True else {}


def _exige(a: dict, *cles) -> dict:
    if any(c not in a for c in cles):
        raise ValueError("argument absent")
    return a


def _jour(v):
    try:
        return date.fromisoformat(v).isoformat() if isinstance(v, str) and len(v) == 10 else None
    except ValueError:
        return None


def element(x):
    if not isinstance(x, dict):
        return None
    nom = ligne(x.get("nom"), 120)
    if not nom or not isinstance(x.get("type"), str) or x["type"] not in TYPES or salon._forme(salon.URI, x.get("uri")) is None:
        return None
    return {"uri": x["uri"], "type": x["type"], "nom": nom, "artiste": ligne(x.get("artiste"), 120), "album": ligne(x.get("album"), 120),
            "duree": nombre(x.get("duree"), 0, 360_000), "image": salon._forme(salon.IMAGE, x.get("image")), "favori": x.get("favori") is True,
            **({"date": _jour(x.get("date"))} if x["type"] == "podcast_episode" else {}),
            **({"propose": x.get("propose") is True} if x["type"] == "podcast" else {}),      # proposé, pas encore suivi
            **({"annee": x["annee"] if isinstance(x.get("annee"), str) and ANNEE.match(x["annee"]) else None} if x["type"] == "album" else {})}


def _partout(p, requete, ecrire):
    arguments(requete)
    vue = p.appel(p.bureau.partout.lire)
    enceinte = p.bureau.partout.enceinte
    return {"ok": True, "musique": vue, "son_ici": bool(enceinte and enceinte.joue)}


def _etat(p, requete, ecrire):
    """Ce que la vue d'ensemble ne dit pas du lecteur : aléatoire, répétition, et si le morceau est déjà dans les favoris."""
    a = _exige(arguments(requete, lecteur=_lecteur), "lecteur")
    lu = p.site("GET", "/site/app/musique/lecteur", question={"lecteur": a["lecteur"]}, maxi=FILE_OCTETS)
    e = objet(lu.get("etat"))
    r = e.get("repetition")
    return {"ok": True, "aleatoire": e.get("aleatoire") is True, "repetition": r if isinstance(r, str) and r in ("one", "all") else "off",
            "favori": objet(objet(lu.get("file")).get("courant")).get("favori") is True}


def _image_(p, requete, ecrire):
    a = arguments(requete, image=_image, lecteur=_lecteur, v=_version)
    if set(a) == {"image"}:
        return {"ok": True, **salon.image_rendue(p.appel(lambda: p.client.musique_image(a["image"])))}
    if set(a) != {"lecteur", "v"}:
        raise ValueError("image")
    return {"ok": True, **salon.image_rendue(p.appel(lambda: p.bureau.partout.pochette(a["lecteur"], a["v"])))}


def _agir(p, requete, ecrire):
    sans = {k: v for k, v in requete.items() if k not in ("commande", "page")}
    if not set(sans) <= {"lecteur", "geste", "valeur", "uri", "type", "avec", "mode", "mix"}:
        raise ValueError("argument inconnu")
    route, corps = salon.geste_musique(sans)
    try:
        r = p.appel(lambda: p.client.musique_agir(route, corps))
    except Refus as e:
        if e.statut == 409 and e.corps.get("error") == "encours":
            raise Refus("encours") from None
        raise
    finally:
        p.bureau.partout.perimer()
    return {"ok": True, **_encours(r)}


def _vers_ce_pc(p, vers) -> bool:
    if vers == "pc":
        return True
    return any(e["lecteur"] == vers and e["genre"] == "pc" for e in p.appel(p.bureau.partout.lire)["enceintes"])


def _deplacer(p, requete, ecrire):
    a = _exige(arguments(requete, vers=_cible, de=_cible, lecture=booleen), "vers")
    if _vers_ce_pc(p, a["vers"]) and p.bureau.partout.enceinte is not None:
        p.bureau.partout.enceinte.prendre()
    return _geste(p, "/deplacer", a, "conflit", DELAI_DEPLACER_S)


def _lire_file(p, lecteur):
    r = p.site("GET", ROUTE + "/file", question={"lecteur": lecteur}, maxi=FILE_OCTETS)
    return {"courant": element(r.get("courant")), "elements": elements(r.get("elements"), element, LISTE_MAX), "total": naturel(r.get("total"), 100_000), "modifiable": r.get("modifiable") is True}


def _file(p, requete, ecrire):
    return {"ok": True, "file": _lire_file(p, _exige(arguments(requete, lecteur=_lecteur), "lecteur")["lecteur"])}


def _ranger(p, requete, ecrire):
    """`de` va à la place `vers` ; sans `vers`, il est retiré. `courant` et `uri` : ce que la page voyait."""
    a = _exige(arguments(requete, lecteur=_lecteur, courant=_uri, uri=_uri, de=entier(0, LISTE_MAX - 1), vers=entier(0, LISTE_MAX - 1)), "lecteur", "courant", "uri", "de")
    f = _lire_file(p, a["lecteur"])
    ordre = [x["uri"] for x in f["elements"]]
    if not f["modifiable"] or len(ordre) != f["total"] or not f["courant"] or f["courant"]["uri"] != a["courant"] or a["de"] >= len(ordre) or ordre[a["de"]] != a["uri"]:
        raise Refus("change")
    uri = ordre.pop(a["de"])
    if "vers" in a:
        ordre.insert(a["vers"], uri)
    if not ordre:
        raise Refus("change")
    return _geste(p, "/file", {"lecteur": a["lecteur"], "courant": a["courant"], "ordre": ordre}, "change", DELAI_DEPLACER_S)


def _parole(x):
    if not isinstance(x, dict) or not isinstance(x.get("texte"), str):
        return None
    return {"ms": nombre(x.get("ms"), 0, 86_400_000), "texte": ligne(x["texte"], 300)}


def _paroles(p, requete, ecrire):
    a = _exige(arguments(requete, lecteur=_lecteur), "lecteur")
    try:
        r = p.site("GET", ROUTE + "/paroles", question={"lecteur": a["lecteur"]}, maxi=256 * 1024)
    except Refus as e:
        if e.statut == 404:
            return {"ok": True, "paroles": None}
        raise
    lignes = elements(r.get("lignes"), _parole, PAROLES_MAX)
    return {"ok": True, "paroles": {"titre": ligne(r.get("titre"), 120), "lignes": lignes, "synchro": r.get("synchro") is True and all(x["ms"] is not None for x in lignes)} if lignes else None}


def _arret(p, requete, ecrire):
    a = arguments(requete, minutes=entier(1, 240), fin=_vrai, annuler=_vrai)
    if len(a) != 1:
        raise ValueError("arrêt")
    return _geste(p, "/arret", a, "vide")


def _suite(p, requete, ecrire):
    p.site("POST", ROUTE + "/suite", _exige(arguments(requete, suite=parmi(*SUITES)), "suite"))
    p.bureau.partout.perimer()
    return {"ok": True}


def _selection_propre(x):
    if not isinstance(x, dict) or not isinstance(x.get("cle"), str) or not ligne(x.get("titre"), 80):
        return None
    try:
        return {"cle": _cle(x["cle"]), "titre": ligne(x["titre"], 80), "sous": ligne(x.get("sous"), 120), "n": naturel(x.get("n"), 1000)}
    except ValueError:
        return None


def _selections(p, requete, ecrire):
    arguments(requete)
    return {"ok": True, "selections": elements(p.site("GET", ROUTE + "/selections").get("selections"), _selection_propre, 12)}


def _selection(p, requete, ecrire):
    a = _exige(arguments(requete, cle=_cle, vers=_cible), "cle")
    return _geste(p, "/selection", a, "absente", DELAI_DEPLACER_S)


def _liste(p, requete, ecrire):
    a = _exige(arguments(requete, type=parmi(*TYPES), favori=_vrai, recents=_vrai, q=texte(100)), "type")
    r = p.site("GET", "/site/app/musique/lecteur/bibliotheque", question={k: "1" if v is True else v for k, v in a.items()}, maxi=FILE_OCTETS)
    # `recents` : dit que le site a bien trié ainsi ; sans cela, la page ne parle pas d'écoutes récentes.
    return {"ok": True, "elements": elements(r.get("elements"), element, LISTE_MAX), "recents": r.get("recents") is True}


def _chercher(p, requete, ecrire):
    a = _exige(arguments(requete, q=texte(100), type=parmi(*TYPES)), "q")
    r = p.site("GET", "/site/app/musique/lecteur/chercher", question=a, maxi=FILE_OCTETS)
    return {"ok": True, "trouve": {**{k: elements(r.get(k), element, 25) for k in ("titres", "albums", "artistes", "playlists", "radios", "podcasts")},
                                   "premier": element(r.get("premier")), "meilleurs": elements(r.get("meilleurs"), element, 5)}}


def _un_artiste(requete, **plus) -> dict:
    a = _exige(arguments(requete, uri=_uri, nom=texte(200), **plus), "uri", "nom")
    if "://artist/" not in a["uri"].lower():
        raise ValueError("artiste")
    return a


def _artiste(p, requete, ecrire):
    r = p.site("GET", "/site/app/musique/lecteur/artiste", question=_un_artiste(requete, lecteur=_lecteur), maxi=FILE_OCTETS, delai=DELAI_LISTE_S)
    return {"ok": True, **_encours(r), "artiste": {"nom": ligne(r.get("nom"), 120), "image": salon._forme(salon.IMAGE, r.get("image")),
                                    **{k: elements(r.get(k), element, n) for k, n in (("meilleurs", 50), ("albums", LISTE_MAX), ("singles", LISTE_MAX), ("apparitions", LISTE_MAX), ("proches", 30))}}}


def _apropos(p, requete, ecrire):
    """La présentation d'un artiste, en texte brut. Vide : il n'y en a pas."""
    r = p.site("GET", "/site/app/musique/lecteur/apropos", question=_un_artiste(requete), delai=DELAI_LISTE_S)
    propos = bloc(r.get("texte"), APROPOS_MAX) if isinstance(r.get("texte"), str) else ""
    return {"ok": True, "texte": propos, "source": ligne(r.get("source"), 40) if propos else ""}


def _contenu(p, requete, ecrire):
    """Les titres d'une liste, ou les épisodes d'un podcast, 200 au plus à la fois. `suite` : le rang à demander ensuite, s'il en
    reste. `encours` : Music Assistant lit encore la liste ; la page redemande un peu plus tard."""
    a = _exige(arguments(requete, uri=_uri, type=parmi(*OUVRABLES), lecteur=_lecteur, depuis=entier(0, 100_000)), "uri", "type")
    try:
        r = p.site("GET", "/site/app/musique/lecteur/contenu", question=a, maxi=FILE_OCTETS, delai=DELAI_LISTE_S)
    except Refus as e:
        raise Refus("sans_episodes") if e.corps.get("error") == "sans_episodes" else e from None
    recus, total = r.get("elements"), naturel(r.get("total"), 100_000)
    atteint = a.get("depuis", 0) + (len(recus) if isinstance(recus, list) else 0)
    return {"ok": True, "titre": ligne(r.get("titre"), 120), "elements": elements(recus, element, LISTE_MAX), "total": total,
            "suite": atteint if recus and atteint < total else None, **_encours(r)}


def _garder(p, liste: str, corps: dict) -> dict:
    """Ce qu'Igor garde lui-même : stations, podcasts suivis, playlists. Un refus (409) est dit par son mot s'il est connu."""
    try:
        return p.site("POST", f"/site/app/musique/lecteur/{liste}", corps)
    except Refus as e:
        mot = e.corps.get("error") if e.statut == 409 else None
        raise Refus(mot) if isinstance(mot, str) and mot in GARDER_409 else e from None


def _gardes(liste: str):
    def f(p, requete, ecrire):
        arguments(requete)
        return {"ok": True, liste: elements(p.site("GET", f"/site/app/musique/lecteur/{liste}", maxi=FILE_OCTETS).get(liste), element, 100)}
    return f


def _suivre(liste: str, genre: str):
    """Ajouter (`nom`, `image`) ou retirer (`retirer`) une station, un podcast."""
    def f(p, requete, ecrire):
        a = _exige(arguments(requete, uri=_uri, nom=texte(200), image=_image, retirer=_vrai), "uri")
        if a["uri"].lower().split("://")[1].split("/")[0] != genre or ("retirer" in a) == ("nom" in a) or ("retirer" in a and "image" in a):
            raise ValueError(genre)
        _garder(p, liste, a)
        return {"ok": True}
    return f


def _piste(v):
    if _uri(v).lower().split("://")[1].split("/")[0] != "track":
        raise ValueError("titre")
    return v


def _titre(v):
    if not isinstance(v, dict):
        raise ValueError("titre")
    return _exige(arguments(v, uri=_piste, nom=texte(200), artiste=texte(200), duree=entier(1, 86_400), image=_image), "uri", "nom")


def _playlist(p, requete, ecrire):
    """Une playlist d'Igor : la créer (`nom`, et un premier `titre`), y ajouter un titre, en retirer un, la supprimer."""
    a = arguments(requete, nom=texte(100), uri=_igor, titre=_titre, retirer=_piste, supprimer=_vrai)
    if set(a) not in ({"nom"}, {"nom", "titre"}, {"uri", "titre"}, {"uri", "retirer"}, {"uri", "supprimer"}) or set("<>") & set(a.get("nom", "")):
        raise ValueError("playlist")
    r = _garder(p, "playlists", a)
    try:
        return {"ok": True, **({"uri": _igor(r.get("uri"))} if "nom" in a else {})}
    except ValueError:
        return {"ok": True}


COMMANDES = {"musique": _partout, "musique_etat": _etat, "musique_image": _image_, "musique_agir": _agir, "musique_deplacer": _deplacer, "musique_file": _file,
             "musique_ranger": _ranger, "musique_paroles": _paroles, "musique_arret": _arret, "musique_suite": _suite, "musique_selections": _selections,
             "musique_selection": _selection, "musique_liste": _liste, "musique_chercher": _chercher, "musique_contenu": _contenu, "musique_stations": _gardes("stations"),
             "musique_station": _suivre("stations", "radio"), "musique_artiste": _artiste, "musique_apropos": _apropos, "musique_podcasts": _gardes("podcasts"),
             "musique_podcast": _suivre("podcasts", "podcast"), "musique_playlist": _playlist}
COMMANDES = {commande: _dit(f) for commande, f in COMMANDES.items()}
# Celles de la barre et de sa surface (prise de la surcouche) : la même musique, sans la bibliothèque.
DE_LA_BARRE = ("musique", "musique_etat", "musique_image", "musique_agir", "musique_deplacer", "musique_file")

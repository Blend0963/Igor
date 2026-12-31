"""Les onglets « Sécurité » et « Son » de la fenêtre « Maison » : ce que le site rend, réduit à une forme fermée avant la
prise, et les gestes de la page, réduits au corps que le site attend. Rien n'est gardé ici, rien n'est écrit : ni une
image, ni un titre, ni une adresse."""
import base64
import re

from .maison import (DEPUIS_MAX, _nombre, alarme_propre, confirme_propre, une_ligne)

IMAGE_MAX = 1024 * 1024             # la même borne que le site ; en base 64, elle tient dans la réponse du pont (2 Mio)
GENRES = ("mouvement", "ouverture", "fumee", "gaz", "monoxyde", "eau")
FAITS = ("armee", "desarmee", "declenchee", "detecte")
ETATS_DETECTEUR = ("detecte", "calme", "indisponible")
POSITIONS_MAX, DETECTEURS_MAX, JOURNAL_MAX = 6, 12, 30
LECTEURS_MAX, ELEMENTS_MAX, TITRE_MAX = 20, 30, 120
TYPES_MUSIQUE = ("playlist", "album", "radio")
TYPES_MEDIA = TYPES_MUSIQUE + ("track", "artist", "podcast", "podcast_episode")
COMMANDES_MUSIQUE = ("lecture", "pause", "suivant", "precedent", "volume", "position", "aleatoire", "repetition")
GESTES_BLUETOOTH = ("allumer", "eteindre", "connecter", "deconnecter")

LECTEUR = re.compile(r"media_player\.[a-z0-9_]{1,100}")
# L'adresse d'un élément de Music Assistant : `fournisseur://genre/identifiant` (library://playlist/3). Jamais une adresse du
# réseau ni un fichier, même portés par un fournisseur (builtin) ; le site a la même règle.
URI = re.compile(r"(?!(?:https?|ftps?|file|rtsps?|rtmps?|smb|nfs|data)://)[a-z][a-z0-9_+.-]{1,40}://(?:artist|album|track|playlist|radio|podcast|podcast_episode|audiobook)/"
                 r"(?![/])(?!.*(?::|%3a|%253a)(?:/|%2f|%252f))(?!(?:.*/)?\.\.(?:/|$))[^\s\\<>]{1,250}", re.I)
IMAGE = re.compile(r"[A-Za-z0-9_-]{16}")
MAC = re.compile(r"[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}")


def _forme(motif, v):
    return v if isinstance(v, str) and motif.fullmatch(v) else None


def _objets(v, maxi):
    return [x for x in (v if isinstance(v, list) else [])[:4 * maxi] if isinstance(x, dict)]


def _exiger(vrai):
    if not vrai:
        raise ValueError("hors contrat")


# --- la sécurité -----------------------------------------------------------------------------------------------------

def securite_propre(r) -> dict:
    r = r if isinstance(r, dict) else {}
    camera = r.get("camera") if isinstance(r.get("camera"), dict) else None
    if camera is not None:
        positions = [p for p in (camera.get("positions") if isinstance(camera.get("positions"), list) else [])[:POSITIONS_MAX] if isinstance(p, str) and p and une_ligne(p, 40) == p]
        camera = {"nom": une_ligne(camera.get("nom"), 40) or "Caméra", "positions": positions,
                  "position": camera["position"] if isinstance(camera.get("position"), str) and camera["position"] in positions else None,
                  "masquee": camera["masquee"] if isinstance(camera.get("masquee"), bool) else None}
    detecteurs = [{"genre": d["genre"], "nom": une_ligne(d.get("nom"), 40) or "Détecteur",
                   "etat": d["etat"] if isinstance(d.get("etat"), str) and d["etat"] in ETATS_DETECTEUR else "indisponible", "depuis": _nombre(d.get("depuis"), 0, DEPUIS_MAX)}
                  for d in _objets(r.get("detecteurs"), DETECTEURS_MAX) if isinstance(d.get("genre"), str) and d["genre"] in GENRES][:DETECTEURS_MAX]
    journal = []
    for x in _objets(r.get("journal"), JOURNAL_MAX):
        a = _nombre(x.get("a"), 0, DEPUIS_MAX)
        if a is None or not isinstance(x.get("quoi"), str) or x["quoi"] not in FAITS:
            continue
        ligne = {"quoi": x["quoi"], "a": a}
        if x["quoi"] == "detecte":
            if not isinstance(x.get("genre"), str) or x["genre"] not in GENRES:
                continue
            ligne.update(genre=x["genre"], nom=une_ligne(x.get("nom"), 40) or "Détecteur")
        journal.append(ligne)
    return {"alarme": alarme_propre(r.get("alarme")), "depuis": _nombre(r.get("depuis"), 0, DEPUIS_MAX), "camera": camera, "detecteurs": detecteurs, "journal": journal[:JOURNAL_MAX]}


def geste_camera(requete) -> dict:
    """`{position}` ou `{masquee, confirme?}`, l'un ou l'autre."""
    position, masquee = requete.get("position"), requete.get("masquee")
    if position is not None:
        _exiger(masquee is None and isinstance(position, str) and position and une_ligne(position, 40) == position)
        return {"position": position}
    _exiger(isinstance(masquee, bool))
    jeton = confirme_propre(requete.get("confirme"))
    return {"masquee": masquee, **({"confirme": jeton} if jeton else {})}


def genre_image(octets) -> str | None:
    """Le type d'une image d'après ses premiers octets, jamais d'après ce qui est annoncé ; None : ce n'en est pas une."""
    if not isinstance(octets, bytes) or len(octets) > IMAGE_MAX:
        return None
    if octets[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if octets[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if octets[:4] == b"RIFF" and octets[8:12] == b"WEBP":
        return "image/webp"
    return None


def image_rendue(octets) -> dict:
    """Une image pour la page : son type vérifié et ses octets en base 64 (elle la dessine, elle ne l'enregistre pas)."""
    genre = genre_image(octets)
    _exiger(genre)
    return {"type": genre, "image": base64.b64encode(octets).decode("ascii")}


# --- la musique ------------------------------------------------------------------------------------------------------

def _etat(e):
    if not isinstance(e, dict) or _forme(LECTEUR, e.get("lecteur")) is None:
        return None
    etat = e.get("etat")
    r = {"lecteur": e["lecteur"], "nom": une_ligne(e.get("nom"), 60) or "Enceinte", "etat": etat if isinstance(etat, str) and etat in ("lecture", "pause", "arret") else "indisponible",
         "duree": _nombre(e.get("duree"), 0, 360_000), "position": _nombre(e.get("position"), 0, 360_000), "volume": _nombre(e.get("volume"), 0, 100),
         "pochette": e["pochette"] if isinstance(e.get("pochette"), str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", e["pochette"]) else None,
         "groupe": [x for x in (e.get("groupe") if isinstance(e.get("groupe"), list) else [])[:LECTEURS_MAX] if _forme(LECTEUR, x)]}
    for cle in ("titre", "artiste", "album"):
        r[cle] = une_ligne(e.get(cle), TITRE_MAX)
    return r


def musique_propre(r) -> dict:
    r = r if isinstance(r, dict) else {}
    lecteurs = [{k: x[k] for k in ("lecteur", "nom", "etat", "groupe")} for x in (_etat(x) for x in _objets(r.get("lecteurs"), LECTEURS_MAX)) if x][:LECTEURS_MAX]
    file = r.get("file") if isinstance(r.get("file"), dict) else {}
    # `favori` : ce qui joue est déjà dans les favoris.
    return {"etat": _etat(r.get("etat")), "lecteurs": lecteurs, "favori": isinstance(file.get("courant"), dict) and file["courant"].get("favori") is True}


def elements_propres(liste) -> list:
    """Des playlists, des albums, des titres : un nom, l'adresse que Music Assistant comprend, l'identifiant de l'image."""
    propres = []
    for x in _objets(liste, ELEMENTS_MAX):
        nom = une_ligne(x.get("nom"), TITRE_MAX)
        if nom and _forme(URI, x.get("uri")) and isinstance(x.get("type"), str) and x["type"] in TYPES_MEDIA:
            propres.append({"uri": x["uri"], "type": x["type"], "nom": nom, "artiste": une_ligne(x.get("artiste"), TITRE_MAX), "image": _forme(IMAGE, x.get("image"))})
    return propres[:ELEMENTS_MAX]


def recherche_propre(r) -> dict:
    r = r if isinstance(r, dict) else {}
    return {k: elements_propres(r.get(k))[:8] for k in ("titres", "albums", "artistes", "playlists", "radios")}


def question_musique(q) -> str:
    q = une_ligne(q, 100) if isinstance(q, str) else ""
    _exiger(q)
    return q


def image_valide(v) -> str:
    _exiger(_forme(IMAGE, v))
    return v


def genre_valide(requete) -> str:
    _exiger(isinstance(requete.get("type"), str) and requete["type"] in TYPES_MUSIQUE)
    return requete["type"]


def pochette_valide(requete) -> tuple:
    v = requete.get("v")
    _exiger(isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", v))
    return lecteur_valide(requete.get("lecteur")), v


def lecteur_valide(v) -> str:
    _exiger(_forme(LECTEUR, v))
    return v


def geste_musique(requete) -> tuple:
    """`(route, corps)` d'un geste de la page : commander, jouer un élément rendu par la bibliothèque, grouper, aimer."""
    geste, lecteur = requete.get("geste"), requete.get("lecteur")
    lecteur_valide(lecteur)
    if geste == "favori":
        return "favori", {"lecteur": lecteur}
    if geste == "jouer":
        _exiger(_forme(URI, requete.get("uri")) and isinstance(requete.get("type"), str) and requete["type"] in TYPES_MEDIA)
        mode = requete.get("mode")
        _exiger(mode is None or mode in ("next", "add", "replace"))        # sans mode : tout de suite
        mix = requete.get("mix")        # le titre, puis des titres proches, sans fin
        _exiger(mix is None or (mix is True and mode is None and requete["type"] == "track"))
        return "jouer", {"lecteur": lecteur, "uri": requete["uri"], "type": requete["type"], **({"mode": mode} if mode else {}), **({"mix": True} if mix else {})}
    if geste in ("joindre", "quitter"):
        avec = requete.get("avec")
        lecteur_valide(avec)
        return "groupe", {"lecteur": lecteur, "avec": [avec], "action": geste}
    _exiger(isinstance(geste, str) and geste in COMMANDES_MUSIQUE)
    corps = {"lecteur": lecteur, "commande": geste}
    if geste in ("volume", "position"):
        v = _nombre(requete.get("valeur"), 0, 100 if geste == "volume" else 360_000)
        _exiger(v is not None)
        corps["valeur"] = round(v)
    return "commande", corps


# --- le son de la maison ---------------------------------------------------------------------------------------------

def son_propre(r) -> dict:
    def objet(v):
        return v if isinstance(v, dict) else {}
    r = objet(r)
    general, bt = objet(r.get("general")), objet(r.get("bluetooth"))
    appareils, vus = [], set()
    for x in _objets(bt.get("appareils"), 12):
        mac, nom = _forme(MAC, x.get("mac")), une_ligne(x.get("nom"), 60)
        if mac and nom and mac not in vus:
            vus.add(mac)
            appareils.append({"mac": mac, "nom": nom, "connecte": x.get("connecte") is True, "batterie": _nombre(x.get("batterie"), 0, 100)})
    return {"muet": general.get("muet") is True, "tele": _nombre(objet(r.get("tele")).get("volume"), 0, 100), "igor": _nombre(objet(r.get("igor")).get("volume"), 0, 100),
            "bluetooth": {"actif": bt.get("actif") is True, "appareils": appareils[:12]}}


def geste_son(requete) -> tuple:
    """`(route, corps)` : un volume (télé, Igor), tout couper, le Bluetooth. Le volume général n'est jamais touché d'ici."""
    geste = requete.get("geste")
    if geste == "volume":
        v = _nombre(requete.get("valeur"), 0, 100)
        _exiger(v is not None and requete.get("cible") in ("tele", "igor"))
        return "volume", {"cible": requete["cible"], "volume": round(v)}
    if geste == "muet":
        _exiger(isinstance(requete.get("muet"), bool))
        return "muet", {"muet": requete["muet"]}
    _exiger(geste == "bluetooth" and isinstance(requete.get("action"), str) and requete["action"] in GESTES_BLUETOOTH)
    if requete["action"] in ("connecter", "deconnecter"):
        _exiger(_forme(MAC, requete.get("appareil")))
        return "bluetooth", {"action": requete["action"], "appareil": requete["appareil"]}
    _exiger(requete.get("appareil") is None)
    return "bluetooth", {"action": requete["action"]}

"""La maison vue du PC : les tuiles que le site rend (la pièce, une recherche, le résultat d'une action).

Le site n'est pas cru sur parole. Une tuile n'est gardée que si son identifiant, son type et son nom sont de bonne
forme ; elle est alors réduite aux huit champs du contrat, textes nettoyés (texte.py), sur une seule ligne, bornés.
Tout autre champ est jeté : rien de ce que le site ajouterait (une adresse, une commande) ne passe la prise.
Les types sont une liste fermée : ni serrure, ni alarme, ni caméra ne peuvent apparaître ici, même si le site en rend.
"""
import math
import re

from .texte import texte_net

TYPES = ("lampe", "volet", "prise", "son", "thermo")
ACTIONS = ("basculer", "regler")
ID_MAX = 80
NOM_MAX = 60
PIECE_MAX = 40
TEXTE_MAX = 40
TUILES_MAX = 6          # la pièce
RESULTATS_MAX = 8       # une recherche
QUESTION_MAX = 60


def une_ligne(valeur, maxi: int) -> str:
    """Un texte du réseau, nettoyé, sans saut de ligne ni tabulation, borné."""
    return " ".join(texte_net(valeur).split())[:maxi].strip()


def id_valide(valeur) -> bool:
    """Un identifiant opaque : un texte d'une ligne, de 1 à 80 caractères, sans rien que le nettoyage retirerait."""
    return isinstance(valeur, str) and 0 < len(valeur) <= ID_MAX and une_ligne(valeur, ID_MAX) == valeur


def question_propre(q) -> str:
    """La question d'une recherche : 1 à 60 caractères une fois les bords rognés, sinon `ValueError`."""
    if not isinstance(q, str) or not q.strip() or len(q.strip()) > QUESTION_MAX:
        raise ValueError("la question fait de 1 à 60 caractères")
    return q.strip()


def valeur_reglage(valeur) -> int:
    """La valeur d'un réglage : un nombre de 0 à 100, rendu entier, sinon `ValueError`."""
    if isinstance(valeur, bool) or not isinstance(valeur, (int, float)) or not math.isfinite(valeur) or not 0 <= valeur <= 100:
        raise ValueError("la valeur va de 0 à 100")
    return int(round(valeur))


def action_propre(identifiant, action, valeur=None) -> dict:
    """Le corps de `POST …/maison/action`, ou `ValueError` : liste fermée d'actions, valeur seulement pour régler."""
    if not id_valide(identifiant) or action not in ACTIONS or not isinstance(action, str):
        raise ValueError("action inconnue")
    if action == "basculer":
        if valeur is not None:
            raise ValueError("basculer ne prend pas de valeur")
        return {"id": identifiant, "action": action}
    return {"id": identifiant, "action": action, "valeur": valeur_reglage(valeur)}


def _valeur(v, genre: str):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    mini, maxi = (-60, 80) if genre == "thermo" else (0, 100)
    return v if mini <= v <= maxi else None


def tuile_propre(t) -> dict | None:
    """Une tuile réduite aux champs du contrat, ou None si elle n'en a pas la forme."""
    if not isinstance(t, dict):
        return None
    genre = t.get("type")
    if not isinstance(genre, str) or genre not in TYPES or not id_valide(t.get("id")):
        return None
    nom = une_ligne(t.get("nom"), NOM_MAX)
    if not nom:
        return None
    piece = une_ligne(t.get("piece"), PIECE_MAX)
    return {
        "id": t["id"],
        "type": genre,
        "nom": nom,
        "piece": piece or None,
        "actif": t.get("actif") is True,
        "valeur": _valeur(t.get("valeur"), genre),
        "texte": une_ligne(t.get("texte"), TEXTE_MAX),
        "commandable": t.get("commandable") is True,
    }


def tuiles_propres(liste, maxi: int) -> list:
    """Les tuiles de bonne forme d'une liste, sans doublon d'identifiant, `maxi` au plus."""
    propres, vus = [], set()
    if not isinstance(liste, list):
        return propres
    for t in liste[:4 * maxi]:              # une liste démesurée n'est pas parcourue en entier
        t = tuile_propre(t)
        if t is not None and t["id"] not in vus:
            vus.add(t["id"])
            propres.append(t)
            if len(propres) >= maxi:
                break
    return propres


def reponse_piece_propre(r) -> dict:
    """`{piece, tuiles}` de forme sûre ; toute autre forme : pas de pièce, aucune tuile."""
    r = r if isinstance(r, dict) else {}
    return {"piece": une_ligne(r.get("piece"), PIECE_MAX) or None, "tuiles": tuiles_propres(r.get("tuiles"), TUILES_MAX)}


# --- la fenêtre « Maison » : toute la maison en une vue (GET …/bureau/maison/vue) ---------------------------------
# Même règle : forme fermée, comptes bornés, textes nettoyés ; tout autre champ est jeté. `tuile_propre` (la pièce, la
# recherche) n'est pas touché : la vue a sa propre tuile, plus riche, et ses propres types.

TYPES_VUE = TYPES + ("ventilateur", "humidificateur", "aspirateur")
QUOI = ("niveau", "blanc", "couleur")
PIECES_MAX = 30
TUILES_VUE_MAX = 40
SERRURES_MAX = 6
AMBIANCES_MAX = 20
MODES_MAX = 4
MODE_MAX = 24
KELVIN = (1000, 12000)
PALETTE = 7                     # les sept couleurs de la fiche : un rang de 0 à 6, jamais une couleur libre
CONFIRME_MAX = 200
ETATS_ALARME = ("desarmee", "armee", "en_cours", "declenchee", "inconnue")
ETATS_SERRURE = ("verrouillee", "ouverte", "inconnue")
DEPUIS_MAX = 4_102_444_800_000  # l'an 2100, en millisecondes


def _nombre(v, mini, maxi):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return v if mini <= v <= maxi else None


def _couleur(v):
    if not isinstance(v, list) or len(v) != 3 or any(_nombre(c, 0, 255) is None for c in v):
        return None
    return [int(round(c)) for c in v]


def _blanc(v):
    """`{k, min, max}` en kelvins ; `k` est nul quand la lampe est éteinte ou en couleur."""
    if not isinstance(v, dict):
        return None
    mini, maxi = (_nombre(v.get(c), *KELVIN) for c in ("min", "max"))
    if mini is None or maxi is None or not mini < maxi:
        return None
    k = _nombre(v.get("k"), mini, maxi)
    return {"k": None if k is None else int(round(k)), "min": int(round(mini)), "max": int(round(maxi))}


def tuile_vue_propre(t) -> dict | None:
    """Une tuile de la vue : les huit champs de toujours, plus `couleur`, `blanc`, `sait`, `depuis`. Sinon None."""
    if not isinstance(t, dict):
        return None
    genre = t.get("type")
    if not isinstance(genre, str) or genre not in TYPES_VUE or not id_valide(t.get("id")):
        return None
    nom = une_ligne(t.get("nom"), NOM_MAX)
    if not nom:
        return None
    sait = t.get("sait") if isinstance(t.get("sait"), list) else []
    depuis = _nombre(t.get("depuis"), 0, DEPUIS_MAX)
    return {
        "id": t["id"],
        "type": genre,
        "nom": nom,
        "piece": une_ligne(t.get("piece"), PIECE_MAX) or None,
        "actif": t.get("actif") is True,
        "valeur": _valeur(t.get("valeur"), genre),
        "texte": une_ligne(t.get("texte"), TEXTE_MAX),
        "commandable": t.get("commandable") is True,
        "couleur": _couleur(t.get("couleur")),
        "blanc": _blanc(t.get("blanc")),
        "sait": [q for q in QUOI if q in [s for s in sait[:8] if isinstance(s, str)]],
        "depuis": None if depuis is None else int(depuis),
    }


def _tuiles_vue(liste, vus: set) -> list:
    propres = []
    if not isinstance(liste, list):
        return propres
    for t in liste[:4 * TUILES_VUE_MAX]:
        t = tuile_vue_propre(t)
        if t is not None and t["id"] not in vus:
            vus.add(t["id"])
            propres.append(t)
            if len(propres) >= TUILES_VUE_MAX:
                break
    return propres


def alarme_propre(a) -> dict | None:
    """`{etat, mode, modes, desarmable}` ; un état inconnu se dit « inconnue ». Autre chose qu'un objet : pas d'alarme."""
    if not isinstance(a, dict):
        return None
    etat = a.get("etat")
    modes = []
    for m in (a.get("modes") if isinstance(a.get("modes"), list) else [])[:4 * MODES_MAX]:
        if isinstance(m, str) and m and une_ligne(m, MODE_MAX) == m and m not in modes:
            modes.append(m)
            if len(modes) >= MODES_MAX:
                break
    return {"etat": etat if isinstance(etat, str) and etat in ETATS_ALARME else "inconnue",
            "mode": une_ligne(a.get("mode"), MODE_MAX) or None, "modes": modes, "desarmable": a.get("desarmable") is True}


SERRURE = re.compile(r"\As_[0-9a-f]{12}\Z")      # une référence du site, jamais l'identifiant de la serrure
GENRES_ALERTE = ("fumee", "gaz", "monoxyde", "eau")
ALERTES_MAX = 6


def _securite(s) -> dict:
    s = s if isinstance(s, dict) else {}
    serrures = []
    for x in (s.get("serrures") if isinstance(s.get("serrures"), list) else [])[:4 * SERRURES_MAX]:
        nom = une_ligne(x.get("nom"), NOM_MAX) if isinstance(x, dict) else ""
        if nom:
            etat = x.get("etat")
            ref = x.get("id") if isinstance(x.get("id"), str) and SERRURE.match(x["id"]) else None
            serrures.append({"id": ref, "nom": nom, "etat": etat if isinstance(etat, str) and etat in ETATS_SERRURE else "inconnue", "commandable": ref is not None and x.get("commandable") is True})
            if len(serrures) >= SERRURES_MAX:
                break
    # Un cœur plus ancien n'envoie pas d'alertes : la liste est vide.
    alertes = [{"genre": x["genre"], "nom": une_ligne(x.get("nom"), NOM_MAX)}
               for x in (s.get("alertes") if isinstance(s.get("alertes"), list) else [])[:ALERTES_MAX]
               if isinstance(x, dict) and isinstance(x.get("genre"), str) and x["genre"] in GENRES_ALERTE]
    return {"alarme": alarme_propre(s.get("alarme")), "serrures": serrures, "alertes": alertes}


def vue_propre(r) -> dict:
    """Toute la maison, réduite à la forme du contrat. Une réponse qui n'en a pas la forme : une maison vide."""
    r = r if isinstance(r, dict) else {}
    vus: set = set()
    pieces = []
    for p in (r.get("pieces") if isinstance(r.get("pieces"), list) else [])[:4 * PIECES_MAX]:
        nom = une_ligne(p.get("nom"), PIECE_MAX) if isinstance(p, dict) else ""
        if nom:
            pieces.append({"nom": nom, "temperature": _nombre(p.get("temperature"), -60, 100), "tuiles": _tuiles_vue(p.get("tuiles"), vus)})
            if len(pieces) >= PIECES_MAX:
                break
    ambiances, ids = [], set()
    for a in (r.get("ambiances") if isinstance(r.get("ambiances"), list) else [])[:4 * AMBIANCES_MAX]:
        nom = une_ligne(a.get("nom"), NOM_MAX) if isinstance(a, dict) else ""
        if nom and id_valide(a.get("id")) and a["id"] not in ids:
            ids.add(a["id"])
            ambiances.append({"id": a["id"], "nom": nom, "piece": une_ligne(a.get("piece"), PIECE_MAX) or None})
            if len(ambiances) >= AMBIANCES_MAX:
                break
    return {"pieces": pieces, "ailleurs": _tuiles_vue(r.get("ailleurs"), vus), "securite": _securite(r.get("securite")),
            "ambiances": ambiances, "dehors": _nombre(r.get("dehors"), -90, 70), "jour": r.get("jour") is True}


def confirme_propre(jeton):
    """Le jeton de confirmation rendu par le site (opaque, court) : rendu tel quel s'il est de bonne forme, sinon `ValueError`."""
    if jeton is None:
        return None
    if not isinstance(jeton, str) or not 0 < len(jeton) <= CONFIRME_MAX or not jeton.isascii() or not jeton.isprintable() or " " in jeton:
        raise ValueError("jeton de confirmation invalide")
    return jeton


def action_vue_propre(identifiant, action, quoi=None, valeur=None, confirme=None) -> dict:
    """Le corps de `POST …/maison/action` étendu, ou `ValueError`. Sans `quoi` ni `confirme` : le corps de toujours."""
    if quoi is None:
        corps = action_propre(identifiant, action, valeur)
    else:
        if not id_valide(identifiant) or action != "regler" or not isinstance(quoi, str) or quoi not in QUOI:
            raise ValueError("réglage inconnu")
        if quoi == "niveau":
            v = valeur_reglage(valeur)
        else:
            mini, maxi = KELVIN if quoi == "blanc" else (0, PALETTE - 1)
            if _nombre(valeur, mini, maxi) is None or (quoi == "couleur" and valeur != int(valeur)):
                raise ValueError("valeur hors bornes")
            v = int(round(valeur))
        corps = {"id": identifiant, "action": "regler", "quoi": quoi, "valeur": v}
    jeton = confirme_propre(confirme)
    if jeton is not None:
        corps["confirme"] = jeton
    return corps


def mode_propre(mode) -> str:
    """Un mode d'alarme, tel que la vue l'a rendu : un texte court d'une ligne, sinon `ValueError`."""
    if not isinstance(mode, str) or not mode or une_ligne(mode, MODE_MAX) != mode:
        raise ValueError("mode inconnu")
    return mode


def code_alarme_propre(code) -> str:
    """Le code de l'alarme : de 4 à 12 chiffres. L'erreur ne dit jamais ce qui a été tapé."""
    if not isinstance(code, str) or not 4 <= len(code) <= 12 or not code.isascii() or not code.isdigit():
        raise ValueError("le code a de 4 à 12 chiffres")
    return code


DOMAINES = {"light": "lampe", "switch": "prise", "fan": "ventilateur", "cover": "volet", "media_player": "son",
            "climate": "thermo", "humidifier": "humidificateur", "vacuum": "aspirateur", "igor": "voix"}
APPAREILS_MAX = 121             # ce que le plan peut porter, et la voix d'Igor


def appareils_propres(r) -> list:
    """Ce qui se pose sur la maquette : `[{id, nom, type}]`, sans doublon, borné."""
    propres, vus = [], set()
    for a in (r.get("appareils") if isinstance(r, dict) and isinstance(r.get("appareils"), list) else [])[:4 * APPAREILS_MAX]:
        if not isinstance(a, dict) or not id_valide(a.get("entite")) or a["entite"] in vus:
            continue
        nom, genre = une_ligne(a.get("nom"), NOM_MAX), DOMAINES.get(a.get("domaine") if isinstance(a.get("domaine"), str) else "")
        if nom and genre:
            vus.add(a["entite"])
            propres.append({"id": a["entite"], "nom": nom, "type": genre})
            if len(propres) >= APPAREILS_MAX:
                break
    return propres

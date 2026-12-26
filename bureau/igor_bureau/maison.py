"""La maison vue du PC : les tuiles que le site rend (la pièce, une recherche, le résultat d'une action).

Le site n'est pas cru sur parole. Une tuile n'est gardée que si son identifiant, son type et son nom sont de bonne
forme ; elle est alors réduite aux huit champs du contrat, textes nettoyés (texte.py), sur une seule ligne, bornés.
Tout autre champ est jeté : rien de ce que le site ajouterait (une adresse, une commande) ne passe la prise.
Les types sont une liste fermée : ni serrure, ni alarme, ni caméra ne peuvent apparaître ici, même si le site en rend.
"""
import math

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

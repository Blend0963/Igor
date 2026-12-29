"""La page « Retrouver mon téléphone » : les quatre commandes que le volet a déjà (état, sonner, « je l'ai », « me
prévenir à son retour »), avec des formes fermées. La position est rendue en texte (coordonnées, âge), et le quartier autour d'elle en
formes à peindre (../fond.py), que le site choisit seul : la page n'envoie aucune coordonnée.

`telephone_carte` (le jeton public de Mapbox, les repères) est pour l'hôte de la fenêtre seul : il en fait la vraie carte dans
une vue à part (igor_fenetre/carte_lieu.py) et refuse cette commande à la page."""
from ..fond import CHEMIN, FOND_MAX, fond_propre
from .commun import Refus, arguments, booleen, moment


def _vrai(v) -> bool:
    if v is not True:
        raise ValueError("position")
    return True


def _etat(p, requete, ecrire):
    arguments(requete, position=_vrai)
    return p.bureau._c_telephone(requete, ecrire)


def _sonner(p, requete, ecrire):
    arguments(requete)
    return p.bureau._c_sonner(requete, ecrire)


def _silence(p, requete, ecrire):
    arguments(requete)
    return p.bureau._c_silence(requete, ecrire)


def _attente(p, requete, ecrire):
    if "active" not in arguments(requete, active=booleen):
        raise ValueError("active")
    return p.bureau._c_attente(requete, ecrire)


def _fond(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", CHEMIN, question={"lieu": "telephone"}, maxi=FOND_MAX)
    return {"ok": True, "fond": fond_propre(r.get("dessin")), "a": moment(r.get("a"))}


def _carte(p, requete, ecrire):
    from .. import explorer         # ici : explorer.py se sert lui-même du module commun des pages
    arguments(requete)
    p.bureau.carte_demandee()       # ouvre la porte des pages, pour une minute et demie
    lire = explorer.COMMANDES
    carte = lire["explorer_carte"](p, requete, ecrire)
    try:
        return {**carte, "reperes": lire["explorer_reperes"](p, requete, ecrire)}
    except Refus:
        return {**carte, "reperes": None}       # la carte vaut sans eux


COMMANDES = {"telephone": _etat, "telephone_fond": _fond, "telephone_carte": _carte, "sonner": _sonner, "silence": _silence, "attente": _attente}

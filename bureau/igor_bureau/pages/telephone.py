"""La page « Retrouver mon téléphone » : les quatre commandes que le volet a déjà (état, sonner, « je l'ai », « me
prévenir à son retour »), avec des formes fermées. La position est rendue en texte (coordonnées, âge) : aucune carte."""
from .commun import arguments, booleen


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


COMMANDES = {"telephone": _etat, "sonner": _sonner, "silence": _silence, "attente": _attente}

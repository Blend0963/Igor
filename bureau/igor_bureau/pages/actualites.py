"""La page « Actualités » : les thèmes et leurs titres, avec la source et l'heure. AUCUN LIEN ne passe la prise (la
fenêtre n'ouvre rien : elle n'a ni réseau ni droit de lancer un programme) ; le lien que le site rend est jeté ici."""
from .bourse import _titre
from .commun import arguments, elements, id_ou_rien, ligne

THEMES_MAX, TITRES_MAX = 10, 12


def _theme(t):
    if not isinstance(t, dict) or id_ou_rien(t.get("id")) is None:
        return None
    titres = elements(t.get("titres"), _titre, TITRES_MAX)
    return {"id": t["id"], "nom": ligne(t.get("nom"), 60) or t["id"], "titres": titres} if titres else None


def _lire(p, requete, ecrire):
    arguments(requete)
    return {"ok": True, "themes": elements(p.site("GET", "/site/app/actualites", maxi=512 * 1024).get("themes"), _theme, THEMES_MAX)}


COMMANDES = {"actualites": _lire}

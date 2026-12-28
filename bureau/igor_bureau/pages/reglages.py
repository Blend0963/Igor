"""La page « Réglages d'Igor », EN LECTURE SEULE. Ce module ne contient que des lectures : aucune commande, ici ni
ailleurs dans le service, n'écrit vers les réglages (un essai le vérifie sur tout le code du service).

Clés et jetons : jamais saisis, jamais affichés. D'un secret ne passent que son nom et « présent / absent » ; si le
site rendait une valeur (site compromis, ou erreur), elle est jetée ici. Un réglage ORDINAIRE dont le nom sent le
secret (clé, jeton, mot de passe) est masqué aussi : on ne se fie pas au rangement du site.
"""
import re

from .commun import arguments, id_ou_rien, ligne

VALEUR_MAX = 200
REGLAGES_MAX, SECRETS_MAX, CLES_MAX, FAMILLES_MAX = 300, 60, 60, 40
SENT_LE_SECRET = re.compile(r"cle|clef|key|jeton|token|secret|passe|password|pass|pwd|auth|credential|webhook", re.IGNORECASE)
MASQUE = "(masqué)"


def _valeur(cle: str, v) -> str:
    if SENT_LE_SECRET.search(cle):
        return MASQUE
    if isinstance(v, bool):
        return "Activé" if v else "Désactivé"
    if isinstance(v, (int, float)):
        return ligne(str(v), 40)
    if isinstance(v, str):
        return ligne(v, VALEUR_MAX)
    if isinstance(v, list) and all(isinstance(x, (str, int, float)) and not isinstance(x, bool) for x in v):
        return ligne(", ".join(str(x) for x in v[:40]), VALEUR_MAX)
    return ""


def _present(v) -> bool:
    """Le site dit « reglee » ou « vide ». Toute autre chose non vide (une valeur rendue par erreur) : présent, et jetée."""
    return v is True or (isinstance(v, str) and v not in ("", "vide")) or (isinstance(v, (dict, list)) and bool(v))


def _lire(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", "/site/app/reglages/coeur", maxi=1024 * 1024)
    valeurs = r.get("valeurs") if isinstance(r.get("valeurs"), dict) else {}
    familles, ordre = {}, []
    for s in (r.get("schema") if isinstance(r.get("schema"), list) else [])[:REGLAGES_MAX]:
        if not isinstance(s, dict) or id_ou_rien(s.get("cle")) is None:
            continue
        famille = ligne(s.get("famille"), 60) or "Autres"
        if famille not in familles:
            if len(ordre) >= FAMILLES_MAX:
                continue
            familles[famille] = []
            ordre.append(famille)
        familles[famille].append({"cle": s["cle"], "libelle": ligne(s.get("titre"), 120) or s["cle"], "valeur": _valeur(s["cle"], valeurs.get(s["cle"])), "redemarrage": s.get("redemarrage") is True})
    etats = r.get("secrets") if isinstance(r.get("secrets"), dict) else {}
    secrets = [{"cle": s["cle"], "libelle": ligne(s.get("titre"), 120) or s["cle"], "present": _present(etats.get(s["cle"]))}
               for s in (r.get("secretsSchema") if isinstance(r.get("secretsSchema"), list) else [])[:SECRETS_MAX] if isinstance(s, dict) and id_ou_rien(s.get("cle")) is not None]
    return {"ok": True, "familles": [{"nom": nom, "valeurs": familles[nom]} for nom in ordre], "secrets": secrets, "redemarrageAttendu": r.get("redemarrageAttendu") is True}


def _cle(k):
    if not isinstance(k, dict) or id_ou_rien(k.get("name")) is None:
        return None
    return {"nom": ligne(k.get("label"), 80) or k["name"], "groupe": ligne(k.get("group"), 40), "present": k.get("set") is True}


def _cles(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", "/site/app/reglages/cles")
    return {"ok": True, "cles": [c for c in (_cle(k) for k in (r.get("keys") if isinstance(r.get("keys"), list) else [])[:CLES_MAX]) if c is not None]}


COMMANDES = {"reglages": _lire, "reglages_cles": _cles}

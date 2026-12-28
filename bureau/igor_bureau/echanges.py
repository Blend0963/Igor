"""La conversation générale, relue pour le volet : ce que vous et Igor vous êtes dit au téléphone, au mur, à la voix.

    {"commande":"conversation"} -> {"ok":true,"messages":[{"moi":bool,"texte","a":ms|null,"ou":"mur|maison"|null,"coupe":bool}]}   (30 derniers)

LECTURE seule, par une route fixe du site, sous les gardes des pages (pages/__init__.py) : refusé écran verrouillé et
pour un PC borné ; rien n'est gardé ni journalisé. `ou` : écrit au mur, ou dit à la maison sans que la voix soit reconnue ;
null pour le reste. `coupe` : une réponse arrêtée en route."""
from .client import FIL_MAX
from .fils import MESSAGE_MAX, MESSAGES_MAX
from .pages.commun import nombre
from .texte import texte_net

CHEMIN = "/site/app/bureau/conversation"
INTERROMPUE = "*[Réponse interrompue]*"         # la marque du cœur, à la fin d'une réponse arrêtée


def message_propre(m) -> dict | None:
    if not isinstance(m, dict) or m.get("role") not in ("user", "assistant"):
        return None
    moi, texte = m["role"] == "user", texte_net(m.get("texte"), MESSAGE_MAX).strip()
    coupe = not moi and texte.endswith(INTERROMPUE)
    if coupe:
        texte = texte[:-len(INTERROMPUE)].rstrip()
    if not texte and not coupe:
        return None
    a = nombre(m.get("a"), 0, 1e14)
    ou = m.get("ou")
    return {"moi": moi, "texte": texte, "a": None if a is None else int(a), "ou": ou if ou in ("mur", "maison") else None, "coupe": coupe}


def _lire(p, requete, ecrire):
    if requete:
        raise ValueError("argument inconnu")
    lus = p.site("GET", CHEMIN, maxi=FIL_MAX).get("messages")
    propres = [m for m in map(message_propre, lus[-MESSAGES_MAX:] if isinstance(lus, list) else []) if m is not None]
    return {"ok": True, "messages": propres}


def commander(pages, requete: dict, ecrire) -> dict:
    return pages.garder(_lire, {k: v for k, v in requete.items() if k != "commande"}, ecrire)

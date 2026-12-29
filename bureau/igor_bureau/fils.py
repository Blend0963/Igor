"""Les fils de discussion vus du PC : ce que le site rend (la liste, un fil, le flux d'une réponse), réduit à du texte.

Le site n'est pas cru sur parole, et un fil porte ce qu'Igor a lu ailleurs (une page, un courriel) : rien de tout cela
n'est exécuté ni interprété ici. Un identifiant de fil est un UUID, rien d'autre (il entre dans une adresse). Un fil
n'est rendu qu'avec ses champs connus, textes nettoyés (texte.py) et bornés ; tout le reste est jeté : ni action, ni
pièce jointe, ni réglage de modèle ne passent la prise. Une réponse composée est réduite à des blocs simples (blocs.py).
"""
import math
import re

from .blocs import composition_propre
from .maison import une_ligne
from .texte import texte_net

UUID = re.compile(r"\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z")
FILS_MAX = 50              # la liste (le lanceur en montre moins)
RECHERCHE_MAX = 200        # la borne du site pour une recherche
TITRE_MAX = 120
EXTRAIT_MAX = 140
MESSAGES_MAX = 30          # les derniers messages d'un fil ; les plus anciens se lisent sur le téléphone ou le site
MESSAGE_MAX = 8000         # un message affiché (au-delà, il est coupé ici ; il reste entier chez Igor)
ETAPES_MAX = 10
OUTIL_MAX = 60
RESUME_MAX = 160
ETAT_MAX = 120
ERREUR_MAX = 200
MORCEAU_MAX = 8000         # un morceau du flux
TITRE_PAR_DEFAUT = "Nouveau fil"


def id_fil_valide(valeur) -> bool:
    return isinstance(valeur, str) and UUID.match(valeur) is not None


def recherche_propre(q) -> str:
    """La recherche dans les fils : un texte de 200 caractères au plus (vide : les plus récents), sinon `ValueError`."""
    if q is None:
        return ""
    if not isinstance(q, str) or len(q) > RECHERCHE_MAX:
        raise ValueError("la recherche fait 200 caractères au plus")
    return q.strip()


def _nombre(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and 0 <= v < 1e15 else None


def resume_propre(f) -> dict | None:
    """Une ligne de la liste des fils, réduite à ses champs connus ; None sans identifiant de bonne forme."""
    if not isinstance(f, dict) or not id_fil_valide(f.get("id")):
        return None
    messages = _nombre(f.get("messages"))
    return {
        "id": f["id"],
        "titre": une_ligne(f.get("titre"), TITRE_MAX) or TITRE_PAR_DEFAUT,
        "maj": _nombre(f.get("maj")),
        "enCours": f.get("enCours") is True,
        "extrait": une_ligne(f.get("extrait"), EXTRAIT_MAX),
        "epingle": f.get("epingle") is True,
        "code": f.get("mode") == "code",        # un fil d'Igor Code : il travaille côté serveur, jamais sur ce PC
        "messages": int(messages) if messages is not None else 0,
    }


def resumes_propres(liste, maxi: int = FILS_MAX) -> list:
    propres, vus = [], set()
    if not isinstance(liste, list):
        return propres
    for f in liste[:4 * maxi]:
        f = resume_propre(f)
        if f is not None and f["id"] not in vus:
            vus.add(f["id"])
            propres.append(f)
            if len(propres) >= maxi:
                break
    return propres


def _etapes(liste) -> list:
    propres = []
    if isinstance(liste, list):
        for e in liste[:ETAPES_MAX]:
            if isinstance(e, dict):
                outil, resume = une_ligne(e.get("outil"), OUTIL_MAX), une_ligne(e.get("resume"), RESUME_MAX)
                if outil or resume:
                    propres.append({"outil": outil, "resume": resume})
    return propres


DOCUMENT = re.compile(r'<document name="([^"]*)">.*?(?:</document>|\Z)', re.S)


def _sans_documents(texte: str) -> str:
    """Le texte d'un document joint est pour Igor : à l'écran, son nom seulement, comme sur le site et le téléphone."""
    return DOCUMENT.sub(lambda m: "📄 " + m.group(1), texte)


def _message(m) -> dict | None:
    if not isinstance(m, dict) or m.get("role") not in ("user", "assistant") or not isinstance(m.get("texte"), str):
        return None
    blocs = composition_propre(m.get("composition"), m["texte"]) if m["role"] == "assistant" else None
    return {**({"composition": blocs} if blocs else {}), "moi": m["role"] == "user", "texte": texte_net(_sans_documents(m["texte"]) if m["role"] == "user" else m["texte"], MESSAGE_MAX).strip(), "a": _nombre(m.get("a")), "etapes": _etapes(m.get("etapes"))}


def fil_propre(r, maxi: int = MESSAGES_MAX) -> dict | None:
    """Un fil : son titre, ses derniers messages (texte seul, et les étapes en une ligne), et ce qui est en cours.
    `maxi` : 30 pour le volet ; la fenêtre des pages en demande 200, qu'elle lit par tranches (pages/fils.py)."""
    if not isinstance(r, dict) or not id_fil_valide(r.get("id")):
        return None
    messages = [m for m in (_message(m) for m in (r.get("messages") if isinstance(r.get("messages"), list) else [])) if m is not None]
    return {
        "id": r["id"],
        "titre": une_ligne(r.get("titre"), TITRE_MAX) or TITRE_PAR_DEFAUT,
        "code": r.get("mode") == "code",
        "enCours": r.get("enCours") is True,
        "partiel": texte_net(r.get("partiel"), MESSAGE_MAX),
        "messages": messages[-maxi:],
        "avant": max(0, len(messages) - maxi),      # combien de messages plus anciens ne sont pas montrés ici
    }


def evenement_propre(e) -> dict | None:
    """Un événement du flux d'une réponse, tel qu'il passe la prise : du texte, une étape, un état, un titre.
    Tout autre événement (et tout champ en plus) est jeté."""
    if not isinstance(e, dict) or not isinstance(e.get("type"), str):
        return None
    genre = e["type"]
    if genre == "texte":
        morceau = texte_net(e.get("morceau"), MORCEAU_MAX)
        return {"texte": morceau} if morceau else None
    if genre == "etape":
        outil, resume = une_ligne(e.get("outil"), OUTIL_MAX), une_ligne(e.get("resume"), RESUME_MAX)
        return {"etape": {"outil": outil, "resume": resume}} if outil or resume else None
    if genre == "etat":
        texte = une_ligne(e.get("texte"), ETAT_MAX)
        return {"etat": texte} if texte else None
    if genre == "titre":
        titre = une_ligne(e.get("titre"), TITRE_MAX)
        return {"titre": titre} if titre else None
    return None

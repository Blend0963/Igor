"""La page « Mémoire » : ce qu'Igor sait, par catégorie ; chercher, ajouter, corriger, oublier, rendre un oubli.

« Tout effacer » en deux temps, et hors de la page : `memoire_effacer` demande au site son jeton, que le service GARDE
(en mémoire, une minute au plus, une seule fois) et ne rend jamais ; `memoire_effacer_confirmer` exige le mot
« EFFACER », que seul l'HÔTE pose après l'avoir fait taper dans sa fenêtre native (le pont refuse `mot` venu de la page).
"""
from .commun import ID, Refus, arguments, dans, elements, id_ou_rien, ident, ligne, moment, naturel, objet, parmi, texte

CATEGORIES = ("identity", "preference", "baseline", "device", "pattern", "correction")
TEXTE_MAX = 500
FAITS_MAX, OUBLIES_MAX = 500, 100
MOT = "EFFACER"
JETON_S = 60
PORTES = ("site", "telephone", "mur", "voix", "bureau", "autoradio", "tablette", "montre", "oreille")


def _fait(f):
    if not isinstance(f, dict) or id_ou_rien(f.get("id")) is None:
        return None
    return {"id": f["id"], "texte": ligne(f.get("texte"), TEXTE_MAX), "categorie": dans(f.get("categorie"), CATEGORIES, "preference"),
            "a": moment(f.get("cree")), "porte": dans(objet(f.get("origine")).get("porte"), PORTES, "")}


def _oubli(f):
    if not isinstance(f, dict) or id_ou_rien(f.get("id")) is None:
        return None
    return {"id": f["id"], "texte": ligne(f.get("texte"), TEXTE_MAX), "a": moment(f.get("oublieA"))}


def _lire(p, requete, ecrire):
    a = arguments(requete, q=texte(200, 0), categorie=parmi(*CATEGORIES))
    r = p.site("GET", "/site/app/memoire", question={k: a[k] for k in ("q", "categorie") if a.get(k)}, maxi=1024 * 1024)
    return {"ok": True, "faits": elements(r.get("faits"), _fait, FAITS_MAX), "oublies": elements(r.get("oublies"), _oubli, OUBLIES_MAX),
            "apprentissage": dans(r.get("apprentissage"), ("explicit", "auto"), "explicit"), "filsSeuls": naturel(r.get("filsSeuls"), 100000)}


def _id_rendu(r) -> str:
    if id_ou_rien(r.get("id")) is None:
        raise Refus("igor_indisponible")
    return r["id"]


def _ajouter(p, requete, ecrire):
    a = arguments(requete, texte=texte(TEXTE_MAX, 2), categorie=parmi(*CATEGORIES))
    if "texte" not in a or "categorie" not in a:
        raise ValueError("texte et catégorie")
    return {"ok": True, "id": _id_rendu(p.site("POST", "/site/app/memoire", {"texte": a["texte"], "categorie": a["categorie"]}))}


def _corriger(p, requete, ecrire):
    a = arguments(requete, id=ident, texte=texte(TEXTE_MAX, 2), categorie=parmi(*CATEGORIES))
    corps = {k: a[k] for k in ("texte", "categorie") if k in a}
    if not corps:
        raise ValueError("rien à corriger")
    return {"ok": True, "id": _id_rendu(p.site("PATCH", f"/site/app/memoire/{ident(a.get('id'))}", corps))}


def _oublier(p, requete, ecrire):
    a = arguments(requete, id=ident)
    p.site("DELETE", f"/site/app/memoire/{ident(a.get('id'))}")
    return {"ok": True}


def _rendre(p, requete, ecrire):
    a = arguments(requete, id=ident)
    return {"ok": True, "id": _id_rendu(p.site("POST", f"/site/app/memoire/oublies/{ident(a.get('id'))}/rendre", {}))}


def _effacer(p, requete, ecrire):
    arguments(requete)
    p.jeton_effacement = None
    r = p.site("POST", "/site/app/memoire/effacement", {})
    jeton = r.get("jeton")
    if not isinstance(jeton, str) or ID.match(jeton) is None:
        raise Refus("igor_indisponible")
    maintenant = p.maintenant_ms()
    expire = moment(r.get("expire"))
    p.jeton_effacement = (jeton, min(expire if expire is not None else maintenant, maintenant + JETON_S * 1000))
    return {"ok": True, "nombre": naturel(r.get("nombre"), 1000000)}


def _mot(v) -> str:
    if v != MOT:
        raise ValueError("mot")
    return v


def _confirmer(p, requete, ecrire):
    if arguments(requete, mot=_mot).get("mot") != MOT:
        raise ValueError("mot")
    garde, p.jeton_effacement = p.jeton_effacement, None        # une seule fois, quoi qu'il arrive ensuite
    if garde is None or p.maintenant_ms() >= garde[1]:
        raise Refus("expire")
    r = p.site("POST", "/site/app/memoire/effacement/confirmer", {"jeton": garde[0], "mot": MOT})
    return {"ok": True, "efface": naturel(r.get("efface"), 1000000)}


COMMANDES = {"memoire": _lire, "memoire_ajouter": _ajouter, "memoire_corriger": _corriger, "memoire_oublier": _oublier,
             "memoire_rendre": _rendre, "memoire_effacer": _effacer, "memoire_effacer_confirmer": _confirmer}

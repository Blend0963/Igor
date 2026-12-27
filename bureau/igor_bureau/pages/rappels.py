"""La page « Rappels » : la liste, créer, modifier, suspendre, supprimer, « Essayer » (le site en compte trois par
minute). D'ici on ne crée ni tâche (Igor qui agit), ni rappel commun, ni note attachée : cela reste sur le site."""
from .commun import Refus, arguments, dans, elements, entier, id_ou_rien, ident, ligne, liste, moment, nul_ou, objet, parmi, texte

RAPPELS_MAX = 100
TEXTE_MAX = 2000
OU = ("telephone", "autoradio", "maison")
TOUS = ("jour", "semaine", "mois")
INSTANT = entier(1, 10 ** 14)


def _repete_lu(v):
    v = objet(v)
    if v.get("tous") not in TOUS:
        return None
    jours = sorted({j for j in (v.get("jours") if isinstance(v.get("jours"), list) else []) if isinstance(j, int) and not isinstance(j, bool) and 1 <= j <= 7})
    return {"tous": v["tous"], **({"jours": jours} if jours and v["tous"] == "semaine" else {})}


def _rappel(r):
    if not isinstance(r, dict) or id_ou_rien(r.get("id")) is None:
        return None
    return {"id": r["id"], "texte": ligne(r.get("texte"), TEXTE_MAX), "quand": moment(r.get("quand")), "repete": _repete_lu(r.get("repete")),
            "ou": [o for o in OU if o in (r.get("ou") if isinstance(r.get("ou"), list) else [])], "etat": dans(r.get("etat"), ("actif", "suspendu", "passe"), "actif"),
            "commun": r.get("commun") is True, "sorte": dans(r.get("sorte"), ("rappel", "tache"), "rappel"), "resume": r.get("resume") is True,
            "suspenduJusqua": moment(r.get("suspenduJusqua")), "derniereFois": moment(r.get("derniereFois")),
            # Le texte d'une erreur et le détail d'une condition (un nom d'appareil de la maison) ne passent pas : seulement « il y en a une ».
            "erreur": bool(r.get("derniereErreur")), "condition": isinstance(r.get("condition"), dict), "aMoi": r.get("aMoi") is True}


def _repete(v) -> dict:
    if not isinstance(v, dict) or set(v) - {"tous", "jours"} or v.get("tous") not in TOUS:
        raise ValueError("répétition")
    if "jours" not in v:
        return {"tous": v["tous"]}
    return {"tous": v["tous"], "jours": liste(entier(1, 7), 7, 1)(v["jours"])}


def _lire(p, requete, ecrire):
    arguments(requete)
    return {"ok": True, "rappels": elements(p.site("GET", "/site/app/rappels", maxi=512 * 1024).get("rappels"), _rappel, RAPPELS_MAX)}


def _creer(p, requete, ecrire):
    a = arguments(requete, texte=texte(TEXTE_MAX, 1, True), quand=INSTANT, repete=_repete, ou=liste(parmi(*OU), 3, 1))
    if "texte" not in a or "quand" not in a:
        raise ValueError("texte et quand")
    identifiant = id_ou_rien(p.site("POST", "/site/app/rappels", a).get("id"))
    if identifiant is None:
        raise Refus("igor_indisponible")
    return {"ok": True, "id": identifiant}


def _modifier(p, requete, ecrire):
    a = arguments(requete, id=ident, texte=texte(TEXTE_MAX, 1, True), quand=INSTANT, repete=nul_ou(_repete), ou=liste(parmi(*OU), 3, 1),
                  etat=parmi("actif", "suspendu"), suspenduJusqua=nul_ou(INSTANT))
    identifiant = ident(a.pop("id", None))
    if not a:
        raise ValueError("rien à modifier")
    rappel = _rappel(p.site("PATCH", f"/site/app/rappels/{identifiant}", a).get("rappel"))
    if rappel is None:
        raise Refus("igor_indisponible")
    return {"ok": True, "rappel": rappel}


def _supprimer(p, requete, ecrire):
    a = arguments(requete, id=ident)
    p.site("DELETE", f"/site/app/rappels/{ident(a.get('id'))}")
    return {"ok": True}


def _essayer(p, requete, ecrire):
    a = arguments(requete, id=ident)
    r = p.site("POST", f"/site/app/rappels/{ident(a.get('id'))}/essai", {})
    return {"ok": True, **{o: r.get(o) is True for o in OU}}


COMMANDES = {"rappels": _lire, "rappel_creer": _creer, "rappel_modifier": _modifier, "rappel_supprimer": _supprimer, "rappel_essayer": _essayer}

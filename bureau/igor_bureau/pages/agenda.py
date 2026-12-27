"""La page « Agenda » : les calendriers, les événements d'une période (100 jours au plus), créer, modifier, supprimer
(avec la portée pour une série). Jamais un chemin CalDAV ni un jeton : seulement les champs connus d'un calendrier."""
import datetime
import re

from .commun import (ID, JOUR, MOMENT, Refus, arguments, bloc, booleen, elements, entier, id_ou_rien, ident, ligne, moment, motif, nombre, nul_ou,
                     parmi, texte)

JOURS_MAX = 100
OCCURRENCES_MAX = 500
CALENDRIERS_MAX = 40
PORTEES = ("celle_ci", "suivantes", "serie")
COULEUR = re.compile(r"\A#[0-9a-fA-F]{6}\Z")
FUSEAU = re.compile(r"\A[A-Za-z_]+(/[A-Za-z_+-]+){0,2}\Z")
ALERTE_MAX = 40_320


def _fuseau(v) -> str:
    return v if isinstance(v, str) and len(v) <= 60 and FUSEAU.match(v) else ""


def _calendrier(c):
    if not isinstance(c, dict) or id_ou_rien(c.get("id")) is None:
        return None
    couleur = c.get("couleur")
    return {"id": c["id"], "nom": ligne(c.get("nom"), 60), "couleur": couleur if isinstance(couleur, str) and COULEUR.match(couleur) else None,
            "ecriture": c.get("ecriture") is True, "montre": c.get("montre") is True, "defaut": c.get("defaut") is True}


def _occurrence(o):
    if not isinstance(o, dict) or id_ou_rien(o.get("id")) is None or moment(o.get("debut")) is None:
        return None
    alerte = nombre(o.get("alerteMin"), 0, ALERTE_MAX)
    return {"id": o["id"], "evenement": id_ou_rien(o.get("evenement")), "calendrier": id_ou_rien(o.get("calendrier")), "titre": ligne(o.get("titre"), 400),
            "debut": moment(o["debut"]), "fin": moment(o.get("fin")), "journee": o.get("journee") is True, "lieu": ligne(o.get("lieu"), 400),
            "notes": bloc(o.get("notes"), 4000), "alerteMin": int(alerte) if alerte is not None else None, "recurrent": o.get("recurrent") is True,
            "enAttente": o.get("enAttente") is True, "lectureSeule": o.get("lectureSeule") is True}


def _calendriers(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", "/site/app/agenda/calendriers")
    return {"ok": True, "fuseau": _fuseau(r.get("fuseau")), "calendriers": elements(r.get("calendriers"), _calendrier, CALENDRIERS_MAX)}


def _jour(v) -> str:
    if not isinstance(v, str) or JOUR.match(v) is None:
        raise ValueError("jour")
    datetime.date.fromisoformat(v)          # un vrai jour (ValueError sinon)
    return v


def _lire(p, requete, ecrire):
    a = arguments(requete, de=_jour, a=_jour)
    if "de" not in a or "a" not in a:
        raise ValueError("de et a")
    ecart = (datetime.date.fromisoformat(a["a"]) - datetime.date.fromisoformat(a["de"])).days
    if not 0 <= ecart < JOURS_MAX:
        raise ValueError("100 jours au plus")
    r = p.site("GET", "/site/app/agenda/evenements", question={"de": a["de"], "a": a["a"]}, maxi=2 * 1024 * 1024)
    return {"ok": True, "fuseau": _fuseau(r.get("fuseau")), "occurrences": elements(r.get("occurrences"), _occurrence, OCCURRENCES_MAX)}


def _rendue(r) -> dict:
    o = _occurrence(r.get("occurrence"))
    if o is None:
        raise Refus("igor_indisponible")
    return {"ok": True, "occurrence": o}


CHAMPS = dict(titre=texte(400), debut=motif(MOMENT), fin=motif(MOMENT), lieu=texte(400, 0), notes=texte(4000, 0, True))


def _ajouter(p, requete, ecrire):
    a = arguments(requete, **CHAMPS, journee=booleen, calendrier=motif(ID), alerteMin=entier(0, ALERTE_MAX))
    if "titre" not in a or "debut" not in a:
        raise ValueError("titre et début")
    return _rendue(p.site("POST", "/site/app/agenda/evenements", a))


def _modifier(p, requete, ecrire):
    a = arguments(requete, id=ident, **CHAMPS, alerteMin=nul_ou(entier(0, ALERTE_MAX)), portee=parmi(*PORTEES))
    identifiant = ident(a.pop("id", None))
    if not [k for k in a if k != "portee"]:
        raise ValueError("rien à modifier")
    return _rendue(p.site("PATCH", f"/site/app/agenda/evenements/{identifiant}", a))


def _supprimer(p, requete, ecrire):
    a = arguments(requete, id=ident, portee=parmi(*PORTEES))
    p.site("DELETE", f"/site/app/agenda/evenements/{ident(a.get('id'))}", question={"portee": a["portee"]} if "portee" in a else None)
    return {"ok": True}


COMMANDES = {"agenda_calendriers": _calendriers, "agenda": _lire, "agenda_ajouter": _ajouter, "agenda_modifier": _modifier, "agenda_supprimer": _supprimer}

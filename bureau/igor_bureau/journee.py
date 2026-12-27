"""Le panneau de l'heure de la surcouche (croquis 221) : ce qu'il lit d'Igor, et rien d'autre.

    {"commande":"heure","quoi":"agenda","de":"AAAA-MM-JJ","a":"AAAA-MM-JJ"}
        -> {"ok":true,"occurrences":[{"titre","debut","fin","journee","lieu","couleur"}]}    (100 jours, 500 au plus)
    {"commande":"heure","quoi":"rappels"}  -> {"ok":true,"rappels":[{"texte","quand"}]}    (les actifs, 20 au plus, par heure)
    {"commande":"heure","quoi":"meteo"}    -> {"ok":true,"jours":[{"date","min","max","code"}]}   (la maison, 4 au plus)

LECTURE seule, par les mêmes routes et sous les mêmes gardes que les pages d'Igor en fenêtre (pages/__init__.py) :
refusé écran verrouillé et pour un PC borné ; rien n'est gardé ni journalisé. Ni notes d'un rendez-vous, ni
identifiant, ni nom de calendrier, ni position de la maison n'arrivent à la surcouche."""
from .pages import agenda, rappels
from .pages.commun import JOUR, elements, nombre, objet

RAPPELS_MAX = 20
JOURS_METEO = 4


def _agenda(p, requete, ecrire):
    lu = agenda.COMMANDES["agenda"](p, requete, ecrire)
    calendriers = {c["id"]: c for c in agenda.COMMANDES["agenda_calendriers"](p, {}, ecrire)["calendriers"]}
    propres = []
    for o in lu["occurrences"]:
        c = calendriers.get(o["calendrier"])
        if c is not None and not c["montre"]:
            continue                                    # un calendrier masqué dans l'agenda l'est aussi ici
        propres.append({cle: o[cle] for cle in ("titre", "debut", "fin", "journee", "lieu")} | {"couleur": c["couleur"] if c else None})
    return {"ok": True, "occurrences": propres}


def _rappels(p, requete, ecrire):
    lus = [r for r in rappels.COMMANDES["rappels"](p, requete, ecrire)["rappels"] if r["etat"] == "actif" and r["quand"] is not None
           and not r["condition"]]           # sous condition, « quand » n'est que la fin de la surveillance, pas une heure
    lus.sort(key=lambda r: r["quand"])
    return {"ok": True, "rappels": [{"texte": r["texte"][:200], "quand": r["quand"]} for r in lus[:RAPPELS_MAX]]}


def _jour(j):
    if not isinstance(j, dict) or not isinstance(j.get("date"), str) or JOUR.match(j["date"]) is None:
        return None
    code = nombre(j.get("code"), 0, 99)
    return {"date": j["date"], "min": nombre(j.get("min"), -90, 70), "max": nombre(j.get("max"), -90, 70), "code": int(code) if code is not None else None}


def _meteo(p, requete, ecrire):
    if requete:
        raise ValueError("argument inconnu")
    r = objet(p.site("GET", "/site/app/meteo", question={"lieu": "maison"}, maxi=256 * 1024))
    return {"ok": True, "jours": elements(r.get("jours"), _jour, JOURS_METEO)}


PARTIES = {"agenda": _agenda, "rappels": _rappels, "meteo": _meteo}


def commander(pages, requete: dict, ecrire) -> dict:
    quoi = requete.get("quoi")
    partie = PARTIES.get(quoi) if isinstance(quoi, str) else None
    if partie is None:
        return {"ok": False, "erreur": "requete_invalide"}
    return pages.garder(partie, {k: v for k, v in requete.items() if k not in ("commande", "quoi")}, ecrire)

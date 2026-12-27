"""La page « Coûts » : le mois (et les mois passés) par porte et par modèle, les tarifs en lecture, et le seuil
d'alerte, seul réglage modifiable d'ici. Aucune commande n'écrit les tarifs."""
from .commun import JOUR, MOIS, arguments, elements, ligne, motif, naturel, nombre

EUR = 1e7


def _eur(v):
    return nombre(v, 0, EUR)


def _porte(x):
    return {"porte": ligne(x.get("porte"), 40), "eur": _eur(x.get("eur")) or 0} if isinstance(x, dict) and ligne(x.get("porte"), 40) else None


def _modele(x):
    if not isinstance(x, dict) or not ligne(x.get("modele"), 80):
        return None
    return {"modele": ligne(x["modele"], 80), "eur": _eur(x.get("eur")) or 0, "appels": naturel(x.get("appels")), "sansTarif": x.get("sansTarif") is True, "local": x.get("local") is True}


def _jour(x):
    return {"jour": x["jour"], "eur": _eur(x.get("eur")) or 0} if isinstance(x, dict) and isinstance(x.get("jour"), str) and JOUR.match(x["jour"]) else None


def _mois(x):
    return {"mois": x["mois"], "eur": _eur(x.get("eur")) or 0} if isinstance(x, dict) and isinstance(x.get("mois"), str) and MOIS.match(x["mois"]) else None


def _lire(p, requete, ecrire):
    a = arguments(requete, mois=motif(MOIS))
    r = p.site("GET", "/site/app/couts", question={"mois": a["mois"]} if "mois" in a else None, maxi=256 * 1024)
    mois = r.get("mois")
    return {"ok": True, "mois": mois if isinstance(mois, str) and MOIS.match(mois) else None, "total": _eur(r.get("total")) or 0, "alerte": _eur(r.get("alerte")),
            "enCours": r.get("enCours") is True, "projection": _eur(r.get("projection")), "precedent": _eur(r.get("precedent")), "appels": naturel(r.get("appels")),
            "parPorte": elements(r.get("parPorte"), _porte, 20), "parModele": elements(r.get("parModele"), _modele, 50), "parJour": elements(r.get("parJour"), _jour, 31),
            "douzeMois": elements(r.get("douzeMois"), _mois, 12)}


def _tarif(x):
    if not isinstance(x, dict) or not ligne(x.get("modele"), 80):
        return None
    return {"modele": ligne(x["modele"], 80), "entree": nombre(x.get("entree"), 0, 1000), "sortie": nombre(x.get("sortie"), 0, 1000), "vous": x.get("origine") == "vous"}


def _tarifs(p, requete, ecrire):
    arguments(requete)
    return {"ok": True, "tarifs": elements(p.site("GET", "/site/app/couts/tarifs", maxi=256 * 1024).get("tarifs"), _tarif, 50)}


def _montant(v):
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 < v <= 100_000:
        raise ValueError("montant")
    return v


def _alerte(p, requete, ecrire):
    a = arguments(requete, eur=_montant)
    if "eur" not in a:
        raise ValueError("eur")
    return {"ok": True, "alerte": _eur(p.site("PUT", "/site/app/couts/alerte", {"eur": a["eur"]}).get("alerte"))}


COMMANDES = {"couts": _lire, "couts_tarifs": _tarifs, "couts_alerte": _alerte}

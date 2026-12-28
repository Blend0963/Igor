"""La page « Bourse » : les valeurs suivies, la courbe d'une valeur, chercher et suivre, les titres d'une valeur, et le
portefeuille EN LECTURE (aucune commande ne l'écrit). Aucun lien ne passe : un titre est un texte, sa source, son heure."""
import re

from .commun import arguments, elements, ligne, liste, naturel, nombre, objet, parmi, texte

PERIODES = ("jour", "3jours", "semaine", "mois", "6mois", "an", "5ans")
VALEURS_MAX = 8
NOM_MAX = 40
POINTS_MAX = 600
MINI_MAX = 60
PRIX = 1e12
JOUR = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


def _echantillon(points: list, maxi: int) -> list:
    """`maxi` points au plus, régulièrement espacés, le dernier compris."""
    if len(points) <= maxi:
        return points
    pas = (len(points) - 1) / (maxi - 1)
    return [points[round(i * pas)] for i in range(maxi)]


def _valeur(v):
    if not isinstance(v, dict) or not ligne(v.get("nom"), NOM_MAX) or nombre(v.get("cours"), 0, PRIX) is None:
        return None
    mini = [x for x in (v.get("mini") if isinstance(v.get("mini"), list) else [])[:4000] if nombre(x, 0, PRIX) is not None]
    return {"nom": ligne(v["nom"], NOM_MAX), "symbole": ligne(v.get("symbole"), 20), "cours": v["cours"], "devise": ligne(v.get("devise"), 8),
            "variation": nombre(v.get("variation_pct"), -1000, 100000), "ouvert": v.get("ouvert") is True, "valeur_du": v["valeur_du"] if isinstance(v.get("valeur_du"), str) and JOUR.fullmatch(v["valeur_du"]) else None, "mini": _echantillon(mini, MINI_MAX)}


def _noms(v, maxi: int = VALEURS_MAX) -> list:
    return [n for n in (ligne(x, NOM_MAX) for x in (v if isinstance(v, list) else [])[:4 * maxi]) if n][:maxi]


def _titre(t):
    if not isinstance(t, dict) or not ligne(t.get("titre"), 300):
        return None
    return {"titre": ligne(t["titre"], 300), "source": ligne(t.get("source"), 80), "quand": ligne(t.get("quand"), 40) or None}


def _lire(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", "/site/app/bourse", maxi=512 * 1024)
    return {"ok": True, "valeurs": elements(r.get("valeurs"), _valeur, VALEURS_MAX), "favoris": _noms(r.get("favoris")), "introuvables": _noms(r.get("introuvables")), "periodes": list(PERIODES)}


def _point(x):
    if not isinstance(x, dict) or nombre(x.get("t"), 0, 1e14) is None or nombre(x.get("c"), 0, PRIX) is None:
        return None
    return {"t": x["t"], "c": x["c"]}


def _serie(p, requete, ecrire):
    a = arguments(requete, nom=texte(NOM_MAX), periode=parmi(*PERIODES))
    if "nom" not in a or "periode" not in a:
        raise ValueError("nom et période")
    r = p.site("GET", "/site/app/bourse/serie", question={"nom": a["nom"], "periode": a["periode"]}, maxi=2 * 1024 * 1024)
    points = [x for x in (_point(x) for x in (r.get("points") if isinstance(r.get("points"), list) else [])[:20000]) if x is not None]
    return {"ok": True, "serie": {"nom": ligne(r.get("nom"), NOM_MAX) or a["nom"], "symbole": ligne(r.get("symbole"), 20), "devise": ligne(r.get("devise"), 8),
                                  "cours": nombre(r.get("cours"), 0, PRIX), "variation": nombre(r.get("variation_pct"), -1000, 100000), "ouvert": r.get("ouvert") is True,
                                  "periode": a["periode"], "points": _echantillon(points, POINTS_MAX)}}


def _resultat(x):
    if not isinstance(x, dict) or not ligne(x.get("valeur"), NOM_MAX):
        return None
    return {"valeur": ligne(x["valeur"], NOM_MAX), "nom": ligne(x.get("nom"), 80), "place": ligne(x.get("place"), 40), "type": ligne(x.get("type"), 30)}


def _chercher(p, requete, ecrire):
    a = arguments(requete, q=texte(NOM_MAX))
    if "q" not in a:
        raise ValueError("q")
    return {"ok": True, "resultats": elements(p.site("GET", "/site/app/bourse/chercher", question={"q": a["q"]}).get("resultats"), _resultat, 6)}


def _actus(p, requete, ecrire):
    a = arguments(requete, nom=texte(NOM_MAX))
    if "nom" not in a:
        raise ValueError("nom")
    return {"ok": True, "actus": elements(p.site("GET", "/site/app/bourse/actus", question={"nom": a["nom"]}).get("actus"), _titre, 6)}


def _ligne(l):
    if not isinstance(l, dict) or not ligne(l.get("valeur"), NOM_MAX):
        return None
    return {"valeur": ligne(l["valeur"], NOM_MAX), "devise": ligne(l.get("devise"), 8),
            **{k: nombre(l.get(k), -PRIX, PRIX) for k in ("parts", "prixUnitaire", "investi", "valeurActuelle", "plusValue", "plusValuePct", "jourPct")}}


def _portefeuille(p, requete, ecrire):
    arguments(requete)
    f = objet(p.site("GET", "/site/app/bourse/portefeuille").get("portefeuille"))
    total = f.get("total")
    return {"ok": True, "portefeuille": {
        "lignes": elements(f.get("lignes"), _ligne, VALEURS_MAX), "manquantes": naturel(f.get("manquantes"), 100), "devise": ligne(f.get("devise"), 8),
        "total": {k: nombre(total.get(k), -PRIX, PRIX) for k in ("investi", "valeur", "plusValue", "plusValuePct", "jourPct")} if isinstance(total, dict) else None}}


def _suivre(p, requete, ecrire):
    a = arguments(requete, valeurs=liste(texte(NOM_MAX), VALEURS_MAX))
    if "valeurs" not in a:
        raise ValueError("valeurs")
    return {"ok": True, "favoris": _noms(p.site("PUT", "/site/app/bourse/valeurs", {"valeurs": a["valeurs"]}).get("favoris"))}


COMMANDES = {"bourse": _lire, "bourse_serie": _serie, "bourse_chercher": _chercher, "bourse_actus": _actus, "bourse_portefeuille": _portefeuille, "bourse_suivre": _suivre}

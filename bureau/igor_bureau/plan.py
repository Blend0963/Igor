"""Le plan de la maison pour la maquette de la fenêtre « Maison » : ce que le site rend, revalidé ici.

Le site n'est pas cru sur parole : le plan n'est gardé que s'il a exactement la forme de `site/mur/plan.ts` (mêmes
champs, mêmes bornes, mêmes comptes, tout dans le cadre). Un champ en trop, un nombre hors bornes, un mur de trop, un
nom à caractère de contrôle, une entité mal formée : le plan entier est refusé (None) et la fenêtre marche sans maquette.
Ce qui sort d'ici est reconstruit champ par champ : rien de ce que le site ajouterait ne passe la prise.

« Placer » : la page n'envoie que ce qui a bougé (`changements_propres`) ; `appliquer` le pose sur le dernier plan lu
et rend le corps entier de `PUT /site/app/toile/plan` ({rev, emplacements, meubles}).
"""
import math
import re

from .texte import texte_net

N = (-50, 4000)
HAUTEUR = (0, 400)
MURS_MAX, OMBRES_MAX, MEUBLES_MAX, BOITES_MAX, PIECES_MAX, PLACES_MAX = 80, 20, 60, 20, 30, 120
NOM_MAX = 40
REV_MAX = 64
ENTITE = re.compile(r"^(?:(?:light|switch|fan|cover|media_player|climate|humidifier|vacuum)\.[a-z0-9_]+|igor\.voix)$")
REV = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
CHAMPS = {"v", "cadre", "hauteur", "murs", "ombres", "fenetre", "plante", "meubles", "pieces", "emplacements"}


class PlanFaux(ValueError):
    """Le plan (ou un changement) n'a pas la forme attendue."""


def _n(v, bornes=N):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not bornes[0] <= v <= bornes[1]:
        raise PlanFaux("nombre hors bornes")
    return v


def _rect(r):
    if not isinstance(r, list) or len(r) != 4:
        raise PlanFaux("rectangle")
    r = [_n(v) for v in r]
    if not (r[2] > r[0] and r[3] > r[1]):
        raise PlanFaux("rectangle vide")
    return r


def _boite(b):
    if not isinstance(b, list) or len(b) != 7:
        raise PlanFaux("boîte")
    b = _rect(b[:4]) + [_n(b[4], HAUTEUR), _n(b[5], HAUTEUR), _n(b[6], (0.1, 3))]
    if not b[5] > b[4]:
        raise PlanFaux("boîte plate")
    return b


def _nom(v):
    if not isinstance(v, str) or not v.strip() or len(v.strip()) > NOM_MAX or texte_net(v) != v or "\n" in v or "\t" in v:
        raise PlanFaux("nom")
    return v.strip()


def _liste(v, maxi, mini=0):
    if not isinstance(v, list) or not mini <= len(v) <= maxi:
        raise PlanFaux("liste")
    return v


def _objet(v, permis, requis=()):
    if not isinstance(v, dict) or not set(v) <= set(permis) or not set(requis) <= set(v):
        raise PlanFaux("forme")
    return v


def entite_valide(e) -> bool:
    return isinstance(e, str) and len(e) <= 120 and ENTITE.match(e) is not None


def _place(e):
    e = _objet(e, ("x", "y", "z"), ("x", "y", "z"))
    return {"x": _n(e["x"]), "y": _n(e["y"]), "z": _n(e["z"], HAUTEUR)}


def _emplacements(v):
    if not isinstance(v, dict) or len(v) > PLACES_MAX or not all(entite_valide(k) for k in v):
        raise PlanFaux("emplacements")
    return {k: _place(e) for k, e in v.items()}


def _dans(c, r) -> bool:
    return r[0] >= c[0] and r[1] >= c[1] and r[2] <= c[2] and r[3] <= c[3]


def _verifier_cadre(p) -> None:
    c = p["cadre"]
    rects = p["murs"] + p.get("ombres", []) + [b for m in p["meubles"] for b in m["boites"]] + ([p["fenetre"]] if "fenetre" in p else [])
    if not all(_dans(c, r) for r in rects):
        raise PlanFaux("hors du cadre")
    f = p.get("fenetre")
    if f and f[0] != c[0] and f[1] != c[1] and f[2] != c[2] and f[3] != c[3]:
        raise PlanFaux("fenêtre")
    if "plante" in p and not _dans(c, p["plante"] * 2):
        raise PlanFaux("plante")
    if not all(_dans(c, [e["x"], e["y"], e["x"], e["y"]]) for e in p["emplacements"].values()):
        raise PlanFaux("place hors du cadre")


def plan_propre(x) -> dict | None:
    """Le plan validé et reconstruit, ou None."""
    try:
        x = _objet(x, CHAMPS, ("v", "cadre", "hauteur", "murs", "meubles", "emplacements"))
        if x["v"] != 1 or isinstance(x["v"], bool):
            raise PlanFaux("version")
        cadre = _rect(x["cadre"])
        if not all(300 <= l <= 1800 for l in (cadre[2] - cadre[0], cadre[3] - cadre[1])):
            raise PlanFaux("cadre")
        p = {"v": 1, "cadre": cadre, "hauteur": _n(x["hauteur"], (40, 300)), "murs": [_rect(m) for m in _liste(x["murs"], MURS_MAX)]}
        if "ombres" in x:
            p["ombres"] = [_rect(m) for m in _liste(x["ombres"], OMBRES_MAX)]
        if "fenetre" in x:
            p["fenetre"] = _rect(x["fenetre"])
        if "plante" in x:
            p["plante"] = [_n(v) for v in _liste(x["plante"], 2, 2)]
        meubles = []
        for m in _liste(x["meubles"], MEUBLES_MAX):
            m = _objet(m, ("nom", "fixe", "boites"), ("nom", "boites"))
            meuble = {"nom": _nom(m["nom"])}
            if "fixe" in m:
                if not isinstance(m["fixe"], bool):
                    raise PlanFaux("fixe")
                meuble["fixe"] = m["fixe"]
            meuble["boites"] = [_boite(b) for b in _liste(m["boites"], BOITES_MAX, 1)]
            meubles.append(meuble)
        p["meubles"] = meubles
        if "pieces" in x:
            p["pieces"] = [{"nom": _nom(q["nom"]), "boite": _rect(q["boite"])} for q in (_objet(q, ("nom", "boite"), ("nom", "boite")) for q in _liste(x["pieces"], PIECES_MAX))]
        p["emplacements"] = _emplacements(x["emplacements"])
        _verifier_cadre(p)
        return p
    except (PlanFaux, RecursionError):
        return None


def rev_propre(rev) -> str:
    if not isinstance(rev, str) or not REV.match(rev):
        raise PlanFaux("rev")
    return rev


def changements_propres(requete) -> dict:
    """Ce que la page a bougé : `{rev, emplacements: {id: {x, y, z} | None}, meubles: [{m, b, boite}]}`, ou `PlanFaux`."""
    if not isinstance(requete, dict):
        raise PlanFaux("forme")
    places = requete.get("emplacements", {})
    if not isinstance(places, dict) or len(places) > PLACES_MAX or not all(entite_valide(k) for k in places):
        raise PlanFaux("emplacements")
    meubles, vus = [], set()
    for c in _liste(requete.get("meubles", []), MEUBLES_MAX * BOITES_MAX):
        c = _objet(c, ("m", "b", "boite"), ("m", "b", "boite"))
        m, b = c["m"], c["b"]
        if isinstance(m, bool) or isinstance(b, bool) or not isinstance(m, int) or not isinstance(b, int) or not (0 <= m < MEUBLES_MAX and 0 <= b < BOITES_MAX) or (m, b) in vus:
            raise PlanFaux("meuble")
        vus.add((m, b))
        meubles.append({"m": m, "b": b, "boite": _rect(c["boite"])})
    return {"rev": rev_propre(requete.get("rev")), "emplacements": {k: (None if e is None else _place(e)) for k, e in places.items()}, "meubles": meubles}


def appliquer(plan: dict, changements: dict) -> dict:
    """Le corps entier de l'écriture : les places du plan lu, celles qui ont bougé posées dessus, et la boîte au sol de
    chaque meuble. Un meuble `fixe`, un rang qui n'existe pas, une place hors du cadre : `PlanFaux`, rien ne part."""
    places = dict(plan["emplacements"])
    for k, e in changements["emplacements"].items():
        if e is None:
            places.pop(k, None)
        else:
            places[k] = e
    if len(places) > PLACES_MAX:
        raise PlanFaux("trop de places")
    meubles = [[list(b[:4]) for b in m["boites"]] for m in plan["meubles"]]
    for c in changements["meubles"]:
        if c["m"] >= len(meubles) or c["b"] >= len(meubles[c["m"]]) or plan["meubles"][c["m"]].get("fixe"):
            raise PlanFaux("meuble")
        meubles[c["m"]][c["b"]] = list(c["boite"])
    cadre = plan["cadre"]
    if not all(_dans(cadre, [e["x"], e["y"], e["x"], e["y"]]) for e in places.values()) or not all(_dans(cadre, b) for m in meubles for b in m):
        raise PlanFaux("hors du cadre")
    return {"rev": changements["rev"], "emplacements": places, "meubles": meubles}

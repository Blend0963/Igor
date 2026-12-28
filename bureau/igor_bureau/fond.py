"""Le fond de carte (page « Maison » et position du téléphone) : le dessin du quartier rendu par le site, en mètres autour
du point, réduit à sa forme avant d'atteindre une page. Des nombres entiers bornés et des noms de rues, rien d'autre ;
aucune coordonnée géographique n'y est. Rien n'est gardé ici."""
import re

from .maison import une_ligne

CHEMIN = "/site/app/bureau/fond"
FOND_MAX = 2 * 1024 * 1024 - 64 * 1024     # sous la borne du pont de la fenêtre (REPONSE_MAX, 2 Mio)
ETENDUE = 6000                             # une rue ou un bois peut dépasser le cadre, pas de plusieurs villes
POINTS_MAX = 60_000
FORMES_MAX = 20_000
NOM_MAX = 60
SIGNES = re.compile(r"[<>\\]")


def _suite(x, mini: int):
    """[x, y, x, y…] : des entiers bornés, `mini` points au moins ; ou None."""
    if not isinstance(x, list) or len(x) < 2 * mini or len(x) % 2 or any(type(v) is not int or not -ETENDUE <= v <= ETENDUE for v in x):
        return None
    return x


def fond_propre(d) -> dict | None:
    if not isinstance(d, dict) or type(d.get("rayon")) is not int or not 100 <= d["rayon"] <= 1500:
        return None
    r, points, formes = {"rayon": d["rayon"], "eau": [], "vert": [], "bati": [], "routes": []}, 0, 0
    for nom in ("routes", "eau", "vert", "bati"):
        for x in d.get(nom) if isinstance(d.get(nom), list) else []:
            if nom == "routes":
                suite = _suite(x.get("p"), 2) if isinstance(x, dict) and type(x.get("c")) is int and 0 <= x["c"] <= 4 else None
                propre, n = ({"c": x["c"], "p": suite}, len(suite) // 2) if suite else (None, 0)
                rue = SIGNES.sub("", une_ligne(x.get("n"), NOM_MAX)) if propre and isinstance(x.get("n"), str) else ""
                if rue:
                    propre["n"] = rue
            else:
                propre = [a for a in (_suite(a, 3) for a in x[:400]) if a] if isinstance(x, list) else []
                n = sum(len(a) // 2 for a in propre)
            if not propre:
                continue
            points, formes = points + n, formes + 1
            if points > POINTS_MAX or formes > FORMES_MAX:
                return r
            r[nom].append(propre)
    return r

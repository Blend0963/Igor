"""La base de marques d'Igor (conception `architecture/2026-12-20-sport-dans-igor-sport.md`, casier § 5) : une table
écrite à la main, rangée par sorte de matériel et par sport, au lieu de la recherche libre dans Wikidata.

Chaque fiche : le nom tel qu'on l'écrit, l'identifiant Wikidata quand il est connu (`qid`, sinon None), les sortes de
matériel et les sports. Le logo d'une marque ne vient que de sa fiche :
- avec `qid` : l'élément est relu chez Wikidata et sert seulement si son libellé (fr ou en) est bien le nom de la fiche
  (un identifiant faux ne donne jamais le logo d'autre chose) ;
- sans `qid`, ou si le libellé ne correspond pas : l'élément de Wikidata dont le libellé est exactement ce nom et qui
  porte un logo (P154), parmi les cinq premiers de la recherche du nom ;
- sinon pas de logo : l'application écrit le nom dans le style d'Igor.
Aucune image de logo n'est dans le dépôt (public, marques déposées). Les identifiants n'ont pas pu être vérifiés contre
Wikidata depuis l'atelier : la vérification par libellé ci-dessus est là pour ça.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

# Les sortes de matériel (clé → libellé), dans l'ordre où le casier les propose.
SORTES: dict[str, str] = {
    "chaussures": "Chaussures", "vetements": "Vêtements", "sac": "Sac", "batons": "Bâtons", "frontale": "Frontale",
    "montre": "Montre", "casque": "Casque", "velo": "Vélo", "tente": "Tente", "matelas": "Matelas",
    "couchage": "Sac de couchage", "rechaud": "Réchaud", "filtre": "Filtre à eau", "ski": "Ski", "peaux": "Peaux",
    "kayak": "Kayak", "pagaie": "Pagaie", "natation": "Natation",
}
# Les sports de la table : les catégories des séances (montre-etiquettes.ts) et quelques sports de montagne et d'eau.
SPORTS = ("course", "velo", "randonnee", "marche", "natation", "musculation", "ski", "escalade", "eau")

_C, _V, _R, _M, _N, _S, _E, _O = "course", "velo", "randonnee", "marche", "natation", "ski", "escalade", "eau"

# (nom, qid ou None, sortes, sports). Les identifiants donnés sont ceux dont l'atelier est sûr ; les autres sont None.
MARQUES: tuple[tuple[str, str | None, tuple[str, ...], tuple[str, ...]], ...] = (
    # Course, trail, chaussures et vêtements
    ("Salomon", None, ("chaussures", "vetements", "sac", "batons", "ski"), (_C, _R, _S)),
    ("Hoka", None, ("chaussures",), (_C, _R)),
    ("Asics", "Q327247", ("chaussures", "vetements"), (_C,)),
    ("Brooks", None, ("chaussures", "vetements"), (_C,)),
    ("Nike", "Q483915", ("chaussures", "vetements"), (_C, _M)),
    ("Adidas", "Q3895", ("chaussures", "vetements"), (_C, _M)),
    ("New Balance", "Q742988", ("chaussures", "vetements"), (_C, _M)),
    ("Puma", "Q157064", ("chaussures", "vetements"), (_C,)),
    ("Saucony", None, ("chaussures",), (_C,)),
    ("Mizuno", None, ("chaussures", "vetements"), (_C,)),
    ("Altra", None, ("chaussures",), (_C, _R)),
    ("La Sportiva", None, ("chaussures", "vetements"), (_C, _R, _E, _S)),
    ("Scarpa", None, ("chaussures",), (_R, _E, _S)),
    ("Merrell", None, ("chaussures",), (_R, _M)),
    ("Inov-8", None, ("chaussures",), (_C,)),
    ("Kiprun", None, ("chaussures", "vetements", "sac"), (_C,)),
    ("Raidlight", None, ("sac", "vetements"), (_C,)),
    ("Compressport", None, ("vetements",), (_C, _V)),
    # Randonnée, montagne, bivouac
    ("Quechua", None, ("vetements", "sac", "tente", "matelas", "couchage", "chaussures", "batons"), (_R, _M)),
    ("Forclaz", None, ("sac", "tente", "matelas", "couchage", "vetements"), (_R,)),
    ("Decathlon", "Q509349", ("vetements", "sac", "tente", "velo", "chaussures"), (_C, _V, _R, _M, _N, _S, _O)),
    ("The North Face", "Q152784", ("vetements", "sac", "tente", "couchage", "chaussures"), (_R, _S, _E)),
    ("Patagonia", None, ("vetements",), (_R, _S, _E)),
    ("Arc'teryx", None, ("vetements", "sac"), (_R, _S, _E)),
    ("Mammut", None, ("vetements", "sac", "chaussures"), (_R, _S, _E)),
    ("Millet", None, ("vetements", "sac", "chaussures"), (_R, _E, _S)),
    ("Lafuma", None, ("vetements", "sac", "couchage"), (_R,)),
    ("Columbia", None, ("vetements", "chaussures"), (_R, _M)),
    ("Lowa", None, ("chaussures",), (_R,)),
    ("Meindl", None, ("chaussures",), (_R,)),
    ("Osprey", None, ("sac",), (_R, _C)),
    ("Deuter", None, ("sac",), (_R, _V)),
    ("Gregory", None, ("sac",), (_R,)),
    ("Black Diamond", None, ("batons", "frontale", "vetements"), (_R, _E, _S, _C)),
    ("Leki", None, ("batons",), (_R, _C, _S)),
    ("Petzl", None, ("frontale", "casque"), (_R, _C, _E)),
    ("Silva", None, ("frontale",), (_C, _R)),
    ("Ledlenser", None, ("frontale",), (_R, _C)),
    ("MSR", None, ("tente", "rechaud", "filtre"), (_R,)),
    ("Big Agnes", None, ("tente", "matelas", "couchage"), (_R,)),
    ("Nemo", None, ("tente", "matelas", "couchage"), (_R,)),
    ("Hilleberg", None, ("tente",), (_R,)),
    ("Vaude", None, ("tente", "sac", "vetements"), (_R, _V)),
    ("Therm-a-Rest", None, ("matelas", "couchage"), (_R,)),
    ("Sea to Summit", None, ("matelas", "couchage"), (_R,)),
    ("Exped", None, ("matelas", "couchage"), (_R,)),
    ("Valandré", None, ("couchage",), (_R,)),
    ("Cumulus", None, ("couchage",), (_R,)),
    ("Jetboil", None, ("rechaud",), (_R,)),
    ("Primus", None, ("rechaud",), (_R,)),
    ("Optimus", None, ("rechaud",), (_R,)),
    ("Katadyn", None, ("filtre",), (_R,)),
    ("Sawyer", None, ("filtre",), (_R,)),
    ("LifeStraw", None, ("filtre",), (_R,)),
    # Montres et capteurs
    ("Garmin", None, ("montre",), (_C, _V, _R, _N, _S)),
    ("Suunto", None, ("montre",), (_C, _R, _S, _N)),
    ("Polar", None, ("montre",), (_C, _V)),
    ("Coros", None, ("montre",), (_C, _R)),
    ("Wahoo", None, ("montre",), (_V,)),
    # Vélo
    ("Specialized", None, ("velo", "casque", "chaussures"), (_V,)),
    ("Trek", None, ("velo",), (_V,)),
    ("Giant", None, ("velo",), (_V,)),
    ("Canyon", None, ("velo",), (_V,)),
    ("Cannondale", None, ("velo",), (_V,)),
    ("Scott", None, ("velo", "ski", "casque"), (_V, _S)),
    ("Lapierre", None, ("velo",), (_V,)),
    ("Btwin", None, ("velo", "casque"), (_V,)),
    ("Shimano", None, ("chaussures",), (_V,)),
    ("Giro", None, ("casque",), (_V, _S)),
    ("Abus", None, ("casque",), (_V,)),
    ("Kask", None, ("casque",), (_V,)),
    ("Endura", None, ("vetements",), (_V,)),
    ("Rapha", None, ("vetements",), (_V,)),
    # Ski
    ("Rossignol", None, ("ski", "chaussures", "batons"), (_S,)),
    ("Dynastar", None, ("ski",), (_S,)),
    ("Atomic", None, ("ski", "chaussures", "casque"), (_S,)),
    ("Fischer", None, ("ski", "chaussures"), (_S,)),
    ("Head", None, ("ski", "casque"), (_S,)),
    ("Völkl", None, ("ski",), (_S,)),
    ("Blizzard", None, ("ski",), (_S,)),
    ("K2", None, ("ski",), (_S,)),
    ("Dynafit", None, ("ski", "chaussures", "vetements", "peaux"), (_S, _C)),
    ("Pomoca", None, ("peaux",), (_S,)),
    ("Colltex", None, ("peaux",), (_S,)),
    ("Wedze", None, ("ski", "vetements", "casque"), (_S,)),
    # Eau
    ("Arena", None, ("natation",), (_N,)),
    ("Speedo", None, ("natation",), (_N,)),
    ("Nabaiji", None, ("natation",), (_N,)),
    ("Itiwit", None, ("kayak", "pagaie"), (_O,)),
    ("Perception", None, ("kayak",), (_O,)),
    ("Dagger", None, ("kayak",), (_O,)),
    ("Werner", None, ("pagaie",), (_O,)),
)

QID = re.compile(r"^Q[0-9]{1,12}$")
LISTE_MAX = 40


def plier(v: Any) -> str:
    """Un nom comparable : sans casse, sans accents, espaces simples."""
    s = unicodedata.normalize("NFKD", str(v or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", s).strip()


_PAR_NOM = {plier(n): (n, q, so, sp) for n, q, so, sp in MARQUES}


def _sortie(n: str, q: str | None, so: tuple[str, ...], sp: tuple[str, ...]) -> dict:
    return {"nom": n, "qid": q, "sortes": list(so), "sports": list(sp)}


def fiche(nom: Any) -> dict | None:
    """La fiche d'une marque de la table, par son nom (sans casse ni accents) ; None si elle n'y est pas."""
    m = _PAR_NOM.get(plier(nom))
    return _sortie(*m) if m else None


def liste(sorte: str | None = None, sport: str | None = None, q: str | None = None) -> list[dict]:
    """Les marques d'une sorte et d'un sport (facultatifs), celles dont un mot commence par `q` d'abord ; 40 au plus."""
    p = plier(q) if q else ""
    out = []
    for n, qid, so, sp in MARQUES:
        if sorte and sorte not in so:
            continue
        if sport and sport not in sp:
            continue
        nn = plier(n)
        if p and not (nn.startswith(p) or any(w.startswith(p) for w in nn.split(" ")) or p in nn):
            continue
        rang = 0 if not p or nn.startswith(p) else 1
        out.append((rang, nn, _sortie(n, qid, so, sp)))
    out.sort(key=lambda x: (x[0], x[1]))
    return [x[2] for x in out][:LISTE_MAX]


def libelle_correspond(entites: Any, qid: str, nom: str) -> bool:
    """Vrai si l'élément `qid` de wbgetentities a un libellé (fr ou en) qui est `nom` (plié)."""
    try:
        labels = entites["entities"][qid]["labels"]
    except (TypeError, KeyError):
        return False
    if not isinstance(labels, dict):
        return False
    for langue in ("fr", "en"):
        v = labels.get(langue)
        if isinstance(v, dict) and plier(v.get("value")) == plier(nom):
            return True
    return False


def exacts(recherche: Any, nom: str) -> list[str]:
    """Les Qid d'une recherche wbsearchentities dont le libellé est exactement `nom` (plié), 5 au plus."""
    try:
        res = recherche["search"]
    except (TypeError, KeyError):
        return []
    if not isinstance(res, list):
        return []
    out = []
    for x in res:
        if not isinstance(x, dict):
            continue
        q = str(x.get("id", ""))
        if QID.match(q) and plier(x.get("label")) == plier(nom) and q not in out:
            out.append(q)
    return out[:5]

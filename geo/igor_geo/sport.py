"""Igor Sport (croquis 148, 19 décembre 2026) : la partie pure des pistes de ski, des sommets et des logos.

- Pistes : les chemins et relations d'OSM `piste:type` = downhill (alpin), nordic (fond), skitour (rando), avec la
  couleur française de leur `piste:difficulty` (novice → vert, easy → bleu, intermediate → rouge, advanced, expert,
  freeride → noir) ; plus les remontées (`aerialway`). Mapbox n'a pas la difficulté : elle vient d'OSM.
- Sommets : `natural=peak|volcano` (nom ou altitude), cols (`mountain_pass=yes`, `natural=saddle` nommé), refuges
  (`tourism=alpine_hut|wilderness_hut`).
- Logos : la propriété P154 (logo) de Wikidata, l'image rendue en PNG de 256 px par Wikimedia Commons.

Les noms viennent du web : nettoyés par `texte` des Sorties (contrôles, bidi), coupés.
"""
from __future__ import annotations

import math
import re
from typing import Any
from urllib.parse import urlsplit

from .sorties import texte

COULEURS = {"vert": "#2E9B4E", "bleu": "#2E6FD8", "rouge": "#D7372F", "noir": "#1B1B1F", "": "#8A8F98"}
COULEUR_RANDO = "#E8833A"
COULEUR_REMONTEE = "#3A3A40"
NIVEAUX = {"novice": "vert", "easy": "bleu", "intermediate": "rouge", "advanced": "noir", "expert": "noir",
           "freeride": "noir", "extreme": "noir"}
SORTES = {"downhill": "alpin", "nordic": "fond", "skitour": "rando"}
REMONTEES = {"cable_car": "telepherique", "gondola": "telecabine", "mixed_lift": "telecabine", "chair_lift": "telesiege",
             "drag_lift": "teleski", "t-bar": "teleski", "j-bar": "teleski", "platter": "teleski", "rope_tow": "teleski",
             "magic_carpet": "tapis"}
SOMMETS_MAX = 200
CASE = 0.25  # degrés : une case de sommets
BOITE_MAX = 0.5
NOM_MARQUE = re.compile(r"^[0-9a-zà-öø-ÿœ' .&+-]{2,60}$")
UPLOAD_HOST = "upload.wikimedia.org"
MARQUES_MAX = 8
QID = re.compile(r"^Q[0-9]{1,12}$")


def niveau(difficulte: Any) -> str:
    return NIVEAUX.get(str(difficulte or "").strip().lower(), "")


def requete_pistes(b: tuple[float, float, float, float]) -> str:
    w, s, e, n = b
    bb = f"({s},{w},{n},{e})"
    lifts = "|".join(REMONTEES)
    return ('[out:json][timeout:120];('
            f'way["piste:type"~"^(downhill|nordic|skitour)$"]{bb};'
            f'relation["route"="piste"]["piste:type"~"^(downhill|nordic|skitour)$"]{bb};'
            f'way["aerialway"~"^({lifts})$"]{bb};'
            f');out tags geom{bb};')


def _pts(geom: Any) -> list[list[float]]:
    out = []
    for g in geom or []:
        if isinstance(g, dict) and isinstance(g.get("lat"), (int, float)) and isinstance(g.get("lon"), (int, float)):
            out.append([round(float(g["lon"]), 5), round(float(g["lat"]), 5)])
    return out


def _props(tags: dict) -> dict | None:
    lift = REMONTEES.get(str(tags.get("aerialway") or ""))
    nom = texte(tags.get("piste:name") or tags.get("name") or tags.get("ref"), 60)
    if lift:
        return {"sorte": "remontee", "remontee": lift, "niveau": "", "couleur": COULEUR_REMONTEE, "nom": nom}
    sorte = SORTES.get(str(tags.get("piste:type") or ""))
    if not sorte:
        return None
    niv = niveau(tags.get("piste:difficulty"))
    couleur = COULEUR_RANDO if sorte == "rando" and not niv else COULEURS[niv]
    return {"sorte": sorte, "niveau": niv, "couleur": couleur, "nom": nom}


def parse_pistes(elements: list[dict]) -> list[dict]:
    """Overpass → [{id, props, lines}] ; une relation ne redessine pas un chemin déjà là."""
    feats: list[dict] = []
    vus: set[int] = set()
    for el in elements or []:
        if isinstance(el, dict) and el.get("type") == "way":
            props = _props(el.get("tags") or {})
            pts = _pts(el.get("geometry"))
            if props and len(pts) > 1:
                vus.add(el.get("id"))
                feats.append({"id": f"w{el.get('id')}", "props": props, "lines": [pts]})
    for el in elements or []:
        if isinstance(el, dict) and el.get("type") == "relation":
            props = _props(el.get("tags") or {})
            if not props:
                continue
            lines = [p for m in el.get("members") or [] if isinstance(m, dict) and m.get("type") == "way" and m.get("ref") not in vus
                     for p in [_pts(m.get("geometry"))] if len(p) > 1]
            if lines:
                feats.append({"id": f"r{el.get('id')}", "props": props, "lines": lines})
    return feats


def geojson_pistes(feats: list[dict]) -> dict:
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": f["lines"]}, "properties": {"id": f["id"], **f["props"]}}
        for f in feats]}


def altitude(v: Any) -> int | None:
    m = re.match(r"^\s*(\d[\d ]{0,6}(?:[.,]\d+)?)\s*(m)?\s*$", str(v or ""))
    if not m:
        return None
    try:
        x = float(m.group(1).replace(" ", "").replace(",", "."))
    except ValueError:
        return None
    return int(round(x)) if -500 <= x <= 9000 else None


def requete_sommets(b: tuple[float, float, float, float]) -> str:
    w, s, e, n = b
    bb = f"({s},{w},{n},{e})"
    return ('[out:json][timeout:60];('
            f'node["natural"~"^(peak|volcano)$"]{bb};'
            f'node["mountain_pass"="yes"]{bb};node["natural"="saddle"]["name"]{bb};'
            f'node["tourism"~"^(alpine_hut|wilderness_hut)$"]{bb};'
            ');out tags;')


def parse_sommets(elements: list[dict]) -> list[dict]:
    out = []
    for el in elements or []:
        if not isinstance(el, dict) or el.get("type") != "node":
            continue
        t = el.get("tags") or {}
        lat, lon = el.get("lat"), el.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        nom, alt = texte(t.get("name"), 60), altitude(t.get("ele"))
        if t.get("natural") in ("peak", "volcano"):
            sorte = "sommet"
            if not nom and alt is None:
                continue
        elif t.get("mountain_pass") == "yes" or t.get("natural") == "saddle":
            sorte = "col"
        elif t.get("tourism") in ("alpine_hut", "wilderness_hut"):
            sorte = "refuge"
        else:
            continue
        if sorte != "sommet" and not nom:
            continue
        out.append({"id": f"n{el.get('id')}", "sorte": sorte, "nom": nom, "alt": alt, "lat": round(float(lat), 5), "lon": round(float(lon), 5)})
    return out


def trier_sommets(lieux: list[dict], b: tuple[float, float, float, float]) -> list[dict]:
    """Ceux de la boîte : sommets du plus haut au plus bas, puis cols, puis refuges ; 200 au plus."""
    w, s, e, n = b
    rang = {"sommet": 0, "col": 1, "refuge": 2}
    dedans = {x["id"]: x for x in lieux if w <= x["lon"] <= e and s <= x["lat"] <= n}
    return sorted(dedans.values(), key=lambda x: (rang[x["sorte"]], -(x["alt"] or -1000), x["nom"]))[:SOMMETS_MAX]


def cases(b: tuple[float, float, float, float]) -> list[str]:
    w, s, e, n = b
    return [f"{i}/{j}" for i in range(math.floor(s / CASE), math.floor(n / CASE) + 1)
            for j in range(math.floor(w / CASE), math.floor(e / CASE) + 1)]


def boite_de_case(cle: str) -> tuple[float, float, float, float]:
    i, j = (int(v) for v in cle.split("/"))
    return j * CASE, i * CASE, (j + 1) * CASE, (i + 1) * CASE


def lire_boite(v: str) -> tuple[float, float, float, float] | None:
    try:
        w, s, e, n = (float(x) for x in str(v or "").split(","))
    except ValueError:
        return None
    if not all(math.isfinite(x) for x in (w, s, e, n)):
        return None
    if not (-180 <= w < e <= 180 and -85 <= s < n <= 85) or e - w > BOITE_MAX or n - s > BOITE_MAX:
        return None
    return w, s, e, n


def nom_marque(v: Any) -> str | None:
    """Le nom d'une marque, réduit (minuscules, espaces simples) ; None s'il n'a pas la forme d'un nom."""
    s = re.sub(r"\s+", " ", str(v or "")).strip().lower()
    return s if NOM_MARQUE.match(s) else None


def fichier_logo(entites: Any, ordre: list[str]) -> tuple[str, str] | None:
    """Le premier élément (dans l'ordre de la recherche) qui a un logo P154 : (Qid, nom du fichier)."""
    try:
        ents = entites["entities"]
    except (TypeError, KeyError):
        return None
    for q in ordre:
        try:
            v = ents[q]["claims"]["P154"][0]["mainsnak"]["datavalue"]["value"]
        except (KeyError, IndexError, TypeError):
            continue
        if isinstance(v, str) and 0 < len(v) <= 240 and "/" not in v:
            return q, v
    return None


def vignette(reponse: Any) -> str | None:
    """L'adresse de la vignette PNG rendue par Commons, seulement en https chez upload.wikimedia.org."""
    try:
        pages = reponse["query"]["pages"]
        url = next(iter(pages.values()))["imageinfo"][0]["thumburl"]
    except (TypeError, KeyError, IndexError, StopIteration, AttributeError):
        return None
    u = urlsplit(str(url))
    return str(url) if u.scheme == "https" and u.hostname == UPLOAD_HOST and not u.username and not u.port else None


# ----- Croquis 149 E : la marque cherchée (Wikidata), le produit d'un code-barres -----

def marques(reponse: Any) -> list[dict]:
    """Les marques d'une recherche wbsearchentities : {nom, qid, description}, sans doublon de nom, 8 au plus."""
    try:
        res = reponse["search"]
    except (TypeError, KeyError):
        return []
    if not isinstance(res, list):
        return []
    vus: set[str] = set()
    out: list[dict] = []
    for x in res:
        if not isinstance(x, dict) or not QID.match(str(x.get("id", ""))):
            continue
        nom = texte(x.get("label"), 40)
        if len(nom) < 2 or nom.lower() in vus:
            continue
        vus.add(nom.lower())
        out.append({"nom": nom, "qid": str(x["id"]), "description": texte(x.get("description"), 80)})
        if len(out) >= MARQUES_MAX:
            break
    return out


def code_barre(v: Any) -> str | None:
    """Un code EAN-8, UPC-A, EAN-13 ou GTIN-14 dont la clé est juste ; None sinon."""
    s = str(v or "").strip()
    if not s.isascii() or not s.isdigit() or len(s) not in (8, 12, 13, 14):
        return None
    corps, cle = s[:-1], int(s[-1])
    total = sum(int(c) * (3 if i % 2 == 0 else 1) for i, c in enumerate(reversed(corps)))
    return s if (10 - total % 10) % 10 == cle else None


def _produit(nom: Any, marque: Any) -> dict | None:
    n = texte(nom, 80)
    m = texte(str(marque or "").split(",")[0], 40)
    return {"nom": n, "marque": m or None} if len(n) >= 2 else None


def produit_opf(r: Any) -> dict | None:
    """Le produit d'Open Products Facts ({status: 1, product: {product_name, brands}})."""
    if not isinstance(r, dict) or r.get("status") != 1 or not isinstance(r.get("product"), dict):
        return None
    p = r["product"]
    return _produit(p.get("product_name"), p.get("brands"))


def produit_upc(r: Any) -> dict | None:
    """Le premier produit d'UPCitemdb ({code: OK, items: [{title, brand}]})."""
    if not isinstance(r, dict) or r.get("code") != "OK" or not isinstance(r.get("items"), list) or not r["items"]:
        return None
    i = r["items"][0]
    return _produit(i.get("title"), i.get("brand")) if isinstance(i, dict) else None

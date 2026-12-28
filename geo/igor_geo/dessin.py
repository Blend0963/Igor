"""Le dessin d'un quartier : l'eau, le vert, les bâtiments et les rues autour d'un point, en MÈTRES depuis ce point.

Pour la fenêtre du PC (page « Maison » et position du téléphone), qui n'a pas de réseau et peint elle-même aux couleurs
d'Igor. La source : les tuiles vectorielles de la carte de secours (OpenStreetMap, par Protomaps). Pur, sans réseau : le
décodage est borné, une tuile abîmée lève ValueError. Le dessin ne porte aucune coordonnée géographique."""
from __future__ import annotations

import gzip
import io
import math
import struct
import zlib

ZOOM = 15
TUILE_MAX = 8 * 1024 * 1024
POINTS_MAX = 60_000
NOM_MAX = 60
TEXTE_MAX = 200
LUS_MAX = 1_000_000            # les nombres (points, étiquettes) lus dans une tuile
RAYONS = (150, 1200)
# La classe d'une rue, de la plus large à la plus fine : le PC en tire l'épaisseur du trait.
ROUTES = {"highway": 0, "major_road": 1, "medium_road": 2, "minor_road": 2, "other": 3, "path": 3, "rail": 4}
VERT = {"park", "forest", "wood", "grass", "nature_reserve", "cemetery", "garden", "meadow", "golf_course", "recreation_ground", "village_green", "scrub", "national_park",
        "protected_area", "farmland", "orchard", "vineyard", "allotments", "pitch", "playground", "zoo"}


def _varint(b: bytes, i: int, fin: int) -> tuple[int, int]:
    v = d = 0
    while True:
        if i >= fin or d > 63:
            raise ValueError("tuile abîmée")
        c = b[i]
        i += 1
        v |= (c & 0x7F) << d
        if c < 0x80:
            return v, i
        d += 7


def _champs(b: bytes, i: int, fin: int):
    """Les champs d'un message protobuf : (numéro, valeur) ; un champ « longueur » rend (début, fin)."""
    while i < fin:
        cle, i = _varint(b, i, fin)
        n, sorte = cle >> 3, cle & 7
        if sorte == 0:
            v, i = _varint(b, i, fin)
        elif sorte == 2:
            taille, i = _varint(b, i, fin)
            v, i = (i, i + taille), i + taille
        elif sorte == 5:
            v, i = b[i:i + 4], i + 4
        elif sorte == 1:
            v, i = b[i:i + 8], i + 8
        else:
            raise ValueError("tuile abîmée")
        if i > fin:
            raise ValueError("tuile abîmée")
        yield n, v


def _entiers(b: bytes, ou: tuple[int, int]) -> list[int]:
    i, fin = ou
    r = []
    while i < fin:
        v, i = _varint(b, i, fin)
        r.append(v)
    return r


def _traces(g: list[int]) -> list[list[tuple[int, int]]]:
    """La géométrie d'une tuile (déplacements en zigzag) en suites de points."""
    r, x, y, i = [], 0, 0, 0
    while i < len(g):
        ordre, fois = g[i] & 7, g[i] >> 3
        i += 1
        if ordre == 7:
            continue
        if ordre not in (1, 2) or i + 2 * fois > len(g):
            raise ValueError("tuile abîmée")
        for _ in range(fois):
            x += (g[i] >> 1) ^ -(g[i] & 1)
            y += (g[i + 1] >> 1) ^ -(g[i + 1] & 1)
            i += 2
            if ordre == 1:
                r.append([])
            if not r:
                raise ValueError("tuile abîmée")
            r[-1].append((x, y))
    return r


def lire_tuile(data: bytes, couches: set[str]):
    """(couche, étendue, type 1|2|3, propriétés, traces) de chaque objet des couches demandées."""
    if data[:2] == b"\x1f\x8b":
        try:
            data = gzip.GzipFile(fileobj=io.BytesIO(data)).read(TUILE_MAX + 1)
        except (OSError, EOFError, zlib.error) as e:
            raise ValueError("tuile abîmée") from e
    if len(data) > TUILE_MAX:
        raise ValueError("tuile trop lourde")
    lus = 0
    for n, ou in _champs(data, 0, len(data)):
        if n != 3 or not isinstance(ou, tuple):
            continue
        nom, etendue, cles, valeurs, objets = "", 4096, [], [], []
        for m, v in _champs(data, *ou):
            if m == 5 and isinstance(v, int):
                etendue = v
            elif not isinstance(v, tuple):
                continue
            elif m == 1:
                nom = data[v[0]:v[1]].decode("utf-8", "replace")
            elif m == 2:
                objets.append(v)
            elif m == 3:
                cles.append(data[v[0]:min(v[1], v[0] + TEXTE_MAX)].decode("utf-8", "replace"))
            elif m == 4:
                valeurs.append(v)
        if nom not in couches or not 0 < etendue <= 65536:
            continue

        def valeur(ou):
            for k, v in _champs(data, *ou):
                if k == 1 and isinstance(v, tuple):
                    return data[v[0]:min(v[1], v[0] + TEXTE_MAX)].decode("utf-8", "replace")
                if isinstance(v, int):
                    return v
                if k == 2 and len(v) == 4:
                    return struct.unpack("<f", v)[0]
                if k == 3 and len(v) == 8:
                    return struct.unpack("<d", v)[0]
            return None

        valeurs = [valeur(v) for v in valeurs]            # chacune lue une seule fois : le coût suit la taille de la tuile
        for o in objets:
            sorte, marques, geometrie = 0, [], []
            for m, v in _champs(data, *o):
                if m == 3 and isinstance(v, int):
                    sorte = v
                elif m == 2 and isinstance(v, tuple):
                    marques = _entiers(data, v)
                elif m == 4 and isinstance(v, tuple):
                    geometrie = _entiers(data, v)
            lus += len(marques) + len(geometrie)
            if lus > LUS_MAX:
                raise ValueError("tuile trop chargée")
            p = {}
            for k in range(0, len(marques) - 1, 2):
                if marques[k] < len(cles) and marques[k + 1] < len(valeurs):
                    p[cles[marques[k]]] = valeurs[marques[k + 1]]
            yield nom, etendue, sorte, p, _traces(geometrie)


def tuiles(lat: float, lon: float, rayon: float) -> list[tuple[int, int]]:
    """Les tuiles du zoom 15 qui couvrent le carré de côté 2 x rayon autour du point."""
    px, py, m = _place(lat, lon)
    r = rayon / m
    n = 1 << ZOOM
    return [(x, y) for x in range(max(0, int(px - r)), min(n - 1, int(px + r)) + 1) for y in range(max(0, int(py - r)), min(n - 1, int(py + r)) + 1)]


def _place(lat: float, lon: float) -> tuple[float, float, float]:
    """Le point en tuiles (fractions comprises), et les mètres que vaut une tuile à cette latitude."""
    n = 1 << ZOOM
    r = math.radians(max(-85.0, min(85.0, lat)))
    return (lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n, 40075016.686 * math.cos(r) / n


def dessiner(lat: float, lon: float, rayon: float, lues: dict[tuple[int, int], bytes]) -> dict:
    """{rayon, eau, vert, bati: [[x, y, x, y…]], routes: [{c, p: […], n?}]} : x vers l'est, y vers le sud, en mètres entiers."""
    px, py, m = _place(lat, lon)
    d: dict = {"rayon": round(rayon), "eau": [], "vert": [], "bati": [], "routes": []}
    reste = POINTS_MAX
    morceaux = []
    for (tx, ty), data in lues.items():
        for couche, etendue, sorte, p, traces in lire_tuile(data, {"water", "landuse", "landcover", "buildings", "roads"}):
            morceaux.append((couche, etendue, sorte, p, traces, tx, ty))
    # Les rues d'abord : si le quartier est trop chargé, ce sont des bâtiments qui manquent.
    morceaux.sort(key=lambda x: {"roads": 0, "water": 1, "landuse": 2, "landcover": 2, "buildings": 3}[x[0]])
    for couche, etendue, sorte, p, traces, tx, ty in morceaux:
        genre = str(p.get("kind") or "")
        if couche == "roads":
            if sorte != 2 or genre not in ROUTES or p.get("is_tunnel"):
                continue
            cible = None
        elif couche == "water":
            cible = d["eau"] if sorte == 3 else None
            if cible is None:
                continue
        elif couche == "buildings":
            cible = d["bati"]
        elif genre in VERT:
            cible = d["vert"]
        else:
            continue
        if couche != "roads" and sorte != 3:
            continue
        anneaux = []
        for t in traces:
            suite: list[int] = []
            for x, y in t:
                a, b = round((tx + x / etendue - px) * m), round((ty + y / etendue - py) * m)
                if suite[-2:] != [a, b]:
                    suite += [a, b]
            xs, ys = suite[::2], suite[1::2]
            if len(suite) < (4 if couche == "roads" else 6) or min(xs) > rayon or max(xs) < -rayon or min(ys) > rayon or max(ys) < -rayon:
                continue
            reste -= len(xs)
            if reste < 0:
                return d
            anneaux.append(suite)
        if not anneaux:
            continue
        if cible is not None:
            # Un bâtiment ou un parc à trous : ses anneaux restent ensemble, pour être remplis d'un seul geste.
            cible.append(anneaux)
            continue
        nom = p.get("name")
        for suite in anneaux:
            une = {"c": ROUTES[genre], "p": suite}
            if isinstance(nom, str) and nom.strip() and ROUTES[genre] < 3:
                une["n"] = " ".join("".join(c if c.isprintable() else " " for c in nom).split())[:NOM_MAX]
            d["routes"].append(une)
    return d

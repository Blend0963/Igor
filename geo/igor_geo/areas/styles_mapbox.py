"""Les styles de carte « Lagune » et « Ardoise » (themes_mapbox.py) et leurs polices.

Adresses (niveau « carte ») :
- GET /geo/styles/{theme}.json?t=jour|nuit&p=oswald|barlow&b3=0|1&o=<origine>
  → le style Mapbox GL du thème. Thème inconnu : 404 ; `t` inconnu : nuit ; `p` inconnu :
  oswald ; `b3` absent : 1. `o` (l'origine) se traite comme pour le style de secours
  (fonds.public_base). Aucun jeton dans le style : les sources restent `mapbox://…`.
- GET /geo/styles/fonts/{police}/{fontstack}/{range}.pbf
  → les glyphes que le style annonce. Chaque nom de la pile est cherché dans `glyphes/` ;
  à défaut, la face de la police choisie qui s'en approche (remplacement). Une plage sans
  glyphe rend un corps vide (le moteur la saute)."""
from __future__ import annotations

import asyncio
import functools
import re
from pathlib import Path

from aiohttp import web

from .. import themes_mapbox as TM
from ..registry import REGISTRY
from . import fonds

GLYPHES = Path(__file__).resolve().parent.parent / "glyphes"
_PLAGE = re.compile(r"\d{1,5}-\d{1,5}")  # fullmatch : ni préfixe, ni suffixe, ni saut de ligne final
_PILE = re.compile(r"[A-Za-z0-9 ,_\-]+")  # fullmatch ; des noms de police séparés par des virgules, rien d'autre
PILE_MAX = 256
CACHE_STYLE = {"Cache-Control": "max-age=3600"}
CACHE_GLYPHES = {"Cache-Control": "max-age=604800", "Content-Type": "application/x-protobuf"}


@functools.lru_cache(maxsize=1)
def _faces() -> frozenset[str]:
    """Les noms de face connus : ceux de `themes_mapbox.POLICES` dont le dossier existe dans
    `glyphes/` (jamais la saisie, jamais `LICENCES`). Calculé une fois."""
    connues = {n for p in TM.POLICES.values() for n in p.values()}
    return frozenset(n for n in connues if (GLYPHES / n).is_dir())


def remplacement(pile: str, police: str) -> str:
    """Le nom de la face à servir pour une pile (noms séparés par des virgules).

    Le premier nom présent dans `glyphes/` est rendu ; sinon, selon le premier nom de la
    pile : Bold → « loin », Italic → « eau », Medium → « quartier », le reste → « rue »."""
    faces = _faces()
    noms = [n.strip() for n in pile.split(",") if n.strip()]
    for n in noms:
        if n in faces:
            return n
    p = TM.POLICES[police]
    premier = noms[0] if noms else ""
    if "Bold" in premier:
        return p["loin"]
    if "Italic" in premier:
        return p["eau"]
    if "Medium" in premier:
        return p["quartier"]
    return p["rue"]


@REGISTRY.route("GET", "/geo/styles/{theme}.json", level="carte")
async def style(geo, request):
    theme = request.match_info["theme"]
    if theme not in TM.PALETTES:
        return web.Response(status=404, text="thème inconnu")
    q = request.query
    variante = q.get("t") if q.get("t") in ("jour", "nuit") else "nuit"
    police = q.get("p") if q.get("p") in TM.POLICES else "oswald"
    origin = q.get("o", "")
    base = fonds.public_base(request, origin if fonds._ORIGIN.match(origin) else None) + "styles"
    out = TM.style(theme, variante, police, q.get("b3", "1") != "0", base)
    return web.json_response(out, headers=CACHE_STYLE)


@REGISTRY.route("GET", "/geo/styles/fonts/{police}/{fontstack}/{rng}.pbf", level="carte")
async def glyphes(geo, request):
    police = request.match_info["police"]
    pile = request.match_info["fontstack"]
    rng = request.match_info["rng"]
    if police not in TM.POLICES or len(pile) > PILE_MAX or not _PILE.fullmatch(pile) or not _PLAGE.fullmatch(rng):
        return web.Response(status=400)
    face = remplacement(pile, police)  # un nom de face connu : jamais un chemin saisi
    fichier = GLYPHES / face / f"{rng}.pbf"
    try:
        corps = await asyncio.to_thread(_lire, fichier)
    except OSError:  # lecture en panne (transitoire) : on ne la fait pas garder une semaine
        return web.Response(status=503, headers={"Cache-Control": "no-store"})
    return web.Response(body=corps, headers=CACHE_GLYPHES)


def _lire(fichier: Path) -> bytes:
    try:
        return fichier.read_bytes()
    except FileNotFoundError:  # une plage sans glyphe : corps vide, le moteur la saute
        return b""

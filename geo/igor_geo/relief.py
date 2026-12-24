"""Le relief de la page Sport du mur (croquis 193 et 194), partie pure : un carreau d'altitudes public au format
« terrarium » (un PNG de 256 × 256 dont chaque point dit son altitude : R × 256 + G + B / 256 − 32768 mètres) décodé
en mètres entiers. L'image d'igor-geo n'a pas de bibliothèque d'images : le PNG est lu ici, strictement (la seule forme
que sert la source : 8 bits, RVB ou RVBA, sans entrelacement), et refusé au moindre écart.

Source : Terrain Tiles (Mapzen, hébergées par Amazon dans son programme de données publiques), sans clé. Son attribution
est écrite sur la page (cards/src/wall/toile/toile-sport.js).
"""
from __future__ import annotations

import struct
import sys
import zlib
from array import array

HOTE = "s3.amazonaws.com"
COTE = 256
# En dessous, un carreau couvre un pays ; au-dessus, il n'a rien de plus fin que ses données (environ 30 m).
ZOOM_MIN, ZOOM_MAX = 4, 13


def adresse(z: int, x: int, y: int) -> str:
    return f"https://{HOTE}/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    return a if pa <= pb and pa <= pc else b if pb <= pc else c


def _lignes(brut: bytes, bpp: int) -> bytes:
    """Les lignes du PNG sans leur filtre."""
    n = COTE * bpp
    avant, out = bytearray(n), bytearray()
    for j in range(COTE):
        f, l = brut[j * (n + 1)], bytearray(brut[j * (n + 1) + 1:(j + 1) * (n + 1)])
        if f == 1:
            for k in range(bpp, n):
                l[k] = (l[k] + l[k - bpp]) & 255
        elif f == 2:
            for k in range(n):
                l[k] = (l[k] + avant[k]) & 255
        elif f == 3:
            for k in range(n):
                l[k] = (l[k] + (((l[k - bpp] if k >= bpp else 0) + avant[k]) >> 1)) & 255
        elif f == 4:
            for k in range(n):
                l[k] = (l[k] + (_paeth(l[k - bpp], avant[k], avant[k - bpp]) if k >= bpp else avant[k])) & 255
        elif f:
            raise ValueError("filtre inconnu")
        out += l
        avant = l
    return bytes(out)


def decoder(png: bytes) -> bytes:
    """Les altitudes d'un carreau : 256 × 256 entiers de 16 bits (petit bout d'abord), ligne par ligne du nord au sud.
    ValueError si ce n'est pas un carreau « terrarium » entier."""
    if png[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("pas un PNG")
    k, bpp, donnees = 8, 0, []
    while k + 12 <= len(png):
        taille, nom = struct.unpack(">I4s", png[k:k + 8])
        d = png[k + 8:k + 8 + taille]
        if len(d) != taille:
            raise ValueError("PNG coupé")
        if nom == b"IHDR":
            if taille != 13:
                raise ValueError("en-tête illisible")
            l, h, bits, couleur, _c, _f, entrelace = struct.unpack(">IIBBBBB", d)
            if (l, h, bits, entrelace) != (COTE, COTE, 8, 0) or couleur not in (2, 6):
                raise ValueError("forme inattendue")
            bpp = 3 if couleur == 2 else 4
        elif nom == b"IDAT":
            donnees.append(d)
        elif nom == b"IEND":
            break
        k += 12 + taille
    if not bpp or not donnees:
        raise ValueError("PNG incomplet")
    attendu = COTE * (COTE * bpp + 1)
    try:
        brut = zlib.decompressobj().decompress(b"".join(donnees), attendu + 1)
    except zlib.error as e:
        raise ValueError("PNG abîmé") from e
    if len(brut) != attendu:
        raise ValueError("PNG de mauvaise taille")
    p = _lignes(brut, bpp)
    alt = array("h", (max(-32768, min(32767, r * 256 + v + (b >> 7) - 32768)) for r, v, b in zip(p[0::bpp], p[1::bpp], p[2::bpp])))
    if sys.byteorder != "little":
        alt.byteswap()
    return alt.tobytes()

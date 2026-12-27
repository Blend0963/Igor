"""Où est la pastille lampe allumée dans une capture de la barre ? Rend « x y » (son milieu), ou rien.

Elle est la seule à porter un contour ambre (lampe allumée) : on cherche, sur la ligne médiane de la barre, la première
et la dernière colonne de cette teinte. Ne sert qu'au banc (essai-reel.sh), pour y poser le pointeur de sway."""
import struct
import sys
import zlib


def lire(chemin):
    d = open(chemin, "rb").read()
    assert d[:8] == b"\x89PNG\r\n\x1a\n"
    i, brut, l, h, canaux = 8, b"", 0, 0, 3
    while i < len(d):
        n, genre = struct.unpack(">I4s", d[i:i + 8])
        corps = d[i + 8:i + 8 + n]
        if genre == b"IHDR":
            l, h, prof, couleur = struct.unpack(">IIBB", corps[:10])
            assert prof == 8 and couleur in (2, 6)
            canaux = 4 if couleur == 6 else 3
        elif genre == b"IDAT":
            brut += corps
        i += 12 + n
    brut = zlib.decompress(brut)
    pas, lignes, avant = l * canaux, [], bytearray(l * canaux)
    for y in range(h):
        f, ligne = brut[y * (pas + 1)], bytearray(brut[y * (pas + 1) + 1:(y + 1) * (pas + 1)])
        for x in range(pas):
            a = ligne[x - canaux] if x >= canaux else 0
            b, c = avant[x], (avant[x - canaux] if x >= canaux else 0)
            if f == 1: ligne[x] = (ligne[x] + a) & 255
            elif f == 2: ligne[x] = (ligne[x] + b) & 255
            elif f == 3: ligne[x] = (ligne[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                ligne[x] = (ligne[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        lignes.append(ligne); avant = ligne
        if y > 80: break                      # la barre est en haut : inutile de lire plus bas
    return l, canaux, lignes


l, canaux, lignes = lire(sys.argv[1])
ambre = lambda r, v, b: r > 150 and 90 < v < 210 and b < 130 and r - b > 80
meilleur = None
for y in range(8, min(70, len(lignes))):
    xs = [x for x in range(l // 2, l) if ambre(*lignes[y][x * canaux:x * canaux + 3])]
    if len(xs) >= 12 and (meilleur is None or len(xs) > meilleur[0]):
        meilleur = (len(xs), (xs[0] + xs[-1]) // 2, y)
if meilleur:
    print(meilleur[1], meilleur[2])

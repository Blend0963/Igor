#!/usr/bin/env python3
"""Le fond d'écran d'Igor (croquis 223, fond 2) : des crêtes gris chaud très sombres, dessinées par calcul.

    python3 fabriquer.py        refait relief.jpg
"""
import pathlib
import numpy as np
from PIL import Image

L, H, COUCHES = 2880, 1920, 7
CLARTE = 0.55      # le relief reste nettement plus sombre que les fenêtres (#272727) : elles s'en détachent sans contour


def suite(graine=7):
    r = graine
    while True:
        r = (r * 16807) % 2147483647
        yield r / 2147483647


def main():
    alea = suite()
    y = np.arange(H)[:, None] / H
    haut, milieu = np.array([22, 22, 22.0]), np.array([55, 52, 47.0])
    m = np.where(y < 0.55, y / 0.55, 1 - (y - 0.55) / 0.45)
    img = np.repeat((haut + (milieu - haut) * m)[:, None, :], L, axis=1)
    x = np.arange(L) / L
    for k in range(COUCHES):
        phases = [(next(alea) * 7, next(alea)) for _ in range(9)]
        base, ampleur, t = 0.34 + 0.1 * k, 0.17 - 0.012 * k, k / (COUCHES - 1)
        crete = sum((1 - np.abs(np.sin(x * 1.5 * 1.85 ** i + p[0]))) * 0.52 ** i for i, p in enumerate(phases))
        ligne = (base - ampleur * (crete - 0.9)) * H
        couleur = np.array([62 - 44 * t, 59 - 41 * t, 55 - 37 * t])
        ombre = 1 - 0.28 * np.clip((y - (base - ampleur)) / (3 * ampleur), 0, 1)
        couvre = np.clip(np.arange(H)[:, None] - ligne[None, :] + 0.5, 0, 1)[..., None]      # bord adouci
        img = img * (1 - couvre) + (couleur * ombre)[:, None, :] * couvre
    img *= CLARTE
    # un grain d'un demi-ton : sans lui, ces gris voisins feraient des bandes à l'écran
    img += np.random.default_rng(7).triangular(-1, 0, 1, (H, L, 1))
    Image.fromarray(np.clip(img + 0.5, 0, 255).astype("uint8")).save(pathlib.Path(__file__).with_name("relief.jpg"), quality=96, subsampling=0)


if __name__ == "__main__":
    main()

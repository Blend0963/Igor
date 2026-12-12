#!/usr/bin/env python3
"""Fabrique les glyphes PBF (SDF) des polices libres de la carte.

Le résultat est versionné dans geo/igor_geo/glyphes/ : on ne lance ce script
que pour le refaire. Il faut : fonttools (pip install fonttools) et
build_pbf_glyphs (cargo install build_pbf_glyphs --version $OUTIL_VERSION).

    python3 geo/outils/glyphes.py [dossier_de_travail]

Outil : build_pbf_glyphs 1.5.1 (crates.io). Polices : dépôt google/fonts,
au commit $GOOGLE_FONTS_COMMIT, sous licence SIL OFL 1.1.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

OUTIL_VERSION = "1.5.1"
GOOGLE_FONTS_COMMIT = "97b86ff6f36da243cc5de16185f9e82eebec2970"
BASE = f"https://raw.githubusercontent.com/google/fonts/{GOOGLE_FONTS_COMMIT}/ofl"
PLAGES = [(0, 255), (256, 511), (512, 767), (768, 1023), (1024, 1279),
          (7680, 7935), (7936, 8191), (8192, 8447), (8448, 8703)]
SORTIE = Path(__file__).resolve().parent.parent / "igor_geo" / "glyphes"

# (famille, source, graisse si variable, style)
FACES = [
    ("Oswald", "oswald/Oswald[wght].ttf", 400, "Regular"),
    ("Oswald", "oswald/Oswald[wght].ttf", 500, "Medium"),
    ("Oswald", "oswald/Oswald[wght].ttf", 600, "SemiBold"),
    ("Barlow Condensed", "barlowcondensed/BarlowCondensed-Medium.ttf", None, "Medium"),
    ("Barlow Condensed", "barlowcondensed/BarlowCondensed-SemiBold.ttf", None, "SemiBold"),
    ("Barlow Condensed", "barlowcondensed/BarlowCondensed-Bold.ttf", None, "Bold"),
    ("Crimson Pro", "crimsonpro/CrimsonPro-Italic[wght].ttf", 500, "Medium Italic"),
]
LICENCES = {"oswald": "OFL-Oswald.txt", "barlowcondensed": "OFL-BarlowCondensed.txt",
            "crimsonpro": "OFL-CrimsonPro.txt"}


def telecharger(chemin: str, dest: Path) -> Path:
    cible = dest / chemin.replace("/", "_")
    if not cible.exists():
        url = BASE + "/" + urllib.parse.quote(chemin, safe="/")
        with urllib.request.urlopen(url) as r:
            cible.write_bytes(r.read())
    return cible


def nommer(font, famille: str, style: str) -> None:
    complet = f"{famille} {style}"
    for rec in list(font["name"].names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
            font["name"].removeNames(nameID=rec.nameID)
    n = font["name"]
    # l'outil nomme la face « famille + style » : on donne les deux séparément
    n.setName(famille, 1, 3, 1, 0x409)
    n.setName(style, 2, 3, 1, 0x409)
    n.setName(complet, 4, 3, 1, 0x409)
    n.setName(complet.replace(" ", "-"), 6, 3, 1, 0x409)


def main() -> None:
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    travail = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/glyphes-work")
    dl, ttf, brut = travail / "dl", travail / "ttf", travail / "brut"
    for d in (dl, ttf):
        d.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(brut, ignore_errors=True)
    for famille, chemin, graisse, style in FACES:
        src = telecharger(chemin, dl)
        font = TTFont(src)
        if graisse is not None:
            font = instancer.instantiateVariableFont(font, {"wght": graisse})
        nommer(font, famille, style)
        font.save(ttf / f"{famille} {style}.ttf")
    subprocess.run(["build_pbf_glyphs", str(ttf), str(brut)], check=True)

    garde = {f"{a}-{b}.pbf" for a, b in PLAGES}
    shutil.rmtree(SORTIE, ignore_errors=True)
    for face in sorted(brut.iterdir()):
        for pbf in sorted(face.glob("*.pbf")):
            # une plage sans glyphe donne un fichier presque vide (le seul nom
            # de la face, moins de 100 octets) : on ne l'écrit pas
            if pbf.name in garde and pbf.stat().st_size > 100:
                (SORTIE / face.name).mkdir(parents=True, exist_ok=True)
                shutil.copy(pbf, SORTIE / face.name / pbf.name)
    (SORTIE / "LICENCES").mkdir(parents=True, exist_ok=True)
    for dossier, nom in LICENCES.items():
        (SORTIE / "LICENCES" / nom).write_bytes(telecharger(f"{dossier}/OFL.txt", dl).read_bytes())


if __name__ == "__main__":
    main()

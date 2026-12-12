"""Glyphes PBF des polices libres (cartes à thème)."""
from pathlib import Path

GLYPHES = Path(__file__).resolve().parent.parent / "igor_geo" / "glyphes"
FACES = ["Oswald Regular", "Oswald Medium", "Oswald SemiBold", "Barlow Condensed Medium",
         "Barlow Condensed SemiBold", "Barlow Condensed Bold", "Crimson Pro Medium Italic"]


def test_chaque_face_a_le_latin():
    for f in FACES:
        p = GLYPHES / f / "0-255.pbf"
        assert p.is_file() and p.stat().st_size > 1000


def test_licences_jointes():
    for n in ["OFL-Oswald.txt", "OFL-BarlowCondensed.txt", "OFL-CrimsonPro.txt"]:
        assert (GLYPHES / "LICENCES" / n).is_file()


def test_poids_total_raisonnable():
    assert sum(p.stat().st_size for p in GLYPHES.rglob("*.pbf")) < 12_000_000


def test_chaque_face_a_le_latin_etendu_additionnel():
    """U+1E00–U+1EFF (vietnamien, gallois, translittérations) : la plage 7680-7935."""
    for f in FACES:
        p = GLYPHES / f / "7680-7935.pbf"
        assert p.is_file() and p.stat().st_size > 1000, f

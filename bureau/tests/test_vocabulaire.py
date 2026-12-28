"""Le vocabulaire du bureau (croquis 227) : les mots abandonnés ne reviennent dans aucun texte montré à l'écran.

On ne lit que les chaînes de caractères des fichiers de l'interface : ni les commentaires, ni les mots que le lanceur
ACCEPTE (« mots: », écrire « fil » doit encore trouver les conversations), ni les noms techniques sans espace ni majuscule."""
import re
from pathlib import Path

import pytest

BUREAU = Path(__file__).resolve().parents[1]
ABANDONNES = [
    r"\b[Ff]ils? de discussion", r"\b[Vv]os fils\b", r"\b[Nn]ouveau fil\b", r"\b[Ll]e fil\b", r"\b[Cc]e fil\b",
    r"\b[Cc]e PC\b", r"\b[Cc]ette machine\b", r"\bUn instant\b", r"\bun instant…", r"\b[Rr]endez-vous\b", r"\b[Tt]uiles?\b",
    r"\b[Cc]hercher\b", r"\b[Oo]ublier\b", r"\bJeter\b", r"Écrivez à Igor", r"Demandez à Igor", r"Igor n'est pas là",
    r"Igor écoute…", r"Igor répond…", r"Rien de ce nom", r"Les plus utilisées", r"Toute la maison", r"\brelié\b", r"\bà recaler\b",
    r"\bse recale\b", r"hors tunnel\)", r"Tout sortira", r"Déjà connus", r"À portée", r"\bÉveil\b", r"[Mm]aquette",
]


def interface():
    for dossier, motifs in (("surcouche", ("*.qml", "*.js")), ("fenetre", ("*.html", "*.js", "*.mjs"))):
        for motif in motifs:
            for f in sorted((BUREAU / dossier).rglob(motif)):
                if not {"banc", "test", "vendor", "node_modules"} & set(f.relative_to(BUREAU).parts) and "min" not in f.suffixes and ".min." not in f.name:
                    yield f


def textes(source: str, html: bool):
    source = re.sub(r"/\*.*?\*/|<!--.*?-->", " ", source, flags=re.S)
    source = re.sub(r"\bmots: *(\"[^\"]*\"|\[[^\]]*\])", " ", source)
    for ligne in source.splitlines():
        ligne = re.sub(r"(^|\s)//.*", "", ligne)
        for t in re.findall(r'"((?:[^"\\]|\\.)*)"|`([^`]*)`', ligne):
            yield t[0] or t[1]
        if html:
            yield from re.findall(r">([^<>]+)<", ligne)


@pytest.mark.parametrize("fichier", list(interface()), ids=lambda f: str(f.relative_to(BUREAU)))
def test_aucun_mot_abandonne(fichier):
    faux = [(t[:90], m) for t in textes(fichier.read_text(errors="replace"), fichier.suffix == ".html") for m in ABANDONNES if re.search(m, t)]
    assert faux == []


def test_l_essai_voit_bien_un_mot_abandonne():
    assert list(textes('texte: "Vos fils"  // "Ce PC"', False)) == ["Vos fils"]
    assert list(textes('({ mots: "fil fils", titre: "Conversations" })', False)) == ["Conversations"]

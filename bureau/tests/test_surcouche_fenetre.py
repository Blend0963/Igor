"""La surcouche et la fenêtre « Maison » : la commande lancée est une liste fixe, jamais un texte venu d'ailleurs."""
import pathlib
import re

import pytest

from test_surcouche_js import NODE, js

SURCOUCHE = pathlib.Path(__file__).resolve().parent.parent / "surcouche"
pytestmark = pytest.mark.skipif(NODE is None, reason="node absent : règles JavaScript de la surcouche non essayées")


def test_sans_rang_la_maison_entiere():
    assert js("fenetre.js", "commande", 0) == ["igor-fenetre", "maison"]
    assert js("fenetre.js", "commande", None) == ["igor-fenetre", "maison"]


@pytest.mark.parametrize("rang", range(1, 10))
def test_un_rang_de_1_a_9_ouvre_la_piece(rang):
    assert js("fenetre.js", "commande", rang) == ["igor-fenetre", "maison", "--piece", str(rang)]


@pytest.mark.parametrize("piege", ["3", "--no-sandbox", "1; rm -rf ~", 10, -1, 2.5, 1e9, True, [1], {"rang": 1}, "Salon", "--piece=2"])
def test_rien_d_autre_qu_un_entier_n_entre_dans_la_commande(piege):
    assert js("fenetre.js", "commande", piege) == ["igor-fenetre", "maison"]


def test_la_surcouche_ne_lance_igor_fenetre_que_par_cette_regle():
    for f in SURCOUCHE.rglob("*.qml"):
        if "banc" in f.parts:
            continue
        texte = "\n".join(l.split("//", 1)[0] for l in f.read_text().splitlines())
        assert "igor-fenetre" not in texte, f.name       # le nom du programme n'est écrit que dans fenetre.js
    assert re.search(r"execDetached\(Regles\.commande\(rang\)\)", (SURCOUCHE / "services" / "Fenetre.qml").read_text())


def test_la_page_des_touches_dit_super_m_comme_hyprland():
    assert '["La fenêtre Maison", ["Super", "M"]]' in (SURCOUCHE / "panneaux" / "Raccourcis.js").read_text()
    assert 'hl.bind("SUPER + M"' in (SURCOUCHE.parent / "nixos" / "hyprland.nix").read_text()

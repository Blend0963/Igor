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


# ----- d'où l'on ouvre la fenêtre (croquis 217, planche 8) -----

def _qml(*chemin):
    """Le texte d'un fichier QML, sans ses commentaires de fin de ligne."""
    return "\n".join(l.split("//", 1)[0] for l in SURCOUCHE.joinpath(*chemin).read_text().splitlines())


def test_la_sonde_de_presence_est_fixe():
    assert js("fenetre.js", "sonde") == ["sh", "-c", "command -v igor-fenetre >/dev/null 2>&1"]


@pytest.mark.parametrize("texte, attendu", [
    ("maison", True), ("Maison", True), ("  MAI ", True), ("ma", True), ("maisons", False), ("m", False), ("", False),
    ("la maison", False), ("salon", False), (None, False), (12, False),
])
def test_le_lanceur_propose_la_fenetre_pour_le_debut_du_mot_maison(texte, attendu):
    assert js("fenetre.js", "repond", texte) is attendu


def test_le_geste_maison_des_commandes_ouvre_la_maison_entiere():
    texte = _qml("Commandes.qml")
    assert re.search(r"function maison\(\): void \{ Fenetre\.ouvrir\(0\); \}", texte)
    # aucun geste ne prend d'argument : rien ne peut arriver de l'extérieur jusqu'à la ligne de commande
    assert not re.search(r"function \w+\([^)]+\)", texte)


def test_la_pastille_lampe_bascule_et_ouvre_la_maison_par_l_autre_clic():
    texte = _qml("barre", "Barre.qml")
    lampe = texte[texte.index('icone: "lampe"'):]
    lampe = lampe[:lampe.index("Pastille {")]
    assert re.search(r"onActive: \{ if \(Maison\.lampe\) Maison\.basculer\(Maison\.lampe\.id\); \}", lampe)
    assert re.search(r"onAutre: Fenetre\.ouvrir\(0\)", lampe)


def test_le_lanceur_a_sa_ligne_maison_sans_rang_venu_du_site():
    texte = _qml("panneaux", "Lanceur.qml")
    assert 'genre: "fenetre"' in texte
    assert re.search(r'l\.genre === "fenetre"\) \{ Bureau\.fermer\(\); Fenetre\.ouvrir\(0\); \}', texte)
    assert texte.count("Fenetre.ouvrir(") == 1


def test_le_volet_mene_a_toute_la_maison():
    texte = _qml("panneaux", "Volet.qml")
    assert '"Toute la maison"' in texte
    assert re.search(r"Bureau\.fermer\(\); Fenetre\.ouvrir\(0\)", texte)
    assert texte.count("Fenetre.ouvrir(") == 1


def test_la_fenetre_ne_s_ouvre_que_par_un_rang_ecrit_dans_la_surcouche():
    # Partout, l'argument de Fenetre.ouvrir est le chiffre 0 écrit en dur : jamais une valeur venue du site.
    for f in SURCOUCHE.rglob("*.qml"):
        if "banc" in f.parts or f.name == "Fenetre.qml":
            continue
        for appel in re.findall(r"Fenetre\.ouvrir\(([^)]*)\)", "\n".join(l.split("//", 1)[0] for l in f.read_text().splitlines())):
            assert appel == "0", f.name


def test_une_action_a_confirmer_est_refusee_proprement_par_la_surcouche():
    # Le volet et le lanceur ne savent pas poser la question d'une action lourde (portail, garage…) : ils la refusent
    # en le disant, et le jeton de confirmation n'est jamais renvoyé d'ici (seule la fenêtre Maison confirme).
    igor = _qml("services", "Igor.qml")
    assert re.search(r'a_confirmer: "[^"]*confirmation[^"]*fenêtre Maison[^"]*"', igor)
    assert re.search(r'verrouille: "[^"]+"', igor)
    for f in SURCOUCHE.rglob("*.qml"):
        if "banc" not in f.parts:
            assert not re.search(r"\bconfirme\b", "\n".join(l.split("//", 1)[0] for l in f.read_text().splitlines())), f.name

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
    assert '["Maison", ["Super", "M"]]' in (SURCOUCHE / "panneaux" / "Raccourcis.js").read_text()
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


def test_le_rond_lampe_des_reglages_bascule_et_ouvre_la_maison_par_son_nom():
    # Croquis 223 : la lampe a quitté la barre pour les réglages rapides (un rond). Un appui la bascule ;
    # son nom (ou un clic droit), si la fenêtre Maison est là, l'ouvre.
    texte = _qml("panneaux", "Rapide.qml")
    lampe = texte[texte.index('icone: "lampe"'):]
    lampe = lampe[:lampe.index("Rond {", 1)] if lampe.count("Rond {") else lampe
    assert re.search(r"onActive: \{ if \(Maison\.lampe\) Maison\.basculer\(Maison\.lampe\.id\); \}", lampe)
    assert re.search(r"onOuvre: \{ Bureau\.fermer\(\); Fenetre\.ouvrir\(0\); \}", lampe)
    # la barre n'a plus de pastille lampe
    assert 'icone: "lampe"' not in _qml("barre", "Barre.qml")


def test_le_lanceur_a_sa_ligne_maison_sans_rang_venu_du_site():
    texte = _qml("panneaux", "Lanceur.qml")
    assert 'genre: "fenetre"' in texte
    assert re.search(r'l\.genre === "fenetre"\) \{ Bureau\.fermer\(\); Fenetre\.ouvrir\(0\); \}', texte)
    assert texte.count("Fenetre.ouvrir(") == 1


def test_le_volet_mene_a_toute_la_maison():
    texte = _qml("panneaux", "Volet.qml")
    assert 'geste: Fenetre.presente ? "Maison" : ""' in texte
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
    assert re.search(r'a_confirmer: "[^"]*[Cc]onfirmation[^"]*page Maison[^"]*"', igor)
    assert re.search(r'verrouille: "[^"]+"', igor)
    for f in SURCOUCHE.rglob("*.qml"):
        if "banc" not in f.parts:
            assert not re.search(r"\bconfirme\b", "\n".join(l.split("//", 1)[0] for l in f.read_text().splitlines())), f.name


# ----- la fenêtre « Igor » (les pages), demandée par la surcouche -----

FIL = "11111111-1111-4111-8111-111111111111"


def _table():
    import json
    return [p for p in json.loads((SURCOUCHE.parent / "fenetre" / "page" / "pages" / "pages.json").read_text(encoding="utf-8")) if "document" in p]


def test_les_pages_que_la_surcouche_connait_sont_celles_de_la_table():
    assert js("fenetre.js", "pages") == [{"nom": p["nom"], "libelle": p["libelle"]} for p in _table()]


def test_la_commande_des_pages_est_une_liste_fixe():
    assert js("fenetre.js", "commandePages", None, None) == ["igor-fenetre", "pages"]
    assert js("fenetre.js", "commandePages", "memoire", None) == ["igor-fenetre", "pages", "--page", "memoire"]
    assert js("fenetre.js", "commandePages", "fils", FIL) == ["igor-fenetre", "pages", "--fil", FIL]
    assert js("fenetre.js", "commandePages", None, FIL) == ["igor-fenetre", "pages", "--fil", FIL]
    for p in _table():
        assert js("fenetre.js", "commandePages", p["nom"], None) == (["igor-fenetre", "homelab"] if p["nom"] == "homelab" else ["igor-fenetre", "pages", "--page", p["nom"]])
    # « Homelab » a sa fenêtre ; son terminal, une commande fixe elle aussi, offerte par le lanceur au début de trois mots.
    assert js("fenetre.js", "commandeHomelab", True) == ["igor-fenetre", "homelab", "--terminal"] and js("fenetre.js", "commandeHomelab", "; ls") == ["igor-fenetre", "homelab"]
    assert all(js("fenetre.js", "repondTerminal", q) for q in ("term", "machines", " SSH")) and not any(js("fenetre.js", "repondTerminal", q) for q in ("", "te", "minal", None))


@pytest.mark.parametrize("page, fil", [("maison", None), ("--no-sandbox", None), ("memoire; rm -rf ~", None), ("../x", None), (3, None), (["memoire"], None), ("Mémoire", None),
                                        (None, "pas-un-fil"), (None, "AAAAAAAA-1111-4111-8111-111111111111"), (None, FIL + " --no-sandbox"), ("fils", "--page"), (None, 12), ("memoire", FIL)])
def test_rien_d_autre_qu_une_page_de_la_table_ou_un_identifiant_de_fil_n_entre_dans_la_commande(page, fil):
    c = js("fenetre.js", "commandePages", page, fil)
    assert c in (["igor-fenetre", "pages"], ["igor-fenetre", "pages", "--page", "memoire"]), c
    assert c == ["igor-fenetre", "pages"] or (page == "memoire")


@pytest.mark.parametrize("texte, attendus", [
    ("mém", ["memoire"]), ("memoire", ["memoire"]), ("AGENDA", ["agenda"]), ("not", ["notes"]), ("rapp", ["rappels"]), ("conversations", ["fils"]), ("téléphone", ["telephone"]),
    ("coû", ["couts"]), ("réglages", ["reglages"]), ("igor", ["reglages"]), ("no", []), ("", []), ("maison", []), ("xyz", []), (None, []), (12, []),
])
def test_le_lanceur_propose_une_page_pour_le_debut_d_un_mot_de_son_nom(texte, attendus):
    assert [p["nom"] for p in js("fenetre.js", "pagesPour", texte)] == attendus


def test_la_surcouche_demande_les_pages_par_cette_seule_regle_et_les_touches_disent_super_g():
    fenetre = (SURCOUCHE / "services" / "Fenetre.qml").read_text()
    assert re.search(r"execDetached\(Regles\.commandePages\(nom, fil\)\)", fenetre) and fenetre.count("execDetached") == 6
    assert 'execDetached(["igor-bureau", "joindre", d.jeton])' in fenetre
    assert "const c = Regles.demandee(ouvrir, _derniere, Date.now());" in fenetre and "execDetached(c)" in fenetre
    assert '["Pages", ["Super", "G"]]' in (SURCOUCHE / "panneaux" / "Raccourcis.js").read_text()
    assert 'hl.bind("SUPER + G"' in (SURCOUCHE.parent / "nixos" / "hyprland.nix").read_text()
    lanceur = _qml("panneaux", "Lanceur.qml")
    assert "Fenetre.pages(l.objet.nom, null)" in lanceur and "Fenetre.pagesPour(texte)" in lanceur


def test_un_geste_demande_par_une_fenetre_est_d_une_forme_fermee_et_ne_sert_qu_une_fois():
    j = "a" * 32
    for genre in ("joindre", "dicter", "dicter_fin"):
        assert js("fenetre.js", "geste", {"genre": genre, "jeton": j, "a": 1000}, 0, 2000) == {"genre": genre, "jeton": j}
    bon = {"genre": "joindre", "jeton": j, "a": 1000}
    for g, dernier, maintenant in ((bon, 1000, 2000), (bon, 0, 20000), ({**bon, "genre": "sh"}, 0, 2000), ({**bon, "jeton": "$(x)"}, 0, 2000), ({**bon, "jeton": j + "\n"}, 0, 2000), ({**bon, "a": "1000"}, 0, 2000), (None, 0, 0), ("x", 0, 0)):
        assert js("fenetre.js", "geste", g, dernier, maintenant) is None


def test_une_page_n_ouvre_le_micro_qu_au_grand_jour():
    voix = _qml("services", "Voix.qml")
    dicter = voix[voix.index("function dicter(jeton)"):voix.index("function dicterFin")]
    assert 'commande: "session"' in dicter and "enregistreur.running" not in dicter      # la même porte que F12 : la session relue, puis ouvrir()
    assert voix.count("enregistreur.running = true") == 1 and "_session !== \"actif\" || !_permis" in voix


# ----- une fenêtre d'Igor en demande une autre : le service l'écrit, la surcouche l'ouvre une fois -----

@pytest.mark.parametrize("ouvrir,derniere,attendu", [
    ({"page": "maison", "a": 1000}, 0, ["igor-fenetre", "maison"]),
    ({"page": "notes", "a": 1000}, 0, ["igor-fenetre", "pages", "--page", "notes"]),
    ({"page": "notes", "a": 1000}, 1000, None),                 # déjà faite : le fichier se relit sans cesse
    ({"page": "notes", "a": -30000}, 0, None),                  # vieille
    ({"page": "notes; touch x", "a": 1000}, 0, None),
    ({"page": ["notes"], "a": 1000}, 0, None),
    ({"page": "notes", "a": "1000"}, 0, None),
    (None, 0, None),
])
def test_une_fenetre_demandee_par_l_autre_s_ouvre_une_seule_fois(ouvrir, derniere, attendu):
    assert js("fenetre.js", "demandee", ouvrir, derniere, 2000) == attendu


# ----- la fenêtre « Explorer » (la carte) -----

def test_explorer_une_commande_fixe_sans_argument():
    for piege in ((), ("--no-sandbox",), (3, "Paris")):
        assert js("fenetre.js", "commandeExplorer", *piege) == ["igor-fenetre", "explorer"]
    assert re.search(r"function explorer\(\) \{[^}]*execDetached\(Regles\.commandeExplorer\(\)\)", _qml("services", "Fenetre.qml"))
    texte = _qml("panneaux", "Lanceur.qml")
    assert re.search(r'l\.genre === "explorer"\) \{ Bureau\.fermer\(\); Fenetre\.explorer\(\); \}', texte) and texte.count("Fenetre.explorer(") == 2
    assert '["Explorer", ["Super", "X"]]' in (SURCOUCHE / "panneaux" / "Raccourcis.js").read_text()
    assert 'hl.bind("SUPER + X"' in (SURCOUCHE.parent / "nixos" / "hyprland.nix").read_text()


@pytest.mark.parametrize("texte, attendu", [("exp", True), ("Explorer", True), ("car", True), ("Carte ", True), ("ex", False), ("cartes", False), ("", False), (None, False), (3, False)])
def test_le_lanceur_propose_explorer(texte, attendu):
    assert js("fenetre.js", "repondExplorer", texte) is attendu


def test_un_bouton_qui_porte_un_nom_a_une_largeur_bornee():
    """« Supprimer « nom » » sortait du cadre avec un nom de réseau de 32 caractères."""
    panneaux = SURCOUCHE / "panneaux"
    for nom in ("ListeWifi.qml", "ListeBluetooth.qml"):
        ligne = next(x for x in (panneaux / nom).read_text(encoding="utf-8").splitlines() if 'texte: "Supprimer"; nom: ' in x)
        assert "largeurMax: colonne.width - " in ligne, nom

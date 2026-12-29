"""L'élan au pavé tactile : le calcul des fenêtres, et sa présence dans TOUT ce qui défile dans la surcouche."""
import re
import sys
from pathlib import Path

BUREAU = Path(__file__).parents[1]
sys.path.insert(0, str(BUREAU / "fenetre"))
from igor_fenetre.elan import Elan, MAXIMUM  # noqa: E402


def geste(e, pas, n=8, dt=0.01):
    e.debut()
    for i in range(n):
        e.ajouter(0, pas, i * dt)
    return (n - 1) * dt


def suite(e):
    total, images = 0, 0
    while (p := e.avancer(0.008)) is not None:
        total += p[1]
        images += 1
        assert images < 1000
    return total


def test_il_continue_dans_le_meme_sens_puis_s_arrete():
    for pas in (12, -12):
        e = Elan()
        t = geste(e, pas)
        assert e.lacher(t + 0.01) is True and abs(e.vitesse[1] - pas * 100) < 1
        total = suite(e)
        assert total * pas > 0 and 300 < abs(total) < 450


def test_pas_d_elan_si_les_doigts_s_arretent_ou_vont_lentement():
    e = Elan()
    t = geste(e, 12)
    assert e.lacher(t + 0.2) is False
    t = geste(e, 1)
    assert e.lacher(t) is False
    e.debut()
    e.ajouter(0, 50, 0)
    assert e.lacher(0.01) is False and e.avancer(0.008) is None


def test_la_vitesse_est_bornee():
    e = Elan()
    assert e.lacher(geste(e, 500)) and abs(e.vitesse[1]) <= MAXIMUM + 1


def test_tout_ce_qui_defile_dans_la_surcouche_a_son_elan():
    vus = 0
    for f in (BUREAU / "surcouche").rglob("*.qml"):
        if f.name == "Elan.qml":
            continue
        texte = f.read_text()
        defile = re.findall(r"^\s*(?:\w+: )?(?:Flickable|ListView|GridView) \{", texte, re.M)
        assert len(defile) == len(re.findall(r"\bElan \{ vue: \w+ \}", texte)), f.name
        vus += len(defile)
    assert vus >= 11


def test_rien_n_est_coupe_net_dans_la_surcouche():
    """Une barre invisible en haut et en bas du volet coupait les boutons : tout ce qui défile s'efface dans ses bords."""
    for f in (BUREAU / "surcouche").rglob("*.qml"):
        if f.name in ("Elan.qml", "Bords.qml"):
            continue
        texte = f.read_text()
        defile = re.findall(r"^\s*(?:\w+: )?(?:Flickable|ListView|GridView) \{", texte, re.M)
        assert len(defile) == len(re.findall(r"\bBords \{ vue: \w+", texte)), f.name
        if defile and f.name != "Lanceur.qml":
            assert not re.search(r"^\s*clip:", texte, re.M), f.name
    assert (BUREAU / "surcouche/bords/bords.frag.qsb").stat().st_size > 500


def test_les_trois_fenetres_ont_leur_elan_et_les_cartes_l_ignorent():
    for nom in ("hote.py", "hote_pages.py", "hote_explorer.py"):
        assert "elan.poser(fenetre)" in (BUREAU / "fenetre/igor_fenetre" / nom).read_text(), nom
    for nom in ("page/app.js", "page/explorer/carte.js"):
        assert "metaKey" in (BUREAU / "fenetre" / nom).read_text(), nom

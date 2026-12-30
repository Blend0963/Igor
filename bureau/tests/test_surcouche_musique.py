"""Les règles de la musique dans la barre (surcouche/services/musique.js), avec node, et ce que la surcouche s'interdit."""
import re

import pytest
from test_surcouche_js import SERVICES, js, pytestmark  # noqa: F401 - « pytestmark » saute ces essais sans node

SURCOUCHE = SERVICES.parent
E = lambda genre, etat="arret", present=True: {"genre": genre, "nom": genre, "lecteur": f"media_player.{genre}", "etat": etat, "present": present}      # noqa: E731


def test_quatre_enceintes_a_leur_place_celle_qui_joue_toujours():
    liste = [E("maison", "indisponible", False), E("telephone"), E("maison"), E("maison"), E("voiture"), E("pc"), E("maison", "lecture")]
    assert js("musique.js", "quatre", liste, 6) == [1, 4, 5, 6]
    assert js("musique.js", "quatre", liste, 5) == [1, 2, 4, 5]
    assert js("musique.js", "quatre", liste[:2], -1) == [0, 1]


def test_le_pas_des_demandes():
    pas = lambda **e: js("musique.js", "pas", {"relie": True, **e})      # noqa: E731
    assert pas(verrouille=True, ouverte=True) == 0 and pas(relie=False) == 0
    assert pas(ouverte=True, joue=True, present=True) == 3000
    assert pas(joue=True, present=True) == 6000 and pas(present=True) == 15000 and pas() == 30000


def test_sans_lien_la_pastille_s_efface_sauf_le_son_d_ici():
    oubli = lambda **e: js("musique.js", "oubli", e)      # noqa: E731
    assert oubli(relie=True, la=True) == 0
    assert 30000 <= oubli(relie=False, la=True, sonIci=False) <= 60000 and oubli(relie=False, la=False, sonIci=True) <= 60000
    assert oubli(relie=False, la=True, sonIci=True) == 600000      # mpv joue sa réserve ; elle a une fin
    m = (SERVICES / "Musique.qml").read_text()
    assert "running: !Theme.demo && musique.vue !== null && musique._oubli > 0; onTriggered: { musique.vue = null" in m


def test_lire_ne_garde_qu_une_vue_lisible():
    assert js("musique.js", "lire", {"ok": True}) is None
    assert js("musique.js", "lire", {"musique": {"enceintes": [E("pc")], "joue": 7}, "son_ici": 1}) == {"enceintes": [E("pc")], "joue": -1, "ancien": False, "sonIci": False}


@pytest.mark.parametrize("s,dit", [(0, "0:00"), (92, "1:32"), (3725, "1:02:05"), (None, "0:00")])
def test_les_temps(s, dit):
    assert js("musique.js", "temps", s) == dit


def test_la_couleur_vive_ne_se_dilue_pas():
    rose, cyan, noir = [230, 60, 120, 255], [80, 210, 220, 255], [10, 10, 12, 255]
    r, v, b = js("musique.js", "couleur", (rose * 6 + cyan * 3 + noir * 20))
    assert r > 170 and v < 90 and b < 130
    assert js("musique.js", "couleur", []) == [118, 98, 160]
    assert js("musique.js", "hexa", [255, 0, 300]) == "ff00ff"


def test_cava_des_nombres_et_rien_d_autre():
    assert js("musique.js", "mesures", "0;50;100;120;") == [0, .5, 1, 1]
    for faux in ("", "1;2;", "a;b;c;d;", "1;2;3;4", "1;2;3;4;" * 40):
        assert js("musique.js", "mesures", faux) is None
    assert js("musique.js", "mesuree", [0, 1], 1, 3) == .5


def test_le_spectre_dessine_tient_dans_sa_place():
    for large in (True, False):
        for i in range(96):
            assert .0 < js("musique.js", "dessinee", i, 96, large, 1.5 + i) <= 1


def test_cava_n_ecoute_que_la_sortie_et_n_est_lance_que_si_on_le_voit():
    conf = (SERVICES / "cava.conf").read_text()
    assert "source = auto" in conf and "raw_target = /dev/stdout" in conf
    spectre = (SERVICES / "Spectre.qml").read_text()
    assert re.search(r"vivant: Musique\.joue && regards > 0 && Theme\.animations && Energie\.profil !== 0", spectre)
    assert "running: spectre.vivant" in spectre


def test_le_bureau_anime_est_eteint_d_origine_et_cede_a_l_economie():
    m = (SERVICES / "Musique.qml").read_text()
    assert 'property bool anime: Theme.demo &&' in m
    assert "bureauAnime: anime && joue && Theme.animations && Energie.profil !== 0 && !_verrouille" in m
    bordure = (SERVICES / "reel" / "Bordure.qml").read_text()
    assert '"igor-bordure"' in bordure and bordure.count('"rendre"') == 2

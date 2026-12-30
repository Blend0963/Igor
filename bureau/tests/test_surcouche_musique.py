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


def test_cava_des_nombres_et_rien_d_autre():
    assert js("musique.js", "mesures", "0;50;100;120;") == [0, .5, 1, 1]
    for faux in ("", "1;2;", "a;b;c;d;", "1;2;3;4", "1;2;3;4;" * 40):
        assert js("musique.js", "mesures", faux) is None
    assert js("musique.js", "mesuree", [0, 1], 1, 3) == .5


def test_le_spectre_dessine_tient_dans_sa_place():
    for i in range(40):
        assert .0 < js("musique.js", "dessinee", i % 4, 1.5 + i) <= 1


def test_cava_n_ecoute_que_la_sortie_et_n_est_lance_que_si_on_le_voit():
    conf = (SERVICES / "cava.conf").read_text()
    assert "source = auto" in conf and "raw_target = /dev/stdout" in conf
    spectre = (SERVICES / "Spectre.qml").read_text()
    assert re.search(r"vivant: Musique\.joue && regards > 0 && Theme\.animations && Energie\.profil !== 0", spectre)
    assert "running: spectre.vivant" in spectre


def test_les_barres_ne_sont_que_dans_la_pastille():
    """Demande de l'utilisateur : des barres animées dans la page « Musique » et à côté du titre dans la barre, nulle part ailleurs."""
    ou = {f.relative_to(SURCOUCHE).as_posix() for f in SURCOUCHE.rglob("*.qml") if re.search(r"\bBarres \{|\bSpectre\.", f.read_text())}
    assert ou == {"barre/PastilleMusique.qml", "composants/Barres.qml"}
    assert not list((SURCOUCHE.parent).glob("nixos/musique/*bordure*"))


def test_une_panne_de_music_assistant_se_dit():
    assert 'ma_hors_ligne: "Music Assistant hors ligne"' in (SERVICES / "Igor.qml").read_text()


def test_une_pochette_manquee_est_redemandee():
    m = (SERVICES / "Musique.qml").read_text()
    assert re.search(r'interval: 20000; repeat: true; running: [^;]*_pas > 0 && [^;]*pochette === ""; onTriggered: musique\._peindre\(\)', m)


def test_la_bordure_du_bureau_anime_est_rendue_une_fois():
    m = (SERVICES / "Musique.qml").read_text()
    assert m.count("RENDRE_BORDURE") == 1 and m.index("Component.onCompleted") < m.index("RENDRE_BORDURE")
    assert "var RENDRE_BORDURE = 'if igor_bordure then " in (SERVICES / "musique.js").read_text()

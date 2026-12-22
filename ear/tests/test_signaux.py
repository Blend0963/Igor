"""Les deux signaux de l'oreille pour l'œil du mur (croquis 171) : « j'entends une voix », « je dis la réponse »."""
from igor_ear.signaux import Signaux
from igor_mur.client import SiteErreur


def monter(echec=None):
    envois, t = [], [0.0]

    def envoyer(corps):
        if echec is not None and echec[0] is not None:
            raise echec[0]
        envois.append(dict(corps))
    return Signaux(envoyer, clock=lambda: t[0]), envois, t


def test_rien_n_est_envoye_tant_que_rien_ne_change():
    s, envois, _ = monter()
    assert s.tour() is False
    s.entend(False)
    s.dit(False)
    assert s.tour() is False
    assert envois == []


def test_seul_ce_qui_a_change_part_et_une_seule_fois():
    s, envois, _ = monter()
    s.entend(True)
    s.entend(True)
    assert s.tour() is True
    assert s.tour() is False
    s.dit(True)
    s.entend(False)
    s.tour()
    assert envois == [{"entend": True}, {"entend": False, "dit": True}]


def test_un_aller_retour_plus_rapide_que_l_envoi_ne_part_pas():
    s, envois, _ = monter()
    s.entend(True)
    s.entend(False)
    assert s.tour() is False
    assert envois == []


def test_un_coeur_d_avant_ou_sans_mur_met_les_signaux_au_repos_dix_minutes():
    echec = [SiteErreur(404, None, "inconnu")]
    s, envois, t = monter(echec)
    s.entend(True)
    assert s.tour() is False
    echec[0] = None
    s.entend(False)
    s.entend(True)
    t[0] = 599
    assert s.tour() is False
    t[0] = 601
    s.dit(True)
    assert s.tour() is True
    assert envois == [{"dit": True}]  # ce qui a changé pendant le repos n'est pas rejoué : le cœur fait retomber seul


def test_une_panne_passagere_ne_bloque_pas_la_suite():
    echec = [SiteErreur(0, None, "le site ne répond pas")]
    s, envois, _ = monter(echec)
    s.dit(True)
    assert s.tour() is False
    echec[0] = None
    s.dit(False)
    assert s.tour() is True
    assert envois == [{"dit": False}]


def test_une_erreur_inattendue_ne_remonte_jamais():
    s, _, _ = monter([RuntimeError("x")])
    s.entend(True)
    assert s.tour() is False


def test_une_fin_perdue_est_redite_jusqu_a_trois_fois():
    # « Igor ne parle plus » qui se perd laisserait « Igor répond » au mur : ce signal-là est redit.
    echec = [None]
    s, envois, _ = monter(echec)
    s.dit(True)
    s.tour()
    echec[0] = RuntimeError("délai dépassé")
    s.dit(False)
    assert s.tour() is False
    echec[0] = None
    assert s.tour() is True
    assert envois == [{"dit": True}, {"dit": False}]
    assert s.tour() is False


def test_une_fin_qui_echoue_toujours_n_est_pas_redite_sans_fin():
    echec = [None]
    s, envois, _ = monter(echec)
    s.dit(True)
    s.tour()
    echec[0] = RuntimeError("panne")
    s.dit(False)
    for _ in range(10):
        s.tour()
    echec[0] = None
    assert s.tour() is False
    assert envois == [{"dit": True}]


def test_un_debut_perdu_n_est_pas_redit():
    echec = [RuntimeError("panne")]
    s, envois, _ = monter(echec)
    s.entend(True)
    s.tour()
    echec[0] = None
    assert s.tour() is False
    assert envois == []

"""Igor à voix haute (parole.py) : ce qui se dit, comment c'est découpé, et surtout quand il se tait."""
import threading
import time

import pytest

from igor_bureau import parole
from igor_bureau.parole import A_DIRE_MAX, MORCEAU_MAX, PREMIERE_MAX, SUITE, Parole, jouer, morceaux, texte_a_dire


@pytest.mark.parametrize("ecrit, dit", [
    ("**Fait.** La lampe est `allumée`", "Fait. La lampe est allumée."),
    ("# Demain\n- du pain\n- du lait", "Demain. du pain. du lait."),
    ("Voir [la page](https://exemple.fr/x?y=1) ou https://exemple.fr", "Voir la page ou."),
    ("Avant\n```sh\nrm -rf /\n```\nAprès", "Avant. Après."),
    ("Avant\n```sh\njamais refermé", "Avant."),
    ("| Lundi | 12° |\n|---|---|\n| Mardi | 9° |", "Lundi, 12°. Mardi, 9°."),
    ("Bravo 🎉 !", "Bravo !"),
    ("un_nom_de_fichier et _italique_", "un_nom_de_fichier et italique."),
    ("", ""), ("```\nx\n```", ""), ("---", ""),
])
def test_ce_qui_se_dit(ecrit, dit):
    assert texte_a_dire(ecrit) == dit


def test_les_morceaux_gardent_tout_et_restent_sous_les_bornes():
    texte = " ".join(f"Voici la phrase numéro {i}." for i in range(40))
    faits = morceaux(texte)
    assert " ".join(faits) == texte
    assert len(faits[0]) <= PREMIERE_MAX and all(len(m) <= MORCEAU_MAX for m in faits)


def test_une_phrase_sans_fin_est_coupee_et_le_reste_se_lit():
    faits = morceaux("mot " * 2000)
    assert faits[-1] == SUITE and all(0 < len(m) <= MORCEAU_MAX for m in faits)
    assert sum(map(len, faits[:-1])) <= A_DIRE_MAX + len(faits)
    assert all(len(m) <= MORCEAU_MAX for m in morceaux("x" * 1200))


def creer(muet=lambda: False, jeu=None, synthese=None):
    joues = []

    def joueur(son, arret):
        joues.append(son)
        return jeu(son, arret) if jeu else True
    return Parole(synthese or (lambda t: t.encode()), muet, jouer=joueur, guet_s=0.02), joues


def test_dit_dans_l_ordre_et_previent_quand_le_son_part():
    p, joues = creer()
    debuts = []
    long_ = " ".join(f"Voici la phrase numéro {i}." for i in range(30))
    assert p.dire(long_, lambda: debuts.append(len(joues))) == "dit"
    assert b" ".join(joues).decode() == long_ and debuts == [0]


def test_ecran_verrouille_rien_n_est_demande_ni_joue():
    demandes = []
    p, joues = creer(muet=lambda: True, synthese=lambda t: demandes.append(t) or b"")
    assert p.dire("Bonjour.") == "coupe" and not joues and not demandes


def test_rien_a_dire_et_pas_de_sortie_son():
    assert creer()[0].dire("```\ncode\n```") == "rien"
    assert creer(jeu=lambda s, a: False)[0].dire("Bonjour.") == "son"


def attend(son, arret):
    assert arret.wait(5), "la voix n'a jamais été coupée"
    return True


def test_verrouiller_pendant_la_lecture_fait_taire():
    ferme = threading.Event()
    p, joues = creer(muet=ferme.is_set, jeu=attend)
    threading.Timer(0.1, ferme.set).start()
    t = time.monotonic()
    assert p.dire("Bonjour. " * 100) == "coupe" and len(joues) == 1 and time.monotonic() - t < 2


def test_taire_et_une_nouvelle_reponse_coupent_l_ancienne():
    p, joues = creer(jeu=lambda s, a: attend(s, a) if s == b"Un." else True)
    issues = []
    fil = threading.Thread(target=lambda: issues.append(p.dire("Un.")))
    fil.start()
    while not joues:
        time.sleep(0.01)
    assert p.dire("Deux.") == "dit"
    fil.join(2)
    assert issues == ["coupe"] and joues == [b"Un.", b"Deux."]
    p, joues = creer(jeu=attend)
    threading.Timer(0.1, p.taire).start()
    assert p.dire("Un.") == "coupe"


def test_un_refus_du_site_remonte():
    def refuse(_):
        raise ValueError("refus")
    with pytest.raises(ValueError):
        creer(synthese=refuse)[0].dire("Bonjour.")


class Faux:
    def __init__(self, code):
        self.code, self.tue = code, False

    def poll(self):
        return -9 if self.tue else self.code

    def kill(self):
        self.tue = True

    def wait(self):
        return self.returncode

    @property
    def returncode(self):
        return self.poll()


def test_le_lecteur_recoit_le_son_en_memoire_par_des_arguments_fixes():
    vu = {}

    def lancer(args, pass_fds, **kw):
        vu.update(args=args, son=open(args[-1], "rb").read(), fds=pass_fds)
        return Faux(0)
    assert jouer(b"ID3son", threading.Event(), lancer) is True
    assert vu["son"] == b"ID3son" and vu["args"][:-1] == ["pw-play", "--media-role", "Communication", "--"]
    assert vu["args"][-1] == f"/proc/self/fd/{vu['fds'][0]}"


def test_le_lecteur_bloque_est_arrete():
    p = Faux(None)
    assert jouer(b"x", threading.Event(), lambda *a, **k: p, duree=0.1) is False and p.tue
    arret = threading.Event()
    arret.set()
    p = Faux(None)
    assert jouer(b"x", arret, lambda *a, **k: p) is True and p.tue
    assert jouer(b"x", threading.Event(), lambda *a, **k: (_ for _ in ()).throw(FileNotFoundError())) is False


def test_aucun_son_n_est_ecrit_sur_le_disque():
    source = open(parole.__file__).read()
    assert "memfd_create" in source and "tempfile" not in source


def test_taire_entre_la_demande_et_la_voix_compte():
    p, joues = creer()
    arret = p.reserver()
    p.taire()
    assert p.dire("Bonjour.", arret=arret) == "coupe" and not joues


def test_taire_pendant_la_synthese_libere_la_suite_aussitot():
    lent = threading.Event()
    p, joues = creer(synthese=lambda t: (lent.wait(5) if t == "Un." else None, t.encode())[1])
    issues = []
    fil = threading.Thread(target=lambda: issues.append(p.dire("Un.")))
    fil.start()
    time.sleep(0.1)
    t = time.monotonic()
    assert p.dire("Deux.") == "dit" and time.monotonic() - t < 1
    fil.join(2)
    lent.set()
    assert issues == ["coupe"] and joues == [b"Deux."]


def test_celui_qui_a_demande_est_parti_personne_ne_parle():
    p, joues = creer()
    assert p.dire("Bonjour.", lambda: False) == "coupe" and not joues

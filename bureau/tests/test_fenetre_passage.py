"""D'une fenêtre d'Igor à l'autre (passage.py), sans Qt : celle qu'on quitte se ferme quand la nouvelle est devant."""
import sys
from pathlib import Path

import pytest

BUREAU = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BUREAU / "fenetre"))
from igor_fenetre import pont, pont_pages, table  # noqa: E402
from igor_fenetre.passage import ATTENTE_S, Passage  # noqa: E402

VERS = '{"commande":"ouvrir_page","vers":"notes"}'
OUI = '{"ok":true}'


def neuf():
    t = [100.0]
    return Passage(lambda: t[0]), t


def test_la_nouvelle_fenetre_prend_la_place():
    p, _ = neuf()
    assert p.quitter() is False                 # aucune page demandée : passer à une autre fenêtre ne ferme rien
    p.noter(VERS, OUI)
    assert p.quitter() is True
    assert p.quitter() is False                 # une seule fois


@pytest.mark.parametrize("texte, reponse", [
    (VERS, '{"ok":false,"erreur":"occupe"}'), (VERS, "pas du json"), (VERS, "[]"), ("pas du json", OUI), ("[]", OUI),
    ('{"commande":"maison_vue"}', OUI), ('{"commande":"ouvrir_page","vers":"notes","garder":true}', OUI)])
def test_elle_reste_quand_rien_ne_la_remplace(texte, reponse):
    p, _ = neuf()
    p.noter(texte, reponse)
    assert p.quitter() is False


def test_une_demande_sans_suite_ne_ferme_rien_plus_tard():
    p, t = neuf()
    p.noter(VERS, OUI)
    t[0] += ATTENTE_S + .1
    assert p.quitter() is False


def test_garder_reste_a_l_hote():
    """« garder » (une saisie en cours) est pour l'hôte seul : le service ne le reçoit pas."""
    recu = []
    texte = '{"commande":"ouvrir_page","vers":"notes","garder":true}'
    m = pont.Pont("/x")
    m._echanger = lambda ligne, delai=None: recu.append(ligne) or OUI
    assert m.demander(texte) == OUI
    dossier = str(BUREAU / "fenetre/page/pages")
    pp = pont_pages.PontPages("/x", table.lire(dossier, "pages").commandes)
    pp._echanger_au_fil = lambda ligne, flux, delai=None: recu.append(ligne) or OUI
    assert pp.demander(texte, "fils.html") == OUI
    assert len(recu) == 2 and not any(b"garder" in l for l in recu)
    assert m.demander('{"commande":"ouvrir_page","vers":"notes","garder":"x"}') == pont.REFUS


def test_les_deux_hotes_s_en_servent():
    for nom in ("hote.py", "hote_pages.py"):
        s = (BUREAU / "fenetre/igor_fenetre" / nom).read_text(encoding="utf-8")
        assert "passage.noter(texte, reponse)" in s and "passage.changement(self, e)" in s, nom

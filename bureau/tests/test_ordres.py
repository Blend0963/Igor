"""Les ordres reçus du site : verrouiller, concentration, notifications. TOUT le reste est ignoré."""
import pytest

from faux import FaussesActions, FauxSite, Journal, T
from igor_bureau.actions import Actions, commande_notification, texte_propre
from igor_bureau.client import SiteErreur
from igor_bureau.ordres import Ordres


def monter(**kw):
    site, actions, journal, conc = FauxSite(), FaussesActions(**kw), Journal(), []
    o = Ordres(site, actions, concentration=lambda active, jusqua: conc.append((active, jusqua)), log=journal)
    return o, site, actions, journal, conc


def ordre(kind, value=None, at=T, id="o1", **plus):
    return ("ordre", {"id": id, "at": at, "kind": kind, "value": value, **plus})


def note(titre="Igor", texte="Le lave-linge a fini.", at=T, id="m1", **plus):
    return ("message", {"id": id, "at": at, "kind": "notification", "title": titre, "text": texte, **plus})


def test_verrouiller():
    o, site, actions, journal, _ = monter()
    o.traiter(*ordre("verrouiller"))
    assert actions.verrous == 1 and site.recus == [["o1"]]


def test_verrouiller_trop_vieux_ou_trop_en_avance_est_ignore_mais_accuse():
    o, site, actions, _, _ = monter()
    o.traiter(*ordre("verrouiller", at=T - 121_000, id="a"))
    o.traiter(*ordre("verrouiller", at=T + 301_000, id="b"))
    o.traiter(*ordre("verrouiller", at="hier", id="c"))
    o.traiter(*ordre("verrouiller", at=True, id="d"))
    assert actions.verrous == 0 and site.recus == [["a"], ["b"], ["c"], ["d"]]


def test_verrouiller_avec_une_valeur_est_ignore():
    o, _, actions, _, _ = monter()
    o.traiter(*ordre("verrouiller", value="--help"))
    assert actions.verrous == 0


def test_concentration():
    o, site, _, _, conc = monter()
    o.traiter(*ordre("concentration", {"active": True, "jusqua": T + 3_600_000}))
    o.traiter(*ordre("concentration", {"active": False, "jusqua": None}, id="o2"))
    assert conc == [(True, T + 3_600_000), (False, None)] and site.recus == [["o1"], ["o2"]]


@pytest.mark.parametrize("valeur", [None, True, "oui", {"active": "oui", "jusqua": None}, {"active": True, "jusqua": "demain"}, {"active": True, "jusqua": True}, {"active": True}, {"active": True, "jusqua": None, "commande": "x"}])
def test_concentration_de_mauvaise_forme_est_ignoree(valeur):
    o, _, _, _, conc = monter()
    o.traiter(*ordre("concentration", valeur))
    assert conc == []


@pytest.mark.parametrize("kind", ["ecran", "luminosite", "accueil", "sonner", "ouvrir", "lien", "texte", "obd", "maj", "fermer_page", "silence", "executer", "commande", "deverrouiller", "", None, 3])
def test_tout_autre_ordre_est_ignore(kind):
    o, site, actions, journal, conc = monter()
    o.traiter(*ordre(kind, "systemctl poweroff"))
    assert actions.verrous == 0 and actions.notes == [] and conc == []
    assert site.recus == [["o1"]]                 # accusé quand même : le site n'a pas à le rendre
    assert "poweroff" not in journal.tout()


@pytest.mark.parametrize("nom", ["etat", "relire", "position", "action", "telephone", "guidage", "igor", "moment", "cle_degradee", "inconnu"])
def test_les_autres_evenements_du_flux_sont_ignores_sans_accuse(nom):
    o, site, actions, _, conc = monter()
    o.traiter(nom, {"id": "x1", "kind": "verrouiller", "value": None, "at": T, "lat": 48.1})
    assert actions.verrous == 0 and actions.notes == [] and conc == [] and site.recus == []


def test_notification():
    o, site, actions, journal, _ = monter()
    o.traiter(*note(ouvre="panneau/maj"))
    assert actions.notes == [("Igor", "Le lave-linge a fini.")] and site.recus == [["m1"]]
    assert "lave-linge" not in journal.tout()     # jamais le texte dans le journal


def test_notification_rendue_deux_fois_n_est_montree_qu_une():
    o, _, actions, _, _ = monter()
    o.traiter(*note()); o.traiter(*note())
    assert len(actions.notes) == 1


def test_notification_vieille_d_une_heure_passe_mais_pas_de_deux_jours():
    o, _, actions, _, _ = monter()
    o.traiter(*note(at=T - 3_600_000, id="a"))
    o.traiter(*note(at=T - 2 * 86_400_000, id="b"))
    assert len(actions.notes) == 1


@pytest.mark.parametrize("donnees", [
    {"kind": "retour", "points": [[48.1, 2.1]]}, {"kind": "notification", "title": 3, "text": "x"}, {"kind": "notification", "title": "x"},
    {"kind": "notification", "title": "x", "text": ["a"]}, {"kind": "notification", "title": "x", "text": "   "}, {"kind": "autre", "title": "x", "text": "y"},
])
def test_message_de_mauvaise_forme_est_ignore(donnees):
    o, site, actions, _, _ = monter()
    o.traiter("message", {"id": "m9", "at": T, **donnees})
    assert actions.notes == [] and site.recus == [["m9"]]


def test_un_accuse_qui_echoue_ou_une_action_qui_leve_ne_fait_pas_tomber():
    o, site, actions, journal, _ = monter()
    site.recu = lambda ids: (_ for _ in ()).throw(SiteErreur(0, None, "site injoignable"))
    actions.verrouiller = lambda: (_ for _ in ()).throw(RuntimeError("boum"))
    o.traiter(*ordre("verrouiller"))
    o.traiter("ordre", "pas un dictionnaire")
    o.traiter("ordre", {"id": {"x": 1}, "kind": "verrouiller"})
    assert journal.lignes


# --- les vraies actions : des listes d'arguments, jamais un interpréteur ---

def test_la_notification_passe_apres_les_deux_tirets():
    assert commande_notification("Igor", "Bonjour") == ["notify-send", "--app-name=Igor", "--", "Igor", "Bonjour"]
    c = commande_notification("--hint=string:x:y", "-u critical; rm -rf ~ $(reboot) `id`")
    assert c[:3] == ["notify-send", "--app-name=Igor", "--"] and len(c) == 5
    assert c[3] == "--hint=string:x:y" and c[4] == "-u critical; rm -rf ~ $(reboot) `id`"   # du texte, rien d'autre


def test_le_texte_est_nettoye_et_borne():
    assert texte_propre("a\x00b\x1b[31mc\x7f", 80) == "ab[31mc"
    assert texte_propre("ligne 1\nligne 2\ttab", 80, lignes=True) == "ligne 1\nligne 2 tab"
    assert texte_propre("ligne 1\nligne 2", 80) == "ligne 1 ligne 2"
    assert len(texte_propre("x" * 5000, 1000)) == 1000
    c = commande_notification("", "<b>gras</b> & <a href=\"file:///etc/passwd\">lien</a>")
    assert c[3] == "Igor"
    # Aucun balisage venu du réseau n'est interprété, et rien n'est « échappé » : la surcouche affiche du texte brut,
    # elle montrerait « &lt; » tel quel. Les trois signes du balisage deviennent des signes voisins, sans effet.
    assert c[4] == "‹b›gras‹/b› ＆ ‹a href=\"file:///etc/passwd\"›lien‹/a›"
    assert not set("<>&") & set(c[4]) and "&lt;" not in c[4] and "&amp;" not in c[4]
    assert not set("<>&") & set(commande_notification("<i>titre</i> & co", "x")[3])


class FauxProcessus:
    def __init__(self):
        self.appels = []

    def __call__(self, args, **kw):
        self.appels.append((args, kw))

        class R:
            returncode = 0
            stdout = "9\n"
        return R()


def test_les_actions_lancent_des_listes_sans_interpreteur():
    p = FauxProcessus()
    a = Actions(lancer=p, env={"XDG_SESSION_ID": "4"})
    assert a.notifier("Igor", "Bonjour; reboot") is True
    assert a.verrouiller() is True
    for args, kw in p.appels:
        assert isinstance(args, list) and "shell" not in kw
    assert p.appels[0][0] == ["notify-send", "--app-name=Igor", "--", "Igor", "Bonjour; reboot"]
    assert p.appels[1][0] == ["loginctl", "lock-session", "4"]


def test_verrouiller_trouve_la_session_quand_l_environnement_ne_la_dit_pas():
    p = FauxProcessus()
    Actions(lancer=p, env={"XDG_SESSION_ID": "$(reboot)"}, uid=1000).verrouiller()
    assert p.appels[0][0] == ["loginctl", "show-user", "1000", "-p", "Display", "--value"]
    assert p.appels[1][0] == ["loginctl", "lock-session", "9"]


def test_une_commande_absente_rend_faux_sans_lever():
    def absent(args, **kw):
        raise FileNotFoundError(args[0])
    a = Actions(lancer=absent, env={})
    assert a.notifier("a", "b") is False and a.verrouiller() is False


# --- le verrouillage à distance ne dit « fait » que si l'écran est vraiment verrouillé ---

def test_verrouiller_reussit_quand_la_session_se_verrouille():
    p, etats = FauxProcessus(), iter([False, False, True])
    a = Actions(lancer=p, env={"XDG_SESSION_ID": "4"}, verrouille=lambda: next(etats), dormir=lambda s: None)
    assert a.verrouiller() is True
    assert p.appels[0][0] == ["loginctl", "lock-session", "4"]


def test_verrouiller_echoue_si_rien_n_a_verrouille():
    """hypridle arrêté : « loginctl lock-session » finit bien, mais personne ne lance l'écran de verrouillage."""
    p, pauses = FauxProcessus(), []
    a = Actions(lancer=p, env={"XDG_SESSION_ID": "4"}, verrouille=lambda: False, dormir=pauses.append)
    assert a.verrouiller() is False
    assert 3 <= sum(pauses) <= 6          # il a attendu quelques secondes, pas davantage


def test_verrouiller_echoue_si_l_etat_de_la_session_est_illisible():
    def illisible():
        raise OSError("loginctl absent")
    a = Actions(lancer=FauxProcessus(), env={"XDG_SESSION_ID": "4"}, verrouille=illisible, dormir=lambda s: None)
    assert a.verrouiller() is False


def test_un_verrouillage_qui_n_a_pas_eu_lieu_est_dit_au_journal_et_a_l_ecran():
    o, site, actions, journal, _ = monter(echec=True)
    actions.notifier = lambda titre, texte: actions.notes.append((titre, texte)) or True
    o.traiter(*ordre("verrouiller"))
    o.traiter(*ordre("verrouiller", id="o2"))
    assert "n'a pas eu lieu" in journal.tout()
    assert len(actions.notes) == 1 and "verrouill" in actions.notes[0][1]      # dit à l'écran, une fois par minute au plus
    assert site.recus == [["o1"], ["o2"]]

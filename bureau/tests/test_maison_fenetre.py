"""La fenêtre « Maison » côté service : la vue réduite à sa forme, les neuf commandes de la prise, la dernière vue en
mémoire seulement, l'écran verrouillé, les confirmations, « Placer », et le code de l'alarme qui ne laisse aucune trace."""
import json
import os

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from fauxsite import FauxOuvrir, Reponse
from maison_fictive import ALARME, LAMPE, VENTILO, plan, vue
from igor_bureau import maison
from igor_bureau.capteurs import Releveur
from igor_bureau.client import PLAN_MAX, Site, SiteErreur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.maison import action_vue_propre, alarme_propre, appareils_propres, tuile_propre, tuile_vue_propre, vue_propre
from igor_bureau.service import Bureau
from igor_bureau.signature import Cle

ID = "0123456789abcdef01234567"
ESC = "\x1b"
CODE = "839201"


# --- la forme de la vue -----------------------------------------------------------------------------------------

def test_une_vue_juste_passe_telle_quelle():
    assert vue_propre(vue()) == vue()


def test_les_types_elargis_ne_valent_que_pour_la_vue():
    assert tuile_vue_propre(VENTILO) == VENTILO
    assert tuile_propre(VENTILO) is None                    # la pièce et la recherche gardent leurs cinq types
    assert maison.TYPES == ("lampe", "volet", "prise", "son", "thermo")


@pytest.mark.parametrize("genre", ["serrure", "alarme", "camera", "lock", "", None, 3])
def test_ni_serrure_ni_alarme_ni_camera_ne_deviennent_une_tuile(genre):
    assert tuile_vue_propre({**LAMPE, "type": genre}) is None


def test_seuls_les_champs_connus_passent_et_les_textes_sont_nettoyes():
    sale = {**LAMPE, "nom": f"Lampe{ESC}]52;c;x\x07\u202e d'essai\n", "commande": "rm -rf ~", "html": "<img src=x onerror=alert(1)>", "service": "lock.unlock"}
    t = tuile_vue_propre(sale)
    assert set(t) == set(LAMPE) and ESC not in t["nom"] and "\n" not in t["nom"] and "\u202e" not in t["nom"]


@pytest.mark.parametrize("champ,valeur,attendu", [
    ("couleur", [255, 0, 300], None), ("couleur", [1, 2], None), ("couleur", "rouge", None), ("couleur", [1.4, 2, True], None),
    ("blanc", {"k": 2900, "min": 2200}, None), ("blanc", {"k": 99999, "min": 2200, "max": 6500}, {"k": None, "min": 2200, "max": 6500}),
    ("blanc", {"k": 2000, "min": 2200, "max": 6500}, {"k": None, "min": 2200, "max": 6500}),
    ("blanc", {"k": None, "min": 2200, "max": 6500}, {"k": None, "min": 2200, "max": 6500}),      # lampe éteinte ou en couleur
    ("blanc", {"k": 3000, "min": 6500, "max": 2200}, None), ("blanc", {"k": 2900, "min": 2200, "max": 6500, "x": 1}, {"k": 2900, "min": 2200, "max": 6500}),
    ("sait", ["couleur", "exec", "niveau", 3], ["niveau", "couleur"]), ("sait", "tout", []),
    ("depuis", -5, None), ("depuis", "hier", None), ("depuis", 1e30, None),
    ("valeur", 250, None), ("actif", "oui", False), ("commandable", 1, False),
])
def test_les_valeurs_douteuses_deviennent_sures(champ, valeur, attendu):
    assert tuile_vue_propre({**LAMPE, champ: valeur})[champ] == attendu


def test_la_securite_est_reduite_a_ses_champs():
    v = vue()
    v["securite"] = {"alarme": {**ALARME, "etat": "bizarre", "code": "1234", "modes": ["absence", "x" * 99, "nuit", "a", "b", "c", 4]},
                     "serrures": [{"nom": "Porte", "etat": "ouverte", "id": "s_0123456789ab", "commandable": True, "jeton": "x"}, {"nom": "", "etat": "ouverte"}, "x", {"nom": "Cave", "id": "lock.cave", "commandable": True}] + [{"nom": f"P{i}", "etat": "?"} for i in range(9)],
                     "cameras": ["x"]}
    s = vue_propre(v)["securite"]
    assert set(s) == {"alarme", "serrures", "alertes"} and s["alertes"] == []
    assert s["alarme"] == {"etat": "inconnue", "mode": None, "modes": ["absence", "nuit", "a", "b"], "desarmable": True}
    assert s["serrures"][0] == {"id": "s_0123456789ab", "nom": "Porte", "etat": "ouverte", "commandable": True} and s["serrures"][1] == {"id": None, "nom": "Cave", "etat": "inconnue", "commandable": False} and len(s["serrures"]) == 6 and s["serrures"][1]["etat"] == "inconnue"
    assert alarme_propre("x") is None


def test_les_comptes_sont_bornes_et_sans_doublon():
    v = vue()
    v["pieces"] = [{"nom": f"Pièce {i}", "temperature": 500, "tuiles": [{**LAMPE, "id": f"light.l{i}_{j}"} for j in range(60)]} for i in range(45)]
    v["pieces"][1]["tuiles"][0] = dict(v["pieces"][0]["tuiles"][0])           # un doublon d'une pièce à l'autre
    v["ailleurs"] = [{**LAMPE, "id": f"light.a{j}"} for j in range(60)]
    v["ambiances"] = [{"id": f"a{i}", "nom": f"Ambiance {i}", "piece": None, "script": "x"} for i in range(30)] + [{"id": "a0", "nom": "double"}]
    p = vue_propre(v)
    assert len(p["pieces"]) == 30 and all(len(x["tuiles"]) <= 40 for x in p["pieces"]) and p["pieces"][0]["temperature"] is None
    assert p["pieces"][1]["tuiles"][0]["id"] != p["pieces"][0]["tuiles"][0]["id"]
    assert len(p["ailleurs"]) == 40 and len(p["ambiances"]) == 20 and set(p["ambiances"][0]) == {"id", "nom", "piece"}


@pytest.mark.parametrize("pas_une_vue", [None, [], "x", 3, {"pieces": "x", "securite": [], "ambiances": {}, "dehors": "4", "jour": 1}])
def test_autre_chose_qu_une_vue_est_une_maison_vide(pas_une_vue):
    assert vue_propre(pas_une_vue) == {"pieces": [], "ailleurs": [], "securite": {"alarme": None, "serrures": [], "alertes": []}, "ambiances": [], "dehors": None, "jour": False}


def test_les_appareils_a_placer_sont_reduits_a_trois_champs():
    r = {"appareils": [{"entite": "light.a", "nom": "Lampe A", "domaine": "light", "jetons": {"basculer": "x"}}, {"entite": "lock.p", "nom": "Porte", "domaine": "lock"},
                       {"entite": "light.a", "nom": "double", "domaine": "light"}, {"entite": "igor.voix", "nom": "Voix d'Igor", "domaine": "igor"}, "x"]}
    assert appareils_propres(r) == [{"id": "light.a", "nom": "Lampe A", "type": "lampe"}, {"id": "igor.voix", "nom": "Voix d'Igor", "type": "voix"}]


# --- le corps d'une action ----------------------------------------------------------------------------------------

def test_les_corps_d_action_du_contrat():
    assert action_vue_propre("light.a", "basculer") == {"id": "light.a", "action": "basculer"}
    assert action_vue_propre("light.a", "regler", None, 40) == {"id": "light.a", "action": "regler", "valeur": 40}
    assert action_vue_propre("light.a", "regler", "niveau", 40.4) == {"id": "light.a", "action": "regler", "quoi": "niveau", "valeur": 40}
    assert action_vue_propre("light.a", "regler", "blanc", 2900) == {"id": "light.a", "action": "regler", "quoi": "blanc", "valeur": 2900}
    assert action_vue_propre("light.a", "regler", "couleur", 6, "jeton-1") == {"id": "light.a", "action": "regler", "quoi": "couleur", "valeur": 6, "confirme": "jeton-1"}


@pytest.mark.parametrize("args", [
    ("light.a", "basculer", "niveau"), ("light.a", "regler", "teinte", 3), ("light.a", "regler", "couleur", 7), ("light.a", "regler", "couleur", 2.5),
    ("light.a", "regler", "couleur", [255, 0, 0]), ("light.a", "regler", "blanc", 500), ("light.a", "regler", "niveau", 101), ("light.a", "regler", "niveau", True),
    ("light.a", "ouvrir"), ("light.a", "basculer", None, None, "jeton avec espace"), ("light.a", "basculer", None, None, "x" * 201), ("light.a", "basculer", None, None, 3),
    ("", "basculer"), ("light.a\n", "basculer"),
])
def test_un_corps_hors_contrat_est_refuse(args):
    with pytest.raises(ValueError):
        action_vue_propre(*args)


# --- le client : chaque route, signée, bornée ---------------------------------------------------------------------

def site(*reponses):
    o = FauxOuvrir(*reponses)
    return Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000.0, cle=Cle.creer(), device_id=ID), o


@pytest.mark.parametrize("appel,methode,chemin,corps", [
    (lambda s: s.maison_vue(), "GET", "/site/app/bureau/maison/vue", None),
    (lambda s: s.maison_action_vue({"id": "light.a", "action": "regler", "quoi": "blanc", "valeur": 2900}), "POST", "/site/app/bureau/maison/action", {"id": "light.a", "action": "regler", "quoi": "blanc", "valeur": 2900}),
    (lambda s: s.maison_ambiance("ambiance-1", "j1"), "POST", "/site/app/bureau/maison/ambiance", {"id": "ambiance-1", "confirme": "j1"}),
    (lambda s: s.maison_ambiance("ambiance-1"), "POST", "/site/app/bureau/maison/ambiance", {"id": "ambiance-1"}),
    (lambda s: s.maison_eteindre(), "POST", "/site/app/bureau/maison/eteindre", {}),
    (lambda s: s.maison_serrure("s_0123456789ab", "verrouiller"), "POST", "/site/app/bureau/maison/serrure", {"id": "s_0123456789ab", "action": "verrouiller"}),
    (lambda s: s.maison_alarme("absence"), "POST", "/site/app/bureau/maison/alarme", {"mode": "absence"}),
    (lambda s: s.maison_alarme("absence", "j2"), "POST", "/site/app/bureau/maison/alarme", {"mode": "absence", "confirme": "j2"}),
    (lambda s: s.alarme_desarmer(CODE), "POST", "/site/app/alarme/desarmer", {"code": CODE}),
    (lambda s: s.plan(), "GET", "/site/app/toile/plan", None),
    (lambda s: s.plan_appareils(), "GET", "/site/app/toile/plan/appareils", None),
    (lambda s: s.plan_ecrire({"rev": "r", "emplacements": {}, "meubles": []}), "PUT", "/site/app/toile/plan", {"rev": "r", "emplacements": {}, "meubles": []}),
])
def test_chaque_route_est_une_demande_signee(appel, methode, chemin, corps):
    s, o = site(Reponse(200, {"ok": True}))
    assert appel(s) == {"ok": True}
    d = o.demandes[0]
    assert d["methode"] == methode and d["url"] == "https://igor.exemple.fr" + chemin
    assert d["entetes"]["X-Igor-Device"] == ID and d["entetes"]["X-Igor-Signature"]
    assert (json.loads(d["corps"]) if d["corps"] else None) == corps


@pytest.mark.parametrize("appel", [
    lambda s: s.maison_serrure("lock.porte", "verrouiller"), lambda s: s.maison_serrure("s_0123456789ab", "ouvrir"), lambda s: s.maison_ambiance("a\nb"), lambda s: s.maison_alarme(""), lambda s: s.maison_alarme("x" * 99), lambda s: s.maison_alarme("absence", "j j"),
    lambda s: s.alarme_desarmer("12a4"), lambda s: s.alarme_desarmer("123"), lambda s: s.alarme_desarmer("1" * 13), lambda s: s.alarme_desarmer(1234),
    lambda s: s.plan_ecrire({"rev": "r", "emplacements": {}, "meubles": [], "x": "y" * 70_000}),
])
def test_ce_qui_sort_du_contrat_ne_part_pas(appel):
    s, o = site()
    with pytest.raises(ValueError):
        appel(s)
    assert o.demandes == []


def test_un_plan_trop_gros_n_est_pas_lu():
    s, _ = site(Reponse(200, {"plan": "x" * (PLAN_MAX + 10)}))
    with pytest.raises(SiteErreur):
        s.plan()


def test_un_409_est_rendu_tel_quel():
    s, _ = site(Reponse(409, {"question": "Fermer le volet ?", "confirme": "jeton-9"}))
    with pytest.raises(SiteErreur) as e:
        s.maison_action_vue({"id": "cover.v", "action": "basculer"})
    assert e.value.statut == 409 and e.value.corps == {"question": "Fermer le volet ?", "confirme": "jeton-9"}


# --- le service : les commandes de la prise -----------------------------------------------------------------------

class Banc:
    def __init__(self, tmp_path, session="actif", pause=False):
        self.site = FauxSite()
        self.site.reponses.update({"maison_vue": vue(), "plan": {"plan": plan(), "rev": "rev1", "modifiable": True}})
        self.journal = Journal()
        self.session = session
        self.chemin = tmp_path / "etat.json"
        self.bureau = Bureau(self.site, Releveur(FauxCapteurs(), horloge=lambda: 0.0, periodes={}), Reglages(piece="bureau"), FichierEtat(self.chemin),
                             FaussesActions(), log=self.journal, horloge=lambda: 0.0, session=lambda: self.session, hors_tunnel=lambda: pause)

    def c(self, **requete):
        return self.bureau.commander(requete, lambda o: None)


def test_maison_vue_rend_la_vue_fraiche_et_propre(tmp_path):
    b = Banc(tmp_path)
    b.site.reponses["maison_vue"] = {**vue(), "secret": "x"}
    assert b.c(commande="maison_vue") == {"ok": True, "fraiche": True, "a": T, "vue": vue()}


def test_maison_plan_rend_le_plan_valide(tmp_path):
    b = Banc(tmp_path)
    assert b.c(commande="maison_plan") == {"ok": True, "fraiche": True, "plan": plan(), "rev": "rev1", "modifiable": True}


def test_un_plan_faux_ou_absent_est_dit_sans_plan(tmp_path):
    b = Banc(tmp_path)
    for reponse in ({"plan": None, "modifiable": False}, {"plan": {**plan(), "x": 1}, "rev": "r", "modifiable": True}, {"plan": plan(), "rev": "a b", "modifiable": True}, "x"):
        b.site.reponses["plan"] = reponse
        assert b.c(commande="maison_plan") == {"ok": True, "fraiche": True, "plan": None, "rev": None, "modifiable": False}


@pytest.mark.parametrize("panne", [SiteErreur(0, None, "site injoignable"), SiteErreur(502, {}), SiteErreur(503, {})])
def test_site_muet_la_derniere_vue_est_rendue_pas_fraiche_avec_son_heure(tmp_path, panne):
    b = Banc(tmp_path)
    b.c(commande="maison_vue"), b.c(commande="maison_plan")
    b.site.reponses["maison_vue"] = b.site.reponses["plan"] = panne
    b.site.maintenant = T + 60_000
    assert b.c(commande="maison_vue") == {"ok": True, "fraiche": False, "a": T, "vue": vue(), "hors_tunnel": False}
    assert b.c(commande="maison_plan") == {"ok": True, "fraiche": False, "plan": plan(), "rev": "rev1", "modifiable": False}


def test_site_muet_sans_derniere_vue_rien_n_est_invente(tmp_path):
    b = Banc(tmp_path, pause=True)
    b.site.reponses["maison_vue"] = SiteErreur(0, None, "x")
    assert b.c(commande="maison_vue") == {"ok": True, "fraiche": False, "a": None, "vue": None, "hors_tunnel": True}


def test_la_derniere_vue_n_est_ecrite_nulle_part(tmp_path, monkeypatch):
    """Décision du propriétaire : en mémoire seulement. Aucun fichier ne naît, et rien de la maison n'entre dans l'état."""
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(tmp_path / "run"))
    b = Banc(tmp_path)
    b.c(commande="maison_vue"), b.c(commande="maison_plan")
    b.bureau.tic()
    fichiers = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert [p.name for p in fichiers] == ["etat.json"]
    assert "Lampe d'essai" not in b.chemin.read_text() and "emplacements" not in b.chemin.read_text()
    source = open(os.path.join(os.path.dirname(maison.__file__), "derniere_vue.py")).read()
    assert "open(" not in source and "import os" not in source and "pathlib" not in source


@pytest.mark.parametrize("statut,code", [(403, "pas_le_droit"), (401, "refuse")])
def test_le_pc_borne_ou_retire_n_a_rien_et_la_derniere_vue_est_oubliee(tmp_path, statut, code):
    b = Banc(tmp_path)
    b.c(commande="maison_vue"), b.c(commande="maison_plan")
    b.site.reponses["maison_vue"] = SiteErreur(statut, {"error": "refused" if statut == 401 else "not allowed"})
    assert b.c(commande="maison_vue") == {"ok": False, "erreur": code}
    b.site.reponses["maison_vue"] = b.site.reponses["plan"] = SiteErreur(0, None, "x")
    assert b.c(commande="maison_vue")["vue"] is None and b.c(commande="maison_plan")["plan"] is None


COMMANDES = [{"commande": "maison_vue"}, {"commande": "maison_plan"}, {"commande": "maison_action", "id": "light.essai_un", "action": "basculer"},
             {"commande": "maison_ambiance", "id": "ambiance-1"}, {"commande": "maison_eteindre"}, {"commande": "maison_alarme", "action": "armer", "mode": "absence"},
             {"commande": "maison_alarme", "action": "desarmer", "code": CODE}, {"commande": "maison_appareils"}, {"commande": "maison_serrure", "id": "s_0123456789ab", "action": "verrouiller"},
             {"commande": "maison_placer", "rev": "rev1", "emplacements": {}, "meubles": []}]


@pytest.mark.parametrize("session", ["verrouille", "veille"])
@pytest.mark.parametrize("requete", COMMANDES)
def test_ecran_verrouille_tout_est_refuse_et_rien_ne_part(tmp_path, session, requete):
    b = Banc(tmp_path)
    b.c(commande="maison_plan")
    b.site.appels.clear()
    b.session = session
    assert b.bureau.commander(dict(requete), lambda o: None) == {"ok": False, "erreur": "verrouille"}
    assert b.site.appels == []


@pytest.mark.parametrize("requete", [r for r in COMMANDES if r["commande"] not in ("maison_vue", "maison_plan")])
def test_hors_ligne_aucune_action_n_est_acceptee_ni_gardee(tmp_path, requete):
    b = Banc(tmp_path)
    b.c(commande="maison_plan")
    b.site.erreur = SiteErreur(0, None, "site injoignable")
    assert b.bureau.commander(dict(requete), lambda o: None) == {"ok": False, "erreur": "hors_ligne"}
    b.site.erreur = None
    b.site.appels.clear()
    b.bureau.tic()
    assert [a for a in b.site.appels if a[0].startswith(("maison", "plan", "alarme"))] == []      # rien n'est rejoué au retour


def test_action_etendue_et_tuile_riche(tmp_path):
    b = Banc(tmp_path)
    b.site.reponses["maison_action_vue"] = {"ok": True, "tuile": {**LAMPE, "x": 1}}
    assert b.c(commande="maison_action", id="light.essai_un", action="regler", quoi="blanc", valeur=3000) == {"ok": True, "tuile": LAMPE}
    assert b.site.appels[-1] == ("maison_action_vue", {"id": "light.essai_un", "action": "regler", "quoi": "blanc", "valeur": 3000})
    # sans `quoi` ni `confirme`, l'appel de toujours (la surcouche) ne change pas
    r = b.c(commande="maison_action", id="lampe-1", action="basculer")
    assert b.site.appels[-1] == ("maison_action", "lampe-1", "basculer", None) and set(r["tuile"]) == {"id", "type", "nom", "piece", "actif", "valeur", "texte", "commandable"}


def test_une_action_lourde_demande_sa_confirmation_puis_part_avec_le_jeton(tmp_path):
    b = Banc(tmp_path)
    b.site.reponses["maison_action_vue"] = SiteErreur(409, {"question": f"Fermer le volet{ESC}[2J ?", "confirme": "jeton-9", "autre": "x"})
    b.site.maison_action = lambda *a: (_ for _ in ()).throw(SiteErreur(409, {"question": f"Fermer le volet{ESC}[2J ?", "confirme": "jeton-9", "autre": "x"}))
    assert b.c(commande="maison_action", id="cover.essai", action="basculer") == {"ok": False, "erreur": "a_confirmer", "question": "Fermer le volet[2J ?", "confirme": "jeton-9"}
    b.site.reponses["maison_action_vue"] = {"ok": True, "tuile": None}
    assert b.c(commande="maison_action", id="cover.essai", action="basculer", confirme="jeton-9")["ok"] is True
    assert b.site.appels[-1] == ("maison_action_vue", {"id": "cover.essai", "action": "basculer", "confirme": "jeton-9"})


def test_un_jeton_refuse_repose_la_question_et_n_agit_jamais(tmp_path):
    """Jeton rejoué, périmé, d'un autre appareil ou d'une autre action : le site rend un nouveau 409, relayé tel quel."""
    b = Banc(tmp_path)
    b.site.reponses["maison_action_vue"] = SiteErreur(409, {"question": "Fermer le volet ?", "confirme": "jeton-neuf"})
    r = b.c(commande="maison_action", id="cover.essai", action="basculer", confirme="jeton-vieux")
    assert r == {"ok": False, "erreur": "a_confirmer", "question": "Fermer le volet ?", "confirme": "jeton-neuf"}


def test_un_script_d_ambiance_demande_sa_confirmation_une_scene_part(tmp_path):
    b = Banc(tmp_path)
    assert b.c(commande="maison_ambiance", id="scene.essai") == {"ok": True}
    b.site.reponses["maison_ambiance"] = SiteErreur(409, {"question": "Lancer « Départ » ?", "confirme": "j3"})
    assert b.c(commande="maison_ambiance", id="script.essai") == {"ok": False, "erreur": "a_confirmer", "question": "Lancer « Départ » ?", "confirme": "j3"}
    b.site.reponses["maison_ambiance"] = {"ok": True}
    assert b.c(commande="maison_ambiance", id="script.essai", confirme="j3") == {"ok": True} and b.site.appels[-1] == ("maison_ambiance", "script.essai", "j3")


def test_deverrouiller_attend_la_reponse_donnee_au_service_jamais_a_la_page(tmp_path):
    vues, reponses = [], [None, True]
    b = Banc(tmp_path)
    b.bureau._pages._question = lambda sorte, detail, arreter: (vues.append((sorte, detail)), reponses.pop(0))[1]
    heure = [0.0]
    b.bureau._pages._horloge = lambda: heure[0]
    s = {"commande": "maison_serrure", "id": "s_0123456789ab"}
    assert b.c(**s, action="verrouiller") == {"ok": True} and vues == []

    def site(serrure, action, confirme=None):
        b.site.appels.append(("maison_serrure", serrure, action, confirme))
        if confirme is None:
            raise SiteErreur(409, {"question": "Déverrouiller « Porte » ?", "confirme": "j1"})
        return {"ok": True}
    b.site.maison_serrure = site
    # Refusée : rien d'autre ne part, et ni la question ni le jeton ne reviennent à la page.
    assert b.c(**s, action="deverrouiller") == {"ok": False, "erreur": "annule"}
    assert [a for a in b.site.appels if a[-1] == "j1"] == []
    assert b.c(**s, action="deverrouiller") == {"ok": False, "erreur": "occupe"}      # pas de nouvelle fenêtre tout de suite
    heure[0] = 60.0
    assert b.c(**s, action="deverrouiller") == {"ok": True}
    assert b.site.appels[-1] == ("maison_serrure", "s_0123456789ab", "deverrouiller", "j1")
    assert vues == [("action", {"question": "Déverrouiller « Porte » ?"})] * 2


def test_les_formes_du_site_reel_passent(tmp_path):
    """Les écarts dits par l'équipe du site : alarme protégée (null), aucun mode (la centrale veut son code), blanc sans
    kelvin, armer refusé hors « désarmée » (403), réglage refusé (400)."""
    b = Banc(tmp_path)
    v = vue()
    v["securite"]["alarme"] = None
    v["pieces"][0]["tuiles"][0]["blanc"] = {"k": None, "min": 2200, "max": 6500}
    b.site.reponses["maison_vue"] = v
    r = b.c(commande="maison_vue")["vue"]
    assert r["securite"]["alarme"] is None and r["pieces"][0]["tuiles"][0]["blanc"] == {"k": None, "min": 2200, "max": 6500}
    v["securite"]["alarme"] = {"etat": "armee", "mode": "vacances", "modes": [], "desarmable": True}
    assert b.c(commande="maison_vue")["vue"]["securite"]["alarme"] == {"etat": "armee", "mode": "vacances", "modes": [], "desarmable": True}
    b.site.reponses["maison_alarme"] = SiteErreur(403, {"error": "not allowed"})
    assert b.c(commande="maison_alarme", action="armer", mode="nuit") == {"ok": False, "erreur": "pas_le_droit"}
    b.site.reponses["maison_action_vue"] = SiteErreur(400, {"error": "bad request"})
    assert b.c(commande="maison_action", id="fan.essai", action="regler", quoi="niveau", valeur=40) == {"ok": False, "erreur": "requete_invalide"}
    # « désarmer » ne passe jamais par la route de la fenêtre : aucun champ `code` n'y part
    b.c(commande="maison_alarme", action="armer", mode="nuit", code=CODE)
    assert all(CODE not in repr(a) for a in b.site.appels if a[0] == "maison_alarme")


def test_un_409_sans_question_ni_jeton_n_est_pas_une_confirmation(tmp_path):
    b = Banc(tmp_path)
    b.site.reponses["maison_ambiance"] = SiteErreur(409, {"question": "", "confirme": "x y"})
    assert b.c(commande="maison_ambiance", id="ambiance-1") == {"ok": False, "erreur": "igor_indisponible"}


def test_ambiance_eteindre_appareils(tmp_path):
    b = Banc(tmp_path)
    assert b.c(commande="maison_ambiance", id="ambiance-1") == {"ok": True} and b.site.appels[-1] == ("maison_ambiance", "ambiance-1", None)
    assert b.c(commande="maison_ambiance", id="a\nb") == {"ok": False, "erreur": "requete_invalide"}
    b.site.reponses["maison_eteindre"] = {"ok": True, "eteintes": 3, "liste": ["x"]}
    assert b.c(commande="maison_eteindre", lampes=["light.x"]) == {"ok": True, "eteintes": 3} and b.site.appels[-1] == ("maison_eteindre",)
    b.site.reponses["plan_appareils"] = {"appareils": [{"entite": "light.a", "nom": "Lampe A", "domaine": "light"}]}
    assert b.c(commande="maison_appareils") == {"ok": True, "appareils": [{"id": "light.a", "nom": "Lampe A", "type": "lampe"}]}


def test_armer_passe_par_la_route_de_la_fenetre_et_relaie_la_confirmation(tmp_path):
    b = Banc(tmp_path)
    b.site.reponses["maison_alarme"] = SiteErreur(409, {"question": "Armer l'alarme, mode absence ?", "confirme": "j1"})
    assert b.c(commande="maison_alarme", action="armer", mode="absence") == {"ok": False, "erreur": "a_confirmer", "question": "Armer l'alarme, mode absence ?", "confirme": "j1"}
    b.site.reponses["maison_alarme"] = {"ok": True, "alarme": {"etat": "armee", "mode": "absence", "modes": ["absence"], "desarmable": True, "code": "x"}}
    assert b.c(commande="maison_alarme", action="armer", mode="absence", confirme="j1") == {"ok": True, "alarme": {"etat": "armee", "mode": "absence", "modes": ["absence"], "desarmable": True}}
    assert b.site.appels[-1] == ("maison_alarme", "absence", "j1")
    for faux in ({"action": "armer"}, {"action": "armer", "mode": "x" * 99}, {"action": "couper", "mode": "absence"}, {"mode": "absence"}):
        assert b.c(commande="maison_alarme", **faux) == {"ok": False, "erreur": "requete_invalide"}


def test_desarmer_envoie_le_code_par_la_route_comptee(tmp_path):
    b = Banc(tmp_path)
    assert b.c(commande="maison_alarme", action="desarmer", code=CODE) == {"ok": True}
    assert b.site.appels[-1] == ("alarme_desarmer", CODE)


@pytest.mark.parametrize("code", ["123", "1" * 13, "12a45", "", None, 1234, " 1234", "１２３４"])
def test_desarmer_refuse_un_code_hors_forme_sans_rien_envoyer(tmp_path, code):
    b = Banc(tmp_path)
    assert b.c(commande="maison_alarme", action="desarmer", code=code) == {"ok": False, "erreur": "requete_invalide"}
    assert b.site.appels == []


@pytest.mark.parametrize("panne,attendu", [
    (SiteErreur(403, {"error": "wrong code", "left": 2}), {"ok": False, "erreur": "code_faux", "reste": 2}),
    (SiteErreur(403, {"error": "wrong code", "left": "beaucoup"}), {"ok": False, "erreur": "code_faux", "reste": 0}),
    (SiteErreur(423, {"error": "locked"}), {"ok": False, "erreur": "bloque"}),
    (SiteErreur(403, {"error": "not allowed"}), {"ok": False, "erreur": "pas_le_droit"}),
    (SiteErreur(429, {}), {"ok": False, "erreur": "trop_de_demandes"}),
    (SiteErreur(0, None, "x"), {"ok": False, "erreur": "hors_ligne"}),
    (RuntimeError("code " + CODE), {"ok": False, "erreur": "erreur"}),
])
def test_desarmer_les_refus_du_site(tmp_path, panne, attendu):
    b = Banc(tmp_path)
    b.site.reponses["alarme_desarmer"] = panne
    assert b.c(commande="maison_alarme", action="desarmer", code=CODE) == attendu


def test_le_code_de_l_alarme_ne_laisse_aucune_trace(tmp_path):
    """Ni dans le journal, ni dans une réponse, ni dans le fichier d'état, ni dans la requête gardée par l'appelant."""
    b = Banc(tmp_path)
    reponses = []
    for panne in (None, SiteErreur(403, {"error": "wrong code", "left": 1, "code": CODE}), SiteErreur(0, None, f"injoignable {CODE}"), RuntimeError(CODE), SiteErreur(423, {"error": CODE})):
        b.site.reponses["alarme_desarmer"] = panne if panne else {"ok": True}
        requete = {"commande": "maison_alarme", "action": "desarmer", "code": CODE}
        reponses.append(b.bureau.commander(requete, lambda o: reponses.append(o)))
        assert "code" not in requete                                   # retiré de la requête dès sa lecture
    b.bureau.tic()
    assert CODE not in json.dumps(reponses) and CODE not in b.journal.tout() and CODE not in b.chemin.read_text()
    assert not [v for v in vars(b.bureau).values() if isinstance(v, str) and CODE in v]
    # un code de mauvaise forme n'est pas plus journalisé
    b.c(commande="maison_alarme", action="desarmer", code="99887766554433221100")
    assert "9988" not in b.journal.tout()


def test_placer_pose_les_changements_sur_le_plan_lu_et_envoie_tout(tmp_path):
    b = Banc(tmp_path)
    b.c(commande="maison_plan")
    b.site.reponses["plan_ecrire"] = {"ok": True, "rev": "rev2"}
    r = b.c(commande="maison_placer", rev="rev1", emplacements={"light.essai_un": {"x": 400, "y": 420, "z": 150}}, meubles=[])
    assert r == {"ok": True, "rev": "rev2"}
    nom, corps = b.site.appels[-1]
    assert nom == "plan_ecrire" and corps["rev"] == "rev1" and corps["emplacements"] == {"light.essai_un": {"x": 400, "y": 420, "z": 150}, "fan.essai": {"x": 600, "y": 1000, "z": 90}}
    assert corps["meubles"] == [[[330, 330, 390, 610], [390, 340, 490, 600]], [[150, 744, 300, 830]]]


def test_placer_sans_plan_lu_ou_avec_un_autre_rev_est_un_conflit_sans_appel(tmp_path):
    b = Banc(tmp_path)
    assert b.c(commande="maison_placer", rev="rev1", emplacements={}, meubles=[]) == {"ok": False, "erreur": "conflit"}
    b.c(commande="maison_plan")
    b.site.appels.clear()
    assert b.c(commande="maison_placer", rev="vieux", emplacements={}, meubles=[]) == {"ok": False, "erreur": "conflit"}
    assert b.site.appels == []


def test_placer_le_409_du_site_est_un_conflit_et_rien_n_est_ecrase(tmp_path):
    b = Banc(tmp_path)
    b.c(commande="maison_plan")
    b.site.reponses["plan_ecrire"] = SiteErreur(409, {"error": "le plan a changé"})
    assert b.c(commande="maison_placer", rev="rev1", emplacements={}, meubles=[]) == {"ok": False, "erreur": "conflit"}


@pytest.mark.parametrize("requete", [
    {"rev": "rev1", "emplacements": {"lock.porte": {"x": 300, "y": 300, "z": 100}}},
    {"rev": "rev1", "meubles": [{"m": 1, "b": 0, "boite": [200, 744, 350, 830]}]},        # un meuble fixe
    {"rev": "rev1", "emplacements": {"light.essai_un": {"x": 5, "y": 5, "z": 5}}},       # hors du cadre
])
def test_placer_refuse_ce_qui_sort_du_contrat_sans_appeler_le_site(tmp_path, requete):
    b = Banc(tmp_path)
    b.c(commande="maison_plan")
    b.site.appels.clear()
    assert b.c(commande="maison_placer", **requete) == {"ok": False, "erreur": "requete_invalide"}
    assert b.site.appels == []


def test_le_journal_ne_dit_rien_de_la_maison(tmp_path):
    b = Banc(tmp_path)
    for requete in COMMANDES:
        b.bureau.commander(dict(requete), lambda o: None)
    assert not any(mot in b.journal.tout() for mot in ("Lampe", "Salon", "light.", "absence", "ambiance", "rev1"))


def test_les_alertes_des_detecteurs_sont_bornees_et_connues():
    brut = [{"genre": "fumee", "nom": "Cuisine\n<b>", "id": "binary_sensor.x"}, {"genre": "autre", "nom": "x"}, "x", {"genre": ["eau"]}, {"genre": "eau"}]
    lues = vue_propre({"securite": {"alertes": brut}})["securite"]["alertes"]
    assert [a["genre"] for a in lues] == ["fumee", "eau"] and set(lues[0]) == {"genre", "nom"} and "\n" not in lues[0]["nom"]
    assert len(vue_propre({"securite": {"alertes": [{"genre": "gaz", "nom": "x"}] * 9}})["securite"]["alertes"]) == 6

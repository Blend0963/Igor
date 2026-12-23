"""O1 : le canal cœur → oreille en attente longue (`attendre=25`) et les ordres `arreter`, `sourdine`, `invite`."""
import json

from fauxsite import FauxOuvrir, Reponse
from igor_ear.discussion_coeur import ATTENDRE_S, PAS_S, RapportDiscussion
from igor_ear.ordres import Ordres
from igor_mur.client import Site, SiteErreur
from igor_mur.signature import Cle


def site_signe(*reponses):
    o = FauxOuvrir(*reponses)
    s = Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000.0)
    s.cle, s.device_id = Cle.creer(), "0123456789abcdef01234567"
    return s, o


# --- le client -------------------------------------------------------------

def test_l_attente_longue_passe_en_parametre_et_allonge_le_delai():
    s, o = site_signe(Reponse(200, {"ordre": None, "ordres": [{"type": "arreter"}]}))
    ordre, ordres = s.ordres_oreille(False, 0.0, None, 0, attendre=25)
    assert ordre is None and ordres == [{"type": "arreter"}]
    d = o.demandes[0]
    assert d["url"].endswith("/site/app/igor/discussion?attendre=25")
    assert d["timeout"] > 25
    # Le corps ne change pas : un cœur d'avant (schéma strict) l'accepte toujours.
    assert json.loads(d["corps"]) == {"actif": False, "reste_s": 0.0, "vu": 0}


def test_sans_attente_l_adresse_est_celle_d_avant():
    s, o = site_signe(Reponse(200, {"ordre": {"id": 1, "actif": True, "source": "mur"}}))
    ordre, ordres = s.ordres_oreille(False, 0.0, None, 0)
    assert o.demandes[0]["url"].endswith("/site/app/igor/discussion")
    assert ordre == {"id": 1, "actif": True, "source": "mur"} and ordres == []


def test_un_ordre_type_dans_le_champ_ordre_est_rendu_comme_ordre_neuf():
    s, _ = site_signe(Reponse(200, {"ordre": {"type": "sourdine", "active": True}}))
    assert s.ordres_oreille(False, 0.0, None, 0, attendre=25) == (None, [{"type": "sourdine", "active": True}])


def test_l_attente_est_bornee_a_25_s():
    s, o = site_signe(Reponse(200, {}))
    s.ordres_oreille(False, 0.0, None, 0, attendre=600)
    assert o.demandes[0]["url"].endswith("?attendre=25")


def test_l_oreille_previent_le_coeur_qu_elle_s_arrete():
    s, o = site_signe(Reponse(200, {"ok": True}))
    s.arreter()
    d = o.demandes[0]
    assert d["url"].endswith("/site/app/igor/arreter") and d["methode"] == "POST" and json.loads(d["corps"]) == {}
    assert "X-Igor-Signature" in d["entetes"] or any("Sign" in k for k in d["entetes"])


def test_la_demande_porte_le_locuteur_et_le_drapeau_sans_nom():
    s, o = site_signe(Reponse(200, {"answer": "C'est fait."}))
    s.demander("éteins la cuisine", extra={"locuteur": {"score": 0.52, "modele": "resnet34"}, "sans_nom": True})
    corps = json.loads(o.demandes[0]["corps"])
    assert corps["locuteur"] == {"score": 0.52, "modele": "resnet34"} and corps["sans_nom"] is True
    assert corps["text"] == "éteins la cuisine"


def test_la_demande_en_flux_porte_le_locuteur():
    s, o = site_signe(Reponse(200, lignes=[b'{"fin":{"answer":"Oui."}}\n']))
    assert s.demander_flux("quelle heure", lambda t: None, extra={"locuteur": {"score": 0.4, "modele": "resnet34"}}) == "Oui."
    assert json.loads(o.demandes[0]["corps"])["locuteur"]["score"] == 0.4


def test_sans_locuteur_le_corps_est_celui_d_avant():
    s, o = site_signe(Reponse(200, {"answer": "Oui."}))
    s.demander("bonjour")
    assert json.loads(o.demandes[0]["corps"]) == {"text": "bonjour", "voix": True}


# --- les ordres --------------------------------------------------------------

class Gestes:
    def __init__(self):
        self.faits = []

    def ordres(self):
        return Ordres(arreter=lambda: self.faits.append("arreter"),
                      sourdine=lambda a: self.faits.append(f"sourdine:{a}"),
                      invite=lambda a: self.faits.append(f"invite:{a}"),
                      ecouter=lambda a: self.faits.append(f"ecouter:{a}"))


def test_arreter_appelle_l_arret():
    g = Gestes()
    o = g.ordres()
    assert o.appliquer({"type": "arreter"}) is True
    assert g.faits == ["arreter"]


def test_la_sourdine_ferme_puis_rouvre():
    g = Gestes()
    o = g.ordres()
    o.appliquer({"type": "sourdine", "active": True})
    assert o.muet is True
    o.appliquer({"type": "sourdine", "active": False})
    assert o.muet is False and g.faits == ["sourdine:True", "sourdine:False"]


def test_le_mode_invite_rend_le_nom_obligatoire():
    g = Gestes()
    o = g.ordres()
    o.appliquer({"type": "invite", "actif": True})
    assert o.invite is True and g.faits == ["invite:True"]
    o.appliquer({"type": "invite", "actif": False})
    assert o.invite is False


def test_le_bouton_du_mur_fait_ecouter_sauf_en_sourdine_ou_en_mode_invite():
    g = Gestes()
    o = g.ordres()
    assert o.appliquer({"type": "ecouter", "actif": True}) is True
    o.appliquer({"type": "ecouter", "actif": False})
    assert g.faits == ["ecouter:True", "ecouter:False"]
    o.appliquer({"type": "sourdine", "active": True})
    o.appliquer({"type": "ecouter", "actif": True})
    o.appliquer({"type": "sourdine", "active": False})
    o.appliquer({"type": "invite", "actif": True})
    o.appliquer({"type": "ecouter", "actif": True})
    assert "ecouter:True" not in g.faits[2:]
    assert o.appliquer({"type": "ecouter"}) is False


def test_un_ordre_mal_forme_ou_inconnu_ne_fait_rien():
    g = Gestes()
    o = g.ordres()
    for mauvais in (None, "arreter", {"type": "eteindre"}, {"type": "sourdine"}, {"type": "sourdine", "active": "oui"},
                    {"type": "invite", "actif": 1}, {"type": "sourdine", "active": True, "id": "x"}):
        assert o.appliquer(mauvais) is False
    assert g.faits == [] and o.muet is False and o.invite is False


def test_un_ordre_numerote_n_est_applique_qu_une_fois():
    g = Gestes()
    o = g.ordres()
    o.appliquer({"type": "arreter", "id": 7})
    o.appliquer({"type": "arreter", "id": 7})
    o.appliquer({"type": "arreter", "id": 8})
    assert g.faits == ["arreter", "arreter"]


def test_une_erreur_dans_un_geste_ne_casse_rien():
    def boum():
        raise RuntimeError("x")
    o = Ordres(arreter=boum)
    assert o.appliquer({"type": "arreter"}) is True


# --- le rapport en attente longue ---------------------------------------------

class FauxSiteLong:
    def __init__(self, *reponses):
        self.reponses = list(reponses)
        self.appels = []

    def ordres_oreille(self, actif, reste_s, fin, vu, attendre=0):
        self.appels.append((actif, reste_s, fin, vu, attendre))
        r = self.reponses.pop(0) if self.reponses else (None, [])
        if isinstance(r, Exception):
            raise r
        return r


class FauxEcoute:
    def __init__(self):
        self.actif, self.fin = False, None

    def etat_discussion(self):
        return (self.actif, 120.0 if self.actif else 0.0, self.fin)

    def start_discussion(self):
        self.actif = True

    def stop_discussion(self, fin="voix"):
        self.actif, self.fin = False, fin


class Horloge:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


def test_le_rapport_demande_l_attente_longue_et_applique_les_ordres_neufs():
    g = Gestes()
    site = FauxSiteLong((None, [{"type": "arreter"}, {"type": "invite", "actif": True}]))
    r = RapportDiscussion(site, FauxEcoute(), lambda t: None, ordres=g.ordres())
    assert r.une_fois() is True
    assert site.appels[0][-1] == ATTENDRE_S == 25
    assert g.faits == ["arreter", "invite:True"]


def test_un_coeur_qui_repond_tout_de_suite_est_releve_toutes_les_2_s():
    """Un cœur d'avant ignore `attendre` : il répond aussitôt, sans ordre ; l'oreille attend alors 2 s (comme avant)."""
    h = Horloge()
    site = FauxSiteLong((None, []))
    r = RapportDiscussion(site, FauxEcoute(), lambda t: None, horloge=h)
    r.une_fois()
    assert r.pause_avant_suivant() == PAS_S


def test_une_attente_longue_tenue_repart_aussitot():
    h = Horloge()

    class Lent(FauxSiteLong):
        def ordres_oreille(self, *a, **k):
            h.t += 25.0
            return super().ordres_oreille(*a, **k)

    r = RapportDiscussion(Lent((None, [])), FauxEcoute(), lambda t: None, horloge=h)
    r.une_fois()
    assert r.pause_avant_suivant() == 0


def test_un_ordre_recu_vite_repart_aussitot():
    h = Horloge()
    r = RapportDiscussion(FauxSiteLong((None, [{"type": "arreter"}])), FauxEcoute(), lambda t: None,
                          ordres=Gestes().ordres(), horloge=h)
    r.une_fois()
    assert r.pause_avant_suivant() == 0


def test_une_panne_attend_2_s():
    r = RapportDiscussion(FauxSiteLong(SiteErreur(0, None, "coupé")), FauxEcoute(), lambda t: None)
    assert r.une_fois() is False
    assert r.pause_avant_suivant() == PAS_S


def test_un_changement_de_discussion_est_rapporte_sans_attendre():
    """Pendant une attente longue, l'état de la discussion qui change part tout de suite, par un rapport court."""
    site, ecoute = FauxSiteLong(), FauxEcoute()
    r = RapportDiscussion(site, ecoute, lambda t: None)
    r.une_fois()
    assert r.rapporter_si_change() is False
    ecoute.actif = True
    assert r.rapporter_si_change() is True
    assert site.appels[-1][0] is True and site.appels[-1][-1] == 0
    assert r.rapporter_si_change() is False


def test_l_ancien_ordre_de_discussion_marche_toujours_en_attente_longue():
    ecoute, dits = FauxEcoute(), []
    site = FauxSiteLong(({"id": 3, "actif": True, "source": "mur"}, []))
    RapportDiscussion(site, ecoute, dits.append).une_fois()
    assert ecoute.actif is True and dits == ["Je vous écoute, on discute"]


def test_un_site_sans_attente_longue_est_encore_compris():
    """Les faux sites d'avant (et un `Site` d'avant) n'ont que `discussion` : le rapport s'en sert."""
    class Ancien:
        def discussion(self, actif, reste_s, fin, vu):
            return {"id": 1, "actif": True, "source": "igor"}
    ecoute = FauxEcoute()
    RapportDiscussion(Ancien(), ecoute, lambda t: None).une_fois()
    assert ecoute.actif is True

"""Le chien de garde du kiosque (garde.py), avec une horloge simulée ; l'agent, le client et le service d'écran."""
import json
import os
import re

import pytest

from fauxsite import FauxOuvrir, Reponse
from igor_mur.agent import Agent
from igor_mur.client import Site, SiteErreur
from igor_mur.ecran import Ecran
from igor_mur.garde import ChienDeGarde
from igor_mur.signature import Cle
from test_mur_client import ID, verifie
from test_mur_ecran import Executeur


class Horloge:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def suivre(garde, h, releves):
    """releves : [(secondes écoulées, muette_ms)] ; rend les instants (depuis le début) des relances."""
    debut, relances = h.t, []
    for dt, muette in releves:
        h.t += dt
        if garde.observer(muette):
            relances.append(round(h.t - debut))
    return relances


def test_page_vivante_jamais_relancee():
    h = Horloge()
    g = ChienDeGarde(horloge=h)
    assert suivre(g, h, [(15, 2_000)] * 200) == []


def test_muette_plus_de_60_s_relance_avec_la_cause():
    h = Horloge()
    g = ChienDeGarde(horloge=h)
    assert g.observer(59_000) is None
    h.t += 15
    cause = g.observer(75_000)
    assert cause == "aucune demande de la page depuis 75 s, relance n° 1"


def test_au_plus_une_relance_par_2_min_puis_5_puis_10():
    h = Horloge()
    g = ChienDeGarde(horloge=h)
    # La page reste muette : relevé toutes les 15 s pendant 40 min.
    releves = [(15, 61_000 + i * 15_000) for i in range(160)]
    assert suivre(g, h, releves) == [15, 135, 435, 1035, 1635, 2235]


def test_page_revenue_remet_l_echelle_a_zero_mais_garde_les_2_min():
    h = Horloge()
    g = ChienDeGarde(horloge=h)
    assert g.observer(90_000)                 # relance n° 1
    h.t += 60
    assert g.observer(1_000) is None          # la page est revenue
    h.t += 30
    assert g.observer(70_000) is None         # muette de nouveau, mais 90 s seulement depuis la relance
    h.t += 30
    assert g.observer(100_000) == "aucune demande de la page depuis 100 s, relance n° 1"
    h.t += 120                                # l'échelle est repartie de zéro : 2 min suffisent
    assert g.observer(220_000).endswith("relance n° 2")


def test_jamais_vue_par_le_site_compte_depuis_le_premier_releve():
    h = Horloge()
    g = ChienDeGarde(horloge=h)
    assert suivre(g, h, [(15, None)] * 4) == []      # 45 s depuis le premier relevé
    h.t += 15
    assert g.observer(None) == "aucune demande de la page depuis 60 s (jamais vue par le site), relance n° 1"


@pytest.mark.parametrize("valeur", [True, "60000", [1], {"a": 1}])
def test_releve_illisible_ignore(valeur):
    g = ChienDeGarde(horloge=Horloge())
    assert g.observer(valeur) is None


class FauxSite:
    hote = "igor.exemple.fr"

    def __init__(self, reponses):
        self.reponses = list(reponses)

    def vivant(self):
        r = self.reponses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def test_agent_demande_la_relance_au_service_d_ecran_et_journalise():
    journal = []
    h = Horloge()
    agent = Agent(FauxSite([90_000, SiteErreur(0, None, "injoignable"), 200_000]), prise="/inexistant", log=journal.append)
    diffuses = []
    agent.diffuser = diffuses.append
    agent._ecouteurs.append(object())
    g = ChienDeGarde(horloge=h)
    assert agent.garder_une_fois(g) is True
    assert diffuses == [{"kind": "relancer"}]
    assert journal == ["agent : navigateur du kiosque relancé (aucune demande de la page depuis 90 s, relance n° 1)"]
    h.t += 15
    assert agent.garder_une_fois(g) is False   # site injoignable : rien (kiosque.sh s'en occupe)
    h.t += 15
    assert agent.garder_une_fois(g) is False   # moins de 2 min depuis la relance
    assert len(diffuses) == 1


def test_agent_sans_service_d_ecran_le_dit():
    journal = []
    agent = Agent(FauxSite([None, None]), prise="/inexistant", log=journal.append)
    h = Horloge()
    g = ChienDeGarde(horloge=h)
    agent.garder_une_fois(g)
    h.t += 61
    assert agent.garder_une_fois(g) is False
    assert "aucun service d'écran" in journal[-1]


def test_client_vivant_poste_signe():
    cle = Cle.creer()
    o = FauxOuvrir(Reponse(200, {"muette_ms": 12_000}), Reponse(200, {"muette_ms": None}), Reponse(200, {"muette_ms": "x"}))
    s = Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000)
    s.cle, s.device_id = cle, ID
    assert s.vivant() == 12_000
    verifie(cle, o.demandes[0], chemin="/site/app/mur/api/vivant")
    assert o.demandes[0]["methode"] == "POST"
    assert s.vivant() is None
    with pytest.raises(SiteErreur):
        s.vivant()


def test_ecran_relancer_ferme_le_navigateur_du_kiosque_sans_shell(monkeypatch):
    monkeypatch.delenv("IGOR_MUR_RELANCE", raising=False)
    ex, journal = Executeur(0, 1), []   # pkill : fermé ; pgrep : plus rien
    e = Ecran(executer=ex, log=journal.append, dormir=lambda s: None)
    e.traiter(json.dumps({"kind": "relancer"}))
    motif = "(--profile |--user-data-dir=)" + re.escape(os.path.expanduser("~/.local/share/igor-mur/"))
    assert ex.appels == [["pkill", "-u", str(os.getuid()), "-f", "--", motif],
                         ["pgrep", "-u", str(os.getuid()), "-f", "--", motif]]
    assert journal[-1] == "écran : navigateur du kiosque fermé, kiosque.sh le relance"


def test_ecran_relancer_tue_un_navigateur_fige(monkeypatch):
    """Un Firefox figé ignore la demande polie (SIGTERM) : au bout de 10 s, il est tué (SIGKILL)."""
    monkeypatch.delenv("IGOR_MUR_RELANCE", raising=False)
    pauses = []
    ex, journal = Executeur(0, *([0] * 10), 0), []   # pkill ; pgrep : toujours là (10 relevés) ; pkill -KILL
    e = Ecran(executer=ex, log=journal.append, dormir=pauses.append)
    assert e.relancer() is True
    motif = "(--profile |--user-data-dir=)" + re.escape(os.path.expanduser("~/.local/share/igor-mur/"))
    assert ex.appels[0] == ["pkill", "-u", str(os.getuid()), "-f", "--", motif]
    assert ex.appels[1:-1] == [["pgrep", "-u", str(os.getuid()), "-f", "--", motif]] * 10
    assert ex.appels[-1] == ["pkill", "-KILL", "-u", str(os.getuid()), "-f", "--", motif]
    assert sum(pauses) == 10
    assert "figé" in journal[-1]


def test_ecran_relancer_sans_navigateur_ne_tue_rien(monkeypatch):
    monkeypatch.delenv("IGOR_MUR_RELANCE", raising=False)
    ex, journal = Executeur(1), []   # pkill : rien à fermer
    assert Ecran(executer=ex, log=journal.append, dormir=lambda s: None).relancer() is False
    assert len(ex.appels) == 1


def test_ecran_relancer_commande_reglable_et_panne(monkeypatch):
    monkeypatch.setenv("IGOR_MUR_RELANCE", "/usr/local/libexec/igor-mur/relance.sh")
    ex, journal = Executeur(OSError("absent")), []
    assert Ecran(executer=ex, log=journal.append).relancer() is False
    assert ex.appels == [["/usr/local/libexec/igor-mur/relance.sh"]]
    assert "impossible" in journal[-1]


# --- reconnexion : `session: false` relance le navigateur tout de suite (croquis 136) -----------------------

class FauxSiteSession:
    hote = "igor.exemple.fr"

    def __init__(self, reponses):
        self.reponses = list(reponses)   # (muette_ms, session)
        self.session = True

    def vivant(self):
        muette, self.session = self.reponses.pop(0)
        return muette


def _agent_session(reponses):
    journal, h = [], Horloge()
    agent = Agent(FauxSiteSession(reponses), prise="/inexistant", log=journal.append, horloge=h)
    diffuses = []
    agent.diffuser = diffuses.append
    agent._ecouteurs.append(object())
    return agent, diffuses, journal, h


def test_session_fausse_relance_tout_de_suite_au_plus_une_fois_toutes_les_20_s():
    agent, diffuses, journal, h = _agent_session([(1_000, False), (1_000, False), (1_000, False), (1_000, True)])
    g = ChienDeGarde(horloge=h)
    assert agent.garder_une_fois(g) is True
    assert diffuses == [{"kind": "relancer"}]
    assert "session" in journal[-1]
    h.t += 15
    assert agent.garder_une_fois(g) is False   # moins de 20 s
    h.t += 6
    assert agent.garder_une_fois(g) is True    # 21 s depuis la première
    assert len(diffuses) == 2
    h.t += 15
    assert agent.garder_une_fois(g) is False   # session revenue, page vivante : rien
    assert len(diffuses) == 2


def test_session_absente_de_la_reponse_garde_le_comportement_actuel():
    agent, diffuses, _, h = _agent_session([(1_000, True)])
    assert agent.garder_une_fois(ChienDeGarde(horloge=h)) is False
    assert diffuses == []


def test_session_fausse_sans_service_d_ecran_le_dit():
    agent, diffuses, journal, h = _agent_session([(1_000, False)])
    agent._ecouteurs.clear()
    assert agent.garder_une_fois(ChienDeGarde(horloge=h)) is False
    assert "aucun service d'écran" in journal[-1]


def test_client_vivant_retient_session():
    cle = Cle.creer()
    o = FauxOuvrir(Reponse(200, {"muette_ms": 5, "session": False}), Reponse(200, {"muette_ms": 5}))
    s = Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000)
    s.cle, s.device_id = cle, ID
    s.vivant()
    assert s.session is False
    s.vivant()
    assert s.session is True


def test_client_page_fermee_poste_signe():
    cle = Cle.creer()
    o = FauxOuvrir(Reponse(200, {}))
    s = Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000)
    s.cle, s.device_id = cle, ID
    s.page(False)
    verifie(cle, o.demandes[0], chemin="/site/app/mur/api/page")
    assert o.demandes[0]["methode"] == "POST"
    assert json.loads(o.demandes[0]["corps"]) == {"ouverte": False}

"""Le service : l'état part à chaque changement et toutes les 60 s, jamais plus d'une fois par 2 s ; le flux est
repris après une coupure ; rien ne fait tomber le service."""
import json
import threading

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from igor_bureau.capteurs import Batterie, Releveur
from igor_bureau.client import Refuse, Silence, SiteErreur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.service import Bureau

MAISON = Reglages(wifi_maison=("maison",), piece="bureau")


class Banc:
    def __init__(self, tmp_path, reglages=MAISON, **capteurs):
        self.t = 1000.0
        self.site = FauxSite()
        self.capteurs = FauxCapteurs(**capteurs)
        self.actions = FaussesActions()
        self.journal = Journal()
        self.chemin = tmp_path / "etat.json"
        self.bureau = Bureau(self.site, Releveur(self.capteurs, horloge=lambda: self.t, periodes={}), reglages, FichierEtat(self.chemin),
                             self.actions, log=self.journal, horloge=lambda: self.t)

    def tic(self, plus=0.0):
        self.t += plus
        self.bureau.tic()

    def fichier(self):
        return json.loads(self.chemin.read_text())


def test_premier_tic_envoie_l_etat_et_ecrit_le_fichier(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    assert b.site.etats == [{"presence": "actif", "maison": True, "batterie": 80, "enCharge": False, "visio": False, "piece": "bureau",
                             "machine": {"disqueLibre": 50_000_000_000, "disqueTotal": 200_000_000_000, "majs": None, "instantane": None}}]
    assert b.fichier()["machine"]["generation"] == {"numero": 142, "date": T - 3_600_000} and b.fichier()["machine"]["generations"] == 12
    f = b.fichier()
    assert f["site"] == "relie" and f["presence"] == "actif" and f["telephone"]["batterie"] == 64
    assert "position" not in json.dumps(f) and "48.0" not in json.dumps(f)


def test_sans_changement_rien_ne_part_avant_60_s(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    for _ in range(11):
        b.tic(5)
    assert len(b.site.etats) == 1          # 55 s
    b.tic(5)
    assert len(b.site.etats) == 2          # 60 s


def test_un_changement_part_aussitot_mais_jamais_sous_2_s(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    b.capteurs.valeurs["session"] = "verrouille"
    b.tic(0.5)
    assert len(b.site.etats) == 1          # 0,5 s après le premier : trop tôt
    b.tic(1.0)
    assert len(b.site.etats) == 1          # 1,5 s
    b.tic(0.6)
    assert [e["presence"] for e in b.site.etats] == ["actif", "verrouille"]
    assert b.fichier()["presence"] == "verrouille"


def test_le_fichier_suit_tout_de_suite_meme_quand_l_envoi_attend(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    b.capteurs.valeurs["session"] = "veille"
    b.tic(0.5)
    assert b.fichier()["presence"] == "veille" and len(b.site.etats) == 1


def test_hors_de_la_maison(tmp_path):
    b = Banc(tmp_path, wifi="cafe", visio=True)
    b.tic()
    assert b.site.etats == [{"presence": "actif", "maison": False, "batterie": 80, "enCharge": False, "visio": False}]


def test_un_capteur_en_panne_n_arrete_rien(tmp_path):
    b = Banc(tmp_path, batterie=RuntimeError("x"), machine=OSError("y"), visio=ValueError("z"))
    b.tic()
    assert b.site.etats == [{"presence": "actif", "maison": True, "visio": False, "piece": "bureau"}]
    assert b.fichier()["batterie"] is None


def test_sans_presence_rien_ne_part_mais_le_fichier_est_tenu(tmp_path):
    b = Banc(tmp_path, session=RuntimeError("logind absent"))
    b.tic(); b.tic(70)
    assert b.site.etats == []
    assert b.fichier()["presence"] is None


def test_site_injoignable_puis_revenu(tmp_path):
    b = Banc(tmp_path)
    b.site.erreur_etat = SiteErreur(0, None, "site injoignable")
    b.site.erreur = SiteErreur(0, None, "site injoignable")
    b.tic()
    assert b.fichier()["site"] == "hors_ligne" and b.fichier()["telephone"] is None
    b.tic(5)                                # on n'insiste pas : un nouvel essai après 10 s
    b.site.erreur_etat = b.site.erreur = None
    b.tic(4)
    assert b.site.etats == []
    b.tic(2)
    assert len(b.site.etats) == 1 and b.fichier()["site"] == "relie"


def test_appareil_refuse(tmp_path):
    b = Banc(tmp_path)
    b.site.erreur_etat = Refuse(401, {"error": "refused"})
    b.tic()
    assert b.fichier()["site"] == "refuse"


def test_un_site_qui_refuse_la_forme_de_machine_recoit_l_etat_sans_elle(tmp_path):
    b = Banc(tmp_path)
    b.site.erreur_etat = lambda corps: SiteErreur(400, {"error": "bad request"}) if "machine" in corps else None
    b.tic(); b.tic(10)
    assert len(b.site.etats) == 1 and "machine" not in b.site.etats[0]
    b.capteurs.valeurs["session"] = "veille"
    b.tic(10)
    assert "machine" not in b.site.etats[1]


def test_le_telephone_et_la_concentration_sont_relus_une_fois_par_minute(tmp_path):
    b = Banc(tmp_path)
    b.site.conc = {"active": True, "jusqua": None}
    b.tic(); b.tic(5); b.tic(5)
    assert b.site.appels.count(("telephone",)) == 1 and b.site.appels.count(("concentration",)) == 1
    assert b.fichier()["concentration"] == {"active": True, "jusqua": None}
    b.tic(55)
    assert b.site.appels.count(("telephone",)) == 2


def test_tant_que_le_telephone_sonne_il_est_relu_toutes_les_deux_secondes(tmp_path):
    """« Je l'ai » touché sur le téléphone : la barre cesse de dire « Il sonne » en deux secondes, pas en une minute."""
    b = Banc(tmp_path)
    b.tic()
    assert b.bureau.pause_etat() == 5
    assert b.bureau.commander({"commande": "sonner"}, None) == {"ok": True, "etat": "sonne"}
    assert b.fichier()["telephone"]["sonne"] is True and b.bureau.pause_etat() == 2
    b.site.tel = {**b.site.tel, "sonne": True}
    b.tic(2)
    assert b.fichier()["telephone"]["sonne"] is True
    b.site.tel = {**b.site.tel, "sonne": False}
    b.tic(2)
    assert b.fichier()["telephone"]["sonne"] is False and b.bureau.pause_etat() == 5
    lus = b.site.appels.count(("telephone",))
    b.tic(5)
    assert b.site.appels.count(("telephone",)) == lus


def test_arreter_la_sonnerie_se_voit_tout_de_suite_dans_le_fichier(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    b.bureau.commander({"commande": "sonner"}, None)
    b.bureau.commander({"commande": "silence"}, None)
    assert b.fichier()["telephone"]["sonne"] is False


def test_sans_telephone_le_fichier_le_dit(tmp_path):
    b = Banc(tmp_path)
    b.site.tel = None
    b.tic()
    assert b.fichier()["telephone"] is None and b.fichier()["site"] == "relie"


def test_la_concentration_finit_seule_a_son_heure(tmp_path):
    b = Banc(tmp_path)
    b.site.conc = {"active": True, "jusqua": T + 60_000}
    b.tic()
    assert b.fichier()["concentration"]["active"] is True
    b.site.maintenant = T + 61_000
    b.site.erreur = SiteErreur(0, None, "x")     # même sans le site
    b.tic(5)
    assert b.fichier()["concentration"] == {"active": False, "jusqua": None}


def test_un_ordre_du_flux_change_le_fichier(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    b.bureau.traiter("ordre", {"id": "o1", "at": T, "kind": "concentration", "value": {"active": True, "jusqua": None}})
    assert b.fichier()["concentration"] == {"active": True, "jusqua": None}
    b.bureau.traiter("ordre", {"id": "o2", "at": T, "kind": "verrouiller", "value": None})
    assert b.actions.verrous == 1


def test_le_fichier_est_rafraichi_au_moins_chaque_minute(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    b.site.maintenant = T + 60_000
    b.tic(60)
    assert b.fichier()["maj"] == T + 60_000


def test_rien_de_prive_dans_le_journal(tmp_path):
    b = Banc(tmp_path)
    b.site.erreur_etat = SiteErreur(0, None, "site injoignable")
    b.tic()
    b.bureau.traiter("message", {"id": "m", "at": T, "kind": "notification", "title": "Secret", "text": "le code est 1234"})
    b.bureau.commander({"commande": "parler", "texte": "où est mon téléphone"}, lambda o: None)
    b.bureau.commander({"commande": "telephone"}, lambda o: None)
    j = b.journal.tout()
    assert "1234" not in j and "Secret" not in j and "téléphone" not in j and "48.0" not in j


def test_un_tic_ne_leve_jamais(tmp_path):
    b = Banc(tmp_path)
    b.site.telephone = lambda: (_ for _ in ()).throw(RuntimeError("inattendu"))
    b.site.envoyer_etat = lambda c: (_ for _ in ()).throw(KeyError("inattendu"))
    b.tic()
    assert b.fichier()["presence"] == "actif"


# --- le flux ---

def test_boucle_flux_traite_puis_reprend_avec_des_attentes_croissantes(tmp_path):
    b = Banc(tmp_path)
    b.site.scenarios = [
        {"evenements": [("ordre", {"id": "o1", "at": T, "kind": "verrouiller", "value": None})], "fin": Silence()},
        {"fin": SiteErreur(0, None, "coupé")},
        {"fin": Refuse(401, {})},
        {"fin": RuntimeError("inattendu")},
    ]
    arret, attentes = threading.Event(), []

    def dormir(s):
        attentes.append(s)
        if len(attentes) == 4:
            arret.set()
        return arret.is_set()

    b.bureau.boucle_flux(arret, dormir)
    assert b.actions.verrous == 1
    assert attentes == [5, 10, 30, 60]


def test_arret_efface_le_fichier(tmp_path):
    b = Banc(tmp_path)
    b.tic()
    b.bureau.fermer()
    assert not b.chemin.exists()


def test_la_position_du_telephone_n_est_pas_gardee_par_le_service(tmp_path):
    """Relecture des pages en fenêtre : la position est rendue à qui la demande sur la prise, puis oubliée. Le service
    ne garde du téléphone que ce que la barre montre (ni après une lecture de la prise, ni après sa relecture d'une minute)."""
    b = Banc(tmp_path)
    b.bureau.tic()
    assert b.bureau._telephone is not None and "position" not in b.bureau._telephone and "48.0" not in repr(b.bureau._telephone)
    r = b.bureau.commander({"commande": "telephone"}, lambda o: None)
    assert r["telephone"]["position"]["lat"] == 48.0                 # rendue à celui qui la demande…
    assert "position" not in b.bureau._telephone and "48.0" not in repr(vars(b.bureau))      # … et gardée nulle part
    assert b.fichier()["telephone"]["batterie"] == 64

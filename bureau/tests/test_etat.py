"""L'état envoyé au site (contrat : POST /site/app/bureau/etat, schéma strict) et le fichier d'état local."""
import json
import os
import stat

import pytest

from faux import T
from igor_bureau.capteurs import Batterie, Generation, Machine, Releve
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat, contenu_fichier, corps_etat, ligne

MAISON = Reglages(wifi_maison=("maison",), piece="bureau")
MACHINE = Machine(disque_libre=50, disque_total=200, generation=Generation(142, T), generations=12)


def releve(**plus):
    base = dict(presence="actif", batterie=Batterie(80, True), visio=True, wifi="maison", machine=MACHINE)
    base.update(plus)
    return Releve(**base)


def test_a_la_maison_tout_est_dit():
    assert corps_etat(releve(), MAISON) == {
        "presence": "actif", "maison": True, "batterie": 80, "enCharge": True, "visio": True, "piece": "bureau",
        # Le schéma du site (strict) attend ces quatre champs : sous NixOS les deux derniers sont toujours nuls.
        "machine": {"disqueLibre": 50, "disqueTotal": 200, "majs": None, "instantane": None},
    }


@pytest.mark.parametrize("wifi", ["cafe", None])
def test_hors_de_la_maison_rien_que_la_presence_et_la_batterie(wifi):
    # `visio` est obligatoire dans le schéma du site : il part, mais toujours faux hors de la maison.
    assert corps_etat(releve(wifi=wifi, presence="verrouille"), MAISON) == {"presence": "verrouille", "maison": False, "batterie": 80, "enCharge": True, "visio": False}


def test_sans_liste_de_wifi_on_n_est_jamais_a_la_maison():
    assert corps_etat(releve(), Reglages())["maison"] is False


def test_le_nom_du_wifi_ne_part_jamais():
    assert "maison" not in json.dumps(corps_etat(releve(), MAISON)).replace('"maison": true', "")


def test_ce_qui_manque_manque():
    c = corps_etat(releve(batterie=None, visio=None, machine=None), Reglages(wifi_maison=("maison",)))
    assert c == {"presence": "actif", "maison": True, "visio": False}


def test_machine_incomplete_ne_part_pas_a_moitie():
    # Le contrat donne quatre champs à `machine` : sans le disque, rien ; les deux autres sont nuls.
    assert "machine" not in corps_etat(releve(machine=Machine(None, 200, Generation(142, T), 12)), MAISON)
    c = corps_etat(releve(machine=Machine(50, 200, None, None)), MAISON)
    assert c["machine"] == {"disqueLibre": 50, "disqueTotal": 200, "majs": None, "instantane": None}
    assert "machine" not in corps_etat(releve(), MAISON, sans_machine=True)


def test_sans_presence_pas_d_etat():
    assert corps_etat(releve(presence=None), MAISON) is None


def test_fichier_d_etat_atomique_en_600(tmp_path):
    f = FichierEtat(tmp_path / "etat.json")
    f.ecrire({"version": 1, "presence": "actif"})
    assert stat.S_IMODE(os.stat(tmp_path / "etat.json").st_mode) == 0o600
    assert json.loads((tmp_path / "etat.json").read_text()) == {"version": 1, "presence": "actif"}
    f.ecrire({"version": 1, "presence": "veille"})
    assert json.loads((tmp_path / "etat.json").read_text())["presence"] == "veille"
    assert os.listdir(tmp_path) == ["etat.json"]      # aucun fichier temporaire laissé
    f.effacer(); f.effacer()
    assert os.listdir(tmp_path) == []


def test_le_fichier_n_a_rien_de_prive():
    tel = {"joignable": True, "position": {"lat": 48.123, "lon": 2.456, "accuracy": 12, "at": T}, "batterie": 64, "enCharge": False,
           "sonnerie": "vibreur", "vuA": T, "sonne": False, "attente": True, "inconnu": "x"}
    c = contenu_fichier(releve(), MAISON, lien="relie", concentration={"active": True, "jusqua": T + 60_000}, telephone=tel, maintenant_ms=T)
    texte = json.dumps(c)
    assert "48.123" not in texte and "position" not in texte and "inconnu" not in texte
    assert '"wifi"' not in texte and "bureau" not in texte           # ni le nom du Wi-Fi ni la pièce
    assert c["version"] == 1 and c["maj"] == T and c["site"] == "relie"
    assert c["presence"] == "actif" and c["maison"] is True and c["batterie"] == 80 and c["enCharge"] is True and c["visio"] is True
    assert c["concentration"] == {"active": True, "jusqua": T + 60_000}
    assert c["telephone"] == {"joignable": True, "batterie": 64, "enCharge": False, "sonnerie": "vibreur", "vuA": T, "sonne": False, "attente": True}
    assert c["machine"] == {"disqueLibre": 50, "disqueTotal": 200, "generation": {"numero": 142, "date": T}, "generations": 12}
    assert isinstance(c["ligne"], str)


def test_le_fichier_dit_la_version_du_systeme_quand_elle_est_connue():
    def machine(m):
        return contenu_fichier(releve(machine=m), MAISON, lien="relie", concentration={}, telephone=None, maintenant_ms=T)["machine"]
    # Ailleurs que sous NixOS : pas de version, le reste est là.
    assert machine(Machine(50, 200, None, None)) == {"disqueLibre": 50, "disqueTotal": 200, "generation": None, "generations": None}
    # La date peut manquer seule.
    assert machine(Machine(50, 200, Generation(7, None), 1))["generation"] == {"numero": 7, "date": None}


def test_le_fichier_supporte_tout_ce_qui_manque():
    c = contenu_fichier(Releve(None, None, None, None, None), Reglages(), lien="hors_ligne", concentration={"active": False, "jusqua": None}, telephone=None, maintenant_ms=T)
    assert c["presence"] is None and c["batterie"] is None and c["telephone"] is None and c["machine"] is None and c["maison"] is False


def test_un_telephone_de_mauvaise_forme_est_nettoye():
    c = contenu_fichier(releve(), MAISON, lien="relie", concentration={"active": False, "jusqua": None},
                        telephone={"joignable": "oui", "batterie": "<b>", "sonnerie": "rm -rf", "sonne": 1}, maintenant_ms=T)
    assert c["telephone"] == {"joignable": False, "batterie": None, "enCharge": None, "sonnerie": None, "vuA": None, "sonne": False, "attente": False}


def test_la_ligne_de_l_ecran_verrouille_ne_dit_rien_de_prive():
    assert ligne("relie", {"active": False, "jusqua": None}) == ""
    assert ligne("hors_ligne", {"active": False, "jusqua": None}) == "Igor est hors ligne"
    assert ligne("refuse", {"active": False, "jusqua": None}) == "Ordinateur non appairé"
    assert ligne("relie", {"active": True, "jusqua": None}) == "Concentration"
    assert ligne("hors_ligne", {"active": True, "jusqua": None}) == "Igor est hors ligne · Concentration"
    assert ligne("relie", {"active": True, "jusqua": T}, heure=lambda ms: "15:30") == "Concentration jusqu'à 15:30"

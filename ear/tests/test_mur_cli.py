import json
import os
import stat

import pytest

from igor_mur import __main__ as cli
from igor_mur.client import CodeFaux, Refuse, SiteErreur, TropDEssais
from igor_mur.signature import Cle

ID = "0123456789abcdef01234567"


class FauxSite:
    def __init__(self, hote, moi=()):
        self.hote = hote
        self.moi_scenario = list(moi)
        self.cle = None
        self.device_id = None
        self.code = None

    def appairer(self, code, cle):
        self.code, self.cle, self.device_id = code, cle, ID
        return ID

    def moi(self):
        r = self.moi_scenario.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def lancer(tmp_path, monkeypatch, moi, argv=("appairer", "--site", "Igor.Exemple.fr", "abc-def-ghi"), horloge=None):
    monkeypatch.setenv("IGOR_MUR_ETAT", str(tmp_path))
    sorties, pauses, sites = [], [], []

    def fabrique(hote):
        s = FauxSite(hote, moi)
        sites.append(s)
        return s

    t = [0.0]

    def dormir(s):
        pauses.append(s)
        t[0] += s

    code = cli.main(list(argv), creer_site=fabrique, dormir=dormir, sortie=sorties.append, monotone=lambda: t[0])
    return code, sorties, pauses, sites


def test_appairer_attend_la_confirmation(tmp_path, monkeypatch):
    code, sorties, pauses, sites = lancer(tmp_path, monkeypatch, [Refuse(401), Refuse(401), {"id": ID}])
    assert code == 0
    assert pauses == [3, 3]
    assert sites[0].code == "abc-def-ghi" and sites[0].hote == "Igor.Exemple.fr"
    texte = "\n".join(sorties)
    assert Cle.lire(tmp_path / "cle.pem").empreinte() in texte
    etat = json.loads((tmp_path / "etat.json").read_text())
    assert etat == {"hote": "igor.exemple.fr", "deviceId": ID}
    assert stat.S_IMODE(os.stat(tmp_path / "cle.pem").st_mode) == 0o600


def test_appairer_abandonne_apres_10_minutes(tmp_path, monkeypatch):
    code, sorties, pauses, _ = lancer(tmp_path, monkeypatch, [Refuse(401)] * 500)
    assert code == 1
    assert sum(pauses) <= 600 + 3
    assert sum(pauses) >= 597


@pytest.mark.parametrize("erreur", [CodeFaux(403), TropDEssais(429), SiteErreur(0, None, "injoignable"), ValueError("code")])
def test_appairer_erreurs_nettes(tmp_path, monkeypatch, erreur):
    monkeypatch.setenv("IGOR_MUR_ETAT", str(tmp_path))

    class Mauvais(FauxSite):
        def appairer(self, code, cle):
            raise erreur

    sorties = []
    c = cli.main(["appairer", "--site", "igor.exemple.fr", "ABCDEFGHI"], creer_site=lambda h: Mauvais(h), dormir=lambda s: None, sortie=sorties.append)
    assert c == 1
    assert sorties and not (tmp_path / "etat.json").exists()


def test_site_invalide_refuse(tmp_path, monkeypatch):
    monkeypatch.setenv("IGOR_MUR_ETAT", str(tmp_path))
    sorties = []
    c = cli.main(["appairer", "--site", "x.fr/../y", "ABCDEFGHI"], sortie=sorties.append)
    assert c == 1 and not (tmp_path / "cle.pem").exists()


def test_chemins_par_variables(monkeypatch, tmp_path):
    monkeypatch.setenv("IGOR_MUR_ETAT", str(tmp_path))
    monkeypatch.setenv("IGOR_MUR_PRISE", "/tmp/x.sock")
    assert cli.dossier_etat() == tmp_path
    assert cli.chemin_prise() == "/tmp/x.sock"
    monkeypatch.delenv("IGOR_MUR_ETAT")
    monkeypatch.delenv("IGOR_MUR_PRISE")
    assert str(cli.dossier_etat()) == "/var/lib/igor-mur-agent"
    assert cli.chemin_prise() == "/run/igor-mur/agent.sock"


def test_commande_lien_par_la_prise(monkeypatch, tmp_path):
    import tempfile

    from igor_mur.agent import Agent

    class Site:
        hote = "igor.exemple.fr"

        def jeton(self):
            return "/site/app/mur/ouvrir?j=zzz"

    prise = os.path.join(tempfile.mkdtemp(), "a.sock")
    monkeypatch.setenv("IGOR_MUR_PRISE", prise)
    agent = Agent(Site(), prise=prise)
    agent.ouvrir_prise()
    try:
        sorties = []
        assert cli.main(["lien"], sortie=sorties.append) == 0
        assert sorties == ["https://igor.exemple.fr/site/app/mur/ouvrir?j=zzz"]
    finally:
        agent.fermer()

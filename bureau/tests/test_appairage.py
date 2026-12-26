"""`igor-bureau appairer <code>` : la clé naît sur place, en 600 ; l'adresse du site est saisie, jamais en dur."""
import json
import os
import stat

import pytest

from fauxsite import FauxOuvrir, Reponse
from igor_bureau import config
from igor_bureau.__main__ import main
from igor_bureau.client import Site
from igor_bureau.signature import Cle

ID = "0123456789abcdef01234567"


def lancer(tmp_path, argv, reponses, saisies=(), uid=1000):
    ouvrir = FauxOuvrir(*reponses)
    sorties, saisies, t = [], list(saisies), [0.0]

    def dormir(s):
        t[0] += s

    code = main(argv, creer_site=lambda hote: Site(hote, ouvrir=ouvrir), dormir=dormir, sortie=sorties.append, monotone=lambda: t[0],
                saisir=lambda invite: saisies.pop(0), env={"IGOR_BUREAU_CONFIG": str(tmp_path / "igor"), "HOME": str(tmp_path)}, uid=uid)
    return code, sorties, ouvrir


def mode(chemin):
    return stat.S_IMODE(os.lstat(chemin).st_mode)


def test_appairage_complet(tmp_path):
    code, sorties, ouvrir = lancer(tmp_path, ["appairer", "--site", "Igor.Exemple.fr", "abc-def-ghi"],
                                   [Reponse(200, {"deviceId": ID}), Reponse(401, {"error": "refused"}), Reponse(200, {"id": ID, "role": "bureau"})])
    d = tmp_path / "igor"
    assert code == 0
    assert mode(d) == 0o700 and mode(d / "cle.pem") == 0o600 and mode(d / "appareil.json") == 0o600 and mode(d / "bureau.toml") == 0o600
    assert config.lire_appareil(d) == ("igor.exemple.fr", ID)
    cle = Cle.lire(d / "cle.pem")
    assert json.loads(ouvrir.demandes[0]["corps"]) == {"code": "ABCDEFGHI", "publicKey": cle.publique_b64()}
    assert ouvrir.demandes[0]["url"] == "https://igor.exemple.fr/site/app/pair"
    texte = "\n".join(sorties)
    assert cle.empreinte() in texte and "Confirmé" in texte
    assert "PRIVATE" not in texte and "ABCDEFGHI" not in texte


def test_l_adresse_du_site_est_demandee_si_elle_n_est_pas_donnee(tmp_path):
    code, _, ouvrir = lancer(tmp_path, ["appairer", "ABCDEFGHI"], [Reponse(200, {"deviceId": ID}), Reponse(200, {"id": ID})], saisies=["  https://Igor.Exemple.fr/ "])
    assert code == 0 and ouvrir.demandes[0]["url"] == "https://igor.exemple.fr/site/app/pair"


def test_une_adresse_fausse_ne_part_nulle_part(tmp_path):
    code, sorties, ouvrir = lancer(tmp_path, ["appairer", "--site", "exemple.fr/chemin", "ABCDEFGHI"], [])
    assert code == 1 and ouvrir.demandes == [] and not (tmp_path / "igor" / "cle.pem").exists()


def test_code_faux_rien_n_est_ecrit(tmp_path):
    code, sorties, _ = lancer(tmp_path, ["appairer", "--site", "igor.exemple.fr", "ABCDEFGHI"], [Reponse(403, {"error": "refused"})])
    assert code == 1 and "code" in sorties[0].lower()
    assert not (tmp_path / "igor" / "cle.pem").exists() and not (tmp_path / "igor" / "appareil.json").exists()


def test_sans_confirmation_au_bout_de_dix_minutes(tmp_path):
    code, sorties, ouvrir = lancer(tmp_path, ["appairer", "--site", "igor.exemple.fr", "ABCDEFGHI"], [Reponse(200, {"deviceId": ID})] + [Reponse(401, {"error": "refused"})] * 300)
    assert code == 1 and "Pas de confirmation" in sorties[-1]
    assert len(ouvrir.demandes) <= 202


def test_jamais_en_root(tmp_path):
    for argv in (["appairer", "--site", "igor.exemple.fr", "ABCDEFGHI"], ["service"]):
        code, sorties, ouvrir = lancer(tmp_path, argv, [], uid=0)
        assert code == 1 and "root" in sorties[0] and ouvrir.demandes == []


def test_service_sans_appairage_s_arrete_proprement(tmp_path):
    code, sorties, _ = lancer(tmp_path, ["service"], [])
    assert code == 1 and "appairer" in sorties[0]


def test_version(tmp_path):
    from igor_bureau import __version__
    code, sorties, _ = lancer(tmp_path, ["version"], [])
    assert code == 0 and sorties == [__version__]

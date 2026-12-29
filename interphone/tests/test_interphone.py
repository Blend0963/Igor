"""Le petit programme de l'interphone : l'entrée, les mots d'erreur, la sortie. Tout est inventé ;
la bibliothèque du fabricant n'est pas chargée (ses appels sont remplacés)."""

import asyncio
import io
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from igor_interphone import __main__ as prog  # noqa: E402

IDENTITE = {"schema": 1, "cert_pem": "x", "key_pem": "CLE-PRIVEE-INVENTEE"}


def entree(**k):
    return json.dumps({"identite": IDENTITE, **k})


def test_demande_ouvrir_valide():
    d = prog.lire_demande(entree(terminal=4321, sortie=2), "ouvrir")
    assert d == {"identite": IDENTITE, "terminal": 4321, "sortie": 2}


@pytest.mark.parametrize(
    "texte",
    [
        "pas du json",
        "[]",
        json.dumps({"identite": "texte"}),
        entree(terminal="4321", sortie=1),
        entree(terminal=True, sortie=1),
        entree(terminal=0, sortie=1),
        entree(terminal=4321, sortie=3),
        entree(terminal=4321),
        "x" * (prog.ENTREE_MAX + 1),
    ],
)
def test_demande_refusee(texte):
    with pytest.raises(prog.Demande):
        prog.lire_demande(texte, "ouvrir")


def test_platines_sans_terminal():
    assert prog.lire_demande(entree(), "platines") == {"identite": IDENTITE}


def _erreur(nom, *parents):
    base = type(parents[0], (Exception,), {}) if parents else Exception
    return type(nom, (base,), {})()


@pytest.mark.parametrize(
    ("err", "mot"),
    [
        (prog.Demande("x"), "demande"),
        (_erreur("NotConnectedError", "AiphoneJoError"), "delai"),
        (_erreur("CredentialsExpiredError", "InvalidCredentialsError"), "expiree"),
        (_erreur("InvalidCredentialsError"), "identite"),
        (_erreur("CloudAuthError", "CloudConnectionError"), "refusee"),
        (_erreur("StationBusyError", "CommandRejectedError"), "occupee"),
        (_erreur("CommandRejectedError"), "rejetee"),
        (TimeoutError(), "delai"),
        (_erreur("CloudConnectionError"), "injoignable"),
        (ConnectionRefusedError(), "injoignable"),
        (RuntimeError("clé privée dans le message"), "interne"),
    ],
)
def test_mots_erreur(err, mot):
    assert prog.mot_erreur(err) == mot


def test_executer_ouvre(monkeypatch):
    vus = []

    async def faux(identite, terminal, sortie):
        vus.append((terminal, sortie))
        return {}

    monkeypatch.setattr(prog, "ouvrir", faux)
    assert asyncio.run(prog.executer("ouvrir", entree(terminal=4321, sortie=1))) == {"ok": True}
    assert vus == [(4321, 1)]


def test_executer_rend_un_mot_jamais_le_texte(monkeypatch):
    async def faux(identite, terminal, sortie):
        raise RuntimeError("CLE-PRIVEE-INVENTEE")

    monkeypatch.setattr(prog, "ouvrir", faux)
    r = asyncio.run(prog.executer("ouvrir", entree(terminal=4321, sortie=1)))
    assert r == {"ok": False, "erreur": "interne"}


def test_le_delai_laisse_refermer_la_session():
    """Le cœur tue à 45 s ; le ménage de la bibliothèque prend une dizaine de secondes."""
    assert prog.DELAI + 11 < 45


def test_executer_delai(monkeypatch):
    async def lent(identite):
        await asyncio.sleep(5)

    monkeypatch.setattr(prog, "platines", lent)
    monkeypatch.setattr(prog, "DELAI", 0.05)
    assert asyncio.run(prog.executer("platines", entree())) == {"ok": False, "erreur": "delai"}


def test_main_ecrit_une_ligne_sans_l_identite(monkeypatch, capsys):
    async def faux(identite):
        return {"platines": [{"id": 4321, "nom": "Entrée"}], "expire": None}

    monkeypatch.setattr(prog, "platines", faux)
    monkeypatch.setattr(sys, "stdin", io.StringIO(entree()))
    assert prog.main(["platines"]) == 0
    sortie = capsys.readouterr().out
    assert sortie.count("\n") == 1
    assert json.loads(sortie) == {"ok": True, "platines": [{"id": 4321, "nom": "Entrée"}], "expire": None}
    assert "CLE-PRIVEE-INVENTEE" not in sortie


@pytest.mark.parametrize("args", [[], ["fermer"], ["ouvrir", "x"]])
def test_main_mode_inconnu(args, capsys):
    assert prog.main(args) == 1
    assert json.loads(capsys.readouterr().out) == {"ok": False, "erreur": "demande"}

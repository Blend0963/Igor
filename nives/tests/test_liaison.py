"""La liaison avec Igor (liaison.py) : connecté, déconnecté, version, dernier échange."""

import importlib.util
import pathlib
from datetime import datetime, timezone

_SPEC = importlib.util.spec_from_file_location("nives_liaison", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/liaison.py")
L = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(L)

A = datetime(2027, 1, 2, 10, 0, tzinfo=timezone.utc)
B = datetime(2027, 1, 2, 10, 1, tzinfo=timezone.utc)


def test_connecte_puis_deconnecte_garde_le_dernier_echange():
    x = L.Liaison()
    assert x.connecte is None and x.attributs() == {"version": None, "dernier_echange": None}
    x.note({"status": "ok", "version": "0.142.0"}, A)
    assert x.connecte is True
    x.note(None, B)
    assert x.connecte is False
    assert x.attributs() == {"version": "0.142.0", "dernier_echange": A.isoformat()}


def test_une_reponse_etrangere_n_est_pas_igor():
    x = L.Liaison()
    for r in ("ok", [], {}, {"status": "erreur"}):
        x.note(r, A)
        assert x.connecte is False
    x.note({"status": "ok", "version": "<b>1</b>"}, A)
    assert x.connecte is True and x.version is None

"""Présence par la clé (presence.py) : vérifiée = chez lui, absente = les autres indices, inconnue = rien."""

import importlib.util
import pathlib

_SPEC = importlib.util.spec_from_file_location("nives_presence", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/presence.py")
P = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(P)


def test_three_states():
    assert P.key_presence("on") == "verifiee"
    assert P.key_presence("off") == "absente"
    for s in ("unavailable", "unknown", "", None):
        assert P.key_presence(s) == "inconnue"


def test_key_checked_in_means_home_for_certain():
    assert P.home_for_certain("on") is True


def test_key_out_or_unknown_leaves_the_other_clues():
    for s in ("off", "unavailable", "unknown", None):
        assert P.home_for_certain(s) is False


def test_init_uses_it_before_the_phone():
    src = (pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/__init__.py").read_text()
    body = src[src.index("def _leave_origin"):src.index("async def _leave_once")]
    assert body.index("home_for_certain") < body.index("device_tracker.igor_telephone")

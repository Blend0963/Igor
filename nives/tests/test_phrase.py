"""La phrase d'Igor (nives/phrase.py) : le contrat, à la lettre."""

import importlib.util
import pathlib

SRC = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/phrase.py"
spec = importlib.util.spec_from_file_location("nives_phrase", SRC)
phrase = importlib.util.module_from_spec(spec)
spec.loader.exec_module(phrase)


def test_accepts_the_contract():
    assert phrase.phrase_body({"contexte": "c", "format": "texte"}) == {"contexte": "c", "format": "texte"}
    assert phrase.phrase_body({"question": "q", "contexte": "", "format": "json"}) == {"question": "q", "contexte": "", "format": "json"}
    assert phrase.phrase_body({"question": "q" * 500, "contexte": "é" * 4000, "format": "texte"})


def test_refuses_the_rest():
    for body in [None, [], "x", {}, {"contexte": "c"}, {"contexte": "c", "format": "md"}, {"contexte": 1, "format": "texte"},
                 {"question": 1, "contexte": "c", "format": "texte"}, {"contexte": "c" * 4001, "format": "texte"},
                 {"question": "q" * 501, "contexte": "c", "format": "texte"}, {"contexte": " ", "format": "texte"},
                 {"contexte": "\U0001F600" * 2001, "format": "texte"}]:
        assert phrase.phrase_body(body) is None, body


def test_the_answer_keeps_to_the_contract():
    assert phrase.phrase_answer(200, {"ok": True, "text": "Oui", "extra": 1}) == ({"ok": True, "text": "Oui"}, 200)
    assert phrase.phrase_answer(429, {"ok": False, "error": "too many questions"}) == ({"ok": False, "error": "too many questions"}, 429)
    assert phrase.phrase_answer(200, None) == ({"ok": False, "error": "Igor a répondu 200"}, 502)
    assert phrase.phrase_answer(404, "<html>") == ({"ok": False, "error": "Igor a répondu 404"}, 404)

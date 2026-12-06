"""La reconnaissance musicale côté Home Assistant (nives/musique.py) : le corps, la réponse, le verrou, le relais."""

import asyncio
import base64
import importlib.util
import pathlib

SRC = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/musique.py"
spec = importlib.util.spec_from_file_location("nives_musique", SRC)
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)


def wav(n=9000):
    b = bytearray(n)
    b[0:4] = b"RIFF"
    b[8:12] = b"WAVE"
    return bytes(b)


def m4a(n=9000):
    b = bytearray(b"\x07" * n)
    b[4:8] = b"ftyp"
    return bytes(b)


def corps(audio, fmt="wav"):
    return {"v": 1, "format": fmt, "audio": base64.b64encode(audio).decode()}


def test_le_corps_du_contrat():
    assert M.musique_body(corps(wav())) == corps(wav())
    assert M.musique_body(corps(m4a(), "m4a")) == corps(m4a(), "m4a")
    assert M.musique_body(corps(wav(8000)))
    assert M.musique_body(corps(wav(600_000)))


def test_refuse_le_reste():
    bon = corps(wav())
    for body in [None, [], "x", {}, {**bon, "v": 2}, {**bon, "v": True}, {**bon, "v": "1"}, {**bon, "format": "mp3"}, {**bon, "format": None},
                 {**bon, "audio": None}, {**bon, "audio": 3}, {**bon, "user": "x"}, {**bon, "titre": "x"},
                 {"v": 1, "format": "wav"}, corps(wav(7999)), corps(wav(600_001)),
                 {**bon, "audio": bon["audio"] + "@"}, {**bon, "audio": bon["audio"].rstrip("=") + "A"},
                 {**bon, "audio": "data:audio/wav;base64," + bon["audio"]}, {**bon, "audio": bon["audio"][:100] + "\n" + bon["audio"][100:]},
                 {**bon, "audio": "A" * 900_000}]:
        assert M.musique_body(body) is None, str(body)[:80]


def test_la_reponse_tient_au_contrat():
    assert M.musique_answer(200, {"ok": True, "phrase": "C'est T, de A.", "titre": "T"}) == ({"ok": True, "phrase": "C'est T, de A."}, 200)
    assert M.musique_answer(200, {"ok": False, "erreur": "inconnue", "phrase": "Je ne reconnais pas cette musique."}) == (
        {"ok": False, "erreur": "inconnue", "phrase": "Je ne reconnais pas cette musique."}, 200)
    assert M.musique_answer(429, {"ok": False, "erreur": "limite", "phrase": "x"}) == ({"ok": False, "erreur": "limite", "phrase": "x"}, 429)
    # Une erreur hors de la liste fermée, une réponse illisible, une phrase absente : ramenées au contrat.
    assert M.musique_answer(500, {"ok": False, "erreur": "boum", "phrase": "x"}) == (
        {"ok": False, "erreur": "indisponible", "phrase": "Le service de reconnaissance ne répond pas."}, 502)
    assert M.musique_answer(200, None) == ({"ok": False, "erreur": "indisponible", "phrase": "Le service de reconnaissance ne répond pas."}, 502)
    assert M.musique_answer(200, {"ok": True, "phrase": ""})[1] == 502
    assert M.musique_answer(503, {"ok": False, "erreur": "non_reglee"}) == (
        {"ok": False, "erreur": "non_reglee", "phrase": "La reconnaissance musicale n'est pas réglée."}, 503)
    assert M.musique_answer(403, "<html>") == ({"ok": False, "erreur": "refuse", "phrase": "Cet appareil ne peut pas le demander."}, 403)
    assert M.musique_answer(401, None)[1] == 502
    # Une phrase démesurée est coupée.
    assert len(M.musique_answer(200, {"ok": True, "phrase": "x" * 5000})[0]["phrase"]) <= 400


def test_le_verrou():
    async def jamais(_u):
        return False

    async def camille(u):
        return u == "camille"

    run = asyncio.run
    assert run(M.verrou_refuse(False, None, jamais)) is False
    assert run(M.verrou_refuse(True, None, jamais)) is True
    assert run(M.verrou_refuse(True, "alex", camille)) is True
    assert run(M.verrou_refuse(True, "camille", camille)) is False


class FauxSession:
    def __init__(self, status=200, answer=None, err=None):
        self.status, self.answer, self.err, self.vus = status, answer, err, []

    def post(self, url, json=None, headers=None, timeout=None):
        self.vus.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        session = self

        class Ctx:
            async def __aenter__(self):
                if session.err:
                    raise session.err

                class R:
                    status = session.status

                    async def json(self, content_type=None):
                        if isinstance(session.answer, Exception):
                            raise session.answer
                        return session.answer

                return R()

            async def __aexit__(self, *a):
                return False

        return Ctx()


def test_le_relais():
    s = FauxSession(200, {"ok": True, "phrase": "C'est T, de A."})
    vus = []
    said, code = asyncio.run(M.relaie(s, "http://coeur.example:3100", "JETON-DU-BANC", corps(wav()), "abc123", vus.append))
    assert (said, code) == ({"ok": True, "phrase": "C'est T, de A."}, 200)
    assert s.vus[0]["url"] == "http://coeur.example:3100/api/musique"
    assert s.vus[0]["headers"] == {"Authorization": "Bearer JETON-DU-BANC"}
    assert s.vus[0]["json"] == {**corps(wav()), "user": "abc123"}
    assert s.vus[0]["timeout"].total == 20
    assert vus == [200]
    # Sans utilisateur (un satellite) : pas de `user`.
    s = FauxSession(200, {"ok": True, "phrase": "p"})
    asyncio.run(M.relaie(s, "http://c", None, corps(wav()), None, None))
    assert "user" not in s.vus[0]["json"] and s.vus[0]["headers"] == {}
    # Le cœur injoignable : 502 indisponible.
    import aiohttp
    s = FauxSession(err=aiohttp.ClientConnectionError("x"))
    said, code = asyncio.run(M.relaie(s, "http://c", "t", corps(wav()), None, None))
    assert (said["erreur"], code) == ("indisponible", 502)
    s = FauxSession(err=TimeoutError())
    assert asyncio.run(M.relaie(s, "http://c", "t", corps(wav()), None, None))[1] == 502
    s = FauxSession(200, ValueError("pas du json"))
    assert asyncio.run(M.relaie(s, "http://c", "t", corps(wav()), None, None))[1] == 502

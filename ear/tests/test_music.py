"""« C'est quoi cette chanson ? » (music.py) : la liste de phrases, la capture, le WAV, les lecteurs, la phrase."""
import io
import json
import threading
import urllib.error
import wave

import numpy as np
import pytest

from igor_ear import music
from igor_ear.config import load

# Le corpus commun (conception du 6 décembre 2026, § 3.0) : le même que DemandeMusiqueTest.kt.
OUI = [
    "c'est quoi cette chanson", "c'est quoi cette musique", "c'est quoi ce morceau", "c'est quoi ce titre",
    "c'est quoi le titre de cette chanson",
    "c'est quoi la musique qui passe",
    "quelle est cette chanson",
    "quel est ce morceau",
    "c'est quelle chanson",
    "qu'est-ce que c'est comme chanson",
    "comment s'appelle cette chanson", "comment s'appelle ce morceau",
    "qui chante",
    "qui chante ça",
    "c'est qui qui chante",
    "tu connais cette chanson",
    "tu reconnais cette musique",
    "shazam",
    "Igor, c'est quoi cette chanson ?",
    "c'est quoi cette chanson Igor",
]
NON = [
    "mets de la musique",
    "joue la chanson de Stromae",
    "qui chante la marseillaise",
    "qui a chanté à l'Eurovision",
    "arrête la musique",
    "monte le son",
    "c'est quoi la météo",
    "c'est quoi ce bruit",
    "chante-moi une chanson",
    "quelle chanson tu préfères",
    "lance shazam",
    "lis mes messages",
]


@pytest.mark.parametrize("text", OUI)
def test_corpus_oui(text):
    assert music.asked(text, ["igor"]), text


@pytest.mark.parametrize("text", NON)
def test_corpus_non(text):
    assert not music.asked(text, ["igor"]), text


def test_normalisation_noms_formules_et_remplissage():
    assert music.asked("C’EST QUOI CETTE CHANSON, S’IL TE PLAÎT ?", ["igor"])
    assert music.asked("Dis-moi, Igor, qui chante en ce moment ?", ["igor"])
    assert music.asked("Mado c'est quoi cette musique à la radio", ["igor"])
    assert music.asked("Jarvis, c'est quoi ce morceau maintenant ?", ["jarvis"])
    assert music.asked("c'est quoi cette chanson là", ["igor"])
    assert music.asked("c'est quoi la musique qui passe en ce moment s'il vous plaît", ["igor"])
    # Ancrée : rien d'autre que du remplissage après.
    assert not music.asked("c'est quoi cette chanson de Noël", ["igor"])
    assert not music.asked("Igor éteins la lumière et dis-moi qui chante", ["igor"])
    assert not music.asked("", ["igor"])
    assert not music.asked("Igor", ["igor"])


class Watcher:
    def __init__(self, states):
        self.states = states

    def state(self, entity):
        return self.states.get(entity, (None, {}))[0]

    def attributes(self, entity):
        return self.states.get(entity, (None, {}))[1]


def test_from_players():
    w = Watcher({
        "media_player.salon": ("paused", {"media_title": "T0", "media_artist": "A0"}),
        "media_player.muet": ("playing", {"media_title": "T1", "media_artist": "A1", "is_volume_muted": True}),
        "media_player.sans_artiste": ("playing", {"media_title": "T2"}),
        "media_player.cuisine": ("playing", {"media_title": "Titre", "media_artist": "Artiste"}),
    })
    assert music.from_players(w, ["media_player.salon", "media_player.muet", "media_player.sans_artiste", "media_player.cuisine"]) == ("Titre", "Artiste")
    assert music.from_players(w, ["media_player.salon", "media_player.muet", "media_player.sans_artiste"]) is None
    assert music.from_players(w, []) is None
    assert music.from_players(None, ["media_player.cuisine"]) is None
    assert music.from_players(Watcher({"media_player.x": ("playing", {"media_title": "  ", "media_artist": "A"})}), ["media_player.x"]) is None


def test_phrase():
    assert music.phrase("Alors on danse", "Stromae") == "C'est Alors on danse, de Stromae."
    assert music.phrase("Let It Be (Remastered 2009)", "The Beatles") == "C'est Let It Be, de The Beatles."
    assert music.phrase("Song - Live at Wembley", "X") == "C'est Song, de X."
    assert music.phrase("Song (feat. Someone) [Radio Edit]", "X") == "C'est Song, de X."
    assert music.phrase("Song (Part 2)", "X") == "C'est Song (Part 2), de X."
    assert music.phrase("« Ti‮tre »", "A\nB") == "C'est Titre, de A B."
    assert music.phrase("t" * 300, "a" * 300) == f"C'est {'t' * 120}, de {'a' * 80}."
    assert music.phrase("Titre", "") == "C'est Titre."
    assert music.phrase("", "A") == "Je ne reconnais pas cette musique."


def frame(n=512, value=0.1):
    return np.full(n, value, dtype=np.float32)


def test_capture_exactement_n_echantillons_puis_desarmee():
    c = music.Capture()
    assert not c.feed(frame())  # pas armée : la trame suit son chemin
    c.arm(1.0)
    fed = 0
    while c.feed(frame()):
        fed += 1
    assert fed == 32  # 16 000 / 512 = 31,25 : 32 trames, la dernière coupée
    pcm = c.take(0.1)
    assert pcm is not None and pcm.shape == (16000,) and pcm.dtype == np.float32
    assert not c.feed(frame())  # désarmée


def test_capture_par_un_autre_fil():
    c = music.Capture()
    c.arm(0.5)

    def micro():
        for _ in range(40):
            c.feed(frame())
    t = threading.Thread(target=micro)
    t.start()
    pcm = c.take(5)
    t.join()
    assert pcm is not None and len(pcm) == 8000


def test_capture_delai_depasse():
    c = music.Capture()
    c.arm(1.0)
    c.feed(frame())
    assert c.take(0.05) is None
    assert not c.feed(frame())  # désarmée après le délai


def test_to_wav_relu_par_wave():
    pcm = np.linspace(-1.2, 1.2, 16000 * 10, dtype=np.float32)
    data = music.to_wav(pcm)
    assert len(data) == 320044
    with wave.open(io.BytesIO(data)) as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()) == (1, 2, 16000, 160000)
    assert data[:4] == b"RIFF" and data[8:12] == b"WAVE"


def test_niveau():
    assert music.level_db(np.zeros(1000, dtype=np.float32)) == float("-inf")
    assert -21 < music.level_db(np.full(1000, 0.1, dtype=np.float32)) < -19


class Reponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def test_identify(monkeypatch):
    vus = []

    def urlopen(request, timeout):
        vus.append((request, timeout))
        return Reponse(json.dumps({"ok": True, "phrase": "C'est T, de A."}).encode())
    monkeypatch.setattr(music.urllib.request, "urlopen", urlopen)
    wav = music.to_wav(np.zeros(16000, dtype=np.float32))
    assert music.identify("http://ha.example:8123/", "JETON-DU-BANC", wav) == "C'est T, de A."
    request, timeout = vus[0]
    assert request.full_url == "http://ha.example:8123/api/nives/musique" and timeout == 25
    assert request.get_header("Authorization") == "Bearer JETON-DU-BANC"
    body = json.loads(request.data)
    assert set(body) == {"v", "format", "audio"} and body["v"] == 1 and body["format"] == "wav"

    def refus(request, timeout):
        raise urllib.error.HTTPError(request.full_url, 429, "x", {}, io.BytesIO(json.dumps({"ok": False, "erreur": "limite", "phrase": "J'ai assez écouté pour aujourd'hui."}).encode()))
    monkeypatch.setattr(music.urllib.request, "urlopen", refus)
    assert music.identify("http://ha", "t", wav) == "J'ai assez écouté pour aujourd'hui."

    def coupe(request, timeout):
        raise urllib.error.URLError("refused")
    monkeypatch.setattr(music.urllib.request, "urlopen", coupe)
    assert music.identify("http://ha", "t", wav) == "Le service de reconnaissance ne répond pas."

    monkeypatch.setattr(music.urllib.request, "urlopen", lambda r, timeout: Reponse(b"<html>"))
    assert music.identify("http://ha", "t", wav) == "Le service de reconnaissance ne répond pas."


def test_config(tmp_path):
    p = tmp_path / "c.toml"
    p.write_text("", encoding="utf-8")
    s = load(p)
    assert (s.music, s.music_seconds, s.music_source) == (False, 10.0, "micro")
    p.write_text('[music]\nenabled = true\nseconds = 30\n', encoding="utf-8")
    s = load(p)
    assert (s.music, s.music_seconds) == (True, 12.0)
    p.write_text('[music]\nseconds = 2\n', encoding="utf-8")
    assert load(p).music_seconds == 6.0
    p.write_text('[music]\nsource = "speakers"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        load(p)

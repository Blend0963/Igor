"""Le chemin direct de l'oreille : le choix de route, la lecture de la réponse avec un faux serveur, le repli."""
import json
import subprocess
import threading
import urllib.error

import numpy as np
import pytest

from igor_ear import direct as d
from igor_ear.config import load
from igor_mur.client import Site
from igor_mur.signature import Cle

ID = "0123456789abcdef01234567"


class Rep:
    def __init__(self, corps=b"", statut=200):
        self.status, self._c = statut, corps

    def read(self, *a):
        return self._c

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FauxSite:
    """Un faux serveur : enregistre les demandes (adresse, corps JSON) et rend les réponses prévues par chemin."""

    def __init__(self, **par_chemin):
        self.par_chemin, self.demandes = par_chemin, []

    def __call__(self, requete, timeout=None, **kw):
        chemin = requete.full_url.split("igor.exemple.fr", 1)[1]
        self.demandes.append((chemin, requete.data, dict(requete.header_items())))
        r = self.par_chemin[chemin]
        if isinstance(r, int):
            raise urllib.error.HTTPError(requete.full_url, r, "x", {}, __import__("io").BytesIO(b"{}"))
        if isinstance(r, Exception):
            raise r
        return Rep(r if isinstance(r, bytes) else json.dumps(r).encode())


def site(faux):
    s = Site("igor.exemple.fr", ouvrir=faux)
    s.cle, s.device_id = Cle.creer(), ID
    return s


def test_la_route_par_defaut_est_home_assistant(tmp_path):
    c = tmp_path / "c.toml"
    c.write_text("")
    assert load(c).route == "home_assistant"
    c.write_text('[igor]\nroute = "direct"\nsite = "igor.exemple.fr"\ndevice_dir = "/x"\nplayer = ["mpv", "-"]\n')
    s = load(c)
    assert (s.route, s.igor_site, s.igor_dir, s.igor_player) == ("direct", "igor.exemple.fr", "/x", ["mpv", "-"])


def test_une_route_inconnue_ou_direct_sans_site_est_refuse(tmp_path):
    c = tmp_path / "c.toml"
    c.write_text('[igor]\nroute = "autre"\n')
    with pytest.raises(ValueError):
        load(c)
    c.write_text('[igor]\nroute = "direct"\n')
    with pytest.raises(ValueError):
        load(c)


def test_demander_envoie_le_texte_signe_et_lit_la_reponse():
    faux = FauxSite(**{"/site/app/igor/ask": {"answer": "Il est midi.", "actions": []}})
    reponse = d.Direct(site(faux), play=lambda a: None).ask("quelle heure est-il Igor")
    assert reponse == "Il est midi."
    chemin, corps, entetes = faux.demandes[0]
    assert json.loads(corps) == {"text": "quelle heure est-il Igor", "voix": True}
    assert {k.lower() for k in entetes} >= {"x-igor-device", "x-igor-signature", "x-igor-nonce", "x-igor-time"}


def test_dire_demande_la_voix_et_la_joue_ici():
    faux = FauxSite(**{"/site/app/igor/tts": b"ID3-mp3"})
    joue = []
    d.Direct(site(faux), play=joue.append).say("Il est midi.")
    assert joue == [b"ID3-mp3"]
    assert json.loads(faux.demandes[0][1]) == {"text": "Il est midi."}


@pytest.mark.parametrize("panne", [500, 502, 429, 403, urllib.error.URLError("pas de réseau")])
def test_un_echec_du_site_devient_direct_error(panne):
    faux = FauxSite(**{"/site/app/igor/ask": panne, "/site/app/igor/tts": panne})
    direct = d.Direct(site(faux), play=lambda a: None)
    with pytest.raises(d.DirectError):
        direct.ask("x")
    with pytest.raises(d.DirectError):
        direct.say("x")


def test_ecoute_est_signalee_sans_bloquer_et_son_echec_est_silencieuse():
    faux = FauxSite(**{"/site/app/igor/ecoute": 503})
    direct = d.Direct(site(faux), play=lambda a: None)
    direct.listening()
    for t in threading.enumerate():
        if t is not threading.current_thread() and t.daemon:
            t.join(2)
    assert faux.demandes and faux.demandes[0][0] == "/site/app/igor/ecoute"


def test_le_lecteur_recoit_le_son_et_un_echec_est_dit():
    vus = []

    def run(cmd, input=None, **kw):
        vus.append((cmd, input))
        return subprocess.CompletedProcess(cmd, 0, b"", b"")
    d.play_mp3(["lecteur", "-"], b"mp3", run=run)
    assert vus == [(["lecteur", "-"], b"mp3")]
    with pytest.raises(d.DirectError):
        d.play_mp3(["l"], b"x", run=lambda *a, **k: subprocess.CompletedProcess(a, 1, b"", b"boom"))


def test_site_from_lit_l_appairage_du_mur(tmp_path):
    Cle.creer().ecrire(tmp_path / "cle.pem")
    (tmp_path / "etat.json").write_text(json.dumps({"hote": "igor.exemple.fr", "deviceId": ID}))
    s = d.site_from("https://Igor.Exemple.fr/", str(tmp_path))
    assert (s.hote, s.device_id) == ("igor.exemple.fr", ID) and s.cle is not None


class Ecoute:
    def __init__(self, texte):
        self.text = texte


class DirectFaux:
    def __init__(self, reponse=None, panne=None):
        self.reponse, self.panne, self.demandes = reponse, panne, []

    def ask(self, texte):
        self.demandes.append(texte)
        if self.panne:
            raise d.DirectError(self.panne)
        return self.reponse


def test_act_direct_envoie_le_texte_dit_la_reponse_et_ne_passe_pas_par_home_assistant():
    dit, repli = [], []
    horloge = iter([0.0, 1.5])
    sortie = d.act_direct(DirectFaux("Il est midi."), np.zeros(10), lambda a: Ecoute(" quelle heure est-il Igor "), dit.append,
                          lambda a: repli.append(a), clock=lambda: next(horloge))
    assert (sortie.heard, sortie.speech, sortie.error, sortie.continue_conversation) == ("quelle heure est-il Igor", "Il est midi.", "", False)
    assert dit == ["Il est midi."] and repli == []


def test_act_direct_une_question_d_igor_ouvre_la_fenetre_de_suite():
    sortie = d.act_direct(DirectFaux("Quelle pièce ?"), np.zeros(1), lambda a: Ecoute("allume"), lambda t: None, lambda a: None)
    assert sortie.continue_conversation is True


@pytest.mark.parametrize("cas", ["panne", "rien_entendu", "transcription_en_panne"])
def test_act_direct_retombe_sur_home_assistant_pour_cette_phrase(cas, caplog):
    repli = []
    audio = np.zeros(5)
    dit = []
    faux = DirectFaux(panne="502" if cas == "panne" else None, reponse="x")
    if cas == "transcription_en_panne":
        def transcrire(a):
            raise RuntimeError("whisper")
    else:
        transcrire = lambda a: Ecoute("" if cas == "rien_entendu" else "allume")
    with caplog.at_level("WARNING", logger="igor-ear"):
        sortie = d.act_direct(faux, audio, transcrire, dit.append, lambda a: repli.append(a) or "sortie-ha")
    assert sortie == "sortie-ha" and repli == [audio] and dit == []
    assert "goes through Home Assistant" in caplog.text


def test_act_direct_une_voix_en_panne_ne_redemande_pas_a_igor():
    repli = []

    def muet(t):
        raise d.DirectError("tts 503")
    faux = DirectFaux("Fait.")
    sortie = d.act_direct(faux, np.zeros(1), lambda a: Ecoute("allume"), muet, lambda a: repli.append(a))
    assert faux.demandes == ["allume"] and repli == [] and sortie.error.startswith("voice:") and sortie.speech == "Fait."

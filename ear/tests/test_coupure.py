"""0.96.0 : couper la parole à Igor (igor_ear/coupure.py, et la pause du lecteur dans direct.py)."""
import threading

import numpy as np
import pytest

from igor_ear import coupure as c
from igor_ear import direct as d

FRAME = 512


def trame(v=0.0):
    return np.full(FRAME, v, dtype=np.float32)


# --- « Tais-toi » : la même liste que le cœur (llm/silence.ts) ---

@pytest.mark.parametrize("t", ["Tais-toi", "Igor, tais-toi !", "Écoute, tais-toi", "Chut", "Stop", "Ça suffit", "Laisse tomber",
                               "Dis Igor, tais-toi s'il te plaît", "Écoutez, stop", "Arrête de parler"])
def test_demande_de_silence(t):
    assert c.demande_de_silence(t)


@pytest.mark.parametrize("t", ["Stop le volet du salon", "Arrête", "Tais-toi et allume la cuisine", "Merci", "", "Arrête la musique"])
def test_pas_une_demande_de_silence(t):
    assert not c.demande_de_silence(t)


# --- 0.96.1 : pendant qu'Igor parle, plus tolérant (« arrête » seul, « tais-toi » mal transcrit) ---

@pytest.mark.parametrize("t", ["Arrête", "Arrête !", "Igor, arrête", "Arrêtez", "Arrête ça", "T'es toi", "Tait toi.",
                               "Taie-toi", "Tes toi", "Chute", "Stoppe", "Tais-toi", "Écoute, stop", "Arrête de parler"])
def test_silence_pendant_qu_il_parle(t):
    assert c.silence_en_parole(t)


@pytest.mark.parametrize("t", ["Stop le volet du salon", "Arrête la musique", "Allume la cuisine", "Merci", "Oui", "",
                               "Et toi", "Bonne nuit", "Laisse-moi", "Tant pis", "Ferme le volet", "Quelle heure est-il",
                               "Tais-toi et allume la cuisine"])
def test_pas_un_silence_pendant_qu_il_parle(t):
    assert not c.silence_en_parole(t)


def test_arrete_fait_taire_igor_quand_il_parle():
    assert trancher("Arrête", juge=lambda t: False) == (c.TAIRE, "silence")
    assert trancher("T'es toi") == (c.TAIRE, "silence")


# --- trancher : ce que l'on fait de la phrase entendue pendant qu'Igor parle ---

def trancher(texte, sa_voix=False, nomme=False, juge=None, ressemble=False):
    return c.trancher(texte, sa_voix=lambda t: sa_voix, nomme=lambda t: nomme, juge=juge, ressemble=lambda t: ressemble)


def test_rien_entendu_igor_reprend():
    assert trancher("  ") == (c.REPRENDRE, "vide")


def test_tais_toi_igor_se_tait_meme_sur_sa_propre_voix():
    assert trancher("Écoute, tais-toi", sa_voix=True) == (c.TAIRE, "silence")


def test_sa_propre_voix_igor_reprend():
    assert trancher("il fait beau", sa_voix=True, nomme=True, ressemble=True) == (c.REPRENDRE, "sa_voix")


def test_le_nom_fait_une_nouvelle_demande():
    assert trancher("Igor quelle heure est-il", nomme=True) == (c.DEMANDE, "nom")


def test_le_juge_decide_sans_le_nom():
    assert trancher("allume la cuisine", juge=lambda t: True) == (c.DEMANDE, "juge")
    assert trancher("passe-moi le sel", juge=lambda t: False, ressemble=True) == (c.REPRENDRE, "pas_pour_igor")


def test_sans_juge_ou_juge_muet_une_demande_qui_en_a_l_air():
    assert trancher("allume la cuisine", ressemble=True) == (c.DEMANDE, "demande")
    assert trancher("allume la cuisine", juge=lambda t: None, ressemble=True) == (c.DEMANDE, "demande")
    assert trancher("ah oui le chat", ressemble=False) == (c.REPRENDRE, "pas_pour_igor")


# --- le guet : la voix pendant qu'Igor parle met en pause, puis la phrase est prise jusqu'au silence ---

def guet(**kw):
    vu = {"pause": 0, "pris": []}
    g = c.Guet(lambda: vu.__setitem__("pause", vu["pause"] + 1), vu["pris"].append, **kw)
    return g, vu


def test_un_bruit_bref_ne_met_pas_en_pause():
    g, vu = guet()
    for p in [0.9] * 5 + [0.0] * 30:
        g.feed(trame(), p)
    assert vu["pause"] == 0 and vu["pris"] == []


def test_une_voix_de_3_dixiemes_met_en_pause_puis_la_phrase_est_prise_au_silence():
    g, vu = guet()
    for _ in range(20):
        g.feed(trame(0.01), 0.0)  # avant la voix : gardé (le début du mot)
    for _ in range(10):
        g.feed(trame(0.5), 0.9)
    assert vu["pause"] == 1 and vu["pris"] == []
    for _ in range(30):
        g.feed(trame(0.5), 0.9)
    for _ in range(22):
        g.feed(trame(), 0.0)
    assert len(vu["pris"]) == 1
    audio = vu["pris"][0]
    assert audio.dtype == np.float32 and len(audio) >= 40 * FRAME
    # Prise faite : plus rien n'est pris jusqu'à la décision.
    for _ in range(40):
        g.feed(trame(0.5), 0.9)
    assert vu["pause"] == 1 and len(vu["pris"]) == 1
    g.libre()
    for _ in range(10):
        g.feed(trame(0.5), 0.9)
    assert vu["pause"] == 2


def test_une_phrase_trop_longue_est_prise_a_sa_borne():
    g, vu = guet(max_s=1.0)
    for _ in range(80):
        g.feed(trame(0.5), 0.9)
    assert len(vu["pris"]) == 1 and len(vu["pris"][0]) <= int(1.0 * 16000) + 30 * FRAME


# --- la coupure : ce qui est fait de la décision ---

class Lecteur:
    def __init__(self):
        self.trace = []

    def reprendre(self):
        self.trace.append("reprendre")

    def couper(self):
        self.trace.append("couper")


def coupure(verdict=None, transcrire=lambda a: "x", **kw):
    lecteur, vu = Lecteur(), []
    k = c.Coupure(lecteur, transcrire, verdict or (lambda t: (c.REPRENDRE, "pas_pour_igor")),
                  taire=lambda: vu.append("taire"), redemander=lambda a: vu.append("redemander"), **kw)
    return k, lecteur, vu


def test_tais_toi_coupe_et_previent_le_mur():
    k, lecteur, vu = coupure(lambda t: (c.TAIRE, "silence"))
    k.trancher(np.zeros(100, dtype=np.float32))
    assert lecteur.trace == ["couper"] and vu == ["taire"]


def test_une_nouvelle_demande_coupe_et_part_comme_une_phrase_pour_igor():
    k, lecteur, vu = coupure(lambda t: (c.DEMANDE, "nom"))
    k.trancher(np.zeros(100, dtype=np.float32))
    assert lecteur.trace == ["couper"] and vu == ["redemander"]


def test_une_phrase_pour_quelqu_un_d_autre_laisse_reprendre():
    k, lecteur, vu = coupure()
    k.trancher(np.zeros(100, dtype=np.float32))
    assert lecteur.trace == ["reprendre"] and vu == [] and k.active


def test_une_transcription_en_panne_laisse_reprendre():
    def panne(a):
        raise RuntimeError("whisper")
    k, lecteur, vu = coupure(transcrire=panne)
    k.trancher(np.zeros(100, dtype=np.float32))
    assert lecteur.trace == ["reprendre"] and vu == []


def test_deux_fausses_alertes_eteignent_la_coupure_pour_cette_reponse():
    """Sa propre voix entendue deux fois (l'écho passe) : la réponse finit sans plus de pause, la suivante réessaie."""
    k, lecteur, _ = coupure(lambda t: (c.REPRENDRE, "sa_voix"))
    k.trancher(np.zeros(10, dtype=np.float32))
    assert k.active
    k.trancher(np.zeros(10, dtype=np.float32))
    assert not k.active and lecteur.trace == ["reprendre", "reprendre"]
    k.nouvelle_reponse()
    assert k.active


# --- le lecteur de la route directe : pause, reprise, coupure ---

class FauxSite:
    phrase_max = None

    def voix(self, t):
        return t.encode()


def test_une_pause_retient_la_phrase_suivante_jusqu_a_la_reprise():
    joues = []
    direct = d.Direct(FauxSite(), play=joues.append)
    direct.pause()
    t = threading.Thread(target=direct.say, args=("Deux.",))
    t.start()
    t.join(0.2)
    assert t.is_alive() and joues == []
    direct.reprendre()
    t.join(2)
    assert joues == [b"Deux."]


def test_couper_saute_le_reste_de_la_reponse_jusqu_a_la_suivante():
    joues = []
    direct = d.Direct(FauxSite(), play=joues.append)
    direct.pause()
    direct.couper()
    direct.say("Trois.")
    direct.prepare("Quatre.")
    assert joues == [] and direct._prets == {}
    direct.nouvelle_reponse()
    direct.say("Cinq.")
    assert joues == [b"Cinq."]


class Proc:
    """Un faux lecteur : `communicate` attend qu'on le termine, les signaux sont notés."""

    def __init__(self):
        self.signaux, self.returncode, self.fini = [], None, threading.Event()

    def communicate(self, input=None, timeout=None):
        self.fini.wait(timeout)
        return b"", b""

    def send_signal(self, s):
        self.signaux.append(s)

    def terminate(self):
        self.signaux.append("terminate")
        self.returncode = -15
        self.fini.set()

    def poll(self):
        return self.returncode

    def kill(self):
        self.terminate()


def test_le_vrai_lecteur_est_suspendu_puis_repris_puis_coupe_sans_erreur():
    import signal
    proc = Proc()
    direct = d.Direct(FauxSite(), player=["lecteur", "-"], popen=lambda *a, **k: proc, volume=lambda: 100)
    t = threading.Thread(target=direct.say, args=("Un.",))
    t.start()
    for _ in range(100):
        if direct._proc is not None:
            break
        threading.Event().wait(0.01)
    direct.pause()
    direct.reprendre()
    direct.couper()
    t.join(2)
    assert not t.is_alive()
    assert proc.signaux == [signal.SIGSTOP, signal.SIGCONT, signal.SIGCONT, "terminate"]


@pytest.mark.parametrize("entendu, attendu", [("Igor, tais-toi", ["Un."]), ("passe-moi le sel", ["Un.", "Deux."])])
def test_d_un_bout_a_l_autre(entendu, attendu):
    """Igor dit deux phrases ; quelqu'un parle pendant la première : il se met en pause, la phrase est prise, puis
    « tais-toi » coupe la seconde, une phrase pour quelqu'un d'autre la laisse dire."""
    joues, mur = [], []
    debut_un = threading.Event()

    def jouer(audio):
        joues.append(audio.decode())
        debut_un.set()

    direct = d.Direct(FauxSite(), play=jouer)
    k = c.Coupure(direct, lambda a: entendu,
                  lambda t: c.trancher(t, sa_voix=lambda x: False, nomme=lambda x: False, juge=None, ressemble=lambda x: False),
                  taire=lambda: mur.append("taire"), redemander=lambda a: mur.append("redemander"))
    direct.say("Un.")
    for _ in range(12):
        k.guet.feed(trame(0.5), 0.9)          # la voix : pause
    t = threading.Thread(target=direct.say, args=("Deux.",))
    t.start()
    for _ in range(25):
        k.guet.feed(trame(), 0.0)             # le silence : la phrase est prise, la décision part en fond
    t.join(3)
    assert not t.is_alive()
    assert joues == attendu
    assert mur == (["taire"] if attendu == ["Un."] else [])


def test_arrete_dans_sa_propre_voix_ne_le_fait_pas_taire():
    # Relecture 0.96.1 : la forme tolérante passe après l'écho de sa voix.
    assert trancher("arrête", sa_voix=True) == (c.REPRENDRE, "sa_voix")
    assert trancher("t'es toi", sa_voix=True) == (c.REPRENDRE, "sa_voix")


# --- lot « la maison qui écoute » : les mots d'arrêt seuls, quand « Couper la parole » est éteint ---

class LecteurPause(Lecteur):
    def pause(self):
        self.trace.append("pause")


def test_coupure_eteinte_le_guet_ne_met_pas_igor_en_pause():
    lecteur = LecteurPause()
    k = c.Coupure(lecteur, lambda a: "x", lambda t: (c.DEMANDE, "nom"), taire=lambda: None, redemander=lambda a: None,
                  complet=lambda: False, arret_seul=lambda t: (c.REPRENDRE, "pas_pour_igor"))
    for _ in range(15):
        k.guet.feed(trame(0.5), 0.9)
    assert "pause" not in lecteur.trace


def test_coupure_eteinte_seul_un_mot_d_arret_fait_taire():
    vu = []
    lecteur = LecteurPause()
    k = c.Coupure(lecteur, lambda a: "Igor, éteins la cuisine", lambda t: (c.DEMANDE, "nom"),
                  taire=lambda: vu.append("taire"), redemander=lambda a: vu.append("redemander"),
                  complet=lambda: False, arret_seul=lambda t: c.trancher_arret(t, sa_voix=lambda x: False))
    assert k.trancher(np.zeros(10, dtype=np.float32)) == c.REPRENDRE and vu == []
    k.transcrire = lambda a: "Merci."
    assert k.trancher(np.zeros(10, dtype=np.float32)) == c.TAIRE and vu == ["taire"] and "couper" in lecteur.trace


def test_coupure_allumee_le_guet_met_en_pause_comme_avant():
    lecteur = LecteurPause()
    k = c.Coupure(lecteur, lambda a: "x", lambda t: (c.REPRENDRE, "x"), taire=lambda: None, redemander=lambda a: None,
                  complet=lambda: True)
    for _ in range(15):
        k.guet.feed(trame(0.5), 0.9)
    assert lecteur.trace == ["pause"]

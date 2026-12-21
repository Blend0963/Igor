"""Lot « la maison qui écoute » côté écoute : mots d'arrêt dans les fenêtres (O2), ordre `arreter` (O1), mode invité
(O1), note du locuteur (O4) et ordres sans le nom derrière leur réglage (O5)."""
import time
from concurrent.futures import Future, ThreadPoolExecutor

from igor_ear.addressing import Addressing
from igor_ear.listener import Listener, Outcome
from igor_ear.stt import Transcript
from test_listener import Clock, audio


def make(texts, question=True, during=None, **kw):
    clock = Clock()
    heard = iter(texts)
    sent, stops, vu, extras = [], [], [], []
    box = {}

    def stt(a):
        return Transcript(next(heard), 0.3, 0.1, -0.2)

    def do(a, conversation):
        sent.append(conversation)
        extras.append(dict(box["l"].extra_requete))
        if during:
            during.pop(0)(box["l"])
        return Outcome(heard="", speech="Lequel ?" if question else "C'est fait.", conversation_id="c1",
                       continue_conversation=question)

    listener = Listener(stt, Addressing(), do, clock=clock, on_heard=lambda on, s: vu.append((on, s)),
                        on_stop=lambda: stops.append("stop"), **kw)
    box["l"] = listener
    return listener, clock, sent, stops, vu, extras


def fait(valeur):
    f = Future()
    f.set_result(valeur)
    return f


# --- O2 : les mots d'arrêt sans le nom ---------------------------------------

def test_stop_dans_la_fenetre_de_relance_arrete_sans_rien_envoyer():
    listener, clock, sent, stops, vu, _ = make(["Igor, ferme les volets", "stop", "oui le salon"])
    listener.handle(audio())
    clock.t = 2
    e = listener.handle(audio())
    assert e["reason"] == "stop_word" and not e["accepted"] and len(sent) == 1 and stops == ["stop"]
    assert vu[-1] == (False, None)
    clock.t = 3
    assert not listener.handle(audio())["accepted"]  # la fenêtre est fermée


def test_c_est_bon_en_discussion_la_termine():
    listener, clock, sent, stops, _, _ = make(["c'est bon"])
    listener.start_discussion()
    e = listener.handle(audio())
    assert e["reason"] == "stop_word" and sent == [] and stops == ["stop"]
    assert listener.etat_discussion() == (False, 0.0, "voix")


def test_merci_en_discussion_reste_une_phrase_pour_igor():
    listener, _, sent, stops, _, _ = make(["merci beaucoup"])
    listener.start_discussion()
    assert listener.handle(audio())["reason"] == "discussion" and stops == []


def test_stop_hors_de_toute_fenetre_ne_fait_rien():
    listener, _, sent, stops, _, _ = make(["stop"])
    assert listener.handle(audio())["reason"] == "not_addressed" and stops == []


def test_stop_juste_apres_une_reponse_qui_n_est_pas_une_question():
    listener, clock, sent, stops, _, _ = make(["Igor, allume la cuisine", "ça suffit"], question=False)
    listener.handle(audio())
    clock.t = 4
    assert listener.handle(audio())["reason"] == "stop_word" and stops == ["stop"]


# --- O1 : l'ordre `arreter` --------------------------------------------------------

def test_arreter_ferme_relance_et_discussion():
    listener, clock, sent, _, vu, _ = make(["Igor, ferme les volets", "oui le salon"])
    listener.handle(audio())
    listener.start_discussion()
    listener.arreter("mur")
    assert vu[-1] == (False, None) and listener.etat_discussion() == (False, 0.0, "mur")
    clock.t = 2
    assert not listener.handle(audio())["accepted"]


def test_arreter_pendant_le_tour_n_ouvre_pas_la_relance_apres():
    listener, clock, sent, _, _, _ = make(["Igor, ferme les volets", "oui le salon"],
                                          during=[lambda l: l.arreter("mur")])
    e = listener.handle(audio())
    assert e.get("arrete") is True
    clock.t = 2
    assert not listener.handle(audio())["accepted"] and len(sent) == 1


# --- O1 : le mode invité ---------------------------------------------------------------

def test_en_mode_invite_le_nom_est_obligatoire_partout():
    invite = [False]
    listener, clock, sent, _, _, _ = make(["Igor, ferme les volets", "oui le salon", "et la cuisine Igor"],
                                          nom_obligatoire=lambda: invite[0])
    listener.handle(audio())
    invite[0] = True
    clock.t = 2
    assert not listener.handle(audio())["accepted"]          # la relance ne prend plus rien sans le nom
    assert listener.handle(audio())["reason"] == "name"      # avec le nom, oui


def test_en_mode_invite_pas_de_discussion_sans_le_nom():
    listener, _, sent, _, _, _ = make(["tu connais une recette"], nom_obligatoire=lambda: True)
    listener.start_discussion()
    assert not listener.handle(audio())["accepted"] and sent == []


def test_en_mode_invite_le_juge_n_est_pas_consulte():
    appels = []
    listener, _, sent, _, _, _ = make(["allume la lumière du salon"], nom_obligatoire=lambda: True,
                                      judge=lambda c, t: appels.append(t) or True, judge_acts=True)
    assert not listener.handle(audio())["accepted"] and appels == []


# --- O4 : la note du locuteur ------------------------------------------------------------

def test_la_note_part_avec_la_demande_et_au_journal():
    listener, _, sent, _, _, extras = make(["Igor, allume la cuisine"], empreinte=lambda a: fait(0.5234))
    e = listener.handle(audio())
    assert e["locuteur"] == 0.52
    assert extras[0] == {"locuteur": {"score": 0.5234, "modele": "resnet34"}}


def test_sans_empreinte_rien_ne_change():
    listener, _, sent, _, _, extras = make(["Igor, allume la cuisine"])
    e = listener.handle(audio())
    assert "locuteur" not in e and extras[0] == {}


def test_empreinte_sans_voix_apprise_rien_ne_part():
    listener, _, sent, _, _, extras = make(["Igor, allume la cuisine"], empreinte=lambda a: None)
    assert "locuteur" not in listener.handle(audio()) and extras[0] == {}


def test_une_note_lente_ne_retient_pas_la_demande():
    lent = ThreadPoolExecutor(1)
    listener, _, sent, _, _, extras = make(["Igor, allume la cuisine"],
                                           empreinte=lambda a: lent.submit(time.sleep, 2))
    debut = time.monotonic()
    e = listener.handle(audio())
    assert time.monotonic() - debut < 0.5 and e["sent"] and extras[0] == {}


def test_une_note_en_panne_ne_casse_rien():
    def panne(a):
        f = Future()
        f.set_exception(RuntimeError("onnx"))
        return f
    listener, _, sent, _, _, extras = make(["Igor, allume la cuisine"], empreinte=panne)
    assert listener.handle(audio())["sent"] and extras[0] == {}


# --- O5 : les ordres sans le nom -----------------------------------------------------------

def juge_oui(context, text):
    return True


def test_ordre_sans_le_nom_avec_la_voix_reconnue():
    listener, _, sent, _, _, extras = make(["allume la lumière du salon"], judge=juge_oui, judge_acts=False,
                                           empreinte=lambda a: fait(0.56), ordres_sans_nom=lambda: True)
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "sans_nom" and e["sent"]
    assert extras[0] == {"locuteur": {"score": 0.56, "modele": "resnet34"}, "sans_nom": True}


def test_ordre_sans_le_nom_voix_trop_incertaine():
    appels = []
    listener, _, sent, _, _, _ = make(["allume la lumière du salon"], judge=lambda c, t: appels.append(t) or True,
                                      empreinte=lambda a: fait(0.45), ordres_sans_nom=lambda: True)
    e = listener.handle(audio())
    assert not e["accepted"] and e["reason"] == "voix_non_reconnue" and sent == [] and appels == []


def test_ordre_sans_le_nom_sans_empreinte_jamais():
    listener, _, sent, _, _, _ = make(["allume la lumière du salon"], judge=juge_oui, judge_acts=True,
                                      ordres_sans_nom=lambda: True)
    assert listener.handle(audio())["reason"] == "voix_non_reconnue" and sent == []


def test_ordre_sans_le_nom_le_juge_dit_non():
    listener, _, sent, _, _, _ = make(["allume la lumière du salon"], judge=lambda c, t: False,
                                      empreinte=lambda a: fait(0.7), ordres_sans_nom=lambda: True)
    assert listener.handle(audio())["reason"] == "judged_not_for_igor" and sent == []


def test_le_seuil_se_regle():
    listener, _, sent, _, _, _ = make(["allume la lumière du salon"], judge=juge_oui, seuil_ordres=0.4,
                                      empreinte=lambda a: fait(0.45), ordres_sans_nom=lambda: True)
    assert listener.handle(audio())["reason"] == "sans_nom"


def test_reglage_eteint_le_juge_fait_comme_avant():
    listener, _, sent, _, _, extras = make(["allume la lumière du salon"], judge=juge_oui, judge_acts=False,
                                           empreinte=lambda a: fait(0.9))
    assert listener.handle(audio())["reason"] == "smart_would_act" and sent == []


def test_en_mode_invite_aucun_ordre_sans_le_nom():
    listener, _, sent, _, _, _ = make(["allume la lumière du salon"], judge=juge_oui, nom_obligatoire=lambda: True,
                                      empreinte=lambda a: fait(0.9), ordres_sans_nom=lambda: True)
    assert not listener.handle(audio())["accepted"] and sent == []


def test_arreter_pendant_la_transcription_abandonne_la_phrase():
    """L'ordre `arreter` arrive pendant que Whisper transcrit : la phrase en cours ne part pas."""
    box = {}

    def stt(a):
        box["l"].arreter("mur")
        return Transcript("Igor, allume la cuisine", 0.3, 0.1, -0.2)

    sent = []
    listener = Listener(stt, Addressing(), lambda a, c: sent.append(c) or Outcome(), clock=Clock())
    box["l"] = listener
    e = listener.handle(audio())
    assert e["reason"] == "arrete" and not e["accepted"] and sent == []


def test_mots_d_arret_eteints_stop_part_comme_avant():
    """[igor] mots_arret = false : pas de `on_stop`, « stop » dans la relance part au cœur comme avant."""
    clock = Clock()
    heard = iter(["Igor, ferme les volets", "stop"])
    sent = []
    listener = Listener(lambda a: Transcript(next(heard), 0.3, 0.1, -0.2), Addressing(),
                        lambda a, c: sent.append(c) or Outcome(speech="Lequel ?", continue_conversation=True,
                                                               conversation_id="c1"), clock=clock)
    listener.handle(audio())
    clock.t = 2
    assert listener.handle(audio())["reason"] == "followup" and len(sent) == 2

"""Le mode discussion (17 décembre 2026) : plus besoin du nom, « merci » le termine."""
from igor_ear.listener import DISCUSSION_SECONDES, Listener, Outcome, debut_discussion, fin_discussion
from igor_ear.addressing import Addressing
from igor_ear.stt import Transcript
from test_listener import Clock, audio


def make(texts):
    clock = Clock()
    heard = iter(texts)
    sent = []
    vu = []

    def stt(a):
        return Transcript(next(heard), 0.3, 0.1, -0.2)

    def do(a, conversation):
        sent.append(conversation)
        return Outcome(heard="", speech="Bien sûr.", conversation_id="c1", continue_conversation=False)

    listener = Listener(stt, Addressing(), do, clock=clock, on_heard=lambda on, s: vu.append((on, s)))
    return listener, clock, sent, vu


def test_les_phrases_qui_ouvrent_et_ferment():
    assert debut_discussion("Igor, on discute un peu ?")
    assert debut_discussion("Igor passe en mode discussion")
    assert not debut_discussion("Igor, allume le salon")
    assert fin_discussion("Merci Igor")
    assert fin_discussion("merci beaucoup")
    assert fin_discussion("c'est tout")
    assert not fin_discussion("merci de baisser les volets et la lumière du salon")


def test_a_la_voix_puis_sans_le_nom_dans_la_meme_conversation():
    listener, clock, sent, _ = make(["Igor, on discute ?", "tu connais une bonne recette de soupe", "et sans poireaux"])
    assert listener.handle(audio())["sent"]
    clock.t = 20
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "discussion" and sent[1] == "c1"
    clock.t = 60
    assert listener.handle(audio())["accepted"]


def test_merci_termine_sans_rien_envoyer():
    listener, clock, sent, _ = make(["Igor, mode discussion", "merci Igor", "et la cuisine"])
    listener.handle(audio())
    clock.t = 5
    e = listener.handle(audio())
    assert e["reason"] == "discussion_end" and not e["accepted"]
    assert len(sent) == 1
    clock.t = 8
    assert not listener.handle(audio())["accepted"]


def test_le_silence_la_termine():
    listener, clock, sent, _ = make(["Igor, discutons", "et sinon"])
    listener.handle(audio())
    clock.t = DISCUSSION_SECONDES + 10
    assert not listener.handle(audio())["accepted"]


def test_le_bouton_du_mur_l_ouvre():
    listener, clock, sent, vu = make(["quel temps fera-t-il demain"])
    listener.start_discussion()
    assert vu[-1] == (True, DISCUSSION_SECONDES)
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "discussion"

"""Le mode discussion, naturel (21 décembre 2026, croquis 160) : plus de mots-clés. Igor (l'outil `mode_discussion`
du cœur) ou le mur l'ouvrent et le ferment ; deux minutes de silence le terminent. Et, juste après une réponse
d'Igor, le juge décide si une phrase dite sans le nom lui répond."""
from igor_ear.listener import DISCUSSION_SECONDES, SUITE_SECONDES, Listener, Outcome
from igor_ear.addressing import Addressing
from igor_ear.stt import Transcript
from test_listener import Clock, audio


def make(texts, during=None, judge=None, speech="Bien sûr."):
    clock = Clock()
    heard = iter(texts)
    sent = []
    vu = []
    box = {}

    def stt(a):
        return Transcript(next(heard), 0.3, 0.1, -0.2)

    def do(a, conversation):
        sent.append(conversation)
        if during:
            during.pop(0)(box["l"])
        return Outcome(heard="", speech=speech, conversation_id="c1", continue_conversation=False)

    listener = Listener(stt, Addressing(), do, clock=clock, on_heard=lambda on, s: vu.append((on, s)),
                        judge=judge, judge_acts=True)
    box["l"] = listener
    return listener, clock, sent, vu


def test_plus_de_mots_cles():
    listener, clock, sent, _ = make(["Igor, on discute ?", "tu connais une bonne recette de soupe"])
    assert listener.handle(audio())["sent"]
    clock.t = 30
    assert not listener.handle(audio())["accepted"]
    assert listener.etat_discussion() == (False, 0.0, None)


def test_merci_ne_coupe_plus_rien():
    listener, clock, sent, _ = make(["merci beaucoup"])
    listener.start_discussion()
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "discussion" and len(sent) == 1


def test_ouverte_par_le_coeur_puis_sans_le_nom_dans_la_meme_conversation():
    listener, clock, sent, vu = make(["tu connais une bonne recette de soupe", "et sans poireaux"])
    listener.start_discussion()
    assert vu[-1] == (True, DISCUSSION_SECONDES)
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "discussion"
    clock.t = 60
    assert listener.handle(audio())["accepted"] and sent == [None, "c1"]


def test_ouverte_pendant_le_tour_par_l_outil_d_igor():
    ouvrir = [lambda l: l.start_discussion()]
    listener, clock, sent, _ = make(["Igor, j'ai envie de papoter", "raconte-moi ta journée"], during=ouvrir)
    assert listener.handle(audio())["sent"]
    clock.t = 40
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "discussion" and sent[1] == "c1"


def test_fermee_pendant_le_tour_par_l_outil_d_igor():
    fermer = [lambda l: l.stop_discussion("voix")]
    listener, clock, sent, _ = make(["bon je vais me coucher", "et demain matin"], during=fermer)
    listener.start_discussion()
    assert listener.handle(audio())["accepted"]
    assert listener.etat_discussion() == (False, 0.0, "voix")
    clock.t = 30
    assert not listener.handle(audio())["accepted"]


def test_le_silence_la_termine_et_le_dit():
    listener, clock, sent, _ = make(["et sinon"])
    listener.start_discussion()
    actif, reste, _ = listener.etat_discussion()
    assert actif and reste == DISCUSSION_SECONDES
    clock.t = DISCUSSION_SECONDES + 10
    assert listener.etat_discussion() == (False, 0.0, "silence")
    assert not listener.handle(audio())["accepted"]


def test_chaque_reponse_relance_les_deux_minutes():
    listener, clock, sent, _ = make(["une question", "une autre"])
    listener.start_discussion()
    clock.t = 100
    listener.handle(audio())
    assert listener.etat_discussion()[1] == DISCUSSION_SECONDES
    clock.t = 210
    assert listener.handle(audio())["accepted"]


# --- une phrase qui répond à Igor, comprise sans le nom ---------------------------------------------
def juge(verdict):
    vus = []

    def j(context, text, igor=None):
        vus.append((text, igor))
        return verdict
    return j, vus


def test_une_reponse_a_igor_est_jugee_avec_ce_qu_il_vient_de_dire():
    j, vus = juge(True)
    listener, clock, sent, _ = make(["Igor, combien coûte un aller pour Lyon", "c'est un peu cher"], judge=j,
                                    speech="Environ 80 euros en TGV.")
    listener.handle(audio())
    clock.t = SUITE_SECONDES - 2
    e = listener.handle(audio())
    assert e["accepted"] and e["reason"] == "suite" and sent == [None, "c1"]
    assert vus == [("c'est un peu cher", "Environ 80 euros en TGV.")]


def test_apres_la_fenetre_la_phrase_n_est_pas_une_suite():
    j, vus = juge(True)
    listener, clock, sent, _ = make(["Igor, combien coûte un aller pour Lyon", "c'est un peu cher"], judge=j)
    listener.handle(audio())
    clock.t = SUITE_SECONDES + 5
    e = listener.handle(audio())
    assert not e["accepted"] and vus == []          # « c'est un peu cher » n'est pas une demande : jamais jugée


def test_le_juge_dit_non():
    j, _ = juge(False)
    listener, clock, sent, _ = make(["Igor, quelle heure est-il", "tu viens manger Lucie"], judge=j)
    listener.handle(audio())
    clock.t = 3
    e = listener.handle(audio())
    assert not e["accepted"] and e["reason"] == "judged_not_for_igor" and len(sent) == 1


def test_sans_juge_rien_ne_change():
    listener, clock, sent, _ = make(["Igor, quelle heure est-il", "c'est un peu tard"])
    listener.handle(audio())
    clock.t = 3
    assert not listener.handle(audio())["accepted"]


def test_une_discussion_ouverte_bien_plus_tard_repart_d_une_conversation_neuve():
    listener, clock, sent, _ = make(["Igor, quelle heure est-il ?", "parlons cuisine"])
    assert listener.handle(audio())["sent"]
    clock.t = 3600
    listener.start_discussion()
    assert listener.handle(audio())["accepted"]
    assert sent == [None, None]


def test_une_discussion_ouverte_juste_apres_une_reponse_garde_la_conversation():
    listener, clock, sent, _ = make(["Igor, quelle heure est-il ?", "parlons cuisine"])
    assert listener.handle(audio())["sent"]
    clock.t += 5
    listener.start_discussion()
    assert listener.handle(audio())["accepted"]
    assert sent == [None, "c1"]


def test_en_discussion_se_lit_sans_rien_changer():
    listener, *_ = make([])
    assert listener.en_discussion() is False
    listener.start_discussion()
    assert listener.en_discussion() is True
    assert listener.en_discussion() is True
    listener.stop_discussion()
    assert listener.en_discussion() is False

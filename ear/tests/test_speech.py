import threading

from igor_ear.speech import Sentences, Speaker


def test_sentences_wait_for_a_whole_sentence():
    s = Sentences(min_chars=25)
    assert s.push("Je vais très bien, merci") == []
    assert s.push(". Et vous, comment allez-") == ["Je vais très bien, merci."]
    assert s.push("vous ce soir ?") == []
    assert s.rest() == "Et vous, comment allez-vous ce soir ?"
    assert s.rest() == ""


def test_a_short_sentence_waits_for_the_next_and_numbers_do_not_cut():
    s = Sentences(min_chars=25)
    assert s.push("Bien. Il fait 21.5 degrés dans le salon. ") == ["Bien. Il fait 21.5 degrés dans le salon."]
    assert s.push("« Oui ! » Et après ") == []


class Voice:
    def __init__(self):
        self.calls, self.lock = [], threading.Lock()

    def clock(self):
        return 0.0

    def say(self, speak):
        self.calls.append("open")
        speak()
        self.calls.append("close")

    def between(self, began):
        self.calls.append("heard")


def test_speaker_says_in_order_inside_one_say():
    voice, said = Voice(), []
    speaker = Speaker(said.append, voice)
    assert not speaker.started
    speaker.add("Première phrase.")
    speaker.add("  ")
    speaker.add("Deuxième phrase.")
    speaker.finish()
    assert said == ["Première phrase.", "Deuxième phrase."]
    assert voice.calls == ["open", "heard", "heard", "close"]


def test_a_failed_sentence_is_noted_and_the_next_still_said():
    voice, said = Voice(), []

    def say_one(s):
        if s.startswith("Mauvaise"):
            raise RuntimeError("HTTP 500")
        said.append(s)

    speaker = Speaker(say_one, voice)
    speaker.add("Mauvaise phrase.")
    speaker.add("Bonne phrase.")
    speaker.finish()
    assert said == ["Bonne phrase."] and speaker.errors == ["HTTP 500"]


def test_finish_without_sentences_does_nothing():
    Speaker(lambda s: None, Voice()).finish()


# --- 0.96.0 : la diction d'une réponse qui arrive en flux ---
from igor_ear.speech import Diction


def test_diction_dit_les_phrases_pendant_l_ecriture_puis_la_fin():
    voice, said, whole = Voice(), [], []
    d = Diction(Speaker(said.append, voice), whole.append)
    d.push("Il fait vingt-et-un degrés au salon. ")
    d.push("Et il pleuvra ce soir")
    assert d.started
    assert d.finish("Il fait vingt-et-un degrés au salon. Et il pleuvra ce soir vers 20 h.") == []
    assert said == ["Il fait vingt-et-un degrés au salon.", "Et il pleuvra ce soir vers 20 h."] and whole == []


def test_diction_une_reponse_courte_est_dite_d_un_bloc_a_la_fin():
    voice, said, whole = Voice(), [], []
    d = Diction(Speaker(said.append, voice), whole.append)
    d.push("Fait.")
    assert not d.started
    d.finish("Fait.")
    assert said == [] and whole == ["Fait."]


def test_diction_s_arrete_a_la_borne_de_la_phrase():
    voice, said = Voice(), []
    d = Diction(Speaker(said.append, voice), lambda t: None, limite=60)
    d.push("Voici la première phrase assez longue du tour. ")
    d.push("Voici la deuxième phrase, qui dépasserait la borne. ")
    d.finish("x")
    assert said == ["Voici la première phrase assez longue du tour."]


def test_le_speaker_prepare_chaque_phrase_des_qu_elle_arrive():
    voice, said, prets = Voice(), [], []
    speaker = Speaker(said.append, voice, prepare=prets.append)
    speaker.add("Une.")
    speaker.add("Deux.")
    speaker.finish()
    assert prets == ["Une.", "Deux."] and said == ["Une.", "Deux."]


# --- 23 décembre 2026 : « il ne dit pas la phrase d'après, ou il met beaucoup de temps » ---
from igor_ear.speech import LONGEST, morceaux


def test_une_phrase_entendue_jusqu_au_bout_n_attend_pas_le_silence_des_enceintes():
    # La télévision joue sur les mêmes enceintes : ce silence ne viendrait jamais (60 s d'attente entre deux phrases).
    voice, said = Voice(), []
    speaker = Speaker(lambda s: said.append(s) or True, voice)
    speaker.add("Première phrase.")
    speaker.add("Deuxième phrase.")
    speaker.finish()
    assert said == ["Première phrase.", "Deuxième phrase."] and voice.calls == ["open", "close"]


def test_une_liste_sans_point_est_dite_ligne_par_ligne():
    s = Sentences(min_chars=25)
    assert s.push("Voici ce qu'il y a demain matin :\n- la réunion de neuf heures au bureau\n- le") == [
        "Voici ce qu'il y a demain matin :", "- la réunion de neuf heures au bureau"]


def test_une_phrase_trop_longue_pour_la_voix_est_coupee_a_une_virgule_sans_rien_perdre():
    longue = ", ".join(f"la pièce numéro {i} est à vingt degrés" for i in range(30)) + "."
    s = Sentences()
    out = s.push(longue + " Fin de la réponse, bonne soirée à vous. ")
    out.append(s.rest())
    assert all(len(x) <= LONGEST for x in out) and len(longue) > 600
    assert " ".join(x for x in out if x) == longue + " Fin de la réponse, bonne soirée à vous."
    assert out[0].endswith(",")
    assert morceaux("court") == ["court"] and "".join(morceaux("x" * 700)) == "x" * 700


def test_le_dernier_morceau_trop_long_est_coupe_aussi():
    voice, said = Voice(), []
    speaker = Speaker(lambda s: said.append(s) or True, voice)
    speaker.add("mot " * 200)
    speaker.finish()
    assert len(said) > 1 and all(len(x) <= LONGEST for x in said) and " ".join(said) == ("mot " * 200).strip()

from igor_bureau.sse import Lecteur


def lire(*lignes):
    lecteur, vus = Lecteur(), []
    for ligne in lignes:
        vus.extend(lecteur.lignes(ligne))
    return vus


def test_un_evenement_nomme():
    assert lire("event: ordre\n", 'data: {"id":"1"}\n', "\n") == [("ordre", {"id": "1"})]


def test_les_commentaires_et_les_donnees_illisibles_ne_rendent_rien():
    assert lire(": ouvert\n", "\n", "event: x\n", "data: pas du json\n", "\n", "data: [1]\n", "\n") == []


def test_sans_nom_c_est_un_message():
    assert lire("data: {}\r\n", "\r\n") == [("message", {})]

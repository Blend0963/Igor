from igor_mur.sse import Lecteur


def lire(lignes):
    l = Lecteur()
    out = []
    for ligne in lignes:
        out.extend(l.lignes(ligne))
    return out


def test_deux_evenements_et_un_maintien_en_vie():
    out = lire([
        ": ouvert\n", "\n",
        'event: ordre\n', 'data: {"id":"1","kind":"ecran","value":"off"}\n', "\n",
        ": \n", "\n",
        "event: etat\n", 'data: {"state":"on"}\n', "\n",
    ])
    assert out == [("ordre", {"id": "1", "kind": "ecran", "value": "off"}), ("etat", {"state": "on"})]


def test_data_sur_plusieurs_lignes():
    out = lire(["event: ordre\n", 'data: {"id":"1",\n', 'data: "kind":"ecran"}\n', "\n"])
    assert out == [("ordre", {"id": "1", "kind": "ecran"})]


def test_sans_nom_c_est_message():
    assert lire(['data: {"a":1}\n', "\n"]) == [("message", {"a": 1})]


def test_json_faux_ignore_et_le_suivant_passe():
    assert lire(["event: x\n", "data: pas du json\n", "\n", "event: y\n", "data: {}\n", "\n"]) == [("y", {})]


def test_evenement_incomplet_non_rendu():
    assert lire(["event: ordre\n", 'data: {"a":1}\n']) == []


def test_fins_de_ligne_crlf_et_espace_apres_deux_points():
    assert lire(["event:ordre\r\n", 'data:{"a":1}\r\n', "\r\n"]) == [("ordre", {"a": 1})]


def test_donnee_non_objet_ignoree():
    assert lire(["event: x\n", "data: [1]\n", "\n"]) == []

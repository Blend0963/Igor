"""La conversation générale relue pour le volet : la commande `conversation`, et ses règles d'affichage."""
import pytest

from igor_bureau.client import FIL_MAX, Silence, SiteErreur
from igor_bureau.echanges import CHEMIN
from pages_banc import HOSTILE, Banc
from test_surcouche_js import js

M = {"role": "user", "texte": "Bonjour", "a": 1_700_000_000_000}


def banc(tmp_path, messages=None, **kw):
    b = Banc(tmp_path, **kw)
    b.pose("GET", CHEMIN, {"messages": messages if messages is not None else [M]})
    b.lire = lambda **a: b.bureau.commander({"commande": "conversation", **a}, lambda o: None)
    return b


def test_messages_reduits_et_nettoyes(tmp_path):
    b = banc(tmp_path, [{**M, "texte": "Salut " + HOSTILE, "ou": "mur", "secret": "SECRET"},
                        {"role": "assistant", "texte": "Il était une fois\n\n*[Réponse interrompue]*", "a": "demain", "ou": "chez <b>moi</b>"}])
    r = b.lire()
    assert r["ok"] and [set(m) for m in r["messages"]] == [{"moi", "texte", "a", "ou", "coupe"}] * 2
    un, deux = r["messages"]
    assert un["moi"] and un["ou"] == "mur" and un["a"] == M["a"] and "\x1b" not in un["texte"] and "\u202e" not in un["texte"]
    assert deux == {"moi": False, "texte": "Il était une fois", "a": None, "ou": None, "coupe": True}
    assert "SECRET" not in str(r) and b.parti() == [("GET", "/site/app/bureau/conversation", None)]


@pytest.mark.parametrize("messages", [None, "x", {}, [None, 3, {"role": "system", "texte": "x"}, {"role": "user"}, {"role": "user", "texte": "  "}]])
def test_formes_fausses(tmp_path, messages):
    b = banc(tmp_path)
    b.pose("GET", CHEMIN, {"messages": messages})
    assert b.lire() == {"ok": True, "messages": []}


def test_trente_derniers_et_textes_bornes(tmp_path):
    r = banc(tmp_path, [{**M, "texte": f"m{i}"} for i in range(50)] + [{**M, "texte": "x" * 20000}]).lire()
    assert len(r["messages"]) == 30 and r["messages"][-2]["texte"] == "m49" and len(r["messages"][-1]["texte"]) == 8000
    assert FIL_MAX >= 30 * 8000 * 4


def test_sans_argument(tmp_path):
    b = banc(tmp_path)
    assert b.lire(id="x") == {"ok": False, "erreur": "requete_invalide"} and b.parti() == []


def test_verrouille_borne_hors_ligne(tmp_path):
    for n, session in enumerate(("verrouille", "veille", None)):
        b = banc(tmp_path / str(n), session=session)
        assert b.lire() == {"ok": False, "erreur": "verrouille"} and b.parti() == []
    b = banc(tmp_path / "borne", admin=False)
    assert b.lire() == {"ok": False, "erreur": "pas_le_droit"} and b.parti() == []
    b = banc(tmp_path / "panne")
    b.site.erreur = Silence("rien")
    assert b.lire() == {"ok": False, "erreur": "hors_ligne"}
    b.site.erreur = SiteErreur(404, {"error": "SECRET"})          # un cœur d'Igor pas encore à jour
    assert b.lire()["ok"] is False and "SECRET" not in str(b.lire())


def test_ni_les_fenetres_ni_le_journal(tmp_path):
    b = banc(tmp_path, [{**M, "texte": "PRIVÉ"}])
    b.lire()
    assert "PRIVÉ" not in str(vars(b.journal))
    for prise in (b.bureau.commander_fenetre, b.bureau.commander_pages):
        assert prise({"commande": "conversation"}, None) == {"ok": False, "erreur": "commande_inconnue"}
        assert prise({"commande": "conversation", "page": "fils"}, None) == {"ok": False, "erreur": "commande_inconnue"}


# ----- les règles d'affichage (surcouche/services/echanges.js) -----

MIN = 60_000


def m(texte, a, ou=None, moi=True, **kw):
    return {"moi": moi, "texte": texte, "a": a, "ou": ou, "coupe": False, **kw}


def test_reperes_au_debut_apres_une_pause_et_au_changement_de_lieu():
    a = 1_700_000_000_000
    l = js("echanges.js", "lignes", [m("un", a), m("deux", a + MIN), m("trois", a + 2 * MIN, "mur"), m("quatre", a + 3 * MIN, "mur"), m("cinq", a + 40 * MIN, "mur"), m("six", a + 41 * MIN, "maison")], a + 41 * MIN)
    assert [bool(x["repere"]) for x in l] == [True, False, True, False, True, True]
    assert l[2]["repere"].endswith(" · Mur") and l[5]["repere"].endswith(" · Maison") and "·" not in l[0]["repere"]
    assert js("echanges.js", "lignes", [m("x", None)], a)[0]["repere"] == ""
    assert js("echanges.js", "lignes", [m("x", a, moi=False, coupe=True)], a)[0]["etapes"] == "Réponse arrêtée"
    assert js("echanges.js", "lignes", [None, 3, {"texte": 4}], a) == [] and js("echanges.js", "lignes", "x", a) == []


def test_quand():
    a = 1_700_000_000_000
    assert ":" in js("echanges.js", "quand", a, a) and " " not in js("echanges.js", "quand", a, a)
    assert js("echanges.js", "quand", a - 24 * 60 * MIN, a).startswith("Hier ")
    assert "nov." in js("echanges.js", "quand", a - 5 * 24 * 60 * MIN, a) and "2023" in js("echanges.js", "quand", a, a + 400 * 24 * 60 * MIN)


def test_suite_ordres_repetes_heures_et_textes_longs():
    def x(t, a, moi=True): return {"moi": moi, "texte": t, "a": a}
    # « Allume » / « Fait » deux fois, et un échange du mur arrivé entre-temps : l'écran se refait, rien n'est doublé.
    ecran = [x("Allume", 1), x("Fait", 2, False), x("b", 3), x("Allume", 0), x("Fait", 0, False)]
    lus = [x("Allume", 1), x("Fait", 2, False), x("mur", 2.5), x("b", 3), x("Allume", 4), x("Fait", 5, False)]
    assert js("echanges.js", "suite", ecran, lus) is None
    assert js("echanges.js", "suite", [x("Allume", 1)], [x("Allume", 9)]) is None
    long = "é" * 9000
    assert js("echanges.js", "suite", [x("q", 0), x(long, 0, False)], [x("q", 1), x(long[:8000], 2, False)]) == []
    assert js("echanges.js", "suite", [x("Allume tout", 0)], [x("Allume", 1)]) is None


@pytest.mark.parametrize("ecran, lus, attendu", [
    ("", "abc", None), ("abc", "abc", ""), ("abc", "abcde", "de"), ("abcde", "cde", ""), ("abcd", "cdef", "ef"),
    ("abc", "xyz", None), ("abc", "cd", None), ("a", "ab", "b"), ("abx", "abcx", None), ("abc", "", None),
])
def test_suite(ecran, lus, attendu):
    a, b = ([{"moi": i in "ace", "texte": i + " "} for i in x] for x in (ecran, lus))
    r = js("echanges.js", "suite", a, b)
    assert (None if r is None else "".join(x["texte"].strip() for x in r)) == attendu


@pytest.mark.parametrize("vue, ouvert, travail, brouillon, attendu", [
    ("", True, False, False, 0), ("", False, False, False, 0),                    # déjà à l'accueil
    ("fil", True, False, False, 2 * MIN), ("liste", True, False, False, 2 * MIN),
    ("fil", True, False, True, 0),                                                # un message commencé
    ("fil", True, True, False, 0), ("fil", False, True, False, 0),                # Igor répond, écoute ou parle
    ("fil", False, False, False, MIN), ("fil", False, False, True, MIN),          # refermé
])
def test_retour_a_l_accueil(vue, ouvert, travail, brouillon, attendu):
    assert js("echanges.js", "retour", vue, ouvert, travail, brouillon) == attendu

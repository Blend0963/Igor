"""La mise en page des réponses dans le volet (surcouche/services/riche.js) et le dessin commun des graphes."""
import json
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path

import pytest

from test_surcouche_js import NODE, SERVICES, pytestmark  # noqa: F401

BUREAU = Path(__file__).resolve().parents[1]
LANCEUR = """
const fs = require("fs"), vm = require("vm");
function lire(f) { const b = {}; vm.createContext(b); vm.runInContext(fs.readFileSync(process.argv[1] + "/" + f, "utf8"), b); return b; }
const G = lire("graphe.js"), R = lire("riche.js"), [quoi, a] = JSON.parse(fs.readFileSync(0, "utf8"));
const f = { blocs: () => R.blocs(a[0], G, a[1]), composes: () => R.composes(a[0], G), ligne: () => R.ligneSure(a[0]), graphe: () => G.lireGraphe(a[0]),
  dessin: () => { const appels = [], c = new Proxy({}, { get: (_, n) => n === "measureText" ? (t) => ({ width: t.length * 6 }) : (...x) => { appels.push([String(n), ...x]); }, set: () => true });
    G.dessiner(c, 340, 170, a[0], { texte: "#fff", grille: "#555", police: "x" }, a[1]); return appels.filter((x) => x.some((v) => typeof v === "number" && !isFinite(v))).concat([appels.length]); } };
process.stdout.write(JSON.stringify(f[quoi]()));
"""


def js(quoi, *a):
    r = subprocess.run([NODE, "-e", LANCEUR, str(SERVICES)], input=json.dumps([quoi, list(a)]), capture_output=True, text=True, timeout=30, check=True)
    return json.loads(r.stdout)


def test_le_dessin_est_le_meme_dans_la_fenetre_et_dans_le_volet():
    assert (SERVICES / "graphe.js").read_bytes() == (BUREAU / "fenetre/page/pages/graphe.js").read_bytes()


class Balises(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.vues, self.texte = [], ""

    def handle_starttag(self, tag, attrs):
        self.vues.append((tag, tuple(attrs)))

    def handle_data(self, data):
        self.texte += data


@pytest.mark.parametrize("piege", [
    "<img src='file:///etc/passwd'>", "<a href=\"javascript:x\">clic</a>", "**<b onclick=x>**", "`</font><img src=x>`", "*<i>*", "[<img src=x>](http://x/\"><img>)",
    "![<img src=x>](x)", "&lt;img src=x&gt;", "&#60;img src=x>", "**a** `b` *c* <br><font size=99>", "`\"><img src=x>`", "**`<img>`**",
])
def test_aucune_balise_ne_nait_du_texte(piege):
    p = Balises()
    p.feed(js("ligne", piege))
    p.close()
    assert set(p.vues) <= {("b", ()), ("i", ()), ("font", (("color", "#f0bd63"),))}
    assert "<" in p.texte or "&" in p.texte          # le piège se lit, il n'a pas disparu


def test_tous_les_blocs_d_un_texte():
    b = js("blocs", "# Titre\nun **mot**\nsuite\n\n- a\n- b\n1. c\n- [x] fait\n\n| A | B |\n|---|--:|\n| x | 1,5 € |\n| <b> | 2 |\n\n```\nx < y\n```\nfin", False)
    assert [x["t"] for x in b] == ["titre", "p", "liste", "tableau", "code", "p"]
    assert b[1]["html"] == "un <b>mot</b><br>suite"
    assert [(r["marque"], r["coche"]) for r in b[2]["rangs"]] == [("•", None), ("•", None), ("1.", None), ("", True)]
    assert b[3]["droite"] == [False, True] and b[3]["lignes"][1] == ["&lt;b&gt;", "2"]
    assert b[4]["corps"] == "x < y"


CHART = {"type": "bar", "labels": ["a", "b"], "series": [{"name": "s", "data": [1, "2"]}]}


def test_graphe_et_question_ecrits_dans_le_texte():
    texte = "```chart\n" + json.dumps(CHART) + "\n```\n```sondage\n" + json.dumps({"question": "Q ?", "choix": ["a", {"texte": "b", "detail": "d"}]}) + "\n```"
    g, q = js("blocs", texte, False)
    assert g["t"] == "graphe" and g["series"][0]["valeurs"] == [1, None]
    assert q["t"] == "question" and [c["texte"] for c in q["choix"]] == ["a", "b"] and q["multiple"] is False
    assert js("blocs", "```chart\n{\"type\":", True)[0]["html"] == "<i>Graphe en préparation</i>"
    assert js("blocs", "```chart\n{\"type\":", False)[0]["t"] == "code"


@pytest.mark.parametrize("faux", ["", "null", "[]", "{}", '{"labels":[],"series":[]}', '{"labels":["a"],"series":[{"data":["x"]}]}', '{"labels":["a"],"series":[null]}'])
def test_un_graphe_illisible_n_en_est_pas_un(faux):
    assert js("graphe", faux) is None


@pytest.mark.parametrize("genre", ["line", "area", "bar", "stacked", "pie"])
@pytest.mark.parametrize("valeurs", [[[1, 2, 3]], [[0, 0, 0]], [[-5, None, 5], [1, 1, None]], [[1e14, -1e14, 0]], [[7]], [[None, 1e-9, None]]])
def test_le_dessin_ne_pose_jamais_de_point_impossible(genre, valeurs):
    g = {"titre": "", "genre": genre, "unite": "", "reperes": ["a", "b", "c"][:len(valeurs[0])], "series": [{"nom": "", "valeurs": v} for v in valeurs]}
    for montre in (-1, 0):
        r = js("dessin", g, montre)
        assert len(r) == 1 and r[0] > 0, r[:3]


def test_une_composition_du_service():
    c = {"blocs": [{"t": "tableau", "titre": "T", "colonnes": ["<i>"], "lignes": [["**x**"]], "boutons": [{"libelle": "Encore", "texte": "encore"}]},
                   {"t": "texte", "titre": "", "corps": "un *mot*", "boutons": []}, {"t": "etapes", "titre": "Étapes", "etapes": ["<b>"], "boutons": []}, {"t": "nouveau"}], "suite": []}
    r = js("composes", json.dumps(c))
    assert [x["t"] for x in r] == ["tableau", "suite", "p", "titre", "liste"]
    assert r[0]["colonnes"] == ["&lt;i&gt;"] and r[0]["lignes"] == [["**x**"]] and r[4]["rangs"][0]["html"] == "&lt;b&gt;"
    assert js("composes", "pas du json") == [] and js("composes", "{}") == []


def test_seul_le_texte_sur_est_mis_en_forme():
    """Dans toute la surcouche, `StyledText` n'existe que dans Riche.qml ; ce qui y passe vient de riche.js."""
    qml = {p.name: p.read_text() for p in (BUREAU / "surcouche").rglob("*.qml")}
    assert [n for n, t in qml.items() if "StyledText" in t or "RichText" in t or "MarkdownText" in t or "AutoText" in t] == ["Riche.qml"]
    riche = qml["Riche.qml"]
    assert "onLinkActivated" not in riche and "Image" not in riche and "openUrl" not in riche
    # Chaque « Mots » (mise en forme permise) reçoit un champ passé par ligneSure ou sur.
    assert set(re.findall(r"Mots \{[^}]*?\btext: ([\w.]+)", riche, re.S)) == {"place.bloc.html", "modelData.html", "modelData"}

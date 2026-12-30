"""La fenêtre « Explorer » : son pont, son mandataire, sa page. Sans Qt ; la vraie fenêtre est essayée par son banc
(fenetre/banc/banc-explorer.sh)."""
import json
import os
import re
import socket
import subprocess
import sys
import threading
from pathlib import Path

import pytest

from test_surcouche_js import NODE

BUREAU = Path(__file__).resolve().parents[1]
FENETRE = BUREAU / "fenetre"
PAGE = FENETRE / "page" / "explorer"
sys.path.insert(0, str(FENETRE))
from igor_bureau import explorer, porte  # noqa: E402
from igor_fenetre import arguments, pont_explorer  # noqa: E402
from igor_fenetre.pont import demande_propre  # noqa: E402

ICI = {"lat": 43.6, "lon": 1.44}


def test_les_memes_commandes_dans_le_pont_et_dans_le_service():
    assert set(pont_explorer.COMMANDES) == set(explorer.COMMANDES)
    page = (PAGE / "explorer.js").read_text()
    assert set(re.findall(r'demander\("(\w+)"', page)) == set(explorer.COMMANDES)


@pytest.mark.parametrize("demande, bonne", [
    ({"commande": "explorer_carte"}, True), ({"commande": "explorer_autour", "famille": "voir", "rayon": 900, **ICI}, True),
    ({"commande": "explorer_telephone", "nom": "A", "mode": "car", **ICI}, True), ({"commande": "explorer_telephone", "nom": "A", "mode": "moto", **ICI}, False),
    ({"commande": "explorer_carte", "page": "fils"}, False), ({"commande": "explorer_chercher", "q": "x" * 121, **ICI}, False),
    ({"commande": "maison_vue"}, False), ({"commande": "session"}, False), ({"commande": "parler", "texte": "x"}, False), ({"commande": ["explorer_carte"]}, False),
])
def test_le_pont_ne_laisse_que_sa_liste(demande, bonne):
    assert (demande_propre(json.dumps(demande), pont_explorer.COMMANDES) is not None) is bonne


def test_maison_n_a_pas_les_commandes_d_explorer():
    assert demande_propre('{"commande":"explorer_carte"}') is None


def _repondre(chemin, objet):
    s = socket.socket(socket.AF_UNIX); s.bind(chemin); s.listen(1)

    def servir():
        c, _ = s.accept(); c.recv(4096); c.sendall((json.dumps(objet) + "\n").encode()); c.close(); s.close()
    threading.Thread(target=servir, daemon=True).start()


@pytest.mark.parametrize("adresse, retenue", [("https://site.exemple/", ["https://site.exemple/"]), ("http://x/", []), ("https://x/\r\nCookie: a", []), (3, [])])
def test_l_adresse_du_site_reste_a_l_hote(tmp_path, adresse, retenue):
    vues = []
    _repondre(str(tmp_path / "p"), {"ok": True, "token": "pk.x", "style": "s", "adresse": adresse})
    r = json.loads(pont_explorer.PontExplorer(str(tmp_path / "p"), vues.append).demander('{"commande":"explorer_carte"}'))
    assert r == {"ok": True, "token": "pk.x", "style": "s"} and vues == retenue


def test_l_adresse_d_un_lieu_n_est_pas_retiree(tmp_path):
    vues = []
    _repondre(str(tmp_path / "p"), {"ok": True, "horaires": None, "adresse": "3 rue X"})
    assert json.loads(pont_explorer.PontExplorer(str(tmp_path / "p"), vues.append).demander('{"commande":"explorer_fiche","id":"n1"}'))["adresse"] == "3 rue X"
    assert vues == []


def test_le_mandataire_ne_connait_que_la_porte(tmp_path):
    porte_ = socket.socket(socket.AF_UNIX); porte_.bind(str(tmp_path / "porte")); porte_.listen(4)
    m = pont_explorer.Mandataire(str(tmp_path / "porte"))
    try:
        c = socket.create_connection(("127.0.0.1", m.port), timeout=3); c.sendall(b"CONNECT docs.mapbox.com:443 HTTP/1.1\r\n\r\n")
        la, _ = porte_.accept(); la.settimeout(3)
        assert la.recv(200) == b"CONNECT docs.mapbox.com:443 HTTP/1.1\r\n\r\n"       # il ne trie pas : la porte, si
        la.sendall(b"non"); la.close()
        assert c.recv(10) == b"non" and c.recv(10) == b""
    finally:
        m.fermer()


def test_les_arguments():
    assert arguments.lire_tout(["explorer"]) == ("explorer",)
    for faux in (["explorer", "x"], ["explorer", "--no-sandbox"], ["Explorer"]):
        with pytest.raises(arguments.Refus):
            arguments.lire_tout(faux)


def test_les_deux_adresses_sont_les_memes_partout():
    hote = (FENETRE / "igor_fenetre" / "hote_explorer.py").read_text()
    assert porte.HOTES == ("api.mapbox.com", "events.mapbox.com") and 'DEHORS = ("api.mapbox.com", "events.mapbox.com")' in hote
    politique = "".join(re.findall(r'b"([^"]*)"', hote[hote.index("POLITIQUE = "):hote.index("INSTANCE = ")])).strip()
    html = (PAGE / "index.html").read_text()
    assert f'content="{politique}"' in html          # l'en-tête et la balise disent la même chose
    assert f'content="{politique}"' in (PAGE / "lieu.html").read_text()
    assert set(re.findall(r"https://[\w.]+", politique)) == {"https://api.mapbox.com", "https://events.mapbox.com"}
    assert "unsafe-inline" not in politique and "'unsafe-eval'" not in politique
    code = "\n".join(l for l in hote.splitlines() if not l.lstrip().startswith("#"))
    assert not re.search(r"\.write\(|import logging|print\(|\"w[b+]?\"", code)


def test_la_page_n_interprete_rien_et_ne_charge_que_l_embarque():
    html = (PAGE / "index.html").read_text()
    assert set(re.findall(r'(?:src|href)="([^"]+)"', html)) == {"mapbox-gl.css", "explorer.css", "qwebchannel.js", "mapbox-gl.js", "horaires.js", "pictos.js", "familles.js", "style.js", "carte.js", "glisse.js", "explorer.js"}
    assert set(re.findall(r'(?:src|href)="([^"]+)"', (PAGE / "lieu.html").read_text())) == {"mapbox-gl.css", "explorer.css", "mapbox-gl.js", "pictos.js", "familles.js", "style.js", "carte.js", "lieu.js"}
    for f in PAGE.glob("*.js"):
        texte = "\n".join(re.sub(r"(^|\s)//.*$", "", l) for l in f.read_text().splitlines())
        assert not re.search(r"innerHTML|outerHTML|insertAdjacent|\beval\(|new Function|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|console\.|setHTML|\.href", texte), f.name
        assert set(re.findall(r"https?://[\w.]+", texte)) <= {"http://www.w3.org"}, f.name
    assert not (PAGE / "mapbox-gl.js").exists()      # pris par Nix, jamais dans le dépôt


def test_la_matiere_est_celle_des_autres_fenetres():
    racine = lambda f: re.search(r"^:root \{.*?^\}", f.read_text(), re.S | re.M).group(0)      # noqa: E731
    assert racine(PAGE / "explorer.css") == racine(FENETRE / "page" / "style.css")


def test_l_en_tete_de_politique_est_une_liste():
    """PySide6 lit une valeur nue octet par octet : l'en-tête partait en morceaux d'une lettre (la balise, elle, tenait)."""
    source = (FENETRE / "igor_fenetre" / "hote.py").read_text()
    entetes = source[source.index("setAdditionalResponseHeaders("):][:500]
    assert len(re.findall(r'QByteArray\(b"[\w-]+"\): \[QByteArray\(', entetes)) == 3 and not re.search(r'"\): QByteArray', entetes)


TELEPHONE = next((d for d in (BUREAU.parents[1] / n / "commun/src/main/kotlin/work/igor/commun/explorer" for n in ("igor-android", "wt-portail")) if d.exists()), None)
JS = "global.window={};const D=process.argv[1];require(D+'/style.js');require(D+'/familles.js');const S=window.IgorStyle,F=window.IgorFamilles;"


def _js(code):
    return json.loads(subprocess.run([NODE, "-e", JS + "console.log(JSON.stringify(" + code + "))", str(PAGE)], capture_output=True, text=True, check=True).stdout)


@pytest.mark.skipif(NODE is None, reason="node absent")
def test_le_fond_est_celui_d_igor():
    """Les couleurs du téléphone, figées ici : le PC ne dérive pas quand l'autre dépôt n'est pas là."""
    f = _js("S.fond(15.6)")
    r = f["imports"][0]["config"]
    assert f["imports"][0]["url"] == "mapbox://styles/mapbox/standard" and f["fog"]["color"] == "#202020" and f["terrain"]["exaggeration"] == 0
    assert {k: r[k] for k in ("lightPreset", "theme", "colorLand", "colorWater", "colorGreenspace", "colorRoads", "colorMotorways", "colorBuildings", "colorAdminBoundaries")} == {
        "lightPreset": "day", "theme": "custom", "colorLand": "#2c2b2a", "colorWater": "#151b21", "colorGreenspace": "#363c35", "colorRoads": "#474541", "colorMotorways": "#76736c", "colorBuildings": "#726f69", "colorAdminBoundaries": "#1f1e1c"}
    assert r["theme-data"].startswith("iVBORw0KGgo") and not any(v for k, v in r.items() if k.startswith("show") and "Label" in k)
    assert _js("[0,3,8,12.5,22].map(S.sol)") == ["#4b4843", "#4b4843", "#34322f", "#3a3835", "#2c2b2a"]


@pytest.mark.skipif(NODE is None or TELEPHONE is None, reason="le dépôt igor-android n'est pas à côté")
def test_le_fond_et_les_familles_sont_ceux_du_telephone():
    bloc = (TELEPHONE / "bloc" / "StyleBloc.kt").read_text()
    reglages = bloc[bloc.index("val REGLAGES"):bloc.index("private const val LUMIERES")]
    consts = dict(re.findall(r'const val (\w+) = "([^"]+)"', bloc))
    attendus = {}
    for nom, v in re.findall(r'"([\w-]+)" to (true|false|"[^"]+"|sol\(14\.85\)|[A-Z_]+)', reglages):
        attendus[nom] = v == "true" if v in ("true", "false") else v.strip('"') if v[0] == '"' else "#2c2b2a" if v[0] == "s" else re.search(r'"([^"]{1000,})"', bloc).group(1) if v == "TEINTES" else consts[v]
    f = _js("S.fond(14.85)")
    assert f["imports"][0]["config"] == attendus and len(attendus) > 25
    lumieres = json.loads(re.search(r'LUMIERES = """(.*?)"""', bloc, re.S).group(1))
    assert f["lights"] == lumieres
    corps = re.search(r'val JSON: String = """(.*?)"""', bloc, re.S).group(1)
    corps = re.sub(r'"config":\{\$\{.*?\}\}\}', '"config":{}', corps, flags=re.S).replace('$LUMIERES', '[]').replace("$FOND", consts["FOND"]).replace("$IMPORT", consts["IMPORT"]).replace("${StylesCarte.MAPBOX_STANDARD}", "mapbox://styles/mapbox/standard")
    j = json.loads(corps)
    f["lights"], f["imports"][0]["config"] = [], {}
    assert f == j
    rues = json.loads(re.search(r'NOMS_RUES = """(.*?)"""', bloc, re.S).group(1).replace("$CALQUE_RUES", "bloc-rues").replace("${Epingles.SOURCE_MAPBOX}", "igor-mbx"))
    del rues["layout"]["visibility"]        # le téléphone les éteint au départ, le PC les montre toujours
    assert _js("S.RUES") == rues
    # Les familles, leurs couleurs, leurs sortes, et le genre de chaque lieu.
    kt = (TELEPHONE / "bloc" / "ReperesBloc.kt").read_text()
    familles = [(n, f"{r}, {v}, {b}", re.findall(r'"(\w+)"', s)) for n, r, v, b, s in re.findall(r'^    [A-Z_]+\("([^"]+)", (\d+), (\d+), (\d+), (listOf\(.*?\)|emptyList\(\))', kt, re.M)]
    assert [(x["nom"], x["rvb"], x.get("sortes", [])) for x in _js("F.FAMILLES")] == familles and len(familles) == 12
    genres, pois = (TELEPHONE / "GenresLieux.kt").read_text(), (TELEPHONE / "PoisMapbox.kt").read_text()
    assert _js("F.GENRES") == dict(re.findall(r'"(\w+)" to \("(\w+)" to', genres)) and _js("F.NOMS") == dict(re.findall(r'"(\w+)" to "([^"]+)"', genres[genres.index("val NOMS"):]))
    paires = lambda t: dict(re.findall(r'"([\w-]+)" to "(\w+)"', t))      # noqa: E731
    assert _js("F.MAKI") == paires(pois[pois.index("val MAKI"):pois.index("val CLASSES")]) and _js("F.CLASSES") == paires(pois[pois.index("val CLASSES"):pois.index("fun lieu(")])


@pytest.mark.skipif(NODE is None, reason="node absent")
def test_les_lieux_montres():
    assert _js("F.FAMILLES.map(f=>f.cle)") == list(explorer.FAMILLES)
    brut = "[{lon:1,lat:2,p:{name:'Bakery',name_fr:' Boulangerie ',maki:'bakery',filterrank:2}},{lon:1,lat:2,p:{name:'Double',maki:'bakery'}},{lon:1.1,lat:2,p:{name:'Sans genre',maki:'constructor'}},{lon:1.2,lat:2,p:{maki:'cafe'}},{lon:1.3,lat:2,p:{name:'Mairie',class:'public_facilities'}}]"
    assert [(l["nom"], l["famille"], l["rang"]) for l in _js(f"F.lieux({brut})")] == [("Boulangerie", "manger", 2), ("Mairie", "services", 9)]
    # Le même lieu des deux côtés : un seul, avec ses horaires ; un homonyme lointain reste.
    r = _js("F.reunis([{cle:'mbx:1',nom:'Musée Été',lat:48,lon:2,rang:1}],[{cle:'geo:n1',id:'n1',nom:'musee ete',lat:48.0005,lon:2,horaires:'24/7'},{cle:'geo:n2',id:'n2',nom:'Musée Été',lat:48.1,lon:2}])")
    assert [(l["cle"], l.get("id"), l.get("horaires")) for l in r] == [("mbx:1", "n1", "24/7"), ("geo:n2", "n2", None)]
    # Jamais deux l'un sur l'autre, les plus connus d'abord, hors de l'écran s'abstenir, quarante au plus.
    r = _js("F.choisir([{nom:'b',rang:5,lat:0,lon:0,x:10,y:10},{nom:'a',rang:1,lat:0,lon:0,x:20,y:20},{nom:'c',rang:9,lat:0,lon:0,x:20,y:90},{nom:'d',rang:1,lat:0,lon:0,x:-1}],{centre:{lat:0,lon:0},pris:[],famille:null,ecran:l=>l.x<0?null:l}).map(l=>l.nom)")
    assert r == ["a", "c"]
    assert _js("F.choisir(Array.from({length:200},(_,i)=>({nom:'l'+i,rang:1,lat:0,lon:0,x:0,y:i*50})),{centre:{lat:0,lon:0},ecran:l=>l}).length") == 40


def test_les_horaires_sont_ceux_du_mur():
    source = BUREAU.parent / "cards" / "src" / "map" / "gps-horaires.js"
    if source.exists():
        assert source.read_text().rstrip("\n") in (PAGE / "horaires.js").read_text()

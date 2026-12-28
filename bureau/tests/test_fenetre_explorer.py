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
    assert set(re.findall(r"https://[\w.]+", politique)) == {"https://api.mapbox.com", "https://events.mapbox.com"}
    assert "unsafe-inline" not in politique and "'unsafe-eval'" not in politique
    code = "\n".join(l for l in hote.splitlines() if not l.lstrip().startswith("#"))
    assert not re.search(r"\.write\(|import logging|print\(|\"w[b+]?\"", code)


def test_la_page_n_interprete_rien_et_ne_charge_que_l_embarque():
    html = (PAGE / "index.html").read_text()
    assert set(re.findall(r'(?:src|href)="([^"]+)"', html)) == {"mapbox-gl.css", "explorer.css", "qwebchannel.js", "mapbox-gl.js", "horaires.js", "style.js", "carte.js", "explorer.js"}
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


@pytest.mark.skipif(NODE is None, reason="node absent")
def test_la_lumiere_suit_le_soleil():
    code = "global.window={};require(process.argv[1]);const S=window.IgorStyle,u=(...a)=>Date.UTC(...a);console.log(JSON.stringify([S.lumiere(u(2026,5,21,12),48.8,2.3),S.lumiere(u(2026,11,28,23),48.8,2.3),S.lumiere(u(2026,11,28,7,40),48.8,2.3),S.lumiere(u(2026,11,28,16,10),48.8,2.3),S.soleil(u(2026,5,21,12),48.85,2.35),S.reglages(u(2026,11,28,23),48.8,2.3)]))"
    r = json.loads(subprocess.run([NODE, "-e", code, str(PAGE / "style.js")], capture_output=True, text=True, check=True, env={**os.environ}).stdout)
    assert r[:4] == ["day", "night", "dawn", "dusk"] and abs(r[4] - 64.6) < 1
    assert r[5] == {"lightPreset": "night", "theme": "default", "showPointOfInterestLabels": False, "showTransitLabels": False, "show3dObjects": True}


def test_les_horaires_sont_ceux_du_mur():
    source = BUREAU.parent / "cards" / "src" / "map" / "gps-horaires.js"
    if source.exists():
        assert source.read_text().rstrip("\n") in (PAGE / "horaires.js").read_text()

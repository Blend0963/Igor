"""L'habillage de la fenêtre « Maison » (HTML et CSS) ne diverge pas de la surcouche (QML) : mêmes couleurs, mêmes
polices, mêmes rayons que `Theme.qml`. Et la page embarquée ne contient rien qui charge ou interprète quoi que ce soit."""
import re
from pathlib import Path

BUREAU = Path(__file__).resolve().parents[1]
THEME = (BUREAU / "surcouche" / "Theme.qml").read_text()
PAGE = BUREAU / "fenetre" / "page"
CSS = (PAGE / "style.css").read_text()


def qml(nom):
    m = re.search(rf"readonly property \w+ {nom}: (.+)", THEME)
    assert m, nom
    v = m.group(1).split("//")[0].strip()
    rgba = re.match(r"Qt\.rgba\(([^)]+)\)", v)
    if rgba:
        r, g, b, a = [x.strip() for x in rgba.group(1).split(",")]
        canal = lambda x: str(round(eval(x, {"__builtins__": {}}) * 255))       # « 226 / 255 » : un calcul de Theme.qml, pas une donnée
        return f"rgb({canal(r)}, {canal(g)}, {canal(b)})" if a == "1" else f"rgba({canal(r)}, {canal(g)}, {canal(b)}, {a})"
    return v.strip('"')


def css(nom):
    m = re.search(rf"--{nom}: ([^;]+);", CSS)
    assert m, nom
    return m.group(1).strip()


def test_les_couleurs_sont_celles_de_theme_qml():
    for jeton_css, jeton_qml in (("fond", "fond"), ("clair", "plein"), ("sur-clair", "surPlein"), ("texte", "texte"), ("doux", "doux"), ("muet", "muet"), ("rouge", "rouge"), ("rouge-clair", "rougeClair"), ("ambre", "ambre"), ("ambre-clair", "ambreClair"),
                                 ("sur-ambre", "surAmbre"), ("vert", "vert")):
        assert css(jeton_css) == qml(jeton_qml), jeton_css


def verifier_la_matiere(feuille):
    """Croquis 223 : fond mat plein, simples aplats. Ni relief, ni dégradé gris, ni filet clair ; le focus se voit."""
    assert "--fond: #272727;" in feuille and "--doux: #b5afa5;" in feuille
    assert not re.search(r"--(bosse|creux|relief|gorge|ligne)|\binset\b.*rgba|text-shadow|backdrop-filter", feuille)
    assert set(re.findall(r"box-shadow:\s*([^;]+);", feuille)) <= {"var(--flotte)"}      # une ombre diffuse, sous ce qui flotte seulement
    for ligne in feuille.splitlines():
        if "gradient(" in ligne:      # le seul dégradé dit une température de blanc
            assert ligne.startswith(".cur.blanc:before"), ligne
        for bord in re.findall(r"border(?:-\w+)?:[^;]*(?:rgba\(255|--texte|--clair)[^;]*;", ligne):
            raise AssertionError(bord)
    assert ":focus-visible { outline: 2px solid var(--ambre); outline-offset: 2px; }" in feuille


def test_la_matiere_est_celle_du_croquis_223():
    verifier_la_matiere(CSS)
    assert 'FOND = "#272727"' in (BUREAU / "fenetre" / "igor_fenetre" / "hote.py").read_text()      # avant la page, la même couleur


def test_les_polices_et_les_rayons_sont_ceux_de_theme_qml():
    assert css("police").startswith(f'"{qml("police")}"') and css("chiffres").startswith(f'"{qml("chiffres")}"')
    for jeton_css, jeton_qml in (("rayon-panneau", "rayonPanneau"), ("rayon-carte", "rayonCarte"), ("rayon-tuile", "rayonTuile")):
        assert css(jeton_css) == qml(jeton_qml) + "px"
    assert set(re.findall(r"font-family:\s*([^;]+)", CSS)) == set()          # aucune autre police : tout passe par les jetons
    assert not re.search(r"\b(Inter|Roboto|Arial|Helvetica|Segoe|Ubuntu)\b", CSS)


def test_aucun_bleu_nuit():
    """Gris neutre : aucune couleur de la feuille n'est un bleu sombre (bleu dominant, peu de lumière)."""
    for r, g, b in re.findall(r"#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})\b", CSS):
        r, g, b = int(r, 16), int(g, 16), int(b, 16)
        assert not (b > r + 12 and b > g + 6 and r + g + b < 380), f"#{r:02x}{g:02x}{b:02x}"
    for r, g, b in re.findall(r"rgba?\((\d+),\s*(\d+),\s*(\d+)", CSS):
        r, g, b = int(r), int(g), int(b)
        assert not (b > r + 12 and b > g + 6 and r + g + b < 380), (r, g, b)
    assert not re.search(r"\b(navy|midnightblue|darkblue|darkslateblue)\b", CSS)


def test_la_page_ne_charge_rien_et_n_interprete_rien():
    """Aucune adresse, aucun script en ligne, pas d'eval, pas de HTML écrit en texte, pas de stockage."""
    html = (PAGE / "index.html").read_text()
    assert "default-src 'none'" in html and "connect-src 'none'" in html and "unsafe" not in html
    assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", html) and not re.search(r"\son\w+\s*=", html) and "style=" not in html
    assert set(re.findall(r'(?:src|href)="([^"]+)"', html)) == {"style.css", "qwebchannel.js", "donnees.js", "maquette.js", "placer.js", "alarme.js", "app.js"}
    for fichier in list(PAGE.glob("*.js")) + list(PAGE.glob("*.css")) + list(PAGE.glob("*.html")):
        texte = fichier.read_text().replace('"http://www.w3.org/2000/svg"', '"NS_SVG"')      # un nom d'espace, jamais chargé
        code = "\n".join(l.split("//", 1)[0] for l in texte.splitlines()) if fichier.suffix == ".js" else texte
        assert not re.search(r"https?:|wss?:|//[a-z0-9]", code), fichier.name
        assert not re.search(r"\beval\s*\(|new Function|innerHTML|outerHTML|insertAdjacentHTML|document\.write|setAttribute\(\s*[\"']on|srcdoc|\bimport\s*\(", code), fichier.name
        assert not re.search(r"localStorage|sessionStorage|indexedDB|document\.cookie|fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|window\.open|location\.(href|assign|replace)", code), fichier.name
        assert not re.search(r"url\(", code), fichier.name


def test_les_fichiers_de_la_page_sont_ceux_de_la_table_de_l_hote():
    hote = (BUREAU / "fenetre" / "igor_fenetre" / "hote.py").read_text()
    table = set(re.findall(r'"/([a-z.]+)": "text/', hote))
    assert table - {"qwebchannel.js"} == {p.name for p in PAGE.iterdir() if p.is_file()}


def test_le_code_de_l_alarme_n_est_jamais_garde_dans_la_page():
    alarme = (PAGE / "alarme.js").read_text()
    assert 'c.type = "password"' in alarme and 'autocomplete", "off"' in alarme
    assert alarme.index('champ.value = "";') < alarme.index("A.demander(demande)")        # vidé avant l'envoi
    assert "E.code" not in alarme and "console." not in "".join((PAGE / f).read_text() for f in ("alarme.js", "app.js", "placer.js", "donnees.js"))


def test_le_moteur_de_la_page_est_celui_du_mur():
    """`page/maquette.js` est fabriqué : le moteur du mur, à l'octet près, dans son enveloppe (assembler.mjs)."""
    moteur = BUREAU.parent / "cards" / "src" / "wall" / "toile" / "toile-maquette.js"
    if not moteur.exists():      # le dossier bureau/ seul (paquet) : rien à comparer
        return
    fabrique = (PAGE / "maquette.js").read_text()
    assert moteur.read_text().rstrip("\n") in fabrique
    assert fabrique.startswith("// FABRIQUÉ par bureau/fenetre/assembler.mjs") and fabrique.rstrip().endswith("})();")


def test_la_cloison_ne_coupe_jamais_le_bac_a_sable_et_n_ouvre_ni_reseau_ni_dossier_personnel():
    gabarit = (BUREAU / "fenetre" / "igor-fenetre.sh").read_text()
    commandes = "\n".join(l for l in gabarit.splitlines() if not l.lstrip().startswith("#"))
    for mot in ("--unshare-all", "--clearenv", "--die-with-parent", "--new-session", "--cap-drop ALL"):
        assert mot in commandes
    assert not re.search(r"no-sandbox|DISABLE_SANDBOX|--share-net|--bind /home|\$HOME|--bind / |--dev-bind / |disable-gpu", commandes)
    assert set(re.findall(r"--(?:ro-)?bind(?:-try)? (\S+)", commandes)) == {
        "/nix/store", "/run/opengl-driver", "/etc/localtime", "/sys/dev/char", "/sys/devices", '"$execution/$affichage"', '"$execution/igor/$prise"', '"$execution/$instance"'}
    # L'hôte et le pont n'écrivent rien : ni fichier, ni journal.
    for nom in ("pont.py", "hote.py"):
        code = (BUREAU / "fenetre" / "igor_fenetre" / nom).read_text()
        assert not re.search(r"\.write\(|import logging|print\(|WriteOnly|ReadWrite|[\"']w[b+]?[\"']|[\"']a[b+]?[\"']", code), nom
        assert len(re.findall(r"(?<![.\w])open\(", code)) == (1 if nom == "hote.py" else 0), nom      # la page, lue une fois, en lecture

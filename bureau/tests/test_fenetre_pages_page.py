"""Les pages embarquées de la fenêtre « Igor » : le même habillage que la surcouche (Theme.qml), et rien qui charge,
interprète ou ouvre quoi que ce soit. Un serveur compromis ne doit rien pouvoir faire exécuter à la page."""
import re
from pathlib import Path

import test_fenetre_theme as theme

PAGES = Path(__file__).resolve().parents[1] / "fenetre" / "page" / "pages"
CSS = (PAGES / "commun.css").read_text(encoding="utf-8")
FEUILLES = "\n".join(f.read_text(encoding="utf-8") for f in sorted(PAGES.glob("*.css")))
SCRIPTS = {f.name: f.read_text(encoding="utf-8") for f in sorted(PAGES.glob("*.js"))}
SANS_COMMENTAIRES = {nom: "\n".join(l for l in texte.split("\n") if not l.strip().startswith("//")) for nom, texte in SCRIPTS.items()}


def css(nom):
    m = re.search(rf"--{nom}: ([^;]+);", CSS)
    assert m, nom
    return m.group(1).strip()


def test_les_couleurs_les_polices_et_les_rayons_sont_ceux_de_theme_qml():
    for jeton_css, jeton_qml in (("fond", "fond"), ("clair", "plein"), ("sur-clair", "surPlein"), ("texte", "texte"), ("doux", "doux"), ("muet", "muet"), ("rouge", "rouge"), ("rouge-clair", "rougeClair"), ("ambre", "ambre"), ("ambre-clair", "ambreClair"),
                                 ("sur-ambre", "surAmbre"), ("vert", "vert")):
        assert css(jeton_css) == theme.qml(jeton_qml), jeton_css
    assert css("police").startswith(f'"{theme.qml("police")}"') and css("chiffres").startswith(f'"{theme.qml("chiffres")}"')
    for jeton_css, jeton_qml in (("rayon-panneau", "rayonPanneau"), ("rayon-carte", "rayonCarte"), ("rayon-tuile", "rayonTuile")):
        assert css(jeton_css) == theme.qml(jeton_qml) + "px"
    assert set(re.findall(r"font-family:\s*([^;]+)", FEUILLES)) <= {"var(--chiffres)", "var(--police)"} and not re.search(r"\b(Inter|Roboto|Arial|Helvetica|Segoe|Ubuntu)\b", CSS)


def test_la_matiere_est_celle_du_croquis_226_la_meme_que_dans_maison():
    theme.verifier_la_matiere(CSS)
    assert theme.matiere(CSS) == theme.matiere(theme.CSS)


def test_aucun_bleu_nuit_et_rien_de_distant_dans_la_feuille():
    ENCRE = (0x1C, 0x12, 0x30)      # le texte posé sur le violet de la musique (croquis 239), et lui seul
    for r, g, b in [tuple(int(x, 16) for x in t) for t in re.findall(r"#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})\b", FEUILLES)] + \
                   [tuple(int(x) for x in t) for t in re.findall(r"rgba?\((\d+),\s*(\d+),\s*(\d+)", FEUILLES)]:
        assert (r, g, b) == ENCRE or not (b > r + 12 and b > g + 6 and r + g + b < 380), (r, g, b)
    assert not re.search(r"url\(|@import|@font-face|https?:|expression\(", FEUILLES)


def test_aucun_script_n_interprete_ni_ne_charge_quoi_que_ce_soit():
    interdits = re.compile(r"innerHTML|outerHTML|insertAdjacent|document\.write|\beval\(|new Function|setTimeout\(\s*[\"']|setInterval\(\s*[\"']|fetch\(|XMLHttpRequest|WebSocket|EventSource|"
                           r"sendBeacon|import\(|importScripts|localStorage|sessionStorage|indexedDB|document\.cookie|window\.open|createElement\(\s*[\"'](a|img|script|iframe|object|embed|link|form|style)[\"']|"
                           r"\.href\s*=\s*[\"']https?:|srcdoc|setAttribute\(\s*[\"'](on\w+|href|src|style)[\"']")
    for nom, texte in SANS_COMMENTAIRES.items():
        assert not interdits.search(texte), (nom, interdits.search(texte).group(0))
    # Une page ne navigue que par le socle, vers un document de la table.
    for nom, texte in SANS_COMMENTAIRES.items():
        assert ("location.href" in texte) == (nom == "commun.js"), nom
    assert "/^[a-z]{3,12}\\.html$/" in SCRIPTS["commun.js"]


def test_les_reglages_n_ont_aucun_champ_et_aucune_page_ne_saisit_un_secret():
    assert "I.champ" not in SCRIPTS["reglages.js"] and "contentEditable" not in "".join(SCRIPTS.values())
    for nom, texte in SANS_COMMENTAIRES.items():
        if nom in ("blocs.js", "fils.js"):         # le jeton d'un bouton composé par Igor : un repère à usage unique, reçu et rendu, jamais saisi ni montré ; celui d'un fichier joint aussi
            assert "I.champ(" not in SCRIPTS["blocs.js"] and not re.search(r"(?:el|dire)\([^)]*jeton", texte), nom
            texte = re.sub(r"\bx\.jeton\b|\bagir: function \(jeton, b\)|\{ jeton: jeton \}|\{ jeton: j\.jeton \}|return j\.jeton;", "", texte)
        if nom in ("homelab-config.js", "homelab-terminal.js", "homelab-poste.js"):       # ils DISENT qu'un mot de passe se tape dans le terminal ; aucun champ ne le prend
            assert not re.search(r'\.type\s*=(?![=\s]*"button"|=)', texte), nom
            texte = re.sub(r"mot de passe", "", texte, flags=re.IGNORECASE)
        assert not re.search(r"[\"']password[\"']|mot de passe|\bjeton\b|\bclé d", texte, re.IGNORECASE) or nom == "reglages.js", nom
    assert not re.search(r"champ\(|type\s*=\s*[\"']password", SANS_COMMENTAIRES["reglages.js"])


def test_le_mot_qui_efface_la_memoire_n_est_ecrit_dans_aucune_page_et_la_serrure_n_y_est_pas():
    for nom, texte in SCRIPTS.items():
        assert "EFFACER" not in texte and not re.search(r"\baccord\b", SANS_COMMENTAIRES[nom]), nom
        assert not re.search(r"serrure|verrou\b|lock\.", SANS_COMMENTAIRES[nom], re.IGNORECASE), nom


def test_rien_de_la_maison_ni_d_une_marque_dans_les_pages_et_leurs_donnees_d_essai():
    essai = (PAGES.parents[1] / "test" / "donnees-fictives.mjs").read_text(encoding="utf-8")
    for texte in list(SCRIPTS.values()) + [essai, FEUILLES]:
        assert not re.search(r"\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+|https?://(?!exemple\.invalid|www\.w3\.org/2000/svg)", texte)
    assert "Camille" in essai and "exemple.invalid" in essai

"""Les mots des deux fenêtres (Maison, pages) : le vocabulaire validé avec le croquis 226. Un mot par chose ; ni mode
d'emploi, ni geste, ni raccourci à l'écran. Un mot abandonné qui reviendrait dans un texte fait échouer l'essai."""
import re
import sys
from pathlib import Path

import pytest

FENETRE = Path(__file__).resolve().parents[1] / "fenetre"
sys.path.insert(0, str(FENETRE))
SOURCES = [f for f in sorted((FENETRE / "page").glob("*.js")) + sorted((FENETRE / "page" / "pages").glob("*.js")) + sorted((FENETRE / "page" / "explorer").glob("*.js"))
           if f.name not in ("maquette.js", "horaires.js")]      # fabriqués : le moteur du plan, sans texte, et la lecture des horaires du mur

ABANDONNES = [
    r"\bfils?\b(?! de l)", r"\bmaquette\b", r"\bportes?\b(?! d'entrée| déjà)", r"\btuiles?\b", r"\bpanneau\b", r"rendez-vous",
    r"\b(?:ce|cet|le|votre) (?:pc|portable)\b", r"cette machine", r"machine de code", r"\boui\b", r"\bnon\b(?! (?:suivi|connu|[a-zà-ÿ]+(?:ée?s?|ues?|ise?|ite?|[ai]bles?|ides?))\b)",
    r"\breli[ée]e?s?\b", r"\bjeter\b", r"\boublier\b", r"\bvider\b", r"\bgarder\b", r"\bgardez?\b", r"\brelire\b", r"\brégler\b", r"\brendre\b", r"\bécrire à\b", r"^chercher\b",
    r"injoignable", r"ne répond pas", r"\bun instant\b", r"n'a pas marché", r"\brien\b", r"toute la journée", r"douze mois", r"où le dire", r"qui vous êtes", r"a remarqué", r"position fraîche", r"dès qu'il revient",
    r"au même rythme", r"\bdemandez\b", r"\bchoisissez\b", r"\bcliquez\b", r"\bappuyez\b", r"\bglisse[rz]\b", r"double-clic", r"\bmolette\b", r"pour (?:ouvrir|fermer|tourner|zoomer)",
    r"\b(?:ctrl|maj|alt|super|échap|entrée) ?\+", r"\bsans navigateur\b", r"se (?:lisent|modifie|change|remplit) sur", r"\b(?:tu|ton|tes)\b",
]


def textes(source: str) -> list:
    """Les chaînes qui se lisent à l'écran : celles qui commencent par une majuscule, ou qui portent une espace ou un
    accent. Pas les commentaires, ni les noms de commandes et de classes, ni les tracés des pictogrammes, ni les sélecteurs."""
    code = "\n".join(re.sub(r"(^|\s)//.*$", "", l) for l in source.splitlines())
    trouves = [m.group(1).replace('\\"', '"') for m in re.finditer(r'"((?:[^"\\\n]|\\.)*)"', code)]
    return [t for t in trouves if re.search(r"^[A-ZÀ-Ý]|[ à-ÿ]", t) and not re.match(r"^M[\d. ]|^[.#]", t) and t != "use strict"]


def refuse(texte: str):
    return next((m for m in ABANDONNES if re.search(m, texte.strip(), re.IGNORECASE)), None)


@pytest.mark.parametrize("fichier", SOURCES, ids=lambda f: f.parent.name + "/" + f.name)
def test_aucun_mot_abandonne_dans_les_textes(fichier):
    fautes = [(t, refuse(t)) for t in textes(fichier.read_text(encoding="utf-8")) if refuse(t)]
    assert fautes == []


def test_les_titres_de_la_colonne_et_la_question_native_suivent_le_vocabulaire():
    from igor_fenetre import question, table
    for p in table.lire(str(FENETRE / "page" / "pages")).entrees:
        assert refuse(p["titre"]) is None, p["titre"]
    for t in question.textes("fil", {"titre": "x"}) + question.textes("memoire", {"nombre": 3}):
        assert not re.search(r"\bfils?\b", t or ""), t


def test_l_essai_voit_bien_un_mot_abandonne():
    for t in ("Nouveau fil", "Ce PC n'est plus reconnu", "Rien ce jour-là.", "Ctrl + N : une nouvelle note.", "Jeter ?", "Par porte", "Igor est injoignable.", "Oui", "Non", "Non merci"):
        assert refuse(t), t
    for t in ("Porte d'entrée", "Au fil de l'eau", "Règles non lues", "État non connu", "Un fichier porte déjà ce nom", "Enregistrer", "Supprimer", "Action non autorisée", "Message", "Aucun rappel", "Mémoire effacée"):
        assert refuse(t) is None, t
    assert textes('el("div", "li", "Aucun rappel"); I.demander("fil_supprimer"); // "Nouveau fil"') == ["Aucun rappel"]


def test_les_textes_sont_courts_et_un_bouton_est_un_verbe():
    """Un bouton : un verbe à l'infinitif (« Enregistrer »), ou un nom de ce qu'il crée ou montre, sans point final."""
    permis = {"Tout effacer", "Aujourd'hui", "Corbeille", "Nouvelle", "Nouvelle note", "Nouvelle liste", "Nouveau rappel", "Nouvel événement", "Terminal", "Tout mettre à jour"}
    for f in SOURCES:
        if f.parent.name != "pages":
            continue
        for t in re.findall(r'(?:I\.)?bouton\("([^"]+)"', f.read_text(encoding="utf-8")):
            assert t in permis or re.match(r"[A-Z]\w*(?:er|ir|re)\b", t), (f.name, t)
            assert not t.endswith((".", "…")), (f.name, t)

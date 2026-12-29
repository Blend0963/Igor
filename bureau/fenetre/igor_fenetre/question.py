"""La question native d'Igor : « Supprimer cette conversation ? », « Tout effacer la mémoire ? ». Une petite fenêtre, sans moteur web.

Elle est lancée par le SERVICE d'Igor (igor_bureau/question.py), HORS de la cloison de la fenêtre « Igor » : ni la
page, ni l'hôte de la fenêtre ne peuvent l'ouvrir eux-mêmes, la remplir ou y cliquer. C'est le service qui exécute le
geste, et seulement sur la réponse de ce programme-ci.

    python3 -P -m igor_fenetre.question fil|memoire|action      (le détail arrive sur l'entrée, en une ligne de JSON)

  - `fil` : `{"titre": "…"}`. Le titre est celui que le service a lu au site ; il est montré en TEXTE BRUT (aucun
    balisage n'est interprété), sur une ligne, borné. Le bouton par défaut est « Annuler ».
  - `action` : `{"question": "…"}`, écrite par le site d'Igor (« Éteindre « vm » ? »), en texte brut elle aussi.
  - `memoire` : `{"nombre": n}`. Il faut taper EFFACER ; le bouton « Tout effacer » reste éteint sinon.
Réponse, sur la sortie : `{"reponse": true}` ou `{"reponse": "<le mot tapé>"}` ; refus, fermeture, minute passée : rien.
Le titre de la fenêtre est « Igor », jamais celui du fil. Rien n'est écrit, rien n'est journalisé.
"""
import json
import os
import sys

SORTES = ("fil", "memoire", "action")
DELAI_S = 50
ENTREE_MAX = 2048
TITRE_MAX = 80
QUESTION_MAX = 200
MOT = "EFFACER"
HABIT = ("QWidget { background: #272727; color: #ece7de; font-family: 'Barlow'; font-size: 15px; } "
         "QLabel#titre { font-family: 'Rubik'; font-size: 18px; font-weight: 600; } "
         "QLabel#fil { background: #232322; border-radius: 10px; padding: 10px 12px; font-family: 'Rubik'; } "
         "QLineEdit { background: #232322; border: 0; border-radius: 10px; padding: 8px 10px; font-family: 'Rubik'; } "
         "QPushButton { background: #373736; border: 0; border-radius: 20px; padding: 8px 18px; min-height: 24px; } "
         "QPushButton:disabled { color: #767168; } QPushButton:default { background: #232322; } QPushButton:focus { outline: 2px solid #f0bd63; }")


def detail_propre(sorte: str, ligne: str) -> dict | None:
    """Ce que le service a donné, relu : pour un fil son titre (une ligne, 80 signes), pour la mémoire un nombre."""
    try:
        d = json.loads(ligne)
    except (ValueError, RecursionError):
        return None
    if not isinstance(d, dict):
        return None
    if sorte == "fil":
        titre = d.get("titre")
        if set(d) != {"titre"} or not isinstance(titre, str):
            return None
        titre = "".join(c for c in titre if c.isprintable()).strip()[:TITRE_MAX]
        return {"titre": titre or "Sans titre"}
    if sorte == "action":
        question = d.get("question")
        if set(d) != {"question"} or not isinstance(question, str):
            return None
        question = "".join(c for c in question if c.isprintable()).strip()[:QUESTION_MAX]
        return {"question": question} if question else None
    nombre = d.get("nombre")
    if set(d) != {"nombre"} or isinstance(nombre, bool) or not isinstance(nombre, int) or not 0 <= nombre <= 1000000:
        return None
    return {"nombre": nombre}


def textes(sorte: str, detail: dict) -> tuple:
    """(question, ce qui est visé, explication, bouton). Le titre du fil et la question d'une action viennent d'ailleurs."""
    if sorte == "fil":
        return ("Supprimer cette conversation ?", detail["titre"], "Cette conversation et tous ses messages seront supprimés pour de bon, sur tous vos appareils.", "Supprimer")
    if sorte == "action":
        return (detail["question"], None, None, "Confirmer")
    n = detail["nombre"]
    return ("Tout effacer la mémoire d'Igor ?", None,
            ("Les %d souvenirs d'Igor seront effacés." % n if n > 1 else "Tous les souvenirs d'Igor seront effacés.") + " Cela ne se défait pas.\n\nPour confirmer, tapez EFFACER (en majuscules) :",
            "Tout effacer")


def demander(sorte: str, detail: dict):
    from PySide6.QtCore import Qt, QTimer
    from PySide6.QtGui import QGuiApplication
    from PySide6.QtWidgets import QApplication, QDialog, QHBoxLayout, QLabel, QLayout, QLineEdit, QPushButton, QVBoxLayout

    QGuiApplication.setDesktopFileName("igor-question")
    app = QApplication([sys.argv[0]])
    app.setApplicationName("igor-question")
    question, vise, explication, oui_texte = textes(sorte, detail)
    d = QDialog()
    d.setWindowTitle("Igor")                    # jamais le titre du fil : la barre et le sélecteur de fenêtres le montrent
    d.setStyleSheet(HABIT)
    boite = QVBoxLayout(d)
    boite.setContentsMargins(22, 20, 22, 16)
    boite.setSpacing(12)
    boite.setSizeConstraint(QLayout.SizeConstraint.SetFixedSize)        # taille fixe : le compositeur la laisse flottante

    def etiquette(texte, nom=None):
        e = QLabel(texte)
        e.setTextFormat(Qt.TextFormat.PlainText)        # rien n'est interprété : ni balise, ni lien
        e.setTextInteractionFlags(Qt.TextInteractionFlag.NoTextInteraction)
        e.setWordWrap(True)
        e.setFixedWidth(420)
        if nom:
            e.setObjectName(nom)
        boite.addWidget(e)
        return e

    etiquette(question, "titre")
    if vise is not None:
        etiquette(vise, "fil")
    if explication is not None:
        etiquette(explication)
    champ = None
    if sorte == "memoire":
        champ = QLineEdit()
        champ.setMaxLength(32)
        boite.addWidget(champ)
    # Deux moitiés égales : à gauche le geste, à droite « Annuler », qui a le clavier.
    rang = QHBoxLayout()
    oui, non = QPushButton(oui_texte), QPushButton("Annuler")
    for b in (oui, non):
        b.setAutoDefault(False)
        rang.addWidget(b, 1)
    boite.addLayout(rang)
    non.setDefault(True)
    oui.clicked.connect(d.accept)
    non.clicked.connect(d.reject)
    if champ is not None:
        oui.setEnabled(False)
        champ.textChanged.connect(lambda t: oui.setEnabled(t == MOT))
        champ.setFocus()
    else:
        non.setFocus()
    QTimer.singleShot(DELAI_S * 1000, d.reject)       # sans réponse : refermée, c'est un refus
    if d.exec() != QDialog.DialogCode.Accepted:
        return None
    return champ.text() if champ is not None else True


def main(argv) -> int:
    if len(argv) != 1 or argv[0] not in SORTES:
        print("usage : igor-question fil|memoire|action (le détail sur l'entrée)", file=sys.stderr)
        return 2
    detail = detail_propre(argv[0], sys.stdin.readline(ENTREE_MAX))
    if detail is None:
        return 2
    reponse = demander(argv[0], detail)
    if reponse is not None:
        sys.stdout.write(json.dumps({"reponse": reponse}) + "\n")
    sys.stdout.flush()
    # Sortie franche : la réponse est écrite, et le démontage de Qt (qui peut échouer à la fermeture) ne change pas le code rendu.
    os._exit(1 if reponse is None else 0)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

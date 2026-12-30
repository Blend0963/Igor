"""BANC SEULEMENT : le vrai composant du terminal (terminal_natif.py), sans écran ni page. La taille sous laquelle il ne se
montre pas, Entrée retenue après que la page a écrit ou pris le clavier, le collage de plusieurs lignes.

    PYTHONPATH=bureau/fenetre python3 essai-terminal.py /chemin/igor-terminal        (lancé par banc-homelab.sh)
"""
import fcntl
import os
import sys
import time
import tty

os.environ["QT_QPA_PLATFORM"] = "offscreen"
from PySide6.QtCore import QEvent, Qt  # noqa: E402
from PySide6.QtGui import QGuiApplication, QKeyEvent  # noqa: E402
from PySide6.QtTest import QTest  # noqa: E402
from PySide6.QtWidgets import QApplication, QMainWindow, QWidget  # noqa: E402

from igor_fenetre import terminal_natif  # noqa: E402

app, rate, sur = QApplication([]), 0, [False]


class Vue(QWidget):
    def zoomFactor(self):
        return 1.0


def dire(vrai, quoi):
    global rate
    rate += not vrai
    print(f"  {'ok  ' if vrai else 'RATÉ'} {quoi}")


def attendre(s):
    fin = time.monotonic() + s
    while time.monotonic() < fin:
        app.processEvents()
        time.sleep(0.01)


fenetre = QMainWindow()
vue = Vue(fenetre)
vue.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
fenetre.setCentralWidget(vue)
fenetre.resize(1000, 700)
t = terminal_natif.Terminal(terminal_natif.charger(sys.argv[1]), sys.argv[1], vue, "/absente", lambda: sur[0])
fd = t.attache._fd
tty.setraw(fd)
fcntl.fcntl(fd, fcntl.F_SETFL, fcntl.fcntl(fd, fcntl.F_GETFL) | os.O_NONBLOCK)
fenetre.show()
fenetre.activateWindow()
t._quelqu_un(True)
attendre(0.3)


def recu():
    attendre(0.15)
    try:
        return os.read(fd, 65536)
    except BlockingIOError:
        return b""


def touche(cle, mods=Qt.KeyboardModifier.NoModifier, texte="", repete=False):
    app.sendEvent(QApplication.focusWidget() or vue, QKeyEvent(QEvent.Type.KeyPress, cle, mods, texte, repete))


ENTREE = (Qt.Key.Key_Return, Qt.KeyboardModifier.NoModifier, "\r")
CTRL, MAJ = Qt.KeyboardModifier.ControlModifier, Qt.KeyboardModifier.ShiftModifier
vue.setFocus()
for l, h in ((60, 24), (399, 300), (600, 119)):
    t.placer((0, 0, l, h))
    t.prendre_le_clavier()
    dire(not t.composant.isVisible() and not t.a_le_clavier(), f"{l} x {h} : ni affiché, ni clavier")
t.placer((700, 0, 600, 300))
dire(not t.composant.isVisible(), "un cadre qui déborde de la fenêtre : c'est ce qu'on en voit qui compte")
t._veut_clavier = False
t.placer((0, 0, 400, 120))
dire(t.composant.isVisible(), "400 x 120 : affiché")
recu()

t.prendre_le_clavier()
dire(t.a_le_clavier(), "la page lui donne le clavier")
touche(*ENTREE)
touche(Qt.Key.Key_M, CTRL, "\r")
touche(Qt.Key.Key_J, CTRL, "\n")
touche(Qt.Key.Key_A, texte="a")
dire((r := recu()) == b"a", f"juste après : Entrée, Ctrl+M et Ctrl+J n'envoient rien, une lettre passe ({r})")
attendre(0.8)
touche(*ENTREE, True)
dire(recu() == b"", "Entrée restée enfoncée ne part pas non plus une fois l'instant passé")
touche(*ENTREE)
dire(recu() == b"\r", "Entrée tapée ensuite part")
t.prendre_le_clavier()
touche(*ENTREE)
dire(recu() == b"\r", "le clavier déjà là : la page qui le redemande ne retient rien")
t.retenir_entree(40)
touche(*ENTREE)
dire(recu() == b"", "pendant que la page fait écrire une ligne, Entrée attend")
cible = QApplication.focusWidget()
QTest.mouseClick(cible, Qt.MouseButton.LeftButton)
recu()
touche(*ENTREE)
dire(recu() == b"\r", "un vrai clic dans le terminal la rend")

colle = lambda: touche(Qt.Key.Key_V, CTRL | MAJ)  # noqa: E731
QGuiApplication.clipboard().setText("un")
colle()
dire(recu() == b"un" and t._question is None, "une ligne sans retour se colle sans question")
QGuiApplication.clipboard().setText("un\ndeux\n")
colle()
dire(recu() == b"" and t._question is not None and t._question.text() == "Coller 2 lignes ?", "deux lignes, sans collage encadré : une question")
t._question.reject()
attendre(0.1)
fenetre.activateWindow()                # le compositeur le fait ; ici, personne
dire(recu() == b"" and t._question is None and t.a_le_clavier(), "« Annuler » : rien n'est collé, le clavier revient")
touche(Qt.Key.Key_Insert, MAJ)
dire(recu() == b"" and t._question is not None, "Maj + Inser : la même question")
next(b for b in t._question.buttons() if b.text() == "Coller").click()
attendre(0.1)
fenetre.activateWindow()
dire((r := recu()).replace(b"\r", b"\n").startswith(b"un\ndeux"), f"« Coller » : le texte part ({r})")
colle()
t.arreter()
dire(t._question is None and not t.composant.isVisible(), "l'écran se verrouille : la question s'en va avec le terminal")
t._quelqu_un(True)
t.placer((0, 0, 400, 120))
t.composant.setFocus()
sur[0] = True
colle()
dire((r := recu()).replace(b"\r", b"\n").startswith(b"un\ndeux") and t._question is None, f"avec le collage encadré : pas de question ({r})")
sys.stdout.flush()
os._exit(1 if rate else 0)

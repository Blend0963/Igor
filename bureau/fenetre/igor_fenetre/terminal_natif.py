"""Le terminal de la fenêtre « Homelab » : un vrai composant de Qt (QTermWidget, le moteur de Konsole), posé PAR-DESSUS la
page, à la place que la page lui laisse. La page n'en voit pas un octet et n'y écrit rien.

Il est chargé d'une petite bibliothèque (fenetre/terminal/igor_terminal.cpp) dont le dossier est fixé à l'installation.
Aucun programme n'est lancé d'ici : le bout « programme » de son pseudo-terminal part à igor-poste, hors de la cloison
(pont_poste.py `Attache`), qui y branche tmux. Sans personne au bout, il reste caché : jamais un écran mort.
"""
import ctypes
import os
import time

import shiboken6
from PySide6.QtCore import QEvent, QMetaObject, QObject, Qt, QRect, Signal, Slot
from PySide6.QtGui import QGuiApplication
from PySide6.QtWidgets import QApplication, QMessageBox, QWidget

from .pont_poste import ENTREE_S, HAUTEUR_MIN, LARGEUR_MIN, Attache

POLICE = b"JetBrains Mono"
FOND = "#1c1c1b"           # celui de terminal/Igor.colorscheme
TAILLE, TAILLE_MIN, TAILLE_MAX = 14, 9, 28
CTRL, MAJ = Qt.KeyboardModifier.ControlModifier, Qt.KeyboardModifier.ShiftModifier
TOUCHES = Qt.Key
# Les touches que le terminal ne reçoit pas : celles de la page (`terminalRaccourci`), puis les siennes propres.
DE_LA_PAGE = {(CTRL, TOUCHES.Key_K): "rechercher", (None, TOUCHES.Key_F11): "plein", (CTRL, TOUCHES.Key_Tab): "onglet_suivant",
              (CTRL | MAJ, TOUCHES.Key_Backtab): "onglet_precedent", (CTRL | MAJ, TOUCHES.Key_Tab): "onglet_precedent"}
D_ICI = {(CTRL | MAJ, TOUCHES.Key_C): "copyClipboard", (CTRL | MAJ, TOUCHES.Key_V): "coller", (MAJ, TOUCHES.Key_Insert): "coller"}
# Ce qui envoie la ligne : Entrée, et ses équivalents au clavier (Ctrl + M, Ctrl + J, et Ctrl + O sous bash).
ENVOI = {TOUCHES.Key_Return, TOUCHES.Key_Enter}
ENVOI_CTRL = {TOUCHES.Key_M, TOUCHES.Key_J, TOUCHES.Key_O}
TAILLES = {(CTRL, TOUCHES.Key_Plus): 1, (CTRL | MAJ, TOUCHES.Key_Plus): 1, (CTRL, TOUCHES.Key_Equal): 1, (CTRL, TOUCHES.Key_Minus): -1, (CTRL, TOUCHES.Key_0): 0, (CTRL, TOUCHES.Key_Agrave): 0}      # « à » : le zéro d'un clavier français


def charger(dossier: str):
    """La bibliothèque, ou None (fenêtre sans terminal). `dossier` : celui du paquet igor-terminal, un chemin absolu."""
    if not dossier.startswith("/") or not os.path.isfile(os.path.join(dossier, "lib", "libigor-terminal.so")):
        return None
    b = ctypes.CDLL(os.path.join(dossier, "lib", "libigor-terminal.so"))
    b.igor_terminal_neuf.restype = ctypes.c_void_p
    b.igor_terminal_neuf.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_int]
    b.igor_terminal_police.restype, b.igor_terminal_police.argtypes = None, [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
    b.igor_terminal_brancher.restype, b.igor_terminal_brancher.argtypes = ctypes.c_int, [ctypes.c_void_p]
    return b


class Terminal(QObject):
    raccourci = Signal(str)         # une touche tapée dans le terminal et qui est pour la page
    _branche = Signal(bool)         # du fil qui tient la connexion vers celui de Qt

    def __init__(self, biblio, dossier: str, vue: QWidget, prise: str, collage_sur=lambda: False):
        super().__init__(vue)
        self._b, self._vue, self.taille = biblio, vue, TAILLE
        parent = vue.parentWidget()
        self._p = biblio.igor_terminal_neuf(shiboken6.getCppPointer(parent)[0], os.path.join(dossier, "couleurs").encode(), POLICE, self.taille)
        self.composant = shiboken6.wrapInstance(self._p, QWidget)
        self.composant.setStyleSheet(f"background:{FOND}")         # le reste d'une colonne ou d'une ligne, sans quoi il prend la couleur de la fenêtre
        self.composant.hide()
        for w in (self.composant, *self.composant.findChildren(QWidget)):
            w.installEventFilter(self)
        self._cadre, self._vivant, self._veut_clavier = None, False, False
        self._entree_des, self._entree_tenue, self._collage_sur, self._question = 0.0, False, collage_sur, None
        fd = biblio.igor_terminal_brancher(self._p)
        if fd < 0:
            raise OSError("pas de pseudo-terminal")
        self._branche.connect(self._quelqu_un, Qt.ConnectionType.QueuedConnection)
        self.attache = Attache(prise, fd, self._branche.emit)

    # ----- le brancher, le cacher -----
    def lancer(self) -> None:
        self.attache.lancer()

    def arreter(self) -> None:
        """Écran verrouillé : caché, et détaché de tmux (qui, lui, continue)."""
        self._cadre = None
        if self._question is not None:
            self._question.reject()
        self._montrer()
        self.attache.arreter()

    @Slot(bool)
    def _quelqu_un(self, oui: bool) -> None:
        self._vivant = oui
        self._montrer()

    # ----- sa place -----
    def placer(self, cadre) -> None:
        """`cadre` : (x, y, l, h) dans la page, ou None pour le cacher."""
        self._cadre = cadre
        self._montrer()

    def place(self) -> bool:
        return self._cadre is not None

    def _montrer(self) -> None:
        z = self._vue.zoomFactor()          # la page compte en pixels CSS
        r = QRect(*(round(v * z) for v in self._cadre)).intersected(self._vue.rect()) if self._cadre else QRect()
        if not self._vivant or r.width() < LARGEUR_MIN or r.height() < HAUTEUR_MIN:
            if self.a_le_clavier():
                self._veut_clavier = self._cadre is not None        # tmux revient : le clavier aussi ; caché par la page : c'est elle qui le rendra
                self._vue.setFocus()
            self.composant.hide()
            return
        self.composant.setGeometry(r.translated(self._vue.pos()))
        self.composant.show()
        self.composant.raise_()
        if self._veut_clavier:
            self.prendre_le_clavier()

    def prendre_le_clavier(self) -> None:
        self._veut_clavier = not self.composant.isVisible()
        if not self._veut_clavier and not self.a_le_clavier():
            self.retenir_entree(ENTREE_S)       # une Entrée déjà en route était pour la page
            self.composant.setFocus()

    def retenir_entree(self, secondes: float) -> None:
        """Entrée n'envoie rien pendant ces secondes (pont_poste.py, « ENTRÉE ») ; un clic dans le terminal la rend."""
        self._entree_des = time.monotonic() + secondes

    def a_le_clavier(self) -> bool:
        w = QApplication.focusWidget()
        return w is not None and (w is self.composant or self.composant.isAncestorOf(w))

    def dessous(self, point) -> bool:
        """Ce point de la fenêtre est-il sur le terminal montré ?"""
        return self.composant.isVisible() and self.composant.geometry().contains(point)

    def regler_taille(self, sens: int) -> None:
        self.taille = TAILLE if sens == 0 else min(TAILLE_MAX, max(TAILLE_MIN, self.taille + sens))
        self._b.igor_terminal_police(self._p, POLICE, self.taille)

    # ----- ses touches -----
    def _coller(self) -> None:
        """Un programme sans « collage encadré » (csh, `cat`, un vieux Python) lance chaque ligne collée : alors on demande."""
        texte = QGuiApplication.clipboard().text()
        if self._question is not None:
            return
        if self._collage_sur() or not any(c in texte for c in "\r\n"):
            QMetaObject.invokeMethod(self.composant, "pasteClipboard")
            return
        n = len(texte.splitlines())
        q = self._question = QMessageBox(QMessageBox.Icon.NoIcon, "Homelab", f"Coller {n} lignes ?" if n > 1 else "Coller 1 ligne avec son retour à la ligne ?", parent=self._vue.window())
        q.setInformativeText("Le programme du terminal peut exécuter chaque ligne aussitôt")
        q.setStyleSheet("QWidget{background:#2b2b29;color:#eae5dc;font:15px 'Barlow'}QPushButton{padding:8px 18px;border-radius:14px;background:#3a3936}QPushButton:focus{background:#4a4945}")
        oui, non = q.addButton("Coller", QMessageBox.ButtonRole.AcceptRole), q.addButton("Annuler", QMessageBox.ButtonRole.RejectRole)
        q.setDefaultButton(non)
        q.setEscapeButton(non)

        def fini(*_):
            accepte, self._question = q.clickedButton() is oui, None
            q.deleteLater()
            if self.composant.isVisible():
                self.composant.setFocus()
                if accepte and QGuiApplication.clipboard().text() == texte:
                    QMetaObject.invokeMethod(self.composant, "pasteClipboard")
        q.finished.connect(fini)
        q.open()

    def _envoi_retenu(self, e) -> bool:
        """Entrée, trop tôt après que la page a écrit ou pris le clavier ; et ses répétitions, si elle reste enfoncée."""
        if not (e.key() in ENVOI or (e.key() in ENVOI_CTRL and e.modifiers() & CTRL) or e.text() in ("\r", "\n")):
            return False
        if not (e.isAutoRepeat() and self._entree_tenue):
            self._entree_tenue = time.monotonic() < self._entree_des
        return self._entree_tenue

    def eventFilter(self, objet, e):
        if e.type() == QEvent.Type.MouseButtonPress and e.spontaneous():
            self._entree_des = 0.0
        if e.type() == QEvent.Type.KeyPress and self._envoi_retenu(e):
            return True
        if e.type() not in (QEvent.Type.KeyPress, QEvent.Type.ShortcutOverride):
            return False
        mods = e.modifiers() & ~Qt.KeyboardModifier.KeypadModifier
        touche = (mods if mods != Qt.KeyboardModifier.NoModifier else None, e.key())
        if touche not in DE_LA_PAGE and touche not in D_ICI and touche not in TAILLES:
            return False
        if e.type() == QEvent.Type.ShortcutOverride:
            e.accept()              # pas un raccourci de Qt : la touche revient aussitôt, en KeyPress
        elif touche in TAILLES:
            self.regler_taille(TAILLES[touche])
        elif touche in D_ICI:
            if D_ICI[touche] == "coller":
                self._coller()
            else:
                QMetaObject.invokeMethod(self.composant, D_ICI[touche])
        else:
            self.raccourci.emit(DE_LA_PAGE[touche])
        return True

"""L'hôte de la fenêtre « Igor » : les pages d'Igor (Fils, Mémoire, Agenda, Notes…), une page = un document embarqué.

Le même moteur durci que la fenêtre Maison (hote.py : table fixe de fichiers servie par `igor://pages/…`, barrage de
toute autre demande, aucune fenêtre fille, aucun téléchargement, aucune permission, profil sans disque, bac à sable de
Chromium jamais coupé), sa propre cloison (igor-fenetre.sh : ni réseau, ni dossier personnel, et du service la SEULE
prise des pages). En plus :
  - la page ne navigue qu'entre les documents de la table (`pages.json`) ; aucun lien ne s'ouvre ;
  - le pont (pont_pages.py) ne relaie que les commandes du document AFFICHÉ (l'adresse du cadre principal, telle que
    l'hôte la connaît : jamais ce que la page prétend), et le service refait ce tri ;
  - supprimer un fil et tout effacer la mémoire passent par une fenêtre NATIVE (`Accord`), hors de la page ;
  - écran verrouillé : la page est remplacée par une page vide, toute confirmation ouverte est annulée ; rien n'est gardé.
Titre de la fenêtre : « Igor », jamais un titre de fil ni de note. Rien n'est écrit sur le disque, rien n'est journalisé.
"""
import os
import re
import socket
import sys
import threading

from PySide6.QtCore import QObject, Qt, QTimer, QUrl, Signal, Slot
from PySide6.QtGui import QGuiApplication
from PySide6.QtNetwork import QLocalServer
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QInputDialog, QLineEdit, QMainWindow, QMessageBox

from . import hote, table
from .pont import REFUS
from .pont_pages import PontPages

HOTE = "pages"
POLITIQUE = hote.POLITIQUE.replace(b"igor://maison", b"igor://pages")
VIDE = QUrl("igor://pages/vide.html")
ACCUEIL = "fils.html"
EN_COURS_MAX = 6
DELAI_ACCORD_S = 60         # une confirmation sans réponse se referme seule : c'est un refus
MESSAGE = re.compile(rb"^pages(?: ([a-z]{3,12}))?(?: ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?\n$")
HABIT = ("QWidget { background: #202020; color: #ece7de; font-family: 'Barlow'; font-size: 15px; } "
         "QLineEdit { background: #171717; border: 0; border-radius: 10px; padding: 8px 10px; font-family: 'Rubik'; } "
         "QPushButton { background: #343434; border: 0; border-radius: 12px; padding: 8px 18px; min-width: 96px; } "
         "QPushButton:default { background: #171717; } QPushButton:focus { outline: 2px solid #f0bd63; }")
# Les textes des confirmations sont FIXES : rien de ce que dit la page ou le site n'y entre.
QUESTIONS = {
    "fil_supprimer": ("Supprimer ce fil ?", "Le fil ouvert dans la fenêtre Igor et tous ses messages seront supprimés pour de bon, sur tous vos appareils."),
    "memoire_effacer_confirmer": ("Tout effacer la mémoire d'Igor ?", "Tous les souvenirs d'Igor seront effacés. Cela ne se défait pas.\n\nPour confirmer, tapez EFFACER (en majuscules) :"),
}


def adresse(document: str) -> QUrl:
    return QUrl("igor://pages/" + document)


class Accord(QObject):
    """La confirmation hors de la page : une fenêtre native, à texte fixe. Appelée depuis le fil qui attend le service,
    montrée dans le fil de Qt. Jamais offerte à la page (cet objet n'est pas publié sur le pont)."""
    _demandee = Signal(str, object)

    def __init__(self, fenetre):
        super().__init__(fenetre)
        self._fenetre = fenetre
        self._ouverte = None
        self._demandee.connect(self._montrer, Qt.ConnectionType.QueuedConnection)

    def __call__(self, commande):
        boite = {"fini": threading.Event(), "reponse": None}
        self._demandee.emit(commande, boite)
        boite["fini"].wait(DELAI_ACCORD_S + 10)
        return boite["reponse"]

    def annuler(self) -> None:
        if self._ouverte is not None:
            self._ouverte.reject()

    @Slot(str, object)
    def _montrer(self, commande, boite):
        try:
            if commande in QUESTIONS and not self._fenetre.verrouillee():
                boite["reponse"] = self._demander(commande)
        except RuntimeError:
            boite["reponse"] = None
        finally:
            self._ouverte = None
            boite["fini"].set()

    def _demander(self, commande):
        titre, texte = QUESTIONS[commande]
        if commande == "memoire_effacer_confirmer":
            d = QInputDialog(self._fenetre)
            d.setInputMode(QInputDialog.InputMode.TextInput)
            d.setTextEchoMode(QLineEdit.EchoMode.Normal)
            d.setLabelText(titre + "\n\n" + texte)
            d.setOkButtonText("Tout effacer")
            d.setCancelButtonText("Annuler")
        else:
            d = QMessageBox(self._fenetre)
            d.setText(titre)
            d.setInformativeText(texte)
            oui = d.addButton("Supprimer", QMessageBox.ButtonRole.DestructiveRole)
            non = d.addButton("Annuler", QMessageBox.ButtonRole.RejectRole)
            d.setDefaultButton(non)
            d.setEscapeButton(non)
        d.setWindowTitle("Igor")
        d.setStyleSheet(HABIT)
        d.setWindowModality(Qt.WindowModality.WindowModal)
        self._ouverte = d
        QTimer.singleShot(DELAI_ACCORD_S * 1000, d, d.reject)
        resultat = d.exec()
        if commande == "memoire_effacer_confirmer":
            return d.textValue() if resultat == QInputDialog.DialogCode.Accepted else None
        return d.clickedButton() is oui


class PasserellePages(QObject):
    """Le seul objet offert à la page : `demander(n, json)` répond par `repondu(n, json)` ; `flux(n, json)` porte les
    morceaux d'une réponse d'Igor ; `pret()` ; les signaux `session` et `montrer(page, fil)`. Rien d'interne n'y est."""
    repondu = Signal(int, str)
    flux = Signal(int, str)
    session = Signal(bool)
    montrer = Signal(str, str)

    def __init__(self, pont: PontPages, document, attendu, parent=None):
        super().__init__(parent)
        self._pont = pont
        self._document = document           # une fonction : le document affiché, vu de l'hôte
        self._attendu = attendu             # une fonction : (page, fil) à montrer une fois la page prête, ou None
        self._places = threading.BoundedSemaphore(EN_COURS_MAX)
        self._relais = hote.Relais()        # sans parent Qt : il n'est l'enfant d'aucun objet publié
        self._relais_flux = hote.Relais()
        self._relais.fini.connect(self.repondu, Qt.ConnectionType.QueuedConnection)
        self._relais_flux.fini.connect(self.flux, Qt.ConnectionType.QueuedConnection)

    @Slot(int, str)
    def demander(self, n, texte):
        document = self._document()
        if not self._places.acquire(blocking=False):
            self.repondu.emit(n, '{"ok":false,"erreur":"occupe"}')
            return
        relais, relais_flux = self._relais, self._relais_flux

        def faire():
            try:
                reponse = self._pont.demander(texte, document, lambda ligne: relais_flux.fini.emit(n, ligne))
            except Exception:  # noqa: BLE001 - rien de la demande ne remonte
                reponse = REFUS
            finally:
                self._places.release()
            relais.fini.emit(n, reponse)

        threading.Thread(target=faire, daemon=True).start()

    @Slot()
    def pret(self):
        attendu = self._attendu()
        if attendu:
            self.montrer.emit(attendu[0], attendu[1])


class FenetrePages(QMainWindow):
    _session_lue = Signal(object)

    def __init__(self, dossier: str, prise: str, page=None, fil=None):
        super().__init__()
        self.setWindowTitle("Igor")             # jamais un titre de fil ni de note : la barre et le sélecteur le montrent
        self.resize(1280, 820)
        self._table = table.lire(dossier)
        self._verrouillee = False
        self._ferme = False
        self._lecture = threading.Lock()
        self._fil = None                        # un fil à montrer dès que la page « fils » est prête (une fois)
        self._courant = self._document_de(page) or ACCUEIL

        class Page(hote.Page):
            permises = tuple(adresse(d) for d in self._table.documents) + (VIDE,)

        fabriques = {"/table.js": table.script(dossier).encode()}
        fichiers = hote.Fichiers(hote.lire_fichiers(dossier, self._table.fichiers, fabriques), self, HOTE, self._table.fichiers, POLITIQUE)
        self.profil, self.barrage, self.page = hote.moteur(self, fichiers, hote.Barrage(self, HOTE), Page)
        self.accord = Accord(self)
        self._pont = PontPages(prise, self._table.commandes, confirmer=self.accord)
        self.passerelle = PasserellePages(self._pont, self._affiche, self._a_montrer, self)
        self.passerelle.destroyed.connect(self._pont_detruit)
        self.canal = QWebChannel(self)
        self.canal.registerObject("pont", self.passerelle)
        self.page.setWebChannel(self.canal)
        self.page.urlChanged.connect(self._change)

        self.vue = QWebEngineView(self)
        self.vue.setPage(self.page)
        self.vue.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.setCentralWidget(self.vue)
        self.setStyleSheet(f"background:{hote.FOND}")
        self._fil = fil if self._courant == "fils.html" else None
        self.page.load(adresse(self._courant))

        self._session_lue.connect(self._appliquer_session, Qt.ConnectionType.QueuedConnection)
        self._minuterie = QTimer(self)
        self._minuterie.setInterval(2000)
        self._minuterie.timeout.connect(self._lire_session)
        self._minuterie.start()

    def _document_de(self, page):
        return page + ".html" if isinstance(page, str) and page + ".html" in self._table.documents else None

    def verrouillee(self) -> bool:
        return self._verrouillee

    def _affiche(self):
        """Le document du cadre principal, tel que l'hôte le connaît (jamais ce que la page dit d'elle-même)."""
        url = self.page.url()
        document = url.path()[1:]
        return document if url.scheme() == "igor" and url.host() == HOTE and document in self._table.documents and not self._verrouillee else None

    def _a_montrer(self):
        fil, self._fil = self._fil, None
        return ("fils", fil) if fil and self._affiche() == "fils.html" else None

    def _change(self, url):
        document = url.path()[1:]
        if url.host() == HOTE and document in self._table.documents:
            self._courant = document

    def _lire_session(self):
        if not self._lecture.acquire(blocking=False):
            return

        def faire():
            try:
                self._session_lue.emit(self._pont.session_verrouillee())
            finally:
                self._lecture.release()

        threading.Thread(target=faire, daemon=True).start()

    @Slot(object)
    def _appliquer_session(self, verrouillee):
        if verrouillee is None or verrouillee == self._verrouillee:
            return
        self._verrouillee = verrouillee
        # D'abord la page est REMPLACÉE (plus rien d'un fil, d'une note, d'un compte dans le moteur) et toute
        # confirmation ouverte est annulée ; ensuite seulement la page est prévenue (cela peut échouer : pont détruit).
        if verrouillee:
            self.accord.annuler()
        self.page.load(VIDE if verrouillee else adresse(self._courant))
        try:
            self.passerelle.session.emit(verrouillee)
        except RuntimeError:
            self._pont_detruit()

    @Slot()
    def _pont_detruit(self, *_):
        if self._ferme:
            return
        self._ferme = True
        try:
            self.accord.annuler()
            self.page.load(VIDE)
        except RuntimeError:
            pass
        QTimer.singleShot(0, QApplication.quit)

    def montrer(self, page, fil) -> None:
        """Un second lancement : la même fenêtre revient devant, sur la page (et le fil) demandés."""
        document = self._document_de(page)
        if document:
            self._fil = fil if document == "fils.html" else None
            if self._verrouillee:
                self._courant = document
            elif document != self._affiche():
                self.page.load(adresse(document))
            elif self._fil:
                try:
                    self.passerelle.montrer.emit("fils", self._fil)
                except RuntimeError:
                    return self._pont_detruit()
                self._fil = None
        self.setWindowState(self.windowState() & ~Qt.WindowState.WindowMinimized)
        self.show()
        self.raise_()
        self.activateWindow()


def dossier_instance() -> str:
    execution = os.environ.get("XDG_RUNTIME_DIR") or ""
    if not execution.startswith("/"):
        raise OSError("XDG_RUNTIME_DIR manque")
    return os.path.join(execution, "igor-fenetre-pages")


def deja_ouverte(page, fil) -> bool:
    """Une fenêtre est-elle déjà là ? Si oui, elle reçoit la demande (un nom de page, un identifiant de fil, rien d'autre)."""
    try:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(2)
        s.connect(os.path.join(dossier_instance(), "pages.sock"))
        s.sendall(b"pages" + (b" " + page.encode() if page else b"") + (b" " + fil.encode() if fil else b"") + b"\n")
        s.close()
        return True
    except OSError:
        return False


def ecouter_instance(fenetre: FenetrePages) -> QLocalServer:
    dossier = dossier_instance()
    os.makedirs(dossier, mode=0o700, exist_ok=True)
    os.chmod(dossier, 0o700)
    chemin = os.path.join(dossier, "pages.sock")
    serveur = QLocalServer(fenetre)
    serveur.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)
    QLocalServer.removeServer(chemin)
    serveur.listen(chemin)

    def recevoir():
        c = serveur.nextPendingConnection()
        if c is None:
            return

        def lire():
            m = MESSAGE.match(bytes(c.readAll().data())[:64])
            c.close()
            if m:
                fenetre.montrer(m.group(1).decode() if m.group(1) else None, m.group(2).decode() if m.group(2) else None)

        c.readyRead.connect(lire)
        c.disconnected.connect(c.deleteLater)
        if c.bytesAvailable():
            lire()

    serveur.newConnection.connect(recevoir)
    return serveur


def lancer(page, fil, dossier: str, prise: str) -> int:
    hote.declarer_schema()
    QGuiApplication.setDesktopFileName("igor-pages")        # l'identifiant de la fenêtre pour Hyprland
    app = QApplication([sys.argv[0]])                       # aucune option de la ligne de commande ne va à Qt
    app.setApplicationName("igor-pages")
    fenetre = FenetrePages(dossier, prise, page, fil)
    fenetre._instance = ecouter_instance(fenetre)
    fenetre.show()
    return app.exec()

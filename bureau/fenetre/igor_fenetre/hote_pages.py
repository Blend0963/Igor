"""L'hôte de la fenêtre « Igor » : les pages d'Igor (Fils, Mémoire, Agenda, Notes…), une page = un document embarqué.

Le même moteur durci que la fenêtre Maison (hote.py : table fixe de fichiers servie par `igor://pages/…`, barrage de
toute autre demande, aucune fenêtre fille, aucun téléchargement, aucune permission, profil sans disque, bac à sable de
Chromium jamais coupé), sa propre cloison (igor-fenetre.sh : ni réseau, ni dossier personnel, et du service la SEULE
prise des pages). En plus :
  - la page ne navigue qu'entre les documents de la table (`pages.json`) ; aucun lien ne s'ouvre ;
  - le pont (pont_pages.py) ne relaie que les commandes du document AFFICHÉ : le dernier que l'hôte a lui-même SERVI
    au cadre principal (`Servi`), jamais l'adresse de la page (que `history.replaceState` change sans rien demander) ni
    ce qu'elle prétend ; le service refait ce tri. Cela arrête une page fautive ; un moteur web ENTIÈREMENT pris peut
    aller à une autre page de la table et a alors ses commandes (voir pont_pages.py) ;
  - supprimer un fil et tout effacer la mémoire : la question est posée par le SERVICE, dans sa propre fenêtre, hors de
    cette cloison (igor_bureau/question.py). Cet hôte n'a aucune fenêtre de confirmation et ne peut donner aucun accord ;
  - écran verrouillé, ou service muet trois lectures de suite : la page est remplacée par une page vide ; rien n'est gardé.
  - la page « Téléphone » montre la carte d'Igor dans une vue À PART (carte_lieu.py), seule à joindre Mapbox : la page dit
    où est son cadre (`placer`), rien de plus ; ni sa politique ni son barrage ne changent.
Titre de la fenêtre : « Igor », jamais un titre de fil ni de note. Rien n'est écrit sur le disque, rien n'est journalisé.
"""
import os
import re
import socket
import sys
import threading
import time

from PySide6.QtCore import QEvent, QObject, Qt, QTimer, QUrl, Signal, Slot
from PySide6.QtGui import QGuiApplication
from PySide6.QtNetwork import QLocalServer
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QMainWindow

from . import carte_lieu, elan, hote, hote_explorer, table
from .passage import Passage
from .pont import REFUS, Veille
from .pont_pages import PontPages, Servi, cadre_propre

HOTE = "pages"
POLITIQUE = hote.POLITIQUE.replace(b"igor://maison", b"igor://pages")
VIDE = QUrl("igor://pages/vide.html")
ARRETE = QUrl("igor://pages/vide.html#arrete")          # la même page vide, avec une phrase : le service ne répond plus
ACCUEIL = "fils.html"
EN_COURS_MAX = 10           # quatre images à la fois, et les gestes gardent leur place
GESTE_S = 2
MESSAGE = re.compile(rb"^pages(?: ([a-z]{3,12}))?(?: ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?\n$")


def adresse(document: str) -> QUrl:
    return QUrl("igor://pages/" + document)


class PasserellePages(QObject):
    """Le seul objet offert à la page : `demander(n, json)` répond par `repondu(n, json)` ; `flux(n, json)` porte les
    morceaux d'une réponse d'Igor ; `placer(json)` dit où poser la carte (page « Téléphone ») ; `pret()` ; les signaux `session` et `montrer(page, fil)`. Rien d'interne n'y est."""
    repondu = Signal(int, str)
    flux = Signal(int, str)
    session = Signal(bool)
    montrer = Signal(str, str)

    def __init__(self, pont: PontPages, document, attendu, placer, parent=None):
        super().__init__(parent)
        self._placer = placer               # une fonction : le cadre de la carte, tel que la page le dit (à relire)
        self._pont = pont
        self.passage = Passage()            # un simple objet de Python : la page ne le voit pas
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
        relais, relais_flux, passage = self._relais, self._relais_flux, self.passage

        def faire():
            try:
                reponse = self._pont.demander(texte, document, lambda ligne: relais_flux.fini.emit(n, ligne))
                passage.noter(texte, reponse)
            except Exception:  # noqa: BLE001 - rien de la demande ne remonte
                reponse = REFUS
            finally:
                self._places.release()
            relais.fini.emit(n, reponse)

        threading.Thread(target=faire, daemon=True).start()

    @Slot(str)
    def placer(self, texte):
        self._placer(texte)

    @Slot()
    def pret(self):
        attendu = self._attendu()
        if attendu:
            self.montrer.emit(attendu[0], attendu[1])


class Gestes(QObject):
    """Les vrais clics et les vraies touches de cette fenêtre, vus par Qt avant la page : elle ne peut pas les inventer."""
    GENRES = (QEvent.Type.MouseButtonPress, QEvent.Type.KeyPress, QEvent.Type.TouchBegin)

    def __init__(self, parent=None, compte=lambda e: True):
        super().__init__(parent)
        self._verrou, self._a, self._n, self._compte = threading.Lock(), None, 0, compte

    def eventFilter(self, objet, e):
        if e.type() in self.GENRES and e.spontaneous() and self._compte(e):
            self.noter()
        return False

    def noter(self) -> None:
        with self._verrou:
            self._a, self._n = time.monotonic(), self._n + 1

    def numero(self) -> int:
        """Lequel : deux demandes sous le même numéro viennent du même geste."""
        with self._verrou:
            return self._n

    def age(self) -> float | None:
        """Les secondes depuis le dernier geste (sans le prendre), ou None."""
        with self._verrou:
            return None if self._a is None else time.monotonic() - self._a

    def prendre(self) -> bool:
        """Un geste de moins de deux secondes ? Il ne sert qu'une fois."""
        with self._verrou:
            a, self._a = self._a, None
        return a is not None and time.monotonic() - a < GESTE_S


class FenetrePages(QMainWindow):
    """La fenêtre des pages ; celle de Homelab (hote_homelab.py) en reprend tout, sauf ce que nomment ces attributs et ces deux fonctions."""
    _session_lue = Signal(object)
    TITRE, FENETRE, ACCUEIL = "Igor", "pages", ACCUEIL      # le titre : jamais celui d'un fil ni d'une note, la barre et le sélecteur le montrent

    def _faire_pont(self, prise: str) -> PontPages:
        return PontPages(prise, self._table.commandes)

    def _faire_passerelle(self) -> PasserellePages:
        return PasserellePages(self._pont, self._affiche, self._a_montrer, self._placer_carte, self)

    def __init__(self, dossier: str, prise: str, page=None, fil=None, mapbox: str = ""):
        super().__init__()
        self.setWindowTitle(self.TITRE)
        self.resize(1280, 820)
        self._table = table.lire(dossier, self.FENETRE)
        self._verrouillee = self._muet = False
        self._ferme = False
        self._lecture = threading.Lock()
        self._veille = Veille()
        self._servi = Servi(self._table.documents)      # le document réellement servi au cadre principal
        self._fil = None                        # un fil à montrer dès que la page « fils » est prête (une fois)
        self._courant = self._document_de(page) or self.ACCUEIL

        class Page(hote.Page):
            permises = tuple(adresse(d) for d in self._table.documents) + (VIDE, ARRETE)

        fabriques = {"/table.js": table.script(dossier, self.FENETRE).encode()}
        fichiers = hote.Fichiers(hote.lire_fichiers(dossier, self._table.fichiers, fabriques), self, HOTE, self._table.fichiers, POLITIQUE, self._servi)
        self.profil, self.barrage, self.page = hote.moteur(self, fichiers, hote.Barrage(self, HOTE, self._servi), Page)
        self._pont = self._faire_pont(prise)
        self.gestes = Gestes(self, self._geste_compte)
        self._pont.geste = self.gestes.prendre
        self._pont.age = self.gestes.age
        self.passerelle = self._faire_passerelle()
        self.passerelle.destroyed.connect(self._pont_detruit)
        self.canal = QWebChannel(self)
        self.canal.registerObject("pont", self.passerelle)
        self.page.setWebChannel(self.canal)

        self.vue = QWebEngineView(self)
        self.vue.setPage(self.page)
        self.vue.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.setCentralWidget(self.vue)
        self.setStyleSheet(f"background:{hote.FOND}")
        self._carte = None
        if mapbox:
            self._carte = carte_lieu.CarteLieu(self, os.path.join(os.path.dirname(dossier), "explorer"), mapbox, self._pont.carte)
            self.page.loadStarted.connect(self._carte.fermer)       # une autre page, ou la page vide : plus de carte
        self.page.loadStarted.connect(self._taire)
        self._fil = fil if self._courant == "fils.html" else None
        self.page.load(adresse(self._courant))

        self._session_lue.connect(self._appliquer_session, Qt.ConnectionType.QueuedConnection)
        self._minuterie = QTimer(self)
        self._minuterie.setInterval(2000)
        self._minuterie.timeout.connect(self._lire_session)
        self._minuterie.start()

    def _geste_compte(self, e) -> bool:
        """Ce clic ou cette touche va-t-il à la page ?"""
        return True

    def _document_de(self, page):
        return page + ".html" if isinstance(page, str) and page + ".html" in self._table.documents else None

    def _affiche(self):
        """Le document du cadre principal : le dernier que l'hôte a SERVI (`Servi`), jamais l'adresse de la page ni ce
        qu'elle dit d'elle-même. Écran verrouillé : aucun."""
        document = self._servi.document()
        return document if document in self._table.documents and not self._verrouillee else None

    @Slot()
    def _taire(self):
        threading.Thread(target=self._pont.taire).start()       # pas un fil « démon » : à la fermeture, il finit de le dire

    def closeEvent(self, e):
        self._taire()
        super().closeEvent(e)

    def changeEvent(self, e):
        super().changeEvent(e)
        passage = getattr(getattr(self, "passerelle", None), "passage", None)       # Qt appelle ceci dès la construction
        if passage is not None:
            passage.changement(self, e)

    def _placer_carte(self, texte):
        if self._carte is not None:
            self._carte.placer(cadre_propre(texte) if self._affiche() == "telephone.html" else None)

    def _a_montrer(self):
        fil, self._fil = self._fil, None
        return ("fils", fil) if fil and self._affiche() == "fils.html" else None

    def _lire_session(self):
        if not self._lecture.acquire(blocking=False):
            self._appliquer_session(None)       # la lecture d'avant attend encore le service : un silence de plus
            return

        def faire():
            try:
                self._session_lue.emit(self._pont.session_verrouillee())
            finally:
                self._lecture.release()

        threading.Thread(target=faire, daemon=True).start()

    @Slot(object)
    def _appliquer_session(self, verrouillee):
        # Le service se tait (arrêté, en redémarrage) : après trois silences de suite, la page est vidée quand même.
        verrouillee, muet = self._veille.lue(verrouillee), self._veille.muet
        if verrouillee and self._verrouillee and muet != self._muet:
            self._muet = muet
            self.page.load(ARRETE if muet else VIDE)        # déjà vide : seule la raison change
        if verrouillee is None or verrouillee == self._verrouillee:
            return
        self._muet = muet
        if verrouillee:
            # La page où revenir : celle que l'hôte a servie, pas l'adresse que la page affiche.
            servi = self._servi.document()
            if servi in self._table.documents:
                self._courant = servi
        self._verrouillee = verrouillee
        if self._carte is not None:
            self._carte.fermer()
        # D'abord la page est REMPLACÉE (plus rien d'un fil, d'une note, d'un compte dans le moteur) ; ensuite seulement
        # la page est prévenue (cela peut échouer : pont détruit). La question du service, s'il y en a une d'ouverte,
        # c'est le service qui la referme (question.py).
        self.page.load(adresse(self._courant) if not verrouillee else ARRETE if muet else VIDE)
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


def lancer(page, fil, dossier: str, prise: str, mapbox: str = "") -> int:
    if not os.path.isfile(os.path.join(mapbox, "mapbox-gl.js")):
        mapbox = ""         # sans le moteur de carte, les pages s'ouvrent quand même ; le quartier peint par Igor reste
    hote.declarer_schema(dehors=bool(mapbox))
    QGuiApplication.setDesktopFileName("igor-pages")        # l'identifiant de la fenêtre pour Hyprland
    app = QApplication([sys.argv[0]])                       # aucune option de la ligne de commande ne va à Qt
    app.setApplicationName("igor-pages")
    if mapbox:
        hote_explorer.poser_mandataire(os.path.join(os.path.dirname(prise), "porte"))
    fenetre = FenetrePages(dossier, prise, page, fil, mapbox)
    fenetre._instance = ecouter_instance(fenetre)
    fenetre.show()
    fenetre.windowHandle().installEventFilter(fenetre.gestes)
    elan.poser(fenetre)         # deux doigts sur le pavé tactile : la page continue sur sa lancée
    return app.exec()

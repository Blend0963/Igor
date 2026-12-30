"""L'hôte de la fenêtre « Maison » : une fenêtre Wayland ordinaire, un moteur web, UNE page embarquée, un pont.

Ce que la page peut atteindre, et rien d'autre :
  - les fichiers d'une TABLE FIXE (`FICHIERS`), lus une fois au démarrage dans le dossier de la page (magasin Nix,
    lecture seule) et servis par le schéma interne `igor://maison/…` ; aucun chemin ne vient d'une adresse ;
  - le pont (un seul objet, `pont.py`) : `demander`, limité aux commandes de la maison ; les signaux `session` et `montrer`.
Toute autre demande du moteur web (http, https, ws, file, data, blob, un autre hôte du schéma) est bloquée par
l'intercepteur ; aucune navigation hors de la page, aucune fenêtre fille, aucun téléchargement, aucune permission
(micro, caméra, position, presse-papiers), aucun outil de développement ; le profil ne garde rien (ni cache, ni
témoins, ni stockage). Le bac à sable de Chromium n'est jamais coupé ici (`arguments.py` refuse l'environnement qui
le couperait) ; la cloison bubblewrap autour (nixos/fenetre.nix) ôte en plus le réseau et le dossier personnel.

Écran verrouillé : la page est remplacée par une page vide (plus rien de la maison dans le moteur web) ; au
déverrouillage elle est rechargée et relit tout. Rien n'est écrit sur le disque, rien n'est journalisé.
"""
import os
import re
import socket
import sys
import threading

from PySide6.QtCore import QBuffer, QByteArray, QFile, QIODevice, QObject, Qt, QTimer, QUrl, Signal, Slot
from PySide6.QtGui import QColor, QGuiApplication
from PySide6.QtNetwork import QLocalServer
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineCore import (QWebEnginePage, QWebEngineProfile, QWebEngineSettings, QWebEngineUrlRequestInfo, QWebEngineUrlRequestInterceptor,
                                     QWebEngineUrlRequestJob, QWebEngineUrlScheme, QWebEngineUrlSchemeHandler)
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QMainWindow

from . import elan
from .passage import Passage
from .pont import REFUS, Pont, Veille, piece_propre

SCHEMA = b"igor"
HOTE = "maison"
ACCUEIL = QUrl("igor://maison/index.html")
VIDE = QUrl("igor://maison/vide.html")
# La table fixe : ce que le schéma interne sert, et rien d'autre. Le dernier vient de Qt lui-même (le pont, côté page).
FICHIERS = {
    "/index.html": "text/html", "/vide.html": "text/html", "/style.css": "text/css",
    "/donnees.js": "text/javascript", "/maquette.js": "text/javascript", "/placer.js": "text/javascript", "/fondre.js": "text/javascript", "/glisse.js": "text/javascript",
    "/alarme.js": "text/javascript", "/images.js": "text/javascript", "/securite.js": "text/javascript", "/son.js": "text/javascript", "/commandes.js": "text/javascript", "/app.js": "text/javascript", "/qwebchannel.js": "text/javascript",
}
POLITIQUE = (b"default-src 'none'; script-src igor://maison; style-src igor://maison; img-src igor://maison; font-src igor://maison; "
             b"connect-src 'none'; object-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'")
FOND = "#272727"
EN_COURS_MAX = 4            # demandes de la page en même temps
MESSAGE = re.compile(rb"^maison(?: ([1-9]))?\n$")


def declarer_schema(dehors: bool = False) -> None:
    """Avant l'application : `igor://` est un schéma sûr, à hôte, sans accès aux fichiers ni au réseau. `dehors` : pour
    la seule fenêtre Explorer, dont la page demande des morceaux de carte à Mapbox (avec les règles habituelles du web, CORS)."""
    s = QWebEngineUrlScheme(SCHEMA)
    s.setSyntax(QWebEngineUrlScheme.Syntax.Host)
    drapeaux = QWebEngineUrlScheme.Flag
    s.setFlags(drapeaux.SecureScheme | drapeaux.CorsEnabled if dehors else drapeaux.SecureScheme)
    QWebEngineUrlScheme.registerScheme(s)


def lire_fichiers(dossier: str, table=None, fabriques=None) -> dict:
    """Les fichiers de la table, lus une fois. Un fichier manquant arrête le démarrage (rien n'est servi à moitié).
    `table` : une autre table fixe que celle de Maison (les pages d'Igor) ; `fabriques` : chemin -> octets déjà prêts."""
    contenu = dict(fabriques or {})
    for chemin in (FICHIERS if table is None else table):
        if chemin in contenu:
            continue
        if chemin == "/qwebchannel.js":
            f = QFile(":/qtwebchannel/qwebchannel.js")
            if not f.open(QIODevice.OpenModeFlag.ReadOnly):
                raise OSError("le pont de Qt (qwebchannel.js) est introuvable")
            contenu[chemin] = bytes(f.readAll().data())
            f.close()
        else:
            with open(os.path.join(dossier, chemin[1:]), "rb") as f:
                contenu[chemin] = f.read()
    return contenu


class Fichiers(QWebEngineUrlSchemeHandler):
    def __init__(self, contenu: dict, parent=None, hote: str = HOTE, types=None, politique: bytes = POLITIQUE, suivi=None):
        super().__init__(parent)
        self._contenu = contenu
        self._hote, self._types, self._politique = hote, (FICHIERS if types is None else types), politique
        self._suivi = suivi         # les pages d'Igor : `Servi` (pont_pages.py), le document réellement servi au cadre principal

    def requestStarted(self, job):
        url = job.requestUrl()
        chemin = url.path()
        if bytes(job.requestMethod()) != b"GET" or url.host() != self._hote or url.hasQuery() or chemin not in self._types or chemin not in self._contenu:
            job.fail(QWebEngineUrlRequestJob.Error.UrlNotFound)
            return
        if self._suivi is not None and not self._suivi.servi(chemin):
            job.fail(QWebEngineUrlRequestJob.Error.RequestDenied)       # un document demandé autrement que par une navigation du cadre principal
            return
        tampon = QBuffer(job)
        tampon.setData(QByteArray(self._contenu[chemin]))
        tampon.open(QIODevice.OpenModeFlag.ReadOnly)
        try:
            # Des LISTES : un en-tête peut avoir plusieurs valeurs, et PySide6 lirait un QByteArray nu octet par octet.
            job.setAdditionalResponseHeaders({QByteArray(b"Content-Security-Policy"): [QByteArray(self._politique)],
                                              QByteArray(b"X-Content-Type-Options"): [QByteArray(b"nosniff")],
                                              QByteArray(b"Cache-Control"): [QByteArray(b"no-store")]})
        except (TypeError, AttributeError):
            pass        # la politique est aussi dans la page (balise meta) : c'est elle qui vaut alors
        job.reply(QByteArray(self._types[chemin].encode()), tampon)


class Barrage(QWebEngineUrlRequestInterceptor):
    """Tout ce qui n'est pas `igor://maison/…` est bloqué avant de partir."""

    def __init__(self, parent=None, hote: str = HOTE, suivi=None):
        super().__init__(parent)
        self.bloquees = 0
        self._hote = hote
        self._suivi = suivi         # les pages d'Igor : `Servi`, à qui le barrage annonce les navigations du cadre principal

    def interceptRequest(self, info):
        url = info.requestUrl()
        if url.scheme() != "igor" or url.host() != self._hote:
            self.bloquees += 1
            info.block(True)
        elif self._suivi is not None and info.resourceType() == QWebEngineUrlRequestInfo.ResourceType.ResourceTypeMainFrame:
            self._suivi.navigation(url.path())


class Page(QWebEnginePage):
    permises = (ACCUEIL, VIDE)      # les seules adresses où la page peut aller (les pages d'Igor : leurs documents)

    def acceptNavigationRequest(self, url, genre, cadre_principal):
        return bool(cadre_principal) and url in self.permises

    def createWindow(self, genre):
        return None

    def javaScriptConsoleMessage(self, niveau, message, ligne, source):
        return          # rien de la page ne va au journal : un message pourrait porter un nom de la maison

    def javaScriptAlert(self, origine, message):
        return

    def javaScriptConfirm(self, origine, message):
        return False

    def javaScriptPrompt(self, origine, message, defaut):
        return False, ""

    def chooseFiles(self, mode, anciens, types):
        return []


def moteur(fenetre, fichiers, barrage, classe_page):
    """Le moteur web d'une fenêtre d'Igor, durci : un profil qui ne garde rien, le barrage, la table fixe de fichiers,
    aucune permission, aucun téléchargement. Rend `(profil, barrage, page)`. Le même pour Maison et pour les pages."""
    self = fenetre
    profil = QWebEngineProfile(self)   # sans nom : rien n'est gardé sur le disque
    profil.setHttpCacheType(QWebEngineProfile.HttpCacheType.NoCache)
    profil.setPersistentCookiesPolicy(QWebEngineProfile.PersistentCookiesPolicy.NoPersistentCookies)
    profil.setSpellCheckEnabled(False)
    profil.setUrlRequestInterceptor(barrage)
    profil.installUrlSchemeHandler(SCHEMA, fichiers)
    profil.downloadRequested.connect(lambda telechargement: telechargement.cancel())

    page = classe_page(profil, self)
    page.setBackgroundColor(QColor(FOND))
    r, A = page.settings(), QWebEngineSettings.WebAttribute
    for nom, valeur in (("JavascriptCanOpenWindows", False), ("JavascriptCanAccessClipboard", False), ("JavascriptCanPaste", False),
                        ("LocalContentCanAccessRemoteUrls", False), ("LocalContentCanAccessFileUrls", False), ("LocalStorageEnabled", False),
                        ("PluginsEnabled", False), ("HyperlinkAuditingEnabled", False), ("ScreenCaptureEnabled", False),
                        ("AllowRunningInsecureContent", False), ("AllowWindowActivationFromJavaScript", False), ("PdfViewerEnabled", False),
                        ("NavigateOnDropEnabled", False), ("WebRTCPublicInterfacesOnly", True), ("DnsPrefetchEnabled", False),
                        ("FullScreenSupportEnabled", False), ("AutoLoadImages", True), ("ErrorPageEnabled", False),
                        ("ReadingFromCanvasEnabled", False), ("WebGLEnabled", True), ("Accelerated2dCanvasEnabled", True)):
        if hasattr(A, nom):
            r.setAttribute(getattr(A, nom), valeur)
    # Toute permission demandée par la page est refusée.
    if hasattr(page, "permissionRequested"):
        page.permissionRequested.connect(lambda permission: permission.deny())
    if hasattr(page, "featurePermissionRequested"):
        page.featurePermissionRequested.connect(lambda origine, quoi: page.setFeaturePermission(origine, quoi, QWebEnginePage.PermissionPolicy.PermissionDeniedByUser))
    for signal in ("fullScreenRequested", "registerProtocolHandlerRequested", "fileSystemAccessRequested", "desktopMediaRequested"):
        if hasattr(page, signal):
            getattr(page, signal).connect(lambda demande: demande.reject() if hasattr(demande, "reject") else None)
    return profil, barrage, page


class Relais(QObject):
    """Interne à l'hôte, JAMAIS offert à la page : ramène une réponse du fil qui a attendu le service vers le fil de Qt."""
    fini = Signal(int, str)


class Passerelle(QObject):
    """Le seul objet offert à la page, et le plus petit possible : `demander(n, json)` répond par le signal
    `repondu(n, json)` (la page en fait une promesse), `pret()`, et les signaux `session` et `montrer`. Rien d'interne
    n'y est déclaré (Qt offre à la page tout slot et tout signal de l'objet) : le relais est un objet à part.
    Reste `deleteLater`, que Qt donne à tout objet : la page ne peut y détruire que son propre pont, et la fenêtre se
    ferme alors (voir Fenetre)."""
    repondu = Signal(int, str)
    session = Signal(bool)          # l'écran vient de se verrouiller (vrai) ou de se rouvrir
    montrer = Signal(int)           # 1 à 9 : le rang d'une pièce ; 0 : toute la maison

    def __init__(self, pont: Pont, piece, parent=None, passage=None):
        super().__init__(parent)
        self._pont = pont
        self._piece = piece_propre(piece)
        self._passage = passage or Passage()
        self._places = threading.BoundedSemaphore(EN_COURS_MAX)
        self._relais = Relais()             # sans parent Qt : il n'est l'enfant d'aucun objet publié
        self._relais.fini.connect(self.repondu, Qt.ConnectionType.QueuedConnection)

    @Slot(int, str)
    def demander(self, n, texte):
        if not self._places.acquire(blocking=False):
            self.repondu.emit(n, '{"ok":false,"erreur":"occupe"}')
            return

        def faire():
            try:
                reponse = self._pont.demander(texte)
                passage.noter(texte, reponse)
            except Exception:  # noqa: BLE001 - rien de la demande ne remonte
                reponse = REFUS
            finally:
                self._places.release()
            relais.fini.emit(n, reponse)

        relais, passage = self._relais, self._passage
        threading.Thread(target=faire, daemon=True).start()

    @Slot()
    def pret(self):
        """La page est prête : la pièce demandée au lancement, une fois."""
        piece, self._piece = self._piece, None
        if piece:
            self.montrer.emit(piece)


class Fenetre(QMainWindow):
    """La fenêtre « Maison » ; celle d'Explorer (hote_explorer.py) en reprend tout, sauf ce que nomment ces attributs
    et ces deux fonctions."""
    _session_lue = Signal(object)
    TITRE = "Maison"                    # jamais un nom de pièce ni de lieu : la barre et le sélecteur de fenêtres le montrent
    ACCUEIL, VIDE = ACCUEIL, VIDE

    def _faire_pont(self, prise: str):
        return Pont(prise)

    def _faire_moteur(self, dossier_page: str):
        return moteur(self, Fichiers(lire_fichiers(dossier_page), self), Barrage(self), Page)

    def __init__(self, dossier_page: str, prise: str, piece=None):
        super().__init__()
        self.setWindowTitle(self.TITRE)
        self.resize(1280, 800)
        self._pont = self._faire_pont(prise)
        self._verrouillee = False
        self._ferme = False
        self._lecture = threading.Lock()
        self._veille = Veille()

        self.profil, self.barrage, self.page = self._faire_moteur(dossier_page)

        self._passage = Passage()
        self.passerelle = Passerelle(self._pont, piece, self, self._passage)
        # Une page compromise peut détruire son pont (`deleteLater`, que Qt offre toujours) : la fenêtre n'aurait plus
        # de quoi lui dire que l'écran se verrouille. Alors la page est vidée et la fenêtre se ferme.
        self.passerelle.destroyed.connect(self._pont_detruit)
        self.canal = QWebChannel(self)
        self.canal.registerObject("pont", self.passerelle)
        self.page.setWebChannel(self.canal)

        self.vue = QWebEngineView(self)
        self.vue.setPage(self.page)
        self.vue.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.setCentralWidget(self.vue)
        self.setStyleSheet(f"background:{FOND}")
        self.page.load(self.ACCUEIL)

        # L'écran verrouillé : relu toutes les 2 secondes auprès du service (commande « session », pour l'hôte seul).
        self._session_lue.connect(self._appliquer_session, Qt.ConnectionType.QueuedConnection)
        self._minuterie = QTimer(self)
        self._minuterie.setInterval(2000)
        self._minuterie.timeout.connect(self._lire_session)
        self._minuterie.start()

    def changeEvent(self, e):
        super().changeEvent(e)
        passage = getattr(self, "_passage", None)       # Qt appelle ceci dès la construction
        if passage is not None:
            passage.changement(self, e)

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
        verrouillee = self._veille.lue(verrouillee)
        if verrouillee is None or verrouillee == self._verrouillee:
            return
        self._verrouillee = verrouillee
        # D'abord la page est REMPLACÉE (plus rien de la maison dans le moteur), quoi que fasse la page ; ensuite
        # seulement elle est prévenue, pour se vider d'elle-même sans attendre. Prévenir peut échouer (pont détruit).
        self.page.load(self.VIDE if verrouillee else self.ACCUEIL)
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
            self.page.load(self.VIDE)
        except RuntimeError:
            pass
        QTimer.singleShot(0, QApplication.quit)

    def montrer(self, piece) -> None:
        """Un second lancement : la même fenêtre revient devant, sur la pièce demandée."""
        try:
            self.passerelle.montrer.emit(piece_propre(piece) or 0)
        except RuntimeError:
            return self._pont_detruit()
        self.setWindowState(self.windowState() & ~Qt.WindowState.WindowMinimized)
        self.show()
        self.raise_()
        self.activateWindow()


def dossier_instance(nom: str = "igor-fenetre") -> str:
    execution = os.environ.get("XDG_RUNTIME_DIR") or ""
    if not execution.startswith("/"):
        raise OSError("XDG_RUNTIME_DIR manque")
    return os.path.join(execution, nom)


def appeler(chemin: str, message: bytes) -> bool:
    """Une fenêtre est-elle déjà là ? Si oui, elle reçoit `message` et vient devant."""
    try:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(2)
        s.connect(chemin)
        s.sendall(message)
        s.close()
        return True
    except OSError:
        return False


def deja_ouverte(piece) -> bool:
    """La fenêtre « Maison » déjà ouverte reçoit le rang de la pièce, rien d'autre."""
    return appeler(os.path.join(dossier_instance(), "maison.sock"), b"maison" + (b" %d" % piece if piece else b"") + b"\n")


def ecouter(fenetre, instance: str, prise: str, recu) -> QLocalServer:
    """La petite prise de l'instance unique (700, 600) : `recu(octets)` reçoit au plus 16 octets."""
    dossier = dossier_instance(instance)
    os.makedirs(dossier, mode=0o700, exist_ok=True)
    os.chmod(dossier, 0o700)
    chemin = os.path.join(dossier, prise)
    serveur = QLocalServer(fenetre)
    serveur.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)
    QLocalServer.removeServer(chemin)
    serveur.listen(chemin)

    def recevoir():
        c = serveur.nextPendingConnection()
        if c is None:
            return

        def lire():
            octets = bytes(c.readAll().data())[:16]
            c.close()
            recu(octets)

        c.readyRead.connect(lire)
        c.disconnected.connect(c.deleteLater)
        if c.bytesAvailable():
            lire()

    serveur.newConnection.connect(recevoir)
    return serveur


def ecouter_instance(fenetre: Fenetre) -> QLocalServer:
    def recu(octets: bytes) -> None:
        m = MESSAGE.match(octets)
        if m:
            fenetre.montrer(int(m.group(1)) if m.group(1) else None)
    return ecouter(fenetre, "igor-fenetre", "maison.sock", recu)


def lancer(piece, dossier_page: str, prise: str) -> int:
    declarer_schema()
    QGuiApplication.setDesktopFileName("igor-maison")       # l'identifiant de la fenêtre pour Hyprland
    app = QApplication([sys.argv[0]])                       # aucune option de la ligne de commande ne va à Qt
    app.setApplicationName("igor-maison")
    fenetre = Fenetre(dossier_page, prise, piece)
    fenetre._instance = ecouter_instance(fenetre)
    fenetre.show()
    elan.poser(fenetre)         # deux doigts sur le pavé tactile : la page continue sur sa lancée
    return app.exec()

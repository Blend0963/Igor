"""La carte de la page « Téléphone » : la vraie carte d'Igor (celle d'Explorer), dans une VUE À PART posée sur cette page.

Pourquoi à part : les pages d'Igor montrent des fils, des notes, des comptes, et ne joignent rien ; la carte, elle, parle à
Mapbox. Les deux ne partagent donc ni document, ni profil, ni politique, ni barrage :
  - la page d'Igor garde les siens, sans rien de nouveau : elle dit seulement OÙ est son cadre et quelle position y montrer ;
  - la carte a le profil, le barrage et la politique d'Explorer (hote_explorer.py), et AUCUN pont : elle ne peut rien
    demander au service. L'hôte lui dit quoi montrer (`IgorLieu.montrer`) et lit dans son titre si elle est prête ;
  - le jeton public et les repères sont demandés au service par l'hôte (`telephone_carte`) ; cette commande est refusée à la page.
Le chemin vers Mapbox est la porte du service, posée dans le dossier de cette fenêtre (`…/igor/pages/porte`).

Tant que la carte n'est pas prête (ou si elle ne vient pas), la vue attend hors de la fenêtre (cachée, son moteur ne dessinerait
rien et ne serait jamais prêt) : on voit le quartier peint par la page.
Écran verrouillé, autre page, autre document : la vue est vidée et cachée, le jeton et les repères sont oubliés.
"""
import json
import threading
import time

from PySide6.QtCore import QObject, QRect, Qt, QTimer, QUrl, Signal, Slot
from PySide6.QtWebEngineWidgets import QWebEngineView

from . import hote, hote_explorer

LIEU, VIDE = QUrl("igor://explorer/lieu.html"), QUrl("igor://explorer/vide.html")
FICHIERS = {c: t for c, t in hote_explorer.FICHIERS.items() if c not in ("/index.html", "/explorer.js", "/horaires.js", "/qwebchannel.js")}
FICHIERS.update({"/lieu.html": "text/html", "/lieu.js": "text/javascript"})
RELIRE_S = 60           # les repères (la voiture bouge)
REESSAYER_S = 10
BATTRE_S = 5
PATIENCE_S, PATIENCE_MAX_S = 25, 300     # une carte qui n'est pas prête : rechargée, de moins en moins souvent


class PageLieu(hote.Page):
    permises = (LIEU, VIDE)


class CarteLieu(QObject):
    _lue = Signal(int, object)

    def __init__(self, fenetre, dossier: str, mapbox: str, lire):
        """`lire()` : la réponse du service à `telephone_carte` (dict) et l'adresse du site ; appelée hors du fil de Qt."""
        super().__init__(fenetre)
        self._lire = lire
        self._tour = 0
        self._cadre = self._donnees = None
        self._lue_a = -1e9
        self._en_cours = self._chargee = self._prete = False
        self.profil, self.barrage, self.page = hote_explorer.moteur_carte(fenetre, dossier, mapbox, FICHIERS, PageLieu)
        self.vue = QWebEngineView(fenetre.centralWidget())
        self.vue.setPage(self.page)
        self.vue.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.vue.hide()
        self._lue.connect(self._recue, Qt.ConnectionType.QueuedConnection)
        self.page.loadFinished.connect(self._fini)
        self.page.titleChanged.connect(self._titre)
        self._chargee_a, self._patience = 0.0, PATIENCE_S
        self._minuterie = QTimer(self)
        self._minuterie.setInterval(BATTRE_S * 1000)
        self._minuterie.timeout.connect(self._battre)

    def placer(self, cadre) -> None:
        """Le cadre de la page (déjà relu par pont_pages.py `cadre_propre`), ou None : plus de carte à montrer pour l'instant."""
        self._cadre = cadre
        if cadre is None:
            self.vue.hide()
            return
        self._poser()
        self._charger()
        self._battre()
        if not self._minuterie.isActive():
            self._minuterie.start()

    def _charger(self):
        """La carte, dès que les données et le cadre sont là."""
        if self._cadre is None or self._donnees is None:
            return
        if self.page.url() != LIEU:
            self._recharger()
        else:
            self._montrer()

    def _recharger(self):
        self._chargee = self._prete = False
        self._chargee_a = time.monotonic()
        self._poser()
        self.vue.show()
        self.page.load(LIEU)

    @Slot()
    def _battre(self):
        """Tant que la carte est montrée : les repères relus (cela garde aussi ouverte la porte du service), et une carte en panne relancée."""
        if self._cadre is None:
            return
        if self._donnees is not None and not self._prete and self._chargee_a and time.monotonic() - self._chargee_a > self._patience:
            self._patience = min(self._patience * 2, PATIENCE_MAX_S)
            self._recharger()
        if not self._en_cours and time.monotonic() - self._lue_a > (REESSAYER_S if self._donnees is None else RELIRE_S):
            self._en_cours, tour = True, self._tour
            lue, lire = self._lue, self._lire

            def faire():
                try:
                    recu = lire()
                except Exception:  # noqa: BLE001 - la carte manque, la page garde son quartier peint
                    recu = None
                lue.emit(tour, recu)

            threading.Thread(target=faire, daemon=True).start()

    @Slot(int, object)
    def _recue(self, tour, recu):
        self._en_cours, self._lue_a = False, time.monotonic()
        if tour != self._tour or recu is None:
            return
        donnees, adresse = recu
        self._donnees = donnees
        if adresse:
            self.barrage.adresse = adresse.encode("ascii")
        self._charger()

    @Slot(bool)
    def _fini(self, bon):
        self._chargee = bool(bon) and self.page.url() == LIEU
        self._montrer()

    def _montrer(self):
        if not self._chargee or self._donnees is None or self._cadre is None:
            return
        d = {"token": self._donnees["token"], "reperes": self._donnees.get("reperes"), "lat": self._cadre["lat"], "lon": self._cadre["lon"]}
        # Du JSON tout en ASCII : une donnée, jamais du programme (un nom de lieu ne peut pas sortir de sa chaîne).
        self.page.runJavaScript("window.IgorLieu.montrer(" + json.dumps(d) + ")")
        self.vue.show()

    @Slot(str)
    def _titre(self, titre):
        self._prete = titre == "prete"
        if self._prete:
            self._patience = PATIENCE_S
        self._poser()

    def _poser(self):
        """À sa place si elle est prête, sinon à la même taille, juste hors de la fenêtre."""
        if self._cadre is None:
            return
        x, y, l, h = (round(self._cadre[c]) for c in ("x", "y", "l", "h"))
        self.vue.setGeometry(QRect(x if self._prete else self.vue.parentWidget().width() + 10, y, l, h))
        if self._prete:
            self.vue.raise_()

    def fermer(self) -> None:
        """La page d'Igor s'en va, ou l'écran se verrouille : la vue est cachée, vidée, et tout est oublié."""
        self._tour += 1
        self._minuterie.stop()
        self._chargee_a, self._patience = 0.0, PATIENCE_S
        self._cadre = self._donnees = None
        self._chargee = self._en_cours = self._prete = False
        self._lue_a = -1e9
        self.barrage.adresse = b""
        self.vue.hide()
        if not self.page.url().isEmpty() and self.page.url() != VIDE:
            self.page.load(VIDE)

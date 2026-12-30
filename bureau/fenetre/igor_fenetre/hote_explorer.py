"""L'hôte de la fenêtre « Explorer » (croquis 222, version B) : la carte de Mapbox, seule fenêtre d'Igor qui joint un
serveur du dehors, et deux adresses seulement.

Le même moteur durci que Maison (hote.py), la même mise au noir écran verrouillé, la même fenêtre unique. En plus :
  - la cloison n'a toujours pas de réseau. Le moteur web passe par un mandataire local (pont_explorer.py `Mandataire`) qui
    ne connaît que la PORTE du service (igor_bureau/porte.py) : api.mapbox.com et events.mapbox.com, et rien d'autre ;
  - le barrage d'ici dit la même chose, avant : toute autre adresse est bloquée. Aucune page ni aucun cadre de Mapbox
    ne s'ouvre : seulement des morceaux de carte ;
  - `mapbox-gl` est EMBARQUÉ (magasin Nix, haché) : aucun programme de page ne vient du réseau. Ses décodeurs
    (WebAssembly) viennent, eux, de Mapbox : ils tournent dans le bac à sable du moteur, sans accès au système ;
  - chaque demande à Mapbox porte l'adresse du site d'Igor en `Referer` : le jeton public est restreint à cette adresse.
Rien n'est écrit sur le disque : les morceaux de carte restent en mémoire, le temps de la fenêtre.
"""
import os
import sys

from PySide6.QtCore import QByteArray, QUrl
from PySide6.QtGui import QGuiApplication
from PySide6.QtNetwork import QNetworkProxy
from PySide6.QtWebEngineCore import QWebEngineProfile, QWebEngineSettings, QWebEngineUrlRequestInfo
from PySide6.QtWidgets import QApplication

from . import elan, hote
from .pont_explorer import Mandataire, PontExplorer

HOTE = "explorer"
DEHORS = ("api.mapbox.com", "events.mapbox.com")
FICHIERS = {
    "/index.html": "text/html", "/vide.html": "text/html", "/explorer.css": "text/css", "/mapbox-gl.css": "text/css",
    "/horaires.js": "text/javascript", "/glisse.js": "text/javascript", "/pictos.js": "text/javascript", "/familles.js": "text/javascript", "/style.js": "text/javascript", "/carte.js": "text/javascript", "/explorer.js": "text/javascript",
    "/mapbox-gl.js": "text/javascript", "/qwebchannel.js": "text/javascript",
}
MAPBOX = ("/mapbox-gl.js", "/mapbox-gl.css")
POLITIQUE = (b"default-src 'none'; script-src igor://explorer 'wasm-unsafe-eval'; style-src igor://explorer; font-src igor://explorer; "
             b"img-src igor://explorer data: blob:; worker-src blob:; connect-src https://api.mapbox.com https://events.mapbox.com; "
             b"object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'")
INSTANCE = "igor-fenetre-explorer"
RAMENER = b"explorer\n"


class Barrage(hote.Barrage):
    """`igor://explorer/…`, les morceaux que la page fabrique elle-même (blob:, data:), et les deux adresses de Mapbox."""

    def __init__(self, parent=None):
        super().__init__(parent, HOTE)
        self.adresse = b""          # l'adresse du site d'Igor, donnée par le service

    def interceptRequest(self, info):
        url, R = info.requestUrl(), QWebEngineUrlRequestInfo.ResourceType
        cadre = info.resourceType() in (R.ResourceTypeMainFrame, R.ResourceTypeSubFrame, R.ResourceTypeNavigationPreloadMainFrame, R.ResourceTypeNavigationPreloadSubFrame)
        if not cadre and url.scheme() in ("blob", "data"):
            return
        if not cadre and url.scheme() == "https" and url.host() in DEHORS and url.port(443) == 443 and not url.userInfo() and self.adresse:
            info.setHttpHeader(QByteArray(b"Referer"), QByteArray(self.adresse))
            return
        super().interceptRequest(info)


class Page(hote.Page):
    permises = (QUrl("igor://explorer/index.html"), QUrl("igor://explorer/vide.html"))


def moteur_carte(fenetre, dossier_page: str, mapbox: str, table: dict, classe_page):
    """Le moteur web durci d'Igor, plus ce qu'il faut à une carte : le barrage qui laisse les deux adresses de Mapbox, et le
    programme de carte embarqué. Pour Explorer, et pour la carte de la page « Téléphone » (carte_lieu.py)."""
    dehors = {}
    for chemin in MAPBOX:
        with open(os.path.join(mapbox, chemin[1:]), "rb") as f:
            dehors[chemin] = f.read()
    fichiers = hote.Fichiers(hote.lire_fichiers(dossier_page, table, dehors), fenetre, HOTE, table, POLITIQUE)
    profil, barrage, page = hote.moteur(fenetre, fichiers, Barrage(fenetre), classe_page)
    profil.setHttpCacheType(QWebEngineProfile.HttpCacheType.MemoryHttpCache)        # en mémoire : une zone revue n'est pas redemandée
    r, A = page.settings(), QWebEngineSettings.WebAttribute
    r.setAttribute(A.LocalContentCanAccessRemoteUrls, True)     # vers les deux adresses que laissent la politique, le barrage et la porte
    if hasattr(A, "ReadingFromCanvasEnabled"):
        r.setAttribute(A.ReadingFromCanvasEnabled, True)        # le moteur de carte relit ses images (relief, teintes)
    return profil, barrage, page


def poser_mandataire(porte: str) -> None:
    """AVANT le moteur web : il lit ce réglage à sa naissance. Sans la porte, rien ne sort (la cloison n'a pas de réseau)."""
    QNetworkProxy.setApplicationProxy(QNetworkProxy(QNetworkProxy.ProxyType.HttpProxy, "127.0.0.1", Mandataire(porte).port))


class Fenetre(hote.Fenetre):
    TITRE = "Explorer"
    ACCUEIL, VIDE = Page.permises

    def __init__(self, dossier_page: str, mapbox: str, dossier_service: str):
        self._mapbox = mapbox
        super().__init__(dossier_page, os.path.join(dossier_service, "prise"))

    def _faire_pont(self, prise):
        return PontExplorer(prise, self._retenir)

    def _retenir(self, adresse: str) -> None:
        self.barrage.adresse = adresse.encode("ascii")

    def _faire_moteur(self, dossier_page):
        return moteur_carte(self, dossier_page, self._mapbox, FICHIERS, Page)


def deja_ouverte() -> bool:
    return hote.appeler(os.path.join(hote.dossier_instance(INSTANCE), "explorer.sock"), RAMENER)


def lancer(dossier_page: str, mapbox: str, dossier_service: str) -> int:
    hote.declarer_schema(dehors=True)
    QGuiApplication.setDesktopFileName("igor-explorer")     # l'identifiant de la fenêtre pour Hyprland
    app = QApplication([sys.argv[0]])                       # aucune option de la ligne de commande ne va à Qt
    app.setApplicationName("igor-explorer")
    poser_mandataire(os.path.join(dossier_service, "porte"))
    fenetre = Fenetre(dossier_page, mapbox, dossier_service)
    fenetre._instance = hote.ecouter(fenetre, INSTANCE, "explorer.sock", lambda recu: fenetre.montrer(None) if recu == RAMENER else None)
    fenetre.show()
    elan.poser(fenetre)         # deux doigts sur le pavé tactile : la page continue sur sa lancée
    return app.exec()

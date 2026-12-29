"""BANC SEULEMENT, dans la cloison : le vrai hôte d'Explorer (hote_explorer.py), ou celui des pages quand le mot est « pages »
(hote_pages.py et sa vue de carte, carte_lieu.py), à deux choses près. Le certificat du faux
Mapbox est accepté (lui seul : son empreinte est donnée), et un scénario (un fichier JavaScript par étape, déposé par le
banc) est joué dans la page. Rien de cela n'est dans le programme livré."""
import hashlib
import os
import sys

from PySide6.QtCore import QTimer
from PySide6.QtWebEngineCore import QWebEnginePage

from igor_fenetre import carte_lieu, hote, hote_explorer, hote_pages

empreinte, etapes = sys.argv[1], sys.argv[2]


class Banc:
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.certificateError.connect(self._certificat)

    def _certificat(self, e):
        if hashlib.sha256(bytes(e.certificateChain()[0].toDer())).hexdigest() == empreinte:
            e.acceptCertificate()

    def javaScriptConsoleMessage(self, niveau, message, ligne, source):
        print("PAGE", message[:300], flush=True)


class Page(Banc, hote_explorer.Page):
    pass


class PageLieu(Banc, carte_lieu.PageLieu):
    pass


hote_explorer.Page, carte_lieu.PageLieu = Page, PageLieu
pages = "pages" in sys.argv
Fenetre = hote_pages.FenetrePages if pages else hote.Fenetre
montre = Fenetre.__init__


def init(self, *a, **k):
    montre(self, *a, **k)
    self.resize(1280, 800)
    vues = set()

    def regarder():
        for f in sorted(os.listdir(etapes)):
            if f.endswith(".js") and f not in vues:
                vues.add(f)
                code = open(os.path.join(etapes, f), encoding="utf-8").read()
                (self._carte.page if f.endswith(".lieu.js") else self.page).runJavaScript(code, 0, lambda r, f=f: print("ETAPE", f, r, flush=True))
    self._regard = QTimer(self)
    self._regard.timeout.connect(regarder)
    self._regard.start(200)


Fenetre.__init__ = init
execution = os.environ["XDG_RUNTIME_DIR"]
sys.argv = [sys.argv[0]]
if pages:
    sys.exit(hote_pages.lancer("telephone", None, os.path.join(os.environ["IGOR_FENETRE_PAGE"], "pages"), os.path.join(execution, "igor", "pages", "prise"), os.environ["IGOR_FENETRE_MAPBOX"]))
sys.exit(hote_explorer.lancer(os.path.join(os.environ["IGOR_FENETRE_PAGE"], "explorer"), os.environ["IGOR_FENETRE_MAPBOX"], os.path.join(execution, "igor", "explorer")))

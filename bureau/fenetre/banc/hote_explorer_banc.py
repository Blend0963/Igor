"""BANC SEULEMENT, dans la cloison : le vrai hôte d'Explorer (hote_explorer.py), à deux choses près. Le certificat du faux
Mapbox est accepté (lui seul : son empreinte est donnée), et un scénario (un fichier JavaScript par étape, déposé par le
banc) est joué dans la page. Rien de cela n'est dans le programme livré."""
import hashlib
import os
import sys

from PySide6.QtCore import QTimer
from PySide6.QtWebEngineCore import QWebEnginePage

from igor_fenetre import hote, hote_explorer

empreinte, etapes = sys.argv[1], sys.argv[2]


class Page(hote_explorer.Page):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.certificateError.connect(self._certificat)

    def _certificat(self, e):
        if hashlib.sha256(bytes(e.certificateChain()[0].toDer())).hexdigest() == empreinte:
            e.acceptCertificate()

    def javaScriptConsoleMessage(self, niveau, message, ligne, source):
        print("PAGE", message[:300], flush=True)


hote_explorer.Page = Page
montre = hote.Fenetre.__init__


def init(self, *a, **k):
    montre(self, *a, **k)
    self.resize(1280, 800)
    vues = set()

    def regarder():
        for f in sorted(os.listdir(etapes)):
            if f.endswith(".js") and f not in vues:
                vues.add(f)
                code = open(os.path.join(etapes, f), encoding="utf-8").read()
                self.page.runJavaScript(code, 0, lambda r, f=f: print("ETAPE", f, r, flush=True))
    self._regard = QTimer(self)
    self._regard.timeout.connect(regarder)
    self._regard.start(200)


hote.Fenetre.__init__ = init
execution = os.environ["XDG_RUNTIME_DIR"]
sys.argv = [sys.argv[0]]
sys.exit(hote_explorer.lancer(os.path.join(os.environ["IGOR_FENETRE_PAGE"], "explorer"), os.environ["IGOR_FENETRE_MAPBOX"], os.path.join(execution, "igor", "explorer")))

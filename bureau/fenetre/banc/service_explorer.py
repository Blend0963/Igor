"""BANC SEULEMENT : le VRAI service (ses vraies prises, sa vraie porte) devant un faux site et un FAUX Mapbox.
Arguments : le dossier d'exécution, le journal, le certificat et sa clé. Le fichier <journal>.etat contient l'état de l'écran."""
import http.server
import json
import math
import socket
import ssl
import sys
import threading
import time
from pathlib import Path

BUREAU = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(BUREAU), str(BUREAU / "tests")]
from faux import FaussesActions, FauxCapteurs, Journal  # noqa: E402
from igor_bureau.__main__ import prises  # noqa: E402
from igor_bureau.capteurs import Releveur  # noqa: E402
from igor_bureau.config import Reglages  # noqa: E402
from igor_bureau.etat import FichierEtat  # noqa: E402
from igor_bureau.porte import Porte  # noqa: E402
from igor_bureau.service import Bureau  # noqa: E402
from pages_banc import FauxSitePages  # noqa: E402

execution, journal, certificat, cle = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4]
LAT, LON = 48.8570, 2.3460
R = "/site/app/bureau/explorer/"


def noter(ligne):
    with open(journal, "a") as f:
        f.write(ligne + "\n")


def ecran():
    try:
        return Path(str(journal) + ".etat").read_text().strip()
    except OSError:
        return "actif"


def boites():
    f = []
    for i in range(-9, 10):
        for j in range(-9, 10):
            if i % 4 == 0 or j % 5 == 0:
                continue
            x, y, h = LON + i * .0011, LAT + j * .00075, 14 + (i * 7 + j * 13) % 5 * 7
            f.append({"type": "Feature", "properties": {"h": h}, "geometry": {"type": "Polygon", "coordinates": [[[x + a, y + b] for a, b in ((0, 0), (.0009, 0), (.0009, .0006), (0, .0006), (0, 0))]]}})
    return {"type": "FeatureCollection", "features": f}


# Un style qui se présente comme Standard (un fragment, ses réglages, ses étages), avec des immeubles inventés.
STYLE = {"version": 8, "name": "banc", "fragment": True, "glyphs": "mapbox://fonts/mapbox/{fontstack}/{range}.pbf",
         "schema": {k: {"default": v} for k, v in {"lightPreset": "day", "theme": "default", "showPointOfInterestLabels": True, "showTransitLabels": True, "show3dObjects": True}.items()},
         "lights": [{"id": "a", "type": "ambient", "properties": {"color": "#ffffff", "intensity": .5}}, {"id": "s", "type": "directional", "properties": {"color": "#ffffff", "intensity": .6, "direction": [210, 40], "cast-shadows": True}}],
         "sources": {"composite": {"type": "vector", "url": "mapbox://mapbox.mapbox-streets-v8"}, "b": {"type": "geojson", "data": boites()}},
         "layers": [{"id": "fond", "type": "background", "paint": {"background-color": ["match", ["config", "lightPreset"], "night", "#39424e", "dusk", "#5a5560", "dawn", "#77706c", "#cfccc4"]}},
                    {"id": "r", "type": "line", "source": "composite", "source-layer": "road"}, {"id": "middle", "type": "slot"},
                    {"id": "x", "type": "fill-extrusion", "source": "b", "paint": {"fill-extrusion-color": "#c9c2b6", "fill-extrusion-height": ["get", "h"]}}, {"id": "top", "type": "slot"}]}


class Mapbox(http.server.BaseHTTPRequestHandler):
    def _rendre(self, code, corps=b"", sorte="application/json"):
        noter(f"mapbox {self.command} {self.headers.get('Host')} {self.path.split('?')[0]} referer={self.headers.get('Referer')} origine={self.headers.get('Origin')}")
        self.send_response(code)
        for k, v in (("Content-Type", sorte), ("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Headers", "*"), ("Content-Length", str(len(corps)))):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(corps)

    def do_OPTIONS(self):
        self._rendre(204)

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self._rendre(204)

    def do_GET(self):
        if "/styles/v1/mapbox/standard" in self.path and "sprite" not in self.path:
            return self._rendre(200, json.dumps(STYLE).encode())
        if "/v4/" in self.path and ".json" in self.path:
            return self._rendre(200, json.dumps({"tilejson": "2.2.0", "tiles": ["https://api.mapbox.com/v4/x/{z}/{x}/{y}.vector.pbf"], "minzoom": 0, "maxzoom": 16}).encode())
        self._rendre(404)

    def log_message(self, *a):
        pass


serveur = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Mapbox)
contexte = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
contexte.load_cert_chain(certificat, cle)
serveur.socket = contexte.wrap_socket(serveur.socket, server_side=True)
threading.Thread(target=serveur.serve_forever, daemon=True).start()


def lieu(i, nom, dx, dy, **plus):
    return {"id": f"n{i}", "nom": nom, "sorte": "museum", "lat": LAT + dy, "lon": LON + dx, "distance": 270, "horaires": "Mo-Su 00:00-24:00" if i % 2 else "Mo-Su 09:00-17:00", **plus}


LIEUX = [lieu(1, "Musée inventé <b>", .0021, .0011), lieu(2, "Tour d'essai", -.0024, .0014), lieu(3, "Chapelle du banc", .0006, -.0016), lieu(4, "Galerie fictive", -.0041, -.0012)]
courbe = [[LON + .0021 * t / 20, LAT + .0011 * t / 20 + .0004 * math.sin(t / 3)] for t in range(21)]
site = FauxSitePages()
JETON = "pk." + "e30" * 10 + ".banc"
site.pages.update({
    ("GET", R + "carte"): {"token": JETON, "style": "mapbox://styles/mapbox/standard"}, ("POST", R + "autour"): {"lieux": LIEUX},
    ("POST", R + "chercher"): {"lieux": [dict(x, adresse="3 rue Inventée") for x in LIEUX]}, ("POST", R + "fiche"): {"horaires": None, "telephone": "01 00 00 00 00", "adresse": "3 rue Inventée"},
    ("POST", R + "telephone"): {"telephones": 1},
    ("POST", R + "trajet"): {"depart": {"lat": LAT, "lon": LON, "a": int(time.time() * 1000)}, "modes": [
        {"mode": "pied", "minutes": 5, "distance_m": 370, "tracé": courbe}, {"mode": "velo", "minutes": 3, "distance_m": 420, "tracé": courbe}, {"mode": "voiture", "minutes": 7, "distance_m": 900, "retard_min": 2, "tracé": courbe},
        {"mode": "transports", "minutes": 9, "options": [{"dep": "10:02", "arr": "10:11", "transfers": 0, "legs": [
            {"mode": "pedestrian", "duration": 120, "distance": 150, "dep": "10:02", "coords": courbe[:7]},
            {"mode": "metro", "line": "4", "color": "#bb4d98", "text_color": "#ffffff", "headsign": "Terminus", "from": "Station A", "to": "Station B", "dep": "10:05", "duration": 240, "distance": 900, "coords": courbe[6:]}]}]}]},
})
appel = site.page
site.page = lambda methode, chemin, *a, **k: (noter(f"site {methode} {chemin}"), appel(methode, chemin, *a, **k))[1]
site.position = lambda: {"etat": "fraiche", "position": {"lat": LAT, "lon": LON, "accuracy": 9, "at": int(time.time() * 1000)}}
bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0, periodes={}), Reglages(), FichierEtat(execution / "etat.json"), FaussesActions(), log=Journal(), horloge=time.monotonic, session=ecran)


def vers_le_faux(hote):
    noter("porte " + hote)
    return socket.create_connection(("127.0.0.1", serveur.server_address[1]), timeout=5)


for p in prises(execution, bureau, log=Journal()):
    if isinstance(p, Porte):
        p._relier = vers_le_faux
        servir = p._repondre
        p._repondre = lambda c, o, servir=servir: (noter("porte REFUS"), servir(c, o))[1]
    p.ouvrir()
print("pret", flush=True)
threading.Event().wait()

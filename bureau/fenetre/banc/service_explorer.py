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
         "schema": {k: {"default": v} for k, v in {"lightPreset": "day", "theme": "default", "theme-data": "", "colorLand": "#cfccc4", "colorBuildings": "#c9c2b6", "colorRoads": "#ffffff", "colorWater": "#88aaff", "showPointOfInterestLabels": True, "showTransitLabels": True, "show3dObjects": True}.items()},
         "lights": [{"id": "a", "type": "ambient", "properties": {"color": "#ffffff", "intensity": .5}}, {"id": "s", "type": "directional", "properties": {"color": "#ffffff", "intensity": .6, "direction": [210, 40], "cast-shadows": True}}],
         "sources": {"composite": {"type": "vector", "url": "mapbox://mapbox.mapbox-streets-v8"}, "b": {"type": "geojson", "data": boites()}},
         "layers": [{"id": "fond", "type": "background", "paint": {"background-color": ["config", "colorLand"]}},
                    {"id": "r", "type": "line", "source": "composite", "source-layer": "road", "paint": {"line-color": ["config", "colorRoads"], "line-width": 9}}, {"id": "middle", "type": "slot"},
                    {"id": "x", "type": "fill-extrusion", "source": "b", "paint": {"fill-extrusion-color": ["config", "colorBuildings"], "fill-extrusion-height": ["get", "h"]}}, {"id": "top", "type": "slot"}]}


# Les tuiles de lieux du faux Mapbox : un tout petit écrivain de tuiles vectorielles (couches « poi_label », « place_label », « road »).
def _v(n):
    s = b""
    while n > 127:
        s, n = s + bytes([n & 127 | 128]), n >> 7
    return s + bytes([n])


def _champ(n, octets):
    return _v(n << 3 | 2) + _v(len(octets)) + octets


def _couche(nom, sorte, objets):
    """objets : [(points dans la tuile, {propriété: valeur})]"""
    cles, valeurs, corps = [], [], b""
    for points, p in objets:
        tags = b""
        for k, v in p.items():
            if k not in cles:
                cles.append(k)
            if v not in valeurs:
                valeurs.append(v)
            tags += _v(cles.index(k)) + _v(valeurs.index(v))
        geo, x0, y0 = b"", 0, 0
        for i, (x, y) in enumerate(points):
            geo += (_v(1 << 3 | 1) if i == 0 else _v((len(points) - 1) << 3 | 2) if i == 1 else b"") + b"".join(_v(d << 1 if d >= 0 else (-d << 1) - 1) for d in (x - x0, y - y0))
            x0, y0 = x, y
        corps += _champ(2, _champ(2, tags) + _v(3 << 3) + _v(sorte) + _champ(4, geo))
    corps = _champ(1, nom.encode()) + corps + b"".join(_champ(3, k.encode()) for k in cles)
    for v in valeurs:
        corps += _champ(4, _champ(1, v.encode()) if isinstance(v, str) else _v(5 << 3) + _v(v))
    return _champ(3, corps + _v(5 << 3) + _v(4096) + _v(15 << 3) + _v(2))


NOMS = [("Boulangerie du banc", "bakery"), ("Café fictif", "cafe"), ("Pharmacie d'essai", "pharmacy"), ("Parking inventé", "parking"), ("Gare du banc", "rail"), ("Musée inventé <b>", "museum"),
        ("Supérette fictive", "grocery"), ("Hôtel du banc", "lodging"), ("Borne d'essai", "charging-station"), ("Jardin fictif", "park"), ("Mairie du banc", "town-hall"), ("Garage fictif", "car-repair"), ("Stade d'essai", "stadium")]
POIS = [(LON + dx, LAT + dy, {"name": n, "maki": m, "filterrank": 1 + i % 4}) for i, (n, m, dx, dy) in enumerate(
    (n + ("" if t == 0 else f" {t}"), m, .0021 if n.startswith("Musée") and t == 0 else ((i * 7 + t * 5) % 13 - 6) * .0011, .0011 if n.startswith("Musée") and t == 0 else ((i * 5 + t * 3) % 11 - 5) * .0008) for t in range(3) for i, (n, m) in enumerate(NOMS))]
VILLES = [(LON + dx, LAT + dy, {"name": n, "class": c, "symbolrank": r}) for n, c, r, dx, dy in
          (("Ville du banc", "settlement", 3, 0, 0), ("Bourg fictif", "settlement", 6, .9, .5), ("Port d'essai", "settlement", 5, -1.6, .8), ("Quartier nord", "settlement_subdivision", 9, .004, .03), ("Vieux quartier", "settlement_subdivision", 8, -.03, -.01))]


def tuile(z, x, y):
    def dedans(lon, lat):
        n, r = 2 ** z, math.radians(lat)
        return (int(((lon + 180) / 360 * n - x) * 4096), int(((1 - math.asinh(math.tan(r)) / math.pi) / 2 * n - y) * 4096))

    def points(l):
        return [([p], d) for p, d in ((dedans(lon, lat), d) for lon, lat, d in l) if 0 <= p[0] < 4096 and 0 <= p[1] < 4096]
    rues = [([dedans(LON - .02, LAT + j * .003 - .0004), dedans(LON + .02, LAT + j * .003 - .0004)], {"name": f"Rue inventée {j}", "class": "street"}) for j in range(-3, 4)] if z >= 13 else []
    return _couche("poi_label", 1, points(POIS) if z >= 12 else []) + _couche("place_label", 1, points(VILLES)) + _couche("road", 2, rues)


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
        if self.path.split("?")[0].endswith(".vector.pbf"):
            return self._rendre(200, tuile(*(int(v) for v in self.path.split("?")[0][:-len(".vector.pbf")].split("/")[-3:])), "application/x-protobuf")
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
    ("GET", R + "reperes"): {"maison": {"lat": LAT - .0006, "lon": LON - .0009}, "travail": {"lat": LAT + .02, "lon": LON + .03}, "voiture": {"lat": LAT - .0005, "lon": LON - .0009, "depuis": 1798000000000},
                             "lieux": [{"nom": "Club inventé", "lat": LAT + .0019, "lon": LON - .0004, "adresse": "3 rue X"}]},
    ("POST", R + "trajet"): {"depart": {"lat": LAT, "lon": LON, "a": int(time.time() * 1000)}, "modes": [
        {"mode": "pied", "minutes": 5, "distance_m": 370, "tracé": courbe}, {"mode": "velo", "minutes": 3, "distance_m": 420, "tracé": courbe}, {"mode": "voiture", "minutes": 7, "distance_m": 900, "retard_min": 2, "tracé": courbe},
        {"mode": "transports", "minutes": 9, "options": [{"dep": "10:02", "arr": "10:11", "transfers": 0, "legs": [
            {"mode": "pedestrian", "duration": 120, "distance": 150, "dep": "10:02", "coords": courbe[:7]},
            {"mode": "metro", "line": "4", "color": "#bb4d98", "text_color": "#ffffff", "headsign": "Terminus", "from": "Station A", "to": "Station B", "dep": "10:05", "duration": 240, "distance": 900, "coords": courbe[6:]}]}]}]},
})
appel = site.page
site.page = lambda methode, chemin, *a, **k: (noter(f"site {methode} {chemin}"), appel(methode, chemin, *a, **k))[1]
site.tel["position"] = {"lat": LAT, "lon": LON, "accuracy": 9, "at": int(time.time() * 1000)}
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

"""L'API du son de la machine du son, dans le processus igor-sound : Igor règle le volume
général (wpctl), le volume de la télé et le Bluetooth sans passer par Home
Assistant.

Un petit serveur HTTP de la bibliothèque standard, dans un fil. Il agit par le
même contrôleur (`Sound`) que la synchronisation avec Home Assistant, sous le
même verrou ; un changement est réécrit dans les entrées de Home Assistant, sinon
igor-sound réappliquerait l'ancienne valeur.

Chaque demande : adresse source dans `autorise` (sinon 403), puis jeton
`Authorization: Bearer` comparé à temps constant (sinon 401), puis route
(404, 405), corps JSON d'au plus 1 Ko sans clé inconnue (400). Une commande
qui échoue : 502 « son indisponible ». Le jeton n'est jamais journalisé.

  GET  /son
  POST /son/volume     {"cible": "general"|"tele"|"igor", "volume": 0..100}
  POST /son/muet       {"muet": bool}                  (le général)
  POST /son/bluetooth  {"action": "allumer"|"eteindre"|"appairer"|"deconnecter"
                        |"casque"|"enceintes"|"rechercher"|"musique"}
                       {"action": "connecter"|"appairer"|"deconnecter"|"oublier",
                        "appareil": "AA:BB:CC:DD:EE:FF"}
  (l'appli Bluetooth du mur, sur l'adaptateur des casques seulement : voir
  appli_bt.py ; « casque » et « enceintes » forcent la sortie : casque.py)
"""

from __future__ import annotations

import hmac
import json
import logging
import math
import os
import re
import stat
import threading
import time

from . import appli_bt, casque
from .voix_volume import ecrire_volume_igor, lire_volume_igor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

log = logging.getLogger("igor-ear")

BODY_MAX = 1024
MAX_CONNECTIONS = 8   # connexions simultanées ; au-delà, fermées sans réponse
READ_TIMEOUT = 5      # secondes, pour chaque lecture sur la socket
NAME_MAX = 60
TOKEN_MIN, TOKEN_MAX = 32, 128
SINK = "@DEFAULT_AUDIO_SINK@"
ACTIONS = {"allumer", "eteindre", "appairer", "deconnecter", "casque", "enceintes", "rechercher", "musique"}
ACTIONS_APPAREIL = {"connecter", "appairer", "deconnecter", "oublier"}
GARDE_SECONDES = 5.0


class SonIndisponible(Exception):
    """Une commande de son a échoué."""


class BadRequest(Exception):
    pass


# ----- le jeton -----
def read_token(path: str) -> str | None:
    """Le jeton du fichier, ou None (avec un avertissement) : fichier illisible,
    lisible par d'autres que son propriétaire, ou de longueur hors de 32 à 128."""
    if not path:
        return None
    p = Path(path).expanduser()
    try:
        mode = p.stat().st_mode
        if mode & (stat.S_IRWXG | stat.S_IRWXO):
            log.warning("Son API: %s est lisible par d'autres (0600 attendu); pas d'API", p)
            return None
        text = p.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeDecodeError) as err:
        log.warning("Son API: jeton illisible (%s); pas d'API", err.__class__.__name__)
        return None
    if not (TOKEN_MIN <= len(text) <= TOKEN_MAX) or not text.isascii() or not text.isprintable() or " " in text:
        log.warning("Son API: le jeton doit faire %d à %d caractères ASCII; pas d'API", TOKEN_MIN, TOKEN_MAX)
        return None
    return text


def parse_listen(text: str) -> tuple[str, int]:
    m = re.fullmatch(r"(.+):(\d{1,5})", str(text).strip())
    if not m or not 0 <= int(m.group(2)) <= 65535:
        raise ValueError(f'[son_api] ecoute must be "adresse:port", not "{text}"')
    return m.group(1).strip("[]"), int(m.group(2))


# ----- le volume général -----
def get_general(so) -> tuple[int, bool]:
    ok, out = so.run(["wpctl", "get-volume", SINK])
    m = re.match(r"\s*Volume:\s*(\d+(?:\.\d+)?)(.*)", out or "")
    if not ok or not m:
        raise SonIndisponible("wpctl get-volume")
    return max(0, min(100, int(round(float(m.group(1)) * 100)))), "[MUTED]" in m.group(2)


def get_output(so) -> str:
    try:
        vers = casque.sortie(so)  # où va l'égaliseur, s'il existe
    except Exception:  # noqa: BLE001 - la lecture de l'état ne doit pas échouer pour ça
        vers = None
    if vers:
        return vers
    ok, out = so.run(["wpctl", "inspect", SINK])
    if ok and (re.search(r'device\.api\s*=\s*"bluez5"', out) or re.search(r'node\.name\s*=\s*"bluez_output', out)):
        return "casque"
    return "enceintes"


def set_general(so, percent: int) -> None:
    value = max(0.0, min(1.0, percent / 100))  # jamais au-delà de 1.0
    ok, _ = so.run(["wpctl", "set-volume", SINK, f"{value:.2f}"])
    if not ok:
        raise SonIndisponible("wpctl set-volume")


def set_mute(so, muet: bool) -> None:
    ok, _ = so.run(["wpctl", "set-mute", SINK, "1" if muet else "0"])
    if not ok:
        raise SonIndisponible("wpctl set-mute")


# ----- l'état -----
def state(so) -> dict:
    volume, muet = get_general(so)
    tele = so.read_volume()
    try:
        bt = appli_bt.etat(so)
    except Exception:  # noqa: BLE001 - l'état du son ne doit pas échouer pour le Bluetooth
        bt = {"adaptateur": False}
    if bt.get("adaptateur"):
        branches = [a["nom"] for a in bt["connus"] if a["connecte"]]
        name = ", ".join(branches)[:NAME_MAX].strip()
        blue = {"actif": bt["actif"], "appareil": name or None, "appareils": bt["connus"] if bt["actif"] else [],
                "adaptateur": True, "recherche": bt["recherche"], "trouves": bt["trouves"], "qualite": bt["qualite"]}
    else:
        devices = so.connected_audio()
        powered = so.read_powered()
        name = ", ".join(n for _, n in devices)[:NAME_MAX].strip() if devices else ""
        blue = {"actif": bool(powered), "appareil": name or None,
                "appareils": casque.appaires(so) if powered else [], "adaptateur": False}
    return {"v": 1,
            "general": {"volume": volume, "muet": muet, "sortie": get_output(so)},
            "tele": {"volume": tele},
            "igor": {"volume": lire_volume_igor()},
            "bluetooth": blue}


# ----- les actions (sous le verrou du contrôleur) -----
def parse_volume(value) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) \
            or value < 0 or value > 100:
        raise BadRequest("volume")
    return int(round(value))


def act(so, route: str, body: dict) -> None:
    if route == "/son/volume":
        if set(body) != {"cible", "volume"}:
            raise BadRequest("clés")
        volume = parse_volume(body["volume"])
        if body["cible"] == "general":
            set_general(so, volume)  # wpctl ne touche pas l'état du contrôleur : sans verrou
            log.info("Son API: volume général à %d %%", volume)
        elif body["cible"] == "tele":
            with so.lock:
                if not so.set_volume(volume):
                    raise SonIndisponible("volume télé")
                so.publish_volume()  # sinon la synchronisation réappliquerait l'ancienne valeur
            log.info("Son API: volume télé à %d %%", volume)
        elif body["cible"] == "igor":
            try:
                ecrire_volume_igor(volume)
            except OSError as e:
                raise SonIndisponible("volume Igor") from e
            log.info("Son API: voix d'Igor à %d %%", volume)
        else:
            raise BadRequest("cible")
    elif route == "/son/muet":
        if set(body) != {"muet"} or not isinstance(body["muet"], bool):
            raise BadRequest("muet")
        set_mute(so, body["muet"])  # idem : sans verrou, pour ne pas attendre la synchronisation
        log.info("Son API: général %s", "muet" if body["muet"] else "non muet")
    elif route == "/son/bluetooth":
        if "appareil" in body or body.get("action") in ("connecter", "oublier"):
            action = body.get("action")
            if set(body) != {"action", "appareil"} or action not in ACTIONS_APPAREIL \
                    or not isinstance(body["appareil"], str):
                raise BadRequest("appareil")
            with so.lock:
                try:
                    ok = {"connecter": appli_bt.connecter, "appairer": appli_bt.appairer,
                          "deconnecter": appli_bt.deconnecter, "oublier": appli_bt.oublier}[action](so, body["appareil"])
                except ValueError as err:
                    # Sans adaptateur des casques par D-Bus (busctl absent, un adaptateur ambigu) :
                    # « connecter » garde l'ancien chemin, par l'adaptateur par défaut.
                    if str(err) != "adaptateur" or action != "connecter":
                        raise BadRequest("appareil") from None
                    try:
                        ok = casque.connecter(so, body["appareil"])
                    except ValueError:
                        raise BadRequest("appareil") from None
                so.publish_device(force=True)
            if not ok:
                raise SonIndisponible("bluetooth " + action)
            log.info("Son API: Bluetooth %s", action)
            return
        if set(body) != {"action"} or not isinstance(body["action"], str) \
                or body["action"] not in ACTIONS:
            raise BadRequest("action")
        action = body["action"]
        if action in ("casque", "enceintes"):
            with so.lock:
                if not casque.basculer(so, action):
                    raise SonIndisponible("sortie " + action)
            log.info("Son API: sortie vers %s", action)
            return
        with so.lock:
            if action in ("allumer", "eteindre"):
                if not (appli_bt.allumer(so, action == "allumer") or so.set_powered(action == "allumer")):
                    raise SonIndisponible("bluetooth")
                so.publish_powered()
            elif action == "rechercher":
                if not appli_bt.rechercher(so):
                    raise SonIndisponible("recherche bluetooth")
            elif action == "musique":
                appli_bt.garder_musique(so)
            elif action == "appairer":
                so.start_pairing()
            else:
                casque.deconnecter(so)  # le son revient aux enceintes ; publie l'appareil
        log.info("Son API: Bluetooth %s", action)


class Api:
    ROUTES = {"/son": "GET", "/son/volume": "POST", "/son/muet": "POST", "/son/bluetooth": "POST"}

    def __init__(self, so, token: str, allowed: list[str]):
        self.so, self.token, self.allowed = so, token.encode(), set(allowed)

    def handle(self, method: str, path: str, ip: str, auth: str, raw_body: bytes | None) -> tuple[int, dict]:
        """(code, réponse) pour une demande ; sans E/S réseau, pour les essais."""
        if ip not in self.allowed:
            return 403, {"error": "adresse refusée"}
        given = auth[7:] if auth.startswith("Bearer ") else ""
        if not hmac.compare_digest(given.encode("utf-8", "replace"), self.token):
            return 401, {"error": "jeton refusé"}
        path = path.split("?", 1)[0]
        if path not in self.ROUTES:
            return 404, {"error": "inconnu"}
        if method != self.ROUTES[path]:
            return 405, {"error": "méthode refusée"}
        try:
            if method == "POST":
                if raw_body is None or len(raw_body) > BODY_MAX:
                    raise BadRequest("corps")
                try:
                    body = json.loads(raw_body.decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    raise BadRequest("json") from None
                if not isinstance(body, dict):
                    raise BadRequest("objet")
                act(self.so, path, body)
            return 200, state(self.so)
        except BadRequest as err:
            return 400, {"error": f"demande invalide ({err})"}
        except SonIndisponible as err:
            log.warning("Son API: %s a échoué", err)
            return 502, {"error": "son indisponible"}
        except Exception as err:  # noqa: BLE001 - une demande ne doit pas arrêter le service
            log.warning("Son API: %s", err.__class__.__name__)
            return 502, {"error": "son indisponible"}


def make_server(api: Api, host: str, port: int) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        timeout = READ_TIMEOUT

        def _go(self, method: str) -> None:
            raw = None
            if method == "POST":
                try:
                    length = int(self.headers.get("Content-Length", "-1"))
                except ValueError:
                    length = -1
                raw = self.rfile.read(length) if 0 <= length <= BODY_MAX else b"x" * (BODY_MAX + 1)
            code, payload = api.handle(method, self.path, self.client_address[0],
                                       self.headers.get("Authorization", ""), raw)
            data = json.dumps(payload, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Connection", "close")  # une demande par connexion
            self.close_connection = True
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):  # noqa: N802
            self._go("GET")

        def do_POST(self):  # noqa: N802
            self._go("POST")

        def do_PUT(self):  # noqa: N802
            self._go("PUT")

        do_DELETE = do_PATCH = do_PUT

        def log_message(self, *args):  # le journal est tenu par Api, sans jeton
            pass

    class Server(ThreadingHTTPServer):
        daemon_threads = True

        def __init__(self, *a, **kw):
            self.slots = threading.BoundedSemaphore(MAX_CONNECTIONS)
            super().__init__(*a, **kw)

        def verify_request(self, request, client_address):
            # Dans le fil principal, avant tout fil et sans rien lire.
            if client_address[0] not in api.allowed:
                return False
            return self.slots.acquire(blocking=False)

        def process_request_thread(self, request, client_address):
            try:
                super().process_request_thread(request, client_address)
            finally:
                self.slots.release()

    return Server((host, port), Handler)


def garder(so) -> None:
    """Toutes les 5 s : un casque de l'adaptateur des casques tombé en mains-libres est remis en musique."""
    while True:
        time.sleep(GARDE_SECONDES)
        if not so.lock.acquire(blocking=False):
            continue
        try:
            appli_bt.garder_musique(so)
        except Exception as err:  # noqa: BLE001 - la garde doit continuer
            log.warning("Bluetooth: garde de la musique (%s)", err.__class__.__name__)
        finally:
            so.lock.release()


def start(so, listen: str, token_file: str, allowed: list[str]) -> ThreadingHTTPServer | None:
    """Lance l'API dans un fil si elle est configurée et que le jeton est bon ; sinon None."""
    if not listen or not token_file:
        return None
    token = read_token(token_file)
    if token is None:
        return None
    host, port = parse_listen(listen)
    try:
        server = make_server(Api(so, token, allowed), host, port)
    except OSError as err:
        log.warning("Son API: %s:%d impossible à ouvrir (%s); pas d'API", host, port, err.strerror or err)
        return None
    threading.Thread(target=server.serve_forever, daemon=True, name="son-api").start()
    threading.Thread(target=garder, args=(so,), daemon=True, name="bt-musique").start()
    log.info("Son API: à l'écoute sur %s:%d, %d adresse(s) autorisée(s)", host, port, len(allowed))
    return server

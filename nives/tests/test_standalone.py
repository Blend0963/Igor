"""standalone.sh, le démarrage de la VM : le chien de garde de Shodh.

Un faux Shodh (Python) répond à /health puis grossit ; un faux serveur (Node)
note son numéro de processus et IGOR_VERSION. Le chien de garde, réglé ici à
une seconde et à quelques dizaines de Mo, doit relancer Shodh seul : le
serveur continue, même processus.
"""

from __future__ import annotations

import os
import pathlib
import shutil
import signal
import socket
import subprocess
import sys
import time

import pytest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "rootfs/usr/local/bin/standalone.sh"

FAUX_SHODH = r'''#!/usr/bin/env python3
import http.server, os, sys, time
args = sys.argv[1:]
port = int(args[args.index("--port") + 1])
journal = os.environ["FAUX_JOURNAL"]
with open(journal, "a") as f:
    f.write("demarre %d\n" % os.getpid())
graisse = []
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200 if self.path == "/health" else 404)
        self.end_headers()
    def log_message(self, *a):
        pass
srv = http.server.HTTPServer(("127.0.0.1", port), H)
srv.timeout = 0.2
debut = time.time()
while True:
    srv.handle_request()
    # Grossit d'un coup, une seconde après le démarrage : la fuite de Shodh.
    if not graisse and time.time() - debut > 1:
        graisse.append(bytearray(os.urandom(1)) * (80 * 1024 * 1024))
'''

FAUX_SERVEUR = r'''
const fs = require("fs");
fs.writeFileSync(process.env.FAUX_SERVEUR, JSON.stringify({ pid: process.pid, version: process.env.IGOR_VERSION ?? null, autonome: process.env.IGOR_AUTONOME ?? null }));
setInterval(() => {}, 1000);
process.on("SIGTERM", () => process.exit(0));
'''


def _port_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _attendre(cond, delai=30.0):
    fin = time.time() + delai
    while time.time() < fin:
        if cond():
            return True
        time.sleep(0.2)
    return False


def _vivant(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    with open(f"/proc/{pid}/status") as f:
        return "zombie" not in f.read()


@pytest.mark.skipif(not shutil.which("node") or not shutil.which("curl") or not shutil.which("openssl"),
                    reason="node, curl et openssl sont nécessaires")
def test_le_chien_de_garde_relance_shodh_sans_arreter_le_serveur(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    shodh = tmp_path / "shodh"
    shodh.write_text(FAUX_SHODH.replace("/usr/bin/env python3", sys.executable, 1))
    shodh.chmod(0o755)
    serveur = tmp_path / "serveur"
    (serveur / "dist").mkdir(parents=True)
    (serveur / "dist/index.js").write_text(FAUX_SERVEUR)
    journal, note = tmp_path / "shodh.log", tmp_path / "serveur.json"
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HA_URL": "http://192.0.2.1:8123",
        "HA_TOKEN": "XXX",
        "IGOR_DATA_DIR": str(data),
        "IGOR_SHODH_BIN": str(shodh),
        "IGOR_SERVER_DIR": str(serveur),
        "IGOR_SHODH_PORT": str(_port_libre()),
        "IGOR_SHODH_CHECK_SEC": "2",
        "IGOR_SHODH_MAX_RSS_KB": str(40 * 1024),
        "IGOR_IMAGE_VERSION": "0.69.0",
        "FAUX_JOURNAL": str(journal),
        "FAUX_SERVEUR": str(note),
    }
    proc = subprocess.Popen(["bash", str(SCRIPT)], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, start_new_session=True)
    try:
        assert _attendre(lambda: note.exists() and note.read_text()), "le faux serveur n'a pas démarré"
        import json

        premier = json.loads(note.read_text())
        assert premier["version"] == "0.69.0"  # IGOR_VERSION exporté depuis la version de l'image
        # Le serveur sait qu'il tourne seul : l'ingress de Home Assistant y est dormant.
        assert premier["autonome"] == "1"
        # Shodh grossit, le chien de garde le relance au moins une fois.
        assert _attendre(lambda: journal.read_text().count("demarre") >= 2, 40), "Shodh n'a pas été relancé"
        time.sleep(1)
        assert proc.poll() is None, "le conteneur s'est arrêté"
        assert _vivant(premier["pid"]), "le serveur a été arrêté"
        assert json.loads(note.read_text())["pid"] == premier["pid"]  # pas relancé non plus
        # Le premier Shodh a bien disparu (pas deux mémoires sur le même dossier).
        pids = [int(l.split()[1]) for l in journal.read_text().splitlines()]
        assert not _vivant(pids[0])
    finally:
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            sortie, _ = proc.communicate(timeout=15)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            sortie, _ = proc.communicate()
    assert "XXX" not in sortie
    assert "restarting Shodh alone, the server keeps running" in sortie


@pytest.mark.skipif(not shutil.which("node") or not shutil.which("curl") or not shutil.which("openssl"),
                    reason="node, curl et openssl sont nécessaires")
def test_le_serveur_arrete_arrete_le_conteneur(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    shodh = tmp_path / "shodh"
    shodh.write_text(FAUX_SHODH.replace("/usr/bin/env python3", sys.executable, 1).replace("if not graisse", "if False"))
    shodh.chmod(0o755)
    serveur = tmp_path / "serveur"
    (serveur / "dist").mkdir(parents=True)
    (serveur / "dist/index.js").write_text("setTimeout(() => process.exit(3), 500);")
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HA_URL": "http://192.0.2.1:8123", "HA_TOKEN": "XXX",
        "IGOR_DATA_DIR": str(data), "IGOR_SHODH_BIN": str(shodh), "IGOR_SERVER_DIR": str(serveur),
        "IGOR_SHODH_PORT": str(_port_libre()), "FAUX_JOURNAL": str(tmp_path / "j"),
    }
    proc = subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True, text=True, timeout=60)
    assert proc.returncode != 0  # Docker relancera le conteneur entier
    # Et Shodh ne survit pas au conteneur.
    pids = [int(l.split()[1]) for l in (tmp_path / "j").read_text().splitlines()]
    assert _attendre(lambda: not any(_vivant(p) for p in pids), 10)


def test_sans_ha_url_le_demarrage_refuse(tmp_path):
    r = subprocess.run(["bash", str(SCRIPT)], env={"PATH": "/usr/bin:/bin", "IGOR_DATA_DIR": str(tmp_path)},
                       capture_output=True, text=True, timeout=10)
    assert r.returncode == 1 and "HA_URL" in r.stdout


@pytest.mark.skipif(not shutil.which("node") or not shutil.which("curl") or not shutil.which("openssl"),
                    reason="node, curl et openssl sont nécessaires")
def test_un_shodh_qui_s_arrete_est_relance_seul(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    shodh = tmp_path / "shodh"
    # Le premier Shodh s'arrête tout seul après une seconde et demie ; les suivants tiennent.
    code = FAUX_SHODH.replace("/usr/bin/env python3", sys.executable, 1).replace(
        "if not graisse and", "if open(journal).read().count('demarre') == 1 and time.time() - debut > 1.5:\n        sys.exit(2)\n    if False and")
    shodh.write_text(code)
    shodh.chmod(0o755)
    serveur = tmp_path / "serveur"
    (serveur / "dist").mkdir(parents=True)
    (serveur / "dist/index.js").write_text(FAUX_SERVEUR)
    journal, note = tmp_path / "shodh.log", tmp_path / "serveur.json"
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HA_URL": "http://192.0.2.1:8123", "HA_TOKEN": "XXX",
        "IGOR_DATA_DIR": str(data), "IGOR_SHODH_BIN": str(shodh), "IGOR_SERVER_DIR": str(serveur),
        "IGOR_SHODH_PORT": str(_port_libre()), "FAUX_JOURNAL": str(journal), "FAUX_SERVEUR": str(note),
    }
    proc = subprocess.Popen(["bash", str(SCRIPT)], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, start_new_session=True)
    try:
        assert _attendre(lambda: note.exists() and note.read_text())
        import json

        pid = json.loads(note.read_text())["pid"]
        assert _attendre(lambda: journal.read_text().count("demarre") >= 2, 30), "Shodh n'a pas été relancé"
        time.sleep(1)
        assert proc.poll() is None and _vivant(pid)
    finally:
        os.killpg(proc.pid, signal.SIGTERM)
        proc.communicate(timeout=15)

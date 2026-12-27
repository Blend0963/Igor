"""BANC SEULEMENT : lancée DANS la cloison à la place du programme, elle dit ce qu'on y voit. Une ligne de JSON."""
import json
import os
import socket
import sys


def voit(chemin):
    try:
        return sorted(os.listdir(chemin))
    except OSError:
        return None


def joint(port):
    s = socket.socket()
    s.settimeout(1)
    try:
        s.connect(("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        s.close()


execution = os.environ["XDG_RUNTIME_DIR"]
prise = socket.socket(socket.AF_UNIX)
try:
    prise.connect(os.path.join(execution, "igor", "prise"))
    prise.sendall(b'{"commande":"session"}\n')
    service = b'"ok": true' in prise.recv(4096)
except OSError:
    service = False
print(json.dumps({
    "uid": os.getuid(), "interfaces": [n for _, n in socket.if_nameindex()], "boucle_locale": joint(int(sys.argv[1])),
    "racine": voit("/"), "home": voit("/home"), "root": voit("/root"), "etc": voit("/etc"), "execution": voit(execution), "igor": voit(os.path.join(execution, "igor")),
    "run": voit("/run"), "environnement": sorted(os.environ), "service": service, "secrets": [c for c in sys.argv[2:] if os.path.lexists(c)], "ecrit_magasin": os.access("/nix/store", os.W_OK),
}))

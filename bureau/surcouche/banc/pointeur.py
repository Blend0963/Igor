"""Un pointeur pour le banc : pose la souris en (x, y) et clique, par le protocole « virtual pointer » de wlroots.

    python3 pointeur.py LARGEUR HAUTEUR X Y gauche|milieu|droit|survol|bas|haut

« survol » : la souris reste trois secondes sans cliquer. « bas », « haut » : deux doigts sur un pavé tactile font
défiler dans ce sens pendant 0,15 seconde, se lèvent (« leves » s'affiche alors), et le pointeur reste deux secondes.

Le compositeur sans écran du banc n'a aucune souris : ce petit client en déclare une, le temps d'un clic. Il parle
le protocole Wayland à la main (aucune bibliothèque) et ne sert qu'aux essais."""
import os
import socket
import struct
import sys
import time

BOUTONS = {"gauche": 0x110, "droit": 0x111, "milieu": 0x112}


def chaine(s):
    b = s.encode() + b"\0"
    return struct.pack("<I", len(b)) + b + b"\0" * (-len(b) % 4)


def message(objet, code, corps=b""):
    return struct.pack("<IHH", objet, code, 8 + len(corps)) + corps


def main(largeur, hauteur, x, y, bouton):
    s = socket.socket(socket.AF_UNIX)
    s.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"]))
    s.sendall(message(1, 1, struct.pack("<I", 2)) + message(1, 0, struct.pack("<I", 3)))     # get_registry, sync
    tampon, noms, fini = b"", {}, False
    while not fini:
        recu = s.recv(65536)
        if not recu:
            raise SystemExit("le compositeur a fermé la connexion")
        tampon += recu
        while len(tampon) >= 8:
            objet, code, taille = struct.unpack("<IHH", tampon[:8])
            if len(tampon) < taille:
                break
            corps, tampon = tampon[8:taille], tampon[taille:]
            if objet == 2 and code == 0:
                nom, n = struct.unpack("<II", corps[:8])
                noms[corps[8:8 + n - 1].decode()] = nom
            elif objet == 3:
                fini = True
    if "zwlr_virtual_pointer_manager_v1" not in noms:
        raise SystemExit("ce compositeur n'offre pas de pointeur virtuel")
    s.sendall(message(2, 0, struct.pack("<I", noms["zwlr_virtual_pointer_manager_v1"]) + chaine("zwlr_virtual_pointer_manager_v1") + struct.pack("<II", 1, 4)))
    s.sendall(message(4, 0, struct.pack("<II", 0, 5)))                                         # create_virtual_pointer
    ms = lambda: int(time.monotonic() * 1000) & 0xFFFFFFFF
    time.sleep(0.6)                                                                            # les programmes découvrent la souris
    for dx in (3, 0):                                                                          # un petit mouvement, puis l'endroit voulu
        s.sendall(message(5, 1, struct.pack("<IIIII", ms(), x + dx, y, largeur, hauteur)) + message(5, 4))
        time.sleep(0.3)
    if bouton in ("bas", "haut"):
        pas = 15 if bouton == "bas" else -15
        for _ in range(15):          # axis_source (doigts), axis (vertical, en 256es de pixel), frame
            s.sendall(message(5, 5, struct.pack("<I", 1)) + message(5, 3, struct.pack("<IIi", ms(), 0, pas * 256)) + message(5, 4))
            time.sleep(0.01)
        s.sendall(message(5, 5, struct.pack("<I", 1)) + message(5, 6, struct.pack("<II", ms(), 0)) + message(5, 4))        # axis_stop
        print("leves", flush=True)
        time.sleep(2)
    if bouton == "survol":
        time.sleep(3)
    for etat in (1, 0) if bouton in BOUTONS else ():
        s.sendall(message(5, 2, struct.pack("<III", ms(), BOUTONS[bouton], etat)) + message(5, 4))
        time.sleep(0.15)
    time.sleep(0.3)
    s.close()


if __name__ == "__main__":
    main(int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5])

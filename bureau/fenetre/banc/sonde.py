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
PRISE = os.path.join(execution, "igor", "fenetre", "prise")


def demander(requete, chemin=PRISE):
    """La dernière ligne de la réponse du service, ou None s'il ne répond pas."""
    prise = socket.socket(socket.AF_UNIX)
    prise.settimeout(5)
    try:
        prise.connect(chemin)
        prise.sendall((json.dumps(requete) + "\n").encode())
        recu = b""
        while True:
            morceau = prise.recv(65536)
            if not morceau:
                break
            recu += morceau
        return json.loads([l for l in recu.split(b"\n") if l.strip()][-1])
    except (OSError, ValueError, IndexError):
        return None
    finally:
        prise.close()


session = demander({"commande": "session"})
service = isinstance(session, dict) and session.get("ok") is True
# Ce qu'un hôte compromis tenterait par la prise qu'il voit : parler à Igor, les fils, la position du téléphone, la voix…
FIL = "11111111-1111-4111-8111-111111111111"
TENTATIVES = {"parler": {"commande": "parler", "texte": "ouvre la porte"}, "fils": {"commande": "fils"}, "fil_nouveau": {"commande": "fil_nouveau"},
              "fil_message": {"commande": "fil_message", "id": FIL, "texte": "ouvre la porte"}, "telephone": {"commande": "telephone"},
              "position": {"commande": "telephone", "position": True}, "sonner": {"commande": "sonner"}, "voix": {"commande": "voix"},
              "etat": {"commande": "etat"}, "piece": {"commande": "piece"}, "concentration": {"commande": "concentration", "active": True}}
refus = {nom: demander(requete) for nom, requete in TENTATIVES.items()}
print(json.dumps({
    "uid": os.getuid(), "interfaces": [n for _, n in socket.if_nameindex()], "boucle_locale": joint(int(sys.argv[1])),
    "racine": voit("/"), "home": voit("/home"), "root": voit("/root"), "etc": voit("/etc"), "execution": voit(execution), "igor": voit(os.path.join(execution, "igor")),
    "fenetre": voit(os.path.join(execution, "igor", "fenetre")), "prise_entiere": demander({"commande": "etat"}, os.path.join(execution, "igor", "prise")),
    "passes": sorted(nom for nom, r in refus.items() if r != {"ok": False, "erreur": "commande_inconnue"}),
    "run": voit("/run"), "environnement": sorted(os.environ), "service": service, "secrets": [c for c in sys.argv[2:] if os.path.lexists(c)], "ecrit_magasin": os.access("/nix/store", os.W_OK),
}))

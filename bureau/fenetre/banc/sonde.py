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
# Le dossier de la prise réservée : « fenetre » (Maison) ou, en quatrième argument, « pages » (la fenêtre Igor), ou « homelab ».
RESERVE = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] in ("fenetre", "pages", "homelab") else "fenetre"
PRISE = os.path.join(execution, "igor", RESERVE, "prise")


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


if RESERVE == "homelab":
    # Le dossier d'igor-poste : sa prise et rien d'autre ; et elle n'écoute pas cette sonde, qui n'est pas la fenêtre.
    POSTE = os.path.join(execution, "igor-poste")
    poste = {"dossier": voit(POSTE), "fenetre": voit(os.path.join(POSTE, "fenetre")), "etat": demander({"commande": "etat"}, os.path.join(POSTE, "fenetre", "prise"))}
else:
    poste = None

session = demander({"commande": "session"})
service = isinstance(session, dict) and session.get("ok") is True
# Ce qu'un hôte compromis tenterait par la prise qu'il voit : parler à Igor, les fils, la position du téléphone, la voix…
FIL = "11111111-1111-4111-8111-111111111111"
TENTATIVES = {"parler": {"commande": "parler", "texte": "ouvre la porte"}, "fils": {"commande": "fils"}, "fil_nouveau": {"commande": "fil_nouveau"},
              "fil_message": {"commande": "fil_message", "id": FIL, "texte": "ouvre la porte"}, "telephone": {"commande": "telephone"},
              "position": {"commande": "telephone", "position": True}, "sonner": {"commande": "sonner"}, "voix": {"commande": "voix"},
              "etat": {"commande": "etat"}, "piece": {"commande": "piece"}, "concentration": {"commande": "concentration", "active": True}}
if RESERVE != "fenetre":
    # Un hôte des pages compromis peut annoncer la page qu'il veut (limite dite) ; il ne doit rien obtenir SANS page,
    # ni une commande de la maison ou de la prise entière, ni un geste confirmé sans son argument.
    TENTATIVES = {**{nom: r for nom, r in TENTATIVES.items() if nom in ("parler", "voix", "etat", "piece", "concentration")}, "fils_sans_page": {"commande": "fils"},
                  "maison_vue": {"commande": "maison_vue", "page": "fils"}, "alarme": {"commande": "maison_alarme", "page": "fils", "action": "desarmer", "code": "0000"},
                  "memoire_depuis_fils": {"commande": "memoire", "page": "fils"}, "page_inconnue": {"commande": "fils", "page": "maison"}}
refus = {nom: demander(requete) for nom, requete in TENTATIVES.items()}
print(json.dumps({
    "uid": os.getuid(), "interfaces": [n for _, n in socket.if_nameindex()], "boucle_locale": joint(int(sys.argv[1])),
    "racine": voit("/"), "home": voit("/home"), "root": voit("/root"), "etc": voit("/etc"), "execution": voit(execution), "igor": voit(os.path.join(execution, "igor")),
    "fenetre": voit(os.path.join(execution, "igor", RESERVE)), "autre_fenetre": demander({"commande": "session"}, os.path.join(execution, "igor", "pages" if RESERVE == "fenetre" else "fenetre", "prise")), "prise_entiere": demander({"commande": "etat"}, os.path.join(execution, "igor", "prise")),
    "poste": poste,
    "passes": sorted(nom for nom, r in refus.items() if r != {"ok": False, "erreur": "commande_inconnue"}),
    "run": voit("/run"), "environnement": sorted(os.environ), "service": service, "secrets": [c for c in sys.argv[2:4] if os.path.lexists(c)], "ecrit_magasin": os.access("/nix/store", os.W_OK),
}))

"""Un FAUX service de bureau pour le banc de la fenêtre « Maison » : la prise, les neuf commandes, une maison inventée
(celle des essais de la page, test/maison-fictive.mjs, reçue en JSON). Il écrit chaque commande reçue (son nom seul)
dans un journal, pour que le banc voie ce que la page a demandé. Rien de vrai ici.

    python3 faux_service.py <prise> <maison.json> <journal> [etat]      etat : normal | hors-tunnel | verrouille
"""
import json
import os
import socket
import sys

prise, maison, journal = sys.argv[1:4]
etat = sys.argv[4] if len(sys.argv) > 4 else "normal"
M = json.load(open(maison, encoding="utf-8"))
os.makedirs(os.path.dirname(prise), mode=0o700, exist_ok=True)
if os.path.exists(prise):
    os.unlink(prise)
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.bind(prise)
os.chmod(prise, 0o600)
s.listen(8)


def etat_lu():
    """L'état se change en cours de banc par un fichier voisin du journal."""
    try:
        return open(journal + ".etat", encoding="utf-8").read().strip() or etat
    except OSError:
        return etat


def repondre(d):
    e, c = etat_lu(), d.get("commande")
    # Comme le vrai service sur la prise réservée à la fenêtre : rien d'autre que ses commandes.
    if c not in ("session", "maison_vue", "maison_plan", "maison_action", "maison_ambiance", "maison_eteindre", "maison_alarme", "maison_appareils", "maison_placer"):
        return {"ok": False, "erreur": "commande_inconnue"}
    if c == "session":
        return {"ok": True, "presence": "verrouille" if e == "verrouille" else "actif"}
    if e == "verrouille":
        return {"ok": False, "erreur": "verrouille"}
    frais = e != "hors-tunnel"
    if c == "maison_vue":
        return {"ok": True, "vue": M["vue"], "a": 1798405440000, "fraiche": frais, **({} if frais else {"hors_tunnel": True})}
    if c == "maison_plan":
        return {"ok": True, "plan": M["plan"], "rev": "rev-1", "modifiable": False, "fraiche": frais}
    if not frais:
        return {"ok": False, "erreur": "hors_ligne"}
    if c == "maison_action":
        for p in M["vue"]["pieces"]:
            for t in p["tuiles"]:
                if t["id"] == d.get("id"):
                    t["actif"] = not t["actif"]
                    return {"ok": True, "tuile": t}
    return {"ok": True}


while True:
    c, _ = s.accept()
    try:
        c.settimeout(2)
        recu = b""
        while b"\n" not in recu and len(recu) < 16384:
            morceau = c.recv(4096)
            if not morceau:
                break
            recu += morceau
        d = json.loads(recu.decode("utf-8"))
        with open(journal, "a", encoding="utf-8") as f:
            f.write(str(d.get("commande")) + (" " + str(d.get("id")) if d.get("commande") == "maison_ambiance" else "") + "\n")
        c.sendall((json.dumps(repondre(d), ensure_ascii=False) + "\n").encode())
    except (OSError, ValueError):
        pass
    finally:
        c.close()

"""Un FAUX service de bureau pour le banc de la fenêtre « Igor » : la prise des pages, le même tri que le vrai (une
page n'obtient que ses commandes, d'après pages.json), des données inventées (test/donnees-fictives.mjs, en JSON).
Il écrit chaque demande reçue dans un journal : « commande page [id ou recherche] [accord] [mot] ». Rien de vrai ici.

    python3 faux_service_pages.py <prise> <donnees.json> <pages.json> <journal>
L'état (normal | verrouille) se change en cours de banc par le fichier « <journal>.etat ».
"""
import json
import os
import socket
import sys

prise, donnees, table, journal = sys.argv[1:5]
D = json.load(open(donnees, encoding="utf-8"))
PAGES = {p["nom"]: p["commandes"] for p in json.load(open(table, encoding="utf-8")) if "document" in p}
os.makedirs(os.path.dirname(prise), mode=0o700, exist_ok=True)
if os.path.exists(prise):
    os.unlink(prise)
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.bind(prise)
os.chmod(prise, 0o600)
s.listen(8)
tours = 0
HOMELAB = {"homelab": "homelab", "homelab_reseau": "homelabReseau", "homelab_trafic": "homelabTrafic", "homelab_courbes": "homelabCourbes", "homelab_regles": "homelabRegles", "homelab_dns": "homelabDns"}


def verrouille():
    try:
        return open(journal + ".etat", encoding="utf-8").read().strip() == "verrouille"
    except OSError:
        return False


def repondre(d):
    global tours
    c, page = d.get("commande"), d.get("page")
    if c == "session" and page is None:
        return {"ok": True, "presence": "verrouille" if verrouille() else "actif"}
    if c not in PAGES.get(page, ()):
        return {"ok": False, "erreur": "commande_inconnue"}
    if verrouille():
        return {"ok": False, "erreur": "verrouille"}
    if c == "fils":
        if d.get("q") == "tour":
            tours += 1
            return {"ok": True, "fils": [], "tour": tours}
        return {"ok": True, "fils": D["fils"]}
    if c == "fil":
        f = next((x for x in D["fils"] if x["id"] == d.get("id")), None)
        if f is None:
            return {"ok": False, "erreur": "introuvable"}
        return {"ok": True, "fil": {"id": f["id"], "titre": f["titre"], "code": f["code"], "enCours": False, "partiel": "", "messages": D["messages"].get(f["id"], []), "avant": 0, "coupe": False}}
    if c in HOMELAB:
        return {"ok": True, **D[HOMELAB[c]]}
    if c == "memoire":
        return {"ok": True, "faits": D["faits"], "oublies": D["oublies"], "apprentissage": "explicit", "filsSeuls": 0}
    if c in ("fil_supprimer", "memoire_effacer_confirmer"):
        # Le vrai service pose ici sa question native (partie 7 du banc, avec le VRAI service) ; ce faux-ci n'efface rien.
        return {"ok": False, "erreur": "requete_invalide" if "accord" in d or "mot" in d else "annule"}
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
            f.write(" ".join(str(x) for x in (d.get("commande"), d.get("page") or "-", d.get("id") or d.get("q") or d.get("vers") or "") if x != "") + (" accord" if "accord" in d else "") + (" mot" if "mot" in d else "") + "\n")
        c.sendall((json.dumps(repondre(d), ensure_ascii=False) + "\n").encode())
    except (OSError, ValueError):
        pass
    finally:
        c.close()

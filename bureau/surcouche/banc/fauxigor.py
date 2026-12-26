# Un faux service d'Igor pour le banc : il écrit un fichier d'état et répond sur la prise (essai-reel.sh).
import json, os, socket, sys, time
d = os.environ["XDG_RUNTIME_DIR"] + "/igor"
os.makedirs(d, mode=0o700, exist_ok=True)
etat = {"version": 1, "maj": int(time.time()*1000), "site": "relie", "presence": "actif", "maison": True, "batterie": 80, "enCharge": False, "visio": False,
        "concentration": {"active": False, "jusqua": None},
        "telephone": {"joignable": True, "batterie": 51, "enCharge": False, "sonnerie": "vibreur", "vuA": int(time.time()*1000)-300000, "sonne": False, "attente": False},
        "machine": {"disqueLibre": 50000000000, "disqueTotal": 200000000000, "generation": {"numero": 142, "date": int(time.time()*1000)-90000000}, "generations": 12}, "ligne": "Igor est là"}
def ecrire():
    etat["maj"] = int(time.time()*1000)
    open(d + "/etat.tmp", "w").write(json.dumps(etat)); os.rename(d + "/etat.tmp", d + "/etat.json")
ecrire()
p = d + "/prise"
if os.path.exists(p): os.unlink(p)
s = socket.socket(socket.AF_UNIX); s.bind(p); s.listen(4)
while True:
    c, _ = s.accept()
    r = json.loads(c.makefile("rb").readline())
    print("recu", r, flush=True)
    def dire(o): c.sendall((json.dumps(o, ensure_ascii=False) + "\n").encode())
    if r["commande"] == "parler":
        for m in ["Bonjour. ", "<b>Ceci</b> reste ", "du texte brut ; ", "$(rien) n'est exécuté."]:
            dire({"texte": m}); time.sleep(0.3)
        dire({"ok": True, "reponse": "Bonjour. <b>Ceci</b> reste du texte brut ; $(rien) n'est exécuté."})
    elif r["commande"] == "concentration":
        etat["concentration"] = {"active": bool(r.get("active")), "jusqua": None}; ecrire(); dire({"ok": True, "concentration": etat["concentration"]})
    elif r["commande"] == "sonner":
        dire({"ok": False, "erreur": "hors_ligne"})
    else: dire({"ok": False, "erreur": "commande_inconnue"})
    c.shutdown(socket.SHUT_RDWR); c.close()

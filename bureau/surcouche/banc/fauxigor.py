# Un faux service d'Igor pour le banc : il écrit un fichier d'état et répond sur la prise (essai-reel.sh).
import json, os, signal, socket, sys, time
d = os.environ["XDG_RUNTIME_DIR"] + "/igor"
os.makedirs(d, mode=0o700, exist_ok=True)
etat = {"version": 1, "maj": int(time.time()*1000), "site": "relie", "presence": "actif", "maison": True, "batterie": 80, "enCharge": False, "visio": False,
        "concentration": {"active": False, "jusqua": None},
        "telephone": {"joignable": True, "batterie": 51, "enCharge": False, "sonnerie": "vibreur", "vuA": int(time.time()*1000)-300000, "sonne": False, "attente": False},
        "machine": {"disqueLibre": 50000000000, "disqueTotal": 200000000000, "generation": {"numero": 142, "date": int(time.time()*1000)-90000000}, "generations": 12}, "ligne": "Igor est là"}
def tuile(i, type, nom, piece, actif, valeur, texte, commandable=True):
    return {"id": i, "type": type, "nom": nom, "piece": piece, "actif": actif, "valeur": valeur, "texte": texte, "commandable": commandable}
# Des appareils inventés. Les textes « sales » doivent s'afficher tels quels : rien n'est interprété.
tuiles = {t["id"]: t for t in [
    tuile("a1", "lampe", "Lampe du bureau", "Bureau", True, 40, "40 %"),
    tuile("a2", "son", "Enceinte", "Bureau", False, None, "en pause"),
    tuile("a3", "volet", "Volet du bureau", "Bureau", False, 0, "fermé"),
    tuile("a4", "thermo", "Dehors", None, False, 7, "7°", False),
    tuile("a5", "prise", "Prise <b>du</b> bureau $(rien)", "Bureau", False, None, "éteinte"),
    tuile("a6", "lampe", "Lampe du salon", "Salon", False, 0, "éteinte"),
]}
def ecrire():
    etat["maj"] = int(time.time()*1000)
    open(d + "/etat.tmp", "w").write(json.dumps(etat)); os.rename(d + "/etat.tmp", d + "/etat.json")
ecrire()
# SIGUSR1 : l'écran se verrouille (ou se rouvre), comme le vrai service le dirait dans le fichier d'état.
def verrou(*_):
    etat["presence"] = "verrouille" if etat["presence"] == "actif" else "actif"; ecrire(); print("presence", etat["presence"], flush=True)
signal.signal(signal.SIGUSR1, verrou)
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
    elif r["commande"] == "piece":
        dire({"ok": True, "piece": "Bureau", "tuiles": list(tuiles.values())[:5]})
    elif r["commande"] == "maison":
        q = str(r.get("q", "")).lower()
        dire({"ok": True, "resultats": [t for t in tuiles.values() if q in t["nom"].lower() or q in (t["piece"] or "").lower()][:8]})
    elif r["commande"] == "maison_action":
        t = tuiles.get(r.get("id"))
        if t is None or not t["commandable"]: dire({"ok": False, "erreur": "pas_le_droit"})
        else:
            if r.get("action") == "regler": t["valeur"] = int(r["valeur"]); t["actif"] = t["valeur"] > 0
            else: t["actif"] = not t["actif"]
            if t["type"] == "lampe": t["texte"] = f"{t['valeur']} %" if t["actif"] else "éteinte"
            dire({"ok": True, "tuile": t})
    elif r["commande"] == "voix":
        # Comme le vrai service : le seul fichier voix.wav du dossier, lu puis toujours supprimé.
        f = d + "/voix.wav"
        try:
            son = open(f, "rb").read(); mode = oct(os.stat(f).st_mode & 0o777); os.unlink(f)
            print("voix", len(son), mode, son[:4], son[8:12], flush=True)
            dire({"ok": True, "texte": "" if r.get("annuler") else "allume la lampe du bureau"})
        except OSError:
            dire({"ok": False, "erreur": "aucun_enregistrement"})
    else: dire({"ok": False, "erreur": "commande_inconnue"})
    c.shutdown(socket.SHUT_RDWR); c.close()

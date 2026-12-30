# Un faux service d'Igor pour le banc : il écrit un fichier d'état et répond sur la prise (essai-reel.sh).
import json, os, signal, socket, sys, threading, time
d = os.environ["XDG_RUNTIME_DIR"] + "/igor"
os.makedirs(d, mode=0o700, exist_ok=True)
etat = {"version": 1, "maj": int(time.time()*1000), "site": "relie", "presence": "actif", "maison": True, "batterie": 80, "enCharge": False, "visio": False,
        "concentration": {"active": False, "jusqua": None},
        "telephone": {"joignable": True, "batterie": 51, "enCharge": False, "sonnerie": "vibreur", "vuA": int(time.time()*1000)-300000, "sonne": False, "attente": False},
        "machine": {"disqueLibre": 50000000000, "disqueTotal": 200000000000, "generation": {"numero": 142, "date": int(time.time()*1000)-90000000}, "generations": 12}, "ligne": ""}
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
# SIGHUP : la colonne d'une fenêtre d'Igor en demande une autre (le vrai service l'écrit ainsi dans le fichier d'état).
def demande(*_):
    etat["ouvrir"] = {"page": "notes", "a": int(time.time()*1000)}; ecrire()
signal.signal(signal.SIGHUP, demande)
# SIGUSR2 : l'écran vient de se verrouiller, mais le fichier d'état (relevé toutes les 5 s) dit encore « actif » :
# seule la commande « session », relue à l'instant, le sait.
frais = {"verrouille": False}
def verrou_frais(*_):
    frais["verrouille"] = not frais["verrouille"]; print("session fraiche verrouillee", frais["verrouille"], flush=True)
signal.signal(signal.SIGUSR2, verrou_frais)
# Des fils inventés, comme le site les rendrait une fois réduits par le vrai service. Les textes « sales » doivent
# s'afficher tels quels.
F1, F2 = "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"
fils = {F2: {"id": F2, "titre": "Les vacances <b>d'été</b>", "code": False, "enCours": False, "partiel": "", "avant": 0, "messages": [
    {"moi": True, "texte": "On part quand ?", "a": None, "etapes": []},
    {"moi": False, "texte": "Trois semaines en août, donc. $(rien) n'est exécuté.", "a": None, "etapes": [{"outil": "Agenda", "resume": "congés d'août"}]}]}}
quota = {"maison": 0}
# La conversation générale : deux échanges faits ailleurs (textes « sales » compris), puis ceux d'ici.
_ici = int(time.time()*1000)
commune = [{"moi": m, "texte": x, "a": _ici - il, "ou": ou, "coupe": False} for m, x, il, ou in [
    (True, "allume <b>le salon</b> $(rien)", 90000000, None), (False, "Le salon est allumé.", 89990000, None),
    (True, "quelle heure est-il ?", 3600000, "mur"), (False, "Il est l'heure du thé.", 3590000, "mur")]]
def note(moi, texte, coupe=False): commune.append({"moi": moi, "texte": texte, "a": int(time.time()*1000), "ou": None, "coupe": coupe})
arret = threading.Event()
parole = threading.Event()
# IGOR_FAUX_BORNE=1 : un PC borné. Le site lui ferme les fils (403, que le vrai service rend en « pas_le_droit ») ;
# il lui reste la question simple (« parler », la conversation générale).
borne = os.environ.get("IGOR_FAUX_BORNE") == "1"
p = d + "/prise"
if os.path.exists(p): os.unlink(p)
s = socket.socket(socket.AF_UNIX); s.bind(p); s.listen(8)
maj = {"n": 0}
def servir(c):
    r = json.loads(c.makefile("rb").readline())
    print("recu", r, flush=True)
    def dire(o): c.sendall((json.dumps(o, ensure_ascii=False) + "\n").encode())
    if r["commande"] == "session":
        dire({"ok": True, "presence": "verrouille" if frais["verrouille"] else etat["presence"]})
    elif r["commande"] == "heure":
        # Le panneau de l'heure : des rendez-vous de l'instant, aux textes « sales » ; PC borné : pas le droit.
        ici = int(time.time()*1000)
        if borne: dire({"ok": False, "erreur": "pas_le_droit"})
        elif r.get("quoi") == "agenda" and not r["de"] <= time.strftime("%Y-%m-%d") <= r["a"]: dire({"ok": True, "occurrences": []})
        elif r.get("quoi") == "agenda": dire({"ok": True, "occurrences": [
            {"titre": "Point <b>d'équipe</b> $(rien)", "debut": ici, "fin": ici + 60000, "journee": False, "lieu": "en visio", "couleur": "#a29c92"}] +
            [{"titre": f"Rendez-vous {i}", "debut": ici, "fin": None, "journee": True, "lieu": "", "couleur": None} for i in range(5)]})
        elif r.get("quoi") == "rappels": dire({"ok": True, "rappels": [{"texte": "Sortir les <i>poubelles</i>", "quand": ici + 86400000*2}]})
        else: dire({"ok": False, "erreur": "igor_indisponible"})
    elif r["commande"] == "igor_maj":
        if borne: dire({"ok": False, "erreur": "pas_le_droit"})
        elif r["quoi"] == "installer": maj["n"] = 1; dire({"ok": True, "id": "b" * 16, "vers": "0.132.0"})
        else:
            # Trois lectures en route, dont une où le serveur se tait, puis la fin.
            n = maj["n"]; maj["n"] += 1 if n else 0
            fait = n > 3
            if n == 2: dire({"ok": False, "erreur": "hors_ligne"})
            else: dire({"ok": True, "installee": "0.132.0" if fait else "0.131.0", "disponible": "0.132.0", "aJour": fait, "service": "pret", "enCours": 0 < n <= 3, "id": "b" * 16 if n else "a" * 16,
                        "code": "ok", "phase": "fait" if fait else "telechargement" if n else "repos", "vers": "0.132.0"})
    elif borne and r["commande"] in ("fils", "fil", "fil_nouveau", "fil_message", "fil_arreter"):
        dire({"ok": False, "erreur": "pas_le_droit"})
    elif r["commande"] == "conversation":
        dire({"ok": False, "erreur": "pas_le_droit"} if borne else {"ok": True, "messages": commune[-30:]})
    elif r["commande"] == "parler" and r["texte"].startswith("raconte"):
        # Une longue réponse, que « parler_arreter » interrompt (comme le site).
        arret.clear(); mots = ""; note(True, r["texte"])
        for i in range(40):
            if arret.is_set(): break
            mots += f"mot{i} "; dire({"texte": f"mot{i} "}); time.sleep(0.3)
        coupe = arret.is_set(); note(False, mots.strip() if coupe else "C'est tout.", coupe)
        dire({"ok": True, "reponse": "" if coupe else "C'est tout.", **({"interrompu": True} if coupe else {})}); print("fin", "interrompu" if coupe else "entier", flush=True)
    elif r["commande"] == "parler_arreter":
        arret.set(); dire({"ok": True})
    elif r["commande"] == "parler":
        for m in ["Il fait 19 degrés ", "dans le <b>bureau</b>."]:
            dire({"texte": m}); time.sleep(0.3)
        note(True, r["texte"]); note(False, "Il fait 19 degrés dans le <b>bureau</b>.")
        dire({"ok": True, "reponse": "Il fait 19 degrés dans le <b>bureau</b>."})
    elif r["commande"] == "dire":
        parole.clear(); dire({"debut": True}); parole.wait(2.5); dire({"ok": True, "issue": "coupe" if parole.is_set() else "dit"})
    elif r["commande"] == "taire":
        parole.set(); dire({"ok": True})
    elif r["commande"] == "fil_nouveau":
        fils[F1] = {"id": F1, "titre": "Nouveau fil", "code": False, "enCours": False, "partiel": "", "avant": 0, "messages": []}
        dire({"ok": True, "id": F1})
    elif r["commande"] == "fil_message":
        f = fils.get(r.get("id"))
        if f is None: dire({"ok": False, "erreur": "introuvable"})
        else:
            f["messages"].append({"moi": True, "texte": r["texte"], "a": None, "etapes": []})
            if r["texte"].startswith("raconte"):
                # Une longue réponse, que « fil_arreter » interrompt (comme le site : la fin dit « interrompu »).
                arret.clear(); dit = ""
                for i in range(40):
                    if arret.is_set(): break
                    dit += f"mot{i} "; dire({"texte": f"mot{i} "}); time.sleep(0.3)
                dire({"ok": True, "reponse": dit, "interrompu": arret.is_set()}); print("fin", "interrompu" if arret.is_set() else "entier", flush=True)
                c.shutdown(socket.SHUT_RDWR); c.close(); return
            dire({"etat": "Igor regarde…"}); time.sleep(0.3)
            dire({"etape": {"outil": "Maison", "resume": "état <i>des</i> lampes"}}); time.sleep(0.3)
            for m in ["Bonjour. ", "<b>Ceci</b> reste ", "du texte brut ; ", "$(rien) n'est exécuté."]:
                dire({"texte": m}); time.sleep(0.3)
            dire({"titre": "Bonjour <u>Igor</u>"})
            f["messages"].append({"moi": False, "texte": "Bonjour. <b>Ceci</b> reste du texte brut ; $(rien) n'est exécuté.", "a": None, "etapes": []})
            dire({"ok": True, "reponse": "Bonjour. <b>Ceci</b> reste du texte brut ; $(rien) n'est exécuté.", "interrompu": False})
    elif r["commande"] == "fil_arreter":
        arret.set(); dire({"ok": True})
    elif r["commande"] == "fils":
        q = str(r.get("q", "")).lower()
        dire({"ok": True, "fils": [{"id": f["id"], "titre": f["titre"], "maj": int(time.time()*1000) - 3600000, "enCours": False, "extrait": f["messages"][-1]["texte"] if f["messages"] else "",
                                    "epingle": False, "code": False, "messages": len(f["messages"])} for f in fils.values() if q in f["titre"].lower()]})
    elif r["commande"] == "fil":
        f = fils.get(r.get("id"))
        dire({"ok": True, "fil": f} if f else {"ok": False, "erreur": "introuvable"})
    elif r["commande"] == "concentration":
        etat["concentration"] = {"active": bool(r.get("active")), "jusqua": None}; ecrire(); dire({"ok": True, "concentration": etat["concentration"]})
    elif r["commande"] == "sonner":
        dire({"ok": False, "erreur": "hors_ligne"})
    elif r["commande"] == "piece":
        dire({"ok": True, "piece": "Bureau", "tuiles": list(tuiles.values())[:5]})
    elif r["commande"] == "maison":
        q = str(r.get("q", "")).lower()
        quota["maison"] += 1
        # « bureaux » : le site dit une fois « trop de demandes » (le dernier résultat doit rester à l'écran).
        if q == "bureaux" and quota.setdefault("refus", 0) == 0:
            quota["refus"] = 1; dire({"ok": False, "erreur": "trop_de_demandes"})
        else:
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
            print("voix annulee" if r.get("annuler") else "voix", len(son), mode, son[:4], son[8:12], flush=True)
            dire({"ok": True, "texte": "" if r.get("annuler") else "allume la lampe du bureau"})
        except OSError:
            dire({"ok": False, "erreur": "aucun_enregistrement"})
    else: dire({"ok": False, "erreur": "commande_inconnue"})
    c.shutdown(socket.SHUT_RDWR); c.close()
def proteger(c):
    try: servir(c)
    except Exception as e: print("erreur", type(e).__name__, e, flush=True)      # une demande abandonnée par la surcouche
while True:
    c, _ = s.accept()
    threading.Thread(target=proteger, args=(c,), daemon=True).start()

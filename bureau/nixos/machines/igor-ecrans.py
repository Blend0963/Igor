#!/usr/bin/env python3
"""igor-ecrans : les écrans, pour la page « Écrans » des réglages rapides.

  igor-ecrans liste                        en JSON : ce qui est relié, ses résolutions, ce qui est choisi
  igor-ecrans regler NOM CLE=VALEUR …      place=gauche|droite|dessus|dessous  recopie=oui|non
                                           mode=1920x1080@60.00|auto  echelle=1.25|auto
  igor-ecrans garder                       garde l'affichage essayé

Un choix est retenu pour CET écran (sa marque, son modèle, son numéro), et revient quand on le rebranche.
Une résolution, une échelle ou une recopie est d'abord ESSAYÉE : sans « garder » dans les 15 secondes, tout revient comme
avant, même si la surcouche s'arrête ou si l'écran est noir : le décompte est un processus à part, et le fichier de l'essai
porte lui-même son heure de fin (une session rouverte ensuite relit l'ancien affichage).

Les choix sont dans ~/.config/igor-ecrans/choix.json ; ~/.config/hypr/igor-ecrans.lua en est fabriqué, et Hyprland le lit.
Rien de ce que dit un écran n'y entre tel quel : le texte est nettoyé, puis écrit comme une chaîne Lua.
"""
import fcntl
import json
import os
import re
import subprocess
import sys
import time
from fractions import Fraction
from pathlib import Path

DELAI = float(os.environ.get("IGOR_ECRANS_DELAI", "15"))
CONF = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
CHOIX = CONF / "igor-ecrans" / "choix.json"
AVANT = CONF / "igor-ecrans" / "avant.json"
GARDE = CONF / "igor-ecrans" / "garde"
VERROU = CONF / "igor-ecrans" / "verrou"
LUA = CONF / "hypr" / "igor-ecrans.lua"
MODE = re.compile(r"[1-9][0-9]{2,4}x[1-9][0-9]{2,4}@[0-9]{1,3}(\.[0-9]{1,3})?")
PLACES = {"gauche": "auto-left", "droite": "auto-right", "dessus": "auto-up", "dessous": "auto-down"}
INTERNE = re.compile(r"(eDP|LVDS|DSI)-")
ECHELLES = [Fraction(n, 120) for n in (120, 144, 150, 160, 180, 192, 200, 210, 240, 300, 360)]


def hyprctl(*args):
    return subprocess.run(["hyprctl", *args], capture_output=True, text=True, timeout=10, check=True).stdout


def cle(m, ms):
    """Ce qui désigne l'écran : le début de ce qu'il dit de lui (Hyprland compare le début), coupé avant le premier
    caractère refusé ; trop court, ou partagé avec un autre écran relié, sa prise."""
    d = re.match(r'[ !#-\[\]-~]{0,120}', m.get("description") or "")[0].rstrip()
    seul = sum((x.get("description") or "").startswith(d) for x in ms) == 1
    return "desc:" + d if len(d) >= 4 and seul else m["name"]


def lire(f):
    try:
        d = json.loads(f.read_text())
        return {k: v for k, v in d.items() if isinstance(k, str) and isinstance(v, dict)}
    except (OSError, ValueError, AttributeError):
        return {}


def ecrire(f, texte):
    f.parent.mkdir(parents=True, exist_ok=True)
    t = f.with_name(f.name + ".nouveau")
    t.write_text(texte)
    os.replace(t, f)


def lua(choix, interne=None):
    lignes = ["-- Fabriqué par igor-ecrans (réglages rapides, « Écrans ») : ne pas le modifier ici."]
    for nom, c in sorted(choix.items()):
        if not re.fullmatch(r'[^"\\\x00-\x1f]{1,130}', nom):
            continue
        mode = c.get("mode") if MODE.fullmatch(str(c.get("mode"))) else "preferred"
        echelle = str(c.get("echelle", "auto"))
        echelle = echelle if re.fullmatch(r"[1-3](\.[0-9]{1,6})?", echelle) else "auto"
        place = PLACES.get(c.get("place"), "auto")
        miroir = f', mirror = "{interne}"' if c.get("recopie") is True and interne and re.fullmatch(r"[A-Za-z0-9-]+", interne) else ""
        lignes.append(f'hl.monitor({{ output = "{nom}", mode = "{mode}", position = "{place}", scale = "{echelle}"{miroir} }})')
    return "\n".join(lignes) + "\n"


def branches():
    return [m for m in json.loads(hyprctl("-j", "monitors", "all")) if isinstance(m.get("name"), str)]


def nom_interne(ms):
    return next((m["name"] for m in ms if INTERNE.match(m["name"])), None)


def appliquer(choix, ms, ancien=None):
    # L'écran du portable garde son nom même débranché du reste : « eDP-1 » sur un portable.
    texte = lua(choix, nom_interne(ms))
    if ancien is not None:      # un essai : passé son heure, le même fichier rend l'affichage d'avant
        texte = f"if os.time() < {int(time.time() + DELAI) + 1} then\n{texte}else\n{lua(ancien, nom_interne(ms))}end\n"
    ecrire(LUA, texte)
    hyprctl("reload")


def echelles(m, mode):
    l, h = (int(x) for x in mode.split("@")[0].split("x"))
    bonnes = [e for e in ECHELLES if (l / e).denominator == 1 and (h / e).denominator == 1 and l / e >= 960 and h / e >= 540]
    return [f"{float(e):.6f}".rstrip("0").rstrip(".") for e in bonnes]


def modes(m):
    vus = []
    for x in m.get("availableModes") or []:
        x = str(x).removesuffix("Hz")
        if MODE.fullmatch(x) and x not in vus:
            vus.append(x)

    def rang(x):
        taille, f = x.split("@")
        l, h = taille.split("x")
        return (-int(l) * int(h), -int(l), -float(f))
    return sorted(vus, key=rang)


def liste():
    recuperer()
    ms, choix = branches(), lire(CHOIX)
    interne = nom_interne(ms)
    lignes = []
    for m in sorted(ms, key=lambda m: (m["name"] != interne, m["name"])):
        c = choix.get(cle(m, ms), {})
        actuel = f'{m.get("width", 0)}x{m.get("height", 0)}@{m.get("refreshRate", 0):.2f}'
        miroir = str(m.get("mirrorOf", "none")) not in ("none", "")
        lignes.append({
            "nom": m["name"], "interne": m["name"] == interne,
            "titre": "Portable" if m["name"] == interne else " ".join(str(m.get("model") or m["name"]).split())[:40],
            "mode": actuel, "modes": modes(m), "modeAuto": "mode" not in c,
            "echelle": f'{m.get("scale", 1):.2f}', "echelles": echelles(m, actuel) if MODE.fullmatch(actuel) else [],
            "place": c.get("place", "droite"), "recopie": miroir or c.get("recopie") is True,
        })
    # Deux écrans du même modèle : leur prise les distingue.
    noms = [x["titre"] for x in lignes]
    for x in lignes:
        if noms.count(x["titre"]) > 1:
            x["titre"] = f'{x["titre"][:28]} ({x["nom"]})'
    return lignes


def prendre():
    VERROU.parent.mkdir(parents=True, exist_ok=True)
    f = open(VERROU, "w")
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.close()
        return None
    return f


def recuperer():
    """Un essai interrompu net (session coupée pendant les 15 secondes) : on revient à ce qui marchait."""
    if not AVANT.exists():
        return
    v = prendre()
    if v is None:
        return          # l'essai est en cours : c'est lui qui décide
    with v:
        if AVANT.exists():
            ancien = lire(AVANT)
            ecrire(CHOIX, json.dumps(ancien, ensure_ascii=False, indent=1))
            appliquer(ancien, branches())
            AVANT.unlink(missing_ok=True)


def regler(nom, demandes):
    recuperer()
    v = prendre()
    if v is None:
        print("igor-ecrans : un essai est déjà en cours.", file=sys.stderr)
        return 3
    with v:
        ms = branches()
        m = next((m for m in ms if m["name"] == nom), None)
        if m is None:
            print("igor-ecrans : cet écran n'est pas relié.", file=sys.stderr)
            return 2
        ancien = lire(CHOIX)
        c = dict(ancien.get(cle(m, ms), {}))
        essai = False
        for d in demandes:
            k, _, val = d.partition("=")
            if k == "place" and val in PLACES and not INTERNE.match(nom):
                c["place"] = val
            elif k == "recopie" and val in ("oui", "non") and not INTERNE.match(nom) and nom_interne(ms):
                c["recopie"] = val == "oui"
                essai = essai or c["recopie"]
            elif k == "mode" and val == "auto" or k == "echelle" and val == "auto":
                c.pop(k, None)
                essai = True
            elif k == "mode" and val in modes(m):
                c["mode"] = val
                c.pop("echelle", None)      # l'échelle d'avant ne convient pas forcément à cette résolution
                essai = True
            elif k == "echelle" and val in echelles(m, c.get("mode") or f'{m["width"]}x{m["height"]}@60'):
                c["echelle"] = val
                essai = True
            else:
                print(f"igor-ecrans : « {d} » n'est pas possible sur cet écran.", file=sys.stderr)
                return 2
        nouveau = {**ancien, cle(m, ms): c}
        GARDE.unlink(missing_ok=True)
        if essai:
            ecrire(AVANT, json.dumps(ancien, ensure_ascii=False, indent=1))
        ecrire(CHOIX, json.dumps(nouveau, ensure_ascii=False, indent=1))
        try:
            appliquer(nouveau, ms, ancien if essai else None)
            fin = time.monotonic() + DELAI
            while essai and not GARDE.exists():
                if time.monotonic() > fin:
                    raise TimeoutError
                time.sleep(0.1)
        except (TimeoutError, subprocess.SubprocessError, OSError):
            ecrire(CHOIX, json.dumps(ancien, ensure_ascii=False, indent=1))
            try:
                appliquer(ancien, ms)
            finally:
                AVANT.unlink(missing_ok=True)
            return 4
        if essai:
            ecrire(LUA, lua(nouveau, nom_interne(ms)))      # gardé : sans heure de fin
        AVANT.unlink(missing_ok=True)
        GARDE.unlink(missing_ok=True)
        return 0


def main(args):
    try:
        if args == ["liste"]:
            print(json.dumps(liste(), ensure_ascii=False))
            return 0
        if args == ["garder"]:
            if AVANT.exists():
                GARDE.touch()
            return 0
        if len(args) >= 3 and args[0] == "regler":
            if os.getsid(0) != os.getpid():     # à part : la surcouche peut s'arrêter pendant le décompte
                return subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), *args], start_new_session=True).wait()
            return regler(args[1], args[2:])
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        print(f"igor-ecrans : {e}", file=sys.stderr)
        return 1
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

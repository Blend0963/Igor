#!/usr/bin/env python3
"""igor-whonix-veille : garde la passerelle Whonix à l'heure et reliée. Une fois, puis fini (minuterie, et réveil).

Deux causes seulement la font redémarrer, PROPREMENT (comme on appuie sur le bouton : son disque et les gardes de Tor
restent) :
  horloge      l'heure du portable a avancé (ou reculé) sans elle, d'une minute ou plus : une mise en veille, une
               remise à l'heure. Une machine virtuelle ne le voit pas, et Tor refuse de se relier avec une heure fausse.
               On ne règle pas l'heure de l'intérieur : la passerelle est close, exprès. Au démarrage, elle relit celle
               du portable, puis Whonix l'affine lui-même.
  reconnexion  la maison répond par le tunnel, et Tor n'a réussi AUCUNE liaison depuis que la passerelle tourne, pendant
               cinq minutes. Deux essais au plus, puis on le dit et l'on n'insiste pas.
Jamais pendant que sa fenêtre est ouverte, ni dans la demi-heure qui suit, ni quand le modèle est en écriture (une mise à
jour serait coupée) : c'est remis.
Une passerelle que vous avez éteinte reste éteinte.

Un navigateur jetable resté ouvert pendant une veille a, lui aussi, l'heure fausse. On ne le ferme pas à votre place :
« /run/igor-whonix-veille/postes » le dit (heure), et la surcouche vous demande de le rouvrir.

Rien n'entre dans la passerelle. Lancé en root par whonix.nix, sans argument ni donnée venue d'ailleurs. Ce qu'il fait se
lit dans /run/igor-whonix-veille/etat (un mot), pour la barre.
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

E = os.environ.get
DOSSIER = Path(E("IGOR_VEILLE_DOSSIER", "/run/igor-whonix-veille"))
TCP = Path(E("IGOR_VEILLE_TCP", "/proc/net/tcp"))
PRISES = Path(E("IGOR_VEILLE_PRISES", "/proc/net/unix"))
PAUSE = Path(E("IGOR_VEILLE_PAUSE", "/run/igor-tunnel/pause"))
COMPTE = E("IGOR_VEILLE_UID", "791")
PASSERELLE = "igor-whonix-passerelle.service"
POSTES = E("IGOR_VEILLE_POSTES", "").split()
MODELE = "igor-whonix-modele.service"
ECRAN = "/run/igor-whonix/passerelle/ecran.sock"
ECART = 60          # secondes. Whonix déconseille de suspendre ses machines : une heure en retard se voit de dehors, et vous distingue
SANS_LIAISON = 300
ESSAIS = 2
APRES_FENETRE = 1800


def commande(*args, delai=20):
    return subprocess.run(args, capture_output=True, text=True, timeout=delai).stdout


def unite(nom):
    lignes = commande("systemctl", "show", "--timestamp=unix", "-p", "ActiveState,ActiveEnterTimestamp,ActiveEnterTimestampMonotonic", nom).splitlines()
    return dict(l.split("=", 1) for l in lignes if "=" in l)


def decalage(u, mur, montre):
    """Ce que l'heure du portable a fait de plus que le temps écoulé en marche, depuis que la passerelle tourne."""
    return (mur - float(u["ActiveEnterTimestamp"].lstrip("@"))) - (montre - int(u["ActiveEnterTimestampMonotonic"]) / 1e6)


def liaisons():
    n = 0
    for l in TCP.read_text().splitlines()[1:]:
        c = l.split()
        n += len(c) > 7 and c[3] == "01" and c[7] == COMPTE and "7F:" not in c[2]
    return n


def fenetre_ouverte():
    # Colonnes du noyau : 6 l'état (03 : quelqu'un est branché), 8 le chemin.
    return any(len(c) > 7 and c[5] == "03" and c[7] == ECRAN for c in (l.split() for l in PRISES.read_text().splitlines()))


def maison_repond():
    if PAUSE.exists():
        return False
    vues = [int(l.split()[1]) for l in commande("wg", "show", "maison", "latest-handshakes").splitlines() if len(l.split()) == 2 and l.split()[1].isdigit()]
    return bool(vues) and time.time() - max(vues) < 300


def dire(mot, ou="etat"):
    t = DOSSIER / f"{ou}.nouveau"
    t.write_text(mot + "\n")
    t.chmod(0o644)
    os.replace(t, DOSSIER / ou)


def postes_decroches():
    for nom in POSTES:
        u = unite(nom)
        if u.get("ActiveState") == "active" and abs(decalage(u, time.time(), time.monotonic())) >= ECART:
            return True
    return False


def redemarrer(raison):
    print(f"igor-whonix-veille : la passerelle redémarre ({raison}).")
    dire(raison)
    # « try- » : si vous venez de l'éteindre, elle le reste.
    try:
        subprocess.run(["systemctl", "try-restart", PASSERELLE], timeout=300, check=False)
    except subprocess.TimeoutExpired:
        print("igor-whonix-veille : elle tarde à redémarrer, on regardera au prochain passage.")


def memoire_lue():
    try:
        m = json.loads((DOSSIER / "memoire.json").read_text())
        return {"depart": str(m["depart"]), "sans": m["sans"] and float(m["sans"]), "essais": int(m["essais"]),
                "vue": m["vue"] is True, "fenetre": m["fenetre"] and float(m["fenetre"]), "nous": m["nous"] is True}
    except (OSError, ValueError, KeyError, TypeError):
        return {"depart": "", "sans": None, "essais": 0, "vue": False, "fenetre": None, "nous": False}


def main():
    DOSSIER.mkdir(parents=True, exist_ok=True)
    dire("heure" if postes_decroches() else "rien", "postes")
    m = memoire_lue()
    garder = lambda: (DOSSIER / "memoire.json").write_text(json.dumps(m))
    u = unite(PASSERELLE)
    montre = time.monotonic()
    if u.get("ActiveState") != "active":
        dire("rien")
        m.update(sans=None, essais=0, vue=False, fenetre=None, nous=False)
        garder()
        return 0
    depart = u["ActiveEnterTimestampMonotonic"]
    if depart != m["depart"]:
        # Elle vient de (re)démarrer. Si ce n'est pas nous, c'est vous : on repart de zéro.
        if not m["nous"]:
            dire("rien")
            m["essais"] = 0
        m.update(depart=depart, sans=None, vue=False, fenetre=None, nous=False)
    if fenetre_ouverte():
        m["fenetre"] = montre
    # Une mise à jour peut continuer sans sa fenêtre : on attend une demi-heure après l'avoir vue ouverte.
    occupee = (m["fenetre"] is not None and montre - m["fenetre"] < APRES_FENETRE) or unite(MODELE).get("ActiveState") in ("active", "activating", "deactivating")
    raison = None
    if liaisons() > 0:
        m.update(vue=True, sans=None, essais=0)
    if abs(decalage(u, time.time(), montre)) >= ECART:
        if occupee:
            dire("remis")
        else:
            raison = "horloge"
    elif m["vue"]:
        # Reliée, ou elle l'a été depuis son démarrage : Tor ferme ses liaisons quand personne ne s'en sert, et les
        # rouvre seul. Ce n'est pas une panne.
        dire("rien" if liaisons() > 0 else "repos")
    elif not maison_repond():
        m["sans"] = None     # rien à reprocher à Tor : c'est le tunnel qui manque
    else:
        m["sans"] = montre if m["sans"] is None else m["sans"]
        if montre - m["sans"] >= SANS_LIAISON:
            if m["essais"] >= ESSAIS:
                dire("abandon")
            elif not occupee:
                m["essais"] += 1
                raison = "reconnexion"
    if raison:
        m.update(sans=None, nous=True)
    garder()                 # avant de redémarrer : le compte des essais ne se perd pas
    if raison:
        redemarrer(raison)
    return 0


if __name__ == "__main__":
    sys.exit(main())

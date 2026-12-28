#!/usr/bin/env python3
"""igor-machines : les machines du portable, pour le lanceur et les clics droits. Il ne fait que montrer et ouvrir.

  igor-machines liste            en JSON : [{ id, nom, detail, genre, marche }]
  igor-machines maj              en JSON : où en est la mise à jour automatique des cloisons (null : pas activée)
  igor-machines ouvrir ID        ID : un mot de la table ci-dessous, ou l'UUID d'une machine persistante
  igor-machines fichier CHEMIN   ouvre une COPIE de ce fichier dans une machine jetable
  igor-machines lien [ADRESSE]   ouvre ce lien (sinon celui du presse-papiers) dans une machine jetable

IGOR_MACHINES (posé par le module NixOS) dit ce qui est installé : « jetable tor banque boxes ».
Lancé d'un menu, personne ne lit le terminal : quand une machine refuse de s'ouvrir, une notification dit pourquoi.
Les machines persistantes sont lues dans les fichiers de libvirt (votre session) : lister ne démarre rien.
"""
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import xml.etree.ElementTree as ET
from pathlib import Path

UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
IMAGES_WHONIX = Path(os.environ.get("IGOR_MACHINES_IMAGES", "/var/lib/igor/whonix"))
MAJ = Path(os.environ.get("IGOR_MACHINES_MAJ", "/var/lib/igor-cloisons"))      # nixos/cloisons-maj.nix
CAUSES = ("reseau", "place", "construction", "recul")

# id : (il faut, nom, détail, genre, commande)
TABLE = {
    "jetable-fichier": ("jetable", "Ouvrir un fichier", "Machine jetable", "jetable", ["igor-jetable", "--"]),
    "jetable": ("jetable", "Machine jetable", "Sans Internet", "jetable", ["igor-jetable"]),
    "jetable-reseau": ("jetable", "Machine jetable avec Internet", "Effacée à la fermeture", "jetable", ["igor-jetable", "--reseau"]),
    "lien": ("jetable", "Ouvrir le lien copié", "Machine jetable", "lien", ["igor-jetable-lien"]),
    "tor": ("tor", "Navigateur Tor", "Jetable", "tor", ["igor-jetable-tor"]),
    "tor-allumer": ("tor", "Allumer la passerelle Tor", "Whonix", "tor", ["igor-whonix", "demarrer"]),
    "tor-arreter": ("tor", "Éteindre la passerelle Tor", "Ferme le navigateur Tor", "tor", ["igor-whonix", "arreter"]),
    "tor-redemarrer": ("tor", "Redémarrer la passerelle Tor", "Ferme le navigateur Tor", "tor", ["igor-whonix", "redemarrer"]),
    "tor-maj-passerelle": ("tor", "Mises à jour de la passerelle Tor", "Vérifier", "tor", ["igor-whonix", "maj", "passerelle"]),
    "tor-maj-poste": ("tor", "Mises à jour du navigateur Tor", "Vérifier", "tor", ["igor-whonix", "maj", "poste"]),
    "banque": ("banque", "Navigateur isolé", "Banque, impôts", "banque", ["igor-navigateur-banque"]),
    "creer": ("boxes", "Nouvelle machine", "", "creer", ["gnome-boxes"]),
    "creer-iso": ("boxes", "Installer une image ISO", "Nouvelle machine", "creer", ["gnome-boxes"]),
}
# Ceux-là demandent d'abord un fichier, donné ensuite à la commande : (titre de la fenêtre, filtre).
CHOISIR = {
    "jetable-fichier": ("Ouvrir dans une machine jetable", None),
    "creer-iso": ("Choisir une image ISO", "Images disque | *.iso *.ISO *.img *.qcow2"),
}


def installes():
    return set(os.environ.get("IGOR_MACHINES", "").split())


def propre(texte, combien=80):
    """Un nom écrit par quelqu'un : une ligne, bornée, sans caractère de commande."""
    return " ".join("".join(c if c.isprintable() else " " for c in texte or "").split())[:combien]


def persistantes():
    conf = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "libvirt" / "qemu"
    marche = Path(os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}") / "libvirt" / "qemu" / "run"
    trouvees = []
    for f in sorted(conf.glob("*.xml")):
        try:
            racine = ET.fromstring(f.read_bytes())
        except (OSError, ET.ParseError):
            continue
        uuid = (racine.findtext("uuid") or "").strip().lower()
        if racine.tag != "domain" or not UUID.fullmatch(uuid):
            continue
        enMarche = (marche / f.name).exists()
        nom = propre(racine.findtext("title")) or propre(racine.findtext("name")) or "Machine sans nom"
        trouvees.append({"id": uuid, "nom": nom, "detail": "Allumée" if enMarche else "Éteinte", "genre": "gardee", "marche": enMarche})
    return sorted(trouvees, key=lambda m: m["nom"].lower())


def ecoute(dossier):
    """Une prise d'écran où quelqu'un écoute : la fenêtre est ouverte. Le dossier seul ne prouve rien (il survit à un arrêt brutal)."""
    try:
        prises = [p for p in dossier.iterdir() if re.fullmatch(r"wayland-\d{1,3}", p.name)]
        fd = os.open(dossier, os.O_PATH | os.O_NOFOLLOW)
    except OSError:
        return False
    try:
        for p in prises:
            with socket.socket(socket.AF_UNIX) as s:
                s.settimeout(1)
                try:
                    s.connect(f"/proc/self/fd/{fd}/{p.name}")
                    return True
                except OSError:
                    continue
    finally:
        os.close(fd)
    return False


def ouvertes():
    """Les cloisons ouvertes en ce moment (cloisons.nix y pose « reseau » quand la machine jetable a Internet)."""
    base = Path(os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}") / "igor-cloisons"
    la = {"banque"} if ecoute(base / "navigateur-isole") else set()
    for d in list(base.glob("jetable.*"))[:20]:
        if ecoute(d):
            la.add("jetable-reseau" if (d / "reseau").exists() else "jetable-fichier")
    return la


def maj():
    # Les intérieurs que le système en service fait renouveler ; aucun : la mise à jour automatique n'est pas activée.
    noms = [n for n in os.environ.get("IGOR_MACHINES_SUIVIES", "").split() if re.fullmatch(r"[0-9a-z]{32}-[a-z-]{1,60}", n)]
    if not noms:
        return None

    def lire(nom):
        try:
            with open(MAJ / nom) as f:
                return f.read(32).strip()
        except (OSError, ValueError):
            return ""
    try:
        installe = int((MAJ / "installe").stat().st_mtime)
    except OSError:
        return None
    verifie, cause = lire("verifie"), lire("cause")
    return {"verifie": int(verifie) if re.fullmatch(r"[0-9]{1,11}", verifie) else 0, "installe": installe, "cause": cause if cause in CAUSES else "",
            # Le système vient de changer : la version renouvelée pour lui n'est pas encore faite.
            "attente": not all((MAJ / n).is_symlink() for n in noms)}


def choisir(ident):
    """Le fichier choisi par l'utilisateur, ou None (il a fermé la fenêtre)."""
    titre, filtre = CHOISIR[ident]
    argv = ["zenity", "--file-selection", "--title", titre] + (["--file-filter", filtre] if filtre else [])
    try:
        r = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, check=False)
    except OSError as e:
        prevenir(titre, f"zenity : {e.strerror}")
        return None
    if r.returncode not in (0, 1):                 # 1 : la fenêtre a été fermée
        prevenir(titre, "La fenêtre de choix ne s'ouvre pas")
        return None
    chemin = os.fsdecode(r.stdout.removesuffix(b"\n"))
    return chemin if r.returncode == 0 and chemin.startswith("/") and os.path.isfile(chemin) else None


def passerelle_allumee():
    try:
        return subprocess.run(["systemctl", "is-active", "--quiet", "igor-whonix-passerelle.service"], timeout=5, check=False).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def liste():
    la, ouvert = installes(), ouvertes()
    lignes = []
    if "boxes" in la:
        lignes += persistantes()
    for cle, (il_faut, nom, detail, genre, _) in TABLE.items():
        if il_faut not in la:
            continue
        if cle.startswith("tor-") and (not (IMAGES_WHONIX / "passerelle.qcow2").exists()
                or (cle in ("tor-allumer", "tor-arreter", "tor-redemarrer") and passerelle_allumee() != (cle != "tor-allumer"))):
            continue
        if cle == "tor" and not all((IMAGES_WHONIX / f"{i}.qcow2").exists() for i in ("passerelle", "poste")):
            detail = "Images à installer : sudo igor-suite vm"
        lignes.append({"id": cle, "nom": nom, "detail": detail, "genre": genre, "marche": cle in ouvert})
    return lignes


def commande(ident):
    """La commande d'une machine : une liste fixe, ou l'UUID d'une machine qui existe. Rien d'autre."""
    la = installes()
    if ident in TABLE:
        return list(TABLE[ident][4]) if TABLE[ident][0] in la else None
    if "boxes" in la and any(m["id"] == ident for m in persistantes()):
        return ["gnome-boxes", "--open-uuid", ident]
    return None


def lancer(argv, titre):
    debut = time.monotonic()
    fin = []
    try:
        p = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, errors="replace")
    except OSError as e:
        prevenir(titre, f"{argv[0]} : {e.strerror}")
        return 1

    def lire():
        for l in p.stderr:
            sys.stderr.write(l)
            if l.strip():
                fin[:] = (fin + [l.strip()])[-3:]
    t = threading.Thread(target=lire, daemon=True)
    t.start()
    code = p.wait()
    t.join(1)
    # Une machine que l'on a utilisée puis fermée n'a rien à annoncer ; le lien refusé (2) a déjà sa propre notification.
    if code and time.monotonic() - debut < 60 and not (argv[0] == "igor-jetable-lien" and code == 2):
        prevenir(titre, "\n".join(fin) or "La machine ne s'est pas ouverte.")
    return code if code >= 0 else 1


def prevenir(titre, texte):
    try:
        subprocess.run(["notify-send", "--app-name=Igor", "--", titre, propre(texte, 400).replace("&", "&amp;").replace("<", "&lt;")], timeout=5, check=False)
    except (OSError, subprocess.TimeoutExpired):
        pass


def main(args):
    if args == ["liste"]:
        print(json.dumps(liste(), ensure_ascii=False))
        return 0
    if args == ["maj"]:
        print(json.dumps(maj()))
        return 0
    if len(args) == 2 and args[0] == "ouvrir":
        c = commande(args[1])
        if c is None:
            print("igor-machines : cette machine n'existe pas ici.", file=sys.stderr)
            return 2
        if args[1] in CHOISIR:
            fichier = choisir(args[1])
            if fichier is None:
                return 0
            c.append(fichier)
        nom = next((m["nom"] for m in liste() if m["id"] == args[1]), "Machine")
        return lancer(c, nom)
    if len(args) == 2 and args[0] == "fichier" and "jetable" in installes():
        return lancer(["igor-jetable", "--", os.path.abspath(args[1])], "Machine jetable")
    if args and args[0] == "lien" and len(args) <= 2 and "jetable" in installes():
        return lancer(["igor-jetable-lien", *args[1:]], "Machine jetable")
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

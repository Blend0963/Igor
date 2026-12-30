"""La table des pages d'Igor en fenêtre : `page/pages/pages.json`, embarqué, sans aucune donnée. Elle dit, pour chaque
page, son nom, son libellé (celui du lanceur), son titre et son rang dans la colonne (0 : absente de la colonne), son
groupe, son document et SES commandes ; un « renvoi » ne mène à aucun document (Maison et Parler à Igor s'ouvrent ailleurs).
Une page peut avoir SA fenêtre (`"fenetre": "homelab"`) : elle n'est alors servie que par elle, et n'est qu'un renvoi dans l'autre.

C'est la source unique : l'hôte en tire la table fixe des fichiers servis et le filtre du pont par document, la page
en reçoit `table.js` (noms et libellés seulement, fabriqué ici), le service tient la même liste (un essai compare)."""
import json
import os
import re
from collections import namedtuple

NOM = re.compile(r"\A[a-z]{3,12}\Z")
PIECE = re.compile(r"\A[a-z]{3,12}(-[a-z]{3,16})?\.(js|css)\Z")      # un morceau d'une page : son nom, ou son nom et un mot
COMMANDE = re.compile(r"\A[a-z_]{3,40}\Z")
FENETRES = ("pages", "homelab")          # `igor-fenetre pages` (sans précision), `igor-fenetre homelab`
PIECES_MAX = 24
GROUPES = ("Maison", "Dehors", "Igor", "Vous", "Système")
COMMUNS = {"/vide.html": "text/html", "/commun.css": "text/css", "/commun.js": "text/javascript", "/glisse.js": "text/javascript", "/riche.js": "text/javascript",
           "/graphe.js": "text/javascript", "/blocs.js": "text/javascript", "/fond.js": "text/javascript",
           "/table.js": "text/javascript", "/qwebchannel.js": "text/javascript"}

Table = namedtuple("Table", "entrees documents commandes fichiers")


def lire(dossier: str, fenetre: str = "pages") -> Table:
    """Lit et vérifie la table, telle que la voit cette fenêtre. Une table mal formée arrête le démarrage (`ValueError`)."""
    with open(os.path.join(dossier, "pages.json"), encoding="utf-8") as f:
        brut = json.load(f)
    if not isinstance(brut, list) or not 1 <= len(brut) <= 60:
        raise ValueError("pages.json : une liste de pages est attendue")
    entrees, documents, commandes, fichiers, vus = [], {}, {}, dict(COMMUNS), set()
    for p in brut:
        nom = p.get("nom") if isinstance(p, dict) else None
        if not isinstance(nom, str) or NOM.match(nom) is None or nom in vus or p.get("groupe") not in GROUPES or not isinstance(p.get("libelle"), str) or not 0 < len(p["libelle"]) <= 40 \
                or not isinstance(p.get("titre"), str) or not 0 < len(p["titre"]) <= 24 or type(p.get("rang")) is not int or not 0 <= p["rang"] <= 60:
            raise ValueError("pages.json : une page est mal formée")
        vus.add(nom)
        commun = {k: p[k] for k in ("nom", "libelle", "titre", "rang", "groupe")}
        if "document" not in p:
            if not isinstance(p.get("renvoi"), str) or len(p["renvoi"]) > 20:
                raise ValueError("pages.json : un renvoi est mal formé")
            entrees.append({**commun, "renvoi": p["renvoi"]})
            continue
        liste = p.get("commandes")
        if p["document"] != nom + ".html" or not isinstance(liste, list) or not liste or any(not isinstance(c, str) or COMMANDE.match(c) is None for c in liste):
            raise ValueError("pages.json : une page est mal formée")
        pieces = p.get("fichiers", [])      # une page faite de plusieurs morceaux dit lesquels : rien d'autre n'est servi
        if not isinstance(pieces, list) or len(pieces) > PIECES_MAX or len({str(f) for f in pieces}) != len(pieces) or any(not isinstance(f, str) or PIECE.match(f) is None or re.split(r"[-.]", f)[0] != nom or f == nom + ".js" or "/" + f in COMMUNS for f in pieces):
            raise ValueError("pages.json : un morceau de page est mal formé")
        sienne = p.get("fenetre", "pages")
        if sienne not in FENETRES:
            raise ValueError("pages.json : une page nomme une fenêtre inconnue")
        if sienne != fenetre:
            entrees.append({**commun, "renvoi": "igor-fenetre " + sienne})
            continue
        documents[p["document"]] = nom
        commandes[p["document"]] = tuple(liste)
        fichiers["/" + p["document"]] = "text/html"
        fichiers["/" + nom + ".js"] = "text/javascript"
        fichiers.update({"/" + f: "text/css" if f.endswith(".css") else "text/javascript" for f in pieces})
        entrees.append({**commun, "document": p["document"]})
    return Table(entrees, documents, commandes, fichiers)


def script(dossier: str, fenetre: str = "pages") -> str:
    """`table.js` : ce que la colonne des pages doit savoir. Ni commande, ni donnée."""
    return "window.IgorTable = " + json.dumps(lire(dossier, fenetre).entrees, ensure_ascii=False, separators=(",", ":")) + ";\n"

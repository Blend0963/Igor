"""Igor à côté du terminal (fenêtre Homelab, commande `homelab_aide`, pages/homelab.py) : une question, des procédures, un instantané. RIEN D'AUTRE.

    {"commande":"homelab_aide","quoi":"aide","question","machine","systeme"?,"sorties":[{"commande","texte"}],"fil":[{"de":"moi|igor","texte"}]}
        -> {"ok":true,"texte","etapes":[{"commande","modifie":bool}]}                    (8 étapes au plus)
    {"commande":"homelab_aide","quoi":"procedures"}                      -> {"ok":true,"procedures":[{"id","nom","etapes":[…]}]}
    {"commande":"homelab_aide","quoi":"procedure_ajouter","nom","etapes":["…"]}   -> {"ok":true}
    {"commande":"homelab_aide","quoi":"procedure_retirer","id"}          -> {"ok":true}
    {"commande":"homelab_aide","quoi":"instantane","machine","id"?}      -> {"ok":true,"serveur"?}  (« sans_instantane » : cette machine n'en propose pas ;
        « nom_ambigu » : deux machines portent ce nom, `id`, l'identifiant de l'élément, dit laquelle)

Ce service n'a AUCUN accès aux machines : ni clé, ni connexion, ni la prise du poste (igor_poste, un autre service, que
son enfermement lui cache). Il porte au site le texte que la personne a vu et envoyé, et rend des commandes à relire.
Une étape qui ne s'écrirait pas telle qu'on la lit (retour à la ligne, signe invisible) est retirée ici aussi ; sans la
marque « modifie: false » du site, une étape est réputée modifier. Mêmes gardes que les pages : écran ouvert, PC administrateur."""
import re
import unicodedata

from .pages.commun import Refus, arguments, elements, liste, motif, parmi, texte
from .pages.homelab import BASE, REF
from .texte import texte_net

AIDE_DELAI_S = 90
ETAPES_MAX = 8
PROCEDURE_ETAPES_MAX = 20
INSTANTANE = "Créer un instantané"
NOM = re.compile(r"\A[a-z0-9][a-z0-9-]{0,39}\Z")
ELEMENT = re.compile(r"\A[A-Za-z0-9_.:-]{1,64}\Z")
PROCEDURE = re.compile(r"\Ap_[0-9a-f]{12}\Z")
_CACHES = re.compile("[\u00ad\u200b-\u200d\u2060-\u2064\ufeff\ufffd]")


def _ligne(maxi: int, vide: bool = False):
    """Une ligne à envoyer : bornée ; refusée plutôt que retouchée."""
    def forme(v):
        if not isinstance(v, str) or len(v) > maxi or "\n" in v or "\t" in v or texte_net(v) != v or not (vide or v.strip()):
            raise ValueError("ligne")
        return v
    return forme


def _objet(**formes):
    def forme(v):
        if not isinstance(v, dict) or set(v) != set(formes):
            raise ValueError("objet")
        return {k: f(v[k]) for k, f in formes.items()}
    return forme


def _etape(x):
    c = x.get("commande") if isinstance(x, dict) else None
    if not isinstance(c, str) or not 0 < len(c) <= 500 or not c.strip() or "\n" in c or "\t" in c or texte_net(c) != c or _CACHES.search(c):
        return None
    return {"commande": c, "modifie": x.get("modifie") is not False}


def _aide(p, requete, ecrire):
    a = arguments(requete, question=texte(1000, lignes=True), machine=_ligne(60), systeme=_ligne(60, True),
                  sorties=liste(_objet(commande=_ligne(500, True), texte=texte(8000, lignes=True)), 3),
                  fil=liste(_objet(de=parmi("moi", "igor"), texte=texte(2000, lignes=True)), 12))
    if not {"question", "machine"} <= set(a):
        raise ValueError("question")
    r = p.site("POST", BASE + "/aide", {"sorties": [], "fil": [], **a, "systeme": a.get("systeme") or None}, maxi=128 * 1024, delai=AIDE_DELAI_S)
    dit, etapes = texte_net(r.get("texte"), 4000).strip(), elements(r.get("etapes"), _etape, ETAPES_MAX)
    if not dit and not etapes:
        raise Refus("igor_indisponible")
    return {"ok": True, "texte": dit, "etapes": etapes}


def _procedure(x):
    if not isinstance(x, dict) or not isinstance(x.get("id"), str) or PROCEDURE.match(x["id"]) is None or not isinstance(x.get("nom"), str):
        return None
    etapes = elements(x.get("etapes"), _etape, PROCEDURE_ETAPES_MAX)
    nom = " ".join(texte_net(x["nom"], 60).split())
    return {"id": x["id"], "nom": nom, "etapes": etapes} if nom and etapes else None


def _procedures(p, requete, ecrire):
    arguments(requete)
    return {"ok": True, "procedures": elements(p.site("GET", BASE + "/procedures", maxi=2 * 1024 * 1024).get("procedures"), _procedure, 100)}


def _ajouter(p, requete, ecrire):
    a = arguments(requete, nom=texte(60), etapes=liste(_ligne(500), PROCEDURE_ETAPES_MAX, 1))
    if len(a) != 2:
        raise ValueError("procédure")
    p.site("POST", BASE + "/procedures", {"nom": a["nom"], "etapes": [{"commande": c} for c in a["etapes"]]})
    return {"ok": True}


def _retirer(p, requete, ecrire):
    a = arguments(requete, id=motif(PROCEDURE))
    if not a:
        raise ValueError("id")
    p.site("POST", BASE + "/procedures/retirer", a)
    return {"ok": True}


def nom_de_terminal(nom) -> str:
    """Le nom d'un élément du Homelab, tel que la page le donne au terminal (homelab-pieces.js, `nomTerminal`)."""
    net = "".join(c for c in unicodedata.normalize("NFD", nom.lower() if isinstance(nom, str) else "") if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", net).strip("-")[:40].rstrip("-")


def _instantane(p, requete, ecrire):
    """L'action « Créer un instantané » de l'élément de ce nom, si Home Assistant la donne ; le site peut demander un accord.
    Deux machines du même nom sur deux serveurs : jamais la première venue. Sans `id`, c'est refusé."""
    a = arguments(requete, machine=motif(NOM), id=motif(ELEMENT))
    if "machine" not in a:
        raise ValueError("machine")
    lus = p.site("GET", BASE, maxi=4 * 1024 * 1024).get("elements")
    lus = [e for e in lus if isinstance(e, dict)] if isinstance(lus, list) else []
    # Un appareil ou un conteneur Docker du même nom n'est pas une autre machine ; une VM qui n'offre pas d'instantané, si.
    vises = [(e, ref) for e in lus if nom_de_terminal(e.get("nom")) == a["machine"] and a.get("id") in (None, e.get("id"))
             and ((ref := _ref_instantane(e)) or e.get("type") == "vm" or (e.get("type") == "ct" and e.get("lxc") is True))]
    if len(vises) > 1:
        raise Refus("nom_ambigu")
    if not vises or not vises[0][1]:
        raise Refus("sans_instantane")
    e, ref = vises[0]
    serveur = next((" ".join(texte_net(h["nom"], 60).split()) for h in lus if e.get("hote") and h.get("id") == e["hote"] and isinstance(h.get("nom"), str)), "")
    p.site_confirme(BASE + "/action", {"ref": ref}, AIDE_DELAI_S, f"Serveur : {serveur}" if serveur else "")
    return {"ok": True, **({"serveur": serveur} if serveur else {})}


def _ref_instantane(e) -> str | None:
    return next((x["ref"] for x in (e.get("actions") if isinstance(e.get("actions"), list) else [])
                 if isinstance(x, dict) and x.get("nom") == INSTANTANE and isinstance(x.get("ref"), str) and REF.match(x["ref"])), None)


PARTIES = {"aide": _aide, "procedures": _procedures, "procedure_ajouter": _ajouter, "procedure_retirer": _retirer, "instantane": _instantane}


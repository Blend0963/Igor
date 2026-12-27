"""La page « Notes » : la liste (un extrait par note, jamais les corps), une note en grand, écrire, créer, épingler,
étiqueter, corbeille et « restaurer ».

La prise prend 16 Kio par demande : une note de plus de 12 Kio se LIT (100 Ko au plus) mais ne se modifie pas d'ici
(`modifiable: false`). L'écriture envoie la `base` lue : si la note a changé ailleurs, le site fusionne ou fait une
copie, et la réponse le dit. Les réglages « accès d'Igor », « commune » et « modèle local » restent sur le site.
"""
from ..client import NOTES_MAX
from .commun import Refus, arguments, bloc, booleen, dans, elements, entier, id_ou_rien, ident, ligne, liste, moment, naturel, octets, parmi, texte

NOTES_LISTE_MAX = 2000
CORPS_LU_MAX = 100 * 1024       # ce que le site garde
CORPS_ECRIT_MAX = 12 * 1024     # ce qui tient dans une demande de la prise
EXTRAIT_MAX = 140
ETIQUETTES_MAX, ETIQUETTE_MAX = 20, 40
FUSIONS = ("aucune", "fusionnee", "copie")


def _etiquettes(v) -> list:
    return [e for e in (ligne(x, ETIQUETTE_MAX) for x in (v if isinstance(v, list) else [])[:ETIQUETTES_MAX] if isinstance(x, str)) if e]


def _commun(n) -> dict:
    return {"id": n["id"], "titre": ligne(n.get("titre"), 200), "sorte": dans(n.get("sorte"), ("note", "liste"), "note"), "etiquettes": _etiquettes(n.get("etiquettes")),
            "epinglee": n.get("epinglee") is True, "commune": n.get("commune") is True, "modifiee": moment(n.get("modifiee")), "corbeille": moment(n.get("supprimee")) is not None}


def _resume(n):
    if not isinstance(n, dict) or id_ou_rien(n.get("id")) is None:
        return None
    r = _commun(n)
    corps = n.get("corps") if isinstance(n.get("corps"), str) else ""
    lignes = [l.strip() for l in corps[:4000].split("\n") if l.strip()]
    if lignes and r["titre"] and lignes[0].lstrip("# ").strip() == r["titre"]:
        lignes = lignes[1:]         # le titre n'est pas répété dans l'extrait
    r["extrait"] = ligne(" · ".join(lignes), EXTRAIT_MAX)
    return r


def _note(n):
    if not isinstance(n, dict) or id_ou_rien(n.get("id")) is None:
        return None
    r = _commun(n)
    corps = n.get("corps") if isinstance(n.get("corps"), str) else ""
    r["corps"] = bloc(corps.encode("utf-8", "replace")[:CORPS_LU_MAX].decode("utf-8", "ignore"), CORPS_LU_MAX)
    r["version"] = naturel(n.get("version"))
    r["conflit"] = n.get("conflit") is True
    r["modifiable"] = not r["corbeille"] and r["version"] >= 1 and len(corps.encode("utf-8", "replace")) <= CORPS_ECRIT_MAX
    return r


def _rendue(r, identifiant=None) -> dict:
    n = _note(r.get("note"))
    if n is None or (identifiant is not None and n["id"] != identifiant):
        raise Refus("igor_indisponible")
    return n


def _liste(p, requete, ecrire):
    arguments(requete)
    r = p.site("GET", "/site/app/notes", question={"depuis": 0}, maxi=NOTES_MAX)       # « depuis » : la corbeille comprise
    notes = elements(r.get("notes"), _resume, NOTES_LISTE_MAX)
    notes.sort(key=lambda n: (n["corbeille"], not n["epinglee"], -(n["modifiee"] or 0)))
    return {"ok": True, "notes": notes}


def _lire(p, requete, ecrire):
    a = arguments(requete, id=ident)
    identifiant = ident(a.get("id"))
    return {"ok": True, "note": _rendue(p.site("GET", f"/site/app/notes/{identifiant}", maxi=CORPS_LU_MAX * 8), identifiant)}


def _creer(p, requete, ecrire):
    a = arguments(requete, corps=octets(CORPS_ECRIT_MAX), sorte=parmi("note", "liste"))
    if "corps" not in a:
        raise ValueError("corps")
    return {"ok": True, "note": _rendue(p.site("POST", "/site/app/notes", a))}


def _ecrire(p, requete, ecrire):
    a = arguments(requete, id=ident, corps=octets(CORPS_ECRIT_MAX), base=entier(1, 10 ** 9))
    identifiant = ident(a.get("id"))
    if "corps" not in a or "base" not in a:
        raise ValueError("corps et base")
    r = p.site("PUT", f"/site/app/notes/{identifiant}", {"corps": a["corps"], "base": a["base"]}, maxi=CORPS_LU_MAX * 8)
    fusion = dans(r.get("fusion"), FUSIONS, "aucune")
    return {"ok": True, "note": _rendue(r, identifiant), "fusion": fusion, "copie": id_ou_rien(r.get("copie")) if fusion == "copie" else None}


def _regler(p, requete, ecrire):
    a = arguments(requete, id=ident, etiquettes=liste(texte(ETIQUETTE_MAX), ETIQUETTES_MAX), epinglee=booleen)
    identifiant = ident(a.pop("id", None))
    if not a:
        raise ValueError("rien à régler")
    return {"ok": True, "note": _rendue(p.site("PATCH", f"/site/app/notes/{identifiant}", a, maxi=CORPS_LU_MAX * 8), identifiant)}


def _jeter(p, requete, ecrire):
    a = arguments(requete, id=ident)
    p.site("DELETE", f"/site/app/notes/{ident(a.get('id'))}")
    return {"ok": True}


def _restaurer(p, requete, ecrire):
    a = arguments(requete, id=ident)
    identifiant = ident(a.get("id"))
    return {"ok": True, "note": _rendue(p.site("POST", f"/site/app/notes/{identifiant}/restaurer", {}, maxi=CORPS_LU_MAX * 8), identifiant)}


COMMANDES = {"notes": _liste, "note": _lire, "note_creer": _creer, "note_ecrire": _ecrire, "note_regler": _regler, "note_jeter": _jeter, "note_restaurer": _restaurer}

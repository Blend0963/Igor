"""La page « Fils » : les commandes du volet (liste, lire, écrire, arrêter), plus ce que la fenêtre ajoute : les
messages plus anciens par tranches, un fil d'Igor Code, renommer, épingler, supprimer.

Joindre et dicter sont faits par la surcouche, hors de la cloison (gestes.py) ; lire à voix haute, par le service (parole.py).

Igor Code tourne côté serveur : d'ici ne partent que du texte, les pièces choisies et un identifiant de fil, et rien de ce qu'un fil
contient n'est exécuté sur ce portable. `fil_supprimer` : le SERVICE pose lui-même la question, hors de la cloison
de la fenêtre (question.py), en nommant le fil par le titre qu'il vient de lire au site ; aucun argument de la prise
ne vaut accord (ni `accord`, ni rien d'autre : la forme est fermée).
"""
from ..blocs import JETON
from ..client import TEXTE_MAX
from ..fils import TITRE_MAX, fil_propre, id_fil_valide
from ..parole import TEXTE_LU_MAX
from ..question import titre_court
from ..joints import JETON as JETON_JOINT, PIECES_MAX
from .commun import Refus, arguments, booleen, liste, motif, texte

TRANCHE = 50                # messages par lecture
ANCIENS_MAX = 200           # et jamais plus loin que les 200 derniers : au-delà, le site ou le téléphone


def _fil(v) -> str:
    if not id_fil_valide(v):
        raise ValueError("fil")
    return v


def _avant(v) -> int:
    if isinstance(v, bool) or not isinstance(v, int) or v not in range(0, ANCIENS_MAX - TRANCHE + 1, TRANCHE):
        raise ValueError("avant")
    return v


def _mode(v) -> str:
    if v != "code":
        raise ValueError("mode")
    return v


def _liste(p, requete, ecrire):
    arguments(requete, q=texte(200, 0))
    return p.bureau._c_fils(requete, ecrire)


def _lire(p, requete, ecrire):
    a = arguments(requete, id=_fil, avant=_avant)
    identifiant = _fil(a.get("id"))
    brut = p.appel(lambda: p.client.fil(identifiant))
    fil = fil_propre(brut, ANCIENS_MAX)
    if fil is None or fil["id"] != a["id"]:
        raise Refus("igor_indisponible")
    tous, saute = fil["messages"], a.get("avant", 0)
    fin = max(0, len(tous) - saute)
    debut = max(0, fin - TRANCHE)
    return {"ok": True, "fil": {**fil, "messages": tous[debut:fin], "avant": debut, "coupe": fil["avant"] > 0}}


def _nouveau(p, requete, ecrire):
    a = arguments(requete, mode=_mode)
    r = p.site("POST", "/site/app/fils", {"mode": "code"} if a.get("mode") else {})
    if not id_fil_valide(r.get("id")):
        raise Refus("igor_indisponible")
    return {"ok": True, "id": r["id"], "code": a.get("mode") == "code"}


def _message(p, requete, ecrire):
    arguments(requete, id=_fil, texte=texte(TEXTE_MAX, 1, True), joints=liste(motif(JETON_JOINT), PIECES_MAX))
    return p.bureau._c_fil_message(requete, ecrire)


def _arreter(p, requete, ecrire):
    arguments(requete, id=_fil)
    return p.bureau._c_fil_arreter(requete, ecrire)


def _agir(p, requete, ecrire):
    arguments(requete, jeton=motif(JETON))
    return p.bureau._c_piece_agir(requete, ecrire)


def _joindre(p, requete, ecrire):
    arguments(requete)
    return p.bureau._c_fil_joindre(requete, ecrire)


def _oter(p, requete, ecrire):
    arguments(requete, jeton=motif(JETON_JOINT))
    return p.bureau._c_fil_oter(requete, ecrire)


def _dicter(p, requete, ecrire):
    arguments(requete)
    return p.bureau.dicter()


def _dicter_fin(p, requete, ecrire):
    arguments(requete)
    p.bureau.gestes.finir("dicter")
    return {"ok": True}


def _lire_haut(p, requete, ecrire):
    arguments(requete, texte=texte(TEXTE_LU_MAX, 1, True))
    return p.bureau._c_dire(requete, ecrire)


def _taire(p, requete, ecrire):
    arguments(requete)
    return p.bureau._c_taire(requete, ecrire)


def _regler(p, requete, ecrire):
    a = arguments(requete, id=_fil, titre=texte(TITRE_MAX), epingle=booleen)
    corps = {k: a[k] for k in ("titre", "epingle") if k in a}
    if not corps:
        raise ValueError("rien à régler")
    p.site("PATCH", f"/site/app/fils/{_fil(a.get('id'))}", corps)
    return {"ok": True}


def _supprimer(p, requete, ecrire):
    identifiant = _fil(arguments(requete, id=_fil).get("id"))
    p.avec_question()
    # Le titre montré dans la question est celui que le SITE donne pour CE fil, lu à l'instant : jamais celui de la page.
    fil = fil_propre(p.appel(lambda: p.client.fil(identifiant)), 1)
    if fil is None or fil["id"] != identifiant:
        raise Refus("igor_indisponible")
    p.confirmer("fil", {"titre": titre_court(fil["titre"])}, True)
    p.site("DELETE", f"/site/app/fils/{identifiant}")
    return {"ok": True}


COMMANDES = {"fils": _liste, "fil": _lire, "fil_nouveau": _nouveau, "fil_message": _message, "piece_agir": _agir, "fil_joindre": _joindre, "fil_oter": _oter,
             "dicter": _dicter, "dicter_fin": _dicter_fin, "lire": _lire_haut, "taire": _taire, "fil_arreter": _arreter,
             "fil_regler": _regler, "fil_supprimer": _supprimer}

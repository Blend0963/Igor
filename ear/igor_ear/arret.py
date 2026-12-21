"""Les mots d'arrêt dits sans le nom (lot « la maison qui écoute », croquis 165 planche V).

Pendant qu'Igor parle, dans la fenêtre de relance et en discussion : « stop », « arrête », « tais-toi », « chut »,
« ça suffit », « c'est bon » ; « merci » seulement pendant qu'Igor parle. La phrase ENTIÈRE doit en être faite (avec,
au plus, le nom et des politesses : « ok », « bon », « s'il te plaît ») : « arrête la musique » n'en est pas un, c'est
une demande. L'oreille se tait alors tout de suite et prévient le cœur.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Iterable

_ARRETS = [("stop",), ("arrete",), ("arretez",), ("arrete", "toi"), ("arretez", "vous"), ("tais", "toi"),
           ("taisez", "vous"), ("chut",), ("ca", "suffit"), ("c", "est", "bon")]
_MERCI = [("merci",), ("merci", "beaucoup")]
_POLITESSES = [("ok",), ("okay",), ("oui",), ("bon",), ("allez",), ("bien",), ("d", "accord"), ("maintenant",),
               ("s", "il", "te", "plait"), ("s", "il", "vous", "plait"), ("stp",), ("svp",)]


def plier(texte: str) -> list[str]:
    t = unicodedata.normalize("NFD", (texte or "").lower())
    t = "".join(ch for ch in t if not unicodedata.combining(ch))
    t = re.sub(r"['’\-]", " ", t)
    return re.sub(r"[^a-z ]+", " ", t).split()


def mot_d_arret(texte: str, en_parole: bool = False, noms: Iterable[str] = ("igor",)) -> bool:
    """La phrase n'est qu'une demande d'arrêt. `en_parole` : Igor parle (« merci » compte alors)."""
    mots = [m for m in plier(texte) if m not in {n.lower() for n in noms}]
    arrets = _ARRETS + (_MERCI if en_parole else [])
    remplissage = _POLITESSES + ([] if en_parole else _MERCI)
    i, vu = 0, False
    while i < len(mots):
        for groupe, est_arret in sorted([(g, True) for g in arrets] + [(g, False) for g in remplissage],
                                        key=lambda x: -len(x[0])):
            if tuple(mots[i:i + len(groupe)]) == groupe:
                i += len(groupe)
                vu = vu or est_arret
                break
        else:
            return False
    return vu

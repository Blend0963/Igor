"""Les horaires d'un lieu (`opening_hours` d'OpenStreetMap) à une heure donnée : ouvert, ferme à, ouvre à. Porté de
`llm/horaires-lieu.ts` du cœur, mêmes règles et mêmes cas d'essai (croquis 157 : « ouvert à mon passage »).

Un sous-ensemble simple et sûr : des jours (`Mo-Fr`, `Sa,Su`), des plages (`08:00-12:00,14:00-19:00`, qui peuvent
passer minuit), `24/7`, `off` ou `closed`. Une règle plus loin l'emporte sur les jours qu'elle nomme ; un jour que
personne ne nomme est fermé. Tout le reste (jours fériés, vacances, mois, soleil, commentaires) : inconnu, et Igor ne
dit rien plutôt que faux."""
from __future__ import annotations

import datetime as dt
import re
from typing import Any
from zoneinfo import ZoneInfo

JOURS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
JOURS_FR = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
_J = "(?:Mo|Tu|We|Th|Fr|Sa|Su)"
_REGLE = re.compile(rf"^(?:({_J}(?:\s*-\s*{_J})?(?:\s*,\s*{_J}(?:\s*-\s*{_J})?)*)\s+)?(\S.*)$")
_PLAGE = re.compile(r"^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$")

Semaine = list[list[tuple[int, int]]]


def lire(texte: Any) -> Semaine | None:
    """Les plages de chaque jour (lundi = 0), en minutes (la fin peut passer minuit) ; None si pas compris."""
    if not isinstance(texte, str):
        return None
    s = texte.strip()
    if not s or len(s) > 300:
        return None
    if s == "24/7":
        return [[(0, 1440)] for _ in JOURS]
    semaine: list[list[tuple[int, int]] | None] = [None] * 7
    for brut in s.split(";"):
        regle = brut.strip()
        if not regle:
            continue
        m = _REGLE.match(regle)
        if not m:
            return None
        jours: list[int] = []
        if not m.group(1):
            jours = list(range(7))
        else:
            for part in m.group(1).split(","):
                bornes = [JOURS.index(x.strip()) for x in part.split("-")]
                a, b = bornes[0], bornes[-1]
                i = a
                for _ in range(7):
                    jours.append(i)
                    if i == b:
                        break
                    i = (i + 1) % 7
        reste = m.group(2).strip()
        if re.fullmatch(r"(?i)off|closed", reste):
            plages: list[tuple[int, int]] = []
        elif reste == "24/7":
            plages = [(0, 1440)]
        else:
            plages = []
            for part in reste.split(","):
                t = _PLAGE.match(part.strip())
                if not t:
                    return None
                h1, m1, h2, m2 = (int(x) for x in t.groups())
                de, a = h1 * 60 + m1, h2 * 60 + m2
                if m1 > 59 or m2 > 59 or de >= 1440 or a > 1440:
                    return None
                if a <= de:
                    a += 1440
                plages.append((de, a))
            plages.sort()
        for j in jours:
            semaine[j] = plages
    if all(j is None for j in semaine):
        return None
    return [j if j is not None else [] for j in semaine]


def etat(semaine: Semaine, jour: int, minute: int) -> dict:
    """{ouvert, ferme_dans?} ou {ouvert: False, ouvre_dans?} à `minute` du jour `jour` (lundi = 0)."""
    plages = sorted((de + d * 1440, a + d * 1440) for d in range(-1, 8) for de, a in semaine[(jour + d) % 7])
    dedans = next(((de, a) for de, a in plages if de <= minute < a), None)
    if dedans:
        fin = dedans[1]
        for de, a in plages:
            if de <= fin < a:
                fin = a
        return {"ouvert": True} if fin - minute > 2 * 1440 else {"ouvert": True, "ferme_dans": fin - minute}
    suivante = next((de for de, _ in plages if de > minute), None)
    return {"ouvert": False} if suivante is None else {"ouvert": False, "ouvre_dans": suivante - minute}


def _hh(minute: int) -> str:
    m = minute % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def a_l_heure(texte: Any, quand_ms: int, fuseau: str) -> dict:
    """À l'heure `quand_ms` (le passage) : {"ouvert": True, "ferme_a"?: "HH:MM"} | {"ouvert": False, "ouvre_a"?:
    "HH:MM" | "demain HH:MM" | "lundi HH:MM"} | {"ouvert": None} (horaires inconnus ou pas compris)."""
    semaine = lire(texte)
    if semaine is None:
        return {"ouvert": None}
    try:
        t = dt.datetime.fromtimestamp(quand_ms / 1000, ZoneInfo(fuseau))
    except Exception:  # noqa: BLE001 — fuseau inconnu, heure absurde
        return {"ouvert": None}
    jour, minute = t.weekday(), t.hour * 60 + t.minute
    e = etat(semaine, jour, minute)
    if e["ouvert"]:
        return {"ouvert": True, "ferme_a": _hh(minute + e["ferme_dans"])} if "ferme_dans" in e else {"ouvert": True}
    if "ouvre_dans" not in e:
        return {"ouvert": False}
    quand = minute + e["ouvre_dans"]
    n = quand // 1440
    jour_dit = "" if n == 0 else "demain " if n == 1 else f"{JOURS_FR[(jour + n) % 7]} "
    return {"ouvert": False, "ouvre_a": f"{jour_dit}{_hh(quand)}"}

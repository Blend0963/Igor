"""Les commandes `apprendre-voix` et `effacer-voix` (locuteur.py). Tout reste sur cette machine."""
from __future__ import annotations

import sys
import time
from pathlib import Path

from . import locuteur as L


def apprendre_voix(settings, n: int = L.N_PHRASES, phrases=None, dire=print) -> int:
    if L._sherpa() is None:
        print("L'empreinte de la voix demande sherpa-onnx : ~/igor-ear/venv/bin/pip install -r requirements-voix.txt",
              file=sys.stderr)
        return 2
    modele = Path(settings.voix_modele)
    try:
        L.telecharger_modele(modele, dire)
    except Exception as err:  # noqa: BLE001
        print(f"Le modèle n'a pas pu être téléchargé ({err}). Posez {L.MODELE_FICHIER} dans {modele.parent} "
              f"(depuis {L.MODELE_URL}).", file=sys.stderr)
        return 2
    e = L.Empreinte(Path(settings.voix_dossier), modele, threads=2)
    dire(f"\n=== Apprentissage : dites {n} phrases normales, sans « Igor », une à la fois ===")
    dire("Variez : à votre place, debout, plus loin, voix normale et voix basse. Au moins une seconde chacune.")
    dire("Seules des empreintes (des nombres) sont gardées, jamais le son ; rien ne quitte cette machine.\n")
    try:
        retenues = e.apprendre(phrases if phrases is not None else L.phrases_du_micro(settings.source), n, dire)
    except KeyboardInterrupt:
        retenues = 0
    if not retenues:
        dire("Interrompu : rien n'est gardé.")
        return 1
    dire(f"\nVoix apprise ({e.fichier}). Relancez l'oreille pour qu'elle la note : systemctl --user restart igor-ear")
    if phrases is not None:
        return 0
    dire("\n=== Essai : parlez, puis faites parler quelqu'un d'autre ; Ctrl+C pour finir ===")
    try:
        for audio in L.phrases_du_micro(settings.source):
            if len(audio) >= L.NOTER_MIN_S * L.RATE:
                dire(f"{time.strftime('%H:%M:%S')}  note {e.score(audio):5.2f}  ({len(audio) / L.RATE:.1f} s)")
    except KeyboardInterrupt:
        pass
    return 0


def effacer_voix(settings, dire=print) -> int:
    e = L.Empreinte(Path(settings.voix_dossier))
    dire("Empreinte de la voix effacée : toute voix redevient inconnue." if e.effacer() else "Aucune voix apprise.")
    return 0

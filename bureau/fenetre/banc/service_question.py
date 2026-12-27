"""BANC SEULEMENT : le VRAI service d'Igor (ses trois prises, son filtre par page, sa question native), devant un faux
site aux données inventées. Il sert à la partie 7 de banc-pages.sh : un client DIRECT de la prise des pages (ce que
serait un hôte de fenêtre entièrement pris) demande une suppression ; c'est le service qui ouvre la fenêtre, hors de
toute cloison, et lui seul qui supprime.

    python3 service_question.py <dossier des prises> <programme de la question> <journal>
Chaque demande partie vers le (faux) site est notée dans le journal : « MÉTHODE chemin ». L'écran se verrouille en
écrivant « verrouille » dans « <journal>.etat ».
"""
import os
import sys
import time
from pathlib import Path

ici = Path(__file__).resolve()
sys.path[:0] = [str(ici.parents[2]), str(ici.parents[2] / "tests")]

from faux import FaussesActions, FauxCapteurs, FauxSitePages, Journal  # noqa: E402
from igor_bureau.__main__ import prises  # noqa: E402
from igor_bureau.capteurs import Releveur  # noqa: E402
from igor_bureau.config import Reglages  # noqa: E402
from igor_bureau.etat import FichierEtat  # noqa: E402
from igor_bureau.question import Question  # noqa: E402
from igor_bureau.service import Bureau  # noqa: E402

execution, programme, journal = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
FIL = "00000001-1111-4111-8111-111111111111"


def session():
    try:
        return "verrouille" if open(journal + ".etat", encoding="utf-8").read().strip() == "verrouille" else "actif"
    except OSError:
        return "actif"


class Site(FauxSitePages):
    def page(self, methode, chemin, corps=None, maxi=None, delai=None):
        with open(journal, "a", encoding="utf-8") as f:
            f.write(f"{methode} {chemin}\n")
        return super().page(methode, chemin, corps, maxi, delai)


site = Site()
site.reponse_fil = {"id": FIL, "titre": "Week-end à la montagne <b>(titre du site, montré en texte)</b>", "messages": []}
site.pages[("POST", "/site/app/memoire/effacement")] = lambda corps: {"jeton": "J" * 24, "nombre": 42, "expire": site.maintenant + 60_000}
site.pages[("POST", "/site/app/memoire/effacement/confirmer")] = {"efface": 42}
bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0, periodes={}), Reglages(), FichierEtat(execution / "etat.json"), FaussesActions(),
                log=Journal(), session=session, question=Question(programme, env=os.environ))
for p in prises(execution, bureau):
    p.ouvrir()
time.sleep(600)

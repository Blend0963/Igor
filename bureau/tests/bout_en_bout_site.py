"""Essai de bout en bout de la fenêtre « Maison » : le VRAI service du PC (client signé, formes, prise réservée) devant
les VRAIES routes du site, lancées en essai avec un faux Home Assistant (maison inventée du banc du serveur).

Ce fichier n'est pas un essai de pytest : il est lancé par `src/site/bout-en-bout-pc.test.ts` (serveur), avec
IGOR_BOUT_EN_BOUT=1, qui lui donne l'adresse locale du site d'essai et un code d'appairage, confirme l'appareil, puis
compare ce que le faux Home Assistant a reçu. Dialogue : une ligne « APPAIRE <id> » rendue, une ligne attendue, puis
une ligne JSON avec toutes les réponses de la prise de la fenêtre."""
import json
import sys
import tempfile
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from faux import FaussesActions, FauxCapteurs  # noqa: E402
from igor_bureau.capteurs import Releveur  # noqa: E402
from igor_bureau.client import Site, ouvrir_sans_redirection  # noqa: E402
from igor_bureau.config import Reglages  # noqa: E402
from igor_bureau.etat import FichierEtat  # noqa: E402
from igor_bureau.service import Bureau  # noqa: E402
from igor_bureau.signature import Cle  # noqa: E402

HOTE = "igor.example"          # le nom que le site d'essai attend dans la signature
HEURE_MS = 2_000_000_000_000   # l'horloge figée du banc du serveur


def main(origine: str, code: str) -> int:
    def ouvrir(requete, timeout=None):
        # Le client écrit à https://igor.example ; l'essai l'emmène au site local, sans toucher à ce qui est signé.
        url = requete.full_url.replace("https://" + HOTE, origine, 1)
        assert url.startswith("http://127.0.0.1:"), url
        return ouvrir_sans_redirection(urllib.request.Request(url, data=requete.data, headers=dict(requete.header_items()), method=requete.get_method()), timeout=timeout)

    site = Site(HOTE, ouvrir=ouvrir, now=lambda: HEURE_MS / 1000)
    print("APPAIRE " + site.appairer(code, Cle.creer()), flush=True)
    sys.stdin.readline()   # le site confirme l'appareil
    journal = []
    with tempfile.TemporaryDirectory() as dossier:
        bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0, periodes={}), Reglages(piece="Atelier"), FichierEtat(Path(dossier) / "etat.json"),
                        FaussesActions(), log=journal.append, horloge=lambda: 0.0, session=lambda: "actif", hors_tunnel=lambda: False)
        rendu = []

        def c(nom, **requete):
            r = bureau.commander_fenetre(requete, lambda o: None)
            rendu.append([nom, r])
            return r

        def confirmer(nom, **requete):
            r = c(nom, **requete)
            if r.get("erreur") == "a_confirmer":
                r = c(nom + " (confirmé)", **requete, confirme=r.get("confirme"))
            return r

        vue = c("vue", commande="maison_vue")
        c("plan", commande="maison_plan")
        c("appareils", commande="maison_appareils")
        c("basculer une lampe", commande="maison_action", id="light.atelier", action="basculer")
        c("régler une lampe", commande="maison_action", id="light.atelier", action="regler", quoi="niveau", valeur=40)
        confirmer("le garage", commande="maison_action", id="cover.garage", action="basculer")
        c("la serrure", commande="maison_action", id="lock.entree", action="basculer")
        serrure = ((vue.get("vue") or {}).get("securite") or {}).get("serrures")[0]["id"]
        c("verrouiller", commande="maison_serrure", id=serrure, action="verrouiller")
        c("déverrouiller, sans fenêtre de confirmation", commande="maison_serrure", id=serrure, action="deverrouiller")
        ambiances = (vue.get("vue") or {}).get("ambiances") or []
        if ambiances:
            confirmer("une ambiance", commande="maison_ambiance", id=ambiances[0]["id"])
        c("tout éteindre", commande="maison_eteindre")
        confirmer("armer", commande="maison_alarme", action="armer", mode="nuit")
        c("désarmer, code faux", commande="maison_alarme", action="desarmer", code="000000")
        c("désarmer, bon code", commande="maison_alarme", action="desarmer", code=sys.argv[3])
        c("parler (refusé par la prise de la fenêtre)", commande="parler", texte="bonjour")
        c("la position du téléphone (refusée)", commande="position")
    print(json.dumps({"rendu": rendu, "journal": journal}, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))

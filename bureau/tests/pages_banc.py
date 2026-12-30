"""Le banc des essais des pages en fenêtre : le vrai service, un faux site (`FauxSitePages`), la prise des pages."""
from faux import FaussesActions, FauxCapteurs, FauxSitePages, Journal
from igor_bureau.capteurs import Releveur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.service import Bureau

FIL = "11111111-1111-4111-8111-111111111111"
HOSTILE = "\x1b]52;c;x\x07<script>alert(1)</script>\u202e"


class Banc:
    def __init__(self, tmp_path, session="actif", admin=True, question=None):
        self.site = FauxSitePages(admin=admin)
        self.journal = Journal()
        self.session = session
        self.temps = 0.0
        self.bureau = Bureau(self.site, Releveur(FauxCapteurs(), horloge=lambda: 0.0, periodes={}), Reglages(piece="bureau"), FichierEtat(tmp_path / "etat.json"),
                             FaussesActions(), log=self.journal, horloge=lambda: self.temps, session=lambda: self.session, question=question)

    def c(self, page, commande, **arguments):
        self.morceaux = []
        prise = self.bureau.commander_homelab if page == "homelab" else self.bureau.commander_pages     # chacune sa fenêtre, chacune sa prise
        return prise({"commande": commande, "page": page, **arguments}, self.morceaux.append)

    def pose(self, methode, chemin, reponse):
        self.site.pages[(methode, chemin)] = reponse

    def parti(self):
        """Les demandes parties vers le site, sans `/me`."""
        return list(self.site.demandes)

"""Les pages d'Igor en fenêtre (`igor-fenetre pages`), côté service : une prise RÉSERVÉE (`…/igor/pages/prise`, la
seule que la cloison de cette fenêtre reçoit), où le SERVICE lui-même filtre PAR PAGE.

Chaque demande porte `page` (le nom de la page que l'hôte a chargée ; c'est l'hôte qui le pose, jamais la page) : une
commande n'est servie que si elle est dans la liste de CETTE page (`PAGES`, la même table que
`fenetre/igor_fenetre/pages.json`). Une page prise par une faille du moteur web ne peut donc pas se servir des
commandes d'une autre, et rien d'autre du service (parler, voix, maison, état du bureau) ne passe par cette prise.
Limite, dite honnêtement : un HÔTE entièrement pris peut annoncer la page qu'il veut ; ce filtre réduit ce qu'une
erreur d'une page expose, il ne remplace ni le bac à sable du moteur ni la cloison.

Toutes les commandes : refusées écran verrouillé (`verrouille`) et pour un PC sans le rôle administrateur
(`pas_le_droit`) ; arguments de forme fermée ; UNE route fixe du site ; réponse réduite ; rien de gardé.
Aucune commande ne lance un programme, ne lit un fichier, ne prend une adresse. Un module par page.
"""
import urllib.parse

from ..client import CORPS_MAX, Silence, SiteErreur
from . import actualites, agenda, bourse, couts, fils, memoire, notes, rappels, reglages, telephone
from .commun import Refus

MODULES = {"fils": fils, "memoire": memoire, "agenda": agenda, "notes": notes, "rappels": rappels, "bourse": bourse,
           "actualites": actualites, "telephone": telephone, "couts": couts, "reglages": reglages}
PAGES = {nom: tuple(module.COMMANDES) for nom, module in MODULES.items()}
DROIT_RELU_S = 60       # le rôle du PC (administrateur ou borné), relu au plus une fois par minute ; un refus n'est jamais gardé
STATUTS = {404: "introuvable", 409: "conflit", 413: "trop_long"}


class Pages:
    def __init__(self, site, bureau, code_erreur, horloge):
        self._site = self.client = site
        self.bureau = bureau            # les commandes que le volet a déjà (fils, téléphone) : servies par le même code
        self._code_erreur = code_erreur
        self._horloge = horloge
        self._admin_a = None
        self.jeton_effacement = None    # (jeton, échéance en ms) : jamais rendu à la prise (memoire.py)

    def maintenant_ms(self) -> int:
        return self._site.maintenant_ms()

    def _traduire(self, e) -> Refus:
        statut = getattr(e, "statut", 0)
        code = STATUTS.get(statut) if isinstance(e, SiteErreur) else None
        code = code or self._code_erreur(e)
        if code in ("hors_ligne", "refuse"):
            self.bureau._noter_erreur(e)
        return Refus(code, statut, getattr(e, "corps", None))

    def appel(self, f):
        """Un appel du client du site déjà écrit pour le volet (un fil relu) : mêmes codes courts."""
        try:
            return f()
        except (SiteErreur, Silence) as e:
            raise self._traduire(e) from None

    def site(self, methode: str, chemin: str, corps=None, question: dict | None = None, maxi: int = CORPS_MAX) -> dict:
        """UNE route du site (`chemin` est écrit dans le module, ses parties variables sont des identifiants de forme
        stricte). Une erreur devient un `Refus` au code court ; le texte d'une erreur du site ne passe jamais."""
        if question:
            chemin += "?" + urllib.parse.urlencode(question)
        try:
            reponse = self._site.page(methode, chemin, corps, maxi)
        except (SiteErreur, Silence) as e:
            raise self._traduire(e) from None
        return reponse if isinstance(reponse, dict) else {}

    def _admin(self) -> bool:
        maintenant = self._horloge()
        if self._admin_a is not None and 0 <= maintenant - self._admin_a < DROIT_RELU_S:
            return True
        try:
            moi = self._site.moi()
        except (SiteErreur, Silence) as e:
            raise self._traduire(e) from None
        admin = isinstance(moi, dict) and moi.get("admin") is True
        self._admin_a = maintenant if admin else None
        return admin

    def commander(self, requete, ecrire) -> dict:
        commande, page = requete.get("commande"), requete.get("page")
        if not isinstance(commande, str) or not isinstance(page, str) or commande not in PAGES.get(page, ()):
            return {"ok": False, "erreur": "commande_inconnue"}
        if self.bureau._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            if not self._admin():
                return {"ok": False, "erreur": "pas_le_droit"}
            return MODULES[page].COMMANDES[commande](self, requete, ecrire)
        except Refus as e:
            return {"ok": False, "erreur": e.code}
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}

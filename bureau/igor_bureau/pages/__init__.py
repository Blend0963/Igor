"""Les pages d'Igor en fenêtre (`igor-fenetre pages`), côté service : une prise RÉSERVÉE (`…/igor/pages/prise`, la
seule que la cloison de cette fenêtre reçoit), où le SERVICE lui-même filtre PAR PAGE.

Chaque demande porte `page` (le nom de la page que l'hôte a chargée ; c'est l'hôte qui le pose, jamais la page) : une
commande n'est servie que si elle est dans la liste de CETTE page (`PAGES`, la même table que
`fenetre/igor_fenetre/pages.json`). Une page prise par une faille du moteur web ne peut donc pas se servir des
commandes d'une autre, et rien d'autre du service (parler, voix, maison, état du bureau) ne passe par cette prise.
Limite, dite honnêtement : un HÔTE entièrement pris peut annoncer la page qu'il veut, et un moteur web entièrement
pris peut ALLER à une autre page de la table : l'un et l'autre ont alors les commandes de toutes les pages. Ce filtre réduit
ce qu'une erreur d'une page expose ; il ne remplace ni le bac à sable du moteur ni la cloison.

Toutes les commandes : refusées écran verrouillé (`verrouille`) et pour un PC sans le rôle administrateur
(`pas_le_droit`) ; arguments de forme fermée ; UNE route fixe du site ; réponse réduite ; rien de gardé.
Aucune commande ne lit un fichier ni ne prend une adresse. Un module par page.

Deux gestes ne se rattrapent pas (supprimer un fil, tout effacer la mémoire), d'autres coupent quelque chose (arrêter
une machine, changer le pare-feu, ouvrir la serrure) : le service pose LUI-MÊME la question,
par son programme, hors de la cloison de la fenêtre (`confirmer`, question.py). Rien de ce que dit la prise ne vaut
accord : un hôte entièrement pris peut faire ouvrir la question, pas y répondre. C'est le seul programme lancé d'ici,
toujours le même, sans argument venu de la demande.
"""
import threading
import urllib.parse

from ..client import CORPS_MAX, Silence, SiteErreur
from ..maison import confirme_propre, une_ligne
from . import actualites, agenda, bourse, couts, fils, homelab, memoire, musique, notes, rappels, reglages, telephone
from .commun import Refus

MODULES = {"fils": fils, "memoire": memoire, "agenda": agenda, "notes": notes, "musique": musique, "rappels": rappels, "bourse": bourse,
           "actualites": actualites, "telephone": telephone, "couts": couts, "homelab": homelab, "reglages": reglages}
PAGES = {nom: tuple(module.COMMANDES) for nom, module in MODULES.items()}
DROIT_RELU_S = 60       # le rôle du PC (administrateur ou borné), relu au plus une fois par minute ; un refus n'est jamais gardé
STATUTS = {404: "introuvable", 409: "conflit", 413: "trop_long"}
QUESTION_MAX = 200
REPIT_S = 5             # après une question refusée ou restée sans réponse, pas de nouvelle fenêtre avant cinq secondes


class Pages:
    def __init__(self, site, bureau, code_erreur, horloge, question=None):
        self._site = self.client = site
        self.bureau = bureau            # les commandes que le volet a déjà (fils, téléphone) : servies par le même code
        self._code_erreur = code_erreur
        self._horloge = horloge
        self._admin_a = None
        self.jeton_effacement = None    # (jeton, échéance en ms, nombre) : jamais rendu à la prise (memoire.py)
        self._question = question       # question(sorte, détail, arrêter) : la fenêtre native du service (question.py), ou rien
        self._une_question = threading.Lock()
        self._pas_avant = None

    def avec_question(self) -> None:
        """Sans programme de question (une installation sans la fenêtre native), les deux gestes sont refusés d'emblée."""
        if self._question is None:
            raise Refus("sans_confirmation")

    def confirmer(self, sorte: str, detail: dict, attendu) -> None:
        """La question du service, hors de la cloison. Revient sans rien dire si la réponse est EXACTEMENT `attendu`
        (True pour un fil, le mot pour la mémoire) ; sinon `Refus` : « annule », « occupe » (une question est déjà
        ouverte, ou vient d'être refusée), « verrouille ». Le oui ne vaut que pour cet appel : il n'est ni gardé ni rendu."""
        self.avec_question()
        if not self._une_question.acquire(blocking=False):
            raise Refus("occupe")
        try:
            if self._pas_avant is not None and 0 <= self._pas_avant - self._horloge() <= REPIT_S:
                raise Refus("occupe")
            try:
                reponse = self._question(sorte, detail, self.bureau._ecran_verrouille)
            except Exception:  # noqa: BLE001 - une question qui échoue vaut un refus
                reponse = None
            if type(reponse) is not type(attendu) or reponse != attendu:
                self._pas_avant = self._horloge() + REPIT_S
                raise Refus("annule")
        finally:
            self._une_question.release()
        if self.bureau._ecran_verrouille():
            raise Refus("verrouille")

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

    def site(self, methode: str, chemin: str, corps=None, question: dict | None = None, maxi: int = CORPS_MAX, delai: float | None = None) -> dict:
        """UNE route du site (`chemin` est écrit dans le module, ses parties variables sont des identifiants de forme
        stricte). Une erreur devient un `Refus` au code court ; le texte d'une erreur du site ne passe jamais."""
        if question:
            chemin += "?" + urllib.parse.urlencode(question)
        try:
            reponse = self._site.page(methode, chemin, corps, maxi, **({"delai": delai} if delai else {}))
        except (SiteErreur, Silence) as e:
            raise self._traduire(e) from None
        return reponse if isinstance(reponse, dict) else {}

    def confirmer_site(self, corps, precision: str = "") -> str:
        """Le site demande une confirmation (409, une question et un jeton) : le SERVICE pose cette question dans sa
        propre fenêtre et rend le jeton si l'on confirme. Ni l'une ni l'autre ne passent par la page."""
        corps = corps if isinstance(corps, dict) else {}
        question = une_ligne(corps.get("question"), QUESTION_MAX)
        try:
            jeton = confirme_propre(corps.get("confirme"))
        except ValueError:
            jeton = None
        if not question or not jeton:
            raise Refus("conflit")
        self.confirmer("action", {"question": f"{question} {precision}".strip()}, True)
        return jeton

    def site_confirme(self, chemin: str, corps: dict, delai: float | None = None, precision: str = "") -> dict:
        """Un `POST` que le site peut faire confirmer : une question au plus, puis le même appel avec son jeton.
        `delai` : pour ce que le site met longtemps à faire (mettre à jour des conteneurs). `precision` : ajoutée à la question."""
        try:
            return self.site("POST", chemin, corps, delai=delai)
        except Refus as e:
            if e.statut != 409:
                raise
            jeton = self.confirmer_site(e.corps, precision)
        return self.site("POST", chemin, {**corps, "confirme": jeton}, delai=delai)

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
        return self.garder(MODULES[page].COMMANDES[commande], requete, ecrire)

    def garder(self, faire, requete: dict, ecrire) -> dict:
        """Les gardes communes, puis `faire(pages, requete, ecrire)` : écran ouvert, PC administrateur, erreurs en codes
        courts. Sert aussi au panneau de l'heure (journee.py), qui lit les mêmes choses."""
        if self.bureau._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            if not self._admin():
                return {"ok": False, "erreur": "pas_le_droit"}
            return faire(self, requete, ecrire)
        except Refus as e:
            return {"ok": False, "erreur": e.code}
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}

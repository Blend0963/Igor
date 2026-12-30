"""Le service de session : il relève les capteurs, dit l'état du bureau au site, reçoit les ordres, tient le fichier
d'état et répond à la prise locale.

Cadence de l'état (contrat : le site refuse plus d'un état par 2 s et le tient pour périmé après 180 s) : envoyé à
chaque changement et toutes les 60 s, jamais plus d'une fois par 2 s ; après un échec, pas avant 10 s.

Rien ici ne modifie la machine, et rien de ce qui vient du réseau n'est exécuté (voir ordres.py). Si le service
s'arrête, le bureau, le verrouillage et le VPN continuent : il ne manque que les informations d'Igor.
Le journal ne reçoit ni position, ni texte, ni nom de réseau.
"""
import threading
import time

from . import coeur_maj, echanges, explorer, journee
from .blocs import JETON, composition_propre
from .capteurs import Releve
from .client import Interrompu, Refuse, Silence, SiteErreur
from .etat import concentration_propre, contenu_fichier, corps_etat, hors_tunnel as lire_hors_tunnel, lire_mise_a_jour, position_propre, reponse_position_propre, telephone_propre
from .fils import ERREUR_MAX, FILS_MAX, evenement_propre, fil_propre, id_fil_valide, recherche_propre, resumes_propres
from .derniere_vue import DerniereVue
from .fond import fond_propre
from .maison import (RESULTATS_MAX, action_vue_propre, alarme_propre, appareils_propres, code_alarme_propre, confirme_propre, id_valide,
                     mode_propre, question_propre, reponse_piece_propre, tuile_propre, tuile_vue_propre, tuiles_propres, une_ligne, vue_propre)
from .ordres import Ordres
from .plan import PlanFaux, appliquer, changements_propres, plan_propre, rev_propre
from .texte import texte_net
from .parole import Parole
from .partout import Partout
from .pages import musique as pages_musique
from . import salon
from .gestes import Gestes
from .photos import PhotoImpossible
from .joints import JETON as JETON_JOINT, Joints, Refuse as JointRefuse
from .voix import PasDEnregistrement, finaliser

CARTE_S = 90            # la porte des pages, après la dernière demande de carte
TIC_S = 5                  # un relevé des capteurs toutes les 5 s
ENVOI_TOUTES_LES_S = 60
ENVOI_ECART_S = 2
APRES_ECHEC_S = 10
APRES_REFUS_S = 60
SONDE_TOUTES_LES_S = 60    # le téléphone et la concentration, relus pour la barre
SONDE_APRES_ECHEC_S = 15
SONDE_SONNE_S = 2          # tant qu'il sonne (deux minutes au plus) : « Je l'ai » se voit aussitôt à la barre
FICHIER_TOUTES_LES_S = 30
ATTENTES_S = (5, 10, 30, 60)
TEXTE_MAX = 2000
DUREES = (60, 120)
VOIX_TEXTE_MAX = 500       # la borne du contrat pour une transcription
QUESTION_CONFIRME_MAX = 200  # la question d'une action à confirmer


def code_erreur(e: Exception) -> str:
    """Une erreur du site, en un code court pour la prise (jamais le texte de l'erreur)."""
    if isinstance(e, Refuse):
        return "refuse"
    if isinstance(e, Silence):
        return "hors_ligne"
    if isinstance(e, SiteErreur):
        if e.statut == 404 and e.corps.get("error") == "aucun_telephone":
            return "aucun_telephone"
        return {0: "hors_ligne", 401: "refuse", 403: "pas_le_droit", 429: "trop_de_demandes", 400: "requete_invalide", 413: "requete_invalide"}.get(e.statut, "igor_indisponible")
    if isinstance(e, ValueError):
        return "requete_invalide"
    return "erreur"


# Ce que sert la prise réservée à la fenêtre « Maison » (`Bureau.commander_fenetre`) : ses commandes, et
# « session » (son hôte vide la page écran verrouillé). La même liste que le pont de l'hôte (fenetre/igor_fenetre/pont.py).
COMMANDES_FENETRE = ("maison_vue", "maison_plan", "maison_action", "maison_ambiance", "maison_eteindre", "maison_alarme", "maison_serrure",
                     "maison_appareils", "maison_placer", "maison_securite", "maison_camera", "maison_camera_regler", "maison_photo",
                     "maison_musique", "maison_musique_image", "maison_musique_liste", "maison_musique_agir", "maison_son", "maison_son_agir",
                     "ouvrir_page", "session")
HOMELAB = "homelab"           # la page qui a sa propre fenêtre, et sa propre prise
OUVRIR_TOUTES_LES_S = 1      # une page prise ne peut pas faire défiler les fenêtres


# Les onglets « Sécurité » et « Son » : une commande, ce qu'elle demande au site, ce qui en revient (salon.py).
GESTES_SALON = {
    "maison_securite": lambda s, r, p: {"securite": salon.securite_propre(s.maison_securite())},
    "maison_camera": lambda s, r, p: salon.image_rendue(s.maison_camera()),
    "maison_camera_regler": lambda s, r, p: _rien(s.maison_camera_regler(salon.geste_camera(r))),
    "maison_photo": lambda s, r, p: _rien(p()),
    "maison_musique": lambda s, r, p: {"musique": salon.musique_propre(s.musique(r.get("lecteur")))},
    "maison_musique_image": lambda s, r, p: salon.image_rendue(s.musique_image(salon.image_valide(r["image"])) if "image" in r else s.musique_pochette(*salon.pochette_valide(r))),
    "maison_musique_liste": lambda s, r, p: {"trouve": salon.recherche_propre(s.musique_chercher(r["q"]))} if "q" in r else {"elements": salon.elements_propres(s.musique_liste(salon.genre_valide(r)).get("elements"))},
    "maison_musique_agir": lambda s, r, p: _rien(s.musique_agir(*salon.geste_musique(r))),
    "maison_son": lambda s, r, p: {"son": salon.son_propre(s.son())},
    "maison_son_agir": lambda s, r, p: {"son": salon.son_propre(s.son_agir(*salon.geste_son(r)))},
}


def _rien(_reponse) -> dict:
    return {}


class Bureau:
    def __init__(self, site, releveur, reglages, fichier, actions, log=None, horloge=time.monotonic, enregistrement=None, session=None, hors_tunnel=lire_hors_tunnel, mise_a_jour=lire_mise_a_jour, question=None, visio=None, photos=None):
        self._site = site
        self._hors_tunnel = hors_tunnel            # la pause du coupe-circuit : seulement LUE (un fichier de /run)
        self._mise_a_jour = mise_a_jour            # le relevé des mises à jour : seulement LU (un fichier de /var/lib)
        self._releveur = releveur
        self._reglages = reglages
        self._fichier = fichier
        self._photos = photos                      # où poser une photo de la caméra (photos.py) ; None : aucune photo
        self._log = log or (lambda ligne: None)
        self._horloge = horloge
        self._carte_a = None            # quand l'hôte des pages a demandé la carte du téléphone
        self._verrou = threading.RLock()
        self._releve = Releve(None, None, None, None, None)
        self._lien = "hors_ligne"
        self._concentration = {"active": False, "jusqua": None}
        self._telephone = None
        self._envoye = None            # le dernier corps accepté par le site
        self._envoye_a = None
        self._tentative_a = None
        self._pas_avant = 0.0
        self._sans_machine = False     # le site a refusé la forme de `machine` : l'état part sans elle
        self._sonde_a = None           # la prochaine relecture du téléphone et de la concentration
        self._ecrit = None
        self._ecrit_a = None
        self._enregistrement = enregistrement      # le seul fichier de voix que le service accepte de lire (voix.py)
        self._une_voix = threading.Lock()
        self._visio = visio                        # caméra ou micro en service, relu à l'instant : pas de voix dans une réunion
        self._parole = Parole(lambda t: self._maison(lambda: self._site.dire(t)), self._pas_de_voix)   # Igor à voix haute
        self._session = session                    # l'état de la session relu À L'INSTANT (actif, verrouille, veille), ou rien
        self._derniere = DerniereVue()             # la dernière vue de la maison : en mémoire seulement, jamais sur le disque
        from .pages import PAGES, Pages                     # (ici : pages/ lit des bornes de ce module-ci)
        self._ouvrir, self._ouvrir_a = None, None  # la fenêtre demandée par l'autre : dite à la surcouche par le fichier d'état
        self._noms_pages = tuple(PAGES)
        self._pages = Pages(site, self, code_erreur, horloge, question)   # `question` : la fenêtre native du service (question.py)
        self.partout = Partout(site, getattr(fichier, "chemin", None) and fichier.chemin.parent or "/nonexistent", horloge, log=self._log)   # la musique, partout dans la maison
        self.gestes = Gestes(self._ecrire_fichier, self._ecran_verrouille)      # le micro, le choix d'un fichier : faits par la surcouche
        self.joints = Joints(getattr(fichier, "chemin", None) and fichier.chemin.parent or "/nonexistent")
        self.ordres = Ordres(site, actions, self._poser_concentration, log=self._log)

    # --- le lien avec le site -----------------------------------------------

    def _dire_lien(self, lien: str) -> None:
        with self._verrou:
            if lien != self._lien:
                self._lien = lien
                self._log({"relie": "site : relié", "refuse": "site : ce PC est refusé (retiré, pas encore confirmé, ou sans le droit)"}.get(lien, "site : hors ligne"))

    def _noter_erreur(self, e: Exception) -> None:
        code = code_erreur(e)
        if code in ("refuse", "pas_le_droit"):
            self._dire_lien("refuse")
        elif code == "hors_ligne":
            self._dire_lien("hors_ligne")

    # --- un tic : relever, envoyer, relire, écrire ---------------------------

    def tic(self) -> None:
        """Ne lève jamais : chaque étape est protégée, une panne n'arrête pas les autres."""
        try:
            releve = self._releveur.relever()
            with self._verrou:
                self._releve = releve
            if releve.presence in ("verrouille", "veille"):
                self.joints.vider()         # écran fermé : les pièces en attente s'oublient
        except Exception as e:  # noqa: BLE001
            self._log(f"service : relevé impossible ({type(e).__name__})")
        echec = False
        try:
            echec = self._envoyer_si_besoin() is False
        except Exception as e:  # noqa: BLE001
            echec = True
            self._log(f"service : envoi de l'état en erreur ({type(e).__name__})")
        if not echec:
            try:
                self._sonder_si_besoin()
            except Exception as e:  # noqa: BLE001
                self._log(f"service : relecture en erreur ({type(e).__name__})")
        try:
            self.partout.tic(self._releve.presence in ("verrouille", "veille"))
        except Exception as e:  # noqa: BLE001
            self._log(f"service : musique de l'écran verrouillé ({type(e).__name__})")
        try:
            self.ordres.tic()
        except Exception as e:  # noqa: BLE001
            self._log(f"service : notifications en attente non montrées ({type(e).__name__})")
        try:
            self._finir_concentration()
            self._ecrire_fichier()
        except Exception as e:  # noqa: BLE001
            self._log(f"service : fichier d'état non écrit ({type(e).__name__})")

    def _envoyer_si_besoin(self):
        """Rend True (envoyé), False (échec) ou None (rien à faire maintenant)."""
        maintenant = self._horloge()
        corps = corps_etat(self._releve, self._reglages, self._sans_machine)
        if corps is None:
            return None
        du = corps != self._envoye or self._envoye_a is None or maintenant - self._envoye_a >= ENVOI_TOUTES_LES_S
        if not du or maintenant < self._pas_avant or (self._tentative_a is not None and maintenant - self._tentative_a < ENVOI_ECART_S):
            return None
        self._tentative_a = maintenant
        try:
            self._site.envoyer_etat(corps)
        except (SiteErreur, Silence) as e:
            statut = getattr(e, "statut", 0)
            if statut == 400 and "machine" in corps:
                # Le schéma du site est strict : s'il refuse la forme de `machine`, l'état part sans elle.
                self._sans_machine = True
                self._pas_avant = maintenant + ENVOI_ECART_S
                self._log("service : le site refuse la description de la machine, l'état part sans elle")
            else:
                self._pas_avant = maintenant + (APRES_REFUS_S if statut in (400, 401, 403) else APRES_ECHEC_S)
                self._log(f"service : état non envoyé ({code_erreur(e)})")
            self._noter_erreur(e)
            if statut in (400, 429):
                self._dire_lien("relie")
            self._pas_avant = max(self._pas_avant, maintenant + ENVOI_ECART_S)
            return False
        self._envoye, self._envoye_a = corps, maintenant
        self._dire_lien("relie")
        return True

    def _sonder_si_besoin(self) -> None:
        """Le téléphone et la concentration, relus pour la barre (une fois par minute)."""
        maintenant = self._horloge()
        if self._sonde_a is not None and maintenant < self._sonde_a:
            return
        self._sonde_a = maintenant + SONDE_TOUTES_LES_S
        try:
            concentration = self._site.concentration()
            with self._verrou:
                self._concentration = concentration_propre(concentration)
            try:
                telephone = self._site.telephone()
            except SiteErreur as e:
                if code_erreur(e) != "aucun_telephone":
                    raise
                telephone = None
            with self._verrou:
                self._telephone = telephone_propre(telephone)      # jamais la position : elle n'est pas gardée
            if self._sonne():
                self._sonde_a = maintenant + SONDE_SONNE_S
            self._dire_lien("relie")
        except (SiteErreur, Silence) as e:
            self._sonde_a = maintenant + SONDE_APRES_ECHEC_S
            self._noter_erreur(e)
            if code_erreur(e) in ("hors_ligne", "refuse"):
                with self._verrou:
                    self._telephone = None

    def _sonne(self) -> bool:
        with self._verrou:
            return bool(self._telephone and self._telephone.get("sonne"))

    def _poser_sonnerie(self, sonne: bool) -> None:
        """Le fichier dit tout de suite ce que la personne vient de demander ; la relecture suivante confirme."""
        with self._verrou:
            if self._telephone is None:
                return
            self._telephone = {**self._telephone, "sonne": sonne}
            self._sonde_a = self._horloge() + SONDE_SONNE_S
        self._ecrire_fichier()

    def pause_etat(self) -> float:
        """Entre deux tics : plus court tant que le téléphone sonne."""
        return SONDE_SONNE_S if self._sonne() else TIC_S

    def _poser_concentration(self, active: bool, jusqua) -> None:
        with self._verrou:
            self._concentration = concentration_propre({"active": active, "jusqua": jusqua})
        self._ecrire_fichier()

    def _finir_concentration(self) -> None:
        """La concentration finit seule à son heure, même sans nouvelles du site."""
        with self._verrou:
            jusqua = self._concentration.get("jusqua")
            if self._concentration.get("active") and jusqua and self._site.maintenant_ms() >= jusqua:
                self._concentration = {"active": False, "jusqua": None}

    def _contenu(self) -> dict:
        try:
            pause = self._hors_tunnel() is True
        except Exception:
            pause = False
        try:
            maj = self._mise_a_jour()
        except Exception:
            maj = None
        with self._verrou:
            return contenu_fichier(self._releve, self._reglages, self._lien, self._concentration, self._telephone, self._site.maintenant_ms(), pause, maj, self._ouvrir, self.gestes.pose)

    def _ecrire_fichier(self) -> None:
        with self._verrou:
            contenu = self._contenu()
            sans_heure = {k: v for k, v in contenu.items() if k != "maj"}
            maintenant = self._horloge()
            if sans_heure == self._ecrit and self._ecrit_a is not None and maintenant - self._ecrit_a < FICHIER_TOUTES_LES_S:
                return
            self._fichier.ecrire(contenu)
            self._ecrit, self._ecrit_a = sans_heure, maintenant

    # --- les boucles ----------------------------------------------------------

    def boucle_etat(self, arret: threading.Event, pause: float | None = None) -> None:
        self.tic()
        while not arret.wait(self.pause_etat() if pause is None else pause):
            self.tic()

    def traiter(self, nom, data) -> None:
        self.ordres.traiter(nom, data)

    def boucle_flux(self, arret: threading.Event, dormir=None) -> None:
        """La connexion permanente ; reprise après 5 s, puis 10, 30 et 60 s au plus."""
        dormir = dormir or arret.wait
        rang = 0
        derniere_panne = None
        while not arret.is_set():
            vu = False
            try:
                for nom, data in self._site.evenements():
                    vu = True
                    self.traiter(nom, data)
                    if arret.is_set():
                        return
                panne = None
            except Refuse as e:
                self._noter_erreur(e)
                panne = "refusé"
            except Silence:
                panne = "silence du site"
            except SiteErreur as e:
                panne = f"site indisponible ({code_erreur(e)})"
            except Exception as e:  # noqa: BLE001 - le service ne doit jamais tomber
                panne = f"erreur inattendue ({type(e).__name__})"
            if vu:
                rang = 0
                self._dire_lien("relie")
            if panne != derniere_panne and panne is not None:
                self._log(f"flux : {panne}, nouvelle connexion")      # dit une fois, pas à chaque essai
            derniere_panne = panne
            if dormir(ATTENTES_S[rang]):
                return
            rang = min(rang + 1, len(ATTENTES_S) - 1)

    def fermer(self) -> None:
        self._parole.taire()
        self.joints.vider()
        self.partout.effacer()
        self._fichier.effacer()
        if self._enregistrement is not None:
            self._enregistrement.effacer()      # aucun enregistrement ne survit au service

    # --- la prise locale -------------------------------------------------------

    def commander(self, requete, ecrire) -> dict:
        """Une requête de la prise ; `ecrire(objet)` envoie une ligne intermédiaire (les morceaux d'une réponse).
        Rend la dernière ligne, toujours avec `ok`. Liste fermée de commandes ; ne lève jamais."""
        try:
            commande = requete.get("commande") if isinstance(requete, dict) else None
            faire = {"etat": self._c_etat, "parler": self._c_parler, "parler_arreter": self._c_parler_arreter, "telephone": self._c_telephone, "sonner": self._c_sonner,
                     "silence": self._c_silence, "attente": self._c_attente, "concentration": self._c_concentration,
                     "piece": self._c_piece, "maison": self._c_maison, "maison_action": self._c_maison_action, "voix": self._c_voix,
                     "dire": self._c_dire, "taire": self._c_taire, "geste_rendu": self._c_geste_rendu, "fil_joindre": self._c_fil_joindre, "fil_oter": self._c_fil_oter,
                     "fils": self._c_fils, "fil": self._c_fil, "fil_nouveau": self._c_fil_nouveau, "fil_message": self._c_fil_message,
                     "fil_arreter": self._c_fil_arreter, "session": self._c_session,
                     "maison_vue": self._c_maison_vue, "maison_plan": self._c_maison_plan, "maison_ambiance": self._c_maison_ambiance,
                     "maison_eteindre": self._c_maison_eteindre, "maison_alarme": self._c_maison_alarme, "maison_serrure": self._c_maison_serrure,
                     "maison_appareils": self._c_maison_appareils, "maison_placer": self._c_maison_placer,
                     **{nom: lambda r, e, faire=faire: self._salon(r, faire) for nom, faire in GESTES_SALON.items()},
                     "ouvrir_page": lambda r, e: self._c_ouvrir_page(r, e, ("explorer", *self._noms_pages)), "heure": self._c_heure, "igor_maj": self._c_igor_maj,
                     "conversation": self._c_conversation, "piece_agir": self._c_piece_agir,
                     **{nom: lambda r, e, faire=pages_musique.COMMANDES[nom]: self._pages.garder(faire, r, e) for nom in pages_musique.DE_LA_BARRE}, "musique_touche": self._c_musique_touche}.get(commande if isinstance(commande, str) else "")
            if faire is None:
                return {"ok": False, "erreur": "commande_inconnue"}
            return faire(requete, ecrire)
        except Exception as e:  # noqa: BLE001
            self._noter_erreur(e)
            return {"ok": False, "erreur": code_erreur(e)}

    def commander_fenetre(self, requete, ecrire) -> dict:
        """La prise RÉSERVÉE à la fenêtre « Maison » (celle, et la seule, que sa cloison reçoit) : les commandes de la
        fenêtre et « session », rien d'autre. Un hôte compromis n'y trouve ni `parler`, ni les fils, ni la voix, ni le
        téléphone, ni l'état du bureau : le refus est ici, dans le service, pas seulement dans le pont de l'hôte."""
        commande = requete.get("commande") if isinstance(requete, dict) else None
        if not isinstance(commande, str) or commande not in COMMANDES_FENETRE:
            return {"ok": False, "erreur": "commande_inconnue"}
        return self.commander(requete, ecrire)

    def commander_pages(self, requete, ecrire) -> dict:
        """La prise RÉSERVÉE à la fenêtre des pages d'Igor (`igor-fenetre pages`) : « session » pour son hôte, et les
        commandes de la page que la demande nomme, filtrées PAR PAGE ici même (pages/__init__.py). Rien d'autre :
        ni `parler`, ni la voix, ni la maison, ni l'état du bureau, ni le homelab. Ne lève jamais."""
        return self._servir_pages(requete, ecrire, tuple(n for n in self._noms_pages if n != HOMELAB), ("maison", "explorer", HOMELAB))

    def commander_homelab(self, requete, ecrire) -> dict:
        """La prise RÉSERVÉE à la fenêtre « Homelab » (`igor-fenetre homelab`) : « session », les commandes de cette seule
        page, et l'ouverture des autres fenêtres. Ce service ne voit pas igor-poste ; c'est la fenêtre qui parle aux deux."""
        return self._servir_pages(requete, ecrire, (HOMELAB,), ("maison", "explorer", *(n for n in self._noms_pages if n != HOMELAB)))

    def _servir_pages(self, requete, ecrire, pages, ouvrables) -> dict:
        """`pages` : celles de cette prise ; `ouvrables` : les fenêtres qu'elles peuvent demander."""
        try:
            if isinstance(requete, dict) and requete.get("commande") == "session" and "page" not in requete:
                return self._c_session(requete, ecrire)
            if not isinstance(requete, dict):
                return {"ok": False, "erreur": "commande_inconnue"}
            permise = isinstance(requete.get("page"), str) and requete["page"] in pages
            if requete.get("commande") == "ouvrir_page":
                return self._c_ouvrir_page(requete, ecrire, ouvrables if permise else ())
            if not permise:
                return {"ok": False, "erreur": "commande_inconnue"}
            return self._pages.commander(requete, ecrire)
        except Exception as e:  # noqa: BLE001
            self._noter_erreur(e)
            return {"ok": False, "erreur": code_erreur(e)}

    def commander_explorer(self, requete, ecrire) -> dict:
        """La prise RÉSERVÉE à la fenêtre « Explorer » (`igor-fenetre explorer`) : « session » et ses commandes
        (explorer.py), rien d'autre. Ne lève jamais."""
        try:
            if isinstance(requete, dict) and requete.get("commande") == "session":
                return self._c_session(requete, ecrire)
            return explorer.commander(self._pages, requete, ecrire)
        except Exception as e:  # noqa: BLE001
            self._noter_erreur(e)
            return {"ok": False, "erreur": code_erreur(e)}

    def porte_permise(self) -> bool:
        """La fenêtre « Explorer » peut-elle joindre Mapbox, à cet instant ? (porte.py)"""
        return explorer.permis(self._pages)

    # La porte des PAGES ne s'ouvre que le temps d'une carte : l'hôte la redemande chaque minute tant que la page « Téléphone »
    # la montre. Le reste du temps, la fenêtre des fils et des notes n'a aucune sortie, quoi qu'il arrive dans le moteur web.
    def carte_demandee(self) -> None:
        self._carte_a = self._horloge()

    def _carte_passee(self) -> bool:
        return self._carte_a is None or not 0 <= self._horloge() - self._carte_a <= CARTE_S

    def porte_pages_permise(self) -> bool:
        return not self._carte_passee() and self.porte_permise()

    def porte_pages_fermee(self) -> bool:
        return self._carte_passee() or self.ecran_verrouille()

    def porte_retiree(self) -> bool:
        return explorer.retire(self._pages)

    def ecran_verrouille(self) -> bool:
        return self._ecran_verrouille()

    def _c_ouvrir_page(self, requete, ecrire, permises) -> dict:
        """La colonne d'une fenêtre d'Igor demande l'autre (« Maison » et les pages sont deux programmes cloisonnés à part).
        Le service ne lance rien : il pose un NOM de sa liste fermée dans le fichier d'état, et la surcouche, qui a sa
        propre liste, ouvre la fenêtre (comme Super + M et Super + G). Écran ouvert seulement, une demande par seconde."""
        vers = requete.get("vers")
        if not isinstance(vers, str) or vers not in permises or set(requete) - {"commande", "vers", "page"}:
            return {"ok": False, "erreur": "requete_invalide"}
        return self._demander_ouverture({"page": vers})

    def _demander_ouverture(self, quoi: dict) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        with self._verrou:
            maintenant = self._horloge()
            if self._ouvrir_a is not None and 0 <= maintenant - self._ouvrir_a < OUVRIR_TOUTES_LES_S:
                return {"ok": False, "erreur": "occupe"}
            self._ouvrir_a = maintenant
            self._ouvrir = {**quoi, "a": int(time.time() * 1000)}      # (l'heure de CE portable : la surcouche la compare à la sienne)
        self._ecrire_fichier()
        return {"ok": True}

    def _c_heure(self, requete, ecrire) -> dict:
        """Le panneau de l'heure : l'agenda, les rappels, la météo ; en lecture, sous les gardes des pages (journee.py)."""
        return journee.commander(self._pages, requete, ecrire)

    def _c_igor_maj(self, requete, ecrire) -> dict:
        """Le serveur d'Igor : sa version, et sa mise à jour après la question du service (coeur_maj.py)."""
        return coeur_maj.commander(self._pages, requete, ecrire)

    def _c_conversation(self, requete, ecrire) -> dict:
        """La conversation générale (téléphone, mur, voix), en lecture, sous les gardes des pages (echanges.py)."""
        return echanges.commander(self._pages, requete, ecrire)

    def _c_etat(self, requete, ecrire) -> dict:
        return {"ok": True, "etat": self._contenu()}

    def _c_parler(self, requete, ecrire) -> dict:
        texte = requete.get("texte")
        if not isinstance(texte, str) or not texte.strip() or len(texte) > TEXTE_MAX:
            return {"ok": False, "erreur": "requete_invalide"}
        # Le texte vient du réseau : nettoyé ici (texte.py) avant la prise, et encore une fois par la commande.
        composee = []
        try:
            reponse = self._site.parler(texte, lambda morceau: ecrire({"texte": texte_net(morceau)}), voix=requete.get("voix") is True, compose=composee.append)
        except Interrompu:
            return {"ok": True, "reponse": "", "interrompu": True}
        blocs = composition_propre(composee[0], reponse) if composee else None
        return {"ok": True, "reponse": texte_net(reponse), **({"composition": blocs} if blocs else {})}

    def _c_piece_agir(self, requete, ecrire) -> dict:
        """Un bouton ⚡ d'une réponse d'Igor. Le PC n'envoie que le jeton que le site a fabriqué pour lui ; le site revérifie
        tout. Une action lourde (le portail, une machine à éteindre) n'est jamais confirmée d'ici : `a_confirmer`."""
        jeton = requete.get("jeton")
        if not isinstance(jeton, str) or JETON.match(jeton) is None or set(requete) - {"commande", "jeton", "page"}:
            return {"ok": False, "erreur": "requete_invalide"}
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            r = self._fils(lambda: self._site.piece_agir(jeton))
        except _Dit as e:
            return {"ok": False, "erreur": "expire" if e.code == "introuvable" else e.code}
        if not isinstance(r, dict) or r.get("ok") is not True:
            return {"ok": False, "erreur": "a_confirmer" if isinstance(r, dict) and r.get("confirmer") else "igor_indisponible"}
        return {"ok": True, "message": une_ligne(r.get("message"), 160)}

    def _c_parler_arreter(self, requete, ecrire) -> dict:
        return {"ok": True} if self._site.parler_arreter() else {"ok": False, "erreur": "introuvable"}

    def _c_telephone(self, requete, ecrire) -> dict:
        if requete.get("position") is True:
            return {"ok": True, "position": reponse_position_propre(self._site.position())}
        telephone = self._site.telephone()
        with self._verrou:
            self._telephone = telephone_propre(telephone)      # ce que la barre montre ; la position ne reste pas ici
        self._ecrire_fichier()
        # La position ne va qu'à celui qui la demande sur la prise (l'utilisateur) : ni au fichier, ni au journal, et
        # le service ne la garde pas au-delà de cette réponse.
        # Et seulement les champs connus, de la bonne forme : rien d'autre de ce que le site rend ne passe la prise.
        return {"ok": True, "telephone": {**telephone_propre(telephone), "position": position_propre(telephone.get("position"))}}

    def _c_sonner(self, requete, ecrire) -> dict:
        etat = self._site.sonner().get("etat")
        if etat == "sonne":
            self._poser_sonnerie(True)
        return {"ok": True, "etat": etat if etat in ("sonne", "injoignable") else "injoignable"}

    def _c_silence(self, requete, ecrire) -> dict:
        self._site.silence()
        self._poser_sonnerie(False)
        return {"ok": True}

    def _c_attente(self, requete, ecrire) -> dict:
        if not isinstance(requete.get("active"), bool):
            return {"ok": False, "erreur": "requete_invalide"}
        return {"ok": True, "attente": self._site.attente(requete["active"]).get("attente") is True}

    def _c_concentration(self, requete, ecrire) -> dict:
        if "active" not in requete and "duree" not in requete:
            concentration = self._site.concentration()
        else:
            active, duree = requete.get("active"), requete.get("duree")
            if not isinstance(active, bool) or (duree is not None and (isinstance(duree, bool) or duree not in DUREES or not active)):
                return {"ok": False, "erreur": "requete_invalide"}
            concentration = self._site.regler_concentration(active, duree)
        with self._verrou:
            self._concentration = concentration_propre(concentration)
        self._ecrire_fichier()
        return {"ok": True, "concentration": dict(self._concentration)}

    # --- la maison et la voix (contrat « fichiers, maison, voix ») ----------------

    def _maison(self, appeler) -> dict:
        """Un appel « maison » ou « voix ». Un refus (403 : le rôle n'a pas ce droit, 429, 503) reste un refus de
        cette demande-là : il ne dit pas le PC « refusé ». Seuls « hors ligne » et « appareil inconnu » touchent au lien."""
        try:
            return appeler()
        except (SiteErreur, Silence) as e:
            code = code_erreur(e)
            if code in ("hors_ligne", "refuse"):
                self._noter_erreur(e)
            raise _Dit(code, getattr(e, "statut", 0), getattr(e, "corps", None)) from None

    def _c_piece(self, requete, ecrire) -> dict:
        try:
            # Seuls les champs connus d'une tuile passent la prise, textes nettoyés (maison.py).
            return {"ok": True, **reponse_piece_propre(self._maison(self._site.piece))}
        except _Dit as e:
            return {"ok": False, "erreur": e.code}

    def _c_maison(self, requete, ecrire) -> dict:
        try:
            q = question_propre(requete.get("q"))
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            reponse = self._maison(lambda: self._site.maison_chercher(q))
        except _Dit as e:
            return {"ok": False, "erreur": e.code}
        return {"ok": True, "resultats": tuiles_propres(reponse.get("resultats") if isinstance(reponse, dict) else None, RESULTATS_MAX)}

    def _c_maison_action(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            corps = action_vue_propre(requete.get("id"), requete.get("action"), requete.get("quoi"), requete.get("valeur"), requete.get("confirme"))
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            if "quoi" in corps or "confirme" in corps:
                reponse = self._maison(lambda: self._site.maison_action_vue(corps))
            else:
                reponse = self._maison(lambda: self._site.maison_action(corps["id"], corps["action"], corps.get("valeur")))
        except _Dit as e:
            return e.reponse()
        tuile = reponse.get("tuile") if isinstance(reponse, dict) else None
        # Le site de la fenêtre « Maison » rend la tuile riche (elle porte `sait`) ; l'ancien, la tuile de toujours.
        return {"ok": True, "tuile": tuile_vue_propre(tuile) if isinstance(tuile, dict) and "sait" in tuile else tuile_propre(tuile)}

    # --- la fenêtre « Maison » : toute la maison, le plan, les gestes, l'alarme ---------------
    # Écran verrouillé (ou en veille) : tout est refusé, lecture comprise. Hors ligne : la dernière vue, dite « pas
    # fraîche », et aucune action n'est gardée pour plus tard. Le PC borné reçoit « pas_le_droit » du site.

    def _ecran_verrouille(self) -> bool:
        with self._verrou:
            presence = self._releve.presence
        if presence in ("verrouille", "veille"):
            return True
        # Relue à l'instant. Illisible (logind muet, aucune session graphique trouvée) : tenue pour verrouillée, on
        # préfère refuser. Sans sonde du tout (aucune n'a été donnée au service), le relevé seul fait foi.
        maintenant = self._session_maintenant()
        return maintenant in ("verrouille", "veille") or (self._session is not None and maintenant is None)

    def _maison_lue(self, appeler):
        """Une lecture pour la fenêtre : `(reponse, None)`, ou `(None, code)` ; « pas le droit » et « refusé » oublient la
        dernière vue (ce PC n'a plus à la montrer)."""
        try:
            return self._maison(appeler), None
        except _Dit as e:
            if e.code in ("pas_le_droit", "refuse"):
                self._derniere.oublier()
            return None, e.code

    def _pause(self) -> bool:
        try:
            return self._hors_tunnel() is True
        except Exception:  # noqa: BLE001
            return False

    def _c_maison_vue(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        reponse, code = self._maison_lue(self._site.maison_vue)
        if code is None:
            vue, a = vue_propre(reponse), self._site.maintenant_ms()
            self._derniere.garder_vue(vue, a)
            return {"ok": True, "fraiche": True, "a": a, "vue": vue}
        if code not in ("hors_ligne", "igor_indisponible"):
            return {"ok": False, "erreur": code}
        vue, a = self._derniere.vue()
        return {"ok": True, "fraiche": False, "a": a, "vue": vue, "hors_tunnel": self._pause()}

    def _c_maison_plan(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        reponse, code = self._maison_lue(self._site.plan)
        if code is None:
            reponse = reponse if isinstance(reponse, dict) else {}
            plan = plan_propre(reponse.get("plan"))
            try:
                rev = rev_propre(reponse.get("rev")) if plan is not None else None
            except PlanFaux:
                plan = rev = None
            self._derniere.garder_plan(plan, rev)
            return {"ok": True, "fraiche": True, "plan": plan, "rev": rev, "modifiable": plan is not None and reponse.get("modifiable") is True}
        if code not in ("hors_ligne", "igor_indisponible"):
            return {"ok": False, "erreur": code}
        plan, rev = self._derniere.plan()
        return {"ok": True, "fraiche": False, "plan": plan, "rev": rev, "modifiable": False}

    def _c_maison_ambiance(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            if not id_valide(requete.get("id")):
                raise ValueError("ambiance")
            jeton = confirme_propre(requete.get("confirme"))
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            self._maison(lambda: self._site.maison_ambiance(requete["id"], jeton))
        except _Dit as e:
            return e.reponse()
        return {"ok": True}

    def _c_maison_eteindre(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            reponse = self._maison(self._site.maison_eteindre)
        except _Dit as e:
            return e.reponse()
        n = reponse.get("eteintes") if isinstance(reponse, dict) else None
        return {"ok": True, "eteintes": n if isinstance(n, int) and not isinstance(n, bool) and 0 <= n <= 1000 else 0}

    def _c_maison_alarme(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        action = requete.get("action")
        if action == "armer":
            try:
                mode, jeton = mode_propre(requete.get("mode")), confirme_propre(requete.get("confirme"))
            except ValueError:
                return {"ok": False, "erreur": "requete_invalide"}
            try:
                reponse = self._maison(lambda: self._site.maison_alarme(mode, jeton))
            except _Dit as e:
                return e.reponse()
            return {"ok": True, "alarme": alarme_propre(reponse.get("alarme") if isinstance(reponse, dict) else None)}
        if action == "desarmer":
            return self._desarmer(requete)
        return {"ok": False, "erreur": "requete_invalide"}

    def _c_maison_serrure(self, requete, ecrire) -> dict:
        """La serrure. Déverrouiller se confirme dans la fenêtre du SERVICE, hors de la cloison : la page Maison,
        même prise, ne peut pas ouvrir la porte. La question vient du site, avec un jeton qui ne passe pas par la page.
        (Les pages Conversations écrivent à Igor, qui demande sa confirmation dans le fil : limite dite dans INSTALLER.md.)"""
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        from .pages.commun import Refus
        serrure, action = requete.get("id"), requete.get("action")
        try:
            self._maison(lambda: self._site.maison_serrure(serrure, action))
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        except _Dit as e:
            if e.statut != 409:
                return e.reponse()
            try:
                jeton = self._pages.confirmer_site(e.corps)
                self._maison(lambda: self._site.maison_serrure(serrure, action, jeton))
            except Refus as r:
                return {"ok": False, "erreur": r.code}
            except _Dit as d:
                return {"ok": False, "erreur": "igor_indisponible" if d.statut == 409 else d.code}
        return {"ok": True}

    def _desarmer(self, requete) -> dict:
        """Le code de l'alarme, tapé à chaque fois : il va au site et nulle part ailleurs. Il n'est ni gardé, ni
        journalisé, ni rendu dans une erreur ; le site compte les essais (trois), Home Assistant seul le vérifie."""
        try:
            code = code_alarme_propre(requete.pop("code", None))
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            self._site.alarme_desarmer(code)
        except (SiteErreur, Silence) as e:
            statut, corps = getattr(e, "statut", 0), getattr(e, "corps", None) or {}
            if statut == 403 and corps.get("error") == "wrong code":
                reste = corps.get("left")
                return {"ok": False, "erreur": "code_faux", "reste": reste if isinstance(reste, int) and not isinstance(reste, bool) and 0 <= reste <= 3 else 0}
            if statut == 423:
                return {"ok": False, "erreur": "bloque"}
            erreur = code_erreur(e)
            if erreur in ("hors_ligne", "refuse"):
                self._noter_erreur(e)
            return {"ok": False, "erreur": erreur}
        except Exception:  # noqa: BLE001 - rien d'une erreur inattendue ne remonte : son texte pourrait porter le code
            return {"ok": False, "erreur": "erreur"}
        finally:
            del code
        return {"ok": True}

    def _c_maison_appareils(self, requete, ecrire) -> dict:
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            return {"ok": True, "appareils": appareils_propres(self._maison(self._site.plan_appareils))}
        except _Dit as e:
            return e.reponse()

    def _photographier(self) -> None:
        """Une photo : la page demande, le SERVICE lit une image fraîche au site et la pose ; la page ne fournit rien.
        L'écran verrouillé pendant la lecture : l'image est jetée, rien n'est écrit."""
        if self._photos is None:
            raise PhotoImpossible()
        self._photos.compter()
        octets = self._site.maison_camera()
        if self._ecran_verrouille():
            raise PhotoImpossible()
        self._photos.poser(octets)

    def _c_musique_touche(self, requete, ecrire) -> dict:
        """Une touche multimédia (ou un bouton de l'écran verrouillé) : la seule commande de musique admise écran verrouillé,
        comme les touches du clavier l'ont toujours été. Elle ne rend aucun titre."""
        if set(requete) - {"commande", "geste"}:
            return {"ok": False, "erreur": "requete_invalide"}
        return {"ok": True} if self.partout.toucher(requete.get("geste")) else {"ok": False, "erreur": "sans_musique"}

    def _salon(self, requete, faire) -> dict:
        """Une commande des onglets « Sécurité » et « Son » (GESTES_SALON) : refusée écran verrouillé, avant de partir et
        une seconde fois avant d'être rendue (une image demandée juste avant le verrou ne sort pas après)."""
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            reponse = {"ok": True, **self._maison(lambda: faire(self._site, requete, self._photographier))}
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        except _Dit as e:
            precis = {"non_reglee": "non_regle", "masquee": "masquee", "aucune_camera": "aucune_camera", "trop_long": "trop_long"}.get(str(e.corps.get("error")))
            return {"ok": False, "erreur": precis} if precis else e.reponse()
        except PhotoImpossible:
            return {"ok": False, "erreur": "verrouille" if self._ecran_verrouille() else "photo_impossible"}
        return {"ok": False, "erreur": "verrouille"} if self._ecran_verrouille() else reponse

    def _c_maison_placer(self, requete, ecrire) -> dict:
        """« Placer » : ce qui a bougé est posé sur le dernier plan LU ICI, et le plan part entier avec son `rev`.
        Le plan a changé ailleurs (le mur, le téléphone) : « conflit », rien n'est écrasé, la fenêtre relit."""
        if self._ecran_verrouille():
            return {"ok": False, "erreur": "verrouille"}
        try:
            changements = changements_propres({k: requete.get(k) for k in ("rev", "emplacements", "meubles") if k in requete})
        except PlanFaux:
            return {"ok": False, "erreur": "requete_invalide"}
        plan, rev = self._derniere.plan()
        if plan is None or rev != changements["rev"]:
            return {"ok": False, "erreur": "conflit"}
        try:
            corps = appliquer(plan, changements)
        except PlanFaux:
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            reponse = self._maison(lambda: self._site.plan_ecrire(corps))
        except _Dit as e:
            return {"ok": False, "erreur": "conflit" if e.statut == 409 else e.code}
        self._derniere.garder_plan(None, None)      # à relire : le site a arrondi, et son `rev` a changé
        try:
            return {"ok": True, "rev": rev_propre(reponse.get("rev") if isinstance(reponse, dict) else None)}
        except PlanFaux:
            return {"ok": True, "rev": None}

    def _c_voix(self, requete, ecrire) -> dict:
        """Transcrit l'enregistrement que la surcouche vient de poser. Le service n'ouvre jamais le micro, ne lit
        aucun chemin venu de la requête, et le fichier est supprimé quoi qu'il arrive."""
        pour = requete.get("pour")
        if pour is None:
            return self._transcrire(requete)
        # Une dictée demandée par une fenêtre (gestes.py) : le texte va à elle, jamais à la surcouche.
        if not self.gestes.attend("dicter", pour):
            if self._enregistrement is not None:
                self._enregistrement.effacer()
            return {"ok": True, "texte": ""}
        rendu = self._transcrire(requete)
        self.gestes.rendre("dicter", pour, {"ok": False, "erreur": "annule"} if requete.get("annuler") is True else rendu)
        return {"ok": True, "texte": ""} if rendu["ok"] else rendu

    def _transcrire(self, requete) -> dict:
        e = self._enregistrement
        if e is None:
            return {"ok": False, "erreur": "aucun_enregistrement"}
        if requete.get("annuler") is True:
            e.effacer()
            return {"ok": True, "texte": ""}
        if not self._une_voix.acquire(blocking=False):
            return {"ok": False, "erreur": "occupe"}
        try:
            if self._ferme_a_l_ecran():
                e.effacer()         # rien ne part au site écran verrouillé
                return {"ok": False, "erreur": "pas_le_droit"}
            try:
                son = finaliser(e.prendre())        # un en-tête simple, aux tailles recalculées d'après la longueur réelle
            except PasDEnregistrement:
                return {"ok": False, "erreur": "aucun_enregistrement"}
            except ValueError as e2:
                self._log(f"voix : enregistrement illisible sur ce PC ({e2})")
                return {"ok": False, "erreur": "son_illisible"}
            if son is None:
                return {"ok": True, "texte": ""}       # un appui trop court : aucun son, rien à envoyer
            try:
                reponse = self._maison(lambda: self._site.voix(son))
            except _Dit as dit:
                # Le statut et la taille, jamais le son ni le texte : de quoi savoir QUI a refusé (le site, ou une porte avant lui).
                self._log(f"voix : refusée par le site ({dit.statut}), {len(son)} octets")
                return {"ok": False, "erreur": "voix_trop_lourde" if dit.statut == 413 else "voix_refusee" if dit.code == "requete_invalide" else dit.code}
            # Le texte reconnu vient du réseau : nettoyé, sur une ligne, borné. Il n'est ni gardé ni journalisé.
            return {"ok": True, "texte": une_ligne(reponse.get("texte") if isinstance(reponse, dict) else None, VOIX_TEXTE_MAX)}
        finally:
            e.effacer()
            self._une_voix.release()


    def _ferme_a_l_ecran(self) -> bool:
        """L'écran est verrouillé, ou la session en veille : ni micro, ni voix. Le relevé a jusqu'à 5 secondes, l'état de
        la session est aussi relu à l'instant."""
        with self._verrou:
            presence = self._releve.presence
        return presence in ("verrouille", "veille") or self._session_maintenant() in ("verrouille", "veille")

    def _pas_de_voix(self) -> bool:
        """Pour la voix : aussi quand l'état de la session, demandé, reste inconnu."""
        return self._ferme_a_l_ecran() or (self._session is not None and self._session_maintenant() != "actif")

    def _c_dire(self, requete, ecrire) -> dict:
        """La réponse qu'Igor vient d'écrire, dite à voix haute (parole.py). Répond quand la voix s'est tue."""
        texte = requete.get("texte")
        if not isinstance(texte, str) or not texte.strip():
            return {"ok": False, "erreur": "requete_invalide"}
        arret = self._parole.reserver()         # avant tout le reste : un « taire » qui arrive pendant la suite compte
        if self._visio is not None and self._visio() is True:
            return {"ok": True, "issue": "coupe"}
        try:
            issue = self._parole.dire(texte, lambda: ecrire({"debut": True}), arret)
        except _Dit as dit:
            return {"ok": False, "erreur": dit.code}
        return {"ok": False, "erreur": "aucune_sortie_son"} if issue == "son" else {"ok": True, "issue": issue}

    # --- les gestes que la surcouche fait pour une fenêtre (gestes.py, joints.py) ---

    def _c_geste_rendu(self, requete, ecrire) -> dict:
        """La surcouche, ou le choix de fichier qu'elle a lancé, rend un geste. Une erreur n'est qu'un code de la liste."""
        genre, jeton, erreur = requete.get("genre"), requete.get("jeton"), requete.get("erreur")
        if genre not in ("joindre", "dicter") or not self.gestes.attend(genre, jeton):
            if genre == "joindre" and isinstance(jeton, str):
                try:
                    self.joints.oublier([p["jeton"] for p in self.joints.prendre(jeton)])       # trop tard : la copie ne reste pas
                except (JointRefuse, OSError):
                    pass
            return {"ok": False, "erreur": "expire"}
        if erreur is None and genre == "joindre":
            try:
                rendu = {"ok": True, "joints": self.joints.prendre(jeton)}
            except JointRefuse as e:
                rendu = {"ok": False, "erreur": str(e)}
            except OSError:
                rendu = {"ok": False, "erreur": "fichier_illisible"}
        else:
            rendu = {"ok": False, "erreur": erreur if erreur in ("trop_lourd", "trop_de_pieces", "fichier_illisible", "aucun_micro") else "annule"}
        self.gestes.rendre(genre, jeton, rendu)
        return {"ok": True}

    def _c_fil_joindre(self, requete, ecrire) -> dict:
        """Le choix d'un fichier, ouvert par la surcouche ; rend le nom, la taille et le jeton de chaque pièce."""
        return self.gestes.demander("joindre")

    def _c_fil_oter(self, requete, ecrire) -> dict:
        jeton = requete.get("jeton")
        if not isinstance(jeton, str) or JETON_JOINT.match(jeton) is None:
            return {"ok": False, "erreur": "requete_invalide"}
        self.joints.oublier([jeton])
        return {"ok": True}

    def dicter(self) -> dict:
        """Pour une fenêtre : la surcouche ouvre le micro (témoin à l'écran), le texte reconnu revient ici."""
        if self._visio is not None and self._visio() is True:
            return {"ok": False, "erreur": "en_visio"}
        self._parole.taire()
        return self.gestes.demander("dicter")

    def _c_taire(self, requete, ecrire) -> dict:
        self._parole.taire()
        return {"ok": True}

    # --- l'état de la session, à l'instant ---------------------------------------

    def _session_maintenant(self):
        """`actif`, `verrouille`, `veille`, ou None si on ne peut pas le savoir (jamais une exception)."""
        if self._session is None:
            return None
        try:
            presence = self._session()
        except Exception:  # noqa: BLE001 - loginctl absent, aucune session graphique…
            return None
        return presence if presence in ("actif", "verrouille", "veille") else None

    def _c_session(self, requete, ecrire) -> dict:
        """Pour la surcouche, avant d'ouvrir le micro : elle ne l'ouvre que sur « actif »."""
        return {"ok": True, "presence": self._session_maintenant()}

    # --- les fils de discussion (les routes du téléphone ; fils.py réduit tout à du texte) -----
    # Rien de ce qui vient d'un fil n'est exécuté ici : Igor Code tourne côté serveur, le volet n'affiche que du texte.

    def _fils(self, appeler):
        """Comme `_maison` : un refus reste celui de cette demande ; un fil disparu se dit « introuvable »."""
        try:
            return appeler()
        except (SiteErreur, Silence) as e:
            code = "introuvable" if isinstance(e, SiteErreur) and e.statut == 404 else code_erreur(e)
            if code in ("hors_ligne", "refuse"):
                self._noter_erreur(e)
            raise _Dit(code, getattr(e, "statut", 0)) from None

    def _c_fils(self, requete, ecrire) -> dict:
        try:
            q = recherche_propre(requete.get("q"))
        except ValueError:
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            reponse = self._fils(lambda: self._site.fils(q, FILS_MAX))
        except _Dit as e:
            return {"ok": False, "erreur": e.code}
        return {"ok": True, "fils": resumes_propres(reponse.get("fils") if isinstance(reponse, dict) else None)}

    def _c_fil(self, requete, ecrire) -> dict:
        if not id_fil_valide(requete.get("id")):
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            fil = fil_propre(self._fils(lambda: self._site.fil(requete["id"])))
        except _Dit as e:
            return {"ok": False, "erreur": e.code}
        if fil is None or fil["id"] != requete["id"]:
            return {"ok": False, "erreur": "igor_indisponible"}
        return {"ok": True, "fil": fil}

    def _c_fil_nouveau(self, requete, ecrire) -> dict:
        try:
            return {"ok": True, "id": self._fils(self._site.fil_nouveau)}
        except _Dit as e:
            return {"ok": False, "erreur": e.code}

    def _c_fil_arreter(self, requete, ecrire) -> dict:
        if not id_fil_valide(requete.get("id")):
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            self._fils(lambda: self._site.fil_arreter(requete["id"]))
        except _Dit as e:
            return {"ok": False, "erreur": e.code}
        return {"ok": True}

    def _c_fil_message(self, requete, ecrire) -> dict:
        texte, jetons = requete.get("texte"), requete.get("joints") or []
        if not id_fil_valide(requete.get("id")) or not isinstance(texte, str) or not texte.strip() or len(texte) > TEXTE_MAX \
                or not isinstance(jetons, list) or not all(isinstance(j, str) and JETON_JOINT.match(j) for j in jetons):
            return {"ok": False, "erreur": "requete_invalide"}
        try:
            pieces = self.joints.pour(jetons)
        except JointRefuse as e:
            return {"ok": False, "erreur": str(e)}

        def au_fil(evenement):
            propre = evenement_propre(evenement)
            # Le volet refermé (la prise ne prend plus rien) : on cesse d'écouter ; Igor finit et range sa réponse.
            return True if propre is None else ecrire(propre) is not False

        try:
            fin = self._fils(lambda: self._site.fil_message(requete["id"], texte.strip(), au_fil, **({"pieces": pieces} if pieces else {})))
        except _Dit as e:
            return {"ok": False, "erreur": "trop_lourd" if pieces and e.statut == 413 else e.code}
        if "erreur" in fin:
            # Ce qu'Igor dit lui-même (« Igor n'a pas pu répondre », « réservé au propriétaire ») : montré tel quel, en texte.
            return {"ok": False, "erreur": "igor_a_refuse", "message": une_ligne(fin.get("erreur"), ERREUR_MAX)}
        self.joints.oublier(jetons)
        return {"ok": True, "reponse": texte_net(fin.get("texte"), 4 * 8000), "interrompu": fin.get("interrompu") is True, **({"composition": blocs} if (blocs := composition_propre(fin.get("composition"), fin.get("texte"))) else {})}


class _Dit(Exception):
    """Une erreur du site déjà traduite en code court."""

    def __init__(self, code: str, statut: int = 0, corps=None):
        super().__init__(code)
        self.code = code
        self.statut = statut
        self.corps = corps if isinstance(corps, dict) else {}

    def reponse(self) -> dict:
        """La dernière ligne de la prise. Un 409 du site qui porte une question et un jeton : « à confirmer »."""
        if self.statut == 409:
            if self.corps.get("error") == "alarme_armee":
                return {"ok": False, "erreur": "alarme_armee"}
            question = une_ligne(self.corps.get("question"), QUESTION_CONFIRME_MAX)
            try:
                jeton = confirme_propre(self.corps.get("confirme"))
            except ValueError:
                jeton = None
            if question and jeton:
                return {"ok": False, "erreur": "a_confirmer", "question": question, "confirme": jeton}
            return {"ok": False, "erreur": "igor_indisponible"}
        return {"ok": False, "erreur": self.code}

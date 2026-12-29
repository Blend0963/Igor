"""Les faux des essais : capteurs simulés, faux site (au niveau du client), fausses actions."""
from igor_bureau.capteurs import Batterie, Generation, Machine
from igor_bureau.client import SiteErreur

T = 1_700_000_000_000  # l'heure du faux site, en millisecondes


class FauxCapteurs:
    """Chaque capteur rend la valeur posée ; une exception posée est levée (capteur en panne)."""

    def __init__(self, **valeurs):
        self.valeurs = {
            "session": "actif",
            "batterie": Batterie(80, False),
            "visio": False,
            "wifi": "maison",
            "machine": Machine(disque_libre=50_000_000_000, disque_total=200_000_000_000, generation=Generation(142, T - 3_600_000), generations=12),
        }
        self.valeurs.update(valeurs)
        self.appels = {nom: 0 for nom in self.valeurs}

    def _lire(self, nom):
        self.appels[nom] += 1
        v = self.valeurs[nom]
        if isinstance(v, Exception):
            raise v
        return v

    def session(self):
        return self._lire("session")

    def batterie(self):
        return self._lire("batterie")

    def visio(self):
        return self._lire("visio")

    def wifi(self):
        return self._lire("wifi")

    def machine(self):
        return self._lire("machine")


class FauxSite:
    """Le client du site, simulé : note les appels, rend ce qui est prévu."""
    hote = "igor.exemple.fr"

    def __init__(self, scenarios=None, maintenant=T):
        self.maintenant = maintenant
        self.scenarios = list(scenarios or [])
        self.recus = []
        self.etats = []
        self.appels = []
        self.erreur_etat = None       # une exception, ou une fonction (corps) -> exception ou None
        self.tel = {"joignable": True, "position": {"lat": 48.0, "lon": 2.0, "accuracy": 12, "at": T}, "batterie": 64,
                    "enCharge": False, "sonnerie": "vibreur", "vuA": T - 5000, "sonne": False, "attente": False}
        self.conc = {"active": False, "jusqua": None}
        self.reponse_sonner = {"etat": "sonne"}
        self.question_en_cours = True
        self.morceaux = ["Bon", "jour."]
        self.erreur = None            # levée par tous les gestes « téléphone », « concentration », « parler », maison et voix
        tuile = {"id": "lampe-1", "type": "lampe", "nom": "Lampe du bureau", "piece": "Bureau", "actif": True, "valeur": 40, "texte": "40 %", "commandable": True}
        self.reponse_piece = {"piece": "Bureau", "tuiles": [dict(tuile)]}
        self.reponse_chercher = {"resultats": [dict(tuile)]}
        self.reponse_action = {"ok": True, "tuile": dict(tuile)}
        self.reponse_voix = {"texte": "allume la lampe"}
        self.reponses = {}            # la fenêtre « Maison » : nom de la méthode -> réponse ou exception
        self.reponse_fils = {"fils": []}
        self.reponse_fil = {}
        self.flux_fil = []
        self.fin_fil = {"texte": "Bien reçu.", "interrompu": False}

    def maintenant_ms(self):
        return self.maintenant

    def recu(self, ids):
        self.recus.append(list(ids))

    def evenements(self):
        s = self.scenarios.pop(0)
        for e in s.get("evenements", []):
            yield e
        if s.get("fin"):
            raise s["fin"]

    def envoyer_etat(self, corps):
        e = self.erreur_etat(corps) if callable(self.erreur_etat) else self.erreur_etat
        if e:
            raise e
        self.etats.append(dict(corps))

    def _geste(self, nom, *args):
        self.appels.append((nom, *args))
        if self.erreur:
            raise self.erreur

    def dire(self, texte):
        self._geste("dire", texte)
        return b"ID3" + b"\0" * 40

    def telephone(self):
        self._geste("telephone")
        if self.tel is None:
            raise SiteErreur(404, {"error": "aucun_telephone"})
        return dict(self.tel)

    def position(self):
        self._geste("position")
        return {"etat": "fraiche", "position": {"lat": 48.5, "lon": 2.5, "accuracy": 8, "at": T}}

    def sonner(self):
        self._geste("sonner")
        return dict(self.reponse_sonner)

    def silence(self):
        self._geste("silence")
        return {"ok": True}

    def attente(self, active):
        self._geste("attente", active)
        return {"attente": active}

    def concentration(self):
        self._geste("concentration")
        return dict(self.conc)

    def regler_concentration(self, active, duree=None):
        self._geste("regler_concentration", active, duree)
        self.conc = {"active": active, "jusqua": (T + duree * 60_000) if (active and duree) else None}
        return dict(self.conc)

    def piece(self):
        self._geste("piece")
        return self.reponse_piece

    def maison_chercher(self, q):
        self._geste("maison_chercher", q)
        return self.reponse_chercher

    def maison_action(self, identifiant, action, valeur=None):
        self._geste("maison_action", identifiant, action, valeur)
        return self.reponse_action

    def voix(self, son):
        self._geste("voix", son)
        return self.reponse_voix

    # --- la fenêtre « Maison » : chaque réponse est posée par l'essai (`reponses["maison_vue"] = …`, ou une exception)
    def _fenetre(self, nom, *args):
        self._geste(nom, *args)
        r = self.reponses.get(nom, {"ok": True})
        if isinstance(r, Exception):
            raise r
        return r

    def maison_vue(self):
        return self._fenetre("maison_vue")

    def maison_action_vue(self, corps):
        return self._fenetre("maison_action_vue", dict(corps))

    def maison_ambiance(self, identifiant, confirme=None):
        return self._fenetre("maison_ambiance", identifiant, confirme)

    def maison_eteindre(self):
        return self._fenetre("maison_eteindre")

    def maison_alarme(self, mode, confirme=None):
        return self._fenetre("maison_alarme", mode, confirme)

    def maison_serrure(self, serrure, action, confirme=None):
        return self._fenetre("maison_serrure", serrure, action, confirme)

    def maison_securite(self):
        return self._fenetre("maison_securite")

    def maison_camera(self):
        return self._fenetre("maison_camera")

    def maison_camera_regler(self, corps):
        return self._fenetre("maison_camera_regler", dict(corps))

    def musique(self, lecteur=None):
        return self._fenetre("musique", lecteur)

    def musique_pochette(self, lecteur, version):
        return self._fenetre("musique_pochette", lecteur, version)

    def musique_image(self, identifiant):
        return self._fenetre("musique_image", identifiant)

    def musique_liste(self, genre):
        return self._fenetre("musique_liste", genre)

    def musique_chercher(self, q):
        return self._fenetre("musique_chercher", q)

    def musique_agir(self, route, corps):
        return self._fenetre("musique_agir", route, dict(corps))

    def son(self):
        return self._fenetre("son")

    def son_agir(self, route, corps):
        return self._fenetre("son_agir", route, dict(corps))

    def alarme_desarmer(self, code):
        return self._fenetre("alarme_desarmer", code)

    def plan(self):
        return self._fenetre("plan")

    def plan_appareils(self):
        return self._fenetre("plan_appareils")

    def plan_ecrire(self, corps):
        return self._fenetre("plan_ecrire", corps)

    def fils(self, q="", n=50):
        self._geste("fils", q, n)
        return self.reponse_fils

    def fil(self, identifiant):
        self._geste("fil", identifiant)
        return self.reponse_fil

    def fil_nouveau(self):
        self._geste("fil_nouveau")
        return "3f2b8c1e-7a4d-4e9b-9c1f-0a1b2c3d4e5f"

    def fil_arreter(self, identifiant):
        self._geste("fil_arreter", identifiant)

    def fil_message(self, identifiant, texte, au_fil):
        self._geste("fil_message", identifiant, texte)
        for e in self.flux_fil:
            if au_fil(e) is False:
                raise SiteErreur(0, None, "écoute abandonnée")
        return dict(self.fin_fil)

    def parler_arreter(self):
        self._geste("parler_arreter")
        return self.question_en_cours

    def parler(self, texte, au_fil, voix=False, compose=None):
        self._geste("parler", texte, *(["voix"] if voix else []))
        for m in self.morceaux:
            au_fil(m)
        if compose is not None and getattr(self, "composition", None) is not None:
            compose(self.composition)
        return "".join(self.morceaux)

    def piece_agir(self, jeton):
        self._geste("piece_agir", jeton)
        return self.reponse_agir


class FaussesActions:
    def __init__(self, echec=False):
        self.verrous = 0
        self.notes = []
        self.echec = echec

    def verrouiller(self):
        self.verrous += 1
        return not self.echec

    def notifier(self, titre, texte):
        self.notes.append((titre, texte))
        return not self.echec


class Journal:
    def __init__(self):
        self.lignes = []

    def __call__(self, ligne):
        self.lignes.append(ligne)

    def tout(self):
        return "\n".join(self.lignes)


class FauxSitePages(FauxSite):
    """Le faux site des pages en fenêtre : `page()` note (méthode, chemin, corps) et rend la réponse prévue pour
    (méthode, chemin sans sa question), une exception posée étant levée. `/me` dit le PC administrateur ou borné."""

    def __init__(self, admin=True, **kw):
        super().__init__(**kw)
        self.admin = admin
        self.pages = {}
        self.demandes = []

    def moi(self):
        self._geste("moi")
        return {"admin": self.admin, "role": "pc"}

    def page(self, methode, chemin, corps=None, maxi=None, delai=None):
        self.demandes.append((methode, chemin, corps))
        if self.erreur:
            raise self.erreur
        r = self.pages.get((methode, chemin.split("?")[0]), {})
        if isinstance(r, Exception):
            raise r
        return r(corps) if callable(r) else r

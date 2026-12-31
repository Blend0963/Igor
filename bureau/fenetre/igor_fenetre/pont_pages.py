"""Le pont des pages d'Igor en fenêtre (sans Qt : tout ici s'essaie seul). Deux gardes, dans l'ordre :

  1. LE DOCUMENT : une demande n'est relayée que si sa commande est dans la liste du document que l'hôte a SERVI en
     dernier au cadre principal (`Servi` ; la table `pages.json`) : ni l'adresse de la page, ni ce qu'elle dit d'elle.
     L'hôte pose lui-même `page` dans la demande, et le SERVICE refait ce tri (igor_bureau/pages).
     Ce que cette garde vaut : une page fautive, ou prise sans que le moteur le soit, ne se sert pas des commandes
     d'une autre. Ce qu'elle ne vaut PAS : un moteur web entièrement pris peut ALLER à une autre page de la table
     (c'est permis : la colonne le fait) et il a alors ses commandes ; à lui, toutes les pages sont ouvertes.
  2. LA FORME : pour chaque commande, une liste fermée d'arguments de forme simple (la validation fine est celle du service).

Supprimer un fil et tout effacer la mémoire : la confirmation n'est PAS ici. Le service pose lui-même la question, dans
sa propre fenêtre, hors de la cloison (igor_bureau/question.py) ; l'hôte relaie la demande nue (ni `accord`, ni `mot`,
que les formes refusent) et lui laisse le temps de la question.

Le flux d'une réponse (les lignes intermédiaires de la prise) n'est relayé que pour `fil_message`.
Le pont ne garde rien, n'écrit rien : ni fichier, ni journal.
"""
import json
import math
import re
import threading

from .pont import ABSENT, DEMANDE_MAX, REFUS, REPONSE_MAX, Pont
from .pont_explorer import sans_adresse

LIGNE_FLUX_MAX = 64 * 1024
DELAI_QUESTION_S = 110       # le service y pose sa question : une minute au plus
# Celles qui attendent une personne : une question, le choix d'un fichier, une dictée, une lecture à voix haute.
DELAIS = {"fil_supprimer": DELAI_QUESTION_S, "memoire_effacer_confirmer": DELAI_QUESTION_S, "homelab_agir": DELAI_QUESTION_S, "homelab_activer": DELAI_QUESTION_S,
          "homelab_pause": DELAI_QUESTION_S, "homelab_domaine": DELAI_QUESTION_S, "homelab_maj": 660, "homelab_aide": DELAI_QUESTION_S, "musique_deplacer": 70, "musique_ranger": 70, "musique_selection": 70, "fil_joindre": 320, "dicter": 140, "lire": 600}
LONGUES = {"homelab_aide": 190 * 1024}      # une question à Igor peut porter trois sorties du terminal (la prise de Homelab en lit 192 Kio)
EN_FLUX = "fil_message"
SUR_GESTE = ("dicter", "fil_joindre")
SANS_GESTE = '{"ok":false,"erreur":"annule"}'
QUESTION_GESTE_S = 60           # une question à Igor porte ce que la page veut : un vrai geste, il y a une minute au plus (ouvrir la machine, attendre son invite)
COTE_MIN, COTE_MAX = 120, 8000     # le cadre de la carte (page « Téléphone »), en pixels
PARTOUT = ("ouvrir_page",)      # la colonne, la même sur toutes les pages : ouvrir une autre fenêtre d'Igor (le service dit lesquelles)


def _texte(maxi: int = 256):
    return lambda v: isinstance(v, str) and len(v) <= maxi


_T, _B = _texte(), lambda v: isinstance(v, bool)                                                  # noqa: E731
_N = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)                             # noqa: E731
_NN = lambda v: v is None or _N(v)                                                                 # noqa: E731
_L = lambda v: isinstance(v, list) and len(v) <= 20 and all(isinstance(x, (str, int)) and not isinstance(x, bool) for x in v)   # noqa: E731
_O = lambda v: isinstance(v, dict) and len(v) <= 4                                                 # noqa: E731
_IDS = lambda v: isinstance(v, list) and 1 <= len(v) <= 100 and all(isinstance(x, str) and len(x) <= 24 for x in v)   # noqa: E731
_TITRE = lambda v: isinstance(v, dict) and all(k in ("uri", "nom", "artiste", "duree", "image") and (_N(x) or _texte(300)(x)) for k, x in v.items())      # noqa: E731
_ON = lambda v: v is None or _O(v)                                                                 # noqa: E731
_VRAI = lambda v: v is True                                                                        # noqa: E731
_EVENEMENT = {"titre": _texte(400), "debut": _T, "fin": _T, "lieu": _texte(400), "notes": _texte(4000)}

# commande -> {argument: forme}. Rien d'autre ne passe.
FORMES = {
    "fils": {"q": _T}, "fil": {"id": _T, "avant": _N}, "fil_nouveau": {"mode": lambda v: v == "code"}, "fil_message": {"id": _T, "texte": _texte(2000), "joints": _L},
    "fil_joindre": {}, "fil_oter": {"jeton": _T}, "dicter": {}, "dicter_fin": {}, "lire": {"texte": _texte(6000)}, "taire": {},
    "fil_arreter": {"id": _T}, "piece_agir": {"jeton": _T}, "fil_regler": {"id": _T, "titre": _T, "epingle": _B}, "fil_supprimer": {"id": _T},
    "memoire": {"q": _T, "categorie": _T}, "memoire_ajouter": {"texte": _texte(500), "categorie": _T}, "memoire_corriger": {"id": _T, "texte": _texte(500), "categorie": _T},
    "memoire_oublier": {"id": _T}, "memoire_rendre": {"id": _T}, "memoire_effacer": {}, "memoire_effacer_confirmer": {},
    "agenda_calendriers": {}, "agenda": {"de": _T, "a": _T}, "agenda_ajouter": {**_EVENEMENT, "journee": _B, "calendrier": _T, "alerteMin": _N},
    "agenda_modifier": {"id": _T, **_EVENEMENT, "alerteMin": _NN, "portee": _T}, "agenda_supprimer": {"id": _T, "portee": _T},
    "notes": {}, "note": {"id": _T}, "note_creer": {"corps": _texte(12 * 1024), "sorte": _T}, "note_ecrire": {"id": _T, "corps": _texte(12 * 1024), "base": _N},
    "note_regler": {"id": _T, "etiquettes": _L, "epinglee": _B}, "note_jeter": {"id": _T}, "note_restaurer": {"id": _T},
    "rappels": {}, "rappel_creer": {"texte": _texte(2000), "quand": _N, "repete": _O, "ou": _L},
    "rappel_modifier": {"id": _T, "texte": _texte(2000), "quand": _N, "repete": _ON, "ou": _L, "etat": _T, "suspenduJusqua": _NN},
    "rappel_supprimer": {"id": _T}, "rappel_essayer": {"id": _T},
    "bourse": {}, "bourse_serie": {"nom": _T, "periode": _T}, "bourse_chercher": {"q": _T}, "bourse_actus": {"nom": _T}, "bourse_portefeuille": {}, "bourse_suivre": {"valeurs": _L},
    "actualites": {},
    "musique": {}, "musique_etat": {"lecteur": _T}, "musique_image": {"image": _T, "lecteur": _T, "v": _T},
    "musique_agir": {"lecteur": _T, "geste": _T, "valeur": lambda v: _B(v) or _N(v) or _T(v), "uri": _texte(300), "type": _T, "avec": _T, "mode": _T, "mix": _VRAI},
    "musique_deplacer": {"vers": _T, "de": _T, "lecture": _B}, "musique_file": {"lecteur": _T},
    "musique_ranger": {"lecteur": _T, "courant": _texte(300), "uri": _texte(300), "de": _N, "vers": _N}, "musique_paroles": {"lecteur": _T},
    "musique_arret": {"minutes": _N, "fin": _VRAI, "annuler": _VRAI}, "musique_suite": {"suite": _T}, "musique_selections": {}, "musique_selection": {"cle": _T, "vers": _T},
    "musique_liste": {"type": _T, "favori": _VRAI, "recents": _VRAI, "q": _texte(100)}, "musique_chercher": {"q": _texte(100), "type": _T},
    "musique_contenu": {"uri": _texte(300), "type": _T, "lecteur": _T, "depuis": _N}, "musique_stations": {}, "musique_artiste": {"uri": _texte(300), "nom": _texte(200), "lecteur": _T}, "musique_apropos": {"uri": _texte(300), "nom": _texte(200)}, "musique_station": {"uri": _texte(300), "nom": _texte(200), "image": _T, "retirer": _VRAI},
    "musique_podcasts": {}, "musique_podcast": {"uri": _texte(300), "nom": _texte(200), "image": _T, "retirer": _VRAI},
    "musique_playlist": {"nom": _texte(100), "uri": _texte(300), "titre": _TITRE, "retirer": _texte(300), "supprimer": _VRAI},
    "telephone": {"position": _VRAI}, "telephone_fond": {}, "sonner": {}, "silence": {}, "attente": {"active": _B},
    "couts": {"mois": _T}, "couts_tarifs": {}, "couts_alerte": {"eur": _NN},
    "homelab": {}, "homelab_reseau": {}, "homelab_dns": {"q": _texte(100), "bloquees": _B}, "homelab_agir": {"ref": _T, "sens": lambda v: v in ("on", "off")}, "homelab_activer": {"id": _T},
    "homelab_corriger": {"id": _T, "nom": _T, "type": _T, "zone": lambda v: v is None or _T(v), "retire": _B},
    "homelab_trafic": {}, "homelab_regles": {}, "homelab_pause": {"minutes": lambda v: _N(v) and v in (0, 5, 30)}, "homelab_domaine": {"domaine": _T, "autoriser": _B}, "homelab_maj": {"ids": _IDS}, "homelab_enregistrer": {"ids": _IDS},
    "homelab_courbes": {},
    "homelab_aide": {"quoi": lambda v: v in ("aide", "procedures", "procedure_ajouter", "procedure_retirer", "instantane"), "question": _texte(1000), "machine": _texte(60), "systeme": _texte(60),
                     "sorties": lambda v: isinstance(v, list) and len(v) <= 3 and all(isinstance(x, dict) and set(x) == {"commande", "texte"} and _texte(500)(x["commande"]) and _texte(8000)(x["texte"]) for x in v),
                     "fil": lambda v: isinstance(v, list) and len(v) <= 12 and all(isinstance(x, dict) and set(x) == {"de", "texte"} and x["de"] in ("moi", "igor") and _texte(2000)(x["texte"]) for x in v),
                     "nom": _texte(60), "etapes": lambda v: isinstance(v, list) and 1 <= len(v) <= 20 and all(_texte(500)(x) for x in v), "id": _T},
    "reglages": {}, "reglages_cles": {},
    "ouvrir_page": {"vers": lambda v: isinstance(v, str) and re.fullmatch(r"[a-z]{3,12}", v) is not None, "garder": lambda v: isinstance(v, bool)},
}


def demande_propre(texte, permises) -> dict | None:
    """La demande de la page, relue : un objet JSON, une commande PERMISE AU DOCUMENT, ses seuls arguments. Sinon None."""
    poids = len(texte.encode("utf-8", "replace")) if isinstance(texte, str) else None
    if poids is None or poids > max(LONGUES.values()) - 128:
        return None
    try:
        d = json.loads(texte)
    except (ValueError, RecursionError):
        return None
    commande = d.get("commande") if isinstance(d, dict) else None
    if not isinstance(commande, str) or commande not in permises + PARTOUT or commande not in FORMES or poids > LONGUES.get(commande, DEMANDE_MAX) - 128:
        return None
    formes, propre = FORMES[commande], {"commande": commande}
    for cle, valeur in d.items():
        if cle == "commande":
            continue
        forme = formes.get(cle) if isinstance(cle, str) else None
        if forme is None or not forme(valeur):
            return None
        propre[cle] = valeur
    return propre


def cadre_propre(texte):
    """Ce que dit la page de son cadre : {x, y, l, h, lat, lon}, des nombres dans leurs bornes. Sinon None (rien à montrer)."""
    if not isinstance(texte, str) or len(texte) > 400:
        return None
    try:
        d = json.loads(texte)
    except (ValueError, RecursionError):
        return None
    bornes = {"x": (0, COTE_MAX), "y": (0, COTE_MAX), "l": (COTE_MIN, COTE_MAX), "h": (COTE_MIN, COTE_MAX), "lat": (-85, 85), "lon": (-180, 180)}
    if not isinstance(d, dict) or set(d) != set(bornes):
        return None
    for cle, (mini, maxi) in bornes.items():
        v = d[cle]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not mini <= v <= maxi:
            return None
    return d


class Servi:
    """Le document AFFICHÉ, tel que l'hôte le sait : le dernier document (.html) qu'il a lui-même servi en réponse à
    une navigation du CADRE PRINCIPAL. Pas l'adresse de la page : `history.replaceState` la change sans rien demander.
    Pas non plus tout fichier servi : un document demandé comme image, par fetch ou dans un cadre n'est pas servi.

    Deux témoins, tous deux dans le processus de l'hôte (jamais dans le moteur de rendu) : le barrage voit passer la
    demande et sa sorte (`navigation`, pour un cadre principal seulement), le gestionnaire de fichiers la sert (`servi`)."""

    def __init__(self, documents):
        self._documents = frozenset("/" + d for d in documents) | {"/vide.html"}
        self._verrou = threading.Lock()
        self._annonce = None
        self._document = None

    def navigation(self, chemin) -> None:
        """Le barrage : le cadre principal demande ce chemin. Un chemin qui n'est pas un document n'annonce rien."""
        with self._verrou:
            self._annonce = chemin if isinstance(chemin, str) and chemin in self._documents else None

    def servi(self, chemin) -> bool:
        """Le gestionnaire de fichiers va servir ce chemin : est-ce permis ? Un document ne l'est que pour la navigation
        de cadre principal qui vient d'être annoncée (une fois) ; il devient alors le document affiché."""
        with self._verrou:
            if not isinstance(chemin, str) or not chemin.endswith(".html"):
                return True
            if chemin != self._annonce:
                return False
            self._annonce, self._document = None, chemin[1:]
            return True

    def document(self) -> str | None:
        with self._verrou:
            return self._document


class PontPages(Pont):
    def __init__(self, prise: str, commandes: dict, **kw):
        """`commandes` : document -> ses commandes (la table)."""
        super().__init__(prise, **kw)
        self._commandes = {d: tuple(c) for d, c in commandes.items()}
        self.geste = lambda: False      # vrai, une fois, si l'on vient de cliquer ou de taper dans la fenêtre (posé par l'hôte)
        self.age = lambda: None         # les secondes depuis ce geste, sans le prendre (posé par l'hôte)
        self._lectures = 0

    def demander(self, texte, document=None, flux=None) -> str:
        """De la page vers le service. `document` : celui que l'hôte a servi en dernier (jamais dit par la page).
        `flux(ligne)` reçoit les lignes intermédiaires, pour `fil_message` seulement."""
        permises = self._commandes.get(document) if isinstance(document, str) else None
        demande = demande_propre(texte, permises) if permises else None
        if demande is None:
            return REFUS
        if demande["commande"] in SUR_GESTE and self.geste() is not True:
            return SANS_GESTE           # une page ne rouvre pas seule le micro ni le choix d'un fichier
        if demande["commande"] == "homelab_aide" and demande.get("quoi") == "aide":
            age = self.age()
            if age is None or not 0 <= age <= QUESTION_GESTE_S:
                return '{"ok":false,"erreur":"geste"}'
        lecture = demande["commande"] == "lire"
        demande["page"] = document[:-len(".html")]
        demande.pop("garder", None)         # pour l'hôte seul (passage.py)
        ligne = (json.dumps(demande, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
        en_flux = flux if demande["commande"] == EN_FLUX else None
        delai, maxi = DELAIS.get(demande["commande"]), LONGUES.get(demande["commande"], DEMANDE_MAX)
        del demande
        if len(ligne) > maxi:
            return REFUS
        self._lectures += lecture
        try:
            return self._echanger_au_fil(ligne, en_flux, delai)
        finally:
            self._lectures -= lecture

    def taire(self) -> None:
        """La page s'en va : la voix qu'elle avait lancée s'arrête avec elle (son bouton d'arrêt n'est plus là)."""
        if self._lectures > 0:
            self._echanger_au_fil(b'{"commande":"taire","page":"fils"}\n', None)

    def carte(self):
        """Pour l'HÔTE seul (carte_lieu.py ; `FORMES` ne connaît pas cette commande, la page ne peut donc pas l'envoyer) : le
        jeton public et les repères de la carte, et à part l'adresse du site. None si le service refuse."""
        adresses = []
        r = json.loads(sans_adresse(self._echanger_au_fil(b'{"commande":"telephone_carte","page":"telephone"}\n', None), adresses.append))
        return (r, adresses[0] if adresses else "") if r.get("ok") is True and isinstance(r.get("token"), str) else None

    def _echanger_au_fil(self, ligne: bytes, flux, delai=None) -> str:
        """Comme `_echanger`, mais chaque ligne complète qui n'est pas la dernière va à `flux` dès qu'elle arrive.
        `delai` : pour les demandes qui attendent une personne (`DELAIS`)."""
        try:
            s = self._connecter()
            if delai:
                s.settimeout(delai)
        except OSError:
            return ABSENT
        derniere, reste, total = None, b"", 0
        try:
            s.sendall(ligne)
            while total <= REPONSE_MAX:
                morceau = s.recv(65536)
                if not morceau:
                    break
                total += len(morceau)
                reste += morceau
                *completes, reste = reste.split(b"\n")
                for l in completes:
                    if not l.strip():
                        continue
                    if derniere is not None and flux is not None:
                        self._au_flux(derniere, flux)
                    derniere = l
                if len(reste) > 4 * REPONSE_MAX // 4:
                    break
        except OSError:
            return ABSENT
        finally:
            try:
                s.close()
            except OSError:
                pass
        if reste.strip():
            if derniere is not None and flux is not None:
                self._au_flux(derniere, flux)
            derniere = reste
        if total > REPONSE_MAX or derniere is None:
            return ABSENT
        try:
            texte = derniere.decode("utf-8")
            if not isinstance(json.loads(texte), dict):
                return ABSENT
        except (ValueError, RecursionError):
            return ABSENT
        return texte

    @staticmethod
    def _au_flux(l: bytes, flux) -> None:
        if len(l) > LIGNE_FLUX_MAX:
            return
        try:
            texte = l.decode("utf-8")
            if isinstance(json.loads(texte), dict):
                flux(texte)
        except (ValueError, RecursionError):
            pass

"""Le pont des pages d'Igor en fenêtre (sans Qt : tout ici s'essaie seul). Trois gardes, dans l'ordre :

  1. LE DOCUMENT : une demande n'est relayée que si sa commande est dans la liste du document que l'hôte a servi en
     dernier (la table `pages.json`) ; l'hôte pose lui-même `page` dans la demande, et le SERVICE refait ce tri
     (igor_bureau/pages). Une page prise par une faille du moteur ne se sert pas des commandes d'une autre.
  2. LA FORME : pour chaque commande, une liste fermée d'arguments de forme simple (la validation fine est celle du service).
  3. L'ACCORD, hors de la page, pour deux gestes : supprimer un fil, tout effacer la mémoire. Le pont appelle alors
     `confirmer(commande)`, la fenêtre NATIVE de l'hôte (jamais du HTML : la page ne peut ni la remplir ni la cliquer).
     Pour un fil elle rend True, et le pont ajoute `accord` ; pour la mémoire elle rend le mot tapé, qui doit être
     « EFFACER », et le pont ajoute `mot`. Ni `accord` ni `mot` ne sont acceptés venant de la page. Refus, fermeture,
     pas de fenêtre : `annule`, et rien ne part. Une seule confirmation à la fois.

Le flux d'une réponse (les lignes intermédiaires de la prise) n'est relayé que pour `fil_message`.
Le pont ne garde rien, n'écrit rien : ni fichier, ni journal.
"""
import json
import threading

from .pont import ABSENT, DEMANDE_MAX, REFUS, REPONSE_MAX, Pont

ANNULE = '{"ok":false,"erreur":"annule"}'
OCCUPE = '{"ok":false,"erreur":"occupe"}'
MOT = "EFFACER"
LIGNE_FLUX_MAX = 64 * 1024
CONFIRMEES = {"fil_supprimer", "memoire_effacer_confirmer"}
EN_FLUX = "fil_message"


def _texte(maxi: int = 256):
    return lambda v: isinstance(v, str) and len(v) <= maxi


_T, _B = _texte(), lambda v: isinstance(v, bool)                                                  # noqa: E731
_N = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)                             # noqa: E731
_NN = lambda v: v is None or _N(v)                                                                 # noqa: E731
_L = lambda v: isinstance(v, list) and len(v) <= 20 and all(isinstance(x, (str, int)) and not isinstance(x, bool) for x in v)   # noqa: E731
_O = lambda v: isinstance(v, dict) and len(v) <= 4                                                 # noqa: E731
_ON = lambda v: v is None or _O(v)                                                                 # noqa: E731
_VRAI = lambda v: v is True                                                                        # noqa: E731
_EVENEMENT = {"titre": _texte(400), "debut": _T, "fin": _T, "lieu": _texte(400), "notes": _texte(4000)}

# commande -> {argument: forme}. Rien d'autre ne passe.
FORMES = {
    "fils": {"q": _T}, "fil": {"id": _T, "avant": _N}, "fil_nouveau": {"mode": lambda v: v == "code"}, "fil_message": {"id": _T, "texte": _texte(2000)},
    "fil_arreter": {"id": _T}, "fil_regler": {"id": _T, "titre": _T, "epingle": _B}, "fil_supprimer": {"id": _T},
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
    "telephone": {"position": _VRAI}, "sonner": {}, "silence": {}, "attente": {"active": _B},
    "couts": {"mois": _T}, "couts_tarifs": {}, "couts_alerte": {"eur": _NN},
    "reglages": {}, "reglages_cles": {},
}


def demande_propre(texte, permises) -> dict | None:
    """La demande de la page, relue : un objet JSON, une commande PERMISE AU DOCUMENT, ses seuls arguments. Sinon None."""
    if not isinstance(texte, str) or len(texte.encode("utf-8", "replace")) > DEMANDE_MAX - 128:
        return None
    try:
        d = json.loads(texte)
    except (ValueError, RecursionError):
        return None
    commande = d.get("commande") if isinstance(d, dict) else None
    if not isinstance(commande, str) or commande not in permises or commande not in FORMES:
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


class PontPages(Pont):
    def __init__(self, prise: str, commandes: dict, confirmer=None, **kw):
        """`commandes` : document -> ses commandes (la table). `confirmer(commande)` : la fenêtre native de l'hôte."""
        super().__init__(prise, **kw)
        self._commandes = {d: tuple(c) for d, c in commandes.items()}
        self._confirmer = confirmer
        self._une_question = threading.Lock()

    def _accord(self, demande: dict) -> str | None:
        """Pose la question hors de la page. Rend None si l'accord est donné (et complète la demande), sinon la réponse à rendre."""
        if self._confirmer is None:
            return ANNULE
        if not self._une_question.acquire(blocking=False):
            return OCCUPE
        try:
            reponse = self._confirmer(demande["commande"])
        except Exception:  # noqa: BLE001 - une fenêtre qui échoue vaut un refus
            reponse = None
        finally:
            self._une_question.release()
        if demande["commande"] == "memoire_effacer_confirmer":
            if not isinstance(reponse, str) or reponse != MOT:
                return ANNULE
            demande["mot"] = MOT
        else:
            if reponse is not True:
                return ANNULE
            demande["accord"] = True
        return None

    def demander(self, texte, document=None, flux=None) -> str:
        """De la page vers le service. `document` : celui que l'hôte a servi en dernier (jamais dit par la page).
        `flux(ligne)` reçoit les lignes intermédiaires, pour `fil_message` seulement."""
        permises = self._commandes.get(document) if isinstance(document, str) else None
        demande = demande_propre(texte, permises) if permises else None
        if demande is None:
            return REFUS
        if demande["commande"] in CONFIRMEES:
            refus = self._accord(demande)
            if refus is not None:
                return refus
        demande["page"] = document[:-len(".html")]
        ligne = (json.dumps(demande, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
        en_flux = flux if demande["commande"] == EN_FLUX else None
        del demande
        if len(ligne) > DEMANDE_MAX:
            return REFUS
        return self._echanger_au_fil(ligne, en_flux)

    def _echanger_au_fil(self, ligne: bytes, flux) -> str:
        """Comme `_echanger`, mais chaque ligne complète qui n'est pas la dernière va à `flux` dès qu'elle arrive."""
        try:
            s = self._connecter()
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

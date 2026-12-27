"""Ce que le site envoie au PC par la connexion permanente.

Liste FERMÉE : les ordres `verrouiller` et `concentration`, et les notifications. Tout autre ordre, tout autre
message, tout autre événement est ignoré. Rien de ce qui vient du réseau n'est exécuté ni passé à un interpréteur ;
il n'existe aucun ordre de déverrouillage ni de commande libre. Le journal ne reçoit jamais le texte d'une notification.
"""
import time
from collections import deque

from .client import Silence, SiteErreur

ORDRES = ("verrouiller", "concentration")
FRAIS_PASSE_MS = 120_000      # un ordre plus vieux est ignoré (le site ne le garde pas plus longtemps)
FRAIS_FUTUR_MS = 300_000
NOTE_PASSE_MS = 86_400_000    # une notification attend 24 h au plus
DEJA_VUS = 500
NOTES_PAR_MINUTE = 6          # le frein local : un site compromis ne couvre pas l'écran de notifications
NOTES_EN_ATTENTE = 50         # celles qui dépassent attendent leur tour (la fin d'une concentration en rend plusieurs)


def _nombre(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


class Ordres:
    def __init__(self, site, actions, concentration, log=None, horloge=time.monotonic):
        self._site = site
        self._actions = actions
        self._concentration = concentration     # (active, jusqua) -> None
        self._log = log or (lambda ligne: None)
        self._vus = deque(maxlen=DEJA_VUS)
        self._horloge = horloge
        self._montrees = deque(maxlen=NOTES_PAR_MINUTE)     # les heures des dernières notifications montrées
        self._attente = deque()                             # (titre, texte, heure du site) : pas encore montrées
        self._echec_dit_a = None                            # la dernière fois qu'un verrouillage manqué a été dit à l'écran

    def _frais(self, at, passe_ms: int) -> bool:
        if not _nombre(at):
            return False
        return -FRAIS_FUTUR_MS <= self._site.maintenant_ms() - at <= passe_ms

    def traiter(self, nom, data) -> None:
        """Un événement du flux. Ne lève jamais."""
        try:
            if nom not in ("ordre", "message") or not isinstance(data, dict):
                return
            identifiant = data.get("id") if isinstance(data.get("id"), str) and data.get("id") else None
            if identifiant is None or identifiant not in self._vus:
                (self._ordre if nom == "ordre" else self._message)(data)
            if identifiant is not None:
                self._vus.append(identifiant)
                # Accusé de tout ce qui est reçu, traité ou non : le site n'a pas à le rendre une seconde fois.
                try:
                    self._site.recu([identifiant])
                except (SiteErreur, Silence) as e:
                    self._log(f"ordres : accusé non envoyé ({type(e).__name__})")
        except Exception as e:  # noqa: BLE001 - un ordre de mauvaise forme ne fait jamais tomber le service
            self._log(f"ordres : erreur inattendue ({type(e).__name__})")

    def _ordre(self, data: dict) -> None:
        kind, valeur = data.get("kind"), data.get("value")
        if kind not in ORDRES or not self._frais(data.get("at"), FRAIS_PASSE_MS):
            self._log("ordres : un ordre ignoré")
            return
        if kind == "verrouiller":
            if valeur is not None:
                self._log("ordres : un ordre ignoré")
                return
            if self._actions.verrouiller():
                self._log("ordres : verrouillage demandé par le site, écran verrouillé")
            else:
                # La commande a échoué, ou personne n'y a répondu (hypridle arrêté) : l'écran n'est PAS verrouillé.
                # Le site le voit dans l'état suivant (« actif ») ; on le dit aussi à l'écran, une fois par minute au plus.
                self._log("ordres : le verrouillage demandé par le site n'a pas eu lieu")
                maintenant = self._horloge()
                if self._echec_dit_a is None or not 0 <= maintenant - self._echec_dit_a < 60:
                    self._echec_dit_a = maintenant
                    self._actions.notifier("Igor", "Le verrouillage demandé n'a pas pu se faire. Verrouillez à la main : Super + L.")
        else:
            if (not isinstance(valeur, dict) or set(valeur) != {"active", "jusqua"} or not isinstance(valeur["active"], bool)
                    or not (valeur["jusqua"] is None or _nombre(valeur["jusqua"]))):
                self._log("ordres : un ordre ignoré")
                return
            self._concentration(valeur["active"], valeur["jusqua"])
            self._log("ordres : concentration " + ("commencée" if valeur["active"] else "finie"))

    def _message(self, data: dict) -> None:
        titre, texte = data.get("title"), data.get("text")
        if (data.get("kind") != "notification" or not isinstance(titre, str) or not isinstance(texte, str) or not texte.strip()
                or not self._frais(data.get("at"), NOTE_PASSE_MS)):
            self._log("ordres : un message ignoré")
            return
        if len(self._attente) >= NOTES_EN_ATTENTE:
            self._attente.popleft()
            self._log("ordres : trop de notifications en attente, la plus ancienne est abandonnée")
        self._attente.append((titre, texte, data.get("at")))
        self.tic()

    def _place(self) -> bool:
        maintenant = self._horloge()
        return len(self._montrees) < NOTES_PAR_MINUTE or maintenant - self._montrees[0] >= 60 or maintenant < self._montrees[0]

    def tic(self) -> None:
        """Montre les notifications en attente, 6 par minute au plus, dans l'ordre ; appelé aussi par le service."""
        while self._attente and self._place():
            titre, texte, at = self._attente.popleft()
            if not self._frais(at, NOTE_PASSE_MS):
                continue
            self._montrees.append(self._horloge())
            self._log("ordres : une notification montrée" if self._actions.notifier(titre, texte) else "ordres : une notification n'a pas pu être montrée")

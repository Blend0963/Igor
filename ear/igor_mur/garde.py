"""Le chien de garde du kiosque : relance le navigateur quand la page du mur reste muette.

Parfois le navigateur du mur reste sur « Reconnexion… » (la page du site sans session, ou la page locale)
et rien ne se passe : seul Alt+F4 le débloquait (kiosque.sh relance alors le navigateur avec un lien neuf).
Le signal : le site dit depuis combien de temps la page du kiosque n'a rien demandé avec un cookie valable
(`POST /site/app/mur/api/vivant`, signé, `muette_ms`). Une page vivante relit l'état toutes les 2 s ; une page
bloquée se tait. Au-delà de 60 s, l'agent demande au service d'écran (session de l'utilisateur `mur`) de fermer
le navigateur du kiosque ; kiosque.sh le relance proprement. Une relance au plus toutes les 2 min, puis 5 min,
puis toutes les 10 min tant que la page reste muette ; une page revenue remet l'échelle à zéro. Le site
injoignable : rien (kiosque.sh montre déjà la page locale et réessaie seul ; relancer n'y changerait rien).
"""
import time

MUETTE_S = 60
DELAIS_S = (120, 300, 600)   # entre deux relances : 2 min, puis 5, puis 10 min
RELEVE_S = 15


class ChienDeGarde:
    def __init__(self, horloge=time.monotonic):
        self._horloge = horloge
        self._jamais_vue = None   # la page jamais vue par le site : depuis quand (horloge d'ici)
        self._derniere = None     # l'heure de la dernière relance
        self._rang = 0            # le nombre de relances depuis que la page s'est tue

    def observer(self, muette_ms):
        """Un relevé du site (`muette_ms` : nombre ou None). Rend la cause d'une relance à faire maintenant, ou None."""
        maintenant = self._horloge()
        if isinstance(muette_ms, bool) or not (muette_ms is None or isinstance(muette_ms, (int, float))):
            return None
        if muette_ms is not None and muette_ms < MUETTE_S * 1000:
            self._jamais_vue, self._rang = None, 0
            return None
        if muette_ms is None:
            if self._jamais_vue is None:
                self._jamais_vue = maintenant
            if maintenant - self._jamais_vue < MUETTE_S:
                return None
            cause = f"aucune demande de la page depuis {int(maintenant - self._jamais_vue)} s (jamais vue par le site)"
        else:
            cause = f"aucune demande de la page depuis {int(muette_ms // 1000)} s"
        if self._derniere is not None:
            attente = DELAIS_S[min(max(self._rang - 1, 0), len(DELAIS_S) - 1)]
            if maintenant - self._derniere < attente:
                return None
        self._derniere = maintenant
        self._rang += 1
        self._jamais_vue = None if muette_ms is None else self._jamais_vue
        return f"{cause}, relance n° {self._rang}"

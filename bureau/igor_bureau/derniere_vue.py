"""La dernière vue de la maison (états et plan), gardée EN MÉMOIRE seulement.

Décision du propriétaire (27 déc. 2026) : rien de la maison n'est écrit sur le disque du portable, pas même dans le
dossier d'exécution. La dernière vue vit dans le processus du service : elle survit à la veille, pas à un redémarrage
du service ni du portable. Elle sert, sans tunnel, à montrer la maison estompée ; rien ne se commande d'après elle.
Elle est oubliée dès que le site dit ce PC refusé (désappairé) ou sans le droit.
"""
import threading


class DerniereVue:
    def __init__(self):
        self._verrou = threading.Lock()
        self._vue = None            # (vue, heure du site en ms)
        self._plan = None           # (plan, rev)

    def garder_vue(self, vue: dict, a_ms: int) -> None:
        with self._verrou:
            self._vue = (vue, a_ms)

    def garder_plan(self, plan, rev) -> None:
        with self._verrou:
            self._plan = (plan, rev)

    def vue(self):
        """`(vue, a)` ou `(None, None)`."""
        with self._verrou:
            return self._vue or (None, None)

    def plan(self):
        """`(plan, rev)` ou `(None, None)`."""
        with self._verrou:
            return self._plan or (None, None)

    def oublier(self) -> None:
        with self._verrou:
            self._vue = self._plan = None

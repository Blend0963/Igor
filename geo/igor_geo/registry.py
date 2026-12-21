"""La table des adresses et des services d'igor-geo.

Chaque partie (fonds de carte, lieux, itinéraires…) déclare ses adresses avec
`@REGISTRY.route(méthode, chemin, level=…)` et ses services avec
`@REGISTRY.call(nom, schéma, level=…)`. Les niveaux, du plus faible au plus fort :
« carte » (voir la carte, chercher, aller), « tout » (souvenirs, voiture garée,
trajets, réglages de la carte), « site » (ce que seul le site envoie).
Le site donne le niveau du rôle dans l'en-tête X-Igor-Geo-Level."""
from __future__ import annotations

import contextvars
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

LEVELS = {"carte": 1, "tout": 2, "site": 3}
# Le niveau de la requête en cours, posé par la garde d'entrée : ce qu'un service
# sait de la maison (la voiture…) en dépend, pas seulement l'accès à l'adresse.
CURRENT_LEVEL: contextvars.ContextVar[str] = contextvars.ContextVar("igor_geo_level", default="carte")
# Le préfixe que le site indique (X-Igor-Geo-Base), posé par la garde d'entrée : une adresse
# complète (« https://<site>/site/geo/ ») donne l'adresse du site, que Mapbox attend en Referer
# d'un jeton public restreint à cette adresse.
CURRENT_BASE: contextvars.ContextVar[str] = contextvars.ContextVar("igor_geo_base", default="")
# Qui demande (X-Igor-Geo-Who, « device:<id>|<rôle> »), posé par la garde d'entrée : pour les quotas par appareil.
CURRENT_WHO: contextvars.ContextVar[str] = contextvars.ContextVar("igor_geo_who", default="")


def level_at_least(needed: str) -> bool:
    return LEVELS.get(CURRENT_LEVEL.get(), 0) >= LEVELS[needed]


@dataclass
class Route:
    method: str
    path: str
    level: str
    handler: Callable[..., Awaitable[Any]]


@dataclass
class Call:
    name: str
    schema: Any
    level: str
    handler: Callable[..., Awaitable[Any]]


@dataclass
class Registry:
    routes: list[Route] = field(default_factory=list)
    calls: dict[str, Call] = field(default_factory=dict)
    loops: list[Callable[..., Awaitable[None]]] = field(default_factory=list)

    def route(self, method: str, path: str, level: str = "carte"):
        if level not in LEVELS:
            raise ValueError(f"niveau inconnu : {level}")
        if not path.startswith("/geo/"):
            raise ValueError(f"une adresse d'igor-geo commence par /geo/ : {path}")

        def deco(fn):
            self.routes.append(Route(method.upper(), path, level, fn))
            return fn
        return deco

    def call(self, name: str, schema: Any, level: str = "carte"):
        if level not in LEVELS:
            raise ValueError(f"niveau inconnu : {level}")
        if name in self.calls:
            raise ValueError(f"service déclaré deux fois : {name}")

        def deco(fn):
            self.calls[name] = Call(name, schema, level, fn)
            return fn
        return deco

    def loop(self, fn):
        """Une boucle de fond, lancée au démarrage (fn(geo))."""
        self.loops.append(fn)
        return fn


REGISTRY = Registry()

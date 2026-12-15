"""Les options de l'intégration que plus rien ne lit (tri du lot 2, 15 décembre 2026).

Elles ont quitté le formulaire des options ; au chargement de l'entrée, leurs
valeurs encore enregistrées (dont les clés) sont effacées, une fois, des
options comme des données de l'entrée. Rien d'autre n'est touché.

- `tavily_key` : Tavily est retiré du cœur et d'igor-geo (la recherche passe
  par Mistral, puis SearXNG) ; l'intégration ne s'en servait plus que pour la
  vignette d'un lieu sur la carte de Home Assistant, qui s'en passe.
"""

from __future__ import annotations

from typing import Any

OPTIONS_RETIREES: tuple[str, ...] = ("tavily_key",)


def effacer_options_retirees(hass: Any, entry: Any) -> bool:
    """Efface de `entry` les options retirées ; vrai s'il a fallu écrire."""
    options = dict(entry.options or {})
    data = dict(entry.data or {})
    if not any(k in options or k in data for k in OPTIONS_RETIREES):
        return False
    for k in OPTIONS_RETIREES:
        options.pop(k, None)
        data.pop(k, None)
    hass.config_entries.async_update_entry(entry, data=data, options=options)
    return True

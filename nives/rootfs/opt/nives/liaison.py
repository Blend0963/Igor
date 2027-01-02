"""La liaison avec Igor, vue de Home Assistant (sans Home Assistant : testable seul).

binary_sensor.igor_liaison : « connecté » quand le cœur d'Igor répond à /api/ping (public, sans jeton), demandé toutes
les 30 s. Le tableau « Dépannage » (cartes d'origine de Home Assistant) s'en sert : il doit dire la vérité même quand
Igor est arrêté, donc l'entité reste disponible et dit « déconnecté ».
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any

_VERSION = re.compile(r"^\d{1,3}\.\d{1,3}\.\d{1,4}$")


class Liaison:
    """Ce qu'on sait du cœur : répond-il, sa version, et quand il a répondu pour la dernière fois."""

    def __init__(self) -> None:
        self.connecte: bool | None = None
        self.version: str | None = None
        self.dernier: datetime | None = None

    def note(self, reponse: Any, quand: datetime) -> None:
        """Une réponse de /api/ping, ou None quand il n'y en a pas eu."""
        if not isinstance(reponse, dict) or reponse.get("status") != "ok":
            self.connecte = False
            return
        self.connecte = True
        self.dernier = quand
        version = reponse.get("version")
        self.version = version if isinstance(version, str) and _VERSION.match(version) else None

    def attributs(self) -> dict[str, Any]:
        return {"version": self.version, "dernier_echange": self.dernier.isoformat() if self.dernier else None}

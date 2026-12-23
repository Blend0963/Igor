"""Les ordres du cœur à l'oreille (lot « la maison qui écoute », 21 décembre 2026).

Ils arrivent par le canal de la discussion (discussion_coeur.py), en attente longue :
- `{"type":"arreter"}` : Igor se tait (la lecture est tuée), l'écoute en cours est abandonnée, la fenêtre de relance
  et le mode discussion se ferment ;
- `{"type":"sourdine","active":true|false}` : le micro se ferme à la source, puis se rouvre ; rien ne part en sourdine ;
- `{"type":"invite","actif":true|false}` : en mode invité, plus aucune phrase sans le nom ;
- `{"type":"ecouter","actif":true|false}` : « Demander à Igor » touché sur le mur, la phrase qui suit est pour Igor,
  sans le nom ; faux, on y renonce. Sans effet en sourdine ou en mode invité.

Un ordre peut porter un `id` (entier) : il n'est alors appliqué qu'une fois. Un ordre mal formé est ignoré.
"""
from __future__ import annotations

import logging
from collections import deque
from typing import Callable

log = logging.getLogger("igor-ear")


def _booleen(o: dict, cle: str) -> bool:
    return isinstance(o.get(cle), bool)


def _valide(o) -> bool:
    if not isinstance(o, dict):
        return False
    if "id" in o and (not isinstance(o["id"], int) or isinstance(o["id"], bool)):
        return False
    t = o.get("type")
    return t == "arreter" or (t == "sourdine" and _booleen(o, "active")) or (t in ("invite", "ecouter") and _booleen(o, "actif"))


class Ordres:
    def __init__(self, arreter: Callable[[], None], sourdine: Callable[[bool], None] | None = None,
                 invite: Callable[[bool], None] | None = None, ecouter: Callable[[bool], None] | None = None) -> None:
        self._arreter, self._sourdine, self._invite, self._ecouter = arreter, sourdine, invite, ecouter
        self.muet = False
        self.invite = False
        self._vus: deque[int] = deque(maxlen=64)

    def appliquer(self, ordre) -> bool:
        """Applique un ordre ; rend False s'il est mal formé (rien n'est fait)."""
        if not _valide(ordre):
            log.info("Order from the core ignored (malformed): %r", str(ordre)[:120])
            return False
        if "id" in ordre:
            if ordre["id"] in self._vus:
                return True
            self._vus.append(ordre["id"])
        t = ordre["type"]
        try:
            if t == "arreter":
                log.info("Order from the core: stop (voice cut, listening dropped)")
                self._arreter()
            elif t == "sourdine":
                self.muet = ordre["active"]
                log.info("Order from the core: microphone %s", "closed (muted)" if self.muet else "open again")
                if self._sourdine is not None:
                    self._sourdine(self.muet)
            elif t == "ecouter":
                if ordre["actif"] and (self.muet or self.invite):
                    log.info("Order from the core: listen, ignored (%s)", "muted" if self.muet else "guest mode")
                elif self._ecouter is not None:
                    log.info("Order from the core: %s", "listen now (the wall's button)" if ordre["actif"] else "no longer listen")
                    self._ecouter(ordre["actif"])
            else:
                self.invite = ordre["actif"]
                log.info("Order from the core: guest mode %s", "on (the name is needed)" if self.invite else "off")
                if self._invite is not None:
                    self._invite(self.invite)
        except Exception as err:  # noqa: BLE001 - un ordre raté ne casse pas le canal
            log.warning("Order %s could not be applied: %s", t, err)
        return True

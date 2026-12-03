"""Les clés des services, saisies dans « Réglages d'Igor » (site, téléphone) et relayées par le site.

Niveau « site » seulement : le site seul les envoie, après avoir vérifié le droit de la personne
ou de l'appareil. Les clés sont écrites, jamais relues : on ne rend que « réglée » ou non.
Ni la valeur, ni un morceau, ni sa longueur ne vont dans une réponse ou dans le journal."""
from __future__ import annotations

import json
import logging

from aiohttp import web

from ..core import KeyRefused
from ..registry import REGISTRY

_LOGGER = logging.getLogger("igor_geo")
KEYS_MAX_BODY = 2048


def _refused(message: str, status: int = 400) -> web.Response:
    return web.json_response({"ok": False, "error": message}, status=status)


@REGISTRY.route("GET", "/geo/internal/keys", level="site")
async def keys(geo, request):
    return web.json_response({"ok": True, "keys": geo.keys_state()})


@REGISTRY.route("POST", "/geo/internal/keys", level="site")
async def set_key(geo, request):
    if (request.content_length or 0) > KEYS_MAX_BODY:
        return _refused("requête trop grosse", 413)
    raw = await request.content.read(KEYS_MAX_BODY + 1)
    if len(raw) > KEYS_MAX_BODY:
        return _refused("requête trop grosse", 413)
    try:
        body = json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return _refused("requête illisible")
    if not isinstance(body, dict) or set(body) != {"name", "value"} or not isinstance(body["name"], str):
        return _refused("requête refusée")
    name, value = body["name"], body["value"]
    if value is not None and not isinstance(value, str):
        return _refused("la valeur doit être un texte")
    try:
        now_set = geo.write_key(name, value)
    except KeyRefused as e:
        return _refused(str(e))
    except OSError:
        _LOGGER.error("clé %s : geo.env n'a pas pu être écrit", name)
        return _refused("la clé n'a pas pu être enregistrée", 500)
    who = request.headers.get("X-Igor-Geo-Who", "")[:200] or "?"
    _LOGGER.info("clé %s %s (%s)", name, "remplacée" if now_set else "effacée", who)
    return web.json_response({"ok": True, "name": name, "set": now_set})

"""« C'est quoi cette chanson ? », côté Home Assistant.

L'oreille EAR enregistre un extrait (WAV, 16 kHz mono) et l'envoie ici avec le jeton de Home
Assistant qu'elle a déjà ; la vue le relaie au cœur d'Igor (POST /api/musique, jeton de
l'appairage), seul à tenir les clés d'ACRCloud. Aucun nouveau secret dans EAR ni ici.

  POST /api/nives/musique   (requires_auth ; le verrou de la maison comme /api/nives/phrase)
  corps    {"v": 1, "format": "m4a" | "wav", "audio": <base64 strict, 8 000 à 600 000 octets décodés>}
  réponse  {"ok": true, "phrase"} | {"ok": false, "erreur": <liste fermée>, "phrase"}

Les parties pures (le corps, la réponse, le verrou, le relais) se testent sans Home Assistant ;
la vue n'importe Home Assistant qu'à son enregistrement. Le journal ne dit jamais le titre.
"""

from __future__ import annotations

import base64
import binascii
import re
from typing import Any, Awaitable, Callable

try:
    from .const import API_MUSIQUE_ENDPOINT
except ImportError:  # chargé seul, par les essais
    API_MUSIQUE_ENDPOINT = "/api/musique"
AUDIO_MIN = 8_000
AUDIO_MAX = 600_000
BASE64_MAX = (AUDIO_MAX + 2) // 3 * 4
FORMATS = ("m4a", "wav")
RELAIS_DELAI = 20
PHRASE_MAX = 400
_BASE64 = re.compile(r"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$")

# La liste fermée du contrat, chacune avec sa phrase et son statut HTTP.
PHRASES = {
    "inconnue": "Je ne reconnais pas cette musique.",
    "invalide": "Je n'ai pas pu lire l'enregistrement.",
    "refuse": "Cet appareil ne peut pas le demander.",
    "limite": "J'ai assez écouté pour aujourd'hui.",
    "indisponible": "Le service de reconnaissance ne répond pas.",
    "non_reglee": "La reconnaissance musicale n'est pas réglée.",
}
STATUTS = {"inconnue": 200, "invalide": 400, "refuse": 403, "limite": 429, "indisponible": 502, "non_reglee": 503}
_PAR_STATUT = {400: "invalide", 403: "refuse", 429: "limite", 503: "non_reglee"}
_CONTROLE = re.compile(r"[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]")


def erreur(nom: str) -> tuple[dict, int]:
    return {"ok": False, "erreur": nom, "phrase": PHRASES[nom]}, STATUTS[nom]


def musique_body(body: Any) -> dict | None:
    """Le corps lu à la lettre du contrat (aucune autre clé) ; None s'il n'y est pas."""
    if not isinstance(body, dict) or set(body) != {"v", "format", "audio"}:
        return None
    v, fmt, audio = body["v"], body["format"], body["audio"]
    if type(v) is not int or v != 1 or fmt not in FORMATS or not isinstance(audio, str):
        return None
    if not audio or len(audio) > BASE64_MAX or not _BASE64.match(audio):
        return None
    try:
        brut = base64.b64decode(audio, validate=True)
    except (binascii.Error, ValueError):
        return None
    if not AUDIO_MIN <= len(brut) <= AUDIO_MAX:
        return None
    return {"v": 1, "format": fmt, "audio": audio}


def _phrase(texte: Any) -> str:
    if not isinstance(texte, str):
        return ""
    return " ".join(_CONTROLE.sub(" ", texte).split())[:PHRASE_MAX]


def musique_answer(status: int, answer: Any) -> tuple[dict, int]:
    """La réponse du cœur, ramenée au contrat : jamais autre chose que ok/phrase ou ok/erreur/phrase."""
    if isinstance(answer, dict) and answer.get("ok") is True and status == 200:
        phrase = _phrase(answer.get("phrase"))
        if phrase:
            return {"ok": True, "phrase": phrase}, 200
        return erreur("indisponible")
    nom = answer.get("erreur") if isinstance(answer, dict) else None
    if nom not in PHRASES:
        nom = _PAR_STATUT.get(status, "indisponible")
    said, code = erreur(nom)
    phrase = _phrase(answer.get("phrase")) if isinstance(answer, dict) and answer.get("erreur") == nom else ""
    if phrase:
        said["phrase"] = phrase
    return said, code


async def verrou_refuse(locked: bool, user_id: str | None, allowed: Callable[[str | None], Awaitable[bool]]) -> bool:
    """La maison verrouillée ne répond qu'aux personnes permises (comme /api/nives/phrase)."""
    return locked and not await allowed(user_id)


async def relaie(session: Any, api_url: str, token: str | None, body: dict, user_id: str | None,
                 report: Callable[[int], None] | None) -> tuple[dict, int]:
    """POST {api_url}/api/musique, Bearer, 20 s ; `user` ne sert qu'au quota du cœur."""
    import aiohttp

    payload = {**body, **({"user": user_id} if user_id else {})}
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    try:
        async with session.post(f"{api_url}{API_MUSIQUE_ENDPOINT}", json=payload, headers=headers,
                                timeout=aiohttp.ClientTimeout(total=RELAIS_DELAI)) as r:
            status = r.status
            if report:
                report(status)
            try:
                answer = await r.json(content_type=None)
            except ValueError:
                answer = None
    except (aiohttp.ClientError, TimeoutError):
        return erreur("indisponible")
    return musique_answer(status, answer)


def async_register(hass: Any) -> None:
    """La vue /api/nives/musique (Home Assistant importé ici seulement)."""
    from aiohttp import web
    from homeassistant.components.http import HomeAssistantView
    from homeassistant.helpers.aiohttp_client import async_get_clientsession

    from .const import CONF_KEY_ENTITY, DOMAIN
    from .link import report_status
    from .security import is_locked, settings, user_allowed

    # Une seule fois par démarrage : un rechargement de l'entrée ne la réenregistre pas.
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("musique_view"):
        return
    store["musique_view"] = True

    class MusiqueView(HomeAssistantView):
        url = "/api/nives/musique"
        name = "api:nives:musique"
        requires_auth = True

        async def post(self, request: web.Request) -> web.Response:
            try:
                body = musique_body(await request.json())
            except ValueError:
                body = None
            if body is None:
                said, code = erreur("invalide")
                return self.json(said, status_code=code)
            user = request.get("hass_user")
            user_id = user.id if user else None
            sec = settings(hass)
            locked = is_locked(hass, sec.get(CONF_KEY_ENTITY))
            if await verrou_refuse(locked, user_id, lambda u: user_allowed(hass, u, sec.get("allowed_users") or [])):
                said, code = erreur("refuse")
                return self.json(said, status_code=code)
            entry = next((e for e in hass.config_entries.async_entries(DOMAIN) if getattr(e, "runtime_data", None) is not None), None)
            if entry is None:
                said, code = erreur("indisponible")
                return self.json(said, status_code=code)
            data = entry.runtime_data
            said, code = await relaie(async_get_clientsession(hass), data.api_url, data.api_token, body, user_id,
                                      lambda s: report_status(hass, s))
            return self.json(said, status_code=code)

    hass.http.register_view(MusiqueView())

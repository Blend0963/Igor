"""The link between Home Assistant and Igor's core (contract K1).

Home Assistant no longer shares a disk with Igor: the core runs on its own
machine. The integration gets a token of its own by pairing: the owner asks
Igor's site for a one-time code (« XXXX-XXXX », ten minutes), types it here,
and the integration trades it for a token (`POST /api/ha/pair`), then checks
the token (`GET /api/auth/check`). The token is kept in the config entry and
nowhere else; it is never logged.

When the core stops recognising the token (a new pairing elsewhere, the core
reinstalled), every call answers 401: a repair issue then tells the user to
pair again, and Assist says so in one clear sentence instead of « Igor is
unreachable ».

No Home Assistant import at module level: the tests load this file alone.
"""

from __future__ import annotations

import logging
import re
from typing import Any

import aiohttp

from .const import API_AUTH_CHECK_ENDPOINT, API_PAIR_ENDPOINT, CONF_API_TOKEN, DOMAIN

_LOGGER = logging.getLogger(__name__)

# The repair issue raised on a 401 from the core.
ISSUE_ID = "pairing_needed"

# The core's code alphabet (no 0/O, 1/I/L): 8 characters, shown as XXXX-XXXX.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_RE = re.compile(f"^[{CODE_ALPHABET}]{{8}}$")

PAIR_TIMEOUT = 15  # seconds


class PairingError(Exception):
    """Pairing failed; `reason` is the form's error key, `field` where to show it."""

    def __init__(self, reason: str, field: str = "base") -> None:
        super().__init__(reason)
        self.reason = reason
        self.field = field


def normalize_url(url: Any) -> str:
    """The core's address without its trailing slash; http(s) only."""
    text = str(url or "").strip().rstrip("/")
    if not re.match(r"^https?://[^/\s]+", text):
        raise PairingError("invalid_url", "api_url")
    return text


def is_plain_http(url: Any) -> bool:
    """The core's address is plain http:// (not encrypted)."""
    return str(url or "").strip().lower().startswith("http://")


def warn_if_plain_http(url: Any) -> None:
    """A clear warning in Home Assistant's log for a plain http:// address. Not a
    refusal: the core usually sits on an isolated network (VLAN) next to Home
    Assistant; but the token and the conversations then travel unencrypted."""
    if is_plain_http(url):
        _LOGGER.warning(
            "Igor: the core's address is http:// (not encrypted): the token and the "
            "conversations travel in clear text. Keep the core and Home Assistant on an "
            "isolated network, or use https://."
        )


def normalize_code(code: Any) -> str:
    """« abcd ef23 » → « ABCD-EF23 »; anything else is refused before it is sent
    (a mistyped code would count among the core's five allowed errors)."""
    bare = re.sub(r"[\s\-]", "", str(code or "")).upper()
    if not _CODE_RE.match(bare):
        raise PairingError("invalid_code", "code")
    return f"{bare[:4]}-{bare[4:]}"


def entry_token(data: dict) -> str | None:
    """The token the entry holds: the only source (no file from the add-on)."""
    return str(data.get(CONF_API_TOKEN) or "").strip() or None


async def async_pair(session: aiohttp.ClientSession, api_url: str, code: str) -> str:
    """Trade a pairing code for Home Assistant's token, then check the token.

    Raises PairingError with the form's error key. The code and the token are
    never logged.
    """
    url = normalize_url(api_url)
    code = normalize_code(code)
    warn_if_plain_http(url)
    timeout = aiohttp.ClientTimeout(total=PAIR_TIMEOUT)
    try:
        async with session.post(f"{url}{API_PAIR_ENDPOINT}", json={"code": code}, timeout=timeout) as response:
            if response.status == 403:
                raise PairingError("invalid_code", "code")
            if response.status == 429:
                raise PairingError("too_many_tries")
            if response.status != 200:
                _LOGGER.warning("Igor: pairing answered HTTP %s", response.status)
                raise PairingError("cannot_connect")
            body = await response.json(content_type=None)
        token = str((body or {}).get("token") or "").strip() if isinstance(body, dict) else ""
        if not re.fullmatch(r"[0-9a-fA-F]{32,128}", token):
            _LOGGER.warning("Igor: pairing answered without a usable token")
            raise PairingError("unknown")
        async with session.get(
            f"{url}{API_AUTH_CHECK_ENDPOINT}",
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout,
        ) as response:
            if response.status in (401, 403):
                raise PairingError("invalid_auth")
            if response.status != 200:
                raise PairingError("cannot_connect")
    except (aiohttp.ClientError, TimeoutError, ValueError) as err:
        _LOGGER.warning("Igor: could not reach the core to pair: %s", type(err).__name__)
        raise PairingError("cannot_connect") from err
    return token


def report_status(hass: Any, status: int) -> None:
    """What the core's answer says about the link: 401 raises the repair
    issue « pair again », a success clears it. Other answers say nothing
    about the token and change nothing."""
    from homeassistant.helpers import issue_registry as ir

    if status == 401:
        _LOGGER.warning("Igor does not recognise Home Assistant any more (HTTP 401): pair again")
        ir.async_create_issue(
            hass,
            DOMAIN,
            ISSUE_ID,
            is_fixable=False,
            severity=ir.IssueSeverity.ERROR,
            translation_key=ISSUE_ID,
        )
    elif 200 <= status < 300:
        ir.async_delete_issue(hass, DOMAIN, ISSUE_ID)


def error_speech(status: int, language: str | None, body: str = "") -> str | None:
    """The sentence Assist says for an answer of the core that has a clear
    cause, or None for the generic error. `body` is the answer's text (a 503
    means « no owner » only when the core says so)."""
    fr = (language or "").lower().startswith("fr")
    if status == 401:
        if fr:
            return (
                "Igor ne reconnaît pas Home Assistant : refaites l'appairage "
                "(Paramètres, Appareils et services, Igor, Reconfigurer)."
            )
        return "Igor does not recognise Home Assistant: pair it again (Settings, Devices & services, Igor, Reconfigure)."
    if status == 503 and "propriétaire" in (body or ""):
        if fr:
            return "Le propriétaire d'Igor n'est pas réglé : réglez-le dans les Réglages d'Igor, sur son site."
        return "Igor's owner is not set: set it in Igor's settings, on its site."
    return None

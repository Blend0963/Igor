"""The key station: the house's key, read by its own small machine.

A machine apart (the « borne ») holds the FIDO2 key's reader. It checks the
key itself (a fresh challenge signed by the key, verified with the public key
kept at enrolment) and tells Home Assistant what it sees, straight to this
integration: no MQTT, no broker in between.

- Each message is a small JSON body, `{"seq": 42, "present": true}`, signed
  with a secret both sides hold (HMAC-SHA256, in the X-Igor-Signature header).
  The secret is typed in Igor's options; it is never sent, shown or logged.
- `seq` only ever grows: a message caught on the wire and sent again is
  refused. The last number seen is kept across restarts.
- `ts` (optional at first: the station's clock, in seconds) is signed with the
  rest. A message more than MAX_AGE seconds old or ahead is refused: one held
  back on the network cannot be played later to say « the key is there ». Once
  a station has sent `ts`, a message without it is refused for good.
- The station speaks every few seconds. Silent for SILENT_AFTER seconds, the
  sensor is « unavailable »: a station that is down, unplugged or cut off
  never reads as « the key is there ». A failure never unlocks.

binary_sensor.igor_cle is the result: on while the key is there and checked,
off once it is taken out, unavailable while the station is silent. The event
`igor_cle` tells inserted / removed / refused / silent.

The first part of this file is plain Python (no Home Assistant import), so
the rules above are tested on their own (tests/test_keystation.py).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time

SIGNATURE_HEADER = "X-Igor-Signature"
URL = "/api/nives/key"
EVENT = "igor_cle"
SILENT_AFTER = 90  # seconds without a word: unavailable
MAX_AGE = 120  # seconds between the station's clock and ours, at most
MAX_BODY = 512  # bytes: a message is a few dozen
MIN_SECRET = 24  # characters
ENTITY_ID = "binary_sensor.igor_cle"
UNIQUE_ID = "igor_cle"
STORE_KEY = "nives.keystation"


class Refused(Exception):
    """A message that is not taken; the text says why (never the secret)."""


def sign(secret: str, body: bytes) -> str:
    """The signature the station puts in the header: hex HMAC-SHA256."""
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def verify(secret: str, body: bytes, signature: str | None, last_seq: int,
           now: float | None = None, ts_required: bool = False) -> dict:
    """Check one message: signed with the secret, well formed, newer than the
    last one taken, and fresh when it carries its time (always, once
    `ts_required`). Returns {"seq", "present"} (plus "ts" when given); raises
    Refused otherwise."""
    if not secret:
        raise Refused("no secret set")
    if len(body) > MAX_BODY:
        raise Refused("message too long")
    if not signature or not hmac.compare_digest(sign(secret, body), str(signature).strip().lower()):
        raise Refused("bad signature")
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise Refused("not JSON") from None
    if not isinstance(data, dict):
        raise Refused("not an object")
    seq, present = data.get("seq"), data.get("present")
    if isinstance(seq, bool) or not isinstance(seq, int) or seq < 1:
        raise Refused("no sequence number")
    if not isinstance(present, bool):
        raise Refused("no presence")
    if seq <= last_seq:
        raise Refused("replayed or out of order")
    ts = data.get("ts")
    if ts is None:
        if ts_required:
            raise Refused("no time")
        return {"seq": seq, "present": present}
    if isinstance(ts, bool) or not isinstance(ts, (int, float)):
        raise Refused("bad time")
    if abs((time.time() if now is None else now) - ts) > MAX_AGE:
        raise Refused("too old, or the station's clock is off")
    return {"seq": seq, "present": present, "ts": ts}


class Station:
    """What is known of the key, from the messages taken so far."""

    def __init__(self, last_seq: int = 0) -> None:
        self.last_seq = int(last_seq or 0)
        self.present = False
        self.seen_at: float | None = None  # time.monotonic() of the last message taken
        self.silent_told = True  # nothing was heard yet: no « silent » event to fire

    def take(self, message: dict, now: float | None = None) -> str | None:
        """A verified message. Returns « inserted » / « removed » when the key
        changed, else None (a heartbeat)."""
        now = time.monotonic() if now is None else now
        was = self.is_on(now)
        self.last_seq = message["seq"]
        self.present = bool(message["present"])
        self.seen_at = now
        self.silent_told = False
        if self.present and not was:
            return "inserted"
        if was and not self.present:
            return "removed"
        return None

    def available(self, now: float | None = None) -> bool:
        now = time.monotonic() if now is None else now
        return self.seen_at is not None and now - self.seen_at < SILENT_AFTER

    def is_on(self, now: float | None = None) -> bool:
        """On only while the station says so and still speaks."""
        return self.present and self.available(now)

    def went_silent(self, now: float | None = None) -> bool:
        """True once, when the station has just gone silent."""
        if self.seen_at is None or self.silent_told or self.available(now):
            return False
        self.silent_told = True
        return True


# ----- Home Assistant's side -----

def secret_of(hass) -> str:
    """The station's secret, from Igor's options ("" when none is set)."""
    from .const import CONF_KEY_SECRET, DOMAIN

    for entry in hass.config_entries.async_entries(DOMAIN):
        value = str({**entry.data, **entry.options}.get(CONF_KEY_SECRET) or "").strip()
        if value:
            return value
    return ""


async def async_setup(hass) -> None:
    """The station's door (POST /api/nives/key), once. Without a secret in the
    options the door answers 404: nothing is taken."""
    import logging

    from homeassistant.components.http import KEY_HASS, HomeAssistantView
    from homeassistant.helpers.dispatcher import async_dispatcher_send
    from homeassistant.helpers.storage import Store

    from .const import DOMAIN

    log = logging.getLogger(__name__)
    data = hass.data.setdefault(DOMAIN, {})
    if "keystation" in data:
        return
    store = Store(hass, 1, STORE_KEY)
    saved = await store.async_load() or {}
    station = data["keystation"] = Station(saved.get("last_seq") or 0)
    dated = {"seen": bool(saved.get("ts_seen"))}
    told = {"at": 0.0}

    class KeyStationView(HomeAssistantView):
        url = URL
        name = "api:nives:key"
        # The station holds no Home Assistant token (a token would let its
        # machine call any service): the signature is what lets a message in.
        requires_auth = False

        async def post(self, request):
            hass_ = request.app[KEY_HASS]
            secret = secret_of(hass_)
            if not secret:
                return self.json_message("no key station", 404)
            body = await request.content.read(MAX_BODY + 1)
            try:
                message = verify(secret, body, request.headers.get(SIGNATURE_HEADER), station.last_seq,
                                 ts_required=dated["seen"])
            except Refused as err:
                # One line a minute at most: a wrong sender must not fill the log.
                if time.monotonic() - told["at"] > 60:
                    told["at"] = time.monotonic()
                    log.warning("Key station: message refused (%s) from %s", err, request.remote)
                    hass_.bus.async_fire(EVENT, {"type": "refused", "reason": str(err)})
                return self.json_message("refused", 403)
            change = station.take(message)
            dated["seen"] = dated["seen"] or "ts" in message
            store.async_delay_save(lambda: {"last_seq": station.last_seq, "ts_seen": dated["seen"]}, 10)
            if change:
                hass_.bus.async_fire(EVENT, {"type": change})
            async_dispatcher_send(hass_, EVENT)
            return self.json({"ok": True, "seq": station.last_seq})

    hass.http.register_view(KeyStationView())

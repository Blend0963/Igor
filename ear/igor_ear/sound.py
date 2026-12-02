"""The sound machine's controls, from every screen of the house: the
television's volume and the Bluetooth (`run.sh son`).

- The television's sound comes in on the sound card's input and goes out
  through a PipeWire loopback (module-loopback) to the equaliser and the card.
  The card stays at its base level; the television's volume is the volume of
  that loopback's stream (pactl set-sink-input-volume), 0 to 100 %.
- Bluetooth: the controller on or off; « Appairer » looks for two minutes and
  pairs, trusts and connects the first audio device that shows up (headset,
  headphones, speaker: never a phone, a mouse or a keyboard); « Déconnecter »
  disconnects the audio devices; the name of the one connected is published.

Home Assistant holds the controls as helpers any screen can show, watched
with subscribe_entities and written with service calls, so an account that
is not an administrator is enough: input_number (volume), input_boolean
(Bluetooth), two input_button (pair, disconnect), input_text (the device).
A value this service wrote itself is never obeyed back (no feedback loop),
and the values found on connecting are the past: never obeyed.

Every command runs without a shell, as a list of arguments; device names are
only ever text.
"""

from __future__ import annotations

import json
import logging
import math
import re
import subprocess
import threading
import time
import unicodedata
from dataclasses import dataclass

log = logging.getLogger("igor-ear")

MAC = re.compile(r"[0-9A-F]{2}(?::[0-9A-F]{2}){5}", re.IGNORECASE)
NONE = "aucun"
SEARCHING = "recherche d'un appareil audio…"
NAME_MAX = 100  # an input_text holds 100 characters by default

# Audio outputs, by their Bluetooth profiles (16-bit UUIDs): A2DP « Audio Sink »,
# « Headset », « Handsfree ». Not their gateway sides (Headset AG, Handsfree
# Audio Gateway, Audio Source): those are phones.
AUDIO_SINK_UUIDS = {"110b", "1108", "111e"}
AUDIO_SOURCE_UUID = "110a"  # a phone playing to this machine: audio, but never paired from here
# Class of device: major class Audio/Video (4), minor: headset, hands-free,
# loudspeaker, headphones, portable audio, car audio, hi-fi.
AUDIO_MINORS = {1, 2, 5, 6, 7, 8, 10}
AUDIO_ICONS = {"audio-headset", "audio-headphones", "audio-card"}


# ----- what the commands say -----
def parse_percent(text) -> int | None:
    """A volume asked for, 0 to 100, or None for anything else."""
    try:
        value = float(str(text).strip())
    except ValueError:
        return None
    if not math.isfinite(value) or value < 0 or value > 100.5:
        return None
    return max(0, min(100, int(round(value))))


def read_percent(volume: dict) -> int | None:
    """The volume of a pactl JSON stream, its channels averaged, 0 to 100."""
    values = []
    for channel in (volume or {}).values():
        m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*%\s*", str((channel or {}).get("value_percent", "")))
        if m:
            values.append(float(m.group(1)))
    if not values:
        return None
    return max(0, min(100, int(round(sum(values) / len(values)))))


def info_fields(info: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for line in info.splitlines():
        key, sep, value = line.strip().partition(":")
        if sep:
            out.setdefault(key.strip(), []).append(value.strip())
    return out


def uuids(info: str) -> set[str]:
    return {m.group(1).lower()[-4:] for m in re.finditer(r"UUID:.*\(([0-9a-fA-F]{8})-", info)}


def is_audio(info: str) -> bool:
    """An audio output (headset, headphones, speaker), by its profiles, its class or its icon."""
    if uuids(info) & AUDIO_SINK_UUIDS:
        return True
    fields = info_fields(info)
    for cls in fields.get("Class", []):
        try:
            value = int(cls.split()[0], 16)
        except (ValueError, IndexError):
            continue
        if (value >> 8) & 0x1F == 4 and (value >> 2) & 0x3F in AUDIO_MINORS:
            return True
    return any(icon in AUDIO_ICONS for icon in fields.get("Icon", []))


def clean_name(name: str) -> str:
    """A device's name as plain text: no control characters, at most NAME_MAX characters."""
    text = "".join(c for c in str(name) if not unicodedata.category(c).startswith("C"))
    return text.strip()[:NAME_MAX].strip()


def device_name(info: str, mac: str) -> str:
    fields = info_fields(info)
    for key in ("Alias", "Name"):
        for value in fields.get(key, []):
            if clean_name(value):
                return clean_name(value)
    return mac


def macs(listing: str) -> list[str]:
    """The addresses of a `bluetoothctl devices` listing; anything else is ignored."""
    out = []
    for line in listing.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0] == "Device" and MAC.fullmatch(parts[1]):
            out.append(parts[1].upper())
    return out


def run(cmd: list[str], timeout: float = 10) -> tuple[bool, str]:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as err:
        log.warning("Sound: %s failed: %s", cmd[0], err)
        return False, ""
    if r.returncode != 0:
        log.warning("Sound: %s: %s", " ".join(cmd[:3]), (r.stderr or r.stdout).strip()[:200])
    return r.returncode == 0, r.stdout or ""


def spawn(cmd: list[str]):
    return subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def succeeded(ok: bool, out: str) -> bool:
    return ok and not re.search(r"\bFailed\b|not available|\bError\b", out)


@dataclass
class SoundSettings:
    volume_entity: str = "input_number.volume_tele"
    bluetooth_entity: str = "input_boolean.bluetooth"
    pair_entity: str = "input_button.bluetooth_appairer"
    disconnect_entity: str = "input_button.bluetooth_deconnecter"
    device_entity: str = "input_text.bluetooth_appareil"
    loopback_source: str = ""      # the source the television's loopback reads; empty: any loopback
    pair_seconds: float = 120.0
    poll: float = 3.0              # seconds between two readings of the real state


class Sound:
    def __init__(self, s: SoundSettings, ha_url: str = "", ha_token: str = "",
                 runner=run, spawner=spawn, clock=time.monotonic, sleeper=time.sleep):
        self.s = s
        self.url, self.token = ha_url, ha_token
        self.run, self.spawn, self.clock, self.sleep = runner, spawner, clock, sleeper
        self.volume: int | None = None     # the real volume, last read or set
        self.powered: bool | None = None   # the controller, last read or set
        self.device: str | None = None     # what input_text shows, last published
        self.pairing = False
        self.lock = threading.RLock()
        self._conn = None
        self._ids = 100
        # Values this service wrote to Home Assistant, whose echo is not obeyed.
        self._echo: dict[str, str] = {}

    # ----- the television's volume -----
    def stream(self) -> dict | None:
        """The loopback's stream (its sink input, pactl JSON)."""
        ok, out = self.run(["pactl", "list", "short", "modules"])
        modules = set()
        for line in out.splitlines() if ok else []:
            parts = line.split("\t")
            if len(parts) >= 2 and parts[1].strip() == "module-loopback":
                args = parts[2].split() if len(parts) > 2 else []
                if not self.s.loopback_source or f"source={self.s.loopback_source}" in args:
                    modules.add(parts[0].strip())
        ok, out = self.run(["pactl", "-f", "json", "list", "sink-inputs"])
        try:
            streams = json.loads(out) if ok else []
        except ValueError:
            streams = []
        streams = [x for x in streams if isinstance(x, dict) and isinstance(x.get("index"), int)] \
            if isinstance(streams, list) else []
        for x in streams:
            if str(x.get("owner_module") or "") in modules:
                return x
        # pipewire-pulse may not tell a stream's module: then by its name. With
        # loopback_source set, only if that loopback is loaded.
        if modules or not self.s.loopback_source:
            for x in streams:
                props = x.get("properties") or {}
                names = f"{props.get('node.name', '')} {props.get('media.name', '')}".lower()
                if "loopback" in names:
                    return x
        return None

    def loopback(self) -> int | None:
        x = self.stream()
        return x["index"] if x else None

    def read_volume(self) -> int | None:
        x = self.stream()
        return read_percent(x.get("volume")) if x else None

    def set_volume(self, value: int) -> bool:
        value = max(0, min(100, int(value)))
        index = self.loopback()
        if index is None:
            log.warning("Sound: the television's loopback is not loaded; volume not set")
            return False
        ok, _ = self.run(["pactl", "set-sink-input-volume", str(index), f"{value}%"])
        if ok:
            self.volume = value
            log.info("Sound: television at %d %%", value)
        return ok

    # ----- Bluetooth -----
    def read_powered(self) -> bool | None:
        ok, out = self.run(["bluetoothctl", "show"])
        if not ok:
            return None
        for value in info_fields(out).get("Powered", []):
            return value.lower() == "yes"
        return None

    def set_powered(self, on: bool) -> bool:
        ok, out = self.run(["bluetoothctl", "power", "on" if on else "off"])
        if succeeded(ok, out):
            self.powered = on
            log.info("Sound: Bluetooth %s", "on" if on else "off")
            return True
        return False

    def info(self, mac: str) -> str:
        if not MAC.fullmatch(mac):
            return ""
        ok, out = self.run(["bluetoothctl", "info", mac])
        return out if ok else ""

    def connected_audio(self) -> list[tuple[str, str]]:
        """(address, name) of the audio devices connected."""
        ok, out = self.run(["bluetoothctl", "devices", "Connected"])
        found = []
        for mac in macs(out) if ok else []:
            info = self.info(mac)
            if is_audio(info) or AUDIO_SOURCE_UUID in uuids(info):
                found.append((mac, device_name(info, mac)))
        return found

    def disconnect(self) -> None:
        for mac, name in self.connected_audio():
            ok, out = self.run(["bluetoothctl", "disconnect", mac])
            log.info("Sound: %s %s", name, "disconnected" if succeeded(ok, out) else "not disconnected")
        self.publish_device(force=True)

    def start_pairing(self) -> None:
        with self.lock:
            if self.pairing:
                log.info("Sound: already looking for a device")
                return
            self.pairing = True
        threading.Thread(target=self._pair_thread, daemon=True, name="sound-pair").start()

    def _pair_thread(self) -> None:
        try:
            self.pair()
        finally:
            self.pairing = False

    def pair(self) -> str | None:
        """Look for pair_seconds; the first audio device in range not yet paired is paired,
        trusted and connected. Its address, or None."""
        self.pairing = True
        scan = None
        chosen = None
        try:
            if self.read_powered() is not True:
                self.set_powered(True)
                self.publish_powered()
            self._send_device(SEARCHING)
            ok, out = self.run(["bluetoothctl", "devices", "Paired"])
            paired = set(macs(out)) if ok else set()
            scan = self.spawn(["bluetoothctl", "--timeout", str(int(self.s.pair_seconds) + 5), "scan", "on"])
            log.info("Sound: looking for an audio device for %.0f s", self.s.pair_seconds)
            deadline = self.clock() + self.s.pair_seconds
            while self.clock() < deadline and chosen is None:
                ok, out = self.run(["bluetoothctl", "devices"])
                for mac in macs(out) if ok else []:
                    if mac in paired:
                        continue
                    info = self.info(mac)
                    fields = info_fields(info)
                    if "RSSI" not in fields or "yes" in [v.lower() for v in fields.get("Paired", [])]:
                        continue  # remembered, not in range now; or already paired
                    if not is_audio(info):
                        continue  # read again next time: its profiles may come later
                    chosen = (mac, device_name(info, mac))
                    break
                if chosen is None:
                    self.sleep(2)
        finally:
            if scan is not None:
                try:
                    scan.terminate()
                    scan.wait(timeout=5)
                except Exception:  # noqa: BLE001
                    try:
                        scan.kill()
                    except Exception:  # noqa: BLE001
                        pass
        result = None
        if chosen is None:
            log.info("Sound: no audio device found")
        else:
            mac, name = chosen
            log.info("Sound: pairing %s", name)
            if succeeded(*self.run(["bluetoothctl", "--agent", "NoInputNoOutput", "pair", mac], timeout=40)):
                self.run(["bluetoothctl", "trust", mac])
                if succeeded(*self.run(["bluetoothctl", "connect", mac], timeout=30)):
                    log.info("Sound: %s paired and connected", name)
                    result = mac
                else:
                    log.warning("Sound: %s paired, not connected", name)
            else:
                log.warning("Sound: %s not paired", name)
        self.pairing = False
        self.publish_device(force=True)
        return result

    # ----- Home Assistant -----
    def call(self, domain: str, service: str, data: dict) -> None:
        conn = self._conn
        if conn is None:
            return
        with self.lock:
            self._ids += 1
            msg = {"id": self._ids, "type": "call_service", "domain": domain, "service": service, "service_data": data}
        try:
            conn.send(json.dumps(msg))
        except Exception as err:  # noqa: BLE001
            log.warning("Sound: %s.%s not sent: %s", domain, service, err)

    def publish_volume(self) -> None:
        if self.volume is None:
            return
        self._echo[self.s.volume_entity] = str(self.volume)
        self.call("input_number", "set_value", {"entity_id": self.s.volume_entity, "value": self.volume})

    def publish_powered(self) -> None:
        if self.powered is None:
            return
        self._echo[self.s.bluetooth_entity] = "on" if self.powered else "off"
        self.call("input_boolean", "turn_on" if self.powered else "turn_off", {"entity_id": self.s.bluetooth_entity})

    def _send_device(self, text: str) -> None:
        self.device = text
        self.call("input_text", "set_value", {"entity_id": self.s.device_entity, "value": text})

    def publish_device(self, force: bool = False) -> None:
        if self.pairing:
            return
        devices = self.connected_audio()
        text = ", ".join(name for _, name in devices)[:NAME_MAX] if devices else NONE
        if force or text != self.device:
            self._send_device(text)

    def poll(self, force: bool = False) -> None:
        """The real state, read; published when it changed elsewhere."""
        with self.lock:
            self._poll(force)

    def _poll(self, force: bool) -> None:
        volume = self.read_volume()
        if volume is not None and (force or volume != self.volume):
            self.volume = volume
            self.publish_volume()
        powered = self.read_powered()
        if powered is not None and (force or powered != self.powered):
            self.powered = powered
            self.publish_powered()
        self.publish_device(force)

    def _is_echo(self, entity: str, state: str) -> bool:
        """The value this service wrote, coming back: consumed, not obeyed."""
        echo = self._echo.pop(entity, None)
        if echo is None:
            return False
        if entity == self.s.volume_entity:
            return parse_percent(state) is not None and parse_percent(state) == parse_percent(echo)
        return state == echo

    def handle(self, msg: dict) -> None:
        """One websocket message: subscribe_entities events. Added entities (on connecting)
        are the past; only changes are obeyed."""
        if msg.get("type") == "result" and not msg.get("success", True):
            log.warning("Sound: Home Assistant refused: %s", (msg.get("error") or {}).get("message", msg.get("error")))
            return
        if msg.get("type") != "event":
            return
        event = msg.get("event") or {}
        for entity, data in (event.get("a") or {}).items():
            state = str((data or {}).get("s", ""))
            if self._echo.get(entity) == state or (
                    entity == self.s.volume_entity and entity in self._echo
                    and parse_percent(state) == parse_percent(self._echo[entity])):
                self._echo.pop(entity, None)
        for entity, data in (event.get("c") or {}).items():
            plus = (data or {}).get("+") or {}
            if "s" not in plus:
                continue
            state = str(plus["s"])
            if state in {"unknown", "unavailable", ""}:
                continue
            if self._is_echo(entity, state):
                continue
            try:
                self.obey(entity, state)
            except Exception as err:  # noqa: BLE001 - one bad order must not stop the service
                log.warning("Sound: %s: %s", entity, err)

    def obey(self, entity: str, state: str) -> None:
        with self.lock:
            if entity == self.s.volume_entity:
                value = parse_percent(state)
                if value is None:
                    log.warning("Sound: volume %r refused (0 to 100)", state[:40])
                    self.publish_volume()
                    return
                if value != self.volume:
                    self.set_volume(value)
            elif entity == self.s.bluetooth_entity:
                if state not in {"on", "off"}:
                    return
                if (state == "on") != self.powered:
                    self.set_powered(state == "on")
            elif entity == self.s.pair_entity:
                self.start_pairing()
            elif entity == self.s.disconnect_entity:
                self.disconnect()

    def entities(self) -> list[str]:
        return [self.s.volume_entity, self.s.bluetooth_entity, self.s.pair_entity, self.s.disconnect_entity]

    def connected(self, conn) -> None:
        """A new connection: subscribe, and publish the real state."""
        self._echo.clear()
        self._conn = conn
        conn.send(json.dumps({"id": 1, "type": "subscribe_entities", "entity_ids": self.entities()}))
        self.poll(force=True)

    def listen(self) -> None:
        from . import ha

        delay = 5
        while True:
            try:
                conn = ha.connect(self.url, self.token)
                self.connected(conn)
                log.info("Sound: listening to %s", ", ".join(self.entities()))
                delay = 5
                for raw in conn:
                    self.handle(json.loads(raw))
            except Exception as err:  # noqa: BLE001
                log.warning("Sound: Home Assistant unreachable (%s); retrying in %ss", err, delay)
            self._conn = None
            self.sleep(delay)
            delay = min(delay * 2, 120)

    def watch(self) -> None:
        while True:
            self.sleep(self.s.poll)
            try:
                if self._conn is not None:
                    self.poll()
            except Exception as err:  # noqa: BLE001 - the watch must go on
                log.warning("Sound: %s", err)

    def serve(self) -> None:
        if not (self.url and self.token):
            raise SystemExit("[home_assistant] url and token are needed")
        log.info("Sound: television volume %s, Bluetooth %s, device %s",
                 self.s.volume_entity, self.s.bluetooth_entity, self.s.device_entity)
        threading.Thread(target=self.watch, daemon=True, name="sound-watch").start()
        self.listen()

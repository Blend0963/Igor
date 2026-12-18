"""The sound controls (`run.sh son`): the television's volume and the Bluetooth,
with fakes for pactl, bluetoothctl and Home Assistant."""
import json

import pytest

from igor_ear import sound
from igor_ear.sound import Sound, SoundSettings

MODULES = (
    "536870912\tmodule-always-sink\t\n"
    "536870913\tmodule-loopback\tsource=alsa_input.pci-0000_00_1b.0.analog-stereo latency_msec=20 channels=1\n"
    "536870914\tmodule-null-sink\tsink_name=test\n"
)


def sink_inputs(percent="50%", owner="536870913"):
    return json.dumps([
        {"index": 12, "owner_module": "", "volume": {"front-left": {"value_percent": "100%"}},
         "properties": {"media.name": "Igor speaking"}},
        {"index": 42, "owner_module": owner, "volume": {"mono": {"value": 32768, "value_percent": percent}},
         "properties": {"media.name": "loopback-1234-17", "node.name": "output.loopback-1234-17"}},
    ])


HEADSET = """Device 00:11:22:33:44:55 (public)
\tName: Casque d'essai
\tAlias: Casque d'essai
\tClass: 0x00240404
\tIcon: audio-headset
\tPaired: no
\tTrusted: no
\tConnected: no
\tUUID: Audio Sink                (0000110b-0000-1000-8000-00805f9b34fb)
\tUUID: Headset                   (00001108-0000-1000-8000-00805f9b34fb)
\tRSSI: -60
"""

PHONE = """Device AA:BB:CC:DD:EE:01 (public)
\tName: Téléphone d'essai
\tClass: 0x005a020c
\tIcon: phone
\tPaired: no
\tConnected: no
\tUUID: Audio Source              (0000110a-0000-1000-8000-00805f9b34fb)
\tUUID: Headset AG                (00001112-0000-1000-8000-00805f9b34fb)
\tUUID: Handsfree Audio Gateway   (0000111f-0000-1000-8000-00805f9b34fb)
\tRSSI: -50
"""

MOUSE = """Device AA:BB:CC:DD:EE:02 (random)
\tName: Souris
\tIcon: input-mouse
\tPaired: no
\tRSSI: -40
"""


class FakeSystem:
    """pactl and bluetoothctl, as scripted text."""

    def __init__(self):
        self.calls = []
        self.percent = "50%"
        self.powered = True
        self.devices = {}          # mac -> info text
        self.connected = set()
        self.paired = set()
        self.fail = set()          # bluetoothctl subcommands that fail
        self.appear_after = {}     # mac -> number of "devices" listings before it appears
        self.listings = 0

    def run(self, cmd, timeout=10):
        self.calls.append(list(cmd))
        assert isinstance(cmd, list) and all(isinstance(c, str) for c in cmd)
        if cmd[0] == "pactl":
            if cmd[1:] == ["list", "short", "modules"]:
                return True, MODULES
            if cmd[1:] == ["-f", "json", "list", "sink-inputs"]:
                return True, sink_inputs(self.percent)
            if cmd[1] == "set-sink-input-volume":
                self.percent = cmd[3]
                return True, ""
        if cmd[0] == "busctl":
            return False, ""   # pas de BlueZ par D-Bus ici : l'ancien chemin (bluetoothctl)
        if cmd[0] == "bluetoothctl":
            args = [c for c in cmd[1:] if c not in ("--agent", "NoInputNoOutput")]
            if args[0] in self.fail:
                return False, "Failed"
            if args == ["show"]:
                return True, "Controller 00:00:00:00:00:01\n\tPowered: %s\n" % ("yes" if self.powered else "no")
            if args[:1] == ["power"]:
                self.powered = args[1] == "on"
                return True, "Changing power succeeded"
            if args == ["devices"]:
                self.listings += 1
                seen = [m for m in self.devices if self.listings > self.appear_after.get(m, 0)]
                return True, "".join(f"Device {m} {self.name(m)}\n" for m in seen)
            if args == ["devices", "Connected"]:
                return True, "".join(f"Device {m} {self.name(m)}\n" for m in sorted(self.connected))
            if args == ["devices", "Paired"]:
                return True, "".join(f"Device {m} {self.name(m)}\n" for m in sorted(self.paired))
            if args[0] == "info":
                return True, self.devices.get(args[1], "")
            if args[0] == "pair":
                self.paired.add(args[1])
                return True, "Pairing successful"
            if args[0] == "trust":
                return True, "trust succeeded"
            if args[0] == "connect":
                self.connected.add(args[1])
                return True, "Connection successful"
            if args[0] == "disconnect":
                self.connected.discard(args[1])
                return True, "Successful disconnected"
        raise AssertionError(f"unexpected command {cmd}")

    def name(self, mac):
        for line in self.devices[mac].splitlines():
            if line.strip().startswith("Name:"):
                return line.split(":", 1)[1].strip()
        return mac


class FakeConn:
    def __init__(self, messages=()):
        self.sent = []
        self.messages = list(messages)

    def send(self, text):
        self.sent.append(json.loads(text))

    def __iter__(self):
        return iter([json.dumps(m) for m in self.messages])

    def calls(self, service=None):
        return [m for m in self.sent if m.get("type") == "call_service" and (service is None or m["service"] == service)]


class FakeScan:
    def __init__(self):
        self.stopped = False

    def terminate(self):
        self.stopped = True

    def wait(self, timeout=None):
        return 0

    def kill(self):
        self.stopped = True


def make(**kw):
    system = FakeSystem()
    scans = []
    clock = {"t": 0.0}

    def spawn(cmd):
        system.calls.append(list(cmd))
        scans.append(FakeScan())
        return scans[-1]

    def sleep(seconds):
        clock["t"] += seconds

    so = Sound(SoundSettings(**kw), runner=system.run, spawner=spawn, clock=lambda: clock["t"], sleeper=sleep)
    so._conn = FakeConn()
    return so, system, scans, clock


def added(entity, state):
    return {"type": "event", "event": {"a": {entity: {"s": state, "a": {}}}}}


def changed(entity, state):
    return {"type": "event", "event": {"c": {entity: {"+": {"s": state, "lc": 1.0}}}}}


# ----- the television's volume -----
def test_the_loopback_stream_is_found_by_its_module():
    so, system, _, _ = make()
    assert so.loopback() == 42
    assert so.read_volume() == 50


def test_the_loopback_stream_found_by_name_when_the_module_is_not_its_owner():
    so, system, _, _ = make()
    system.run = lambda cmd, timeout=10: (True, sink_inputs("30%", owner="")) if "sink-inputs" in cmd else (True, MODULES)
    so.run = system.run
    assert so.loopback() == 42 and so.read_volume() == 30


def test_the_loopback_of_another_source_is_not_taken():
    so, _, _, _ = make(loopback_source="alsa_input.usb-other")
    assert so.loopback() is None
    assert so.read_volume() is None


def test_setting_the_volume_from_home_assistant():
    so, system, _, _ = make()
    so.handle(added(so.s.volume_entity, "50.0"))
    so.handle(changed(so.s.volume_entity, "35.0"))
    assert ["pactl", "set-sink-input-volume", "42", "35%"] in system.calls
    assert so.volume == 35


@pytest.mark.parametrize("value", ["abc", "nan", "inf", "-5", "101", "1e9", "", "unknown", "unavailable", "35%; rm -rf /"])
def test_absurd_volumes_are_refused(value):
    so, system, _, _ = make()
    so.handle(added(so.s.volume_entity, "50.0"))
    so.volume = 50
    so.handle(changed(so.s.volume_entity, value))
    assert not [c for c in system.calls if "set-sink-input-volume" in c]


def test_the_volume_is_bounded():
    assert sound.parse_percent("100.0") == 100 and sound.parse_percent("0") == 0
    assert sound.parse_percent("42.6") == 43
    assert sound.parse_percent("100.4") == 100
    assert sound.parse_percent("150") is None and sound.parse_percent("-1") is None
    assert sound.read_percent({"mono": {"value_percent": "153%"}}) == 100


def test_the_first_value_seen_on_connecting_is_not_obeyed():
    so, system, _, _ = make()
    so.handle(added(so.s.volume_entity, "80.0"))
    assert not [c for c in system.calls if "set-sink-input-volume" in c]


def test_the_real_volume_is_published_without_feedback():
    """Changed elsewhere (pavucontrol): published to Home Assistant; Home Assistant's echo of
    that value is not obeyed again."""
    so, system, _, _ = make()
    so.handle(added(so.s.volume_entity, "50.0"))
    so.volume = 50
    system.percent = "70%"
    so.poll()
    sets = [c for c in so._conn.calls("set_value") if c["domain"] == "input_number"]
    assert sets[-1]["service_data"] == {"entity_id": "input_number.volume_tele", "value": 70}
    before = len(system.calls)
    so.handle(changed(so.s.volume_entity, "70.0"))
    assert not [c for c in system.calls[before:] if "set-sink-input-volume" in c]
    # Nor does a poll with the same volume publish again.
    n = len(so._conn.calls("set_value"))
    so.poll()
    assert len(so._conn.calls("set_value")) == n


def test_setting_from_home_assistant_is_not_published_back():
    so, system, _, _ = make()
    so.handle(added(so.s.volume_entity, "50.0"))
    so.volume = 50
    so.handle(changed(so.s.volume_entity, "20.0"))
    so.poll()
    assert not [c for c in so._conn.calls("set_value") if c["domain"] == "input_number"]


# ----- Bluetooth -----
def test_bluetooth_on_and_off():
    so, system, _, _ = make()
    so.handle(added(so.s.bluetooth_entity, "on"))
    so.handle(changed(so.s.bluetooth_entity, "off"))
    assert ["bluetoothctl", "power", "off"] in system.calls and not system.powered
    so.handle(changed(so.s.bluetooth_entity, "on"))
    assert ["bluetoothctl", "power", "on"] in system.calls and system.powered


def test_the_controller_state_is_published_without_feedback():
    so, system, _, _ = make()
    so.handle(added(so.s.bluetooth_entity, "on"))
    so.powered = True
    system.powered = False
    so.poll()
    assert so._conn.calls("turn_off")[-1]["service_data"] == {"entity_id": "input_boolean.bluetooth"}
    before = len(system.calls)
    so.handle(changed(so.s.bluetooth_entity, "off"))
    assert not [c for c in system.calls[before:] if c[:2] == ["bluetoothctl", "power"]]


def test_the_audio_device_connected_is_published():
    so, system, _, _ = make()
    so.poll()
    assert so._conn.calls("set_value")[-1]["service_data"] == {"entity_id": "input_text.bluetooth_appareil", "value": "aucun"}
    system.devices["00:11:22:33:44:55"] = HEADSET.replace("Connected: no", "Connected: yes")
    system.connected.add("00:11:22:33:44:55")
    so.poll()
    assert so._conn.calls("set_value")[-1]["service_data"]["value"] == "Casque d'essai"


def test_a_strange_device_name_is_text_only():
    name = 'Casque"; rm -rf ~ ;\x07' + "x" * 300
    assert sound.clean_name(name).startswith('Casque"; rm -rf ~ ;')
    assert "\x07" not in sound.clean_name(name) and len(sound.clean_name(name)) <= 100


def test_only_audio_devices_are_audio():
    assert sound.is_audio(HEADSET)
    assert not sound.is_audio(PHONE)
    assert not sound.is_audio(MOUSE)
    assert sound.is_audio("Device X\n\tClass: 0x00240418\n")  # headphones, by class only
    assert sound.is_audio("Device X\n\tIcon: audio-headphones\n")
    assert not sound.is_audio("Device X\n\tClass: 0x0008043c\n")  # a television set (audio/video, display)


def test_pairing_takes_the_first_audio_device_only():
    so, system, scans, clock = make()
    system.devices = {"AA:BB:CC:DD:EE:01": PHONE, "AA:BB:CC:DD:EE:02": MOUSE, "00:11:22:33:44:55": HEADSET}
    system.appear_after = {"00:11:22:33:44:55": 3}
    so.pair()
    mac = "00:11:22:33:44:55"
    assert ["bluetoothctl", "--agent", "NoInputNoOutput", "pair", mac] in system.calls
    assert ["bluetoothctl", "trust", mac] in system.calls
    assert ["bluetoothctl", "connect", mac] in system.calls
    for other in ("AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02"):
        assert not [c for c in system.calls if other in c and c[-2] in ("pair", "trust", "connect")]
    assert scans and scans[0].stopped
    assert so._conn.calls("set_value")[-1]["service_data"]["value"] == "Casque d'essai"


def test_pairing_gives_up_after_two_minutes():
    so, system, scans, clock = make()
    system.devices = {"AA:BB:CC:DD:EE:01": PHONE}
    so.pair()
    assert 120 <= clock["t"] <= 125
    assert not [c for c in system.calls if "pair" in c]
    assert scans[0].stopped
    assert so._conn.calls("set_value")[-1]["service_data"]["value"] == "aucun"


def test_a_device_already_paired_or_not_in_range_is_not_taken():
    so, system, _, clock = make()
    stale = HEADSET.replace("\tRSSI: -60\n", "")
    system.devices = {"00:11:22:33:44:55": stale, "00:11:22:33:44:66": HEADSET.replace("Paired: no", "Paired: yes")}
    system.paired = {"00:11:22:33:44:66"}
    so.pair()
    assert not [c for c in system.calls if len(c) > 2 and c[-2] == "pair"]


def test_one_pairing_at_a_time_from_the_button():
    so, system, _, _ = make()
    started = []
    so.start_pairing = lambda: started.append(1)
    so.handle(added(so.s.pair_entity, "2026-12-01T10:00:00+00:00"))
    assert not started, "the last press before connecting is the past"
    so.handle(changed(so.s.pair_entity, "2026-12-02T10:00:00+00:00"))
    assert started == [1]
    so.handle(changed(so.s.pair_entity, "unavailable"))
    assert started == [1]


def test_pairing_turns_the_controller_on_first():
    so, system, _, _ = make()
    system.powered = False
    system.devices = {"00:11:22:33:44:55": HEADSET}
    so.pair()
    assert ["bluetoothctl", "power", "on"] in system.calls
    assert system.powered


def test_a_failed_pairing_does_not_connect():
    so, system, _, _ = make()
    system.devices = {"00:11:22:33:44:55": HEADSET}
    system.fail = {"pair"}
    so.pair()
    assert not [c for c in system.calls if c[-2:-1] == ["connect"]]
    assert so._conn.calls("set_value")[-1]["service_data"]["value"] == "aucun"


def test_disconnect():
    so, system, _, _ = make()
    system.devices = {"00:11:22:33:44:55": HEADSET.replace("Connected: no", "Connected: yes"),
                      "AA:BB:CC:DD:EE:02": MOUSE}
    system.connected = {"00:11:22:33:44:55", "AA:BB:CC:DD:EE:02"}
    so.handle(added(so.s.disconnect_entity, "2026-12-01T10:00:00+00:00"))
    assert system.connected == {"00:11:22:33:44:55", "AA:BB:CC:DD:EE:02"}
    so.handle(changed(so.s.disconnect_entity, "2026-12-02T10:00:00+00:00"))
    assert ["bluetoothctl", "disconnect", "00:11:22:33:44:55"] in system.calls
    assert system.connected == {"AA:BB:CC:DD:EE:02"}, "only audio devices are disconnected"
    assert so._conn.calls("set_value")[-1]["service_data"]["value"] == "aucun"


def test_bad_addresses_are_never_passed_on():
    assert sound.MAC.fullmatch("00:11:22:33:44:55")
    assert not sound.MAC.fullmatch("--help")
    so, system, _, _ = make()
    system.devices = {"--help": HEADSET}
    system.connected = {"--help"}
    assert so.connected_audio() == []


# ----- Home Assistant -----
def test_listening_comes_back_after_a_lost_connection(monkeypatch):
    so, system, _, _ = make()
    conns = [FakeConn([added(so.s.volume_entity, "50.0")]),
             FakeConn([added(so.s.volume_entity, "50.0"), changed(so.s.volume_entity, "25.0")])]
    attempts = []

    def connect(url, token):
        attempts.append(1)
        if len(attempts) == 1:
            raise OSError("connection refused")
        if not conns:
            raise KeyboardInterrupt  # end of the test
        return conns.pop(0)

    monkeypatch.setattr("igor_ear.ha.connect", connect)
    so.url, so.token = "http://ha", "t"
    with pytest.raises(KeyboardInterrupt):
        so.listen()
    assert len(attempts) == 4
    # Each connection subscribes again and publishes the real state.
    # The second connection: "50.0" on connecting is the past, "25.0" is obeyed.
    assert ["pactl", "set-sink-input-volume", "42", "25%"] in system.calls
    assert system.calls.count(["pactl", "set-sink-input-volume", "42", "25%"]) == 1


def test_each_connection_subscribes_and_publishes():
    so, system, _, _ = make()
    conn = FakeConn()
    so.connected(conn)
    sub = [m for m in conn.sent if m["type"] == "subscribe_entities"][0]
    assert set(sub["entity_ids"]) == {"input_number.volume_tele", "input_boolean.bluetooth",
                                      "input_button.bluetooth_appairer", "input_button.bluetooth_deconnecter"}
    services = {(m["domain"], m["service"]) for m in conn.calls()}
    assert ("input_number", "set_value") in services and ("input_text", "set_value") in services
    assert ("input_boolean", "turn_on") in services


def test_settings_from_the_config(tmp_path):
    from igor_ear.config import load

    p = tmp_path / "config.toml"
    p.write_text('[sound]\nvolume_entity = "input_number.tv"\nloopback_source = "alsa_input.x"\n', encoding="utf-8")
    s = load(p)
    assert s.sound_volume_entity == "input_number.tv"
    assert s.sound_loopback_source == "alsa_input.x"
    assert s.sound_bluetooth_entity == "input_boolean.bluetooth"
    p.write_text('[sound]\nvolume_entity = "light.salon"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        load(p)


# ----- relecture de sécurité : rien d'HID, une fenêtre bornée, des noms piégés, une boucle sûre -----
KEYBOARD_AS_HEADSET = """Device AA:BB:CC:DD:EE:03 (public)
\tName: Casque
\tAlias: Casque
\tClass: 0x00002540
\tIcon: input-keyboard
\tPaired: no
\tConnected: no
\tUUID: Audio Sink                (0000110b-0000-1000-8000-00805f9b34fb)
\tUUID: Human Interface Device... (00001124-0000-1000-8000-00805f9b34fb)
\tRSSI: -40
"""

BLE_HOGP_AS_HEADSET = """Device AA:BB:CC:DD:EE:04 (random)
\tName: Casque
\tAlias: Casque
\tIcon: audio-headset
\tPaired: no
\tConnected: no
\tUUID: Human Interface Device    (00001812-0000-1000-8000-00805f9b34fb)
\tRSSI: -40
"""


def test_an_audio_device_announcing_hid_is_refused():
    assert not sound.is_audio(KEYBOARD_AS_HEADSET)
    assert not sound.is_audio(BLE_HOGP_AS_HEADSET)
    assert not sound.is_audio(KEYBOARD_AS_HEADSET.replace("\tIcon: input-keyboard\n", "\tIcon: audio-headset\n"))
    # a keyboard's class with an audio profile and an audio icon: still not audio/video
    assert not sound.is_audio("Device X\n\tClass: 0x00002540\n\tIcon: audio-headset\n"
                              "\tUUID: Audio Sink (0000110b-0000-1000-8000-00805f9b34fb)\n")
    assert not sound.is_audio("Device X\n\tIcon: input-gaming\n"
                              "\tUUID: Audio Sink (0000110b-0000-1000-8000-00805f9b34fb)\n")
    assert sound.is_audio(HEADSET)


def test_pairing_never_takes_a_disguised_keyboard():
    so, system, _, _ = make()
    system.devices = {"AA:BB:CC:DD:EE:03": KEYBOARD_AS_HEADSET, "AA:BB:CC:DD:EE:04": BLE_HOGP_AS_HEADSET}
    so.pair()
    assert not [c for c in system.calls if len(c) > 2 and c[-2] in ("pair", "trust", "connect")]


def test_a_real_a2dp_headset_is_still_paired_trusted_connected():
    so, system, _, _ = make()
    system.devices = {"00:11:22:33:44:55": HEADSET}
    assert so.pair() == "00:11:22:33:44:55"
    verbs = [c[-2] for c in system.calls if len(c) > 2 and c[-1] == "00:11:22:33:44:55" and c[0] == "bluetoothctl"]
    assert verbs.index("pair") < verbs.index("trust") < verbs.index("connect")


def test_hid_appearing_after_pairing_removes_the_device_and_never_trusts_it():
    so, system, _, _ = make()
    mac = "00:11:22:33:44:55"
    system.devices = {mac: HEADSET}
    removed = []
    real_run = system.run

    def run(cmd, timeout=10):
        if cmd[:2] == ["bluetoothctl", "remove"]:
            system.calls.append(list(cmd))
            removed.append(cmd[2])
            return True, "Device has been removed"
        if "pair" in cmd:
            ok = real_run(cmd, timeout)
            system.devices[mac] = HEADSET.replace(
                "\tRSSI", "\tUUID: Human Interface Device... (00001124-0000-1000-8000-00805f9b34fb)\n\tRSSI")
            return ok
        return real_run(cmd, timeout)

    so.run = run
    assert so.pair() is None
    assert removed == [mac]
    assert ["bluetoothctl", "trust", mac] not in system.calls
    assert not [c for c in system.calls if c[-2:] == ["connect", mac]]


def test_the_pairing_window_is_bounded_even_with_many_devices():
    so, system, _, clock = make()
    many = {f"AA:BB:CC:DD:{i // 256:02X}:{i % 256:02X}": PHONE for i in range(500)}
    system.devices = many
    real_run = system.run

    def slow_run(cmd, timeout=10):
        if cmd[:2] == ["bluetoothctl", "info"]:
            clock["t"] += 10  # an info that takes its whole timeout
        return real_run(cmd, timeout)

    so.run = slow_run
    so.pair()
    infos = [c for c in system.calls if c[:2] == ["bluetoothctl", "info"]]
    assert len(infos) <= 13, len(infos)
    assert clock["t"] <= 120 + 10 + 5


def test_a_name_with_line_breaks_cannot_fake_a_profile():
    fake = MOUSE.replace("\tName: Souris\n",
                         "\tName: x\n\tUUID: Audio Sink (0000110b-0000-1000-8000-00805f9b34fb)\n"
                         "\tAlias: x\n\tUUID: Audio Sink (0000110b-0000-1000-8000-00805f9b34fb)\n")
    fake = fake.replace("\tIcon: input-mouse\n", "")
    assert not sound.is_audio(fake)
    # on one line, a name that looks like a profile or a class is only a name
    one_line = "Device X\n\tName: UUID: Audio Sink (0000110b-0000-1000-8000-00805f9b34fb)\n" \
               "\tAlias: Class: 0x00240404 Icon: audio-headset\n\tPaired: no\n"
    assert not sound.is_audio(one_line)
    assert sound.uuids(one_line) == set()
    # a name that adds a class line after the alias (a device with none of its own)
    after_alias = "Device X\n\tName: x\n\tClass: 0x00240404\n\tAlias: x\n\tClass: 0x00240404\n\tPaired: no\n"
    assert not sound.is_audio(after_alias)


def test_a_name_with_line_breaks_cannot_add_an_address():
    listing = ("Device 00:11:22:33:44:55 x\nDevice AA:BB:CC:DD:EE:FF y\n"
               "[NEW] Device AA:BB:CC:DD:EE:01 z\n Device AA:BB:CC:DD:EE:02 z\n"
               "Device AA:BB:CC:DD:EE:0Z z\nDevice  AA:BB:CC:DD:EE:03 z\n"
               "Device 00:11:22:33:44:66\n")
    assert sound.macs(listing) == ["00:11:22:33:44:55", "AA:BB:CC:DD:EE:FF", "00:11:22:33:44:66"]
    # an address added by a name, but whose info is another device's, is not taken
    so, system, _, _ = make()
    system.devices = {"00:11:22:33:44:55": HEADSET.replace("00:11:22:33:44:55", "00:11:22:33:44:77")}
    so.pair()
    assert not [c for c in system.calls if len(c) > 2 and c[-2] == "pair"]


def test_several_loopbacks_without_a_source_are_refused(caplog):
    so, system, _, _ = make()
    two = MODULES + "536870915\tmodule-loopback\tsource=alsa_input.usb-other channels=1\n"
    system.run = lambda cmd, timeout=10: (True, two) if "modules" in cmd else (True, sink_inputs("30%"))
    so.run = system.run
    assert so.loopback() is None
    assert not so.set_volume(20)
    assert "several" in caplog.text or "plusieurs" in caplog.text


def test_several_loopbacks_by_name_are_refused():
    so, system, _, _ = make()
    streams = json.loads(sink_inputs("30%", owner=""))
    streams.append({"index": 43, "owner_module": "", "volume": {"mono": {"value_percent": "80%"}},
                    "properties": {"media.name": "loopback-99", "node.name": "output.loopback-99"}})
    system.run = lambda cmd, timeout=10: (True, json.dumps(streams)) if "sink-inputs" in cmd else (True, MODULES)
    so.run = system.run
    assert so.loopback() is None
    assert so.read_volume() is None
    assert not so.set_volume(20)

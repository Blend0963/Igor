"""L'API du son : commandes simulées (jamais de vrai wpctl, pactl ni bluetoothctl)."""
import http.client
import json
import os
import threading
import urllib.error
import urllib.request

import pytest

from igor_ear import sound_api
from igor_ear.sound_api import Api
from test_sound import HEADSET, FakeSystem, make

TOKEN = "t" * 40
AUTH = "Bearer " + TOKEN
IP = "192.0.2.1"


class FakeWpctl:
    def __init__(self, system):
        self.system = system
        self.volume, self.muted, self.bluez, self.fail = 0.45, False, False, set()
        self.calls = []

    def run(self, cmd, timeout=10):
        if cmd[0] != "wpctl":
            return self.system.run(cmd, timeout)
        self.calls.append(list(cmd))
        assert cmd[2] == "@DEFAULT_AUDIO_SINK@"
        if cmd[1] in self.fail:
            return False, ""
        if cmd[1] == "get-volume":
            return True, f"Volume: {self.volume:.2f}" + (" [MUTED]" if self.muted else "") + "\n"
        if cmd[1] == "set-volume":
            self.volume = float(cmd[3])
            return True, ""
        if cmd[1] == "set-mute":
            self.muted = cmd[3] == "1"
            return True, ""
        if cmd[1] == "inspect":
            api = 'device.api = "bluez5"' if self.bluez else 'device.api = "alsa"'
            return True, f"id 52, type PipeWire:Interface:Node\n    {api}\n"
        raise AssertionError(cmd)


@pytest.fixture
def env():
    so, system, _, _ = make()
    w = FakeWpctl(system)
    so.run = w.run
    return Api(so, TOKEN, [IP]), so, w, system


def call(api, method, path, body=None, ip=IP, auth=AUTH):
    raw = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    if method == "POST" and raw is None:
        raw = b""
    return api.handle(method, path, ip, auth, raw)


def test_get_state(env):
    api, so, w, _ = env
    code, out = call(api, "GET", "/son")
    assert code == 200
    assert out == {"v": 1, "general": {"volume": 45, "muet": False, "sortie": "enceintes"},
                   "tele": {"volume": 50}, "igor": {"volume": 100}, "bluetooth": {"actif": True, "appareil": None, "appareils": [], "adaptateur": False}}


def test_wrong_address_is_403_before_the_token(env):
    api, *_ = env
    assert call(api, "GET", "/son", ip="192.0.2.99", auth="")[0] == 403


@pytest.mark.parametrize("auth", ["", "Bearer", "Bearer " + "x" * 40, TOKEN, "bearer " + TOKEN, "Bearer " + TOKEN + "x"])
def test_wrong_token_is_401(env, auth):
    api, so, w, _ = env
    assert call(api, "POST", "/son/volume", {"cible": "general", "volume": 10}, auth=auth)[0] == 401
    assert w.calls == []


def test_token_compared_in_constant_time(monkeypatch, env):
    seen = []
    real = sound_api.hmac.compare_digest
    monkeypatch.setattr(sound_api.hmac, "compare_digest", lambda a, b: seen.append(1) or real(a, b))
    call(env[0], "GET", "/son")
    assert seen


def test_unknown_route_and_method(env):
    api, *_ = env
    assert call(api, "GET", "/autre")[0] == 404
    assert call(api, "POST", "/son", {})[0] == 405
    assert call(api, "GET", "/son/volume")[0] == 405
    assert call(api, "DELETE", "/son")[0] == 405


@pytest.mark.parametrize("body", [
    b"", b"pas du json", b"[1]", b'"x"',
    {"cible": "general"}, {"volume": 10},
    {"cible": "general", "volume": 10, "autre": 1},
    {"cible": "salon", "volume": 10},
    {"cible": "general", "volume": 101}, {"cible": "general", "volume": -1},
    {"cible": "general", "volume": "10"}, {"cible": "general", "volume": True},
    {"cible": "general", "volume": float("nan")},
    b'{"cible": "general", "volume": 10, "x": "' + b"a" * 1100 + b'"}',
])
def test_invalid_volume_bodies_are_400(env, body):
    api, so, w, _ = env
    assert call(api, "POST", "/son/volume", body)[0] == 400
    assert not [c for c in w.calls if c[1] == "set-volume"]


def test_invalid_other_bodies_are_400(env):
    api, *_ = env
    assert call(api, "POST", "/son/muet", {"muet": "oui"})[0] == 400
    assert call(api, "POST", "/son/muet", {"muet": True, "x": 1})[0] == 400
    assert call(api, "POST", "/son/bluetooth", {"action": "exploser"})[0] == 400
    assert call(api, "POST", "/son/bluetooth", {})[0] == 400


def test_general_volume_by_wpctl_never_above_one(env):
    api, so, w, _ = env
    code, out = call(api, "POST", "/son/volume", {"cible": "general", "volume": 100})
    assert code == 200 and out["general"]["volume"] == 100
    assert ["wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", "1.00"] in w.calls
    call(api, "POST", "/son/volume", {"cible": "general", "volume": 0})
    assert w.volume == 0.0
    assert all(float(c[3]) <= 1.0 for c in w.calls if c[1] == "set-volume")


def test_tele_volume_is_applied_and_written_back_to_home_assistant(env):
    api, so, w, system = env
    code, out = call(api, "POST", "/son/volume", {"cible": "tele", "volume": 30})
    assert code == 200 and out["tele"]["volume"] == 30
    assert ["pactl", "set-sink-input-volume", "42", "30%"] in system.calls
    sent = so._conn.calls("set_value")
    assert sent and sent[-1]["service_data"] == {"entity_id": "input_number.volume_tele", "value": 30}
    # l'écho de Home Assistant n'est pas obéi une seconde fois
    n = len(system.calls)
    so.handle({"type": "event", "event": {"c": {"input_number.volume_tele": {"+": {"s": "30.0"}}}}})
    assert len(system.calls) == n


def test_mute_and_muted_reading(env):
    api, so, w, _ = env
    code, out = call(api, "POST", "/son/muet", {"muet": True})
    assert code == 200 and out["general"]["muet"] is True and w.muted
    assert ["wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", "1"] in w.calls
    assert call(api, "POST", "/son/muet", {"muet": False})[1]["general"]["muet"] is False


def test_headset_output(env):
    api, so, w, _ = env
    w.bluez = True
    assert call(api, "GET", "/son")[1]["general"]["sortie"] == "casque"


def test_bluetooth_off_and_on_written_back(env):
    api, so, w, system = env
    code, out = call(api, "POST", "/son/bluetooth", {"action": "eteindre"})
    assert code == 200 and out["bluetooth"]["actif"] is False and not system.powered
    assert ("input_boolean", "turn_off") in [(m["domain"], m["service"]) for m in so._conn.calls()]
    code, out = call(api, "POST", "/son/bluetooth", {"action": "allumer"})
    assert out["bluetooth"]["actif"] is True
    assert ("input_boolean", "turn_on") in [(m["domain"], m["service"]) for m in so._conn.calls()]


def test_bluetooth_device_and_disconnect(env):
    api, so, w, system = env
    system.devices["00:11:22:33:44:55"] = HEADSET
    system.connected.add("00:11:22:33:44:55")
    assert call(api, "GET", "/son")[1]["bluetooth"]["appareil"] == "Casque d'essai"
    code, out = call(api, "POST", "/son/bluetooth", {"action": "deconnecter"})
    assert code == 200 and out["bluetooth"]["appareil"] is None and not system.connected


def test_pairing_starts_in_the_background(env, monkeypatch):
    api, so, w, _ = env
    started = []
    monkeypatch.setattr(so, "start_pairing", lambda: started.append(1))
    assert call(api, "POST", "/son/bluetooth", {"action": "appairer"})[0] == 200
    assert started == [1]


def test_a_failing_command_is_502(env):
    api, so, w, _ = env
    w.fail.add("get-volume")
    assert call(api, "GET", "/son") == (502, {"error": "son indisponible"})
    w.fail = {"set-volume"}
    assert call(api, "POST", "/son/volume", {"cible": "general", "volume": 5})[0] == 502
    w.fail = {"set-mute"}
    assert call(api, "POST", "/son/muet", {"muet": True})[0] == 502


def test_tele_without_loopback_is_502(env):
    api, so, w, system = env
    so.s.loopback_source = "alsa_input.absent"
    assert call(api, "POST", "/son/volume", {"cible": "tele", "volume": 5})[0] == 502


def test_the_token_is_never_logged(env, caplog):
    api, so, w, _ = env
    caplog.set_level("DEBUG", logger="igor-ear")
    call(api, "POST", "/son/volume", {"cible": "general", "volume": 5}, auth="Bearer " + "z" * 40)
    call(api, "POST", "/son/volume", {"cible": "general", "volume": 5})
    assert TOKEN not in caplog.text and "z" * 40 not in caplog.text


# ----- le jeton et la configuration -----
def token_file(tmp_path, text, mode=0o600):
    p = tmp_path / "jeton"
    p.write_text(text, encoding="utf-8")
    os.chmod(p, mode)
    return str(p)


def test_token_file_rules(tmp_path, caplog):
    assert sound_api.read_token(token_file(tmp_path, TOKEN + "\n")) == TOKEN
    assert sound_api.read_token(token_file(tmp_path, "court")) is None
    assert sound_api.read_token(token_file(tmp_path, "a" * 129)) is None
    assert sound_api.read_token(token_file(tmp_path, TOKEN, 0o644)) is None
    assert sound_api.read_token(str(tmp_path / "absent")) is None
    assert TOKEN not in caplog.text


def test_no_config_means_no_api(tmp_path):
    so, *_ = make()
    assert sound_api.start(so, "", "", []) is None
    assert sound_api.start(so, "127.0.0.1:0", "", []) is None
    assert sound_api.start(so, "127.0.0.1:0", str(tmp_path / "absent"), [IP]) is None
    assert sound_api.start(so, "127.0.0.1:0", token_file(tmp_path, "court"), [IP]) is None


def test_config_section(tmp_path):
    from igor_ear.config import load

    p = tmp_path / "config.toml"
    assert load(p).son_api_listen == ""
    p.write_text('[son_api]\necoute = "192.0.2.10:8790"\njeton_fichier = "~/j"\nautorise = ["192.0.2.1"]\n', encoding="utf-8")
    s = load(p)
    assert (s.son_api_listen, s.son_api_token_file, s.son_api_allow) == ("192.0.2.10:8790", "~/j", ["192.0.2.1"])
    p.write_text('[son_api]\necoute = "pas-une-adresse"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        load(p)


# ----- le vrai serveur HTTP, sur la boucle locale, avec des commandes simulées -----
def test_http_server_end_to_end(tmp_path):
    so, system, _, _ = make()
    w = FakeWpctl(system)
    so.run = w.run
    server = sound_api.start(so, "127.0.0.1:0", token_file(tmp_path, TOKEN), ["127.0.0.1"])
    assert server is not None
    port = server.server_address[1]
    try:
        def req(method, path, body=None, auth=AUTH):
            r = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method,
                                       data=None if body is None else json.dumps(body).encode(),
                                       headers={"Authorization": auth})
            try:
                with urllib.request.urlopen(r, timeout=5) as resp:
                    return resp.status, resp.headers, json.loads(resp.read())
            except urllib.error.HTTPError as err:
                return err.code, err.headers, json.loads(err.read())

        code, headers, out = req("GET", "/son")
        assert code == 200 and out["v"] == 1
        assert headers["Content-Type"] == "application/json" and headers["Cache-Control"] == "no-store"
        assert req("GET", "/son", auth="Bearer faux")[0] == 401
        assert req("POST", "/son/volume", {"cible": "general", "volume": 70})[2]["general"]["volume"] == 70
        assert req("POST", "/son/volume", {"cible": "general", "volume": 7, "x": 1})[0] == 400
        big = {"cible": "general", "volume": 1, "pad": "a" * 2000}
        assert req("POST", "/son/volume", big)[0] == 400
    finally:
        server.shutdown()
        server.server_close()


def test_http_server_refuses_other_addresses(tmp_path):
    so, system, _, _ = make()
    so.run = FakeWpctl(system).run
    server = sound_api.start(so, "127.0.0.1:0", token_file(tmp_path, TOKEN), ["192.0.2.1"])
    try:
        r = urllib.request.Request(f"http://127.0.0.1:{server.server_address[1]}/son", headers={"Authorization": AUTH})
        with pytest.raises((urllib.error.URLError, ConnectionError, http.client.HTTPException)):  # fermée avant toute lecture
            urllib.request.urlopen(r, timeout=5)
    finally:
        server.shutdown()
        server.server_close()


# ----- relecture de sécurité -----
def test_a_non_text_action_is_400(env):
    api, *_ = env
    assert call(api, "POST", "/son/bluetooth", {"action": ["allumer"]})[0] == 400
    assert call(api, "POST", "/son/bluetooth", {"action": {"a": 1}})[0] == 400
    assert call(api, "POST", "/son/volume", {"cible": ["general"], "volume": 1})[0] == 400


def test_wpctl_does_not_hold_the_controller_lock(env):
    api, so, w, _ = env
    held = []
    real = w.run

    def run(cmd, timeout=10):
        if cmd[0] == "wpctl":
            held.append(so.lock.acquire(blocking=False))  # un autre fil l'aurait
            if held[-1]:
                so.lock.release()
        return real(cmd, timeout)

    so.run = run
    got = []
    t = threading.Thread(target=lambda: got.append(call(api, "POST", "/son/muet", {"muet": True})[0]))
    with so.lock:  # le contrôleur est occupé (synchronisation) : le général passe quand même
        t.start()
        t.join(5)
    assert got == [200]


def _raw(port, data=b"", read=True):
    import socket

    s = socket.create_connection(("127.0.0.1", port), timeout=3)
    s.sendall(data)
    try:
        return s, (s.recv(4096) if read else b"")
    except OSError:
        return s, b""


def test_other_addresses_are_dropped_before_any_thread(tmp_path):
    so, system, _, _ = make()
    so.run = FakeWpctl(system).run
    server = sound_api.start(so, "127.0.0.1:0", token_file(tmp_path, TOKEN), ["192.0.2.1"])
    try:
        before = threading.active_count()
        s, data = _raw(server.server_address[1], b"GET /son HTTP/1.1\r\n\r\n")
        assert data == b""  # fermée sans réponse
        s.close()
        assert threading.active_count() <= before
    finally:
        server.shutdown()
        server.server_close()


def test_simultaneous_connections_are_capped(tmp_path, monkeypatch):
    monkeypatch.setattr(sound_api, "MAX_CONNECTIONS", 2)
    so, system, _, _ = make()
    so.run = FakeWpctl(system).run
    server = sound_api.start(so, "127.0.0.1:0", token_file(tmp_path, TOKEN), ["127.0.0.1"])
    port = server.server_address[1]
    try:
        held = [_raw(port, b"GET /son HTTP/1.1\r\n", read=False)[0] for _ in range(2)]  # lentes
        import time
        time.sleep(0.3)
        s, data = _raw(port, b"GET /son HTTP/1.1\r\nAuthorization: " + AUTH.encode() + b"\r\n\r\n")
        assert data == b""  # au-delà du plafond : fermée
        s.close()
        for h in held:
            h.close()
        time.sleep(0.3)
        s, data = _raw(port, b"GET /son HTTP/1.1\r\nAuthorization: " + AUTH.encode() + b"\r\n\r\n")
        assert data.startswith(b"HTTP/1.1 200")
        assert b"Connection: close" in data
        s.close()
    finally:
        server.shutdown()
        server.server_close()

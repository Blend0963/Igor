"""The desk screen without an administrator (screen_bridge.py): orders mirrored in an entity, state set by a service."""

import importlib.util
import pathlib

_SPEC = importlib.util.spec_from_file_location(
    "nives_screen_bridge", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/screen_bridge.py"
)
bridge = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(bridge)


def test_an_order_becomes_a_numbered_state_with_its_action():
    state, attrs = bridge.order_state(7, {"action": "off"})
    assert state == "7"
    assert attrs["action"] == "off"
    assert "app" not in attrs


def test_an_app_order_keeps_its_app():
    _, attrs = bridge.order_state(8, {"action": "app", "app": "equalizer"})
    assert attrs == {"action": "app", "app": "equalizer", "friendly_name": attrs["friendly_name"], "icon": attrs["icon"]}


def test_an_unknown_order_or_app_is_not_mirrored():
    assert bridge.order_state(9, {"action": "rm -rf /"}) is None
    assert bridge.order_state(9, {"action": "app", "app": "terminal"}) is None
    assert bridge.order_state(9, {}) is None


def test_the_screen_state_keeps_only_what_it_should():
    state, attrs = bridge.screen_state({"state": "on", "keyboard": "here", "output": "HDMI-A-1", "idle": True, "evil": "x"})
    assert state == "on"
    assert attrs["keyboard"] == "here" and attrs["output"] == "HDMI-A-1" and attrs["idle"] is True
    assert "evil" not in attrs
    assert attrs["friendly_name"] == "Igor screen"


def test_a_wrong_screen_state_is_refused():
    assert bridge.screen_state({"state": "maybe"}) is None
    assert bridge.screen_state({"state": "on", "output": "<script>"})[1]["output"] == ""
    assert bridge.screen_state({"state": "off", "keyboard": "?"})[1]["keyboard"] == "away"

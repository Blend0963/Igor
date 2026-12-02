"""The desk screen without an administrator.

Home Assistant lets only an administrator listen to a custom event (the
igor_screen orders) or write a state through the API; the wall's own account
is deliberately not one. So the integration bridges both ways:

- each igor_screen order (from an automation or the nives.screen service) is
  mirrored in ``sensor.igor_screen_ordre``: a number that grows, with the
  action in its attributes. Any user may watch an entity;
- the screen publishes its own state with the ``nives.screen_state`` service,
  which any user may call, and which writes ``sensor.igor_screen`` only.

Pure functions here (tested without Home Assistant); __init__.py wires them.
"""

from __future__ import annotations

import re

ORDER_ENTITY = "sensor.igor_screen_ordre"
SCREEN_ENTITY = "sensor.igor_screen"
ACTIONS = ("pc", "dashboard", "off", "on", "toggle", "app", "close")
APPS = ("sound", "equalizer", "bluetooth")
_OUTPUT = re.compile(r"^[A-Za-z0-9-]{1,40}$")


def order_state(number: int, data: dict) -> tuple[str, dict] | None:
    """The order entity's state for one order, or None for an order the screen does not know."""
    action = data.get("action")
    if action not in ACTIONS:
        return None
    attrs: dict = {"action": action}
    if action == "app":
        if data.get("app") not in APPS:
            return None
        attrs["app"] = data["app"]
    attrs["friendly_name"] = "Ordre à l'écran"
    attrs["icon"] = "mdi:monitor-arrow-down"
    return str(number), attrs


def screen_state(data: dict) -> tuple[str, dict] | None:
    """``sensor.igor_screen`` from what the screen says, kept to the fields it may set."""
    state = data.get("state")
    if state not in ("on", "off"):
        return None
    output = str(data.get("output") or "")
    return state, {
        "friendly_name": "Igor screen",
        "icon": "mdi:monitor-dashboard",
        "keyboard": "here" if data.get("keyboard") == "here" else "away",
        "output": output if _OUTPUT.match(output) else "",
        "idle": data.get("idle") is True,
    }

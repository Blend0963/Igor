"""Les validations de Home Assistant (homeassistant.helpers.config_validation) dont les schémas
des services de la carte se servent, refaites à l'identique : les schémas se reprennent tels quels
(`import igor_geo.cv as cv`)."""
from __future__ import annotations

import re
import datetime as _dt
from typing import Any

import voluptuous as vol

_ENTITY = re.compile(r"^(?!.+__)(?!_)[\da-z_]+(?<!_)\.(?!_)[\da-z_]+(?<!_)$")


def string(value: Any) -> str:
    if value is None:
        raise vol.Invalid("string value is None")
    if isinstance(value, (list, dict)):
        raise vol.Invalid("value should be a string")
    return str(value)


def boolean(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        v = value.lower().strip()
        if v in ("1", "true", "yes", "on", "enable"):
            return True
        if v in ("0", "false", "no", "off", "disable"):
            return False
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        return bool(value)
    raise vol.Invalid(f"invalid boolean value {value}")


def ensure_list(value: Any) -> list:
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def entity_id(value: Any) -> str:
    v = string(value).lower()
    if _ENTITY.match(v):
        return v
    raise vol.Invalid(f"Entity ID {value} is an invalid entity ID")


def datetime_(value: Any) -> _dt.datetime:
    if isinstance(value, _dt.datetime):
        return value
    try:
        return _dt.datetime.fromisoformat(str(value))
    except ValueError as e:
        raise vol.Invalid(f"Invalid datetime specified: {value}") from e


globals()["datetime"] = datetime_  # cv.datetime, comme dans Home Assistant

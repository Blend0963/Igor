"""binary_sensor.igor_cle: the house's key, as its station reports it.

On while the key is in its reader and checked; off once it is taken out;
unavailable while the station is silent (keystation.py). There while a
station secret is set in Igor's options.
"""
from __future__ import annotations

from datetime import timedelta

from homeassistant.components.binary_sensor import BinarySensorEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_time_interval

from . import IgorConfigEntry
from .const import DOMAIN
from .keystation import ENTITY_ID, EVENT, UNIQUE_ID, Station

# How often the silence is looked for (the messages themselves update at once).
CHECK_EVERY = timedelta(seconds=10)


async def async_setup_entry(hass: HomeAssistant, entry: IgorConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    station = hass.data.get(DOMAIN, {}).get("keystation")
    if station is not None:
        async_add_entities([IgorKeySensor(station)])


class IgorKeySensor(BinarySensorEntity):
    _attr_should_poll = False
    _attr_unique_id = UNIQUE_ID
    _attr_name = "Igor clé"
    _attr_icon = "mdi:key-variant"

    def __init__(self, station: Station) -> None:
        self._station = station
        self.entity_id = ENTITY_ID

    @property
    def available(self) -> bool:
        return self._station.available()

    @property
    def is_on(self) -> bool:
        return self._station.is_on()

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, EVENT, self._changed))
        self.async_on_remove(async_track_time_interval(self.hass, self._check, CHECK_EVERY))

    @callback
    def _changed(self) -> None:
        self.async_write_ha_state()

    @callback
    def _check(self, _now=None) -> None:
        if self._station.went_silent():
            self.hass.bus.async_fire(EVENT, {"type": "silent"})
        self.async_write_ha_state()

"""Igor integration for Home Assistant."""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path
from typing import Any
from urllib.parse import quote

import aiohttp
import voluptuous as vol
from aiohttp import web

from homeassistant.components import persistent_notification
from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.loader import async_get_integration

from . import musique
from .link import entry_token, report_status
from .const import (
    API_HEALTH_ENDPOINT,
    API_PHRASE_ENDPOINT,
    CONF_API_TOKEN,
    CONF_API_URL,
    CONF_SHARED_MEMORY,
    CONF_USER_ID,
    CONF_VOICE_DISPLAY,
    DEFAULT_SHARED_MEMORY,
    DEFAULT_USER_ID,
    DEFAULT_VOICE_DISPLAY,
    DOMAIN,
    FRONTEND_CARDS,
    FRONTEND_SCRIPT,
    FRONTEND_URL_BASE,
    FRESH_URL_BASE,
    RESTART_ISSUE_ID,
    RESTART_NOTIFY_ID,
    SERVICE_HEARD,
    SCREEN_ACTIONS,
    SCREEN_APPS,
    SCREEN_EVENT,
    SERVICE_JOURNAL,
    SERVICE_NEWS,
    SERVICE_DNS_LOG,
    SERVICE_DNS_RULE,
    SERVICE_DNS_MAP,
    SERVICE_WIFI,
    SERVICE_NET_MAP,
    SERVICE_WIFI_SCAN,
    OPNSENSE_KEY,
    NAMES_KEY,
    OPENWRT_KEY,
    SERVICE_DISARM,
    CONF_ALARM_ACTIVE,
    CONF_ALARM_ENTITY,
    CONF_CODE_HASH,
    SERVICE_SCREEN,
    API_JOURNAL_ENDPOINT,
    LOADED_MARK_RELPATH,
    SERVICE_NOTIFICATIONS,
    NOTIFICATIONS_KEY,
    SERVICE_TRIP_MAP,
    CONF_TRAFFIC_KEY,
    SERVICE_TRAFFIC,
    SERVICE_ROUTE,
    SERVICE_HERE_WEATHER,
    SERVICE_HERE_PARKING,
    SERVICE_HERE_CHECK,
    SERVICE_HERE_ROUTE_WEATHER,
    CONF_HERE_KEY,
    CONF_HERE_DAILY,
    CONF_CAR_TRACKER,
    CONF_CAR_DESTINATION,
    SERVICE_CAR_GO,
    SERVICE_CAR_NEARBY,
    SERVICE_CAR_STOP,
    SERVICE_CAR_SEARCH,
    SERVICE_CAR_CAMERAS,
    SERVICE_CAR_FIX_DUPLICATES,
    SERVICE_TASKER_CONVERT,
    SERVICE_CAR_LIMIT,
    SERVICE_CAR_STATUS,
    SERVICE_CAR_POIS,
    SERVICE_CAR_FUEL,
    SERVICE_ROUTE_ALONG,
    SERVICE_CAR_MAP_STATUS,
    SERVICE_CAR_MAP_UPDATE,
    SERVICE_CAR_MAP_POIS,
    SERVICE_CAR_MAP_SEARCH,
    SERVICE_CAR_MAP_INFO,
    CONF_CAR_USERS,
)

_LOGGER = logging.getLogger(__name__)

# How often to compare the integration files on disk against the version Home
# Assistant is actually running. The add-on overwrites the files while Core
# keeps running the old code, so this is the only way the running side ever
# notices. Five minutes keeps the repair reasonably prompt after an add-on
# update without measurable cost (one tiny file read).
UPDATE_CHECK_INTERVAL = timedelta(minutes=5)

# How often to re-ask the server whether it is set up to transcribe. Two
# minutes keeps a toggled setting — and a server that was still starting when
# Home Assistant loaded this entry — from stranding the user for long, at the
# cost of one small request against a service running on the same machine.
CAPABILITY_CHECK_INTERVAL = timedelta(minutes=2)

def _no_capabilities() -> dict:
    """What a server that cannot be read is assumed to offer: nothing beyond
    chat. Built fresh each time so a caller can never mutate a shared default."""
    return {"stt": False, "tts": False, "tts_language": None}


def _write_loaded_mark(path: str, version: str) -> None:
    """Note that Home Assistant runs this integration (its version), for the
    add-on's ha-restart reminder. Not a secret. Blocking — call in an executor."""
    try:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_text(version, encoding="utf-8")
    except OSError as err:
        _LOGGER.debug("Could not write Igor's loaded mark at %s: %s", path, err)


def _read_disk_version() -> str | None:
    """Version of the integration files currently on disk. Blocking — call in
    an executor. The add-on replaces these files in place, so this path stays
    valid even after an update has been copied underneath the running code."""
    try:
        manifest = Path(__file__).with_name("manifest.json")
        version = json.loads(manifest.read_text(encoding="utf-8")).get("version")
        return str(version) if version else None
    except (OSError, ValueError):
        return None


async def _async_setup_update_watch(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Raise a fixable "Restart required" repair when the add-on has installed
    newer integration files than the ones Home Assistant is running.

    The loader cached our manifest when this code was imported at Core start,
    so integration.version is the version of the *running* code no matter what
    the add-on has written to disk since — including across config-entry
    reloads, which re-run setup but never re-import modules.
    """
    integration = await async_get_integration(hass, DOMAIN)
    running_version = str(integration.version)

    async def _async_check(_now=None) -> None:
        disk_version = await hass.async_add_executor_job(_read_disk_version)
        if not disk_version or disk_version == running_version:
            # Also covers an add-on rollback: no restart gains anything.
            ir.async_delete_issue(hass, DOMAIN, RESTART_ISSUE_ID)
            return
        versions = {
            "installed_version": disk_version,
            "running_version": running_version,
        }
        ir.async_create_issue(
            hass,
            DOMAIN,
            RESTART_ISSUE_ID,
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key=RESTART_ISSUE_ID,
            translation_placeholders=versions,
            data=versions,
        )
        # One prompt, not two: the add-on's ha-restart service may already
        # have posted its notification for this same update.
        persistent_notification.async_dismiss(hass, RESTART_NOTIFY_ID)

    entry.async_on_unload(
        async_track_time_interval(hass, _async_check, UPDATE_CHECK_INTERVAL)
    )
    hass.async_create_task(_async_check())


async def _async_setup_capability_watch(
    hass: HomeAssistant, entry: IgorConfigEntry
) -> None:
    """Reload the entry when the server's listening or speaking settings change.

    Which platforms this entry runs is decided once, at setup, from a server
    that may not have been up yet — and the user can switch transcription or a
    voice on or off in the add-on at any time, which restarts the add-on but
    never touches this config entry. Without this watch both directions strand
    the user: switching on does nothing until a manual reload, switching off
    leaves an entity selected in their pipeline that answers every request with
    an error, and a server that was still booting when Home Assistant started
    loses the entities for the whole session. A changed voice language counts
    too, since it decides which languages the speaking entity offers.
    """

    async def _async_check(_now=None) -> None:
        data = entry.runtime_data
        caps = await _async_server_capabilities(hass, data.api_url)
        if (
            caps["stt"] == (Platform.STT in data.platforms)
            and caps["tts"] == (Platform.TTS in data.platforms)
            and caps["tts_language"] == data.tts_language
        ):
            return
        _LOGGER.info("Igor voice capabilities changed; reloading")
        hass.config_entries.async_schedule_reload(entry.entry_id)

    entry.async_on_unload(
        async_track_time_interval(hass, _async_check, CAPABILITY_CHECK_INTERVAL)
    )


def _get_platforms(
    stt_enabled: bool = False, tts_enabled: bool = False, voice_display: bool = False, key_station: bool = False
) -> list[Platform]:
    """Platforms to set up. AI Task is added only on HA versions that have it
    (2025.7+), so older cores keep the conversation agent and just skip it.
    Speech-to-text and text-to-speech are added only when the server is
    actually configured to transcribe or to speak (see
    _async_server_capabilities). The sensor is the wall-tablet display's
    source (sensor.py), there while that option is on."""
    platforms: list[Platform] = [Platform.CONVERSATION]
    ai_task_platform = getattr(Platform, "AI_TASK", None)
    if ai_task_platform is not None:
        try:
            from homeassistant.components import ai_task  # noqa: F401

            platforms.append(ai_task_platform)
        except ImportError:
            _LOGGER.info("ai_task unavailable on this HA version; skipping AI Task entity")
    if stt_enabled:
        platforms.append(Platform.STT)
    if tts_enabled:
        platforms.append(Platform.TTS)
    if voice_display:
        platforms.append(Platform.SENSOR)
    if key_station:
        platforms.append(Platform.BINARY_SENSOR)
    return platforms


def _frontend_digests(folder: Path, names: tuple[str, ...]) -> dict[str, str]:
    """A short digest of each frontend file, for its URL: a changed file gets a
    new URL, so browsers and the companion app cannot keep the old one."""
    out: dict[str, str] = {}
    for name in names:
        try:
            out[name] = hashlib.sha256((folder / name).read_bytes()).hexdigest()[:12]
        except OSError:
            out[name] = ""
    return out


async def _async_setup_frontend(hass: HomeAssistant) -> list[str] | None:
    """Serve the wall-tablet script and add it to every Home Assistant page.

    It is loaded everywhere but does nothing until switched on for a device
    (frontend/igor-tablet.js). A digest of the file in its URL makes each
    change load fresh instead of from the browser cache (the integration's
    version is not enough: it does not move with every add-on release). Served once per Core run: a
    static path cannot be registered twice, while the page script is added
    and removed with the entry. The dashboard cards (frontend/igor-wall.js)
    come along. Returns the scripts' URLs, or None when the
    frontend cannot take it (the display then simply does not appear).
    """
    try:
        from homeassistant.components import frontend
        from homeassistant.components.http import StaticPathConfig
    except ImportError:
        _LOGGER.info("This Home Assistant cannot load extra frontend scripts; no tablet display")
        return None
    integration = await async_get_integration(hass, DOMAIN)
    folder = Path(__file__).with_name("frontend")
    store = hass.data.setdefault(DOMAIN, {})
    if not store.get("static_registered"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(FRONTEND_URL_BASE, str(folder), False)]
        )
        store["static_registered"] = True
    # The two page scripts are served by a view of their own, « no-cache »:
    # every page load asks Home Assistant whether the file changed (a 304
    # when it did not). An add-on update then reaches every screen at its
    # next reload — the companion app's web view used to keep the old copy
    # under the same address for days, whatever cache was cleared.
    if not store.get("fresh_view_registered"):
        from aiohttp import web
        from homeassistant.components.http import HomeAssistantView

        class FreshScriptView(HomeAssistantView):
            url = FRESH_URL_BASE + "/{name}"
            name = "nives:fresh_script"
            requires_auth = False

            async def get(self, request: web.Request, **_route: str) -> web.StreamResponse:
                fname = request.match_info.get("name", "")
                if fname not in (FRONTEND_SCRIPT, FRONTEND_CARDS):
                    return web.Response(status=404)
                resp = web.FileResponse(folder / fname)
                resp.headers["Cache-Control"] = "no-cache, must-revalidate"
                resp.headers["Content-Type"] = "text/javascript; charset=utf-8"
                return resp

        hass.http.register_view(FreshScriptView())
        store["fresh_view_registered"] = True
    digests = await hass.async_add_executor_job(_frontend_digests, folder, (FRONTEND_SCRIPT, FRONTEND_CARDS))
    urls = [
        f"{FRESH_URL_BASE}/{name}?v={integration.version}-{digests.get(name, '')}"
        for name in (FRONTEND_SCRIPT, FRONTEND_CARDS)
    ]
    for url in urls:
        frontend.add_extra_js_url(hass, url)
    return urls


async def _async_server_capabilities(hass: HomeAssistant, api_url: str) -> dict:
    """Ask the server what it is set up to do beyond chatting.

    Returns whether it can transcribe, whether it can speak, and the language
    of the configured voice when it names one. Health is public, so this needs
    no token. Any failure answers "no" to everything: the add-on has to be
    reachable for the integration to work at all, and an entity that cannot do
    its job is worse than none, because it still offers itself as a choice in
    the Assist pipeline.
    """
    session = async_get_clientsession(hass)
    try:
        async with session.get(
            f"{api_url}{API_HEALTH_ENDPOINT}",
            timeout=aiohttp.ClientTimeout(total=10),
        ) as response:
            if response.status != 200:
                return _no_capabilities()
            body = await response.json()
    except (aiohttp.ClientError, TimeoutError, ValueError) as err:
        _LOGGER.debug("Could not read server capabilities: %s", err)
        return _no_capabilities()
    language = body.get("ttsLanguage")
    return {
        "stt": bool(body.get("stt")),
        "tts": bool(body.get("tts")),
        # Normalised to the bare code Assist matches against, so a server
        # configured with "sl-SI" still lines up with a Slovene pipeline.
        "tts_language": _base_language(language) if language else None,
    }


def _base_language(language: str) -> str | None:
    """Reduce a language tag like "sl-SI" to the bare code Assist matches."""
    code = str(language).replace("_", "-").split("-", 1)[0].strip().lower()
    return code or None


@dataclass
class IgorData:
    """Runtime data for an Igor config entry."""

    api_url: str
    api_token: str | None
    user_id: str
    # One memory for everyone (the default), or one per Home Assistant user.
    # See CONF_SHARED_MEMORY.
    shared_memory: bool = DEFAULT_SHARED_MEMORY
    # Language of the voice the server is configured to speak with, when it
    # names one. Decides which languages the text-to-speech entity offers.
    tts_language: str | None = None
    # The platforms this entry actually set up. Recorded rather than recomputed
    # so unload takes down exactly what setup brought up, even if the server's
    # answer about transcription has changed in between.
    platforms: list[Platform] = field(default_factory=list)
    # The wall-tablet display: the sensor the conversation agent feeds
    # (sensor.py, set once that platform is up) and the page script's URL.
    voice_display: bool = DEFAULT_VOICE_DISPLAY
    voice_sensor: Any = None
    frontend_url: list[str] | None = None


type IgorConfigEntry = ConfigEntry[IgorData]


async def async_setup_entry(hass: HomeAssistant, entry: IgorConfigEntry) -> bool:
    """Set up Igor from a config entry."""
    # The options nothing reads any more (options_triees.py): their saved values, keys included, are erased once.
    from .options_triees import OPTIONS_RETIREES, effacer_options_retirees

    if effacer_options_retirees(hass, entry):
        _LOGGER.info("Igor: retired options erased from the entry (%s)", ", ".join(OPTIONS_RETIREES))
    api_url = entry.data.get(CONF_API_URL, "").rstrip("/")
    # A plain http:// core: said once per start in the log (not refused, see link.py).
    from .link import warn_if_plain_http

    warn_if_plain_http(api_url)
    caps = await _async_server_capabilities(hass, api_url)
    # The options flow writes entry.options; entry.data holds what the entry
    # was created with. An option, once set, wins.
    settings = {**entry.data, **entry.options}
    voice_display = bool(settings.get(CONF_VOICE_DISPLAY, DEFAULT_VOICE_DISPLAY))
    # binary_sensor.igor_cle: the house's key as its station reports it
    # (keystation.py), there once the station's secret is set. Its door never
    # stands in Igor's way: a failure here is logged, the rest goes on.
    key_station = False
    if str(settings.get("key_station_secret") or "").strip():
        try:
            from . import keystation

            await keystation.async_setup(hass)
            key_station = True
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Key station: could not be set up")
    platforms = _get_platforms(caps["stt"], caps["tts"], voice_display, key_station)
    # weather.igor_voiture: the weather where the car is (HERE), with a HERE
    # key (without the car's position: its last known place, else home).
    if str(settings.get(CONF_HERE_KEY) or "").strip():
        platforms.append(Platform.WEATHER)
    entry.runtime_data = IgorData(
        api_url=api_url,
        # The token comes from pairing (config_flow.py), kept in the entry only.
        api_token=entry_token(entry.data),
        user_id=str(settings.get(CONF_USER_ID) or "").strip() or DEFAULT_USER_ID,
        shared_memory=bool(settings.get(CONF_SHARED_MEMORY, DEFAULT_SHARED_MEMORY)),
        platforms=platforms,
        tts_language=caps["tts_language"],
        voice_display=voice_display,
    )
    if voice_display:
        entry.runtime_data.frontend_url = await _async_setup_frontend(hass)
        _async_register_heard(hass)
        _async_register_listen(hass)
        _async_register_journal(hass)
        _async_register_news(hass)
        _async_register_dns_log(hass)
        _async_register_dns_rule(hass)
        _async_register_dns_map(hass)
        _async_register_wifi(hass)
        _async_register_net_map(hass)
        _async_register_wifi_scan(hass)
    # The wall's screen has nothing to do with the voice display: its orders and state always work.
    _async_register_screen(hass)
    _async_register_disarm(hass)
    await _async_register_notifications(hass)
    _async_register_trip_map(hass)
    _async_register_traffic(hass)
    _async_register_basemap(hass)
    _async_register_route(hass)
    _async_register_here(hass)
    _async_register_car(hass)
    _async_register_tasker(hass)
    _async_register_offline_maps(hass)
    _async_register_places(hass)
    _async_register_spare_map(hass)
    _async_register_map_ask(hass)
    musique.async_register(hass)
    _async_register_trails(hass)
    _async_register_mapbox(hass)
    # No automatic offline-map download any more (0.39.10): France is a 4.5 GB
    # extract, the image lacks osmium, and the online maps cover the car. The
    # service nives.car_map_update stays, for whoever asks for it by hand.
    await hass.config_entries.async_forward_entry_setups(entry, platforms)
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    await _async_setup_update_watch(hass, entry)
    await _async_setup_capability_watch(hass, entry)
    # No memory merge any more (0.69): Igor's core resolves who is speaking
    # (contract K1) and keeps one memory per person.
    hass.async_create_task(_async_note_loaded(hass))
    # The key, on the server's side too: its thread panel refuses while the
    # key is away, as Assist does here. Sent now and every five minutes (the
    # server may have restarted since).
    async def _push_lock(_now=None) -> None:
        await _async_push_lock(hass, entry)

    entry.async_create_background_task(hass, _push_lock(), "nives_lock_push")
    # Igor's library of places is no longer built (0.62.36): the map shows
    # Mapbox's places; what was already gathered still serves the vignettes.
    # Igor's spare map (France, OpenStreetMap), for when TomTom does not answer.
    entry.async_create_background_task(hass, _async_spare_loop(hass), "igor_spare_map")
    # The marked trails of France, downloaded in the background.
    entry.async_create_background_task(hass, _async_trails_loop(hass), "igor_trails")
    # « Partir à l'heure »: the calendars' appointments with a place.
    entry.async_create_background_task(hass, _async_leave_loop(hass), "igor_leave")
    # « Souvenirs »: the photos of Nextcloud with a place, indexed slowly.
    entry.async_create_background_task(hass, _async_souvenirs_loop(hass), "igor_souvenirs")
    entry.async_on_unload(async_track_time_interval(hass, _push_lock, LOCK_PUSH_INTERVAL))
    return True


LOCK_PUSH_INTERVAL = timedelta(minutes=5)


async def _async_note_loaded(hass: HomeAssistant) -> None:
    """Leave the loaded mark (const.LOADED_MARK_RELPATH) for the add-on."""
    integration = await async_get_integration(hass, DOMAIN)
    await hass.async_add_executor_job(
        _write_loaded_mark, hass.config.path(LOADED_MARK_RELPATH), str(integration.version)
    )


async def _async_push_lock(hass: HomeAssistant, entry: IgorConfigEntry) -> None:
    """Tell the Igor server which entity is the key and who is still answered
    while it is away (`POST /api/security`). Never fails setup: logs only."""
    from .const import CONF_KEY_ENTITY
    from .security import settings as security_settings

    data = getattr(entry, "runtime_data", None)
    if data is None:
        return
    sec = security_settings(hass)
    body = {
        "key_entity": sec.get(CONF_KEY_ENTITY) or "",
        "allowed_users": sec.get("allowed_users") or [],
        "lock_threads": bool(sec.get("lock_threads")),
    }
    headers = {"Authorization": f"Bearer {data.api_token}"} if data.api_token else {}
    try:
        async with async_get_clientsession(hass).post(
            f"{data.api_url}/api/security", json=body, headers=headers, timeout=aiohttp.ClientTimeout(total=15)
        ) as response:
            # Every five minutes: also how a token the core no longer knows
            # (401) is noticed without waiting for someone to speak.
            report_status(hass, response.status)
            if response.status == 404:
                return  # an older server
            if response.status != 200:
                _LOGGER.warning("Igor: the server did not take the key settings (HTTP %s)", response.status)
    except Exception as err:  # noqa: BLE001 - a background push must never break anything
        _LOGGER.debug("Igor: key settings not sent yet: %s", err)


HEARD_SCHEMA = vol.Schema(
    {
        vol.Optional("satellite"): vol.All(str, vol.Length(max=255)),
        vol.Optional("waiting", default=False): bool,
        vol.Optional("seconds"): vol.All(vol.Coerce(float), vol.Range(min=1, max=120)),
    }
)


@callback
def _async_register_heard(hass: HomeAssistant) -> None:
    """The service a listener calls the moment it hears Igor's name (igor-ear
    in ear/): the wall tablet shows at once that the request was heard, a few
    seconds before the words reach Igor."""
    if hass.services.has_service(DOMAIN, SERVICE_HEARD):
        return

    @callback
    def _heard(call: ServiceCall) -> None:
        satellite = call.data.get("satellite") or None
        for entry in hass.config_entries.async_entries(DOMAIN):
            sensor = getattr(getattr(entry, "runtime_data", None), "voice_sensor", None)
            if sensor is not None and sensor.hass is not None:
                sensor.heard(satellite, call.data["waiting"], call.data.get("seconds"))

    hass.services.async_register(DOMAIN, SERVICE_HEARD, _heard, schema=HEARD_SCHEMA)


LISTEN_SCHEMA = vol.Schema(
    {
        vol.Optional("satellite"): vol.All(str, vol.Length(max=255)),
        vol.Optional("message"): vol.All(str, vol.Length(max=200)),
        vol.Optional("discussion"): bool,
    }
)


@callback
def _async_register_listen(hass: HomeAssistant) -> None:
    """« Parler » on a wall: the ear in the room (igor-ear) answers « Je vous
    écoute » and takes the next sentence, through the microphone it already
    hears well. An event, so any user may press it (firing events directly
    is for administrators)."""
    from .const import EVENT_EAR_LISTEN, SERVICE_LISTEN

    if hass.services.has_service(DOMAIN, SERVICE_LISTEN):
        return

    @callback
    def _listen(call: ServiceCall) -> None:
        data = {k: v for k, v in call.data.items() if v}
        hass.bus.async_fire(EVENT_EAR_LISTEN, data, context=call.context)

    hass.services.async_register(DOMAIN, SERVICE_LISTEN, _listen, schema=LISTEN_SCHEMA)


SCREEN_SCHEMA = vol.Schema(
    {
        vol.Required("action"): vol.In(SCREEN_ACTIONS),
        vol.Optional("app"): vol.In(SCREEN_APPS),
    }
)


SCREEN_STATE_SCHEMA = vol.Schema(
    {
        vol.Required("state"): vol.In(["on", "off"]),
        vol.Optional("keyboard"): vol.In(["here", "away"]),
        vol.Optional("output"): vol.All(str, vol.Length(max=40)),
        vol.Optional("idle"): bool,
    }
)


@callback
def _async_register_screen(hass: HomeAssistant) -> None:
    """The desk screen's orders (igor-ear's `run.sh screen` listens to the
    igor_screen event): a dashboard button calls this service, which any
    user may call, where firing an event needs an administrator."""
    if hass.services.has_service(DOMAIN, SERVICE_SCREEN):
        return

    @callback
    def _screen(call: ServiceCall) -> None:
        data = {"action": call.data["action"]}
        if call.data.get("app"):
            data["app"] = call.data["app"]
        hass.bus.async_fire(SCREEN_EVENT, data, context=call.context)

    hass.services.async_register(DOMAIN, SERVICE_SCREEN, _screen, schema=SCREEN_SCHEMA)

    # The wall's account is not an administrator: it cannot listen to igor_screen nor write its
    # state through the API. Each order is mirrored in an entity it may watch, and its state
    # comes back through a service any user may call (screen_bridge.py).
    from .screen_bridge import ORDER_ENTITY, SCREEN_ENTITY, order_state, screen_state

    count = {"n": 0}

    @callback
    def _mirror(event) -> None:
        mirrored = order_state(count["n"] + 1, dict(event.data))
        if mirrored is None:
            return
        count["n"] += 1
        hass.states.async_set(ORDER_ENTITY, mirrored[0], mirrored[1])

    hass.bus.async_listen(SCREEN_EVENT, _mirror)
    # Present from the start: the screen takes the value it finds on connecting as the past, so the
    # first real order is never the one that creates the entity (it would be taken for the past).
    start = order_state(0, {"action": "on"})
    hass.states.async_set(ORDER_ENTITY, start[0], {k: v for k, v in start[1].items() if k != "action"})

    @callback
    def _screen_state(call: ServiceCall) -> None:
        told = screen_state(dict(call.data))
        if told is not None:
            hass.states.async_set(SCREEN_ENTITY, told[0], told[1])

    hass.services.async_register(DOMAIN, "screen_state", _screen_state, schema=SCREEN_STATE_SCHEMA)


JOURNAL_SCHEMA = vol.Schema(
    {vol.Optional("limit", default=50): vol.All(vol.Coerce(int), vol.Range(min=1, max=200))}
)


@callback
def _async_register_journal(hass: HomeAssistant) -> None:
    """The wall tablet's history: Igor's last spoken exchanges with their
    steps, read from the server (GET /api/journal/<user>) and returned to the
    caller (the tablet calls it with return_response)."""
    if hass.services.has_service(DOMAIN, SERVICE_JOURNAL):
        return

    async def _journal(call: ServiceCall) -> ServiceResponse:
        from .const import CONF_KEY_ENTITY
        from .security import is_locked, settings, user_allowed

        # Maison verrouillée (clé absente) : les échanges parlés ne se lisent plus,
        # sauf pour les comptes à qui Igor répond encore.
        sec = settings(hass)
        if is_locked(hass, sec.get(CONF_KEY_ENTITY)) and not await user_allowed(hass, call.context.user_id, sec.get("allowed_users") or []):
            return {"entries": [], "locked": True}
        for entry in hass.config_entries.async_entries(DOMAIN):
            data = getattr(entry, "runtime_data", None)
            if data is None:
                continue
            headers = {"Authorization": f"Bearer {data.api_token}"} if data.api_token else {}
            # The whole house: a voice turn is kept under the speaker's user.
            url = f"{data.api_url}{API_JOURNAL_ENDPOINT}"
            try:
                async with async_get_clientsession(hass).get(
                    url, params={"limit": call.data["limit"]}, headers=headers,
                    timeout=aiohttp.ClientTimeout(total=10),
                ) as response:
                    report_status(hass, response.status)
                    if response.status != 200:
                        _LOGGER.warning("Igor's journal at %s: HTTP %s", data.api_url, response.status)
                        continue
                    body = await response.json()
                    entries = body.get("entries") if isinstance(body, dict) else None
                    return {"entries": entries if isinstance(entries, list) else []}
            except (aiohttp.ClientError, TimeoutError, ValueError) as err:
                # An old entry pointing at an add-on that is gone: try the next.
                _LOGGER.warning("Igor's journal unavailable at %s: %s", data.api_url, err)
                continue
        return {"entries": []}

    hass.services.async_register(
        DOMAIN, SERVICE_JOURNAL, _journal, schema=JOURNAL_SCHEMA, supports_response=SupportsResponse.ONLY
    )


NOTIFICATIONS_SCHEMA = vol.Schema(
    {vol.Optional("limit", default=50): vol.All(vol.Coerce(int), vol.Range(min=1, max=200))}
)


async def _async_register_notifications(hass: HomeAssistant) -> None:
    """`nives.notifications`: the notifications Home Assistant sent (every
    notify.* and telegram_bot.* call, notifications.py), the newest 200 kept
    in .storage. Administrators only: the messages can be personal."""
    if hass.services.has_service(DOMAIN, SERVICE_NOTIFICATIONS):
        return
    from homeassistant.const import EVENT_CALL_SERVICE
    from homeassistant.helpers.service import async_register_admin_service
    from homeassistant.helpers.storage import Store

    from .notifications import DOMAINS, NotificationLog, record

    store: Store = Store(hass, 1, NOTIFICATIONS_KEY)
    try:
        saved = await store.async_load()
    except Exception:  # noqa: BLE001 - a damaged file: start again
        saved = None
    log = NotificationLog(saved.get("entries") if isinstance(saved, dict) else None)
    hass.data[NOTIFICATIONS_KEY] = log

    @callback
    def _seen(event) -> None:
        domain = event.data.get("domain")
        if domain not in DOMAINS:
            return
        try:
            entry = record(domain, str(event.data.get("service") or ""), event.data.get("service_data") or {})
        except Exception:  # noqa: BLE001 - never in the way of the notification itself
            return
        if log.add(entry):
            store.async_delay_save(lambda: {"entries": list(log.entries)}, 10)
            # The screens' red dot: only the time, never the message.
            hass.bus.async_fire("nives_notification", {"at": log.entries[-1]["at"]})

    hass.bus.async_listen(EVENT_CALL_SERVICE, _seen)

    async def _notifications(call: ServiceCall) -> ServiceResponse:
        return {"entries": log.newest(call.data["limit"])}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_NOTIFICATIONS, _notifications,
        schema=NOTIFICATIONS_SCHEMA, supports_response=SupportsResponse.ONLY,
    )


TRIP_MAP_SCHEMA = vol.Schema(
    {
        vol.Required("entity_id"): cv.entity_id,
        vol.Optional("start"): cv.datetime,
        vol.Optional("end"): cv.datetime,
        vol.Optional("name", default="trajet"): vol.All(str, vol.Match(r"^[a-z0-9_-]{1,40}$", msg="lettres minuscules, chiffres, - et _")),
        vol.Optional("width", default=800): vol.All(vol.Coerce(int), vol.Range(min=200, max=1600)),
        vol.Optional("height", default=560): vol.All(vol.Coerce(int), vol.Range(min=200, max=1600)),
    }
)


@callback
def _async_register_trip_map(hass: HomeAssistant) -> None:
    """`nives.trip_map`: a device_tracker's way between two times, drawn on
    a map (tripmap.py) and written to <media>/igor/<name>.png for
    telegram_bot.send_photo. Administrators only: it is where someone went."""
    if hass.services.has_service(DOMAIN, SERVICE_TRIP_MAP):
        return
    from homeassistant.helpers.service import async_register_admin_service
    from homeassistant.util import dt as dt_util

    from .tripmap import render

    def _aware(value):
        # A time without its zone is the house's local time.
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=dt_util.get_default_time_zone())
        return dt_util.as_utc(value)

    async def _positions(entity_id: str, start, end) -> list[tuple[float, float]]:
        from homeassistant.components.recorder import get_instance, history

        # Every change, the position's too (a tracker moving keeps its state).
        changes = await get_instance(hass).async_add_executor_job(
            lambda: history.get_significant_states(
                hass, start, end, [entity_id], significant_changes_only=False, minimal_response=False, no_attributes=False
            )
        )
        out = []
        for st in changes.get(entity_id, []):
            lat, lon = st.attributes.get("latitude"), st.attributes.get("longitude")
            if lat is not None and lon is not None:
                out.append((lat, lon))
        return out

    async def _trip_map(call: ServiceCall) -> ServiceResponse:
        end = _aware(call.data.get("end")) or dt_util.utcnow()
        start = _aware(call.data.get("start")) or end - timedelta(hours=2)
        if start >= end:
            return {"ok": False, "error": "le début doit précéder la fin"}
        try:
            points = await _positions(call.data["entity_id"], start, end)
        except Exception as err:  # noqa: BLE001 - no recorder, a bad entity
            return {"ok": False, "error": f"historique illisible : {err}"}
        session = async_get_clientsession(hass)

        async def _fetch(url: str) -> bytes | None:
            try:
                async with session.get(url, headers={"User-Agent": "Igor (Home Assistant)"}, timeout=aiohttp.ClientTimeout(total=10)) as r:
                    return await r.read() if r.status == 200 else None
            except (aiohttp.ClientError, TimeoutError):
                return None

        try:
            png, info = await render(points, _fetch, call.data["width"], call.data["height"])
        except ValueError as err:
            return {"ok": False, "error": str(err), "points": len(points)}
        folder = Path(hass.config.media_dirs.get("local") or hass.config.path("media")) / "igor"
        path = folder / f"{call.data['name']}.png"

        def _write() -> None:
            folder.mkdir(parents=True, exist_ok=True)
            path.write_bytes(png)

        await hass.async_add_executor_job(_write)
        return {"ok": True, "path": str(path), **info}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_TRIP_MAP, _trip_map, schema=TRIP_MAP_SCHEMA, supports_response=SupportsResponse.ONLY
    )


TASKER_CONVERT_SCHEMA = vol.Schema(
    {
        vol.Optional("dry_run", default=True): cv.boolean,
        vol.Optional("entity", default="notify.ha_command"): cv.string,
        vol.Optional("script", default="script.tasker_envoyer"): cv.string,
    }
)


@callback
def _async_register_tasker(hass: HomeAssistant) -> None:
    """`nives.tasker_convert`: every automation and script that sends a command to
    Tasker through Telegram (notify.ha_command) calls script.tasker_envoyer instead,
    with the same message — the direct way first, Telegram as a fallback. With
    dry_run (default) it only lists them. Otherwise each file changed is copied
    first (« automations.yaml.avant-tasker-AAAAMMJJ-HHMMSS »), then reloaded.
    automations.yaml and scripts.yaml only (the ones the UI keeps); the other YAML
    files that name the entity are listed, to be changed by hand."""
    if hass.services.has_service(DOMAIN, SERVICE_TASKER_CONVERT):
        return
    from homeassistant.helpers.service import async_register_admin_service

    from .tasker import convert

    async def _convert(call: ServiceCall) -> ServiceResponse:
        import yaml as pyyaml

        from homeassistant.util import dt as dt_util

        entity, script, dry = call.data["entity"], call.data["script"], call.data["dry_run"]
        if not dry and not hass.services.has_service("script", script.split(".", 1)[1]):
            return {"ok": False, "error": f"{script} n'existe pas encore : recollez voiture_telephone.yaml et rechargez les scripts d'abord"}
        stamp = dt_util.now().strftime("%Y%m%d-%H%M%S")
        cfg = hass.config.path

        def _work() -> dict:
            out: dict = {"fichiers": {}, "a_la_main": []}
            for name in ("automations.yaml", "scripts.yaml"):
                path = cfg(name)
                try:
                    with open(path, encoding="utf-8") as fh:
                        text = fh.read()
                except FileNotFoundError:
                    continue
                if entity not in text and entity.split(".", 1)[1] not in text:
                    out["fichiers"][name] = {"changements": []}
                    continue
                try:
                    data = pyyaml.safe_load(text)
                except pyyaml.YAMLError as err:  # a tag (!secret, !include): left alone
                    out["fichiers"][name] = {"changements": [], "laisse": f"non lu ({str(err).splitlines()[0]}) : à convertir à la main"}
                    continue
                skipped: list = []
                new, places = convert(data, entity, script, name.split(".")[0], skipped)
                out["fichiers"][name] = {"changements": places}
                if skipped:
                    out["a_la_main"].extend(name + " · " + p + " (envoie aussi à d'autres entités)" for p in skipped)
                if places and not dry:
                    with open(path + ".avant-tasker-" + stamp, "w", encoding="utf-8") as fh:
                        fh.write(text)
                    with open(path, "w", encoding="utf-8") as fh:
                        pyyaml.safe_dump(new, fh, allow_unicode=True, sort_keys=False, default_flow_style=False, width=4096)
                    out["fichiers"][name]["sauvegarde"] = name + ".avant-tasker-" + stamp
            # Elsewhere (packages, included files): said, not touched.
            import os
            root = cfg("")
            for base, dirs, files in os.walk(root):
                dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("custom_components", "deps", "tts", "www", "backups", "node_modules")]
                for fn in files:
                    if not fn.endswith((".yaml", ".yml")) or base == root.rstrip("/") and fn in ("automations.yaml", "scripts.yaml"):
                        continue
                    p = os.path.join(base, fn)
                    try:
                        with open(p, encoding="utf-8") as fh:
                            for i, line in enumerate(fh, 1):
                                if entity in line and "script.tasker_envoyer" not in line:
                                    out["a_la_main"].append(f"{os.path.relpath(p, root)}:{i}")
                    except (OSError, UnicodeDecodeError):
                        continue
            return out

        res = await hass.async_add_executor_job(_work)
        n = sum(len(v["changements"]) for v in res["fichiers"].values())
        if not dry and n:
            for dom in ("automation", "script"):
                try:
                    await hass.services.async_call(dom, "reload", blocking=True)
                except Exception as err:  # noqa: BLE001 - reported, the files are written
                    res.setdefault("erreurs", []).append(f"{dom}.reload : {err}")
        return {"ok": True, "dry_run": dry, "a_convertir" if dry else "converti": n, **res}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_TASKER_CONVERT, _convert, schema=TASKER_CONVERT_SCHEMA, supports_response=SupportsResponse.ONLY
    )


TRAFFIC_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-85, max=85)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=10): vol.All(vol.Coerce(float), vol.Range(min=1, max=50)),
    }
)
# Answers kept a minute per place (several screens, a card reloaded): the
# free key's daily quota goes to new places, not to the same question again.
TRAFFIC_CACHE_S = 60


def _car_users(hass: HomeAssistant) -> set[str]:
    """Users who may use the car's services (traffic, routes, guidance)
    without being administrators: the head unit's account."""
    out: set[str] = set()
    for entry in hass.config_entries.async_entries(DOMAIN):
        out |= {str(u) for u in {**entry.data, **entry.options}.get(CONF_CAR_USERS) or []}
    return out


def _async_register_car_service(hass: HomeAssistant, name: str, handler, schema, admin_seul=None) -> None:
    """Like an administrators' service, but also for the car's users.
    `admin_seul(data)` : les appels qu'un compte de la voiture n'a pas (lourds
    ou destructeurs), réservés aux administrateurs."""
    from homeassistant.exceptions import Unauthorized, UnknownUser

    async def _checked(call: ServiceCall) -> ServiceResponse:
        uid = call.context.user_id
        if uid:  # no user: an automation or Home Assistant itself, as for admin services
            user = await hass.auth.async_get_user(uid)
            if user is None:
                raise UnknownUser(context=call.context, permission="admin", user_id=uid)
            if not user.is_admin and user.id not in _car_users(hass):
                raise Unauthorized(context=call.context, permission="admin")
            if not user.is_admin and admin_seul is not None and admin_seul(call.data):
                raise Unauthorized(context=call.context, permission="admin")
        return await handler(call)

    hass.services.async_register(DOMAIN, name, _checked, schema=schema, supports_response=SupportsResponse.ONLY)


HERE_COUNT_KEY = "nives_here_count"


def _here_key(hass: HomeAssistant) -> str | None:
    """The HERE key set in Igor's options, or None."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        key = str({**entry.data, **entry.options}.get(CONF_HERE_KEY) or "").strip()
        if key:
            return key
    return None


def _here_take(hass: HomeAssistant, service: str) -> bool:
    """One HERE request more today, if the daily cap (Igor's options, 300 by
    default, 0: never) allows it — so the free allowance is never passed unseen."""
    cap = 300
    for entry in hass.config_entries.async_entries(DOMAIN):
        v = {**entry.data, **entry.options}.get(CONF_HERE_DAILY)
        if v is not None:
            try:
                cap = int(v)
            except (TypeError, ValueError):
                pass
    day = time.strftime("%Y-%m-%d")
    c = hass.data.get(HERE_COUNT_KEY)
    if not c or c.get("day") != day:
        c = hass.data[HERE_COUNT_KEY] = {"day": day, "n": 0, "by": {}, "cap": cap}
    c["cap"] = cap
    if c["n"] >= cap:
        return False
    c["n"] += 1
    c["by"][service] = c["by"].get(service, 0) + 1
    return True


async def _here_get(hass: HomeAssistant, service: str, url: str, params) -> tuple[int, Any]:
    """A GET to HERE within the cap: (status, body); (0, None) refused by the cap or unreachable."""
    if not _here_take(hass, service):
        return 0, None
    try:
        async with async_get_clientsession(hass).get(url, params=params, timeout=aiohttp.ClientTimeout(total=12)) as r:
            body = await r.json(content_type=None) if r.status == 200 else None
            if r.status != 200:
                _LOGGER.debug("HERE %s answered %s", service, r.status)
            return r.status, body
    except (aiohttp.ClientError, TimeoutError, ValueError):
        return 0, None


def _traffic_key(hass: HomeAssistant) -> str | None:
    """The TomTom key set in Igor's options, or None."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        key = str({**entry.data, **entry.options}.get(CONF_TRAFFIC_KEY) or "").strip()
        if key:
            return key
    return None


@callback
def _async_register_basemap(hass: HomeAssistant) -> None:
    """/api/nives/basemap/{z}/{x}/{y}.png: TomTom's dark raster map for the GPS
    card (`basemap: tomtom`), fetched with the key from Igor's options — the
    key never reaches a dashboard. 404 without a key. Recent tiles are kept in
    memory (the same streets every day), and the browser keeps them a week."""
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("basemap_view_registered"):
        return
    from collections import OrderedDict

    from aiohttp import web
    from homeassistant.components.http import HomeAssistantView

    from .traffic import basemap_urls, tile_ok

    cache: OrderedDict[tuple[int, int, int], bytes] = OrderedDict()
    state = {"first": 0}
    headers = {"Content-Type": "image/png", "Cache-Control": "private, max-age=604800"}

    class BasemapTileView(HomeAssistantView):
        url = "/api/nives/basemap/{z}/{x}/{y}.png"
        name = "api:nives:basemap"
        requires_auth = True

        async def get(self, request: web.Request, **_route: str) -> web.Response:
            try:
                z, x, y = (int(request.match_info[k]) for k in ("z", "x", "y"))
            except ValueError:
                return web.Response(status=400)
            if not tile_ok(z, x, y):
                return web.Response(status=400)
            key = _traffic_key(hass)
            if not key:
                return web.Response(status=404, text="clé TomTom absente des options d'Igor")
            hit = cache.get((z, x, y))
            if hit is not None:
                cache.move_to_end((z, x, y))
                return web.Response(body=hit, headers=headers)
            session = async_get_clientsession(hass)
            tried = []
            for i, url in basemap_urls(key, z, x, y, state["first"]):
                try:
                    async with session.get(url, timeout=aiohttp.ClientTimeout(total=10)) as r:
                        body = await r.read()
                        if r.status == 200 and body[:8] == b"\x89PNG\r\n\x1a\n":
                            state["first"] = i
                            cache[(z, x, y)] = body
                            while len(cache) > 600:
                                cache.popitem(last=False)
                            return web.Response(body=body, headers=headers)
                        why = body[:160].decode("utf-8", "replace").replace("\n", " ")
                        tried.append(f"adresse {i + 1} → {r.status} {r.headers.get('Content-Type', '')} {why}")
                except (aiohttp.ClientError, TimeoutError) as e:
                    tried.append(f"adresse {i + 1} → injoignable ({type(e).__name__})")
            # TomTom's own answers, said once per minute at most (the key never appears).
            now = time.monotonic()
            if now - state.get("logged", 0) > 60:
                state["logged"] = now
                _LOGGER.warning("Fond de carte TomTom refusé pour %s/%s/%s : %s", z, x, y, " | ".join(tried).replace(key, "***"))
            return web.Response(status=502, text="TomTom a refusé le fond de carte (voir le journal de Home Assistant)")

    # The 3D map (`basemap: tomtom-3d`, the phone): TomTom's vector style and
    # everything it asks for, relayed under /api/nives/tomtom/…, key added.
    from .traffic import STYLE_PATHS, relay_ok, rewrite_json, strip_key, with_key

    relay_cache: OrderedDict[str, tuple[bytes, str]] = OrderedDict()
    style_state = {"first": 0}
    prefix = "/api/nives/tomtom/"

    class TomTomRelayView(HomeAssistantView):
        url = "/api/nives/tomtom/{path:.+}"
        name = "api:nives:tomtom"
        requires_auth = True

        async def get(self, request: web.Request, **_route: str) -> web.Response:
            key = _traffic_key(hass)
            if not key:
                return web.Response(status=404, text="clé TomTom absente des options d'Igor")
            # The scheme the browser used (a reverse proxy says it in
            # X-Forwarded-Proto), not the one Home Assistant sees behind it.
            proto = (request.headers.get("X-Forwarded-Proto") or request.url.scheme).split(",")[0].strip()
            base = str(request.url.with_scheme(proto if proto in ("http", "https") else request.url.scheme).with_path(prefix).with_query(None))
            raw = request.rel_url.raw_path[len(prefix):]
            qs = request.rel_url.raw_query_string
            session = async_get_clientsession(hass)
            if raw == "style.json":
                n = len(STYLE_PATHS)
                order = [style_state["first"]] + [i for i in range(n) if i != style_state["first"]]
                tried = []
                for i in order:
                    try:
                        async with session.get(with_key(STYLE_PATHS[i], key), timeout=aiohttp.ClientTimeout(total=10)) as r:
                            text = await r.text()
                            if r.status == 200 and text.lstrip().startswith("{"):
                                style_state["first"] = i
                                return web.Response(text=rewrite_json(text, base), content_type="application/json",
                                                    headers={"Cache-Control": "private, max-age=3600"})
                            last = f"{r.status} {text[:160]}"
                            tried.append(f"style {i + 1} → {last}")
                    except (aiohttp.ClientError, TimeoutError) as e:
                        tried.append(f"style {i + 1} → injoignable ({type(e).__name__})")
                _LOGGER.warning("Carte 3D : TomTom n'a fourni aucun style : %s", " | ".join(tried).replace(key, "***"))
                return web.Response(status=502, text="TomTom a refusé le style 3D (voir le journal de Home Assistant)")
            if not relay_ok(raw):
                return web.Response(status=403)
            pq = raw + ("?" + strip_key(qs) if qs else "")
            hit = relay_cache.get(pq)
            if hit is not None:
                relay_cache.move_to_end(pq)
                return web.Response(body=hit[0], content_type=hit[1], headers={"Cache-Control": "private, max-age=86400"})
            try:
                async with session.get(with_key(pq, key), timeout=aiohttp.ClientTimeout(total=10)) as r:
                    body = await r.read()
                    ctype = (r.headers.get("Content-Type") or "application/octet-stream").split(";")[0].strip()
                    if r.status != 200:
                        return web.Response(status=r.status)
            except (aiohttp.ClientError, TimeoutError):
                return web.Response(status=504)
            if "json" in ctype:
                body = rewrite_json(body.decode("utf-8", "replace"), base).encode()
            relay_cache[pq] = (body, ctype)
            while len(relay_cache) > 1500:
                relay_cache.popitem(last=False)
            return web.Response(body=body, content_type=ctype, headers={"Cache-Control": "private, max-age=86400"})

    hass.http.register_view(BasemapTileView())
    hass.http.register_view(TomTomRelayView())

    # Which screen is this? The car's screen is the head unit's Home
    # Assistant ACCOUNT (Igor's options, « écran de la voiture »), checked
    # here on each request — not a flag in the browser, which anyone can
    # clear: on that account the screen locks without the owner's phone.
    class ScreenView(HomeAssistantView):
        url = "/api/nives/screen"
        name = "api:nives:screen"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            user = request.get("hass_user")
            cars = _car_users(hass)
            return web.json_response({"configured": bool(cars), "car": bool(user and user.id in cars),
                                      "admin": bool(user and user.is_admin)})

    hass.http.register_view(ScreenView())
    store["basemap_view_registered"] = True


@callback
def _async_register_traffic(hass: HomeAssistant) -> None:
    """`nives.traffic`: the live incidents for the GPS card (traffic.py).
    Administrators only, as every service that reaches out.
    Without a TomTom key: `{"enabled": false}`."""
    store = hass.data.setdefault(DOMAIN, {})
    if hass.services.has_service(DOMAIN, SERVICE_TRAFFIC):
        return

    from .traffic import INCIDENTS_URL, incidents_params, parse_incidents

    cache: dict[tuple, tuple[float, dict]] = {}

    async def _here_incidents(lat: float, lon: float, radius: float) -> dict | None:
        """HERE's incidents when TomTom has none to give (no key, refused, silent)."""
        from . import here

        hk = _here_key(hass)
        if not hk:
            return None
        status, body = await _here_get(hass, "incidents", here.INCIDENTS_URL, here.incidents_params(hk, lat, lon, radius))
        if status != 200 or body is None:
            return None
        return {"enabled": True, "incidents": here.parse_incidents(body), "source": "here"}

    async def _traffic(call: ServiceCall) -> ServiceResponse:
        lat, lon, radius = call.data["latitude"], call.data["longitude"], call.data["radius_km"]
        out = await _traffic_tomtom(call)
        if out.get("enabled") is False or out.get("error"):
            where = ("here", round(lat, 2), round(lon, 2), round(radius))
            hit = cache.get(where)
            if hit and time.monotonic() - hit[0] < TRAFFIC_CACHE_S:
                return hit[1]
            backup = await _here_incidents(lat, lon, radius)
            if backup is not None:
                cache[where] = (time.monotonic(), backup)
                return backup
        return out

    async def _traffic_tomtom(call: ServiceCall) -> dict:
        key = _traffic_key(hass)
        if not key:
            return {"enabled": False, "incidents": []}
        lat, lon, radius = call.data["latitude"], call.data["longitude"], call.data["radius_km"]
        # Within about a kilometre, the same box.
        where = (round(lat, 2), round(lon, 2), round(radius))
        now = time.monotonic()
        hit = cache.get(where)
        if hit and now - hit[0] < TRAFFIC_CACHE_S:
            return hit[1]
        session = async_get_clientsession(hass)
        try:
            async with session.get(
                INCIDENTS_URL, params=incidents_params(key, lat, lon, radius), timeout=aiohttp.ClientTimeout(total=10)
            ) as r:
                if r.status in (401, 403):
                    return {"enabled": True, "incidents": [], "error": "clé TomTom refusée"}
                if r.status != 200:
                    return {"enabled": True, "incidents": [], "error": f"TomTom a répondu {r.status}"}
                body = await r.json(content_type=None)
        except (aiohttp.ClientError, TimeoutError, ValueError):
            return {"enabled": True, "incidents": [], "error": "TomTom injoignable"}
        out = {"enabled": True, "incidents": parse_incidents(body)}
        for k in [k for k, v in cache.items() if now - v[0] >= TRAFFIC_CACHE_S]:
            cache.pop(k, None)
        cache[where] = (now, out)
        return out

    _async_register_car_service(hass, SERVICE_TRAFFIC, _traffic, TRAFFIC_SCHEMA)


ROUTE_SCHEMA = vol.Schema(
    {
        vol.Required("from"): vol.All(vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])),
        vol.Required("to"): vol.All(vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])),
        vol.Optional("heading"): vol.All(vol.Coerce(float), vol.Range(min=0, max=360)),
        vol.Optional("via", default=[]): vol.All(
            cv.ensure_list, vol.Length(max=3), [vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])]
        ),
        vol.Optional("avoid", default=[]): vol.All(
            cv.ensure_list, vol.Length(max=10), [vol.ExactSequence([vol.Coerce(float)] * 4)]
        ),
        # « éviter » : motorways, tollRoads, ferries, unpavedRoads, lowEmissionZones
        vol.Optional("avoid_types", default=[]): vol.All(cv.ensure_list, vol.Length(max=6), [cv.string]),
        vol.Optional("alternatives", default=0): vol.All(vol.Coerce(int), vol.Range(min=0, max=2)),
        # la façon de calculer : le plus rapide (défaut) ou le plus court
        vol.Optional("route_type", default="fastest"): vol.In(["fastest", "shortest"]),
        # le tracé de TomTom Orbis (la carte affichée), le reste de la route classique
        vol.Optional("orbis", default=True): cv.boolean,
        # le prix des péages de chaque itinéraire (HERE, si une clé HERE est donnée)
        vol.Optional("tolls", default=True): cv.boolean,
        # voiture, à pied, à vélo (TomTom, sinon HERE) ou en transports en commun (HERE)
        vol.Optional("mode", default="car"): vol.In(["car", "pedestrian", "bicycle", "transit"]),
    }
)


@callback
def _async_register_route(hass: HomeAssistant) -> None:
    """`nives.route`: a route that knows the traffic and goes round closed
    roads (TomTom Routing, the traffic key), for the GPS card. `from` and `to`
    are [lat, lon]; `avoid` boxes are [minLon, minLat, maxLon, maxLat].
    Administrators only. Without a key: `{"enabled": false}`."""
    if hass.services.has_service(DOMAIN, SERVICE_ROUTE):
        return

    from .traffic import avoid_body, onto_orbis, orbis_body, orbis_coords, orbis_params, orbis_url, parse_routes, route_params, route_url

    async def _orbis_line(session, key: str, a, b, via, route: dict, avoid_types, boxes) -> dict | None:
        """The same way on TomTom Orbis (the map shown), or None (the classic line stays)."""
        body = {**orbis_body(route["coords"]), **avoid_body(boxes)}
        try:
            async with session.post(
                orbis_url(tuple(a), tuple(b), via), params=orbis_params(key, avoid_types), json=body,
                timeout=aiohttp.ClientTimeout(total=12),
            ) as r:
                if r.status != 200:
                    _LOGGER.debug("Orbis routing answered %s", r.status)
                    return None
                line = orbis_coords(await r.json(content_type=None))
        except (aiohttp.ClientError, TimeoutError, ValueError):
            return None
        # Off the event loop: a long route is thousands of points.
        out = await hass.async_add_executor_job(onto_orbis, route, line)
        if out is None:
            _LOGGER.debug("Orbis line refused (not the same way: %s points)", len(line))
        return out

    toll_cache: dict = {}

    async def _tolls(routes: list[dict], a, b, avoid_types) -> None:
        """Each route's tolls' price from HERE (its own roads kept by points
        it must pass), cached 30 minutes per way: the 3-minute refreshes do
        not ask again."""
        from . import here

        hk = _here_key(hass)
        if not hk:
            return

        async def one(r: dict) -> None:
            if r.get("toll_eur") is not None:
                return
            sig = (round(b[0], 3), round(b[1], 3), round(float(r.get("distance") or 0) / 2000), tuple(sorted(avoid_types)), len(r.get("tolls") or []))
            hit = toll_cache.get(sig)
            if hit and time.monotonic() - hit[0] < 1800:
                r["toll_eur"] = hit[1]
                return
            if not r.get("tolls"):
                # The route has no toll stretch (TomTom says so): nothing to ask.
                r["toll_eur"] = 0.0
                return
            params = here.route_params(hk, tuple(a), tuple(b), here.shape_points(r.get("coords") or []), avoid_types)
            status, body = await _here_get(hass, "tolls", here.ROUTES_URL, params)
            t = here.toll_cost(body) if status == 200 else None
            if t is not None:
                r["toll_eur"] = t["eur"]
                toll_cache[sig] = (time.monotonic(), t["eur"])
                if len(toll_cache) > 100:
                    toll_cache.clear()

        await asyncio.gather(*(one(r) for r in routes[:3]))

    async def _here_route(a, b, via, avoid_types, mode: str = "car") -> dict | None:
        """The whole route from HERE, when TomTom gives none."""
        from . import here

        hk = _here_key(hass)
        if not hk:
            return None
        status, body = await _here_get(hass, "route", here.ROUTES_URL, here.route_params(hk, tuple(a), tuple(b), [tuple(v) for v in via], avoid_types, full=True, mode=mode))
        route = here.parse_route(body) if status == 200 and body else None
        if route:
            route["mode"] = mode
        return route

    async def _mapbox_route(a, b, via, avoid_types, mode: str = "car") -> dict | None:
        """Mapbox's route (with its own live traffic), the last backup."""
        from . import mapbox as MB
        from .const import CONF_MAPBOX_TOKEN

        token = ""
        for entry in hass.config_entries.async_entries(DOMAIN):
            token = token or str({**entry.data, **entry.options}.get(CONF_MAPBOX_TOKEN) or "").strip()
        if not token:
            return None
        pts = [tuple(a), *[tuple(v) for v in via], tuple(b)]
        try:
            async with async_get_clientsession(hass).get(MB.directions_url(pts, mode), params=MB.directions_params(token, mode, avoid_types),
                                                         timeout=aiohttp.ClientTimeout(total=15)) as r:
                if r.status != 200:
                    return None
                route = MB.parse_route(await r.json(content_type=None))
        except (aiohttp.ClientError, TimeoutError, ValueError):
            return None
        if route:
            route["mode"] = mode
        return route

    async def _transit(a, b, alternatives: int) -> dict:
        """Public transport, leaving now (HERE Public Transit, the HERE key)."""
        from . import here

        hk = _here_key(hass)
        if not hk:
            return {"enabled": False, "ok": False, "error": "transports en commun : clé HERE absente (options d'Igor)"}
        status, body = await _here_get(hass, "transit", here.TRANSIT_URL, here.transit_params(hk, tuple(a), tuple(b), alternatives))
        if status in (401, 403):
            return {"enabled": True, "ok": False, "error": "clé HERE refusée"}
        routes = here.parse_transit(body) if status == 200 and body else []
        if not routes:
            return {"enabled": True, "ok": False, "error": "pas de transports en commun pour ce trajet"}
        return {"enabled": True, "ok": True, "route": routes[0], "routes": routes, "source": "here"}

    async def _route(call: ServiceCall) -> ServiceResponse:
        a, b, mode = call.data["from"], call.data["to"], call.data["mode"]
        if mode == "transit":
            return await _transit(a, b, call.data["alternatives"])
        out = await _route_tomtom(call)
        if out.get("ok"):
            for r in out["routes"]:
                r["mode"] = mode
            if call.data["tolls"] and mode == "car":
                await _tolls(out["routes"], a, b, call.data["avoid_types"])
                out["route"] = out["routes"][0]
            return out
        # TomTom without a key, refusing or silent: HERE's route (no traffic stretches).
        backup = await _here_route(a, b, call.data["via"], call.data["avoid_types"], mode)
        if backup:
            return {"enabled": True, "ok": True, "route": backup, "routes": [backup], "source": "here"}
        # HERE silent too: Mapbox (its own live traffic).
        backup = await _mapbox_route(a, b, call.data["via"], call.data["avoid_types"], mode)
        if backup:
            return {"enabled": True, "ok": True, "route": backup, "routes": [backup], "source": "mapbox"}
        return out

    async def _route_tomtom(call: ServiceCall) -> dict:
        key = _traffic_key(hass)
        if not key:
            return {"enabled": False}
        a, b = call.data["from"], call.data["to"]
        via = [tuple(v) for v in call.data["via"]]
        if not all(-85 <= p[0] <= 85 and -180 <= p[1] <= 180 for p in (a, b, *via)):
            return {"enabled": True, "ok": False, "error": "position invalide"}
        body = avoid_body(call.data["avoid"])
        session = async_get_clientsession(hass)
        try:
            async with session.request(
                "POST" if body else "GET",
                route_url(tuple(a), tuple(b), via),
                params=route_params(key, call.data.get("heading"), call.data["avoid_types"], call.data["alternatives"], call.data["route_type"], call.data["mode"]),
                json=body or None,
                timeout=aiohttp.ClientTimeout(total=15),
            ) as r:
                if r.status in (401, 403):
                    return {"enabled": True, "ok": False, "error": "clé TomTom refusée"}
                if r.status != 200:
                    return {"enabled": True, "ok": False, "error": f"TomTom a répondu {r.status}"}
                data = await r.json(content_type=None)
        except (aiohttp.ClientError, TimeoutError, ValueError):
            return {"enabled": True, "ok": False, "error": "TomTom injoignable"}
        routes = parse_routes(data)
        if not routes:
            return {"enabled": True, "ok": False, "error": "pas d'itinéraire"}
        # The line drawn from TomTom Orbis (the map shown), the rest classic.
        if call.data["orbis"] and call.data["mode"] == "car":
            better = await _orbis_line(session, key, a, b, via, routes[0], call.data["avoid_types"], call.data["avoid"])
            if better:
                routes[0] = better
        return {"enabled": True, "ok": True, "route": routes[0], "routes": routes}

    _async_register_car_service(hass, SERVICE_ROUTE, _route, ROUTE_SCHEMA)


HERE_POINT_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("limit", default=6): vol.All(vol.Coerce(int), vol.Range(min=1, max=20)),
    }
)


@callback
def _async_register_here(hass: HomeAssistant) -> None:
    """HERE's extras: the weather and the car parks at a point (a destination),
    and a check of every HERE service with the key (here_check: which answer,
    today's count against the daily cap)."""
    if hass.services.has_service(DOMAIN, SERVICE_HERE_CHECK):
        return
    from . import here

    weather_cache: dict = {}

    async def _weather(call: ServiceCall) -> ServiceResponse:
        hk = _here_key(hass)
        if not hk:
            return {"enabled": False}
        lat, lon = call.data["latitude"], call.data["longitude"]
        where = (round(lat, 2), round(lon, 2))
        hit = weather_cache.get(where)
        if hit and time.monotonic() - hit[0] < 1800:
            return hit[1]
        status, body = await _here_get(hass, "weather", here.WEATHER_URL, here.weather_params(hk, lat, lon))
        w = here.parse_weather(body) if status == 200 else None
        out = {"enabled": True, "ok": bool(w), **(w or {"error": f"HERE a répondu {status}" if status else "HERE injoignable ou plafond du jour atteint"})}
        if w:
            if len(weather_cache) > 50:
                weather_cache.clear()
            weather_cache[where] = (time.monotonic(), out)
        return out

    async def _parking(call: ServiceCall) -> ServiceResponse:
        hk = _here_key(hass)
        if not hk:
            return {"enabled": False}
        lat, lon = call.data["latitude"], call.data["longitude"]
        status, body = await _here_get(hass, "parking", here.DISCOVER_URL, here.discover_params(hk, "parking", lat, lon, call.data["limit"]))
        if status != 200 or body is None:
            return {"enabled": True, "ok": False, "error": f"HERE a répondu {status}" if status else "HERE injoignable ou plafond du jour atteint"}
        return {"enabled": True, "ok": True, "parkings": here.parse_places(body)}

    async def _check(call: ServiceCall) -> ServiceResponse:
        """Each HERE service asked once around a point (Paris by default):
        what answers with this key, and today's count."""
        hk = _here_key(hass)
        if not hk:
            return {"enabled": False, "note": "aucune clé HERE dans les options d'Igor"}
        lat, lon = call.data.get("latitude", 48.8566), call.data.get("longitude", 2.3522)
        dest = (lat - 0.25, lon + 0.35)
        tests = {
            "itinéraire et péages": (here.ROUTES_URL, here.route_params(hk, (lat, lon), dest, full=True)),
            "incidents de trafic": (here.INCIDENTS_URL, here.incidents_params(hk, lat, lon, 5)),
            "recherche (parkings)": (here.DISCOVER_URL, here.discover_params(hk, "parking", lat, lon, 2)),
            "géocodage": (here.GEOCODE_URL, {"q": "Tour Eiffel, Paris", "apikey": hk}),
            "météo": (here.WEATHER_URL, here.weather_params(hk, lat, lon)),
        }
        out = {}
        for name, (url, params) in tests.items():
            status, body = await _here_get(hass, "check", url, params)
            if name == "itinéraire et péages" and body:
                r = here.parse_route(body)
                out[name] = {"status": status, "ok": bool(r), "km": round(r["distance"] / 1000, 1) if r else None, "péages_eur": r["toll_eur"] if r else None}
            else:
                out[name] = {"status": status, "ok": status == 200 and body is not None}
        return {"enabled": True, "services": out, "today": hass.data.get(HERE_COUNT_KEY)}

    route_wx: dict = {}

    async def _route_weather(call: ServiceCall) -> ServiceResponse:
        """The weather along a route, each point at the hour the car will pass
        it (points: [[lat, lon, epoch_s], …], up to 12): what troubles the
        driving (rain, snow, ice, fog, storm, wind), and the arrival's. A
        point's forecast is kept 30 minutes (points 10 km apart share one)."""
        hk = _here_key(hass)
        if not hk:
            return {"enabled": False}

        async def one(p) -> dict:
            lat, lon, eta = float(p[0]), float(p[1]), float(p[2])
            where = (round(lat, 1), round(lon, 1))
            hit = route_wx.get(where)
            if hit and time.monotonic() - hit[0] < 1800:
                w = hit[1]
            else:
                status, body = await _here_get(hass, "route_weather", here.WEATHER_URL, here.weather_params(hk, lat, lon))
                w = here.parse_weather(body) if status == 200 else None
                if w:
                    if len(route_wx) > 200:
                        route_wx.clear()
                    route_wx[where] = (time.monotonic(), w)
            x = here.at_time(w, eta) if w else None
            return {"lat": lat, "lon": lon, "eta": eta, "ok": bool(x), "weather": x, "hazard": here.hazard(x)}

        pts = await asyncio.gather(*(one(p) for p in call.data["points"]))
        return {"enabled": True, "points": list(pts)}

    _async_register_car_service(hass, SERVICE_HERE_ROUTE_WEATHER, _route_weather, vol.Schema({
        vol.Required("points"): vol.All(cv.ensure_list, vol.Length(min=1, max=12),
                                        [vol.ExactSequence([vol.Coerce(float), vol.Coerce(float), vol.Coerce(float)])]),
    }))
    _async_register_car_service(hass, SERVICE_HERE_WEATHER, _weather, HERE_POINT_SCHEMA)
    _async_register_car_service(hass, SERVICE_HERE_PARKING, _parking, HERE_POINT_SCHEMA)
    _async_register_car_service(hass, SERVICE_HERE_CHECK, _check, vol.Schema({
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
    }))


def _car_settings(hass: HomeAssistant) -> tuple[str | None, str | None]:
    for entry in hass.config_entries.async_entries(DOMAIN):
        opts = {**entry.data, **entry.options}
        if opts.get(CONF_CAR_TRACKER) or opts.get(CONF_CAR_DESTINATION):
            return opts.get(CONF_CAR_TRACKER), opts.get(CONF_CAR_DESTINATION)
    return None, None


CAR_LIVE = "device_tracker.igor_voiture"


def _car_state(hass: HomeAssistant, entity_id: str | None) -> Any:
    """The car's freshest word: the head unit's own GPS (Igor's map there,
    device_tracker.igor_voiture) when newer than the car's tracker (GPS
    Logger), else the tracker."""
    st = hass.states.get(entity_id) if entity_id else None
    live = hass.states.get(CAR_LIVE) if entity_id != CAR_LIVE else None
    if live is not None and live.attributes.get("latitude") is not None and (st is None or live.last_updated > st.last_updated):
        return live
    return st


def _car_position(hass: HomeAssistant, entity_id: str | None) -> list[float] | None:
    """[lon, lat] of the car (the freshest of the head unit's GPS and its
    tracker; or a sensor with location: [lat, lon])."""
    st = _car_state(hass, entity_id) if entity_id and entity_id.startswith("device_tracker.") else (hass.states.get(entity_id) if entity_id else None)
    if st is None:
        return None
    a = st.attributes
    lat, lon = a.get("latitude"), a.get("longitude")
    if lat is None and isinstance(a.get("location"), (list, tuple)) and len(a["location"]) == 2:
        lat, lon = a["location"]
    try:
        return [float(lon), float(lat)]
    except (TypeError, ValueError):
        return None


CAR_GO_SCHEMA = vol.Schema(
    {
        vol.Optional("query"): vol.All(cv.string, vol.Length(max=200)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("name"): vol.All(cv.string, vol.Length(max=80)),
        # The place's number when the driver chose among other_matches.
        vol.Optional("choice"): vol.All(vol.Coerce(int), vol.Range(min=1, max=5)),
        vol.Optional("stop", default=False): cv.boolean,
        # « sans autoroute », « sans péage » : motorways, tolls, ferries
        vol.Optional("avoid", default=[]): vol.All(cv.ensure_list, [vol.In(["motorways", "tolls", "ferries"])]),
        # The trip under way again, with `avoid`.
        vol.Optional("reroute", default=False): cv.boolean,
    }
)
CAR_NEARBY_SCHEMA = vol.Schema(
    {
        vol.Required("kind"): vol.All(cv.string, vol.Length(max=60)),
        vol.Optional("count", default=3): vol.All(vol.Coerce(int), vol.Range(min=1, max=15)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
    }
)
CAR_STOP_SCHEMA = vol.Schema(
    {
        vol.Optional("choice"): vol.All(vol.Coerce(int), vol.Range(min=1, max=5)),
        vol.Optional("query"): vol.All(cv.string, vol.Length(max=200)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("name", default="étape"): vol.All(cv.string, vol.Length(max=80)),
    }
)
CAR_SEARCH_SCHEMA = vol.Schema(
    {
        vol.Required("query"): vol.All(cv.string, vol.Length(max=200)),
        vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("limit", default=6): vol.All(vol.Coerce(int), vol.Range(min=1, max=10)),
    }
)
CAR_FIX_DUPLICATES_SCHEMA = vol.Schema(
    {
        vol.Optional("dry_run", default=True): cv.boolean,
        vol.Optional("match", default="peugeot_407"): vol.All(cv.string, vol.Length(min=3, max=60)),
    }
)
ROUTE_ALONG_SCHEMA = vol.Schema(
    {
        vol.Required("points"): vol.All(cv.ensure_list, vol.Length(min=2, max=400), [vol.ExactSequence([vol.Coerce(float), vol.Coerce(float)])]),
        vol.Optional("fuel", default=True): cv.boolean,
    }
)
CAR_CAMERAS_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=15): vol.All(vol.Coerce(float), vol.Range(min=1, max=50)),
    }
)
CAR_LIMIT_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("heading"): vol.All(vol.Coerce(float), vol.Range(min=0, max=360)),
    }
)
CAR_POIS_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=3): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=20)),
        vol.Optional("kinds", default="fuel,rest"): vol.All(cv.string, vol.Length(max=400)),
    }
)
CAR_FUEL_SCHEMA = vol.Schema(
    {
        vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        vol.Optional("radius_km", default=3): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=20)),
    }
)
CAR_RADARS_KEY = "nives_car_radars"
CAR_LAST_KEY = "nives_car_last"
CAR_GO_KEY = "nives_car_go"
CAR_LAST_S = 1200


@callback
def _async_register_car(hass: HomeAssistant) -> None:
    """`nives.car_go`, `nives.car_nearby`, `nives.car_stop`: Igor guides the
    car (car.py), through the GPS card's destination input_text. The car is
    set in Igor's options. Administrators only (it is where the car goes)."""
    if hass.services.has_service(DOMAIN, SERVICE_CAR_GO):
        return
    from homeassistant.util import dt as dt_util

    from .car import (
        HOME_WORDS, KINDS, RADARS_URL, SMALL_WORDS, TOMTOM_KINDS, Car, fold, format_destination, kind_of, parse_destination, parse_radars, pick_place, radars_near,
    )
    from .car import haversine_m as car_haversine
    from .car import duplicate_pairs

    async def _fetch(method: str, url: str, params: dict | None, data, json_body=None):
        session = async_get_clientsession(hass)
        async with session.request(
            method, url, params=params, data=data, json=json_body,
            headers={"User-Agent": "Igor (Home Assistant)", "Accept": "application/json"},
            timeout=aiohttp.ClientTimeout(total=25),
        ) as r:
            if r.status != 200:
                # A refusal says why in its body — the portal's JSON names the
                # clause, a gatekeeper's HTML names itself. Read it before the
                # with closes the response, and carry the head of it along.
                try:
                    body = (await r.text())[:200].replace("\n", " ").strip()
                except Exception:  # noqa: BLE001 - a body that will not read
                    body = ""
                raise RuntimeError(f"{url} answered {r.status}: {body}")
            return await r.json(content_type=None)

    car = Car(_fetch, lambda: _traffic_key(hass))
    hass.data.setdefault(DOMAIN, {})["car_client"] = car

    def _setup() -> tuple[str | None, str | None, dict | None]:
        tracker, dest_entity = _car_settings(hass)
        if not tracker or not dest_entity:
            return None, None, {"ok": False, "error": "la voiture n'est pas réglée : choisir sa position et sa destination dans les options d'Igor"}
        if hass.states.get(dest_entity) is None:
            return None, None, {"ok": False, "error": f"{dest_entity} n'existe pas"}
        return tracker, dest_entity, None

    async def _write(dest_entity: str, value: str) -> None:
        await hass.services.async_call("input_text", "set_value", {"entity_id": dest_entity, "value": value}, blocking=True)

    def _zone(query: str) -> dict | None:
        q = fold(query)
        if q in HOME_WORDS or q.removeprefix("a ").removeprefix("la ") in HOME_WORDS:
            st = hass.states.get("zone.home")
            if st:
                return {"lat": st.attributes["latitude"], "lon": st.attributes["longitude"], "name": "Maison"}
        # A zone wins when the query IS the zone, the small words apart (« à
        # Orléans », « vers la maison ») — never when the query only contains
        # it (« 19 rue de Pathé à Orléans », « porte d'Orléans à Paris »): the
        # place said must reach the search, the town never swallows it here.
        said = {w for w in q.split() if w not in SMALL_WORDS}
        if not said:
            return None
        for st in hass.states.async_all("zone"):
            name = str(st.attributes.get("friendly_name") or st.object_id)
            nw = {w for w in fold(name).split() if w not in SMALL_WORDS}
            if nw and nw == said:
                _LOGGER.info("car: la zone « %s » répond à « %s »", name, query)
                return {"lat": st.attributes["latitude"], "lon": st.attributes["longitude"], "name": name}
        return None

    async def _go(call: ServiceCall) -> ServiceResponse:
        tracker, dest_entity, err = _setup()
        if err:
            return err
        if call.data["stop"]:
            await _write(dest_entity, "")
            return {"ok": True, "stopped": True}
        here = _car_position(hass, tracker)
        avoid = call.data["avoid"]
        choice = call.data.get("choice")
        if choice:
            at, found = hass.data.get(CAR_GO_KEY) or (0.0, [])
            if not found or time.monotonic() - at > CAR_LAST_S or choice > len(found):
                return {"ok": False, "error": "la liste des lieux proposés est périmée : redemander le lieu"}
            dest = found[choice - 1]
        elif call.data["reroute"] and not call.data.get("query"):
            now_dest = parse_destination(hass.states.get(dest_entity).state)
            if not now_dest:
                return {"ok": False, "error": "pas de trajet en cours"}
            await _write(dest_entity, format_destination(now_dest, now_dest.get("via") or [], avoid))
            out = {"ok": True, "rerouted": True, "destination": now_dest["name"], "avoiding": avoid}
            out.update(await _trip(here, now_dest, avoid))
            return out
        elif call.data.get("latitude") is not None and call.data.get("longitude") is not None:
            dest = {"lat": call.data["latitude"], "lon": call.data["longitude"], "name": call.data.get("name") or "destination"}
        else:
            query = str(call.data.get("query") or "").strip()
            if not query:
                return {"ok": False, "error": "où aller ?"}
            dest = _zone(query)
            if dest is None:
                try:
                    found = await car.geocode(query, here)
                except Exception:  # noqa: BLE001 - no internet, busy
                    return {"ok": False, "error": "recherche de lieu impossible (pas d'internet ?)"}
                if not found:
                    return {"ok": False, "error": f"aucun lieu trouvé pour « {query} »"}
                dest, ask = pick_place(query, found)
                _LOGGER.info("car_go « %s » → %s (%s)", query, dest.get("name"), dest.get("address") or "")
                # Several places of the same name (two « rue du Saucisson »),
                # or a street named in several towns: the driver chooses
                # (choice: n). A town, a single match: goes at once, no question.
                if ask or any(fold(p.get("name") or "") == fold(dest.get("name") or "") for p in found[1:]):
                    # Nothing is written while the driver has not chosen: the
                    # car must not be sent to the town's middle in the meantime.
                    hass.data[CAR_GO_KEY] = (time.monotonic(), (ask or found)[:5])
                    return {"ok": True, "asked": True,
                            "other_matches": [f"{i + 1}. {p['name']} ({p['address']})" for i, p in enumerate((ask or found)[:4])]}
        await _write(dest_entity, format_destination(dest, (), avoid))
        out: dict = {"ok": True, "destination": {k: dest.get(k) for k in ("name", "address", "lat", "lon") if dest.get(k) is not None}}
        if avoid:
            out["avoiding"] = avoid
        if here:
            try:
                r = await car.route([here, [dest["lon"], dest["lat"]]], steps=False)
            except Exception:  # noqa: BLE001
                r = None
            if r:
                out["distance_km"] = round(r["distance"] / 1000, 1)
                out["minutes"] = round(r["duration"] / 60)
                out["arrival"] = dt_util.as_local(dt_util.now() + timedelta(seconds=r["duration"])).strftime("%H:%M")
        else:
            out["note"] = "position de la voiture inconnue : le GPS calculera l'itinéraire dès qu'il l'aura"
        return out

    async def _nearby(call: ServiceCall) -> ServiceResponse:
        tracker, dest_entity, err = _setup()
        if err:
            return err
        kind = kind_of(call.data["kind"])
        if not kind:
            return {"ok": False, "error": "je ne sais pas chercher ça", "kinds": sorted(KINDS)}
        here = _car_position(hass, tracker)
        # The map's own word wins when it comes: the card follows the tracker
        # it was given (the phone, a fallback) and knows where the car is
        # before the configured one says anything — a search refused for a
        # sleeping tracker was a search refused in the middle of the road.
        if call.data.get("latitude") is not None and call.data.get("longitude") is not None:
            here = [float(call.data["longitude"]), float(call.data["latitude"])]
        if not here:
            return {"ok": False, "error": "position de la voiture inconnue"}
        dest = parse_destination(hass.states.get(dest_entity).state)
        try:
            out = await car.nearby(kind, here, dest, call.data["count"])
        except Exception:  # noqa: BLE001 - busy services
            return {"ok": False, "error": "recherche impossible pour l'instant (service OpenStreetMap occupé ou pas d'internet)"}
        # Kept 20 minutes, so « oui, la première » can become a stop (choice: 1).
        for i, p in enumerate(out.get("places") or [], 1):
            p["choice"] = i
        hass.data[CAR_LAST_KEY] = (time.monotonic(), out.get("places") or [])
        return out

    async def _stop(call: ServiceCall) -> ServiceResponse:
        tracker, dest_entity, err = _setup()
        if err:
            return err
        if call.data.get("latitude") is not None and call.data.get("longitude") is not None:
            stop = {"lat": call.data["latitude"], "lon": call.data["longitude"], "name": call.data["name"]}
        elif str(call.data.get("query") or "").strip():
            query = str(call.data["query"]).strip()
            here = _car_position(hass, tracker)
            stop = _zone(query)
            if stop is None:
                try:
                    found = await car.geocode(query, here)
                except Exception:  # noqa: BLE001 - no internet, busy
                    return {"ok": False, "error": "recherche de lieu impossible (pas d'internet ?)"}
                if not found:
                    return {"ok": False, "error": f"aucun lieu trouvé pour « {query} »"}
                stop, ask = pick_place(query, found)
                # Several places of the same name, or a street named in several
                # towns: nothing is added until the driver chose (car_stop
                # again, choice: n).
                if ask or any(fold(p.get("name") or "") == fold(stop.get("name") or "") for p in found[1:]):
                    hass.data[CAR_GO_KEY] = (time.monotonic(), (ask or found)[:5])
                    return {"ok": False, "ambiguous": True,
                            "other_matches": [f"{i + 1}. {p['name']} ({p['address']})" for i, p in enumerate((ask or found)[:4])],
                            "note": "plusieurs lieux du même nom : demander lequel, puis car_stop avec choice"}
        else:
            at, places = hass.data.get(CAR_LAST_KEY) or (0, [])
            n = call.data.get("choice") or 1
            if not places or time.monotonic() - at > CAR_LAST_S or n > len(places):
                return {"ok": False, "error": "aucun lieu proposé récemment : chercher d'abord (car_nearby)"}
            p = places[n - 1]
            stop = {"lat": p["lat"], "lon": p["lon"], "name": p["name"]}
        dest = parse_destination(hass.states.get(dest_entity).state)
        if not dest:
            await _write(dest_entity, format_destination(stop))
            return {"ok": True, "guided_to": stop["name"], "note": "pas d'itinéraire en cours : c'est la destination"}
        # One more stop on the way (at most three), unless it is already one.
        via = list(dest.get("via") or [])
        if any(car_haversine([v["lon"], v["lat"]], [stop["lon"], stop["lat"]]) < 50 for v in via):
            return {"ok": True, "stop": stop["name"], "then": dest["name"], "note": "déjà une étape"}
        if len(via) >= 3:
            return {"ok": False, "error": "déjà trois étapes : en retirer une d'abord"}
        via.append(stop)
        await _write(dest_entity, format_destination(dest, via))
        out = {"ok": True, "stop": stop["name"], "then": dest["name"], "stops": [v.get("name") or "étape" for v in via]}
        here = _car_position(hass, tracker)
        if here:
            try:
                r = await car.route([here] + [[v["lon"], v["lat"]] for v in via] + [[dest["lon"], dest["lat"]]], steps=False)
            except Exception:  # noqa: BLE001
                r = None
            if r:
                out["minutes_total"] = round(r["duration"] / 60)
                out["arrival"] = dt_util.as_local(dt_util.now() + timedelta(seconds=r["duration"])).strftime("%H:%M")
        return out

    async def _trip(here, dest: dict, avoid) -> dict:
        """What is left of the way: TomTom's route with its traffic (a key), else OSRM's."""
        if not here:
            return {"note": "position de la voiture inconnue"}
        from .traffic import parse_routes, route_params, route_url

        key = _traffic_key(hass)
        via = [(v["lat"], v["lon"]) for v in dest.get("via") or []]
        types = [{"motorways": "motorways", "tolls": "tollRoads", "tollRoads": "tollRoads", "ferries": "ferries"}[a] for a in avoid if a in ("motorways", "tolls", "tollRoads", "ferries")]
        r = None
        if key:
            try:
                session = async_get_clientsession(hass)
                async with session.get(
                    route_url((here[1], here[0]), (dest["lat"], dest["lon"]), via),
                    params=route_params(key, None, types), timeout=aiohttp.ClientTimeout(total=15),
                ) as resp:
                    found = parse_routes(await resp.json(content_type=None)) if resp.status == 200 else []
                    r = found[0] if found else None
            except Exception:  # noqa: BLE001
                r = None
        if r:
            # Metres from the car to each point of the way.
            cum = [0.0]
            for i in range(1, len(r["coords"])):
                cum.append(cum[-1] + car_haversine(r["coords"][i - 1], r["coords"][i]))
            ahead = lambda idx: round(cum[min(idx, len(cum) - 1)] / 1000, 1)  # noqa: E731
            out = {
                "distance_km": round(r["distance"] / 1000, 1),
                "minutes": round(r["duration"] / 60),
                "arrival": dt_util.as_local(dt_util.now() + timedelta(seconds=r["duration"])).strftime("%H:%M"),
                "traffic_delay_min": round(r["delay"] / 60),
                "jams": [{"in_km": ahead(j["start"]), "length_km": round((cum[min(j["end"], len(cum) - 1)] - cum[min(j["start"], len(cum) - 1)]) / 1000, 1), "delay_min": round(j["delay"] / 60)} for j in r["jams"][:4]],
                "next_toll_km": ahead(r["tolls"][0][0]) if r["tolls"] else None,
                "next_tunnel_km": ahead(r["tunnels"][0][0]) if r["tunnels"] else None,
                "next_ferry_km": ahead(r["ferries"][0][0]) if r["ferries"] else None,
                "source": "tomtom",
            }
            return {k: v for k, v in out.items() if v is not None}
        try:
            o = await car.route([here, *[[v[1], v[0]] for v in via], [dest["lon"], dest["lat"]]], steps=False)
        except Exception:  # noqa: BLE001
            o = None
        if not o:
            return {}
        return {"distance_km": round(o["distance"] / 1000, 1), "minutes": round(o["duration"] / 60),
                "arrival": dt_util.as_local(dt_util.now() + timedelta(seconds=o["duration"])).strftime("%H:%M"), "source": "osrm"}

    async def _status(call: ServiceCall) -> ServiceResponse:
        tracker, dest_entity, err = _setup()
        if err:
            return err
        dest = parse_destination(hass.states.get(dest_entity).state)
        if not dest:
            return {"ok": True, "guided": False, "note": "aucun trajet en cours"}
        out = {"ok": True, "guided": True, "destination": dest["name"], "stops": [v["name"] for v in dest.get("via") or []], "avoiding": dest.get("avoid") or []}
        out.update(await _trip(_car_position(hass, tracker), dest, dest.get("avoid") or []))
        return out

    async def _search(call: ServiceCall) -> ServiceResponse:
        """Places for the GPS card's search: near the car first."""
        tracker, _dest = _car_settings(hass)
        if call.data.get("latitude") is not None and call.data.get("longitude") is not None:
            here = [call.data["longitude"], call.data["latitude"]]
        else:
            here = _car_position(hass, tracker)
        query = call.data["query"].strip()
        if not query:
            return {"ok": True, "results": []}
        zone = _zone(query)
        try:
            found = await car.geocode(query, here, call.data["limit"])
        except Exception:  # noqa: BLE001
            return {"ok": False, "error": "recherche impossible (pas d'internet ?)", "results": []}
        if zone:
            found.insert(0, {**zone, "address": "zone Home Assistant"})
        for p in found:
            p.pop("settlement", None)
            if here:
                p["distance_km"] = round(car_haversine(here, (p["lon"], p["lat"])) / 1000, 1)
        return {"ok": True, "source": car.last_source, "results": found}

    limit_cache: dict[tuple, tuple[float, dict]] = {}

    async def _limit(call: ServiceCall) -> ServiceResponse:
        """The road's limit from TomTom, where OpenStreetMap has none."""
        key = _traffic_key(hass)
        if not key:
            return {"enabled": False}
        lat, lon, heading = call.data["latitude"], call.data["longitude"], call.data.get("heading")
        where = (round(lat, 4), round(lon, 4), None if heading is None else int(heading) // 45)
        now = time.monotonic()
        hit = limit_cache.get(where)
        if hit and now - hit[0] < 600:
            return hit[1]
        try:
            limit = await car.speed_limit(lat, lon, heading, key)
        except Exception:  # noqa: BLE001
            return {"enabled": True, "ok": False}
        # The town there too: the head unit's junction view names the town
        # the road the car leaves goes on to.
        out = {"enabled": True, "ok": True, "limit": limit, "town": getattr(car, "last_town", "") or ""}
        if len(limit_cache) > 500:
            limit_cache.clear()
        limit_cache[where] = (now, out)
        return out

    async def _radars() -> list[dict]:
        """France's official camera list, read once a week and kept on disk."""
        from homeassistant.helpers.storage import Store

        cache = hass.data.setdefault(CAR_RADARS_KEY, {"at": 0.0, "items": None, "store": Store(hass, 1, "nives_radars"), "tried": 0.0})
        now = time.time()
        if cache["items"] is None:
            saved = await cache["store"].async_load() or {}
            cache["items"] = saved.get("items") or []
            cache["at"] = float(saved.get("at") or 0)
        if now - cache["at"] > 7 * 86400 and now - cache["tried"] > 600:
            cache["tried"] = now
            try:
                items = parse_radars(await _fetch("GET", RADARS_URL, None, None))
            except Exception:  # noqa: BLE001 - no internet: the list kept
                items = []
            if len(items) > 500:
                cache["items"], cache["at"] = items, now
                await cache["store"].async_save({"at": now, "items": items})
        return cache["items"]

    async def _cameras(call: ServiceCall) -> ServiceResponse:
        items = await _radars()
        near = radars_near(items, call.data["latitude"], call.data["longitude"], call.data["radius_km"] * 1000)
        return {"ok": True, "source": "securite-routiere.gouv.fr", "known": len(items), "cameras": near[:400]}

    async def _pois(call: ServiceCall) -> ServiceResponse:
        """The places of a few kinds around a point, TomTom's (the map's own
        source, the same network as the roads drawn): one ask a kind, nothing
        when the key is missing — the card then reads OpenStreetMap itself."""
        key = _traffic_key(hass)
        if not key:
            return {"ok": False, "error": "pas de clé TomTom"}
        lat, lon = call.data["latitude"], call.data["longitude"]
        radius = int(call.data["radius_km"] * 1000)
        asked = [k.strip() for k in str(call.data.get("kinds") or "").split(",") if k.strip()]
        # Every kind asked is served (twenty-eight today): one small ask a kind,
        # TomTom answers lightly.
        kinds = [k for k in asked if k in TOMTOM_KINDS]
        out, failed = [], 0
        for k in kinds:
            try:
                found = await car.tomtom_near(k, [lon, lat], key, radius=radius, limit=30)
            except Exception:  # noqa: BLE001 - busy, refused: this kind stays silent
                failed += 1
                found = []
            for p in found:
                out.append({"id": "tt" + str(p.get("id") or f"{p['lat']:.5f},{p['lon']:.5f}"), "kind": k,
                            "lat": p["lat"], "lon": p["lon"], "label": str(p.get("brand") or p.get("name") or "")[:18],
                            "brand": str(p.get("brand") or "")[:40]})
        # Every kind refused is not an empty square: said so (ok False), the
        # card reads OpenStreetMap itself instead of keeping a month of
        # nothing; some kinds refused is said too (failed), and the card asks
        # the square again within the ten minutes.
        if kinds and failed == len(kinds):
            return {"ok": False, "error": "TomTom a refusé les %d genres demandés" % failed}
        return {"ok": True, "source": "tomtom", "kinds": kinds, "failed": failed, "pois": out}

    fuel_cache: dict[tuple, tuple[float, list]] = {}

    async def _fuel(call: ServiceCall) -> ServiceResponse:
        """The fuel prices of the stations around a point, from the Ministry's
        instant flux (data.economie.gouv.fr, free, no key): kept ten minutes,
        the flux itself is only ten minutes old."""
        lat, lon = call.data["latitude"], call.data["longitude"]
        radius = int(call.data["radius_km"] * 1000)
        where = (round(lat, 3), round(lon, 3), radius)
        now = time.monotonic()
        hit = fuel_cache.get(where)
        if hit and now - hit[0] < 600:
            return {"ok": True, "source": "data.economie.gouv.fr", "stations": hit[1]}
        try:
            stations = await car.fuel(lat, lon, radius)
        except Exception as err:  # noqa: BLE001 - portal busy, moved, unreachable
            # The portal's URL is a hundred and twenty characters of nothing:
            # the reason stands behind it (answered 403, a timeout, a name
            # unresolved) — logged whole, sent tail-first, the head is noise.
            _LOGGER.warning("car_fuel: the Ministry's flux failed around %.3f,%.3f: %s", lat, lon, str(err))
            return {"ok": False, "error": "flux des prix injoignable (…" + str(err)[-80:] + ")"}
        _LOGGER.info("car_fuel: box %.3f,%.3f r=%dm -> %d station(s)", lat, lon, radius, len(stations))
        if len(fuel_cache) > 200:
            fuel_cache.clear()
        fuel_cache[where] = (now, stations)
        return {"ok": True, "source": "data.economie.gouv.fr", "stations": stations}

    async def _route_along(call: ServiceCall) -> ServiceResponse:
        """Along a route ([lon, lat] points, the map's choice): the radars on
        it (40 m), and the stations within 400 m with their gazole's price
        (the Ministry's flux, asked every 12 km of the way, 25 times at most,
        each answer kept ten minutes)."""
        from . import extras as X

        pts = [list(p) for p in call.data["points"]]
        cams = X.along_line(pts, await _radars(), 40)
        out: dict[str, Any] = {"ok": True, "cameras": [{"lat": c["lat"], "lon": c["lon"], "what": c.get("what") or "Radar", "along_m": c["along_m"]} for c in cams][:200]}
        if call.data["fuel"]:
            seen: dict[str, dict] = {}
            for c in X.sample_every(pts, 12000)[:25]:
                lon, lat = c[0], c[1]
                where = (round(lat, 3), round(lon, 3), 7000)
                hit = fuel_cache.get(where)
                if hit and time.monotonic() - hit[0] < 600:
                    stations = hit[1]
                else:
                    try:
                        stations = await car.fuel(lat, lon, 7000)
                    except Exception:  # noqa: BLE001 - this stretch without prices
                        continue
                    fuel_cache[where] = (time.monotonic(), stations)
                for st in stations:
                    seen[str(st.get("id") or f"{st.get('lat')},{st.get('lon')}")] = st
            near = X.along_line(pts, [s for s in seen.values() if (s.get("prices") or {}).get("gazole")], 400)
            out["fuel"] = [{"lat": s["lat"], "lon": s["lon"], "brand": s.get("brand") or "", "gazole": s["prices"]["gazole"], "along_m": s["along_m"]} for s in near][:120]
        _map_diag(hass, "radars_stations", True, f"{len(out['cameras'])} radar(s), {len(out.get('fuel') or [])} station(s) sur un trajet de {len(pts)} points")
        return out

    async def _fix_duplicates(call: ServiceCall) -> ServiceResponse:
        """The car's entities doubled by a changed unique_id (« x » orphaned,
        « x_2 » receiving): the orphan removed, « x_2 » renamed « x », so the
        dashboards find their data again. dry_run (default): only says what it would do."""
        from homeassistant.helpers import entity_registry as er

        reg = er.async_get(hass)
        entries = [(e.entity_id, e.platform) for e in reg.entities.values()]
        orphans = set()
        for eid, _platform in entries:
            st = hass.states.get(eid)
            if st is None or st.attributes.get("restored"):
                orphans.add(eid)
        pairs = duplicate_pairs(entries, orphans, call.data["match"])  # the module's, not the Car (car)
        done = []
        if not call.data["dry_run"]:
            for old, new in pairs["fix"]:
                try:
                    reg.async_remove(old)
                    reg.async_update_entity(new, new_entity_id=old)
                    done.append(old)
                except Exception as err:  # noqa: BLE001 - one refused, the others go on
                    _LOGGER.warning("car_fix_duplicates: %s → %s refused: %s", new, old, err)
            _LOGGER.info("car_fix_duplicates: %d mended", len(done))
        return {
            "ok": True,
            "dry_run": call.data["dry_run"],
            "a_reparer": [f"{new} → {old}" for old, new in pairs["fix"]],
            "repare": done,
            "laisses": [f"{old} et {new} reçoivent tous deux (rien touché)" for old, new in pairs["keep"]],
        }

    for name, handler, schema in (
        (SERVICE_CAR_SEARCH, _search, CAR_SEARCH_SCHEMA),
        (SERVICE_CAR_CAMERAS, _cameras, CAR_CAMERAS_SCHEMA),
        (SERVICE_CAR_LIMIT, _limit, CAR_LIMIT_SCHEMA),
        (SERVICE_CAR_GO, _go, CAR_GO_SCHEMA),
        (SERVICE_CAR_STATUS, _status, vol.Schema({})),
        (SERVICE_CAR_NEARBY, _nearby, CAR_NEARBY_SCHEMA),
        (SERVICE_CAR_STOP, _stop, CAR_STOP_SCHEMA),
        (SERVICE_CAR_POIS, _pois, CAR_POIS_SCHEMA),
        (SERVICE_CAR_FUEL, _fuel, CAR_FUEL_SCHEMA),
        (SERVICE_ROUTE_ALONG, _route_along, ROUTE_ALONG_SCHEMA),
        (SERVICE_CAR_FIX_DUPLICATES, _fix_duplicates, CAR_FIX_DUPLICATES_SCHEMA),
    ):
        # Réparer les doublons renomme et supprime des entités : administrateur seulement.
        _async_register_car_service(hass, name, handler, schema,
                                    admin_seul=(lambda d: True) if name == SERVICE_CAR_FIX_DUPLICATES else None)
    _async_register_offline_services(hass)


OFFLINE_DIR_NAME = "nives_offline"


def _places_db(hass: HomeAssistant):
    """Igor's library of places (places.py), opened once per Core run."""
    store = hass.data.setdefault(DOMAIN, {})
    if "places_db" not in store:
        from .places import PlacesDB, storage_path

        store["places_db"] = PlacesDB(storage_path(Path(hass.config.path())))
    return store["places_db"]


async def _async_places_loop(hass: HomeAssistant) -> None:
    """Every square of France asked of Overpass once, one at a time, then
    again after a month; a busy Overpass only delays it. A square too full
    for one answer is cut in four (down to MIN_CELL)."""
    from . import places as P

    await asyncio.sleep(60)  # Home Assistant first, then the places
    db = await hass.async_add_executor_job(_places_db, hass)
    await hass.async_add_executor_job(db.seed, P.cells())
    session = async_get_clientsession(hass)
    mirror, pause = 0, 5.0
    while True:
        cell = await hass.async_add_executor_job(db.next_cell, P.now())
        if cell is None:
            await asyncio.sleep(3600)
            continue
        url = P.OVERPASS[mirror % len(P.OVERPASS)]
        err = ""
        try:
            async with session.post(url, data={"data": P.query(cell)}, headers={"User-Agent": "Igor-HomeAssistant (places library)"},
                                    timeout=aiohttp.ClientTimeout(total=300)) as r:
                if r.status == 200:
                    body = await r.read()
                    data = await hass.async_add_executor_job(json.loads, body)
                    remark = str(data.get("remark") or "")
                    if "runtime error" in remark or "Query timed out" in remark or "out of memory" in remark:
                        err = remark[:120]
                    else:
                        rows = await hass.async_add_executor_job(P.parse, data.get("elements") or [])
                        await hass.async_add_executor_job(db.store, cell, rows, P.now())
                        pause = 5.0
                else:
                    err = f"Overpass {r.status}"
                    if r.status == 429:
                        pause = 60.0
        except (aiohttp.ClientError, TimeoutError, ValueError) as e:
            err = f"Overpass injoignable ({type(e).__name__})"
        if err:
            mirror += 1
            too_big = "timed out" in err or "memory" in err or "runtime" in err or "TimeoutError" in err or "504" in err
            if too_big and cell[2] - cell[0] > P.MIN_CELL + 1e-9:
                await hass.async_add_executor_job(db.replace_cell, cell, P.split(cell))
            else:
                await hass.async_add_executor_job(db.failed, cell, err, P.now())
            pause = min(300.0, max(pause * 2, 20.0))
        await asyncio.sleep(pause)


def _spare_map(hass: HomeAssistant):
    """Igor's spare map (fallback.py), opened once per Core run."""
    store = hass.data.setdefault(DOMAIN, {})
    if "spare_map" not in store:
        from .fallback import SpareMap
        from .places import storage_path

        store["spare_map"] = SpareMap(storage_path(Path(hass.config.path())).with_name("carte.sqlite"))
    return store["spare_map"]


def _spare_download_on(hass: HomeAssistant) -> bool:
    from .const import CONF_SPARE_DOWNLOAD

    for entry in hass.config_entries.async_entries(DOMAIN):
        if (entry.options or {}).get(CONF_SPARE_DOWNLOAD, (entry.data or {}).get(CONF_SPARE_DOWNLOAD, False)):
            return True
    return False


async def _async_spare_loop(hass: HomeAssistant) -> None:
    """France's tiles out of Protomaps' latest planet build, piece by piece
    (one request at a time, resumed after a restart), then again every 90
    days; the fonts of the names once."""
    from urllib.parse import quote

    from . import fallback as F
    from .places import now

    await asyncio.sleep(180)
    # Asked for in Igor's options only (« Télécharger la carte de secours »):
    # tens of GB written piece by piece weigh on a Raspberry Pi. The tiles
    # already there keep serving.
    while not _spare_download_on(hass):
        await asyncio.sleep(600)
    spare = await hass.async_add_executor_job(_spare_map, hass)
    session = async_get_clientsession(hass)
    ua = {"User-Agent": "Igor-HomeAssistant (spare map)"}

    async def get_range(url: str, a: int, b: int) -> bytes:
        async with session.get(url, headers={**ua, "Range": f"bytes={a}-{b - 1}"}, timeout=aiohttp.ClientTimeout(total=600)) as r:
            if r.status not in (200, 206):
                raise ValueError(f"Protomaps {r.status}")
            data = await r.read()
            return data[a:b] if r.status == 200 else data

    while True:
        try:
            # The build: the newest of Protomaps' list, kept 90 days.
            build, built_at = await hass.async_add_executor_job(spare.meta, "build"), await hass.async_add_executor_job(spare.meta, "build_at")
            if not build or now() - float(built_at or 0) > F.REFRESH_DAYS * 86400:
                async with session.get(F.BUILDS_URL, headers=ua, timeout=aiohttp.ClientTimeout(total=60)) as r:
                    builds = await r.json(content_type=None) if r.status == 200 else []
                keys = sorted(str(b.get("key") or "") for b in builds if isinstance(b, dict) and str(b.get("key") or "").endswith(".pmtiles"))
                if keys and keys[-1] != build:
                    build = keys[-1]
                    await hass.async_add_executor_job(spare.meta, "build", build)
                    await hass.async_add_executor_job(spare.meta, "build_at", str(now()))
                elif keys:
                    await hass.async_add_executor_job(spare.meta, "build_at", str(now()))
            if not build:
                await asyncio.sleep(3600)
                continue
            await hass.async_add_executor_job(spare.seed, F.pieces(), build)
            # Deeper than before (zoom 15: every building): the pieces again.
            await hass.async_add_executor_job(spare.deepen, F.MAX_ZOOM)
            url = F.BUILD_URL.format(key=build)
            head = await get_range(url, 0, 16384)
            h = F.read_header(head)
            await hass.async_add_executor_job(spare.meta, "compression", str(h["tile_compression"]))
            root = F.read_directory(head[h["root_offset"]:h["root_offset"] + h["root_length"]], h["internal_compression"])
            leaves: dict[tuple[int, int], list] = {}
            # The names' fonts (Latin ranges), once.
            for font in F.FONTS:
                for rg in F.FONT_RANGES:
                    name = f"{font}/{rg}"
                    if await hass.async_add_executor_job(spare.font, name):
                        continue
                    async with session.get(F.FONTS_URL.format(font=quote(font), range=rg), headers=ua, timeout=aiohttp.ClientTimeout(total=60)) as r:
                        if r.status == 200:
                            await hass.async_add_executor_job(spare.font, name, await r.read())
            while True:
                if not _spare_download_on(hass):
                    break
                piece = await hass.async_add_executor_job(spare.next_piece, now())
                if piece is None:
                    break
                try:
                    ranges = F.piece_ranges(piece)
                    found, todo = [], [root]
                    while todo:
                        d = todo.pop()
                        found += F.tiles_for(d, ranges)
                        for off, ln in F.leaves_for(d, ranges):
                            if (off, ln) not in leaves:
                                raw = await get_range(url, h["leaf_offset"] + off, h["leaf_offset"] + off + ln)
                                leaves[(off, ln)] = await hass.async_add_executor_job(F.read_directory, raw, h["internal_compression"])
                                if len(leaves) > 400:
                                    leaves.pop(next(iter(leaves)))
                            todo.append(leaves[(off, ln)])
                    # Span by span (16 MB at most): stored as they come, the memory stays low.
                    found.sort(key=lambda e: e[1])
                    for a, b in F.byte_spans(found):
                        chunk = await get_range(url, h["data_offset"] + a, h["data_offset"] + b)
                        part = [e for e in found if a <= e[1] and e[1] + e[2] <= b]
                        data = {(e[1], e[2]): chunk[e[1] - a:e[1] - a + e[2]] for e in part}
                        await hass.async_add_executor_job(spare.store, piece, build, part, data, False)
                        del chunk, data
                    await hass.async_add_executor_job(spare.store, piece, build, [], {}, True)
                except (aiohttp.ClientError, TimeoutError, ValueError, OSError) as e:
                    await hass.async_add_executor_job(spare.failed, piece, f"{type(e).__name__}: {e}", now())
                    await asyncio.sleep(60)
                await asyncio.sleep(2)
        except (aiohttp.ClientError, TimeoutError, ValueError, OSError) as e:
            _LOGGER.debug("spare map: %s", e)
            await asyncio.sleep(900)
            continue
        await asyncio.sleep(6 * 3600)


@callback
def _async_register_mapbox(hass: HomeAssistant) -> None:
    """/api/nives/mapbox: the Mapbox public token and style of Igor's
    options, for a signed-in screen's map (a public token is made to live in
    a browser; restrict it to your Home Assistant's address on Mapbox)."""
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("mapbox_view"):
        return
    store["mapbox_view"] = True
    from .const import CONF_MAPBOX_STYLE, CONF_MAPBOX_TOKEN

    class MapboxView(HomeAssistantView):
        url = "/api/nives/mapbox"
        name = "api:nives:mapbox"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            token = style = ""
            for entry in hass.config_entries.async_entries(DOMAIN):
                opts = {**entry.data, **entry.options}
                token = token or str(opts.get(CONF_MAPBOX_TOKEN) or "").strip()
                style = style or str(opts.get(CONF_MAPBOX_STYLE) or "").strip()
            return self.json({"ok": bool(token), "token": token, "style": style or "mapbox://styles/mapbox/standard"})

    hass.http.register_view(MapboxView())
    _register_map_extras(hass)


@callback
async def _async_trails_loop(hass: HomeAssistant) -> None:
    """The marked trails of all France, downloaded square by square in the
    background (nearest to home first), then kept 60 days: the map reads them
    at once instead of waiting for Overpass. The squares the map asks for go
    first. One Overpass request at a time, a pause between them."""
    from . import trails as T
    from .places import now

    await asyncio.sleep(240)
    state = hass.data.get(DOMAIN, {}).get("trails_state")
    if not state:
        return
    home = (hass.config.longitude, hass.config.latitude) if hass.config.latitude else None
    order = T.france_keys(home)
    i = 0
    while True:
        try:
            db = await hass.async_add_executor_job(state["db_of"])
            key = None
            if state["want"]:
                key = max(state["want"], key=state["want"].get)
                state["want"].pop(key, None)
            else:
                while i < len(order):
                    k = order[i]
                    i += 1
                    if await hass.async_add_executor_job(db.get, k, now()) is None:
                        key = k
                        break
            if key is None:
                # All France known: look again in 6 hours for expired squares.
                i = 0
                state["wake"].clear()
                try:
                    await asyncio.wait_for(state["wake"].wait(), timeout=6 * 3600)
                except TimeoutError:
                    pass
                continue
            z, x, y = (int(v) for v in key.split("/"))
            got = await state["fetch"](key, T.tile_bbox(z, x, y))
            await asyncio.sleep(4 if got is not None else 60)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 — never stop for one bad square
            _LOGGER.debug("trails download", exc_info=True)
            await asyncio.sleep(120)


def _async_register_trails(hass: HomeAssistant) -> None:
    """/api/nives/trails?t=10/x/y (the marked trails of a zoom-10 square, as
    GeoJSON: kept on Home Assistant, else asked of Overpass now, one square
    at a time), /api/nives/trails/info?id=r123 (a trail's sheet)."""
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("trails_views"):
        return
    store["trails_views"] = True
    from . import trails as T
    from .places import OVERPASS, now, storage_path

    state: dict[str, Any] = {"db": None, "busy": asyncio.Lock(), "mirror": 0, "want": {}, "wake": asyncio.Event()}
    store["trails_state"] = state

    def _db():
        if state["db"] is None:
            state["db"] = T.TrailsDB(storage_path(Path(hass.config.path())).with_name("sentiers.sqlite"))
        return state["db"]

    async def _fetch(key: str, b) -> dict | None:
        async with state["busy"]:
            db = await hass.async_add_executor_job(_db)
            got = await hass.async_add_executor_job(db.get, key, now())
            if got is not None:
                return got
            for _ in range(len(OVERPASS)):
                url = OVERPASS[state["mirror"] % len(OVERPASS)]
                try:
                    async with async_get_clientsession(hass).post(url, data={"data": T.query(b)}, headers={"User-Agent": "Igor-HomeAssistant (trails)"},
                                                                  timeout=aiohttp.ClientTimeout(total=200)) as r:
                        if r.status == 200:
                            data = await hass.async_add_executor_job(json.loads, await r.read())
                            if "runtime error" not in str(data.get("remark") or ""):
                                feats = await hass.async_add_executor_job(T.parse, data.get("elements") or [])
                                return await hass.async_add_executor_job(db.put, key, feats, now())
                except (aiohttp.ClientError, TimeoutError, ValueError):
                    pass
                state["mirror"] += 1
            return None

    class TrailsView(HomeAssistantView):
        url = "/api/nives/trails"
        name = "api:nives:trails"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            try:
                z, x, y = (int(v) for v in request.query.get("t", "").split("/"))
            except ValueError:
                return self.json({"ok": False, "error": "t=10/x/y"}, status_code=400)
            if z != 10:
                return self.json({"ok": False, "error": "zoom 10 seulement"}, status_code=400)
            key = f"{z}/{x}/{y}"
            db = await hass.async_add_executor_job(_db)
            got = await hass.async_add_executor_job(db.get, key, now())
            if got is None:
                # Never waited for here (Overpass can take minutes): the square
                # goes first in the background download, the map asks again.
                state["want"][key] = now()
                state["wake"].set()
                old = await hass.async_add_executor_job(db.stale, key)
                return self.json({"ok": old is not None, "pending": True, "geojson": old})
            return self.json({"ok": True, "geojson": got})

    class TrailInfoView(HomeAssistantView):
        url = "/api/nives/trails/info"
        name = "api:nives:trails_info"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            db = await hass.async_add_executor_job(_db)
            info = await hass.async_add_executor_job(db.info, request.query.get("id", "")[:24])
            return self.json({"ok": bool(info), "trail": info})

    state["db_of"] = _db
    state["fetch"] = _fetch
    hass.http.register_view(TrailsView())
    hass.http.register_view(TrailInfoView())


@callback
def _async_register_map_ask(hass: HomeAssistant) -> None:
    """POST /api/nives/phrase {"question"?, "contexte", "format"}: what the map
    asks Igor about data from the web (a place's card, a station, a hike, the
    places around). These data are written by anyone: they never go through a
    turn of Igor (/api/chat, its tools, a conversation), only through the
    server's /api/phrase, one call to the model WITHOUT ANY TOOL, no history,
    no memory (phrase.py). The house's lock applies as for Assist. The old
    /api/nives/ask (a full turn) is gone: the map was its only user."""
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("map_ask_view"):
        return
    store["map_ask_view"] = True

    class MapPhraseView(HomeAssistantView):
        url = "/api/nives/phrase"
        name = "api:nives:phrase"
        requires_auth = True

        async def post(self, request: web.Request) -> web.Response:
            from .const import CONF_KEY_ENTITY
            from .phrase import phrase_answer, phrase_body
            from .security import is_locked, settings, user_allowed

            try:
                body = phrase_body(await request.json())
            except ValueError:
                body = None
            if body is None:
                return self.json({"ok": False, "error": "bad request"}, status_code=400)
            user = request.get("hass_user")
            sec = settings(hass)
            if is_locked(hass, sec.get(CONF_KEY_ENTITY)) and not await user_allowed(hass, user.id if user else None, sec.get("allowed_users") or []):
                return self.json({"ok": False, "error": "Igor est verrouillé"}, status_code=403)
            entry = next((e for e in hass.config_entries.async_entries(DOMAIN) if getattr(e, "runtime_data", None) is not None), None)
            if entry is None:
                return self.json({"ok": False, "error": "Igor n'est pas prêt"}, status_code=503)
            data = entry.runtime_data
            # `user` only counts for the server's quota (per person).
            payload = {**body, **({"user": user.id} if user else {})}
            headers = {"Authorization": f"Bearer {data.api_token}"} if data.api_token else {}
            try:
                async with async_get_clientsession(hass).post(f"{data.api_url}{API_PHRASE_ENDPOINT}", json=payload, headers=headers,
                                                              timeout=aiohttp.ClientTimeout(total=60)) as r:
                    status = r.status
                    report_status(hass, status)
                    try:
                        answer = await r.json(content_type=None)
                    except ValueError:
                        answer = None
            except (aiohttp.ClientError, TimeoutError) as err:
                return self.json({"ok": False, "error": f"Igor injoignable ({type(err).__name__})"}, status_code=502)
            said, code = phrase_answer(status, answer)
            return self.json(said, status_code=code)

    hass.http.register_view(MapPhraseView())

    class MapSttView(HomeAssistantView):
        """The map's microphone: a WAV recorded by the page, written by
        Igor's own transcription (the Assist's)."""
        url = "/api/nives/stt"
        name = "api:nives:stt"
        requires_auth = True

        async def post(self, request: web.Request) -> web.Response:
            from .const import API_STT_ENDPOINT, CONF_KEY_ENTITY
            from .security import is_locked, settings, user_allowed

            user = request.get("hass_user")
            sec = settings(hass)
            if is_locked(hass, sec.get(CONF_KEY_ENTITY)) and not await user_allowed(hass, user.id if user else None, sec.get("allowed_users") or []):
                return self.json({"ok": False, "error": "Igor est verrouillé"}, status_code=403)
            audio = await request.read()
            if not audio or len(audio) > 4_000_000:
                return self.json({"ok": False, "error": "enregistrement vide ou trop long"}, status_code=400)
            entry = next((e for e in hass.config_entries.async_entries(DOMAIN) if getattr(e, "runtime_data", None) is not None), None)
            if entry is None:
                return self.json({"ok": False, "error": "Igor n'est pas prêt"}, status_code=503)
            data = entry.runtime_data
            form = aiohttp.FormData()
            form.add_field("audio", audio, filename="speech.wav", content_type="audio/wav")
            form.add_field("language", "fr")
            headers = {"Authorization": f"Bearer {data.api_token}"} if data.api_token else {}
            try:
                async with async_get_clientsession(hass).post(f"{data.api_url}{API_STT_ENDPOINT}", data=form, headers=headers,
                                                              timeout=aiohttp.ClientTimeout(total=30)) as r:
                    body = await r.text()
                    report_status(hass, r.status)
                    if r.status != 200:
                        _map_diag(hass, "micro", False, f"transcription : HTTP {r.status} {body[:160]}")
                        return self.json({"ok": False, "error": "transcription désactivée ou en échec (" + str(r.status) + ")"})
                    try:
                        j = json.loads(body)
                        text = str(j.get("text") or j.get("transcript") or "").strip() if isinstance(j, dict) else str(j).strip()
                    except ValueError:
                        text = body.strip()
            except (aiohttp.ClientError, TimeoutError) as err:
                _map_diag(hass, "micro", False, f"transcription injoignable : {type(err).__name__}")
                return self.json({"ok": False, "error": "transcription injoignable"})
            _map_diag(hass, "micro", True, f"« {text[:80]} »" if text else "rien entendu")
            return self.json({"ok": bool(text), "text": text, "error": "" if text else "rien entendu"})

    hass.http.register_view(MapSttView())


@callback
def _async_register_spare_map(hass: HomeAssistant) -> None:
    """/api/nives/spare/{z}/{x}/{y}.mvt, its style (?t=nuit|jour&o=origin),
    its fonts, its status."""
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("spare_views"):
        return
    store["spare_views"] = True
    import re as _re

    from . import fallback as F

    class SpareTileView(HomeAssistantView):
        url = "/api/nives/spare/{z}/{x}/{y}.mvt"
        name = "api:nives:spare_tile"
        requires_auth = True

        async def get(self, request: web.Request, z: str, x: str, y: str) -> web.Response:
            try:
                zi, xi, yi = int(z), int(x), int(y)
            except ValueError:
                return web.Response(status=400)
            if not 0 <= zi <= F.MAX_ZOOM:
                return web.Response(status=204)
            spare = await hass.async_add_executor_job(_spare_map, hass)
            data = await hass.async_add_executor_job(spare.tile, zi, xi, yi)
            if not data:
                return web.Response(status=204)
            headers = {"Cache-Control": "max-age=604800"}
            if data[:2] == b"\x1f\x8b":
                headers["Content-Encoding"] = "gzip"
            return web.Response(body=data, content_type="application/x-protobuf", headers=headers)

    class SpareStyleView(HomeAssistantView):
        url = "/api/nives/spare/style.json"
        name = "api:nives:spare_style"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            origin = request.query.get("o", "")
            if not _re.match(r"^https?://[A-Za-z0-9.\-]+(:\d+)?$", origin):
                origin = str(request.url.origin())
            base = origin + "/api/nives/spare"
            try:
                op = float(request.query.get("bo", "0.9"))
            except ValueError:
                op = 0.9
            return self.json(F.style(base + "/{z}/{x}/{y}.mvt", base + "/fonts/{fontstack}/{range}.pbf", request.query.get("t", "nuit"),
                                     request.query.get("b3", "1") != "0", op,
                                     origin + FRONTEND_URL_BASE + "/fonts" if request.query.get("ff") == "1" else None))

    class SpareFontView(HomeAssistantView):
        url = "/api/nives/spare/fonts/{font}/{rng}.pbf"
        name = "api:nives:spare_font"
        requires_auth = True

        async def get(self, request: web.Request, font: str, rng: str) -> web.Response:
            spare = await hass.async_add_executor_job(_spare_map, hass)
            first = font.split(",")[0].strip()
            data = await hass.async_add_executor_job(spare.font, f"{first}/{rng}")
            # A range not kept: no glyph, but no error either.
            return web.Response(body=data or b"", content_type="application/x-protobuf", headers={"Cache-Control": "max-age=604800"})

    class SpareStatusView(HomeAssistantView):
        url = "/api/nives/spare/status"
        name = "api:nives:spare_status"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            spare = await hass.async_add_executor_job(_spare_map, hass)
            return self.json({"ok": True, **(await hass.async_add_executor_job(spare.status))})

    for v in (SpareTileView(), SpareStyleView(), SpareFontView(), SpareStatusView()):
        hass.http.register_view(v)


@callback
def _async_register_places(hass: HomeAssistant) -> None:
    """/api/nives/places?t=z/x/y (the places of a map tile: z14 all of
    them, z12 the ones seen from far), /api/nives/places/info?id=n123 (one
    place's sheet), /api/nives/places/status (how far the library is)."""
    store = hass.data.setdefault(DOMAIN, {})
    if store.get("places_views"):
        return
    store["places_views"] = True
    from .places import tile_bbox

    class PlacesView(HomeAssistantView):
        url = "/api/nives/places"
        name = "api:nives:places"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            try:
                z, x, y = (int(v) for v in request.query.get("t", "").split("/"))
            except ValueError:
                return self.json({"ok": False, "error": "t=z/x/y"}, status_code=400)
            if not 10 <= z <= 16:
                return self.json({"ok": False, "error": "zoom 10 à 16"}, status_code=400)
            b = tile_bbox(z, x, y)
            db = await hass.async_add_executor_job(_places_db, hass)
            # Every place close up; a little farther, all but the bus stops
            # (the pins that cannot all fit give way to the important ones).
            max_rank, limit = (5, 6000) if z >= 14 else (4, 3000) if z >= 13 else (3, 1500)

            def _read():
                return db.places(b, max_rank, limit), db.complete(b)

            rows, complete = await hass.async_add_executor_job(_read)
            return self.json({"ok": True, "complete": complete, "f": rows})

    class PlaceInfoView(HomeAssistantView):
        url = "/api/nives/places/info"
        name = "api:nives:places_info"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            db = await hass.async_add_executor_job(_places_db, hass)
            info = await hass.async_add_executor_job(db.info, request.query.get("id", "")[:24])
            return self.json({"ok": bool(info), "place": info})

    class PlacesStatusView(HomeAssistantView):
        url = "/api/nives/places/status"
        name = "api:nives:places_status"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            db = await hass.async_add_executor_job(_places_db, hass)
            return self.json({"ok": True, **(await hass.async_add_executor_job(db.status))})

    class PlacesNearView(HomeAssistantView):
        """?p=lat,lon;lat,lon…&r=metres&s=sub,sub (the places Igor chooses from)."""
        url = "/api/nives/places/near"
        name = "api:nives:places_near"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            try:
                pts = [tuple(float(v) for v in x.split(",")) for x in request.query.get("p", "").split(";") if x]
                pts = [(a, b) for a, b in pts if -90 <= a <= 90 and -180 <= b <= 180]
                radius = max(100.0, min(30000.0, float(request.query.get("r", "3000"))))
                limit = max(1, min(200, int(request.query.get("n", "80"))))
            except ValueError:
                return self.json({"ok": False, "error": "p=lat,lon;…"}, status_code=400)
            subs = [x for x in request.query.get("s", "").split(",") if x][:150]
            if not pts:
                return self.json({"ok": False, "error": "aucun point"}, status_code=400)
            db = await hass.async_add_executor_job(_places_db, hass)
            rows = await hass.async_add_executor_job(db.near, pts, radius, subs or None, limit)
            return self.json({"ok": True, "places": rows})

    hass.http.register_view(PlacesNearView())
    hass.http.register_view(PlacesView())
    hass.http.register_view(PlaceInfoView())
    hass.http.register_view(PlacesStatusView())


def _offline_maps(hass: HomeAssistant):
    """The region's offline maps (offline.py), created once per Core run."""
    store = hass.data.setdefault(DOMAIN, {})
    if "offline_maps" not in store:
        from .offline import OfflineMaps

        store["offline_maps"] = OfflineMaps(Path(hass.config.path(OFFLINE_DIR_NAME)))
    return store["offline_maps"]


@callback
def _async_register_offline_maps(hass: HomeAssistant) -> None:
    """Serve the offline tiles and style over HTTP (auth required, like every
    /api/nives/ endpoint the card already calls): /api/nives/offline/tiles.pmtiles
    (range requests — MapLibre reads the PMTiles straight from the URL) and
    /api/nives/offline/style.json (a MapLibre style pointing at the tiles)."""
    from aiohttp import web

    store = hass.data.setdefault(DOMAIN, {})
    if store.get("offline_views_registered"):
        return
    maps = _offline_maps(hass)

    def _tiles_get(path: Path):
        async def get(request: web.Request) -> web.StreamResponse:
            return await _serve_pmtiles(request, path)
        return get

    async def _serve_pmtiles(request: web.Request, path: Path) -> web.StreamResponse:
        if True:
            if not path.exists():
                return web.Response(status=404, text="carte hors ligne absente — nives.car_map_update d'abord")
            size = path.stat().st_size
            rng = request.headers.get("Range")
            if rng:
                from .garde import plage

                borne = plage(rng, size)
                if borne is None:
                    return web.Response(status=416, headers={"Content-Range": f"bytes */{size}"})
                start, end = borne
                resp = web.StreamResponse(status=206, headers={
                    "Content-Range": f"bytes {start}-{end}/{size}",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(end - start + 1),
                    "Content-Type": "application/vnd.pmtiles",
                    "Cache-Control": "public, max-age=86400",
                })
                await resp.prepare(request)
                with open(path, "rb") as f:
                    f.seek(start)
                    remaining = end - start + 1
                    while remaining > 0:
                        chunk = f.read(min(1024 * 1024, remaining))
                        if not chunk:
                            break
                        await resp.write(chunk)
                        remaining -= len(chunk)
                return resp
            resp = web.FileResponse(path, headers={
                "Accept-Ranges": "bytes",
                "Content-Type": "application/vnd.pmtiles",
                "Cache-Control": "public, max-age=86400",
            })
            return resp

    class OfflineTilesView(HomeAssistantView):
        url = "/api/nives/offline/tiles.pmtiles"
        name = "api:nives:offline_tiles"
        requires_auth = True
        get = _tiles_get(maps.tiles)

    class OfflineTilesLiteView(HomeAssistantView):
        url = "/api/nives/offline/tiles-lite.pmtiles"
        name = "api:nives:offline_tiles_lite"
        requires_auth = True
        get = _tiles_get(maps.tiles_lite)

    class OfflineStyleView(HomeAssistantView):
        url = "/api/nives/offline/style.json"
        name = "api:nives:offline_style"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            from .offline import offline_style

            base = str(request.url.with_path("/api/nives/offline/tiles.pmtiles"))
            return web.json_response(offline_style(base))

    class OfflineStyleLiteView(HomeAssistantView):
        url = "/api/nives/offline/style-lite.json"
        name = "api:nives:offline_style_lite"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            from .offline import offline_style_lite

            base = str(request.url.with_path("/api/nives/offline/tiles-lite.pmtiles"))
            return web.json_response(offline_style_lite(base))

    hass.http.register_view(OfflineTilesView())
    hass.http.register_view(OfflineTilesLiteView())
    hass.http.register_view(OfflineStyleView())
    class OfflineStyleRasterView(HomeAssistantView):
        url = "/api/nives/offline/style-raster.json"
        name = "api:nives:offline_style_raster"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            from .offline import offline_style_raster

            base = str(request.url.with_path("/api/nives/offline/raster/{z}/{x}/{y}.png"))
            return web.json_response(offline_style_raster(base))

    class OfflineRasterTileView(HomeAssistantView):
        """Serves the pre-rendered CARTO dark PNG tiles from the offline dir."""
        url = "/api/nives/offline/raster/{z}/{x}/{y}.png"
        name = "api:nives:offline_raster_tile"
        requires_auth = True

        async def get(self, request: web.Request, **_route: str) -> web.Response:
            z = request.match_info["z"]
            x = request.match_info["x"]
            y = request.match_info["y"]
            if not (z.isdigit() and x.isdigit() and y.isdigit()):
                return web.Response(status=400)
            path = maps.raster_dir / z / x / f"{y}.png"
            if not path.exists():
                return web.Response(status=404)
            return web.FileResponse(path, headers={
                "Content-Type": "image/png",
                "Cache-Control": "public, max-age=604800",
            })

    hass.http.register_view(OfflineStyleLiteView())
    hass.http.register_view(OfflineStyleRasterView())
    hass.http.register_view(OfflineRasterTileView())
    store["offline_views_registered"] = True


def _async_register_offline_services(hass: HomeAssistant) -> None:
    """`nives.car_map_*`: the offline maps' services — status, update (download
    the region, rebuild POI + tiles), and the queries the GPS card makes
    (POI around a point, POI by name, one POI's detail sheet). The map data
    never leaves the server; the queries are SQLite reads."""
    if hass.services.has_service(DOMAIN, SERVICE_CAR_MAP_STATUS):
        return
    from .offline import GEOFABRIK_REGIONS

    maps = _offline_maps(hass)

    async def _map_status(call: ServiceCall) -> ServiceResponse:
        # In a worker: the status reads the disk (files, counts, the base).
        return {"ok": True, **(await hass.async_add_executor_job(maps.status))}

    async def _map_update(call: ServiceCall) -> ServiceResponse:
        region = str(call.data.get("region") or "france")
        force = bool(call.data.get("force"))
        result = await maps.update(region=region, force=force, raster=bool(call.data.get("raster")))
        try:
            if result.get("ok"):
                await hass.services.async_call(
                    "persistent_notification", "create",
                    {"title": "Carte hors ligne prête",
                     "message": f"Région « {region} » téléchargée : {result.get('pois', 0)} POI, "
                                f"{(result.get('tiles_bytes') or 0) / 1048576:.0f} Mo de tuiles."},
                    blocking=False)
            else:
                await hass.services.async_call(
                    "persistent_notification", "create",
                    {"title": "Échec du téléchargement de la carte",
                     "message": f"Région « {region} » : {result.get('error', 'erreur inconnue')}"},
                    blocking=False)
        except Exception:
            pass
        return result

    async def _map_pois(call: ServiceCall) -> ServiceResponse:
        lat, lon = float(call.data["latitude"]), float(call.data["longitude"])
        radius_m = float(call.data.get("radius_km") or 5) * 1000.0
        kinds = [k.strip() for k in str(call.data.get("kinds") or "").split(",") if k.strip()]
        if not maps.db_path.exists():
            return {"ok": False, "error": "base hors ligne absente — nives.car_map_update d'abord", "pois": []}
        return {"ok": True, "source": "offline", "kinds": kinds, "pois": await hass.async_add_executor_job(maps.nearby, kinds, lat, lon, radius_m)}

    async def _map_search(call: ServiceCall) -> ServiceResponse:
        query = str(call.data.get("query") or "").strip()
        near = None
        if call.data.get("latitude") is not None and call.data.get("longitude") is not None:
            near = (float(call.data["longitude"]), float(call.data["latitude"]))
        if not maps.db_path.exists():
            return {"ok": False, "error": "base hors ligne absente", "results": []}
        return {"ok": True, "source": "offline", "results": await hass.async_add_executor_job(maps.search, query, near)}

    async def _map_info(call: ServiceCall) -> ServiceResponse:
        info = await hass.async_add_executor_job(maps.poi_info, int(call.data["id"]))
        if info is None:
            return {"ok": False, "error": "POI inconnu"}
        return {"ok": True, "source": "offline", "poi": info}

    for name, handler, schema in (
        (SERVICE_CAR_MAP_STATUS, _map_status, vol.Schema({})),
        (SERVICE_CAR_MAP_UPDATE, _map_update, vol.Schema({
            vol.Optional("region", default="france"): vol.In(list(GEOFABRIK_REGIONS)),
            vol.Optional("force", default=False): bool,
            vol.Optional("raster", default=False): bool,
        })),
        (SERVICE_CAR_MAP_POIS, _map_pois, vol.Schema({
            vol.Required("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
            vol.Required("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
            vol.Optional("radius_km", default=5): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=50)),
            vol.Optional("kinds", default="fuel,charging,rest,toilets,atm,cafe,restaurant,supermarket,pharmacy,parking,station,hospital"): str,
        })),
        (SERVICE_CAR_MAP_SEARCH, _map_search, vol.Schema({
            vol.Required("query"): str,
            vol.Optional("latitude"): vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
            vol.Optional("longitude"): vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
        })),
        (SERVICE_CAR_MAP_INFO, _map_info, vol.Schema({
            vol.Required("id"): vol.All(vol.Coerce(int), vol.Range(min=1)),
        })),
    ):
        # Forcer un nouveau téléchargement (plusieurs Go) : administrateur seulement.
        _async_register_car_service(hass, name, handler, schema,
                                    admin_seul=(lambda d: bool(d.get("force"))) if name == SERVICE_CAR_MAP_UPDATE else None)


NEWS_SCHEMA = vol.Schema(
    {
        vol.Required("url"): vol.All(str, vol.Match(r"^https?://", msg="an http(s) address")),
        vol.Optional("limit", default=20): vol.All(vol.Coerce(int), vol.Range(min=1, max=50)),
    }
)


@callback
def _async_register_news(hass: HomeAssistant) -> None:
    """The wall's news card: an RSS or Atom feed's newest headlines, fetched
    here (a browser cannot read another site) and kept ten minutes. Also
    Mediapart's page of AFP dispatches, which has no feed."""
    if hass.services.has_service(DOMAIN, SERVICE_NEWS):
        return
    from .news import MAX_BYTES, FeedCache, is_mediapart_wire, parse_feed, parse_mediapart

    cache = FeedCache()

    async def _lis(url: str) -> bytes:
        """Le flux, lu seulement sur Internet : chaque adresse (celle demandée et
        celle de chaque redirection) doit mener à des adresses publiques, jamais
        à une machine de la maison."""
        import socket
        from urllib.parse import urljoin

        from .garde import hote_de, toutes_publiques

        for _saut in range(5):
            hote = hote_de(url)
            if hote is None:
                raise ValueError("not a feed")
            try:
                infos = await hass.loop.getaddrinfo(hote[0], hote[1], type=socket.SOCK_STREAM)
            except OSError as err:
                raise aiohttp.ClientError(str(err)) from None
            if not toutes_publiques(i[4][0] for i in infos):
                raise ValueError("not a feed")
            async with async_get_clientsession(hass).get(
                url, timeout=aiohttp.ClientTimeout(total=15), allow_redirects=False,
                headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Igor/Home Assistant",
                         "Accept": "text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8",
                         "Accept-Language": "fr-FR,fr;q=0.9"},
            ) as response:
                # Le nom a pu changer d'adresse entre le contrôle et la connexion (DNS hostile) :
                # on regarde à qui l'on parle vraiment avant de lire ou de suivre quoi que ce soit.
                transport = response.connection.transport if response.connection else None
                pair = transport.get_extra_info("peername") if transport else None
                if pair is not None and not toutes_publiques([pair[0]]):
                    raise ValueError("not a feed")
                if response.status in (301, 302, 303, 307, 308) and response.headers.get("Location"):
                    url = urljoin(url, response.headers["Location"])
                    continue
                if response.status != 200:
                    raise ValueError(f"HTTP {response.status}")
                return await _read_capped(response, MAX_BYTES + 1)
        raise ValueError("not a feed")

    async def _news(call: ServiceCall) -> ServiceResponse:
        url, limit = call.data["url"], call.data["limit"]
        feed = cache.get(url)
        if feed is None:
            error = ""
            # Twice: a site sometimes answers a busy or consent page once.
            for attempt in range(2):
                try:
                    data = await _lis(url)
                    if len(data) > MAX_BYTES:
                        raise ValueError("feed too large")
                    parse = parse_mediapart if is_mediapart_wire(url) else parse_feed
                    feed = await hass.async_add_executor_job(parse, data, 50)
                    break
                except (aiohttp.ClientError, TimeoutError) as err:
                    error = "unreachable"
                    _LOGGER.debug("News feed %s unavailable (try %s): %s", url, attempt + 1, err)
                except ValueError as err:
                    error = str(err) if str(err).startswith("HTTP") else "not a feed"
                    _LOGGER.debug("News feed %s unreadable (try %s): %s", url, attempt + 1, err)
                if attempt == 0:
                    await asyncio.sleep(2)
            if feed is None:
                old = cache.stale(url)
                if old is not None:
                    return {"source": old["source"], "items": old["items"][:limit], "stale": True}
                _LOGGER.warning("News feed %s: %s", url, error)
                return {"source": "", "items": [], "error": error}
            cache.put(url, feed)
        return {"source": feed["source"], "items": feed["items"][:limit]}

    hass.services.async_register(
        DOMAIN, SERVICE_NEWS, _news, schema=NEWS_SCHEMA, supports_response=SupportsResponse.ONLY
    )


DNS_LOG_SCHEMA = vol.Schema(
    {
        vol.Optional("limit", default=100): vol.All(vol.Coerce(int), vol.Range(min=1, max=500)),
        vol.Optional("blocked_only", default=False): cv.boolean,
        vol.Optional("search", default=""): vol.All(str, vol.Length(max=100)),
    }
)


@callback
def _async_register_dns_log(hass: HomeAssistant) -> None:
    """`nives.dns_log`: AdGuard Home's newest DNS queries (dns.py), read
    through Home Assistant's AdGuard integration. Administrators only: it is
    the house's browsing history. Nothing is kept."""
    if hass.services.has_service(DOMAIN, SERVICE_DNS_LOG):
        return
    from homeassistant.helpers.service import async_register_admin_service

    from .dns import async_read_querylog, parse_querylog, query_params

    async def _dns_log(call: ServiceCall) -> ServiceResponse:
        limit = call.data["limit"]
        params = query_params(limit, call.data["blocked_only"], call.data["search"].strip())
        try:
            body = await async_read_querylog(hass, params)
        except LookupError as err:
            return {"entries": [], "error": str(err)}
        names = await _async_ip_names(hass)
        entries = parse_querylog(body, names, limit)
        _apply_yaml_names(hass, entries)
        return {"entries": entries}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_DNS_LOG, _dns_log, schema=DNS_LOG_SCHEMA, supports_response=SupportsResponse.ONLY
    )


def _dns_rule_domain(value: Any) -> str:
    from .dns import rule_domain

    try:
        return rule_domain(value)
    except ValueError as err:
        raise vol.Invalid(str(err)) from err


DNS_RULE_SCHEMA = vol.Schema(
    {vol.Required("domaine"): _dns_rule_domain, vol.Required("action"): vol.In(["autoriser", "bloquer"]), vol.Optional("preuve"): str}
)


@callback
def _async_register_dns_rule(hass: HomeAssistant) -> None:
    """`nives.dns_rule`: allows or blocks one domain in AdGuard Home's user
    rules (dns.py). Administrators only, and only with the core's proof: signed
    with the hash of the pairing token, after the owner said yes on the Homelab page. An
    automation or a script, even one the language model wrote, cannot make it."""
    if hass.services.has_service(DOMAIN, SERVICE_DNS_RULE):
        return
    from homeassistant.exceptions import HomeAssistantError
    from homeassistant.helpers.service import async_register_admin_service

    from .dns import async_set_rule, check_proof

    async def _dns_rule(call: ServiceCall) -> ServiceResponse:
        token = next((t for e in hass.config_entries.async_entries(DOMAIN) if (t := entry_token(e.data))), None)
        if not check_proof(call.data.get("preuve"), call.data["domaine"], call.data["action"], token, time.time()):
            raise HomeAssistantError("Only the Homelab page of Igor can change AdGuard Home's rules")
        try:
            changed = await async_set_rule(hass, call.data["domaine"], call.data["action"] == "autoriser")
        except LookupError as err:
            raise HomeAssistantError(str(err)) from err
        return {"ok": True, "change": changed}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_DNS_RULE, _dns_rule, schema=DNS_RULE_SCHEMA, supports_response=SupportsResponse.OPTIONAL
    )


DNS_MAP_SCHEMA = vol.Schema(
    {vol.Optional("minutes", default=15): vol.All(vol.Coerce(int), vol.Range(min=1, max=120))}
)


def _geo_db(hass: HomeAssistant):
    """The IP databases (geo.py), one for every card that locates addresses."""
    from .geo import GeoDB

    store = hass.data.setdefault(DOMAIN, {})
    if "geo" not in store:
        store["geo"] = GeoDB(Path(hass.config.path(".storage", "nives_geo")))
    return store["geo"]


async def _read_capped(response: aiohttp.ClientResponse, cap: int) -> bytes:
    """The whole body, up to `cap` bytes (one more says « too large »).
    `content.read(n)` returns what has arrived so far, not n bytes."""
    chunks: list[bytes] = []
    total = 0
    async for chunk in response.content.iter_chunked(1 << 16):
        chunks.append(chunk)
        total += len(chunk)
        if total >= cap:
            break
    return b"".join(chunks)[:cap]


def _apply_yaml_names(hass: HomeAssistant, entries: list[dict]) -> None:
    """The names given in the nives: block win over AdGuard's own."""
    names = _yaml_names(hass)
    if names:
        for e in entries:
            if e.get("client") in names:
                e["name"] = names[e["client"]]


def _yaml_names(hass: HomeAssistant) -> dict[str, str]:
    """`names:` of the nives: block, by MAC (upper case) or IP."""
    out = {}
    for k, v in (hass.data.get(NAMES_KEY) or {}).items():
        key = str(k).strip()
        out[key.upper() if ":" in key and "." not in key and key.count(":") == 5 else key] = str(v)
    return out


async def _async_ip_names(hass: HomeAssistant) -> dict[str, str]:
    """IP → name for the DNS cards (the inventory's named addresses)."""
    inv = await _async_inventory(hass)
    return {ip: h["name"] for ip, h in inv["by_ip"].items() if h.get("name")}


async def _async_inventory(hass: HomeAssistant) -> dict:
    """Who is who on the network, for every network card: by IP and by MAC,
    {name, mac, ip, vlan}. From, in order of trust: the `names:` of the nives:
    block, OPNsense's DHCP leases and ARP table (kept a minute), Home
    Assistant's device trackers. `notes` says what could not be read."""
    import time as _time

    from .opnsense import OPNsense, parse_arp, parse_leases

    store = hass.data.setdefault(DOMAIN, {})
    cached = store.get("inventory")
    if cached and _time.monotonic() - cached[0] < 60:
        return cached[1]
    by_ip: dict[str, dict] = {}
    own: set[str] = set()
    notes: list[str] = []
    conf = hass.data.get(OPNSENSE_KEY)
    if conf:
        router = store.get("opnsense")
        if router is None or router.url != conf["url"].rstrip("/"):
            router = store["opnsense"] = OPNsense(conf)
        session = async_get_clientsession(hass, router.verify_ssl)
        try:
            hosts, own = parse_arp(await router.arp(session))
            by_ip.update({ip: {**h, "ip": ip} for ip, h in hosts.items()})
        except (PermissionError, FileNotFoundError, ValueError, aiohttp.ClientError, TimeoutError) as err:
            notes.append(f"ARP: {err}")
        try:
            leases = parse_leases(await router.leases(session))
            if router.lease_path is None:
                notes.append("DHCP leases: none readable (privilege « Services: DHCP: Kea(v4) », « Services: Dnsmasq DNS/DHCP: Settings » or « Status: DHCP leases »?)")
            for ip, lease in leases.items():
                h = by_ip.setdefault(ip, {"ip": ip, "mac": lease["mac"], "name": "", "net": lease["net"], "vendor": ""})
                h["name"] = lease["name"] or h.get("name", "")
                h["mac"] = h.get("mac") or lease["mac"]
        except (ValueError, aiohttp.ClientError, TimeoutError) as err:
            notes.append(f"DHCP leases: {err}")
    for st in hass.states.async_all("device_tracker"):
        a = st.attributes
        ip = a.get("ip") or a.get("ip_address")
        mac = str(a.get("mac") or a.get("mac_address") or "").upper()
        if not isinstance(ip, str) or not ip:
            continue
        h = by_ip.setdefault(ip, {"ip": ip, "mac": mac, "name": "", "net": "", "vendor": ""})
        if not h.get("name"):
            h["name"] = str(a.get("host_name") or st.name or "")
        h["mac"] = h.get("mac") or mac
    names = _yaml_names(hass)
    by_mac: dict[str, dict] = {}
    for ip, h in by_ip.items():
        mac = (h.get("mac") or "").upper()
        h["mac"] = mac
        h["name"] = names.get(ip) or names.get(mac) or h.get("name") or ""
        if mac:
            by_mac[mac] = h
    for key, name in names.items():
        if key.count(":") == 5 and key not in by_mac:
            by_mac[key] = {"ip": "", "mac": key, "name": name, "net": "", "vendor": ""}
    inv = {"by_ip": by_ip, "by_mac": by_mac, "own": own, "notes": notes}
    store["inventory"] = (_time.monotonic(), inv)
    return inv


def _openwrt_aps(hass: HomeAssistant) -> list:
    """The OpenWrt access points of the `nives:` block, their sessions kept."""
    from .openwrt import AccessPoint

    store = hass.data.setdefault(DOMAIN, {}).setdefault("openwrt_aps", {})
    out = []
    for conf in hass.data.get(OPENWRT_KEY) or []:
        ap = store.get(conf["url"]) or store.setdefault(conf["url"], AccessPoint(conf))
        out.append(ap)
    return out


@callback
def _async_register_dns_map(hass: HomeAssistant) -> None:
    """`nives.dns_map`: where the DNS answers of the last minutes point to,
    per country and operator (geo.py), for the world map card. Administrators
    only. The IP databases are downloaded the first time, then monthly."""
    if hass.services.has_service(DOMAIN, SERVICE_DNS_MAP):
        return
    from datetime import datetime as _dt, timezone as _tz

    from homeassistant.helpers.service import async_register_admin_service

    from .dns import async_read_querylog, parse_querylog
    from .geo import ATTRIBUTION, DBIP_URL, KINDS, MAX_DOWNLOAD, REQUIREMENT, GeoDB, aggregate, months, parse_time

    db = _geo_db(hass)
    state = {"task": None, "failed_at": 0.0, "error": "", "cache": {}}

    async def _download() -> None:
        session = async_get_clientsession(hass)
        try:
            for kind in KINDS:
                got = None
                for month in months(_dt.now(_tz.utc).date()):
                    url = DBIP_URL.format(kind=kind, month=month)
                    async with session.get(url, timeout=aiohttp.ClientTimeout(total=300)) as response:
                        if response.status == 404:
                            continue
                        if response.status != 200:
                            raise ValueError(f"HTTP {response.status}")
                        got = await _read_capped(response, MAX_DOWNLOAD + 1)
                        if len(got) > MAX_DOWNLOAD:
                            raise ValueError("file too large")
                        break
                if got is None:
                    raise ValueError("no database published")
                await hass.async_add_executor_job(db.install, kind, got)
            state["error"] = ""
            _LOGGER.info("Igor: IP databases (DB-IP lite) up to date")
        except (aiohttp.ClientError, TimeoutError, ValueError, OSError, EOFError) as err:
            state["failed_at"], state["error"] = time.monotonic(), str(err) or type(err).__name__
            _LOGGER.warning("Igor: IP databases not downloaded: %s", state["error"])

    def _ensure() -> None:
        busy = state["task"] is not None and not state["task"].done()
        if busy or db.fresh() or time.monotonic() - state["failed_at"] < 6 * 3600 and state["failed_at"]:
            return
        state["task"] = hass.async_create_background_task(_download(), "igor_geo_download")

    async def _dns_map(call: ServiceCall) -> ServiceResponse:
        minutes = call.data["minutes"]
        if not state.get("reader"):
            # The database reader, installed on first use (not a manifest
            # requirement: Igor must load even when it cannot be installed).
            from homeassistant.requirements import RequirementsNotFound, async_process_requirements

            try:
                await async_process_requirements(hass, DOMAIN, [REQUIREMENT])
                state["reader"] = True
            except RequirementsNotFound as err:
                return {"countries": [], "status": "error", "error": f"maxminddb: {err}", "attribution": ATTRIBUTION}
        _ensure()
        if not await hass.async_add_executor_job(db.open):
            busy = state["task"] is not None and not state["task"].done()
            return {"countries": [], "status": "downloading" if busy else "unavailable",
                    "error": state["error"], "attribution": ATTRIBUTION}
        cached = state["cache"].get(minutes)
        if cached and time.monotonic() - cached[0] < 20:
            return cached[1]
        since = _dt.now(_tz.utc) - timedelta(minutes=minutes)
        names = await _async_ip_names(hass)
        entries: list[dict] = []
        params = {"limit": "500"}
        try:
            for _ in range(6):  # 3000 lines at most
                body = await async_read_querylog(hass, params)
                page = parse_querylog(body, names, 500)
                entries += page
                oldest = body.get("oldest") if isinstance(body, dict) else ""
                at = parse_time(oldest)
                if len(page) < 500 or at is None or at < since:
                    break
                params = {"limit": "500", "older_than": oldest}
        except LookupError as err:
            return {"countries": [], "status": "error", "error": str(err), "attribution": ATTRIBUTION}
        _apply_yaml_names(hass, entries)
        out = await hass.async_add_executor_job(aggregate, entries, db, since)
        out.update({"status": "ok", "minutes": minutes, "home": hass.config.country or "",
                    "attribution": ATTRIBUTION})
        state["cache"][minutes] = (time.monotonic(), out)
        return out

    async_register_admin_service(
        hass, DOMAIN, SERVICE_DNS_MAP, _dns_map, schema=DNS_MAP_SCHEMA, supports_response=SupportsResponse.ONLY
    )


@callback
def _async_register_wifi(hass: HomeAssistant) -> None:
    """`nives.wifi_clients`: who is on which Wi-Fi, read from the OpenWrt
    access points of the `nives:` block (openwrt.py). Administrators only."""
    if hass.services.has_service(DOMAIN, SERVICE_WIFI):
        return
    from homeassistant.helpers.service import async_register_admin_service

    from .openwrt import UbusError

    async def _wifi(call: ServiceCall) -> ServiceResponse:
        aps = _openwrt_aps(hass)
        if not aps:
            return {"aps": [], "error": "no OpenWrt access point in the nives: block"}
        inv = await _async_inventory(hass)
        known = {mac: {"name": h.get("name", ""), "ip": h.get("ip", "")} for mac, h in inv["by_mac"].items()}
        yaml_names = _yaml_names(hass)
        out = []
        for ap in aps:
            session = async_get_clientsession(hass, ap.verify_ssl)
            try:
                got = await ap.read(session, known)
                for radio in got["radios"]:
                    for c in radio["clients"]:
                        # The nives: block's names win over the access point's.
                        c["name"] = yaml_names.get(c["mac"]) or yaml_names.get(c["ip"]) or c["name"]
                out.append(got)
            except (UbusError, aiohttp.ClientError, TimeoutError, ValueError) as err:
                _LOGGER.debug("OpenWrt %s: %s", ap.name, err)
                out.append({"name": ap.name, "radios": [], "error": str(err) or type(err).__name__})
        return {"aps": out}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_WIFI, _wifi, schema=vol.Schema({}), supports_response=SupportsResponse.ONLY
    )


@callback
def _async_register_net_map(hass: HomeAssistant) -> None:
    """`nives.net_map`: who talks to whom through the router (opnsense.py),
    with names from DHCP, ARP, Home Assistant and the Wi-Fi access points,
    and internet addresses grouped by operator. Administrators only."""
    if hass.services.has_service(DOMAIN, SERVICE_NET_MAP):
        return
    from homeassistant.helpers.service import async_register_admin_service

    from .openwrt import UbusError
    from .opnsense import MAX_STATES, add_vpn, build_blocked, build_map, ip_kind, parse_log, parse_rules, parse_states, parse_wireguard, rules_full, rules_total
    from .opnsense_debits import (ECART_MAX_S, debits, memoire_etats, octets_frais, parse_gateways, parse_traffic,
                                  poser_debits)

    # `etats` : (heure, octets par connexion, relevé complet) ; `trafic` : les compteurs du relevé d'avant.
    state: dict[str, Any] = {"cache": None, "etats": None, "trafic": None}

    async def _trafic(router, session) -> list[dict]:
        """Each interface's Mbit/s since the last reading; the first time, two readings a moment apart."""
        lu = parse_traffic(await router.traffic(session))
        avant = state["trafic"]
        if not avant or not 0 <= lu["time"] - avant["time"] <= ECART_MAX_S:
            avant = lu
            await asyncio.sleep(1.5)
            lu = parse_traffic(await router.traffic(session))
        state["trafic"] = lu
        return debits(avant, lu)

    async def _net_map(call: ServiceCall) -> ServiceResponse:
        conf = hass.data.get(OPNSENSE_KEY)
        if not conf:
            return {"nodes": [], "edges": [], "error": "no opnsense: in the nives: block"}
        cached = state["cache"]
        if cached and time.monotonic() - cached[0] < 8:
            return cached[1]
        inv = await _async_inventory(hass)
        router = hass.data[DOMAIN].get("opnsense")
        if router is None:
            return {"nodes": [], "edges": [], "error": "OPNsense not read yet"}
        session = async_get_clientsession(hass, router.verify_ssl)
        try:
            states_body = await router.states(session)
        except (PermissionError, FileNotFoundError, ValueError, aiohttp.ClientError, TimeoutError) as err:
            return {"nodes": [], "edges": [], "error": f"states: {err}" if str(err) else type(err).__name__}
        hosts = {ip: dict(h) for ip, h in inv["by_ip"].items()}
        own = set(inv["own"])
        # The Wi-Fi: network and signal by MAC.
        extra: dict[str, dict] = {}
        by_mac: dict[str, dict] = {}
        known = {mac: {"name": h.get("name", ""), "ip": h.get("ip", "")} for mac, h in inv["by_mac"].items()}
        for ap in _openwrt_aps(hass):
            try:
                got = await ap.read(async_get_clientsession(hass, ap.verify_ssl), known)
            except (UbusError, aiohttp.ClientError, TimeoutError, ValueError):
                continue
            for radio in got["radios"]:
                for c in radio["clients"]:
                    by_mac[c["mac"]] = {"ssid": radio["ssid"], "signal": c["signal"], "ap": got["name"]}
        for ip, h in hosts.items():
            w = by_mac.get(h.get("mac", ""))
            if w:
                extra[ip] = {"ssid": w["ssid"], "signal": w["signal"], "ap": w["ap"]}
        # Internet addresses by operator, when the IP databases are there.
        db = _geo_db(hass)
        try:
            ready = await hass.async_add_executor_job(db.open)
        except ImportError:
            ready = False
        connexions, lu_a, avant = parse_states(states_body), time.monotonic(), state["etats"]
        if avant:
            octets_frais(avant[1], connexions, avant[2])
        state["etats"] = (lu_a, memoire_etats(connexions), len(connexions) < MAX_STATES)
        out = await hass.async_add_executor_job(
            build_map, connexions, hosts, own, db.locate if ready else None, extra
        )
        poser_debits(out["edges"], lu_a - avant[0] if avant else 0.0)
        out["error"] = ""
        out["notes"] = list(inv["notes"])
        # How many connections the firewall holds: OPNsense's own count, not the rows it gave.
        out["states_total"] = rules_total(states_body)
        # What the firewall refused (its log) and its rules, when the key may read them.
        out["blocked"], out["rules"] = [], []
        try:
            entries = parse_log(await router.log(session))
            out["blocked"] = await hass.async_add_executor_job(build_blocked, entries, hosts, own, db.locate if ready else None)
            # A device only seen refused still gets its place on the map.
            have = {n["id"] for n in out["nodes"]}
            for b in out["blocked"]:
                for nid in (b["a"], b["b"]):
                    if nid in have:
                        continue
                    have.add(nid)
                    if nid.startswith("net:"):
                        out["nodes"].append({"id": nid, "kind": "remote", "name": nid[4:], "cc": ""})
                    elif nid != "router":
                        h, x = hosts.get(nid, {}), extra.get(nid, {})
                        out["nodes"].append({"id": nid, "kind": "device", "ip": nid, "name": h.get("name") or nid,
                                             "mac": h.get("mac", ""), "net": x.get("ssid") or h.get("net", ""),
                                             "vlan": h.get("net", ""), "vendor": h.get("vendor", ""), "signal": x.get("signal")})
        except (PermissionError, FileNotFoundError) as err:
            out["notes"].append(f"firewall log: {err} (privilege « Diagnostics: Logs: Firewall: Live View »)")
        except (ValueError, aiohttp.ClientError, TimeoutError) as err:
            out["notes"].append(f"firewall log: {err}")
        try:
            corps = await router.rules(session)
            out["rules"], out["rules_total"], out["rules_full"] = parse_rules(corps), rules_total(corps), rules_full(corps)
        except (PermissionError, FileNotFoundError, ValueError, aiohttp.ClientError, TimeoutError):
            out["rules"] = []
        # WireGuard's peers: who is on the VPN, from where outside the house.
        out["vpn"] = []
        try:
            out["vpn"] = parse_wireguard(await router.wireguard(session), time.time(), db.locate if ready else None)
            add_vpn(out, out["vpn"])
        except (PermissionError, FileNotFoundError) as err:
            out["notes"].append(f"wireguard: {err} (privilege « VPN: WireGuard: Status »)")
        except Exception as err:  # noqa: BLE001 - the VPN is a bonus: never the whole map
            out["notes"].append(f"wireguard: {err}")
        # What flows through each interface, and the ways out to the internet: bonuses too, a note says what is missing.
        # Read together and cut short: Igor's core gives the whole map 8 s.
        bonus = (
            ("traffic", _trafic, "Reporting: Traffic"),
            ("gateways", type(router).gateways, "System: Gateways"),
        )
        lus = await asyncio.gather(*(asyncio.wait_for(lire(router, session), 3) for _, lire, _ in bonus), return_exceptions=True)
        for (cle, _, droit), lu in zip(bonus, lus):
            out[cle] = []
            try:
                if isinstance(lu, BaseException):
                    raise lu
                out[cle] = parse_gateways(*lu) if cle == "gateways" else lu
            except (PermissionError, FileNotFoundError) as err:
                out["notes"].append(f"{cle}: {err} (privilege « {droit} »)")
            except Exception as err:  # noqa: BLE001
                out["notes"].append(f"{cle}: {err}" if str(err) else f"{cle}: {type(err).__name__}")
        # Each network (VLAN) and the router's address on it.
        out["vlans"] = sorted(
            ({"name": hosts[ip].get("net", ""), "gateway": ip} for ip in own
             if hosts.get(ip, {}).get("net") and not str(hosts[ip]["net"]).upper().startswith("WAN")
             and ip_kind(ip) == "local"),
            key=lambda v: v["name"],
        )
        state["cache"] = (time.monotonic(), out)
        return out

    async_register_admin_service(
        hass, DOMAIN, SERVICE_NET_MAP, _net_map, schema=vol.Schema({}), supports_response=SupportsResponse.ONLY
    )


@callback
def _async_register_wifi_scan(hass: HomeAssistant) -> None:
    """`nives.wifi_scan`: the Wi-Fi networks around, heard by the OpenWrt
    access points (openwrt.py). Administrators only; only when asked (a
    radio may pause a second or two while it listens)."""
    if hass.services.has_service(DOMAIN, SERVICE_WIFI_SCAN):
        return
    from homeassistant.helpers.service import async_register_admin_service

    from .openwrt import UbusError

    async def _scan(call: ServiceCall) -> ServiceResponse:
        aps = _openwrt_aps(hass)
        if not aps:
            return {"aps": [], "error": "no OpenWrt access point in the nives: block"}
        out = []
        for ap in aps:
            try:
                nets = await ap.scan(async_get_clientsession(hass, ap.verify_ssl))
                out.append({"name": ap.name, "networks": nets})
            except (UbusError, aiohttp.ClientError, TimeoutError, ValueError) as err:
                out.append({"name": ap.name, "networks": [], "error": str(err) or type(err).__name__})
        return {"aps": out}

    async_register_admin_service(
        hass, DOMAIN, SERVICE_WIFI_SCAN, _scan, schema=vol.Schema({}), supports_response=SupportsResponse.ONLY
    )


# Optional, in configuration.yaml (the options flow sets the same):
#   nives:
#     key_entity: binary_sensor.usb_key
#     alarm_entity: input_boolean.alarm
#     alarm_active_entity: binary_sensor.alarm_triggered
#     disarm_code: !secret igor_disarm_code
#     allowed_users: [Jean]     # still answered while the key is away
#     openwrt:                  # Wi-Fi access points read for the Wi-Fi card
#       - url: http://192.168.1.2
#         username: igor        # a read-only rpcd login (DOCS.md)
#         password: !secret openwrt_igor
OPENWRT_SCHEMA = vol.Schema(
    {
        vol.Required("url"): vol.All(cv.string, vol.Match(r"^https?://", msg="an http(s) address")),
        vol.Required("username"): cv.string,
        vol.Required("password"): cv.string,
        vol.Optional("name"): cv.string,
        vol.Optional("verify_ssl", default=True): cv.boolean,
    }
)
#     opnsense:                 # the router, read for the network map
#       url: https://192.168.1.1
#       key: !secret opnsense_igor_key
#       secret: !secret opnsense_igor_secret
#       verify_ssl: false
OPNSENSE_SCHEMA = vol.Schema(
    {
        vol.Required("url"): vol.All(cv.string, vol.Match(r"^https?://", msg="an http(s) address")),
        vol.Required("key"): cv.string,
        vol.Required("secret"): cv.string,
        vol.Optional("verify_ssl", default=True): cv.boolean,
    }
)
CONFIG_SCHEMA = vol.Schema(
    {
        DOMAIN: vol.Schema(
            {
                vol.Optional("key_entity"): cv.entity_id,
                vol.Optional("alarm_entity"): cv.entity_id,
                vol.Optional("alarm_active_entity"): cv.entity_id,
                vol.Optional("disarm_code"): vol.All(cv.string, vol.Match(r"^\d{4,12}$", msg="4 to 12 digits")),
                vol.Optional("allowed_users", default=[]): vol.All(cv.ensure_list, [cv.string]),
                vol.Optional("lock_threads"): cv.boolean,
                vol.Optional("openwrt", default=[]): vol.All(cv.ensure_list, [OPENWRT_SCHEMA]),
                vol.Optional("opnsense"): OPNSENSE_SCHEMA,
                # Names for the network cards, by MAC or IP: { "AA:BB:…": TV }
                vol.Optional("names", default={}): {cv.string: cv.string},
            }
        )
    },
    extra=vol.ALLOW_EXTRA,
)


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """The `nives:` block of configuration.yaml, if any: the house's locks."""
    from .security import YAML_KEY, hash_code

    block = dict(config.get(DOMAIN) or {})
    hass.data[OPENWRT_KEY] = list(block.pop("openwrt", None) or [])
    hass.data[OPNSENSE_KEY] = block.pop("opnsense", None)
    hass.data[NAMES_KEY] = dict(block.pop("names", None) or {})
    code = block.pop("disarm_code", None)
    if code:
        block[CONF_CODE_HASH] = await hass.async_add_executor_job(hash_code, str(code))
    hass.data[YAML_KEY] = block
    if block:
        _async_register_disarm(hass)
    return True


DISARM_SCHEMA = vol.Schema({vol.Required("code"): vol.All(str, vol.Length(min=1, max=32))})
# Only an input_boolean can be a screen's maintenance lock.
UNLOCK_SCREEN_SCHEMA = vol.Schema({
    vol.Required("code"): vol.All(str, vol.Length(min=1, max=32)),
    vol.Required("entity_id"): vol.All(str, vol.Match(r"^input_boolean\.[a-z0-9_]+$")),
})


@callback
def _async_register_disarm(hass: HomeAssistant) -> None:
    """`nives.disarm`: the alarm off with its code (security.py). Answers
    {ok, message}; five wrong codes in ten minutes lock it for ten minutes
    (`locked`: the code was not checked; `unconfigured`: nothing to check it against)."""
    if hass.services.has_service(DOMAIN, SERVICE_DISARM):
        return
    from .security import DisarmGuard, async_disarm, check_code, security_event
    from .security import settings as security_settings

    guard = DisarmGuard()

    async def _disarm(call: ServiceCall) -> ServiceResponse:
        sec = security_settings(hass)
        stored, alarm = sec.get(CONF_CODE_HASH), sec.get(CONF_ALARM_ENTITY)
        if not stored or not alarm:
            return {"ok": False, "unconfigured": True, "message": "Aucun code ou aucune alarme configurés (options d'Igor)."}
        wait = guard.blocked()
        if wait:
            return {"ok": False, "locked": True, "message": f"Trop d'essais : réessayez dans {int(wait // 60) + 1} min."}
        good = await hass.async_add_executor_job(check_code, str(call.data["code"]), stored)
        if not good:
            guard.failed()
            security_event(hass, "bad_code", user=call.context.user_id)
            persistent_notification.async_create(
                hass, "Un code de désarmement erroné a été saisi.", title="Igor · sécurité", notification_id="igor_bad_code"
            )
            _LOGGER.warning("Igor: wrong disarm code")
            return {"ok": False, "message": "Code erroné."}
        guard.succeeded()
        await async_disarm(hass, alarm)
        security_event(hass, "disarmed", user=call.context.user_id)
        _LOGGER.info("Igor: alarm disarmed with the code")
        return {"ok": True, "message": "Alarme désarmée."}

    hass.services.async_register(
        DOMAIN, SERVICE_DISARM, _disarm, schema=DISARM_SCHEMA, supports_response=SupportsResponse.OPTIONAL
    )

    async def _unlock_screen(call: ServiceCall) -> ServiceResponse:
        """A screen's maintenance lock off (the car's head unit lent to a
        garage): the same code and the same lockout as the alarm."""
        sec = security_settings(hass)
        stored = sec.get(CONF_CODE_HASH)
        entity_id = str(call.data["entity_id"])
        # Never the alarm: this service only ever opens a screen.
        if entity_id == sec.get(CONF_ALARM_ENTITY) or entity_id == sec.get(CONF_ALARM_ACTIVE):
            return {"ok": False, "message": "Cette entité est l'alarme, pas un écran."}
        if not stored:
            return {"ok": False, "message": "Aucun code configuré (options d'Igor)."}
        wait = guard.blocked()
        if wait:
            return {"ok": False, "message": f"Trop d'essais : réessayez dans {int(wait // 60) + 1} min."}
        good = await hass.async_add_executor_job(check_code, str(call.data["code"]), stored)
        if not good:
            guard.failed()
            security_event(hass, "bad_code", user=call.context.user_id, screen=entity_id)
            persistent_notification.async_create(
                hass, "Un code erroné a été saisi pour sortir du mode maintenance.", title="Igor · sécurité", notification_id="igor_bad_code"
            )
            return {"ok": False, "message": "Code erroné."}
        guard.succeeded()
        await hass.services.async_call("input_boolean", "turn_off", {"entity_id": entity_id}, blocking=True)
        security_event(hass, "screen_unlocked", user=call.context.user_id, screen=entity_id)
        return {"ok": True, "message": "Déverrouillé."}

    hass.services.async_register(
        DOMAIN, "unlock_screen", _unlock_screen, schema=UNLOCK_SCREEN_SCHEMA, supports_response=SupportsResponse.OPTIONAL
    )


async def _async_update_listener(hass: HomeAssistant, entry: IgorConfigEntry) -> None:
    """Reload the config entry when options change, so a changed memory
    setting applies at once."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: IgorConfigEntry) -> bool:
    """Unload a config entry."""
    platforms = getattr(entry.runtime_data, "platforms", None) or _get_platforms()
    urls = getattr(entry.runtime_data, "frontend_url", None) or []
    if isinstance(urls, str):
        urls = [urls]
    if urls:
        from homeassistant.components import frontend

        for url in urls:
            frontend.remove_extra_js_url(hass, url)
    return await hass.config_entries.async_unload_platforms(entry, platforms)


def _map_diag(hass: HomeAssistant, name: str, ok: bool, detail: str = "") -> None:
    """The last word of each of the map's services, for the map's diagnostic panel."""
    store = hass.data.setdefault(DOMAIN, {}).setdefault("map_diag", {})
    prev = store.get(name) or {}
    store[name] = {"ok": bool(ok), "detail": str(detail)[:240], "at": time.time(),
                   "calls": int(prev.get("calls") or 0) + 1, "fails": int(prev.get("fails") or 0) + (0 if ok else 1)}


def _map_opt(hass: HomeAssistant, key: str) -> str:
    """An option of Igor's (the map's extras), or ""."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        v = str({**entry.data, **entry.options}.get(key) or "").strip()
        if v:
            return v
    return ""


def _register_map_extras(hass: HomeAssistant) -> None:
    """The vignette's extras (Foursquare, Tavily) and a stop's departures
    (PRIM, SNCF), asked by the card, the keys kept here. Answers kept a
    while: a place 12 h, a stop 30 s (each key's quota spared)."""
    from . import extras as X
    from .const import CONF_FSQ_KEY, CONF_PRIM_KEY, CONF_SNCF_KEY, CONF_TAVILY_KEY

    cache: dict[str, tuple[float, Any]] = {}

    def cached(key: str, ttl: float) -> Any:
        hit = cache.get(key)
        return hit[1] if hit and time.time() - hit[0] < ttl else None

    def keep(key: str, val: Any) -> Any:
        if len(cache) > 600:
            for k in sorted(cache, key=lambda k: cache[k][0])[:200]:
                cache.pop(k, None)
        cache[key] = (time.time(), val)
        return val

    def num(q: Any, k: str) -> float | None:
        try:
            v = float(q.get(k))
        except (TypeError, ValueError):
            return None
        return v if v == v else None

    class PlaceMoreView(HomeAssistantView):
        url = "/api/nives/place/more"
        name = "api:nives:place:more"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            q = request.query
            lat, lon, name = num(q, "lat"), num(q, "lon"), str(q.get("name") or "").strip()[:80]
            if lat is None or lon is None or not name:
                return self.json({"ok": False, "error": "lat, lon, name"}, status_code=400)
            fk, tk = _map_opt(hass, CONF_FSQ_KEY), _map_opt(hass, CONF_TAVILY_KEY)
            ck = f"{lat:.4f},{lon:.4f},{X.norm(name)}"
            hit = cached(ck, 12 * 3600)
            if hit is not None:
                return self.json(hit)
            session = async_get_clientsession(hass)

            async def fsq() -> Any:
                if not fk:
                    return None
                url, params, headers = X.fsq_request(fk, lat, lon, name)
                try:
                    async with session.get(url, params=params, headers=headers, timeout=aiohttp.ClientTimeout(total=6)) as r:
                        if r.status != 200:
                            _LOGGER.debug("Foursquare: %s", r.status)
                            _map_diag(hass, "foursquare", False, f"HTTP {r.status} : {(await r.text())[:160]}")
                            return {"error": r.status}
                        got = X.fsq_parse(await r.json(content_type=None), name)
                        _map_diag(hass, "foursquare", True, f"« {name} » : " + ("trouvé" + (f", note {got['rating']}" if got and got.get("rating") else ", sans note") if got else "aucun lieu de ce nom à 250 m"))
                        return got
                except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
                    _map_diag(hass, "foursquare", False, f"injoignable : {type(err).__name__} {err}")
                    return None

            async def web_() -> Any:
                if not tk:
                    return None
                try:
                    async with session.post(X.TAVILY_URL, json=X.tavily_body(name, str(q.get("city") or ""), str(q.get("kind") or "")),
                                            headers={"Authorization": f"Bearer {tk}"}, timeout=aiohttp.ClientTimeout(total=9)) as r:
                        if r.status != 200:
                            _LOGGER.debug("Tavily: %s", r.status)
                            _map_diag(hass, "tavily", False, f"HTTP {r.status} : {(await r.text())[:160]}")
                            return {"error": r.status}
                        got = X.tavily_parse(await r.json(content_type=None))
                        _map_diag(hass, "tavily", True, f"« {name} » : " + (f"{len(got['results'])} source(s)" if got else "rien trouvé"))
                        return got
                except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
                    _map_diag(hass, "tavily", False, f"injoignable : {type(err).__name__} {err}")
                    return None

            f, w = await asyncio.gather(fsq(), web_())
            out = {"ok": True, "fsq": f if isinstance(f, dict) and "error" not in f else None, "web": w if isinstance(w, dict) and "error" not in w else None,
                   "keys": {"foursquare": bool(fk), "tavily": bool(tk)}}
            if (f is None or "error" not in (f or {})) and (w is None or "error" not in (w or {})):
                keep(ck, out)
            return self.json(out)

    class TransitView(HomeAssistantView):
        url = "/api/nives/transit"
        name = "api:nives:transit"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            q = request.query
            lat, lon, name = num(q, "lat"), num(q, "lon"), str(q.get("name") or "").strip()[:80]
            if lat is None or lon is None:
                return self.json({"ok": False, "error": "lat, lon"}, status_code=400)
            src = X.navitia_source(lon, lat, _map_opt(hass, CONF_PRIM_KEY) or None, _map_opt(hass, CONF_SNCF_KEY) or None)
            if not src:
                return self.json({"ok": True, "enabled": False})
            ck = f"t{lat:.4f},{lon:.4f},{X.norm(name)}"
            hit = cached(ck, 30)
            if hit is not None:
                return self.json(hit)
            base, headers = src
            session = async_get_clientsession(hass)

            which = "prim" if base == X.PRIM_BASE else "sncf"

            async def ask(path: str, params: dict[str, str]) -> Any:
                async with session.get(base + path, params=params, headers=headers, timeout=aiohttp.ClientTimeout(total=8)) as r:
                    if r.status != 200:
                        body = (await r.text())[:160]
                        _map_diag(hass, which, False, f"{path.split('/')[-1]} : HTTP {r.status} {body}")
                        raise aiohttp.ClientError(f"{which.upper()} a répondu {r.status}")
                    return await r.json(content_type=None)

            try:
                sk = f"s{lat:.4f},{lon:.4f},{X.norm(name)}"
                stop = cached(sk, 86400)
                if stop is None:
                    stop = X.pick_stop_area(await ask(*X.nearby_path(lon, lat)), name) or {}
                    keep(sk, stop)
                if not stop.get("id"):
                    _map_diag(hass, which, True, f"aucun arrêt à 300 m de {lat:.5f},{lon:.5f}" + (f" (« {name} »)" if name else ""))
                    return self.json(keep(ck, {"ok": True, "enabled": True, "stop": None, "departures": []}))
                deps = X.parse_departures(await ask(*X.departures_path(stop["id"])))
                _map_diag(hass, which, True, f"« {stop.get('name')} » : {len(deps['departures'])} départ(s)")
            except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
                if not isinstance(err, aiohttp.ClientError) or "a répondu" not in str(err):
                    _map_diag(hass, which, False, f"injoignable : {type(err).__name__} {err}")
                return self.json({"ok": False, "enabled": True, "error": str(err)[:120]})
            return self.json(keep(ck, {"ok": True, "enabled": True, "stop": stop, "source": "prim" if base == X.PRIM_BASE else "sncf", **deps}))

    class ParkedCarView(HomeAssistantView):
        """Where the car stands (the car's tracker of Igor's options): its
        last position and since when it has not moved (a head unit asleep
        sends nothing: its last word is where the car was left)."""
        url = "/api/nives/car/parked"
        name = "api:nives:car:parked"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            tracker, _dest = _car_settings(hass)
            st = _car_state(hass, tracker) if tracker else hass.states.get(CAR_LIVE)
            if not st:
                return self.json({"ok": False, "tracker": tracker or None})
            try:
                lat, lon = float(st.attributes["latitude"]), float(st.attributes["longitude"])
            except (KeyError, TypeError, ValueError):
                return self.json({"ok": False, "tracker": tracker})
            speed = st.attributes.get("speed")
            try:
                speed = float(speed) if speed is not None else None
            except (TypeError, ValueError):
                speed = None
            age = time.time() - st.last_updated.timestamp()
            moving = age < 180 and (speed or 0) > 2
            return self.json({"ok": True, "tracker": tracker, "lat": lat, "lon": lon, "since": st.last_updated.isoformat(),
                              "age_s": round(age), "moving": moving, "accuracy": st.attributes.get("gps_accuracy")})

    class ElevationView(HomeAssistantView):
        """The altitudes along a line (a trail's profile), asked of the IGN
        by Igor's server (no key; no browser in the way)."""
        url = "/api/nives/elevation"
        name = "api:nives:elevation"
        requires_auth = True

        async def post(self, request: web.Request) -> web.Response:
            try:
                pts = [[float(p[0]), float(p[1])] for p in (await request.json()).get("points") or []][:150]
            except (ValueError, TypeError, IndexError, AttributeError):
                return self.json({"ok": False, "error": "points: [[lon, lat], …]"}, status_code=400)
            if len(pts) < 2:
                return self.json({"ok": False, "error": "deux points au moins"}, status_code=400)
            ck = "alt" + ";".join(f"{p[0]:.4f},{p[1]:.4f}" for p in pts)
            hit = cached(ck, 30 * 86400)
            if hit is not None:
                return self.json(hit)
            zs: list = []
            session = async_get_clientsession(hass)
            try:
                for i in range(0, len(pts), 50):
                    part = pts[i:i + 50]
                    async with session.get(X.IGN_ALTI_URL, params=X.alti_params(part), timeout=aiohttp.ClientTimeout(total=15)) as r:
                        if r.status != 200:
                            _map_diag(hass, "ign", False, f"HTTP {r.status} : {(await r.text())[:160]}")
                            return self.json({"ok": False, "error": f"IGN {r.status}"})
                        raw = await r.json(content_type=None)
                        got = X.alti_parse(raw, len(part))
                    if got is None:
                        _map_diag(hass, "ign", False, "réponse illisible : " + json.dumps(raw)[:160])
                        return self.json({"ok": False, "error": "réponse de l'IGN illisible"})
                    zs += got
            except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
                _map_diag(hass, "ign", False, f"injoignable : {type(err).__name__} {err}")
                return self.json({"ok": False, "error": "IGN injoignable"})
            _map_diag(hass, "ign", True, f"{len(zs)} altitudes")
            up, down = X.climb(zs)
            return self.json(keep(ck, {"ok": True, "z": zs, "up": up, "down": down}))

    class PhonePositionView(HomeAssistantView):
        """The phone's own position, sent by Igor Explorer while it is open:
        a device_tracker of Home Assistant (zone worked out as the house's
        others), for the automations, the people and Igor."""
        url = "/api/nives/phone/position"
        name = "api:nives:phone:position"
        requires_auth = True

        async def post(self, request: web.Request) -> web.Response:
            import re

            from homeassistant.components.zone import async_active_zone

            try:
                b = await request.json()
                lat, lon, acc = float(b["lat"]), float(b["lon"]), max(0.0, float(b.get("acc") or 0))
            except (ValueError, TypeError, KeyError):
                return self.json({"ok": False, "error": "lat, lon"}, status_code=400)
            ent = str(b.get("entity") or "device_tracker.igor_telephone")
            if not re.fullmatch(r"device_tracker\.[a-z0-9_]{1,60}", ent) or not (-90 <= lat <= 90 and -180 <= lon <= 180):
                return self.json({"ok": False, "error": "entité ou position invalide"}, status_code=400)
            # Jamais le traceur d'une autre intégration (le téléphone de quelqu'un,
            # une personne) : seulement ceux qu'Igor a créés lui-même.
            from homeassistant.helpers import entity_registry as er

            from .garde import entite_position_permise

            actuel = hass.states.get(ent)
            if not entite_position_permise(ent, er.async_get(hass).async_get(ent) is not None,
                                           actuel.attributes.get("source") if actuel else None, actuel is not None):
                return self.json({"ok": False, "error": "entité réservée"}, status_code=403)
            zone = async_active_zone(hass, lat, lon, acc)
            state = "home" if zone and zone.entity_id == "zone.home" else (zone.name if zone else "not_home")
            user = request.get("hass_user")
            attrs = {"source_type": "gps", "latitude": lat, "longitude": lon, "gps_accuracy": round(acc),
                     "friendly_name": "Voiture (GPS de l'autoradio, Igor)" if ent == "device_tracker.igor_voiture" else "Téléphone (Igor Explorer)",
                     "icon": "mdi:car-connected" if ent == "device_tracker.igor_voiture" else "mdi:cellphone-marker", "source": "Igor Explorer"}
            for k in ("speed", "heading"):
                try:
                    if b.get(k) is not None:
                        attrs["course" if k == "heading" else k] = round(float(b[k]), 1)
                except (TypeError, ValueError):
                    pass
            # What the phone's motion sensors say: still, on foot, in a vehicle.
            act = {"immobile": "immobile", "pied": "à pied", "vehicule": "en véhicule"}.get(str(b.get("activity") or ""))
            if act:
                attrs["activité"] = act
            for k, name in (("steps", "pas"), ("compass", "cap_boussole")):
                try:
                    if b.get(k) is not None:
                        attrs[name] = int(b[k])
                except (TypeError, ValueError):
                    pass
            if user is not None:
                attrs["user"] = user.name
            hass.states.async_set(ent, state, attrs)
            return self.json({"ok": True, "state": state})

    class MapDiagView(HomeAssistantView):
        """For the map's diagnostic panel: which keys are set (never their
        value) and the last word of each service."""
        url = "/api/nives/map/diag"
        name = "api:nives:map:diag"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            from .const import CONF_MAPBOX_TOKEN, CONF_NC_PASS, CONF_NC_URL, CONF_NC_USER

            keys = {"mapbox": bool(_map_opt(hass, CONF_MAPBOX_TOKEN)), "tomtom": bool(_traffic_key(hass)), "here": bool(_here_key(hass)),
                    "foursquare": bool(_map_opt(hass, CONF_FSQ_KEY)), "tavily": bool(_map_opt(hass, CONF_TAVILY_KEY)),
                    "prim": bool(_map_opt(hass, CONF_PRIM_KEY)), "sncf": bool(_map_opt(hass, CONF_SNCF_KEY)),
                    "nextcloud": bool(_map_opt(hass, CONF_NC_URL) and _map_opt(hass, CONF_NC_USER) and _map_opt(hass, CONF_NC_PASS))}
            cals = len(hass.states.async_entity_ids("calendar"))
            return self.json({"ok": True, "keys": keys, "calendars": cals, "now": time.time(),
                              "services": hass.data.get(DOMAIN, {}).get("map_diag", {})})

    hass.http.register_view(MapDiagView())
    _register_phone_live(hass)
    _register_transit_lines(hass)
    hass.http.register_view(PlaceMoreView())
    hass.http.register_view(TransitView())
    hass.http.register_view(PhonePositionView())
    hass.http.register_view(ElevationView())
    hass.http.register_view(ParkedCarView())
    _register_souvenirs(hass)


LEAVE_SENSOR = "sensor.igor_prochain_depart"


async def _async_leave_loop(hass: HomeAssistant) -> None:
    """Every 5 minutes: the house's calendars (calendar.*, Nextcloud's
    included) for the next 8 hours; each appointment with a place is placed
    (geocoded once), the way there asked (by car with its traffic, on foot
    when near), and the time to leave worked out. A warning 15 minutes
    before, then « Partez maintenant » (the notify service of Igor's options,
    else a notification in Home Assistant). sensor.igor_prochain_depart
    carries the next one for the map and the automations."""
    from datetime import datetime, timezone

    from homeassistant.util import dt as dt_util

    from . import leave as LV
    from .const import CONF_LEAVE, CONF_LEAVE_NOTIFY

    await asyncio.sleep(90)
    places: dict[str, Any] = {}
    sent: set[str] = set()
    while True:
        try:
            on = True
            for entry in hass.config_entries.async_entries(DOMAIN):
                on = on and {**entry.data, **entry.options}.get(CONF_LEAVE, True) is not False
            if on:
                await _leave_once(hass, LV, places, sent, _map_opt(hass, CONF_LEAVE_NOTIFY), datetime.now(timezone.utc), dt_util.get_default_time_zone())
        except asyncio.CancelledError:
            raise
        except Exception as err:  # noqa: BLE001 - next round
            _LOGGER.debug("Partir à l'heure: %s", err)
            _map_diag(hass, "agendas", False, f"{type(err).__name__} {err}")
        await asyncio.sleep(300)


def _leave_origin(hass: HomeAssistant) -> tuple[float, float] | None:
    """Where you are: the house while the presence key is checked in;
    else the car's / phone's tracker of Igor's options, unless it says home
    (or is missing): the house."""
    from .const import CONF_KEY_ENTITY
    from .presence import home_for_certain
    from .security import settings as security_settings

    key = security_settings(hass).get(CONF_KEY_ENTITY)
    key_state = hass.states.get(key) if key else None
    if key_state is not None and home_for_certain(key_state.state) and hass.config.latitude is not None:
        return float(hass.config.latitude), float(hass.config.longitude)
    tracker, _dest = _car_settings(hass)
    ph = hass.states.get("device_tracker.igor_telephone")
    fresh_phone = ph is not None and time.time() - ph.last_updated.timestamp() < 900
    if not fresh_phone and hass.config.latitude is not None and any(
            s.state == "on" and s.attributes.get("device_class") in ("presence", "occupancy") for s in hass.states.async_all("binary_sensor")):
        return float(hass.config.latitude), float(hass.config.longitude)
    if fresh_phone:
        if ph.state == "home" and hass.config.latitude is not None:
            return float(hass.config.latitude), float(hass.config.longitude)
        try:
            return float(ph.attributes["latitude"]), float(ph.attributes["longitude"])
        except (KeyError, TypeError, ValueError):
            pass
    st = _car_state(hass, tracker) if tracker else None
    if st and st.state != "home":
        try:
            return float(st.attributes["latitude"]), float(st.attributes["longitude"])
        except (KeyError, TypeError, ValueError):
            pass
    if hass.config.latitude is None:
        return None
    return float(hass.config.latitude), float(hass.config.longitude)


async def _leave_once(hass: HomeAssistant, LV: Any, places: dict, sent: set, notify: str, now: Any, tz: Any) -> None:
    from homeassistant.util.location import distance as geo_distance

    cals = [s.entity_id for s in hass.states.async_all("calendar")]
    if not cals:
        hass.states.async_set(LEAVE_SENSOR, "none", {"friendly_name": "Igor · prochain départ", "icon": "mdi:calendar-clock"})
        return
    answers = await hass.services.async_call("calendar", "get_events", {"duration": {"hours": 8}}, target={"entity_id": cals},
                                             blocking=True, return_response=True)
    events = LV.upcoming(answers, now)
    origin = _leave_origin(hass)
    _map_diag(hass, "agendas", True, f"{len(cals)} agenda(s), {len(events)} rendez-vous avec un lieu dans les 8 h" + ("" if origin else ", position de départ inconnue"))
    car = hass.data.get(DOMAIN, {}).get("car_client")
    nxt = None
    for ev in events[:4]:
        loc = ev["location"]
        if loc not in places and car is not None:
            try:
                found = await car.geocode(loc, (origin[1], origin[0]) if origin else None, 1)
                f = found[0] if found else None
                places[loc] = (float(f["lat"]), float(f["lon"])) if f else None
            except Exception:  # noqa: BLE001 - asked again next round
                continue
        to = places.get(loc)
        if not to or not origin:
            continue
        km = (geo_distance(origin[0], origin[1], to[0], to[1]) or 0) / 1000
        mode = LV.mode_for(km)
        try:
            res = await hass.services.async_call(DOMAIN, SERVICE_ROUTE, {"from": list(origin), "to": list(to), "mode": mode},
                                                 blocking=True, return_response=True)
            r = (res or {}).get("route") or {}
            secs = float(r.get("duration") or 0)
        except Exception:  # noqa: BLE001 - a rough estimate then
            secs = 0
        if not secs:
            secs = km / (4.5 if mode == "pedestrian" else 35) * 3600 * 1.3
        p = LV.plan(ev["start"], secs, mode)
        stage = LV.stage_due(p["leave_at"], now, sent, ev["id"])
        if stage:
            sent.add(f"{ev['id']}|{stage}")
            title, text = LV.message(ev, p, stage, now, tz)
            if notify and notify.startswith("notify.") and hass.services.has_service("notify", notify[7:]):
                await hass.services.async_call("notify", notify[7:], {"title": title, "message": text,
                                                                     "data": {"tag": "igor_leave", "url": "/lovelace", "clickAction": "/lovelace"}}, blocking=False)
            else:
                persistent_notification.async_create(hass, text, title=title, notification_id="igor_leave")
            hass.bus.async_fire("igor_leave", {"stage": stage, "summary": ev["summary"], "location": loc, "lat": to[0], "lon": to[1],
                                               "leave_at": p["leave_at"].isoformat(), "travel_min": p["travel_min"], "mode": mode})
        if nxt is None:
            nxt = (ev, p, to)
    if nxt is None:
        hass.states.async_set(LEAVE_SENSOR, "none", {"friendly_name": "Igor · prochain départ", "icon": "mdi:calendar-clock"})
        return
    ev, p, to = nxt
    hass.states.async_set(LEAVE_SENSOR, p["leave_at"].isoformat(), {
        "friendly_name": "Igor · prochain départ", "icon": "mdi:calendar-clock", "device_class": "timestamp",
        "summary": ev["summary"], "location": ev["location"], "latitude": to[0], "longitude": to[1],
        "start": ev["start"].isoformat(), "travel_min": p["travel_min"], "mode": p["mode"], "calendar": ev["calendar"]})


def _nc_settings(hass: HomeAssistant) -> tuple[str, str, str, str] | None:
    from .const import CONF_NC_PASS, CONF_NC_PHOTOS, CONF_NC_URL, CONF_NC_USER

    url, user, pw = _map_opt(hass, CONF_NC_URL).rstrip("/"), _map_opt(hass, CONF_NC_USER), _map_opt(hass, CONF_NC_PASS)
    if not (url.startswith("https://") and user and pw):
        return None
    return url, user, pw, _map_opt(hass, CONF_NC_PHOTOS) or "Photos"


def _souvenirs_db(hass: HomeAssistant) -> Any:
    from . import souvenirs as SV
    from .places import storage_path

    store = hass.data.setdefault(DOMAIN, {})
    if store.get("souvenirs_db") is None:
        store["souvenirs_db"] = SV.SouvenirsDB(storage_path(Path(hass.config.path())).with_name("souvenirs.sqlite"))
    return store["souvenirs_db"]


async def _async_souvenirs_loop(hass: HomeAssistant) -> None:
    """Every 6 hours: Nextcloud's list of photos (one WebDAV SEARCH); the
    place and date Nextcloud read itself are kept as they are; a photo it has
    not read (an older Nextcloud) has its first 128 KB asked and its EXIF read,
    300 at most a round, a pause between each (the Pi and Nextcloud spared)."""
    from . import souvenirs as SV

    await asyncio.sleep(180)
    while True:
        nc = _nc_settings(hass)
        if nc:
            try:
                await _souvenirs_round(hass, SV, nc)
            except asyncio.CancelledError:
                raise
            except Exception as err:  # noqa: BLE001 - next round
                _LOGGER.debug("Souvenirs: %s", err)
                _map_diag(hass, "nextcloud", False, f"{type(err).__name__} {err}")
        await asyncio.sleep(6 * 3600 if nc else 600)


async def _souvenirs_round(hass: HomeAssistant, SV: Any, nc: tuple[str, str, str, str]) -> None:
    url, user, pw, folder = nc
    session = async_get_clientsession(hass)
    auth = aiohttp.BasicAuth(user, pw)
    db = await hass.async_add_executor_job(_souvenirs_db, hass)
    async with session.request("SEARCH", f"{url}/remote.php/dav/", data=SV.search_body(user, folder).encode(), auth=auth,
                               headers={"Content-Type": "text/xml"}, timeout=aiohttp.ClientTimeout(total=300)) as r:
        if r.status not in (200, 207):
            _LOGGER.warning("Souvenirs : Nextcloud a répondu %s à la recherche des photos", r.status)
            _map_diag(hass, "nextcloud", False, f"recherche des photos : HTTP {r.status} {(await r.text())[:160]}")
            return
        rows = SV.parse_search(await r.text())
        _map_diag(hass, "nextcloud", True, f"{len(rows)} photo(s) dans « {folder} », dont {sum(1 for x in rows if x['gps'])} déjà placée(s) par Nextcloud")
    known = await hass.async_add_executor_job(db.known)
    todo = []
    for row in rows:
        old = known.get(row["path"])
        if old and old[0] == row["mtime"] and (old[1] or row["gps"] is None and row["type"] != "image/jpeg"):
            continue
        if row["gps"] is not None or row["type"] != "image/jpeg":
            await hass.async_add_executor_job(db.put, row["path"], row["id"], row["mtime"], row["gps"], row["taken"], True)
        else:
            todo.append(row)
    await hass.async_add_executor_job(db.drop_missing, {r["path"] for r in rows})
    for row in todo[:300]:
        try:
            async with session.get(url + quote(row["path"]), auth=auth, headers={"Range": f"bytes=0-{SV.EXIF_BYTES - 1}"},
                                   timeout=aiohttp.ClientTimeout(total=30)) as r:
                if r.status not in (200, 206):
                    continue
                data = await r.content.read(SV.EXIF_BYTES)
        except (aiohttp.ClientError, asyncio.TimeoutError):
            continue
        gps, taken = SV.exif_gps(data)
        await hass.async_add_executor_job(db.put, row["path"], row["id"], row["mtime"], gps, taken, True)
        await asyncio.sleep(1.5)


def _register_souvenirs(hass: HomeAssistant) -> None:
    """The photos' places in a box, and a photo's preview (Nextcloud's own,
    asked with the app password kept here)."""

    class SouvenirsView(HomeAssistantView):
        url = "/api/nives/souvenirs"
        name = "api:nives:souvenirs"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            if not _nc_settings(hass):
                return self.json({"ok": True, "enabled": False, "photos": []})
            try:
                w, s_, e, n = (float(x) for x in str(request.query.get("bbox") or "").split(","))
            except ValueError:
                return self.json({"ok": False, "error": "bbox=w,s,e,n"}, status_code=400)
            db = await hass.async_add_executor_job(_souvenirs_db, hass)
            photos = await hass.async_add_executor_job(db.in_box, w, s_, e, n)
            counts = await hass.async_add_executor_job(db.counts)
            return self.json({"ok": True, "enabled": True, "photos": photos, "total": counts["photos"], "placed": counts["placed"], "to_read": counts["to_read"]})

    class SouvenirThumbView(HomeAssistantView):
        url = "/api/nives/souvenirs/thumb"
        name = "api:nives:souvenirs:thumb"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            nc = _nc_settings(hass)
            try:
                fid, size = int(request.query.get("id", "")), max(64, min(1600, int(request.query.get("s", "256"))))
            except ValueError:
                return web.Response(status=400)
            if not nc:
                return web.Response(status=404)
            db = await hass.async_add_executor_job(_souvenirs_db, hass)
            if not await hass.async_add_executor_job(db.has, fid):
                return web.Response(status=404)
            url, user, pw, _folder = nc
            try:
                async with async_get_clientsession(hass).get(f"{url}/index.php/core/preview", params={"fileId": str(fid), "x": str(size), "y": str(size), "a": "1"},
                                                             auth=aiohttp.BasicAuth(user, pw), timeout=aiohttp.ClientTimeout(total=20)) as r:
                    if r.status != 200:
                        return web.Response(status=502)
                    body = await r.read()
                    ctype = r.headers.get("Content-Type", "image/jpeg")
            except (aiohttp.ClientError, asyncio.TimeoutError):
                return web.Response(status=504)
            return web.Response(body=body, content_type=ctype.split(";")[0], headers={"Cache-Control": "private, max-age=86400"})

    hass.http.register_view(SouvenirsView())
    hass.http.register_view(SouvenirThumbView())


def _register_transit_lines(hass: HomeAssistant) -> None:
    """The transport lines in their colours and their stations, by zoom-11
    square: kept 30 days; a square not yet known is asked of Overpass in the
    background (one at a time), the map asks again a little later."""
    from . import transit_lines as TL
    from .places import OVERPASS, now, storage_path

    state: dict[str, Any] = {"db": None, "queue": [], "busy": False, "mirror": 0}

    def _db():
        if state["db"] is None:
            state["db"] = TL.TransitDB(storage_path(Path(hass.config.path())).with_name("transports.sqlite"))
        return state["db"]

    async def _worker() -> None:
        state["busy"] = True
        try:
            while state["queue"]:
                key = state["queue"].pop(0)
                z, x, y = (int(v) for v in key.split("/"))
                db = await hass.async_add_executor_job(_db)
                if await hass.async_add_executor_job(db.get, key, now()) is not None:
                    continue
                done = False
                for _ in range(len(OVERPASS)):
                    url = OVERPASS[state["mirror"] % len(OVERPASS)]
                    try:
                        async with async_get_clientsession(hass).post(url, data={"data": TL.query(TL.tile_bbox(z, x, y))}, headers={"User-Agent": "Igor-HomeAssistant (transit)"},
                                                                      timeout=aiohttp.ClientTimeout(total=170)) as r:
                            if r.status == 200:
                                data = await hass.async_add_executor_job(json.loads, await r.read())
                                if "runtime error" not in str(data.get("remark") or ""):
                                    got = await hass.async_add_executor_job(TL.parse, data.get("elements") or [])
                                    await hass.async_add_executor_job(db.put, key, got, now())
                                    _map_diag(hass, "lignes", True, f"carré {key} : {len(got['lines'])} ligne(s), {len(got['stations'])} station(s) ({url.split('/')[2]})")
                                    done = True
                                    break
                            _map_diag(hass, "lignes", False, f"carré {key} : Overpass {url.split('/')[2]} a répondu {r.status}")
                    except (aiohttp.ClientError, TimeoutError, ValueError) as err:
                        _map_diag(hass, "lignes", False, f"carré {key} : Overpass {url.split('/')[2]} injoignable ({type(err).__name__})")
                    state["mirror"] += 1
                if not done:
                    await asyncio.sleep(20)
                await asyncio.sleep(2)
        finally:
            state["busy"] = False

    class TransitLinesView(HomeAssistantView):
        url = "/api/nives/transit/lines"
        name = "api:nives:transit:lines"
        requires_auth = True

        async def get(self, request: web.Request) -> web.Response:
            try:
                z, x, y = (int(v) for v in request.query.get("t", "").split("/"))
            except ValueError:
                return self.json({"ok": False, "error": "t=11/x/y"}, status_code=400)
            if z != TL.Z:
                return self.json({"ok": False, "error": "zoom 11 seulement"}, status_code=400)
            key = f"{z}/{x}/{y}"
            db = await hass.async_add_executor_job(_db)
            got = await hass.async_add_executor_job(db.get, key, now())
            if got is not None:
                return self.json({"ok": True, "data": got})
            if key not in state["queue"]:
                state["queue"].insert(0, key)
                del state["queue"][12:]
            if not state["busy"]:
                hass.async_create_background_task(_worker(), "igor_transit_lines")
            old = await hass.async_add_executor_job(db.stale, key)
            return self.json({"ok": True, "pending": True, "data": old})

    hass.http.register_view(TransitLinesView())


def _phone_of(hass: HomeAssistant, user_id: str | None, wanted: str = "") -> tuple[str, str | None] | None:
    """The Home Assistant app of this person: its notify service
    (mobile_app_<device>) and its device_tracker."""
    from homeassistant.helpers import entity_registry as er
    from homeassistant.util import slugify

    services = hass.services.async_services().get("notify", {})
    entries = hass.config_entries.async_entries("mobile_app")
    pick = None
    if wanted:
        name = wanted.split(".", 1)[-1]
        pick = next((e for e in entries if "mobile_app_" + slugify(str(e.data.get("device_name") or "")) == name), None)
        if pick is None and name in services:
            return name, None
    if pick is None:
        mine = [e for e in entries if user_id and e.data.get("user_id") == user_id]
        pick = mine[0] if mine else (entries[0] if len(entries) == 1 else None)
    if pick is None:
        return None
    name = "mobile_app_" + slugify(str(pick.data.get("device_name") or ""))
    if name not in services:
        return None
    reg = er.async_get(hass)
    tracker = next((x.entity_id for x in reg.entities.values() if x.config_entry_id == pick.entry_id and x.domain == "device_tracker"), None)
    return name, tracker


def _register_phone_live(hass: HomeAssistant) -> None:
    """The map's position through the Home Assistant app, whose own page
    (the WebView) gets no position from the browser: while Igor's map is
    open, the app's high-accuracy mode is forced on (its position every few
    seconds) and a fresh position asked; the map gone (no word from it for
    3 minutes), it is forced off again — the battery spared."""
    live: dict[str, dict] = {}

    async def _send(service: str, command: str, data: dict | None = None) -> bool:
        try:
            await hass.services.async_call("notify", service, {"message": command, **({"data": data} if data else {})}, blocking=False)
            return True
        except Exception as err:  # noqa: BLE001 - the app unreachable
            _map_diag(hass, "application", False, f"{service} : {command} refusé ({type(err).__name__} {err})")
            return False

    async def _sweep(_now=None) -> None:
        for service, st in list(live.items()):
            if st["on"] and time.time() - st["beat"] > 180:
                st["on"] = False
                await _send(service, "command_high_accuracy_mode", {"command": "force_off"})
                _map_diag(hass, "application", True, f"{service} : haute précision éteinte (carte fermée)")

    async_track_time_interval(hass, _sweep, timedelta(seconds=60))

    class PhoneLiveView(HomeAssistantView):
        url = "/api/nives/phone/live"
        name = "api:nives:phone:live"
        requires_auth = True

        async def post(self, request: web.Request) -> web.Response:
            try:
                b = await request.json()
            except ValueError:
                b = {}
            user = request.get("hass_user")
            found = _phone_of(hass, user.id if user else None, str(b.get("notify") or ""))
            if not found:
                _map_diag(hass, "application", False, "téléphone introuvable : aucun service notify.mobile_app_… pour cet utilisateur (régler phone_notify sur la carte)")
                return self.json({"ok": False, "error": "application Home Assistant introuvable pour cet utilisateur"})
            service, tracker = found
            st = live.setdefault(service, {"on": False, "beat": 0.0})
            if b.get("on") is False:
                st["beat"] = time.time() - 120   # off within a minute unless the map comes back
                return self.json({"ok": True, "notify": service, "tracker": tracker})
            st["beat"] = time.time()
            if not st["on"]:
                st["on"] = True
                ok = await _send(service, "command_high_accuracy_mode", {"command": "force_on"})
                await _send(service, "request_location_update")
                _map_diag(hass, "application", ok, f"{service} : haute précision allumée, position demandée" + (f" ({tracker})" if tracker else ""))
            elif b.get("ask"):
                await _send(service, "request_location_update")
            return self.json({"ok": True, "notify": service, "tracker": tracker})

    hass.http.register_view(PhoneLiveView())

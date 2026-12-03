"""Constants for Igor integration."""

DOMAIN = "nives"
CONF_API_URL = "api_url"
CONF_API_TOKEN = "api_token"
CONF_USER_ID = "user_id"
# One memory for the whole household (nives#65). On, every request uses the
# configured user_id. Off, a request made by a Home Assistant user gets that
# user's own memory, and requests with no user behind them (voice satellites,
# automations) use user_id: the only behaviour before 2.7.0, which quietly
# split one install into memories that could not see each other.
CONF_SHARED_MEMORY = "shared_memory"
# The persona ("Custom Prompt") is configured in ONE place: the add-on's
# Configuration tab. The integration had its own "Custom system prompt"
# options field until 2.4.23; it was sent per request and silently overrode
# the add-on's — two fields, one invisible winner (nives#54). Any value still
# stored in old config entries is ignored.

DEFAULT_API_URL = "http://localhost:3100"
DEFAULT_USER_ID = "default"
DEFAULT_SHARED_MEMORY = True
DEFAULT_TIMEOUT = 120  # Claude with tool use can take 60+ seconds

API_CHAT_ENDPOINT = "/api/chat"
# Same request, answered as Server-Sent Events while the reply is produced.
API_CHAT_STREAM_ENDPOINT = "/api/chat/stream"
API_HEALTH_ENDPOINT = "/api/health"
# POST {API_MEMORY_ENDPOINT}/<user_id>/merge copies facts older versions wrote
# into per-user memories into the shared one, once (see __init__.py).
API_MEMORY_ENDPOINT = "/api/memory"
API_STT_ENDPOINT = "/api/stt"
# The map's questions on data from the web: one call to the model, no tool (phrase.py).
API_PHRASE_ENDPOINT = "/api/phrase"
API_TTS_ENDPOINT = "/api/tts"

# Transcription is quick compared with a tool-using chat turn, but it now sits
# in front of one — the user is waiting on both — so this stays far below
# DEFAULT_TIMEOUT and fails fast enough to retry by just speaking again.
STT_TIMEOUT = 45

# A spoken command is seconds long; anything approaching this is a stuck
# microphone rather than speech, and uploading it would bill the user for a
# recording nobody meant to make. 16-bit 16 kHz mono runs 32 KB/s, so this is
# a little over five minutes.
STT_MAX_AUDIO_BYTES = 10 * 1024 * 1024

# Languages the Whisper-family transcription models understand, as the bare
# ISO-639-1 codes Assist matches against. Kept broad on purpose: the model is
# chosen server-side and every one of these is a language somebody's house
# might be spoken to in.
STT_LANGUAGES = [
    "af", "am", "ar", "as", "az", "ba", "be", "bg", "bn", "bo", "br", "bs",
    "ca", "cs", "cy", "da", "de", "el", "en", "es", "et", "eu", "fa", "fi",
    "fo", "fr", "gl", "gu", "ha", "haw", "he", "hi", "hr", "ht", "hu", "hy",
    "id", "is", "it", "ja", "jw", "ka", "kk", "km", "kn", "ko", "la", "lb",
    "ln", "lo", "lt", "lv", "mg", "mi", "mk", "ml", "mn", "mr", "ms", "mt",
    "my", "ne", "nl", "nn", "no", "oc", "pa", "pl", "ps", "pt", "ro", "ru",
    "sa", "sd", "si", "sk", "sl", "sn", "so", "sq", "sr", "su", "sv", "sw",
    "ta", "te", "tg", "th", "tk", "tl", "tr", "tt", "uk", "ur", "uz", "vi",
    "yi", "yo", "yue", "zh",
    # Home Assistant's own code for Norwegian, translated on the way out — see
    # LANGUAGE_ALIASES. Advertising it is what lets Assist pick Igor at all
    # for a Norwegian pipeline; the match is exact, with no fallback to "no".
    "nb",
]

# Synthesis happens after the reply is written, with the user already waiting
# on the whole turn, so it fails fast: a voice that arrives half a minute late
# is worse than no voice, because the pipeline has nothing to say meanwhile.
TTS_TIMEOUT = 30

# A spoken reply is a couple of sentences. Anything past this is a wall of text
# that nobody wants read aloud and that would bill for minutes of audio, so it
# is refused rather than truncated mid-sentence.
TTS_MAX_CHARS = 2000

# Advertised only when the server does not name the configured voice's language
# (an older add-on, or a voice whose language was left unset). A real voice
# speaks one language, and the server tells us which — see supported_languages
# in tts.py. This fallback keeps such a setup usable instead of silent.
TTS_LANGUAGES = STT_LANGUAGES
TTS_DEFAULT_LANGUAGE = "en"

# Home Assistant language codes that the transcription model spells otherwise.
LANGUAGE_ALIASES = {"nb": "no"}

# Where the add-on leaves its API token for us, relative to the Home Assistant
# config directory. The add-on has config:rw, so it writes into the very
# directory Home Assistant reads its own configuration from.
#
# This is read on every setup, which is the whole point: it works for config
# entries that already exist. The Supervisor discovery message does not —
# Supervisor deduplicates discovery, so re-announcing raises no new event and an
# existing entry never learns the token. That is what broke Assist in 2.4.0.
TOKEN_FILE_RELPATH = "nives/.api_token"

# Our receipt back to the add-on: the SHA-256 of the token we actually managed
# to read. The add-on only starts REQUIRING the token once it sees a receipt
# matching the token it handed over, so it can never lock out an integration
# that — for whatever reason — cannot read the file. Rotating the token
# invalidates the receipt until we write a new one, which is the intended
# behaviour: auth falls back to off rather than to broken.
TOKEN_ACK_RELPATH = "nives/.api_token.ack"


# The "Restart required" repair issue raised when the add-on has copied newer
# integration files than the ones Home Assistant is running (HACS-style, with
# a Submit button that restarts Core — see repairs.py).
RESTART_ISSUE_ID = "restart_required"

# The persistent notification the add-on's ha-restart service posts for the
# same situation. It stays as the fallback for the two cases where no repair
# is possible — a fresh install (no integration running yet) and the first
# update after the repair feature ships (the running integration predates it).
# When the repair IS raised, the notification is dismissed so the user sees
# one prompt, not two. Must match NOTIFY_ID in s6-rc.d/ha-restart/run.
RESTART_NOTIFY_ID = "nives_restart_needed"

# System-prompt override for AI Task requests. Keeps task output clean and
# literal, instead of the chatty smart-home assistant persona. Intentionally
# separate from the user's conversation persona (the add-on's Custom Prompt).
AI_TASK_CUSTOM_PROMPT = (
    "You are a data-generation assistant for Home Assistant. Follow the "
    "instructions exactly and output only what is asked — no greetings, "
    "commentary, or chit-chat."
)

# The wall-tablet display (sensor.py, frontend/igor-tablet.js): a sensor that
# follows each voice request live, and a script added to Home Assistant's
# frontend that shows it full screen on the devices it is switched on for.
# On by default; the options flow turns it off, sensor and script both.
CONF_VOICE_DISPLAY = "voice_display"
DEFAULT_VOICE_DISPLAY = True
# Where the frontend script is served from, and the attribute that marks the
# sensor so the script finds it whatever the user renamed its entity id to.
FRONTEND_URL_BASE = "/nives_static"
# The two page scripts, served « no-cache » by their own view (fresh after every update).
FRESH_URL_BASE = "/nives_scripts"
FRONTEND_SCRIPT = "igor-tablet.js"
# The dashboard cards (igor-wall, its status bar, the journal, Docker, network
# and camera cards) and the header hiding of the "Igor Journal (tablette)" theme.
FRONTEND_CARDS = "igor-wall.js"
VOICE_SENSOR_MARKER = "igor_voice"
# Service a listener calls the moment it hears the name (sensor.py, heard).
SERVICE_HEARD = "heard"
SERVICE_LISTEN = "listen"
EVENT_EAR_LISTEN = "igor_ear_listen"
SERVICE_JOURNAL = "journal"
# Headlines of an RSS or Atom feed for the wall's news card.
SERVICE_NEWS = "news"
# AdGuard Home's newest DNS queries for the live DNS card (administrators only).
SERVICE_DNS_LOG = "dns_log"
# Where those queries' answers point to, per country, for the world map card.
SERVICE_DNS_MAP = "dns_map"
# Who is on which Wi-Fi, from the OpenWrt access points of the nives: block.
SERVICE_WIFI = "wifi_clients"
OPENWRT_KEY = "nives_openwrt"
# Who talks to whom through the router (OPNsense), for the network map card.
SERVICE_NET_MAP = "net_map"
# The Wi-Fi networks around, heard by the OpenWrt access points.
SERVICE_WIFI_SCAN = "wifi_scan"
OPNSENSE_KEY = "nives_opnsense"
# Names for the network cards, by MAC or IP (the nives: block's names:).
NAMES_KEY = "nives_names"
# The desk screen (igor-ear's `run.sh screen`): the service fires this event.
SERVICE_SCREEN = "screen"
SCREEN_EVENT = "igor_screen"
SCREEN_ACTIONS = ("pc", "dashboard", "off", "on", "toggle", "app", "close")
SCREEN_APPS = ("sound", "equalizer", "bluetooth")
API_JOURNAL_ENDPOINT = "/api/journal"

# The house's locks (security.py): the key that unlocks the screens and Igor,
# the alarm and its « in progress » sensor, and the disarm code's hash.
CONF_KEY_ENTITY = "key_entity"
# The key station's shared secret (keystation.py): it signs what the station says.
CONF_KEY_SECRET = "key_station_secret"
CONF_ALARM_ENTITY = "alarm_entity"
CONF_ALARM_ACTIVE = "alarm_active_entity"
CONF_NEW_CODE = "new_disarm_code"
CONF_CODE_HASH = "disarm_code_hash"
# Home Assistant users (names or ids) Igor still answers while the key is away:
# the owner from a phone, never the wall, the tablet or a voice satellite.
CONF_ALLOWED_USERS = "allowed_users"
SERVICE_DISARM = "disarm"
# The notifications Home Assistant sent (notifications.py), for a dashboard card.
SERVICE_NOTIFICATIONS = "notifications"
NOTIFICATIONS_KEY = "nives_notifications"
# A trip drawn on a map (tripmap.py), for the end-of-drive message.
SERVICE_TRIP_MAP = "trip_map"
# Live traffic on the GPS card (traffic.py): a TomTom key set in the options,
# never in a dashboard. Without one, the card simply shows no traffic.
CONF_TRAFFIC_KEY = "traffic_key"
CONF_HERE_KEY = "here_key"
CONF_HERE_DAILY = "here_daily"
# Mapbox (the map's background on Igor Explorer): a public access token and,
# optionally, a style of one's own from Mapbox Studio (mapbox://styles/…).
CONF_MAPBOX_TOKEN = "mapbox_token"
CONF_MAPBOX_STYLE = "mapbox_style"
CONF_SPARE_DOWNLOAD = "spare_download"
# The map's extras, each optional and kept in Home Assistant only: Foursquare
# (ratings, prices, photos), Tavily (the web on a place), Île-de-France
# Mobilités' PRIM and the SNCF (departures in real time), Nextcloud (the
# photos' places: « Souvenirs »; an app password).
CONF_FSQ_KEY = "foursquare_key"
CONF_TAVILY_KEY = "tavily_key"
CONF_PRIM_KEY = "prim_key"
CONF_SNCF_KEY = "sncf_key"
CONF_NC_URL = "nextcloud_url"
CONF_NC_USER = "nextcloud_user"
CONF_NC_PASS = "nextcloud_password"
CONF_NC_PHOTOS = "nextcloud_photos"
# « Partir à l'heure »: on by default; where its warnings go (a notify
# service, e.g. notify.mobile_app_phone; empty: Home Assistant's notifications).
CONF_LEAVE = "leave_on_time"
CONF_LEAVE_NOTIFY = "leave_notify"
MAP_SECRETS = (CONF_FSQ_KEY, CONF_TAVILY_KEY, CONF_PRIM_KEY, CONF_SNCF_KEY, CONF_NC_PASS)
SERVICE_TRAFFIC = "traffic"
SERVICE_ROUTE = "route"
SERVICE_HERE_WEATHER = "here_weather"
SERVICE_HERE_PARKING = "here_parking"
SERVICE_HERE_CHECK = "here_check"
SERVICE_HERE_ROUTE_WEATHER = "route_weather"
# The car Igor guides (car.py): its position and the GPS card's destination.
CONF_CAR_TRACKER = "car_tracker"
CONF_CAR_DESTINATION = "car_destination"
SERVICE_CAR_GO = "car_go"
SERVICE_CAR_NEARBY = "car_nearby"
SERVICE_CAR_STOP = "car_stop"
# Users (ids) who may use the car's services without being administrators.
CONF_CAR_USERS = "car_users"
# The thread panel locks with the key too (off unless set: it is behind a login).
CONF_LOCK_THREADS = "lock_threads"
SERVICE_CAR_SEARCH = "car_search"
SERVICE_CAR_CAMERAS = "car_cameras"
SERVICE_CAR_LIMIT = "car_limit"
SERVICE_CAR_POIS = "car_pois"
SERVICE_CAR_FUEL = "car_fuel"
# The radars and the stations along a route offered (the map's choice of routes).
SERVICE_ROUTE_ALONG = "route_along"
SERVICE_CAR_STATUS = "car_status"
SERVICE_CAR_MAP_STATUS = "car_map_status"
SERVICE_CAR_FIX_DUPLICATES = "car_fix_duplicates"
SERVICE_TASKER_CONVERT = "tasker_convert"
SERVICE_CAR_MAP_UPDATE = "car_map_update"
SERVICE_CAR_MAP_POIS = "car_map_pois"
SERVICE_CAR_MAP_SEARCH = "car_map_search"
SERVICE_CAR_MAP_INFO = "car_map_info"

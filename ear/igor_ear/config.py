"""Settings, from ~/.config/igor-ear/config.toml (see config.example.toml)."""
from __future__ import annotations

import os
import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

CONFIG = Path(os.environ.get("IGOR_EAR_CONFIG", Path.home() / ".config/igor-ear/config.toml"))
STATE = Path(os.environ.get("IGOR_EAR_STATE", Path.home() / ".local/state/igor-ear"))
APP = Path.home() / ".local/share/igor-ear"


# What Igor says when it hears its name alone, one at random.
NAME_REPLIES = (
    "Oui ?",
    "Oui, monsieur ?",
    "Monsieur ?",
    "Vous m'avez appelé ?",
    "Je vous écoute ?",
    "Que puis-je faire pour vous ?",
    "Que puis-je pour vous ?",
    "En quoi puis-je vous être utile ?",
    "Qu'y a-t-il ?",
    "Qu'y a-t-il pour votre service ?",
    "Un souhait, monsieur ?",
    "Vous désirez ?",
    "Monsieur désire ?",
    "Que désirez-vous ?",
    "Un ordre, monsieur ?",
    "À votre service, que puis-je faire ?",
    "Je suis tout ouïe ?",
    "Je suis là, que se passe-t-il ?",
    "Présent, monsieur ?",
    "Oui, qu'est-ce que je peux faire ?",
    "Qu'est-ce qui vous ferait plaisir ?",
    "Un besoin particulier ?",
    "Puis-je vous aider ?",
    "Puis-je faire quelque chose pour vous ?",
    "Comment puis-je vous aider ?",
    "Que souhaitez-vous ?",
    "Que voulez-vous que je fasse ?",
    "Une demande, monsieur ?",
    "Une requête ?",
    "Une mission pour moi ?",
    "Qu'attendez-vous de moi ?",
    "On a besoin de moi ?",
    "Vous avez besoin de moi ?",
    "Que se passe-t-il, monsieur ?",
    "Qu'est-ce que je peux faire pour vous ?",
    "Dites-moi tout ?",
    "Je vous écoute, monsieur ?",
    "Oui, je vous écoute ?",
    "À vos ordres ?",
    "Toujours à votre service, que voulez-vous ?",
    "Que puis-je faire dans la maison ?",
    "Que dois-je faire ?",
    "Une lumière, un volet, autre chose ?",
    "Que puis-je arranger pour vous ?",
    "Que puis-je régler pour vous ?",
    "Quelque chose à faire, monsieur ?",
    "Un petit service ?",
    "Oui, que voulez-vous savoir ?",
    "Une question, monsieur ?",
    "Que voulez-vous me demander ?",
    "Je vous prête une oreille attentive ?",
    "Votre humble serviteur vous écoute ?",
    "Igor est là, que puis-je faire ?",
    "Igor à l'écoute, oui ?",
    "Oui, maître ?",
    "Vous m'avez sonné ?",
    "Qui m'appelle ?",
    "C'est pour moi ?",
    "Quelque chose ne va pas ?",
    "Tout va bien, monsieur ?",
    "Que puis-je faire pour rendre la journée plus agréable ?",
    "Je m'en occupe, de quoi s'agit-il ?",
    "De quoi avez-vous besoin ?",
    "Qu'est-ce qu'il vous faut ?",
    "Qu'est-ce qui vous amène ?",
    "On me demande ?",
    "Que voulez-vous ?",
    "Oui, qu'y a-t-il ?",
    "Je suis à vous, que puis-je faire ?",
    "Oui, que puis-je faire pour vous ?",
)


@dataclass
class Settings:
    source: str = "default"
    # User services restarted when the microphone comes back as a new source
    # (linux-voice-assistant keeps reading the old one otherwise).
    restart_with_mic: list[str] = field(default_factory=lambda: ["linux-voice-assistant"])
    model: str = "small"
    device: str = "auto"
    language: str = "fr"
    cpu_threads: int = 2
    hotwords: str = "Igor"
    beam_size: int = 0
    # whisper.cpp's server on this machine (whisper-server, the GPU), e.g.
    # "http://127.0.0.1:8178"; empty: faster-whisper in this process.
    stt_server: str = ""
    extra_targets: list[str] = field(default_factory=list)
    names: list[str] = field(default_factory=lambda: ["igor"])
    spotter: str = "vosk"
    vosk_model: str = str(APP / "vosk-model-small-fr-0.22")
    act: bool = False
    addressing: str = "name"
    smart_url: str = "http://127.0.0.1:11434"
    smart_model: str = "qwen2.5:3b"
    smart_act: bool = False
    media_players: list[str] = field(default_factory=list)
    sound_from: str = "speakers"
    sink: str = "@DEFAULT_SINK@"
    quiet_db: float = -50.0
    # Where the television's sound is read: empty, the monitor of `sink`
    # (everything the speakers play); or a source's name, read directly (the
    # input the television comes in on, `pactl list short sources`).
    watch_source: str = ""
    when_media: str = "name"
    # How long sound still counts after it stops (seconds): long enough that a
    # film's pauses keep the smart judge paused, none when the ear closes.
    # None: 0.3 with when_media = "closed", else 3.
    sound_hold: float | None = None
    followup: bool = True
    followup_seconds: float = 8.0
    name_wait: float = 8.0
    # 15 décembre : « off » par défaut ; le nom seul (souvent un bruit pris pour « Igor ») ne déclenche plus rien.
    name_alone: str = "off"
    name_reply: list[str] = field(default_factory=lambda: list(NAME_REPLIES))
    join_gap: float = 0.6
    order_gap: float = 1.2
    ha_url: str = ""
    ha_token: str = ""
    satellite: str = ""
    pipeline: str = ""
    presence_entity: str = ""
    home_states: list[str] = field(default_factory=lambda: ["on", "home"])
    keep_days: int = 7
    rejected_text: bool = True
    journal_all: bool = False
    # This machine's graphics card (load, temperature, video memory) sent to
    # Home Assistant as sensor.<stats_prefix>_gpu_*, for the wall tablet.
    stats: bool = True
    stats_interval: float = 30.0
    stats_prefix: str = "igor_ear"
    # The desk screen shared with a PC (`run.sh screen`, screen/README.md).
    screen_output: str = "HDMI-A-1"
    screen_here: int = 0x11
    screen_pc: int = 0x0F
    screen_bus: int | None = None
    screen_keyboard: str = ""
    screen_pc_entity: str = ""
    screen_url: str = ""
    # The guard (guard.py): locked while the key is away, alert while the alarm goes off.
    screen_key_entity: str = ""
    screen_alarm_entity: str = ""
    screen_camera: str = ""
    # The sound machine's controls (`run.sh son`, sound.py): Home Assistant helpers.
    sound_volume_entity: str = "input_number.volume_tele"
    sound_bluetooth_entity: str = "input_boolean.bluetooth"
    sound_pair_entity: str = "input_button.bluetooth_appairer"
    sound_disconnect_entity: str = "input_button.bluetooth_deconnecter"
    sound_device_entity: str = "input_text.bluetooth_appareil"
    sound_loopback_source: str = ""
    sound_pair_seconds: float = 120.0
    sound_poll: float = 3.0
    sound_adaptateur_casques: str = ""   # [sound] adaptateur_casques : l'adaptateur Bluetooth des casques
    # The sound API (sound_api.py), inside igor-sound: empty listen = no API.
    son_api_listen: str = ""
    son_api_token_file: str = ""
    son_api_allow: list[str] = field(default_factory=list)
    # « C'est quoi cette chanson ? » (music.py) : éteinte par défaut ; l'extrait, de 6 à 12 s,
    # est pris au micro déjà lu (« speakers », le moniteur de la sortie, n'est pas fait).
    # [igor] : la route de la voix. "home_assistant" (défaut) : le pipeline d'assistant de Home Assistant ;
    # "direct" : le texte va au cœur d'Igor par une route signée (direct.py), la voix est jouée ici.
    route: str = "home_assistant"
    igor_site: str = ""
    igor_dir: str = ""
    igor_player: list[str] = field(default_factory=list)
    # Lot « la maison qui écoute » : les mots d'arrêt sans le nom ([igor] mots_arret ; pendant qu'Igor parle, le micro
    # reste alors ouvert pour eux seuls, même si « Couper la parole » est éteint au cœur).
    stop_words: bool = True
    # [voix] : l'empreinte de la voix (locuteur.py), facultative. Sans sherpa-onnx ou sans voix apprise : rien ne change.
    voix_empreinte: bool = True
    voix_modele: str = str(APP / "modeles" / "wespeaker_en_voxceleb_resnet34_LM.onnx")
    voix_dossier: str = str(STATE / "voix")
    ordres_sans_nom: bool = False
    seuil_ordres: float = 0.50
    music: bool = False
    music_seconds: float = 10.0
    music_source: str = "micro"

    @property
    def log_file(self) -> Path:
        return STATE / "observations.jsonl"


# A monitor's inputs by name (MCCS VCP 0x60), or a number ("0x11", 17).
INPUT_NAMES = {"vga": 0x01, "dvi": 0x03, "dp": 0x0F, "displayport": 0x0F, "dp2": 0x10,
               "hdmi": 0x11, "hdmi1": 0x11, "hdmi2": 0x12}


def _input_code(value) -> int:
    if isinstance(value, int):
        return value
    text = str(value).strip().lower()
    if text in INPUT_NAMES:
        return INPUT_NAMES[text]
    try:
        return int(text, 0)
    except ValueError:
        raise ValueError(f'[screen] input "{value}": use dp, hdmi, hdmi2, vga or a number such as 0x11') from None


def load(path: Path = CONFIG) -> Settings:
    data = tomllib.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    audio, stt = data.get("audio", {}), data.get("stt", {})
    addressing, ha, log = data.get("addressing", {}), data.get("home_assistant", {}), data.get("log", {})
    mode = data.get("mode", {})
    s = Settings()
    s.source = str(audio.get("source", s.source))
    if "restart_with_mic" in audio:
        s.restart_with_mic = [str(u) for u in (audio.get("restart_with_mic") or []) if str(u).strip()]
    s.model = str(stt.get("model", s.model))
    s.device = str(stt.get("device", s.device))
    s.language = str(stt.get("language", s.language))
    s.cpu_threads = int(stt.get("cpu_threads", s.cpu_threads))
    name = data.get("name", {})
    s.names = [str(n).strip().lower() for n in name.get("names", s.names) if str(n).strip()] or ["igor"]
    s.spotter = str(name.get("spotter", s.spotter)).strip().lower()
    if s.spotter not in {"vosk", "off"}:
        raise ValueError(f'[name] spotter must be "vosk" or "off", not "{s.spotter}"')
    s.vosk_model = os.path.expanduser(str(name.get("vosk_model", s.vosk_model)))
    # Whisper is told to expect the names. A hotwords line that only holds
    # a name (the old defaults "MaDo" and "Igor") follows [name] names.
    s.hotwords = str(stt.get("hotwords", ""))
    if s.hotwords.strip().lower() in {"", "igor", "mado"}:
        s.hotwords = ", ".join(n.capitalize() for n in s.names)
    s.beam_size = int(stt.get("beam_size", s.beam_size))
    s.stt_server = str(stt.get("server", s.stt_server)).strip()
    s.extra_targets = [str(t) for t in addressing.get("extra_targets", [])]
    s.act = bool(mode.get("act", s.act))
    s.addressing = str(mode.get("addressing", s.addressing)).strip().lower()
    if s.addressing not in {"name", "smart"}:
        raise ValueError(f'[mode] addressing must be "name" or "smart", not "{s.addressing}"')
    smart = data.get("smart", {})
    s.smart_url = str(smart.get("url", s.smart_url))
    s.smart_model = str(smart.get("model", s.smart_model))
    s.smart_act = bool(smart.get("act", s.smart_act))
    # Sound in the house concerns both modes, so it has its own [media]
    # section; the same keys under [smart] (0.11.2) are still read.
    media = {**smart, **data.get("media", {})}
    s.media_players = [str(m) for m in media.get("media_players", [])]
    s.sound_from = str(media.get("sound_from", s.sound_from)).strip().lower()
    if s.sound_from not in {"speakers", "players", "both"}:
        raise ValueError(f'[media] sound_from must be "speakers", "players" or "both", not "{s.sound_from}"')
    s.sink = str(media.get("sink", s.sink))
    s.quiet_db = float(media.get("quiet_db", s.quiet_db))
    s.watch_source = str(media.get("watch_source", s.watch_source)).strip()
    s.when_media = str(media.get("when_media", s.when_media)).strip().lower()
    if s.when_media not in {"name", "strict", "closed"}:
        raise ValueError(f'[media] when_media must be "name", "strict" or "closed", not "{s.when_media}"')
    if "sound_hold" in media:
        s.sound_hold = max(0.0, float(media["sound_hold"]))
    if s.sound_hold is None:
        s.sound_hold = 0.3 if s.when_media == "closed" else 3.0
    s.followup = bool(mode.get("followup", s.followup))
    s.followup_seconds = float(mode.get("followup_seconds", s.followup_seconds))
    s.name_wait = float(mode.get("name_wait", s.name_wait))
    s.name_alone = str(mode.get("name_alone", s.name_alone)).strip().lower()
    if s.name_alone not in {"off", "ear", "satellite"}:
        raise ValueError(f'[mode] name_alone must be "off", "ear" or "satellite", not "{s.name_alone}"')
    s.name_reply = [str(r) for r in mode.get("name_reply", s.name_reply) if str(r).strip()]
    s.join_gap = float(mode.get("join_gap", s.join_gap))
    s.order_gap = float(mode.get("order_gap", s.order_gap))
    s.satellite = str(ha.get("satellite", ""))
    s.pipeline = str(ha.get("pipeline", ""))
    s.ha_url = str(ha.get("url", ""))
    s.ha_token = str(ha.get("token", ""))
    s.presence_entity = str(ha.get("presence_entity", ""))
    s.home_states = [str(x) for x in ha.get("home_states", s.home_states)]
    s.keep_days = int(log.get("keep_days", s.keep_days))
    s.rejected_text = bool(log.get("rejected_text", s.rejected_text))
    s.journal_all = bool(log.get("journal_all", s.journal_all))
    machine = data.get("machine", {})
    s.stats = bool(machine.get("stats", s.stats))
    s.stats_interval = float(machine.get("interval", s.stats_interval))
    s.stats_prefix = str(machine.get("prefix", s.stats_prefix)).strip() or "igor_ear"
    screen = data.get("screen", {})
    s.screen_output = str(screen.get("output", s.screen_output)).strip() or "HDMI-A-1"
    s.screen_here = _input_code(screen.get("here_input", s.screen_here))
    s.screen_pc = _input_code(screen.get("pc_input", s.screen_pc))
    if screen.get("bus") not in (None, ""):
        s.screen_bus = int(screen["bus"])
    s.screen_keyboard = str(screen.get("keyboard", "")).strip()
    s.screen_pc_entity = str(screen.get("pc_entity", "")).strip()
    s.screen_url = str(screen.get("url", "")).strip()
    s.screen_key_entity = str(screen.get("key_entity", "")).strip()
    s.screen_alarm_entity = str(screen.get("alarm_entity", "")).strip()
    s.screen_camera = str(screen.get("camera", "")).strip()
    snd = data.get("sound", {})
    for key, domain in (("volume_entity", "input_number"), ("bluetooth_entity", "input_boolean"),
                        ("pair_entity", "input_button"), ("disconnect_entity", "input_button"),
                        ("device_entity", "input_text")):
        value = str(snd.get(key, getattr(s, "sound_" + key))).strip()
        if not value.startswith(domain + ".") or len(value) <= len(domain) + 1:
            raise ValueError(f'[sound] {key} must be an {domain} entity, such as "{getattr(s, "sound_" + key)}"')
        setattr(s, "sound_" + key, value)
    s.sound_loopback_source = str(snd.get("loopback_source", "")).strip()
    s.sound_pair_seconds = min(600.0, max(30.0, float(snd.get("pair_seconds", s.sound_pair_seconds))))
    s.sound_poll = min(60.0, max(1.0, float(snd.get("poll", s.sound_poll))))
    ad = str(snd.get("adaptateur_casques", "")).strip().upper()
    if ad and not re.fullmatch(r"[0-9A-F]{2}(?::[0-9A-F]{2}){5}", ad):
        raise ValueError('[sound] adaptateur_casques must be a Bluetooth address, such as "00:1A:7D:DA:71:13"')
    s.sound_adaptateur_casques = ad
    api = data.get("son_api", {})
    s.son_api_listen = str(api.get("ecoute", "")).strip()
    s.son_api_token_file = str(api.get("jeton_fichier", "")).strip()
    allow = api.get("autorise", [])
    if not isinstance(allow, list):
        raise ValueError('[son_api] autorise must be a list of addresses, such as ["192.0.2.1"]')
    s.son_api_allow = [str(a).strip() for a in allow if str(a).strip()]
    if s.son_api_listen:
        from .sound_api import parse_listen

        parse_listen(s.son_api_listen)
    igor = data.get("igor", {})
    s.route = str(igor.get("route", s.route)).strip().lower()
    if s.route not in {"home_assistant", "direct"}:
        raise ValueError(f'[igor] route must be "home_assistant" or "direct", not "{s.route}"')
    s.igor_site = str(igor.get("site", "")).strip()
    s.igor_dir = os.path.expanduser(str(igor.get("device_dir", str(STATE / "site"))).strip())
    player = igor.get("player", [])
    if not isinstance(player, list):
        raise ValueError('[igor] player must be a list, such as ["ffplay", "-nodisp", "-autoexit", "-i", "-"]')
    s.igor_player = [str(a) for a in player if str(a).strip()]
    if s.route == "direct" and not s.igor_site:
        raise ValueError('[igor] route = "direct" needs site = "igor.example.org"')
    s.stop_words = bool(igor.get("mots_arret", s.stop_words))
    voix = data.get("voix", {})
    s.voix_empreinte = bool(voix.get("empreinte", s.voix_empreinte))
    s.voix_modele = os.path.expanduser(str(voix.get("modele", s.voix_modele)).strip()) or s.voix_modele
    s.voix_dossier = os.path.expanduser(str(voix.get("dossier", s.voix_dossier)).strip()) or s.voix_dossier
    s.ordres_sans_nom = bool(voix.get("ordres_sans_nom", s.ordres_sans_nom))
    s.seuil_ordres = float(voix.get("seuil_ordres", s.seuil_ordres))
    if not 0.0 < s.seuil_ordres < 1.0:
        raise ValueError("[voix] seuil_ordres must be between 0 and 1, such as 0.50")
    mus = data.get("music", {})
    s.music = bool(mus.get("enabled", s.music))
    s.music_seconds = min(12.0, max(6.0, float(mus.get("seconds", s.music_seconds))))
    s.music_source = str(mus.get("source", s.music_source)).strip().lower()
    if s.music_source != "micro":
        raise ValueError(f'[music] source must be "micro" (the speakers\' monitor is not built yet), not "{s.music_source}"')
    return s

"""« Igor, c'est quoi cette chanson ? » : la reconnaissance musicale de l'oreille.

Décidé ici, sans le modèle : la question est reconnue par une liste de phrases fermée
(`asked`, le même corpus que DemandeMusique.kt de l'application). Ensuite :
1. un lecteur de `[media] media_players` qui joue, avec un titre ET un artiste, donne la
   phrase sur place (`from_players`, `phrase`) ;
2. sinon, Igor dit « J'écoute. », la capture (`Capture`) prend les trames du micro déjà lu
   pendant `[music] seconds` (10 s, bornées de 6 à 12), l'extrait est mis en WAV en mémoire
   (`to_wav`) et envoyé à Home Assistant (`identify` → POST /api/nives/musique avec le jeton
   qu'EAR a déjà), qui le relaie au cœur d'Igor, seul à tenir les clés d'ACRCloud.

Rien n'est gardé avant la question (pas de tampon permanent), rien n'est écrit sur le disque,
et ni le titre ni l'artiste n'entrent dans observations.jsonl ou le journal.
"""
from __future__ import annotations

import base64
import io
import json
import math
import re
import threading
import unicodedata
import urllib.error
import urllib.request
import wave

import numpy as np

RATE = 16000
SECONDS_MIN, SECONDS_MAX = 6.0, 12.0

# Les phrases du contrat (conception du 6 décembre 2026, § 2).
UNKNOWN = "Je ne reconnais pas cette musique."
UNAVAILABLE = "Le service de reconnaissance ne répond pas."
NO_MUSIC = "Je n'entends pas de musique."
NOT_HEARD = "Je n'ai pas pu écouter la musique."
LISTENING = "J'écoute."

# --- La question -----------------------------------------------------------------

_NOUN = r"(?:chanson|musique|morceau|titre)"
_THIS = r"(?:cette|ce)"
_QUESTION = re.compile(
    r"^(?:"
    rf"c'est quoi (?:(?:le titre de )?{_THIS} {_NOUN}|la musique|le titre)"
    rf"|quel(?:le)? est {_THIS} {_NOUN}"
    rf"|c'est quel(?:le)? {_NOUN}"
    rf"|qu'est ce que c'est (?:comme {_NOUN}|que {_THIS} {_NOUN})"
    rf"|comment s'appelle {_THIS} {_NOUN}"
    r"|(?:c'est qui )?qui chante"
    rf"|tu (?:re)?connais {_THIS} {_NOUN}"
    r"|shazam"
    r")(?: (?:ca|la|en ce moment|maintenant|a la radio|qui passe))*$"
)
# Les formules retirées en tête ou en fin.
_POLITE = ("s'il te plait", "s'il vous plait", "dis moi")
_ALWAYS_NAMES = ("igor", "mado")


def normalize(text: str) -> str:
    """Minuscules, accents repliés, apostrophes unifiées, ponctuation retirée."""
    text = unicodedata.normalize("NFKD", (text or "").lower().replace("’", "'").replace("‘", "'"))
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"[^\w']+", " ", text)
    return re.sub(r"\s+", " ", text).strip(" '")


def asked(text: str, names: list[str]) -> bool:
    """Toute la phrase est une question sur la musique qui passe (ancrée ; seule une fin de
    remplissage est permise). Les noms et les formules de politesse en tête ou en fin sont retirés."""
    words = normalize(text)
    strip = sorted({normalize(n) for n in [*names, *_ALWAYS_NAMES] if normalize(n)} | set(_POLITE), key=len, reverse=True)
    changed = True
    while changed and words:
        changed = False
        for s in strip:
            if words == s:
                words, changed = "", True
            elif words.startswith(s + " "):
                words, changed = words[len(s) + 1:], True
            elif words.endswith(" " + s):
                words, changed = words[: -len(s) - 1], True
    return bool(words) and _QUESTION.match(words) is not None


# --- Ce que les lecteurs savent déjà ---------------------------------------------

def from_players(watcher, players: list[str]) -> tuple[str, str] | None:
    """(titre, artiste) du premier lecteur qui joue, sonore, avec les deux ; sinon None."""
    from .media import audible

    if watcher is None:
        return None
    for player in players:
        state = watcher.state(player)
        attrs = watcher.attributes(player) or {}
        if (state or "").lower() != "playing" or not audible(state, attrs):
            continue
        title, artist = attrs.get("media_title"), attrs.get("media_artist")
        if isinstance(title, str) and isinstance(artist, str) and title.strip() and artist.strip():
            return title.strip(), artist.strip()
    return None


# --- La phrase (le miroir de musique/phrase.ts du cœur) ---------------------------

_HIDDEN = re.compile(r"[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]")
_FORM = re.compile(r"[\"«»“”„‟*_`~#|<>]")
_VERSION = re.compile(r"\b(?:\w*remaster\w*|version\w*|edit\w*|\w*mix\w*|live|mono|st[eé]r[eé]o|deluxe|bonus)\b", re.I)
_FEAT = re.compile(r"\s*[(\[]\s*(?:feat\.?|ft\.?|featuring)\s[^)\]]*[)\]]", re.I)
_GROUP_END = re.compile(r"\s*[(\[]([^()\[\]]*)[)\]]\s*$")
_DASH_END = re.compile(r"\s+[-–—]\s+([^-–—]*)$")


def _clean(text) -> str:
    if not isinstance(text, str):
        return ""
    text = re.sub(r"\r\n|[\r\n\t]", " ", text)
    text = _FORM.sub(" ", _HIDDEN.sub("", text))
    return re.sub(r"\s{2,}", " ", text).strip()


def _cut(text: str, most: int) -> str:
    return text if len(text) <= most else text[:most].strip()


def _title(raw) -> str:
    t = _clean(raw)

    def keep(nxt: str) -> str:
        return nxt.strip() or t
    t = keep(_FEAT.sub("", t))
    for _ in range(6):
        g = _GROUP_END.search(t)
        if g and _VERSION.search(g.group(1)):
            t = keep(t[: g.start()])
            continue
        d = _DASH_END.search(t)
        if d and _VERSION.search(d.group(1)):
            t = keep(t[: d.start()])
            continue
        break
    return _cut(re.sub(r"\s{2,}", " ", t).strip(), 120)


def phrase(title: str, artist: str) -> str:
    """« C'est Titre, de Artiste. » ; sans artiste, « C'est Titre. » ; sans titre, « je ne reconnais pas »."""
    t = _title(title)
    if not t:
        return UNKNOWN
    a = _cut(_clean(artist), 80)
    return f"C'est {t}, de {a}." if a else f"C'est {t}."


# --- L'extrait -------------------------------------------------------------------

class Capture:
    """Les trames du micro déjà lu, détournées pendant `seconds` : `arm` (le fil de la
    question), `feed` (la boucle du micro : vrai tant qu'elle prend la trame), `take`."""

    def __init__(self, rate: int = RATE) -> None:
        self.rate = rate
        self._lock = threading.Lock()
        self._done = threading.Event()
        self._parts: list[np.ndarray] = []
        self._left = 0

    def arm(self, seconds: float) -> None:
        with self._lock:
            self._parts, self._left = [], max(1, int(round(seconds * self.rate)))
            self._done.clear()

    def feed(self, frame: np.ndarray) -> bool:
        with self._lock:
            if self._left <= 0:
                return False
            part = frame[: self._left]
            self._parts.append(np.asarray(part, dtype=np.float32).copy())
            self._left -= len(part)
            if self._left <= 0:
                self._done.set()
            return True

    def take(self, timeout: float) -> np.ndarray | None:
        """L'extrait entier, ou None si le micro ne l'a pas donné à temps (la capture est alors désarmée)."""
        got = self._done.wait(timeout)
        with self._lock:
            parts, self._parts = self._parts, []
            if not got:
                self._left = 0
                return None
        return np.concatenate(parts) if parts else None


def level_db(pcm: np.ndarray) -> float:
    """Le niveau de l'extrait (dB pleine échelle), comme celui des haut-parleurs (speakers.py)."""
    if pcm.size == 0:
        return -math.inf
    rms = float(np.sqrt(np.mean(np.square(pcm.astype(np.float64)))))
    return 20 * math.log10(rms) if rms > 0 else -math.inf


def to_wav(pcm: np.ndarray, rate: int = RATE) -> bytes:
    """PCM flottant → WAV RIFF s16le mono, en mémoire."""
    data = (np.clip(pcm, -1, 1) * 32767).astype("<i2").tobytes()
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(data)
    return buf.getvalue()


def _said(raw: bytes) -> str | None:
    try:
        answer = json.loads(raw)
    except ValueError:
        return None
    p = answer.get("phrase") if isinstance(answer, dict) else None
    return " ".join(p.split())[:400] if isinstance(p, str) and p.strip() else None


def identify(url: str, token: str, wav: bytes, timeout: float = 25) -> str:
    """L'extrait à Home Assistant (/api/nives/musique) ; la phrase à dire, toujours (jamais d'exception)."""
    request = urllib.request.Request(
        url.rstrip("/") + "/api/nives/musique",
        data=json.dumps({"v": 1, "format": "wav", "audio": base64.b64encode(wav).decode()}).encode(),
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "igor-ear"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as r:
            return _said(r.read()) or UNAVAILABLE
    except urllib.error.HTTPError as err:
        try:
            return _said(err.read()) or UNAVAILABLE
        except Exception:  # noqa: BLE001 - la phrase d'abord
            return UNAVAILABLE
    except Exception:  # noqa: BLE001 - réseau, délai : la phrase d'abord
        return UNAVAILABLE

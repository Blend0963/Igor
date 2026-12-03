"""Le contexte d'igor-geo : clés, options, client HTTP, plafond HERE, diagnostic,
dossier des données, positions reçues du site. Il remplace ce que l'intégration
lisait dans Home Assistant (`hass`, options de l'entrée, `hass.data`)."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import time
from pathlib import Path
from typing import Any

import aiohttp

_LOGGER = logging.getLogger("igor_geo")

# Les modules purs de l'intégration (traffic.py, places.py…), présents dans l'image
# sous /opt/nives : importés tels quels, sans le paquet (qui, lui, charge Home Assistant).
NIVES_DIR = os.environ.get("GEO_NIVES_DIR", "/opt/nives")
if os.path.isdir(NIVES_DIR) and NIVES_DIR not in sys.path:
    sys.path.append(NIVES_DIR)

# Les noms des clés : ceux des options d'Igor dans Home Assistant (const.py).
SECRET_KEYS = (
    "traffic_key", "here_key", "mapbox_token", "mapbox_public_token", "foursquare_key", "tavily_key",
    "prim_key", "sncf_key", "nextcloud_url", "nextcloud_user", "nextcloud_password", "nextcloud_photos",
)
MIN_SECRET = 32
USER_AGENT = "Igor-geo/1.0 (carte de la maison)"


class GeoConfigError(Exception):
    """igor-geo ne démarre pas : configuration manquante ou dangereuse."""


def read_env(path: Path) -> dict[str, str]:
    """Un fichier KEY=VALEUR : lignes vides et commentaires ignorés, le premier « = » sépare."""
    out: dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return out
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip()
    return out


class Geo:
    """Tout ce que les adresses et les services partagent."""

    def __init__(self, data_dir: str | Path, env: dict[str, str] | None = None) -> None:
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self._env = {**read_env(self.data_dir / "geo.env"), **(env or {})}
        try:
            self.options: dict[str, Any] = json.loads((self.data_dir / "options.json").read_text(encoding="utf-8"))
        except FileNotFoundError:
            self.options = {}
        except ValueError as e:
            raise GeoConfigError(f"options.json illisible : {e}") from e
        self.shared_secret = self._env.get("shared_secret", "")
        if len(self.shared_secret) < MIN_SECRET:
            raise GeoConfigError(f"shared_secret absent ou trop court (au moins {MIN_SECRET} caractères) dans geo.env")
        self.http: aiohttp.ClientSession | None = None
        self.store: dict[str, Any] = {}  # ce que l'intégration gardait dans hass.data
        self._diag: dict[str, dict] = {}
        self._here: dict[str, Any] = {}
        self._positions: dict[str, dict] = {}
        try:  # la voiture garée survit à un redémarrage
            loaded = json.loads((self.data_dir / "positions.json").read_text(encoding="utf-8"))
            self._positions = {k: v for k, v in loaded.items() if isinstance(v, dict)} if isinstance(loaded, dict) else {}
        except (FileNotFoundError, ValueError):
            pass
        self.tasks: list[asyncio.Task] = []

    # --- clés et options ---
    def opt(self, key: str) -> str:
        """Une clé (geo.env) ou une option (options.json), ou ""."""
        v = self._env.get(key)
        if v is None:
            v = self.options.get(key)
        return "" if v is None else str(v).strip()

    def flag(self, key: str, default: bool = False) -> bool:
        v = self.options.get(key, self._env.get(key))
        if v is None:
            return default
        return str(v).strip().lower() in ("1", "true", "oui", "yes", "on")

    def keys_present(self) -> dict[str, bool]:
        """Pour le diagnostic : quelles clés sont là, jamais leur valeur."""
        return {k: bool(self._env.get(k)) for k in SECRET_KEYS}

    def mapbox_public_token(self) -> str:
        """Le jeton public Mapbox (« pk. ») : le seul donné à la carte. Un jeton secret
        rangé là par erreur n'est jamais donné."""
        t = self.opt("mapbox_public_token")
        return t if t.startswith("pk.") else ""

    @property
    def home(self) -> tuple[float, float] | None:
        h = self.options.get("home") or {}
        try:
            return float(h["lat"]), float(h["lon"])
        except (KeyError, TypeError, ValueError):
            return None

    def path(self, *parts: str) -> Path:
        p = self.data_dir.joinpath(*parts)
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    # --- réseau ---
    async def start(self) -> None:
        if self.http is None:
            self.http = aiohttp.ClientSession(headers={"User-Agent": USER_AGENT}, timeout=aiohttp.ClientTimeout(total=20))

    async def stop(self) -> None:
        for t in self.tasks:
            t.cancel()
        for t in self.tasks:
            try:
                await t
            except (asyncio.CancelledError, Exception):  # noqa: BLE001 — l'arrêt ne doit pas échouer
                pass
        self.tasks.clear()
        if self.http is not None:
            await self.http.close()
            self.http = None

    def session(self) -> aiohttp.ClientSession:
        if self.http is None:
            self.http = aiohttp.ClientSession(headers={"User-Agent": USER_AGENT}, timeout=aiohttp.ClientTimeout(total=20))
        return self.http

    async def get_json(self, url: str, params: Any = None, *, timeout: float = 12, headers: dict | None = None) -> tuple[int, Any]:
        """Un GET JSON : (statut, corps) ; (0, None) injoignable."""
        try:
            async with self.session().get(url, params=params, headers=headers, timeout=aiohttp.ClientTimeout(total=timeout)) as r:
                body = await r.json(content_type=None) if r.status == 200 else None
                return r.status, body
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            return 0, None

    def here_take(self, service: str) -> bool:
        """Une requête HERE de plus aujourd'hui, si le plafond (here_daily, 300 par défaut, 0 : jamais) le permet."""
        try:
            cap = int(self.options.get("here_daily", self._env.get("here_daily", 300)))
        except (TypeError, ValueError):
            cap = 300
        day = time.strftime("%Y-%m-%d")
        c = self._here
        if c.get("day") != day:
            c.clear()
            c.update({"day": day, "n": 0, "by": {}})
        c["cap"] = cap
        if c["n"] >= cap:
            return False
        c["n"] += 1
        c["by"][service] = c["by"].get(service, 0) + 1
        return True

    def here_count(self) -> dict:
        return dict(self._here)

    async def here_get(self, service: str, url: str, params: Any) -> tuple[int, Any]:
        if not self.here_take(service):
            return 0, None
        return await self.get_json(url, params)

    # --- diagnostic ---
    def diag(self, name: str, ok: bool, detail: str = "") -> None:
        prev = self._diag.get(name) or {}
        self._diag[name] = {"ok": bool(ok), "detail": str(detail)[:240], "at": time.time(),
                            "calls": int(prev.get("calls") or 0) + 1, "fails": int(prev.get("fails") or 0) + (0 if ok else 1)}

    def diag_all(self) -> dict[str, dict]:
        return {k: dict(v) for k, v in self._diag.items()}

    # --- positions des appareils (envoyées par le site) ---
    def set_position(self, role: str, pos: dict) -> None:
        self._positions[role] = dict(pos)
        tmp = self.data_dir / "positions.json.tmp"
        tmp.write_text(json.dumps(self._positions), encoding="utf-8")
        os.replace(tmp, self.data_dir / "positions.json")

    def last_position(self, role: str) -> dict | None:
        p = self._positions.get(role)
        return dict(p) if p else None

    def loop(self, coro) -> None:
        """Une boucle de fond (téléchargements) : arrêtée avec le service."""
        self.tasks.append(asyncio.ensure_future(coro))

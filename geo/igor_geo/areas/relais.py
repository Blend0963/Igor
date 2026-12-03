"""Les demandes d'igor-geo aux services extérieurs (Overpass, Foursquare, Tavily,
PRIM, SNCF, IGN, Nextcloud) : jamais un relais ouvert.

- Seules les adresses prévues sont jointes (https, hôte de la liste ; Nextcloud :
  l'hôte de l'option `nextcloud_url`), sans suivre de redirection (une clé ou le
  mot de passe de Nextcloud ne partent jamais ailleurs).
- Les réponses sont lues jusqu'à un plafond (`read_capped`, comme `_read_capped`
  de l'intégration) : au-delà, la réponse est refusée (ou coupée, pour l'EXIF).
"""
from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import aiohttp

import extras as X
import places as P

KB, MB = 1024, 1024 * 1024
SMALL = 2 * MB        # Foursquare, Tavily, Navitia, IGN
OVERPASS_CAP = 96 * MB  # un carré de sentiers ou de lignes (l'intégration ne plafonnait pas)


class TooLarge(ValueError):
    """La réponse dépasse son plafond."""


class Refused(ValueError):
    """Une adresse hors de la liste : jamais jointe."""


def _host(url: str) -> tuple[str, str] | None:
    try:
        u = urlsplit(url)
    except ValueError:
        return None
    if u.scheme != "https" or not u.hostname or u.username is not None or u.password is not None:
        return None
    return u.scheme, u.netloc.lower()


FIXED_HOSTS = frozenset(h[1] for h in (_host(u) for u in (*P.OVERPASS, X.FSQ_URL, X.TAVILY_URL, X.PRIM_BASE, X.SNCF_BASE, X.IGN_ALTI_URL)) if h)


def allowed(url: str, extra_host: str | None = None) -> bool:
    h = _host(url)
    return h is not None and (h[1] in FIXED_HOSTS or (extra_host is not None and h[1] == extra_host.lower()))


def nextcloud_host(base_url: str) -> str | None:
    h = _host(base_url)
    return h[1] if h else None


async def read_capped(response: Any, cap: int, *, truncate: bool = False) -> bytes:
    """Tout le corps, jusqu'à `cap` octets ; un de plus dit « trop gros » (TooLarge),
    sauf `truncate` (on veut seulement le début : l'EXIF d'une photo)."""
    chunks: list[bytes] = []
    total = 0
    async for chunk in response.content.iter_chunked(1 << 16):
        chunks.append(chunk)
        total += len(chunk)
        if total > cap:
            if truncate:
                break
            raise TooLarge(f"réponse de plus de {cap // KB} Ko")
    return b"".join(chunks)[:cap]


async def fetch(geo: Any, method: str, url: str, *, cap: int, timeout: float, extra_host: str | None = None,
                truncate: bool = False, **kw: Any) -> tuple[int, dict[str, str], bytes]:
    """(statut, en-têtes, corps plafonné). Réseau : aiohttp.ClientError, asyncio.TimeoutError ;
    adresse hors liste : Refused ; trop gros : TooLarge."""
    if not allowed(url, extra_host):
        raise Refused("adresse refusée")
    async with geo.session().request(method, url, allow_redirects=False, timeout=aiohttp.ClientTimeout(total=timeout), **kw) as r:
        body = await read_capped(r, cap, truncate=truncate)
        return r.status, {k: v for k, v in r.headers.items()}, body


def short(body: bytes, n: int = 160) -> str:
    """Le début d'une réponse d'erreur, pour le diagnostic."""
    return body[:n * 4].decode("utf-8", "replace")[:n]

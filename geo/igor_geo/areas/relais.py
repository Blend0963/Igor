"""Les demandes d'igor-geo aux services extérieurs (Overpass, Foursquare,
PRIM, SNCF, IGN, Open-Meteo, Météo-France, Wikipédia, Wikidata, Wikimedia Commons, Nextcloud) : jamais un relais ouvert.

- Seules les adresses prévues sont jointes (https, hôte de la liste ; Nextcloud :
  l'hôte de l'option `nextcloud_url`), sans suivre de redirection (une clé ou le
  mot de passe de Nextcloud ne partent jamais ailleurs).
- Les réponses sont lues jusqu'à un plafond (`read_capped`, comme `_read_capped`
  de l'intégration) : au-delà, la réponse est refusée (ou coupée, pour l'EXIF).
"""
from __future__ import annotations

import ipaddress
import os
import re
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


# La météo sans clé (repli de HERE pour la voiture, areas/open_meteo.py).
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
# La météo passée d'une sortie de la montre (au-delà de 5 jours, areas/meteo_passee.py).
OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

# La météo complète et la recherche de lieux de la météo (areas/meteo_complete.py, areas/lieux_meteo.py) :
# l'air et les pollens (CAMS), le géocodage d'Open-Meteo, sans clé ; la vigilance de Météo-France (clé `meteofrance_key`).
OPEN_METEO_AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
METEOFRANCE_VIGILANCE_URL = "https://public-api.meteofrance.fr/public/DPVigilance/v1/cartevigilance/encours"

# Les abris et points d'eau près d'une sortie (areas/sorties.py, croquis 145 D), sans clé.
REFUGES_URL = "https://www.refuges.info/api/bbox"

# Les logos des marques (Igor Sport, croquis 148) : l'API de Wikimedia Commons, sans clé ; la vignette elle-même
# (upload.wikimedia.org) n'est jointe que par areas/sport.py, en extra_host, après la vérification de `sport.vignette`.
COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php"

# Le produit d'un code-barres (casier d'Igor Sport, croquis 149 E), sans clé : Open Products Facts, puis l'essai
# gratuit d'UPCitemdb (100 demandes par jour).
OPEN_PRODUCTS_URL = "https://world.openproductsfacts.org/api/v2/product/"
UPCITEMDB_URL = "https://api.upcitemdb.com/prod/trial/lookup"

FIXED_HOSTS = frozenset(h[1] for h in (_host(u) for u in (
    *P.OVERPASS, X.FSQ_URL, X.PRIM_BASE, X.SNCF_BASE, X.IGN_ALTI_URL, OPEN_METEO_URL, OPEN_METEO_ARCHIVE_URL,
    OPEN_METEO_AIR_URL, OPEN_METEO_GEOCODING_URL, METEOFRANCE_VIGILANCE_URL, REFUGES_URL, COMMONS_API_URL,
    OPEN_PRODUCTS_URL, UPCITEMDB_URL)) if h)


# Wikipédia : un hôte par langue (« fr », « zh-min-nan »), rien d'autre de Wikimedia ; Wikidata : son seul site.
WIKI_LANG = re.compile(r"^[a-z]{2,10}(-[a-z]{2,10}){0,2}$")
WIKIDATA_HOST = "www.wikidata.org"


def wiki_host(lang: str) -> str | None:
    """L'hôte de Wikipédia dans cette langue ; None si ce n'est pas un code de langue."""
    return f"{lang}.wikipedia.org" if isinstance(lang, str) and WIKI_LANG.match(lang) else None


def _wiki(netloc: str) -> bool:
    if netloc == WIKIDATA_HOST:
        return True
    lang, dot, rest = netloc.partition(".")
    return bool(dot) and rest == "wikipedia.org" and WIKI_LANG.match(lang) is not None


def allowed(url: str, extra_host: str | None = None) -> bool:
    local = overpass_local()
    if local is not None and url in (local, overpass_local_timestamp(local)):
        return True
    brouter = brouter_local()
    if brouter is not None and url == brouter + "/brouter":
        return True
    h = _host(url)
    return h is not None and (h[1] in FIXED_HOSTS or _wiki(h[1]) or (extra_host is not None and h[1] == extra_host.lower()))


# L'Overpass de la maison (carte Igor Sport, conception du 20 décembre 2026) : réglage `OVERPASS_LOCAL` de geo.env,
# relu à chaque appel. http seulement vers une adresse privée écrite en chiffres (10/8, 172.16/12, 192.168/16) ou
# un nom sans point (un conteneur du même réseau Docker, comme `overpass`, résolu par Docker) ; https vers une telle adresse ou un nom local (sans point, ou en .lan, .local,
# .internal, .home.arpa) ; jamais localhost, ni identifiant, ni autre chemin que /api/interpreter. Essayé en premier ;
# les miroirs publics restent en secours.
_RESEAUX_PRIVES = tuple(ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
_NOM_LOCAL = re.compile(r"^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})*$")


def _ip_privee(hote: str) -> bool:
    try:
        ip = ipaddress.ip_address(hote)
    except ValueError:
        return False
    return ip.version == 4 and any(ip in n for n in _RESEAUX_PRIVES)


def _nom_local(hote: str) -> bool:
    if hote == "localhost" or not _NOM_LOCAL.match(hote) or hote.replace(".", "").isdigit():
        return False
    return "." not in hote or hote.endswith((".lan", ".local", ".internal", ".home.arpa"))


def _adresse_maison(reglage: str, chemins: tuple[str, ...]) -> str | None:
    """L'adresse d'un service de la maison lue dans l'environnement, ou None (absente, ou refusée par la règle ci-dessus)."""
    v = os.environ.get(reglage, "").strip()
    if not v or len(v) > 200:
        return None
    try:
        u = urlsplit(v)
        port = u.port
    except ValueError:
        return None
    hote = (u.hostname or "").lower()
    if u.username is not None or u.password is not None or u.path not in chemins or u.query or u.fragment:
        return None
    if port is not None and not 1 <= port <= 65535:
        return None
    if u.scheme == "http" and (_ip_privee(hote) or (_nom_local(hote) and "." not in hote)):
        return v
    if u.scheme == "https" and (_ip_privee(hote) or _nom_local(hote)):
        return v
    return None


def overpass_local() -> str | None:
    """L'adresse de l'Overpass de la maison, ou None."""
    return _adresse_maison("OVERPASS_LOCAL", ("/api/interpreter",))


def brouter_local() -> str | None:
    """L'adresse du BRouter de la maison (« Créer un parcours »), sans / final, ou None : même règle qu'Overpass."""
    v = _adresse_maison("BROUTER_LOCAL", ("", "/"))
    return v.rstrip("/") if v else None


def overpass_local_timestamp(local: str | None = None) -> str | None:
    """L'adresse de la date des données de l'Overpass de la maison (`/api/timestamp`), ou None."""
    local = local or overpass_local()
    return local[: -len("/interpreter")] + "/timestamp" if local else None


def overpass_ordre(st: dict | None = None, sans_maison: bool = False) -> list[str]:
    """La maison d'abord (sauf `sans_maison`), puis les miroirs publics à partir de `st["mirror"]`
    (celui qui a répondu en dernier). Un échec de la maison ne fait pas tourner les miroirs."""
    m = list(P.OVERPASS)
    k = (st or {}).get("mirror", 0) % len(m)
    local = None if sans_maison else overpass_local()
    return ([local] if local else []) + m[k:] + m[:k]


def est_maison(url: str) -> bool:
    return url not in P.OVERPASS


def overpass_urls() -> list[str]:
    """Les Overpass à essayer, dans l'ordre : celui de la maison, puis les miroirs publics."""
    local = overpass_local()
    return ([local] if local else []) + list(P.OVERPASS)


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

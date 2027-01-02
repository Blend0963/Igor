"""Petits garde-fous purs (sans Home Assistant), essayés dans nives/tests/test_garde.py."""

from __future__ import annotations

import ipaddress
from urllib.parse import unquote, urlsplit


def adresse_publique(ip: str) -> bool:
    """Vrai seulement pour une adresse routable d'Internet : ni privée, ni boucle
    locale, ni lien local, ni multidiffusion, ni adresse IPv4 cachée dans une IPv6."""
    try:
        addr = ipaddress.ip_address(str(ip).split("%", 1)[0])
    except ValueError:
        return False
    mapped = getattr(addr, "ipv4_mapped", None)
    if mapped is not None:
        addr = mapped
    # NAT64 (64:ff9b::/96) : une IPv4 quelconque, privée comprise, cachée dans une IPv6.
    if addr.version == 6 and addr in ipaddress.ip_network("64:ff9b::/96"):
        return False
    return bool(addr.is_global) and not addr.is_multicast


def hote_de(url: str) -> tuple[str, int] | None:
    """(hôte, port) d'une adresse http(s) ; None si elle n'en est pas une, ou
    si elle porte un identifiant (utilisateur@hôte)."""
    try:
        parts = urlsplit(str(url))
        port = parts.port
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        return None
    return parts.hostname, port or (443 if parts.scheme == "https" else 80)


def toutes_publiques(adresses) -> bool:
    """Un nom n'est accepté que si TOUTES ses adresses sont publiques."""
    adresses = list(adresses)
    return bool(adresses) and all(adresse_publique(a) for a in adresses)


def plage(entete: str, taille: int) -> tuple[int, int] | None:
    """« bytes=a-b » → (a, b) bornés dans le fichier ; None si la plage est
    mal formée, vide ou à l'envers (réponse 416)."""
    try:
        unite, spec = str(entete).split("=")
        debut_s, sep, fin_s = spec.partition("-")
        if unite.strip() != "bytes" or not sep or "," in spec:
            return None
        debut = int(debut_s)
        fin = int(fin_s) if fin_s.strip() else taille - 1
    except ValueError:
        return None
    fin = min(fin, taille - 1)
    if debut < 0 or debut > fin:
        return None
    return debut, fin


def chemin_sans_remontee(chemin: str) -> bool:
    """Pas de « .. », même écrit en %2e, ni de barre oblique inverse."""
    clair = unquote(unquote(str(chemin)))
    return ".." not in clair and "\\" not in clair and "%" not in clair


def entite_position_permise(entite: str, au_registre: bool, source_actuelle: str | None, existe: bool) -> bool:
    """La position envoyée par Igor Explorer ne peut écrire que ses propres
    traceurs : jamais une entité d'une autre intégration (au registre), ni un
    état qu'Igor n'a pas créé lui-même."""
    if au_registre:
        return False
    return (not existe) or source_actuelle == "Igor Explorer"

"""Les débits du réseau et les passerelles, lus dans OPNsense pour les plans du réseau.

OPNsense donne des compteurs d'octets depuis son démarrage : un débit est la différence de deux relevés. Sans deux
relevés proches, ou si un compteur a reculé (redémarrage), il n'y a pas de débit : la valeur est absente, jamais
devinée. Ce module est pur (ni réseau, ni horloge) ; `opnsense.py` fait les lectures.
"""
from __future__ import annotations

import re
from typing import Any

TRAFFIC_PATH = "/api/diagnostics/traffic/interface"
GATEWAYS_PATH = "/api/routing/settings/search_gateway"
GATEWAYS_STATUS_PATH = "/api/routes/gateway/status"
# Au-delà, une moyenne entre deux relevés ne dit plus « maintenant ».
ECART_MAX_S = 180.0
ECART_MIN_S = 0.5

_TUNNEL = re.compile(r"wireguard|openvpn|ipsec|(^|[^a-z])(wg|vpn|tun)|vpn", re.I)
_MOBILE = re.compile(r"(^|[^a-z0-9])([45]g|lte|gsm|mobile|cellul)", re.I)
_IF_TUNNEL = re.compile(r"^(wg|tun|ovpn|ipsec|gif|gre)", re.I)


def _entier(v: Any) -> int | None:
    try:
        return max(0, int(float(v)))
    except (TypeError, ValueError, OverflowError):
        return None


def _mesure(v: Any) -> float | None:
    """« 8.1 ms », « 0.0 % » ; « ~ » : pas mesuré."""
    m = re.match(r"\s*(\d+(?:\.\d+)?)", str(v if v is not None else ""))
    return float(m.group(1)) if m else None


def _vrai(v: Any) -> bool:
    return v is True or str(v).lower() in ("1", "true")


def parse_traffic(body: Any) -> dict:
    """{time, ifs: {clé: {name, in, out}}} : les octets de chaque interface, vus du routeur."""
    out: dict[str, Any] = {"time": 0.0, "ifs": {}}
    if not isinstance(body, dict) or not isinstance(body.get("interfaces"), dict):
        return out
    try:
        out["time"] = float(body.get("time") or 0)
    except (TypeError, ValueError):
        return out
    for key, r in list(body["interfaces"].items())[:80]:
        if not isinstance(r, dict):
            continue
        recus, envoyes = _entier(r.get("inbytes", r.get("bytes received"))), _entier(r.get("outbytes", r.get("bytes transmitted")))
        if recus is None or envoyes is None:
            continue
        out["ifs"][str(key)[:40]] = {"name": str(r.get("name") or key)[:60], "in": recus, "out": envoyes}
    return out


def debits(avant: dict | None, apres: dict) -> list[dict]:
    """Les Mbit/s de chaque interface entre deux relevés, triés par clé."""
    if not avant:
        return []
    ecart = apres["time"] - avant["time"]
    if not ECART_MIN_S <= ecart <= ECART_MAX_S:
        return []
    out = []
    for key in sorted(apres["ifs"]):
        b, a = apres["ifs"][key], avant["ifs"].get(key)
        if a is None or b["in"] < a["in"] or b["out"] < a["out"]:
            continue
        out.append({"key": key, "name": b["name"], **{s: round((b[s] - a[s]) * 8 / ecart / 1e6, 3) for s in ("in", "out")}})
    return out


def _genre(r: dict) -> str:
    noms = " ".join(str(r.get(k) or "") for k in ("name", "interface_descr", "descr"))
    if _IF_TUNNEL.match(str(r.get("if") or "")) or _TUNNEL.search(noms):
        return "tunnel"
    return "mobile" if _MOBILE.search(noms) else "internet"


def _etat(status: Any) -> str:
    s = str(status or "").lower()
    if not s:
        return "inconnue"
    if "down" in s:
        return "coupee"
    if "loss" in s or "delay" in s:
        return "lente"
    return "ok" if s == "none" else "inconnue"


def parse_gateways(search: Any, status: Any) -> list[dict]:
    """Les sorties vers Internet : {name, key, genre, etat, active, delai?, perte?}, une par interface (IPv4 d'abord)."""
    lignes = search.get("rows") if isinstance(search, dict) else None
    items = status.get("items") if isinstance(status, dict) else None
    etats = {str(i.get("name")): i for i in items if isinstance(i, dict)} if isinstance(items, list) else {}
    out: dict[str, dict] = {}
    rows = [r for r in lignes if isinstance(r, dict) and r.get("name") and not _vrai(r.get("disabled"))] if isinstance(lignes, list) else []
    for r in sorted(rows, key=lambda r: str(r.get("ipprotocol") or "") == "inet6"):
        key = str(r.get("interface") or r["name"])[:40]
        if key in out:
            continue
        e = etats.get(str(r["name"]), {})
        g = {"name": str(r["name"])[:60], "key": key, "genre": _genre(r), "etat": _etat(e.get("status")), "active": _vrai(r.get("defaultgw"))}
        for nom, cle in (("delai", "delay"), ("perte", "loss")):
            v = _mesure(e.get(cle))
            if v is not None:
                g[nom] = v
        out[key] = g
    return list(out.values())[:12]


def _cle(s: dict) -> tuple:
    return (s["proto"], s["src"], s["sport"], s["dst"], s["port"])


def memoire_etats(states: list[dict]) -> dict[tuple, int]:
    """Les octets de chaque connexion, pour le relevé suivant."""
    out: dict[tuple, int] = {}
    for s in states:
        out.setdefault(_cle(s), s["bytes"])
    return out


def octets_frais(avant: dict[tuple, int], states: list[dict], complet: bool) -> None:
    """`frais` : ce que chaque connexion a échangé depuis le relevé d'avant. `complet` : ce relevé-là avait tout lu,
    donc une connexion qu'il n'avait pas est neuve ; sinon on ne sait pas, et rien n'est dit."""
    for s in states:
        vus = avant.get(_cle(s))
        if vus is not None:
            s["frais"] = s["bytes"] - vus if s["bytes"] >= vus else s["bytes"]
        elif complet:
            s["frais"] = s["bytes"]


def poser_debits(liens: list[dict], ecart: float) -> None:
    """`frais` (octets) devient `mbps` ; rien si les deux relevés ne sont pas proches."""
    for e in liens:
        frais = e.pop("frais", None)
        if frais is not None and ECART_MIN_S <= ecart <= ECART_MAX_S:
            e["mbps"] = round(frais * 8 / ecart / 1e6, 3)

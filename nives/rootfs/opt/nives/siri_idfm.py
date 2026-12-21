"""Les prochains passages en direct d'Île-de-France Mobilités (PRIM, « Prochains passages », SIRI Lite
stop-monitoring) : l'heure attendue de chaque passage, telle que l'exploitant la donne en ce moment. Navitia (les
départs de PRIM) reste le repli et donne les perturbations. Pur : la demande est faite par igor-geo (fiches.py).

Forme lue (documentation de PRIM) : Siri.ServiceDelivery.StopMonitoringDelivery[].MonitoredStopVisit[]
.MonitoredVehicleJourney { LineRef.value « STIF:Line::C01742: », DestinationName[].value,
MonitoredCall { ExpectedDepartureTime, AimedDepartureTime, ExpectedArrivalTime, AimedArrivalTime,
DestinationDisplay[].value } }. Simulée dans les essais : pas encore essayée contre le vrai service.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

STOP_MONITORING_URL = "https://prim.iledefrance-mobilites.fr/marketplace/stop-monitoring"
PARIS = ZoneInfo("Europe/Paris")
# Un passage parti depuis plus que cela n'est plus montré.
PARTI_S = 30

_AREA = re.compile(r"^stop_area:IDFM:(\d{1,10})$")
_POINT = re.compile(r"^stop_point:IDFM:(\d{1,10})$")
_LINE_ID = re.compile(r"^line:IDFM:(C\d{3,8})$")
_LINE_REF = re.compile(r"^STIF:Line::(C\d{3,8}):$")


def monitoring_ref(stop_id: str) -> str | None:
    """L'arrêt de Navitia en référence SIRI : une zone d'arrêt « STIF:StopArea:SP:n: », un poteau « STIF:StopPoint:Q:n: »."""
    m = _AREA.match(str(stop_id or ""))
    if m:
        return f"STIF:StopArea:SP:{m.group(1)}:"
    m = _POINT.match(str(stop_id or ""))
    return f"STIF:StopPoint:Q:{m.group(1)}:" if m else None


def line_ref(navitia_id: Any) -> str | None:
    """« line:IDFM:C01742 » → « C01742 » (le code d'IDFM de la ligne, commun à Navitia et à SIRI)."""
    m = _LINE_ID.match(str(navitia_id or ""))
    return m.group(1) if m else None


def _value(x: Any) -> str:
    if isinstance(x, list):
        x = x[0] if x else None
    if isinstance(x, dict):
        x = x.get("value")
    return str(x or "").strip()


def _instant(s: Any) -> datetime | None:
    try:
        t = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return t if t.tzinfo else None


def parse(body: Any, lines: list[dict[str, Any]], now: datetime, par_ligne: int = 2, limit: int = 60) -> list[dict[str, Any]]:
    """Les passages, de la même forme que `extras.parse_departures` (avec `at`, l'heure en ms) : seulement les lignes
    connues de l'arrêt ([lines], avec leur `ref`), jamais un passage parti, [par_ligne] par ligne et direction."""
    par_ref = {l["ref"]: l for l in lines if isinstance(l, dict) and l.get("ref")}
    visites: list[Any] = []
    try:
        for d in body["Siri"]["ServiceDelivery"]["StopMonitoringDelivery"] or []:
            visites.extend((d or {}).get("MonitoredStopVisit") or [])
    except (KeyError, TypeError):
        return []
    out = []
    for v in visites:
        if not isinstance(v, dict):
            continue
        mvj = v.get("MonitoredVehicleJourney") or {}
        if not isinstance(mvj, dict):
            continue
        m = _LINE_REF.match(_value(mvj.get("LineRef")))
        ligne = par_ref.get(m.group(1)) if m else None
        if ligne is None:
            continue
        call = mvj.get("MonitoredCall") or {}
        if not isinstance(call, dict):
            continue
        attendu = _instant(call.get("ExpectedDepartureTime")) or _instant(call.get("ExpectedArrivalTime"))
        prevu = _instant(call.get("AimedDepartureTime")) or _instant(call.get("AimedArrivalTime"))
        t = attendu or prevu
        if t is None or (t - now).total_seconds() < -PARTI_S:
            continue
        retard = round((attendu - prevu).total_seconds() / 60) if attendu and prevu else 0
        direction = _value(call.get("DestinationDisplay")) or _value(mvj.get("DestinationName"))
        out.append({
            "mode": ligne["mode"], "line": ligne["line"], "color": ligne["color"], "text_color": ligne["text_color"],
            "direction": re.sub(r"\s*\(.*?\)\s*$", "", direction)[:60],
            "time": t.astimezone(PARIS).strftime("%H:%M"),
            "at": int(t.timestamp() * 1000),
            "min": max(0, round((t - now).total_seconds() / 60)),
            "realtime": attendu is not None,
            "delay": retard if retard > 0 else 0,
            "headsign": "",
        })
    out.sort(key=lambda x: x["at"])
    vus: dict[tuple[str, str], int] = {}
    tenus = []
    for d in out:
        k = (d["line"], d["direction"])
        vus[k] = vus.get(k, 0) + 1
        if vus[k] <= par_ligne:
            tenus.append(d)
    return tenus[:limit]


def now_utc() -> datetime:
    return datetime.now(timezone.utc)

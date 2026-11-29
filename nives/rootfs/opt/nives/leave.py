"""« Partir à l'heure »: the appointments of the house's calendars that have
a place, and when to leave for them.

Pure functions (no Home Assistant): the events read from calendar.get_events,
the time to leave (the route's minutes, a margin, and the time to park by
car), and which warning is due (15 minutes before leaving, then « now »).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

HORIZON = timedelta(hours=8)
MARGIN_MIN = 5          # arriving a little early
PARK_MIN = 5            # finding a place, walking from it (by car)
WARN_BEFORE_MIN = 15    # the first warning, before leaving time
FOOT_KM = 1.2           # nearer than that: on foot


def _dt(v: Any) -> datetime | None:
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=timezone.utc)
    s = str(v or "")
    if len(s) == 10:  # a whole day: not an appointment to leave for
        return None
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def upcoming(answers: Any, now: datetime, horizon: timedelta = HORIZON) -> list[dict[str, Any]]:
    """The events with a place that start between now (+10 min) and the
    horizon, the soonest first; one per (start, summary) across calendars."""
    out, seen = [], set()
    for cal, body in (answers or {}).items() if isinstance(answers, dict) else []:
        for ev in (body or {}).get("events") or []:
            if not isinstance(ev, dict):
                continue
            where = str(ev.get("location") or "").strip()
            start = _dt(ev.get("start"))
            if not where or not start:
                continue
            if not (now + timedelta(minutes=10) <= start <= now + horizon):
                continue
            key = (start.isoformat(), str(ev.get("summary") or ""))
            if key in seen:
                continue
            seen.add(key)
            out.append({"calendar": cal, "summary": str(ev.get("summary") or "Rendez-vous")[:80], "location": where[:200],
                        "start": start, "id": f"{cal}|{start.isoformat()}|{ev.get('summary') or ''}"})
    out.sort(key=lambda e: e["start"])
    return out


def mode_for(distance_km: float) -> str:
    return "pedestrian" if distance_km < FOOT_KM else "car"


def plan(start: datetime, travel_s: float, mode: str) -> dict[str, Any]:
    extra = MARGIN_MIN + (PARK_MIN if mode == "car" else 0)
    leave_at = start - timedelta(seconds=travel_s) - timedelta(minutes=extra)
    return {"leave_at": leave_at, "travel_min": max(1, round(travel_s / 60)), "extra_min": extra, "mode": mode}


def stage_due(leave_at: datetime, now: datetime, sent: set[str], event_id: str) -> str | None:
    """« soon » (15 min before leaving), then « now »; each once per event.
    A late look (the app restarted past leaving time, within 20 min) says « now »."""
    left = (leave_at - now).total_seconds() / 60
    if left <= 0 and left > -20 and f"{event_id}|now" not in sent:
        return "now"
    if 0 < left <= WARN_BEFORE_MIN and f"{event_id}|soon" not in sent and f"{event_id}|now" not in sent:
        return "soon"
    return None


def message(ev: dict[str, Any], p: dict[str, Any], stage: str, now: datetime, tz: Any = None) -> tuple[str, str]:
    """The warning's title and text (French)."""
    loc = ev["start"].astimezone(tz) if tz else ev["start"]
    hh = loc.strftime("%H:%M").replace(":", " h ")
    how = "à pied" if p["mode"] == "pedestrian" else "de route"
    if stage == "now":
        title = "Partez maintenant"
    else:
        mins = max(1, round((p["leave_at"] - now).total_seconds() / 60))
        title = f"Partez dans {mins} min"
    text = f"{ev['summary']} à {hh} · {ev['location']} · {p['travel_min']} min {how}"
    return title, text

"""« Partir à l'heure » (leave.py)."""

import importlib.util
import pathlib
from datetime import datetime, timedelta, timezone

_SPEC = importlib.util.spec_from_file_location("nives_leave", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/leave.py")
L = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(L)

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def test_upcoming_filters_and_sorts():
    answers = {
        "calendar.perso": {"events": [
            {"summary": "Dentiste", "start": "2026-12-01T15:00:00+00:00", "location": "12 rue de la Paix, Paris"},
            {"summary": "Sans lieu", "start": "2026-12-01T13:00:00+00:00"},
            {"summary": "Journée", "start": "2026-12-01", "location": "Lyon"},
            {"summary": "Trop tôt", "start": "2026-12-01T12:05:00+00:00", "location": "x"},
            {"summary": "Trop loin", "start": "2026-12-02T12:00:00+00:00", "location": "x"},
        ]},
        "calendar.nextcloud": {"events": [
            {"summary": "Déjeuner", "start": "2026-12-01T13:30:00+00:00", "location": "Le Comptoir"},
            {"summary": "Dentiste", "start": "2026-12-01T15:00:00+00:00", "location": "12 rue de la Paix, Paris"},
        ]},
    }
    ev = L.upcoming(answers, NOW)
    assert [e["summary"] for e in ev] == ["Déjeuner", "Dentiste"]
    assert ev[0]["calendar"] == "calendar.nextcloud"


def test_plan_and_stages():
    start = NOW + timedelta(hours=1)
    p = L.plan(start, 30 * 60, "car")
    assert p["leave_at"] == start - timedelta(minutes=40) and p["travel_min"] == 30
    assert L.plan(start, 600, "pedestrian")["leave_at"] == start - timedelta(minutes=15)
    sent = set()
    assert L.stage_due(p["leave_at"], NOW, sent, "e") is None                       # 20 min before leaving
    assert L.stage_due(p["leave_at"], NOW + timedelta(minutes=6), sent, "e") == "soon"
    sent.add("e|soon")
    assert L.stage_due(p["leave_at"], NOW + timedelta(minutes=10), sent, "e") is None
    assert L.stage_due(p["leave_at"], NOW + timedelta(minutes=20), sent, "e") == "now"
    sent.add("e|now")
    assert L.stage_due(p["leave_at"], NOW + timedelta(minutes=21), sent, "e") is None
    assert L.stage_due(p["leave_at"], NOW + timedelta(minutes=50), set(), "e") is None
    assert L.mode_for(0.8) == "pedestrian" and L.mode_for(3) == "car"


def test_message():
    ev = {"summary": "Dentiste", "location": "Paris", "start": NOW + timedelta(hours=1)}
    p = L.plan(ev["start"], 1800, "car")
    t, x = L.message(ev, p, "soon", NOW + timedelta(minutes=8))
    assert t == "Partez dans 12 min" and x == "Dentiste à 13 h 00 · Paris · 30 min de route"
    assert L.message(ev, p, "now", NOW)[0] == "Partez maintenant"

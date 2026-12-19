"""Un faux réseau pour les essais : geo.http remplacé par une session qui répond
d'après l'adresse demandée (TomTom, HERE, OSRM, Nominatim, Mapbox…), sans
aucune connexion. Une adresse sans règle : « injoignable » (ClientConnectionError)."""
from __future__ import annotations

import json as _json

import aiohttp


class FakeResp:
    def __init__(self, status: int, body) -> None:
        self.status = status
        self.body = body

    async def json(self, content_type=None):
        if isinstance(self.body, (bytes, str)):
            return _json.loads(self.body)
        return self.body

    async def read(self):
        if isinstance(self.body, bytes):
            return self.body
        return (self.body if isinstance(self.body, str) else _json.dumps(self.body)).encode()

    async def text(self):
        return self.body if isinstance(self.body, str) else _json.dumps(self.body)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class FakeHttp:
    """rules : [(morceau d'adresse, (statut, corps) ou fonction(method, url, params, json) → (statut, corps))].
    La première règle qui convient répond (add() en met une devant)."""

    def __init__(self, rules=None) -> None:
        self.rules = list(rules or [])
        self.calls: list[tuple] = []

    def add(self, part, answer) -> "FakeHttp":
        self.rules.insert(0, (part, answer))
        return self

    def asked(self, part: str) -> list[tuple]:
        return [c for c in self.calls if part in c[1]]

    def request(self, method, url, params=None, data=None, json=None, headers=None, timeout=None, **kw):
        url = str(url)
        self.calls.append((method, url, params, json if json is not None else data, dict(headers or {})))
        for part, answer in self.rules:
            if part in url:
                r = answer(method, url, params, json if json is not None else data) if callable(answer) else answer
                if isinstance(r, Exception):
                    raise r
                return FakeResp(*r)
        raise aiohttp.ClientConnectionError("pas de réseau dans les essais : " + url[:60])

    def get(self, url, **kw):
        return self.request("GET", url, **kw)

    def post(self, url, **kw):
        return self.request("POST", url, **kw)

    async def close(self):
        pass


# --- des réponses de forme réelle ---

def tomtom_route(points, length=12000, seconds=900, delay=120, sections=(), instructions=(), n=1):
    """Une réponse de TomTom Routing (points [lat, lon]) ; n itinéraires."""
    one = {
        "summary": {"lengthInMeters": length, "travelTimeInSeconds": seconds, "trafficDelayInSeconds": delay},
        "legs": [{"points": [{"latitude": p[0], "longitude": p[1]} for p in points]}],
        "sections": list(sections),
        "guidance": {"instructions": list(instructions)},
    }
    return {"routes": [dict(one, summary={**one["summary"], "travelTimeInSeconds": seconds + 60 * i}) for i in range(n)]}


def tomtom_incidents():
    return {"incidents": [{
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": [[2.26, 48.99], [2.27, 48.995]]},
        "properties": {"id": "inc1", "iconCategory": 8, "events": [{"description": "Route fermée"}], "delay": 300,
                       "magnitudeOfDelay": 4, "from": "A", "to": "B", "roadNumbers": ["D909"]},
    }]}


def here_weather(temp=12.0, desc="Nuageux", hours=()):
    return {"places": [{"observations": [{"temperature": str(temp), "description": desc, "place": {"address": {"city": "Ermont"}}}],
                        "hourlyForecasts": [{"forecasts": list(hours)}]}]}


def osrm_route(distance=5000, duration=600):
    return {"routes": [{"distance": distance, "duration": duration,
                        "geometry": {"type": "LineString", "coordinates": [[2.26, 48.99], [2.3, 49.0]]}}]}

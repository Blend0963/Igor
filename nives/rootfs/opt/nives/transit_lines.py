"""The public transport lines in their own colours, for Igor's map: the
« route=subway / light_rail / tram / train / monorail » relations of
OpenStreetMap (their colour, number and network), asked of Overpass by
zoom-11 square the first time the map shows it, then kept 30 days on Home
Assistant. Their stops are gathered into stations, each with the lines that
call there, so the map draws a badge in the line's colour (M, RER A, T3a…).

Stored beside the places' library (transports.sqlite). Pure where it can be.
"""

from __future__ import annotations

import gzip
import json
import math
import re
import sqlite3
import threading
from pathlib import Path
from typing import Any

Z = 11
KEEP_S = 30 * 86400
EMPTY_KEEP_S = 30 * 86400
MODES = ("subway", "light_rail", "tram", "train", "monorail")

# Île-de-France Mobilités' own colours, when OpenStreetMap has none.
IDFM = {
    ("subway", "1"): "#FFCE00", ("subway", "2"): "#0064B0", ("subway", "3"): "#9F9825", ("subway", "3bis"): "#98D4E2",
    ("subway", "4"): "#C04191", ("subway", "5"): "#F28E42", ("subway", "6"): "#83C491", ("subway", "7"): "#F3A4BA",
    ("subway", "7bis"): "#83C491", ("subway", "8"): "#CEADD2", ("subway", "9"): "#D5C900", ("subway", "10"): "#E3B32A",
    ("subway", "11"): "#8D5E2A", ("subway", "12"): "#00814F", ("subway", "13"): "#98D4E2", ("subway", "14"): "#662483",
    ("rer", "A"): "#E3051C", ("rer", "B"): "#5291CE", ("rer", "C"): "#FFCE00", ("rer", "D"): "#00814F", ("rer", "E"): "#C04191",
    ("transilien", "H"): "#8D5E2A", ("transilien", "J"): "#D5C900", ("transilien", "K"): "#9F9825", ("transilien", "L"): "#CEADD2",
    ("transilien", "N"): "#00A88F", ("transilien", "P"): "#F28E42", ("transilien", "R"): "#F3A4BA", ("transilien", "U"): "#B6134C", ("transilien", "V"): "#9F9825",
}
DEFAULT = {"subway": "#2f6fd6", "light_rail": "#9b59b6", "tram": "#9b59b6", "train": "#7d8796", "monorail": "#16a085"}


def tile_bbox(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 2 ** z

    def lat(yy: float) -> float:
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))

    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def query(b: tuple[float, float, float, float]) -> str:
    w, s, e, n = b
    return (f'[out:json][timeout:150];relation["route"~"^({"|".join(MODES)})$"]({s},{w},{n},{e});'
            f"out tags geom({s},{w},{n},{e});")


def _dist(a: list[float], b: list[float]) -> float:
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * k, a[1] - b[1]) * 111320.0


def thin(line: list[list[float]], step: float = 15.0) -> list[list[float]]:
    if len(line) <= 2:
        return line
    out = [line[0]]
    for p in line[1:-1]:
        if _dist(out[-1], p) >= step:
            out.append(p)
    out.append(line[-1])
    return out


def kind_of(tags: dict) -> str:
    """subway, rer, transilien, tram, train (TER, grandes lignes…)."""
    route = str(tags.get("route") or "")
    text = " ".join(str(tags.get(k) or "") for k in ("network", "name", "operator", "service")).lower()
    if route == "subway":
        return "subway"
    if route in ("tram", "light_rail") and "rer" not in text:
        return "tram"
    if "rer" in text.split() or "réseau express régional" in text or re.search(r"\brer\b", text):
        return "rer"
    if "transilien" in text:
        return "transilien"
    return "train" if route in ("train", "light_rail") else route or "train"


def colour_of(tags: dict, kind: str, ref: str) -> str:
    c = str(tags.get("colour") or "").strip()
    if re.fullmatch(r"#?[0-9A-Fa-f]{6}", c):
        return "#" + c.lstrip("#").upper()
    if re.fullmatch(r"#?[0-9A-Fa-f]{3}", c):
        h = c.lstrip("#")
        return "#" + "".join(ch * 2 for ch in h).upper()
    named = {"red": "#E3051C", "blue": "#0064B0", "green": "#00814F", "yellow": "#FFCE00", "purple": "#662483", "orange": "#F28E42", "pink": "#F3A4BA", "brown": "#8D5E2A"}
    if c.lower() in named:
        return named[c.lower()]
    return IDFM.get((kind, ref)) or DEFAULT.get(str(tags.get("route") or ""), "#7d8796")


def badge_of(kind: str, ref: str) -> str:
    """The station's pictogram text: M (metro), the RER / Transilien letter,
    the tram's number (T3a), else a train."""
    if kind == "subway":
        return "M"
    if kind in ("rer", "transilien") and ref and len(ref) <= 2:
        return ref
    if kind == "tram":
        return ref if ref and len(ref) <= 4 else "T"
    return "Gare"


def parse(elements: list[dict]) -> dict[str, Any]:
    """Overpass' relations → {lines: [...], stations: [...]} (GeoJSON-ready)."""
    lines, stops = [], []
    for el in elements or []:
        if not isinstance(el, dict) or el.get("type") != "relation":
            continue
        t = el.get("tags") or {}
        kind = kind_of(t)
        ref = str(t.get("ref") or "").strip()[:8]
        col = colour_of(t, kind, ref)
        props = {"id": "r" + str(el.get("id")), "mode": kind, "ref": ref, "colour": col,
                 "name": str(t.get("name") or "")[:90], "net": str(t.get("network") or "")[:40]}
        geo = []
        for m in el.get("members") or []:
            if m.get("type") == "way" and m.get("geometry") and not str(m.get("role") or "").startswith("platform"):
                pts = thin([[round(g["lon"], 6), round(g["lat"], 6)] for g in m["geometry"] if isinstance(g, dict) and "lat" in g and "lon" in g])
                if len(pts) > 1:
                    geo.append(pts)
            elif m.get("type") == "node" and "lat" in m and "lon" in m and str(m.get("role") or "").startswith("stop"):
                stops.append(([round(m["lon"], 6), round(m["lat"], 6)], props))
        if geo:
            lines.append({"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": geo}, "properties": props})
    return {"lines": lines, "stations": stations(stops)}


RANK = {"subway": 0, "rer": 1, "transilien": 2, "train": 3, "tram": 4}


def stations(stops: list[tuple[list[float], dict]], within: float = 90.0) -> list[dict]:
    """The stops of every line gathered into stations (90 m), each with its
    lines (metro first, then RER, Transilien, trains, trams)."""
    groups: list[dict] = []
    for ll, p in stops:
        g = next((g for g in groups if _dist(g["ll"], ll) <= within and (g["mode"] == "tram") == (p["mode"] == "tram")), None)
        if g is None:
            g = {"ll": ll, "mode": p["mode"], "lines": {}, "n": 0}
            groups.append(g)
        g["n"] += 1
        g["ll"] = [g["ll"][0] + (ll[0] - g["ll"][0]) / g["n"], g["ll"][1] + (ll[1] - g["ll"][1]) / g["n"]]
        g["lines"][(p["mode"], p["ref"])] = p
    out = []
    for g in groups:
        ls = sorted(g["lines"].values(), key=lambda p: (RANK.get(p["mode"], 9), len(p["ref"]), p["ref"]))
        main = ls[0]
        out.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(g["ll"][0], 6), round(g["ll"][1], 6)]},
                    "properties": {"mode": main["mode"], "colour": main["colour"], "badge": badge_of(main["mode"], main["ref"]),
                                   "refs": " · ".join(dict.fromkeys(p["ref"] for p in ls if p["ref"]))[:60],
                                   "lines": json.dumps([[p["mode"], p["ref"], p["colour"]] for p in ls][:12], ensure_ascii=False)}})
    return out


class TransitDB:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript("PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS tiles (key TEXT PRIMARY KEY, at REAL, n INTEGER, data BLOB);")

    def _db(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=30)

    def get(self, key: str, now: float) -> dict | None:
        with self._db() as db:
            r = db.execute("SELECT at, n, data FROM tiles WHERE key=?", (key,)).fetchone()
        if not r or now - r[0] > (KEEP_S if r[1] else EMPTY_KEEP_S):
            return None
        return json.loads(gzip.decompress(r[2]))

    def stale(self, key: str) -> dict | None:
        with self._db() as db:
            r = db.execute("SELECT data FROM tiles WHERE key=?", (key,)).fetchone()
        return json.loads(gzip.decompress(r[0])) if r else None

    def put(self, key: str, data: dict, now: float) -> dict:
        with self.lock, self._db() as db:
            db.execute("INSERT OR REPLACE INTO tiles(key, at, n, data) VALUES (?, ?, ?, ?)",
                       (key, now, len(data.get("lines") or []), sqlite3.Binary(gzip.compress(json.dumps(data, separators=(",", ":")).encode()))))
        return data

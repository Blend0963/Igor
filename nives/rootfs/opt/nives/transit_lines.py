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
# The shape of what is kept: squares kept by an older Igor (without the
# buses; 3: without the stations of the lines mapped with platforms only;
# 4: asked with « out tags geom », which never gives a relation's members:
# no rail station nor rail line at all, the buses alone) are fetched again.
VERSION = 4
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
DEFAULT = {"subway": "#2f6fd6", "light_rail": "#9b59b6", "tram": "#9b59b6", "train": "#7d8796", "monorail": "#16a085", "bus": "#5a7d9a", "trolleybus": "#5a7d9a"}


def tile_bbox(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    n = 2 ** z

    def lat(yy: float) -> float:
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))

    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def query(b: tuple[float, float, float, float]) -> str:
    w, s, e, n = b
    # The rail lines with their shape; the bus lines without (far too many
    # to draw): their stops alone, each badged with the lines that call there.
    # The rail relations come with their members (« out body »: « out tags geom »
    # never writes them, 21 December 2026), their ways inside the square with
    # their shape and their stops apart; parse() joins them by id.
    bb = f"({s},{w},{n},{e})"
    return (f'[out:json][timeout:170];relation["route"~"^({"|".join(MODES)})$"]{bb}->.r;.r out body;'
            f"way(r.r){bb};out geom{bb};node(r.r){bb};out skel;"
            f'relation["route"~"^(bus|trolleybus)$"]{bb}->.b;.b out body;node(r.b){bb};out skel;')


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
    if route in ("bus", "trolleybus"):
        return "bus"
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
    if kind == "bus":
        return ref if ref and len(ref) <= 4 else "Bus"
    return "Gare"


def parse(elements: list[dict]) -> dict[str, Any]:
    """Overpass' relations → {lines: [...], stations: [...]} (GeoJSON-ready)."""
    lines, stops = [], []
    nodes = {el["id"]: [round(el["lon"], 6), round(el["lat"], 6)] for el in elements or []
             if isinstance(el, dict) and el.get("type") == "node" and "lat" in el and "lon" in el and "id" in el}
    # The ways of the rail lines, given apart with their shape (« out geom »).
    ways = {el["id"]: el["geometry"] for el in elements or []
            if isinstance(el, dict) and el.get("type") == "way" and "id" in el and isinstance(el.get("geometry"), list)}
    for el in elements or []:
        if not isinstance(el, dict) or el.get("type") != "relation":
            continue
        t = el.get("tags") or {}
        kind = kind_of(t)
        if kind == "bus":
            # A bus line: its stops (stop or platform nodes) known by their id.
            ref = str(t.get("ref") or "").strip()[:8]
            props = {"id": "r" + str(el.get("id")), "mode": "bus", "ref": ref, "colour": colour_of(t, "bus", ref),
                     "name": str(t.get("name") or "")[:90], "net": str(t.get("network") or "")[:40]}
            done = set()
            for m in el.get("members") or []:
                role = str(m.get("role") or "")
                if m.get("type") == "node" and (role.startswith("stop") or role.startswith("platform")) and m.get("ref") in nodes and m["ref"] not in done:
                    done.add(m["ref"])
                    stops.append((nodes[m["ref"]], props))
            continue
        ref = str(t.get("ref") or "").strip()[:8]
        col = colour_of(t, kind, ref)
        props = {"id": "r" + str(el.get("id")), "mode": kind, "ref": ref, "colour": col,
                 "name": str(t.get("name") or "")[:90], "net": str(t.get("network") or "")[:40]}
        geo, own, platforms = [], [], []
        for m in el.get("members") or []:
            if not isinstance(m, dict):
                continue
            role = str(m.get("role") or "")
            # A member's shape or place: written in it (an older answer), or given apart by its id.
            shape = m.get("geometry") or (ways.get(m.get("ref")) if m.get("type") == "way" else None)
            at = ([round(m["lon"], 6), round(m["lat"], 6)] if "lat" in m and "lon" in m
                  else nodes.get(m.get("ref")) if m.get("type") == "node" else None)
            if m.get("type") == "way" and shape and not role.startswith("platform"):
                pts = thin([[round(g["lon"], 6), round(g["lat"], 6)] for g in shape if isinstance(g, dict) and "lat" in g and "lon" in g])
                if len(pts) > 1:
                    geo.append(pts)
            elif m.get("type") == "node" and at and role.startswith("stop"):
                own.append((at, props))
            elif role.startswith("platform"):
                # Kept aside: a line mapped with platforms only (no « stop ») gets its stations from them.
                if m.get("type") == "node" and at:
                    platforms.append((at, props))
                elif m.get("type") == "way" and shape:
                    pts = [g for g in shape if isinstance(g, dict) and "lat" in g and "lon" in g]
                    if pts:
                        platforms.append(([round(sum(g["lon"] for g in pts) / len(pts), 6),
                                           round(sum(g["lat"] for g in pts) / len(pts), 6)], props))
        stops.extend(own or platforms)
        if geo:
            lines.append({"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": geo}, "properties": props})
    return {"v": VERSION, "lines": lines, "stations": stations(stops)}


RANK = {"subway": 0, "rer": 1, "transilien": 2, "train": 3, "tram": 4, "bus": 5}


def stations(stops: list[tuple[list[float], dict]], within: float = 90.0) -> list[dict]:
    """The stops of every line gathered into stations (90 m), each with its
    lines (metro first, then RER, Transilien, trains, trams)."""
    groups: list[dict] = []
    for ll, p in stops:
        # Buses apart (a stop is its own pole, 40 m: both sides of a street), trams apart.
        fam = "bus" if p["mode"] == "bus" else "tram" if p["mode"] == "tram" else "rail"
        g = next((g for g in groups if g["fam"] == fam and _dist(g["ll"], ll) <= (40.0 if fam == "bus" else within)), None)
        if g is None:
            g = {"ll": ll, "mode": p["mode"], "fam": fam, "lines": {}, "n": 0}
            groups.append(g)
        g["n"] += 1
        g["ll"] = [g["ll"][0] + (ll[0] - g["ll"][0]) / g["n"], g["ll"][1] + (ll[1] - g["ll"][1]) / g["n"]]
        g["lines"][(p["mode"], p["ref"])] = p
    out = []
    for g in groups:
        ls = sorted(g["lines"].values(), key=lambda p: (RANK.get(p["mode"], 9), len(p["ref"]), p["ref"]))
        main = ls[0]
        badge = badge_of(main["mode"], main["ref"])
        if main["mode"] == "bus":
            refs = [p["ref"] for p in ls if p["ref"]]
            badge = (" ".join(refs[:2]) + ("+" if len(refs) > 2 else "")) if refs else "Bus"
        out.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(g["ll"][0], 6), round(g["ll"][1], 6)]},
                    "properties": {"mode": main["mode"], "colour": main["colour"], "badge": badge[:9],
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
        data = json.loads(gzip.decompress(r[2]))
        return data if data.get("v") == VERSION else None

    def stale(self, key: str) -> dict | None:
        with self._db() as db:
            r = db.execute("SELECT data FROM tiles WHERE key=?", (key,)).fetchone()
        return json.loads(gzip.decompress(r[0])) if r else None

    def put(self, key: str, data: dict, now: float) -> dict:
        with self.lock, self._db() as db:
            db.execute("INSERT OR REPLACE INTO tiles(key, at, n, data) VALUES (?, ?, ?, ?)",
                       (key, now, len(data.get("lines") or []), sqlite3.Binary(gzip.compress(json.dumps(data, separators=(",", ":")).encode()))))
        return data

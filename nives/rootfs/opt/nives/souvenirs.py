"""« Souvenirs »: the photos of a Nextcloud placed on Igor's map.

Pure parts (no Home Assistant): the WebDAV SEARCH asked of Nextcloud (every
JPEG / HEIC under the photos folder, with Nextcloud's own photo metadata when
it has it: GPS and the date taken, Nextcloud 28+), its answer read, the GPS
read from a JPEG's EXIF (the first bytes only, for an older Nextcloud), and
the index kept in SQLite (path → file id, place, date).
"""

from __future__ import annotations

import json
import sqlite3
import struct
import threading
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote

NS = {"d": "DAV:", "oc": "http://owncloud.org/ns", "nc": "http://nextcloud.org/ns"}
EXIF_BYTES = 131072  # the first 128 KB hold the EXIF of a camera's JPEG


def search_body(user: str, folder: str) -> str:
    scope = "/files/" + quote(user) + "/" + "/".join(quote(p) for p in folder.strip("/").split("/") if p)
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<d:searchrequest xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
 <d:basicsearch>
  <d:select><d:prop><oc:fileid/><d:getlastmodified/><d:getcontenttype/><nc:metadata-photos-gps/><nc:metadata-photos-original_date_time/></d:prop></d:select>
  <d:from><d:scope><d:href>{scope}</d:href><d:depth>infinity</d:depth></d:scope></d:from>
  <d:where><d:or>
   <d:eq><d:prop><d:getcontenttype/></d:prop><d:literal>image/jpeg</d:literal></d:eq>
   <d:eq><d:prop><d:getcontenttype/></d:prop><d:literal>image/heic</d:literal></d:eq>
  </d:or></d:where>
 </d:basicsearch>
</d:searchrequest>"""


def _gps_of(text: str | None) -> tuple[float, float] | None:
    if not text:
        return None
    try:
        g = json.loads(text)
        lat, lon = float(g["latitude"]), float(g["longitude"])
    except (ValueError, KeyError, TypeError):
        return None
    if lat == 0 and lon == 0 or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return lat, lon


def parse_search(xml_text: str) -> list[dict[str, Any]]:
    """Each photo: its DAV path, file id, last change, and the place and date
    Nextcloud read itself (None when it has not)."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []
    out = []
    for resp in root.findall("d:response", NS):
        href = unquote(resp.findtext("d:href", default="", namespaces=NS))
        prop = None
        for ps in resp.findall("d:propstat", NS):
            if "200" in (ps.findtext("d:status", default="", namespaces=NS) or ""):
                prop = ps.find("d:prop", NS)
        if prop is None or not href:
            continue
        fid = prop.findtext("oc:fileid", default="", namespaces=NS)
        if not fid:
            continue
        gps = _gps_of(prop.findtext("nc:metadata-photos-gps", default=None, namespaces=NS))
        taken = prop.findtext("nc:metadata-photos-original_date_time", default="", namespaces=NS)
        try:
            taken_ts = int(taken) if taken else None
        except ValueError:
            taken_ts = None
        out.append({"path": href, "id": int(fid), "mtime": prop.findtext("d:getlastmodified", default="", namespaces=NS),
                    "type": prop.findtext("d:getcontenttype", default="", namespaces=NS), "gps": gps, "taken": taken_ts})
    return out


# ----- EXIF (JPEG) -----

def _rational(buf: bytes, off: int, end: str) -> float:
    n, d = struct.unpack(end + "II", buf[off:off + 8])
    return n / d if d else 0.0


def exif_gps(data: bytes) -> tuple[tuple[float, float] | None, int | None]:
    """The GPS position and the date taken (unix time, read as UTC) in a
    JPEG's EXIF, from its first bytes; (None, None) when there is none."""
    if len(data) < 4 or data[:2] != b"\xff\xd8":
        return None, None
    i = 2
    while i + 4 <= len(data):
        if data[i] != 0xFF:
            return None, None
        marker, size = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
        if marker == 0xE1 and data[i + 4:i + 10] == b"Exif\x00\x00":
            return _tiff(data[i + 10:i + 2 + size])
        if marker == 0xDA:
            break
        i += 2 + size
    return None, None


def _tiff(t: bytes) -> tuple[tuple[float, float] | None, int | None]:
    try:
        end = "<" if t[:2] == b"II" else ">"
        ifd0 = struct.unpack(end + "I", t[4:8])[0]

        def entries(off: int) -> dict[int, tuple[int, int, int]]:
            n = struct.unpack(end + "H", t[off:off + 2])[0]
            out = {}
            for k in range(n):
                e = off + 2 + 12 * k
                tag, typ, cnt = struct.unpack(end + "HHI", t[e:e + 8])
                out[tag] = (typ, cnt, e + 8)
            return out

        def val_off(ent: tuple[int, int, int]) -> int:
            return struct.unpack(end + "I", t[ent[2]:ent[2] + 4])[0]

        e0 = entries(ifd0)
        taken = None
        if 0x8769 in e0:
            ex = entries(val_off(e0[0x8769]))
            if 0x9003 in ex:
                o = val_off(ex[0x9003])
                s = t[o:o + 19].decode("ascii", "ignore")
                try:
                    taken = int(datetime.strptime(s, "%Y:%m:%d %H:%M:%S").replace(tzinfo=None).timestamp())
                except ValueError:
                    taken = None
        if 0x8825 not in e0:
            return None, taken
        g = entries(val_off(e0[0x8825]))
        if not all(k in g for k in (1, 2, 3, 4)):
            return None, taken

        def coord(tag: int) -> float:
            o = val_off(g[tag])
            return _rational(t, o, end) + _rational(t, o + 8, end) / 60 + _rational(t, o + 16, end) / 3600

        lat, lon = coord(2), coord(4)
        if t[g[1][2]:g[1][2] + 1] == b"S":
            lat = -lat
        if t[g[3][2]:g[3][2] + 1] == b"W":
            lon = -lon
        if lat == 0 and lon == 0:
            return None, taken
        return (round(lat, 6), round(lon, 6)), taken
    except (struct.error, IndexError, ValueError):
        return None, None


# ----- the index -----

class SouvenirsDB:
    def __init__(self, path: Path) -> None:
        self.path = Path(path)
        self.lock = threading.Lock()
        with self._db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS photos (path TEXT PRIMARY KEY, id INTEGER, mtime TEXT, lat REAL, lon REAL, taken INTEGER, read INTEGER)")
            db.execute("CREATE INDEX IF NOT EXISTS photos_ll ON photos (lat, lon)")

    def _db(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=20)

    def known(self) -> dict[str, tuple[str, int]]:
        with self.lock, self._db() as db:
            return {p: (m, r) for p, m, r in db.execute("SELECT path, mtime, read FROM photos")}

    def put(self, path: str, fid: int, mtime: str, gps: tuple[float, float] | None, taken: int | None, read: bool) -> None:
        with self.lock, self._db() as db:
            db.execute("INSERT OR REPLACE INTO photos VALUES (?,?,?,?,?,?,?)",
                       (path, fid, mtime, gps[0] if gps else None, gps[1] if gps else None, taken, 1 if read else 0))

    def drop_missing(self, paths: set[str]) -> int:
        with self.lock, self._db() as db:
            old = [p for (p,) in db.execute("SELECT path FROM photos") if p not in paths]
            db.executemany("DELETE FROM photos WHERE path = ?", [(p,) for p in old])
            return len(old)

    def in_box(self, w: float, s: float, e: float, n: float, limit: int = 3000) -> list[dict[str, Any]]:
        with self.lock, self._db() as db:
            rows = db.execute("SELECT id, lat, lon, taken, path FROM photos WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? ORDER BY taken DESC LIMIT ?",
                              (s, n, w, e, limit)).fetchall()
        return [{"id": i, "lat": la, "lon": lo, "taken": tk, "name": p.rsplit("/", 1)[-1]} for i, la, lo, tk, p in rows]

    def has(self, fid: int) -> bool:
        with self.lock, self._db() as db:
            return db.execute("SELECT 1 FROM photos WHERE id = ? AND lat IS NOT NULL", (fid,)).fetchone() is not None

    def counts(self) -> dict[str, int]:
        with self.lock, self._db() as db:
            total, placed, todo = db.execute("SELECT COUNT(*), SUM(lat IS NOT NULL), SUM(read = 0 AND lat IS NULL) FROM photos").fetchone()
        return {"photos": total or 0, "placed": placed or 0, "to_read": todo or 0}

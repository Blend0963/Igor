"""« Souvenirs » (souvenirs.py): Nextcloud's search, EXIF GPS, the index."""

import importlib.util
import io
import pathlib

import pytest

_SPEC = importlib.util.spec_from_file_location("nives_souvenirs", pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/souvenirs.py")
S = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(S)

SEARCH = """<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
 <d:response><d:href>/remote.php/dav/files/moi/Photos/2025/Plage%20%C3%A9t%C3%A9.jpg</d:href>
  <d:propstat><d:prop><oc:fileid>42</oc:fileid><d:getlastmodified>Mon, 01 Sep 2025 10:00:00 GMT</d:getlastmodified><d:getcontenttype>image/jpeg</d:getcontenttype>
   <nc:metadata-photos-gps>{"latitude":43.2965,"longitude":5.3698,"altitude":12}</nc:metadata-photos-gps>
   <nc:metadata-photos-original_date_time>1756720800</nc:metadata-photos-original_date_time></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/remote.php/dav/files/moi/Photos/old.jpg</d:href>
  <d:propstat><d:prop><oc:fileid>43</oc:fileid><d:getlastmodified>x</d:getlastmodified><d:getcontenttype>image/jpeg</d:getcontenttype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  <d:propstat><d:prop><nc:metadata-photos-gps/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>
</d:multistatus>"""


def test_search_body_and_parse():
    b = S.search_body("moi", "/Photos/Vacances été/")
    assert "/files/moi/Photos/Vacances%20%C3%A9t%C3%A9" in b and "image/jpeg" in b
    rows = S.parse_search(SEARCH)
    assert [r["id"] for r in rows] == [42, 43]
    assert rows[0]["gps"] == (43.2965, 5.3698) and rows[0]["taken"] == 1756720800 and rows[0]["path"].endswith("Plage été.jpg")
    assert rows[1]["gps"] is None and rows[1]["taken"] is None
    assert S.parse_search("not xml") == []


def test_exif_gps():
    Image = pytest.importorskip("PIL.Image")
    img = Image.new("RGB", (8, 8))
    exif = img.getexif()
    exif.get_ifd(0x8825).update({1: "S", 2: (33.0, 51.0, 54.0), 3: "E", 4: (151.0, 12.0, 36.0)})
    exif.get_ifd(0x8769).update({0x9003: "2024:07:14 18:30:00"})
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif.tobytes())
    gps, taken = S.exif_gps(buf.getvalue()[: S.EXIF_BYTES])
    assert gps == (-33.865, 151.21)
    assert taken is not None
    plain = io.BytesIO()
    Image.new("RGB", (8, 8)).save(plain, "JPEG")
    assert S.exif_gps(plain.getvalue()) == (None, None)
    assert S.exif_gps(b"nope") == (None, None)


def test_index(tmp_path):
    db = S.SouvenirsDB(tmp_path / "s.sqlite")
    db.put("/a.jpg", 1, "m1", (48.85, 2.35), 100, True)
    db.put("/b.jpg", 2, "m2", None, None, False)
    assert db.known() == {"/a.jpg": ("m1", 1), "/b.jpg": ("m2", 0)}
    assert [p["id"] for p in db.in_box(2.0, 48.0, 3.0, 49.0)] == [1]
    assert db.in_box(2.0, 48.0, 3.0, 49.0)[0]["name"] == "a.jpg"
    assert db.has(1) and not db.has(2)
    assert db.counts() == {"photos": 2, "placed": 1, "to_read": 1}
    assert db.drop_missing({"/a.jpg"}) == 1 and db.counts()["photos"] == 1

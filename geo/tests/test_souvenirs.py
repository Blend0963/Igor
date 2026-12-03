"""Les souvenirs (photos de Nextcloud placées sur la carte) : Nextcloud simulé."""
from __future__ import annotations

import base64

from conftest import H, client_for, run
from fake_net import FakeResponse, install

NC = {"nextcloud_url": "https://nuage.exemple.fr/", "nextcloud_user": "igor", "nextcloud_password": "MOTDEPASSE"}


def _geo(data_dir, **env):
    from igor_geo.core import Geo
    return Geo(data_dir, env=env)


def _resp(href, fid, ctype, gps=None):
    g = f"<nc:metadata-photos-gps>{gps}</nc:metadata-photos-gps>" if gps else ""
    return (f"<d:response><d:href>{href}</d:href><d:propstat><d:prop><oc:fileid>{fid}</oc:fileid>"
            f"<d:getlastmodified>Mon, 01 Dec 2026 10:00:00 GMT</d:getlastmodified><d:getcontenttype>{ctype}</d:getcontenttype>{g}"
            f"<nc:metadata-photos-original_date_time>1764500000</nc:metadata-photos-original_date_time>"
            f"</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>")


SEARCH = ('<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">'
          + _resp("/remote.php/dav/files/igor/Photos/plage.jpg", 11, "image/jpeg", '{"latitude": 48.99, "longitude": 2.26}')
          + _resp("/remote.php/dav/files/igor/Photos/sans%20lieu.jpg", 12, "image/jpeg")
          + _resp("https://ailleurs.exemple/x.jpg", 13, "image/jpeg")
          + "</d:multistatus>")


def _nextcloud(m, u, kw):
    assert u.startswith("https://nuage.exemple.fr/"), u
    assert kw["headers"]["Authorization"] == "Basic " + base64.b64encode(b"igor:MOTDEPASSE").decode() and kw["allow_redirects"] is False
    if m == "SEARCH":
        return FakeResponse(207, SEARCH)
    if "/index.php/core/preview" in u:
        return FakeResponse(200, b"\xff\xd8JPEG", {"Content-Type": "image/jpeg"})
    return FakeResponse(206, b"\xff\xd8pas d'exif")


def test_off_without_nextcloud_and_level_tout(data_dir):
    g = _geo(data_dir)

    async def go():
        c = await client_for(g)
        try:
            assert (await c.get("/geo/souvenirs?bbox=0,0,1,1", headers=H("carte"))).status == 403
            assert (await c.get("/geo/souvenirs/thumb?id=1", headers=H("carte"))).status == 403
            b = await (await c.get("/geo/souvenirs?bbox=0,0,1,1", headers=H("tout"))).json()
            assert b == {"ok": True, "enabled": False, "photos": []}
            assert (await c.get("/geo/souvenirs/thumb?id=1", headers=H("tout"))).status == 404
            assert (await c.get("/geo/souvenirs/thumb?id=x", headers=H("tout"))).status == 400
        finally:
            await c.close()
    run(go())


def test_plain_http_nextcloud_is_refused(data_dir):
    from igor_geo.areas import photos
    g = _geo(data_dir, **{**NC, "nextcloud_url": "http://nuage.exemple.fr"})
    assert photos.nc_settings(g) is None


def test_round_then_list_then_thumb(data_dir):
    from igor_geo.areas import photos
    g = _geo(data_dir, **NC)
    net = install(g, _nextcloud)
    run(photos.souvenirs_round(g, photos.nc_settings(g)))
    # la photo placée par Nextcloud, celle lue (sans EXIF), et l'adresse étrangère jamais jointe
    assert [m for m, _, _ in net.calls] == ["SEARCH", "GET"]
    assert net.calls[1][1] == "https://nuage.exemple.fr/remote.php/dav/files/igor/Photos/sans%20lieu.jpg"
    assert net.calls[1][2]["headers"]["Range"].startswith("bytes=0-")
    assert g.diag_all()["nextcloud"]["ok"] is True

    async def go():
        c = await client_for(g)
        try:
            b = await (await c.get("/geo/souvenirs?bbox=2.2,48.9,2.3,49.1", headers=H("tout"))).json()
            assert b["ok"] is True and b["enabled"] is True and [p["id"] for p in b["photos"]] == [11]
            assert b["photos"][0]["name"] == "plage.jpg" and b["total"] == 2 and b["placed"] == 1
            assert (await c.get("/geo/souvenirs?bbox=1,2", headers=H("tout"))).status == 400
            r = await c.get("/geo/souvenirs/thumb?id=11&s=99999", headers=H("tout"))
            assert r.status == 200 and await r.read() == b"\xff\xd8JPEG"
            assert r.headers["Content-Type"] == "image/jpeg" and r.headers["Cache-Control"] == "private, max-age=86400"
            assert net.calls[-1][2]["params"] == {"fileId": "11", "x": "1600", "y": "1600", "a": "1"}
            n = len(net.calls)
            assert (await c.get("/geo/souvenirs/thumb?id=12", headers=H("tout"))).status == 404  # pas placée : pas de vignette
            assert (await c.get("/geo/souvenirs/thumb?id=999", headers=H("tout"))).status == 404
            assert len(net.calls) == n  # aucune demande pour une photo inconnue
        finally:
            await c.close()
    run(go())


def test_thumb_only_relays_images_within_the_cap(data_dir, monkeypatch):
    from igor_geo.areas import photos
    g = _geo(data_dir, **NC)
    install(g, _nextcloud)
    run(photos.souvenirs_round(g, photos.nc_settings(g)))
    answers = {"r": FakeResponse(200, "<script>alert(1)</script>", {"Content-Type": "text/html"})}
    install(g, lambda m, u, kw: answers["r"])

    async def go():
        c = await client_for(g)
        try:
            assert (await c.get("/geo/souvenirs/thumb?id=11", headers=H("tout"))).status == 502
            monkeypatch.setattr(photos, "THUMB_CAP", 10)
            answers["r"] = FakeResponse(200, b"\xff" * 100, {"Content-Type": "image/jpeg"})
            assert (await c.get("/geo/souvenirs/thumb?id=11", headers=H("tout"))).status == 502
            answers["r"] = FakeResponse(302, b"", {"Location": "https://ailleurs.exemple/"})
            assert (await c.get("/geo/souvenirs/thumb?id=11", headers=H("tout"))).status == 502
        finally:
            await c.close()
    run(go())


def test_search_failure_is_said(data_dir):
    from igor_geo.areas import photos
    g = _geo(data_dir, **NC)
    install(g, lambda m, u, kw: FakeResponse(401, "non autorisé"))
    run(photos.souvenirs_round(g, photos.nc_settings(g)))
    d = g.diag_all()["nextcloud"]
    assert d["ok"] is False and "401" in d["detail"] and "MOTDEPASSE" not in d["detail"]

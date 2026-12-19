"""La carte d'un trajet (notification de fin de trajet) : Mapbox Static Images, jeton côté serveur."""
from __future__ import annotations

from conftest import H, client_for, run
from fakenet import FakeHttp

URL = "/geo/trace.png"
PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 100
PTS = [[45.75 + i / 1000, 4.85 + i / 1000] for i in range(50)]


def _geo(data_dir, http, env):
    from igor_geo.core import Geo
    g = Geo(data_dir, env=env)
    g.http = http
    return g


def test_png_from_mapbox_with_the_trace(data_dir):
    http = FakeHttp([("api.mapbox.com/styles/v1", (200, PNG))])

    async def go():
        c = await client_for(_geo(data_dir, http, {"mapbox_token": "sk.SECRET"}))
        try:
            assert (await c.post(URL, json={"points": PTS}, headers=H("carte"))).status == 403  # niveau « tout »
            r = await c.post(URL, json={"points": PTS}, headers=H("tout"))
            assert r.status == 200 and r.headers["Content-Type"] == "image/png"
            assert await r.read() == PNG
            url = http.asked("api.mapbox.com")[0][1]
            assert "/static/path-" in url and "/auto/" in url and "sk.SECRET" not in url  # le jeton part en paramètre
            assert http.asked("api.mapbox.com")[0][2]["access_token"] == "sk.SECRET"
            assert "no-store" in r.headers.get("Cache-Control", "")
        finally:
            await c.close()
    run(go())


def test_refusals(data_dir):
    http = FakeHttp([("api.mapbox.com", (200, b"not a png"))])

    async def go():
        c = await client_for(_geo(data_dir, http, {"mapbox_token": "sk.SECRET"}))
        try:
            for body in ({"points": PTS[:1]}, {"points": [[95, 2], [45, 2]]}, {"points": "x"}, {"points": PTS, "x": 1}):
                r = await c.post(URL, json=body, headers=H("tout"))
                assert r.status == 400, body
            r = await c.post(URL, json={"points": PTS}, headers=H("tout"))
            assert r.status == 502  # pas une image
        finally:
            await c.close()
    run(go())
    async def go2():
        c = await client_for(_geo(data_dir, FakeHttp(), {"mapbox_token": "", "mapbox_public_token": ""}))
        try:
            r = await c.post(URL, json={"points": PTS}, headers=H("tout"))
            assert r.status == 503 and (await r.json())["error"] == "pas de jeton Mapbox"
        finally:
            await c.close()
    run(go2())

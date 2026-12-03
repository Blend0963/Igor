"""Le socle : clés, options, garde d'entrée, niveaux, services, plafond HERE, diagnostic."""
from __future__ import annotations

import json

import voluptuous as vol

from conftest import H, SECRET, client_for, run


def test_keys_and_options_are_read(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    assert g.opt("traffic_key") == "TT"
    assert g.opt("missing") == ""
    assert g.home == (48.99, 2.26)
    assert g.shared_secret == SECRET
    # les clés ne se montrent jamais : le diagnostic dit seulement si elles sont là
    d = g.keys_present()
    assert d["traffic_key"] is True and d["here_key"] is False
    assert "TT" not in json.dumps(d)


def test_short_or_missing_shared_secret_refuses_to_start(tmp_path):
    from igor_geo.core import Geo, GeoConfigError
    (tmp_path / "geo.env").write_text("shared_secret=court\n", encoding="utf-8")
    try:
        Geo(tmp_path)
    except GeoConfigError:
        return
    raise AssertionError("un secret trop court doit être refusé")


def test_env_file_ignores_comments_and_keeps_equal_signs(tmp_path):
    from igor_geo.core import read_env
    p = tmp_path / "e"
    p.write_text("# commentaire\n\nA=1\nB = x=y \nmauvaise ligne\n", encoding="utf-8")
    assert read_env(p) == {"A": "1", "B": "x=y"}


def test_guard_refuses_without_the_shared_secret(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.get("/geo/health")
            assert r.status == 404  # sans le secret, rien n'existe
            r = await c.get("/geo/health", headers=H(secret="x" * 40))
            assert r.status == 404
            r = await c.get("/geo/health", headers=H())
            assert r.status == 200 and (await r.json())["ok"] is True
        finally:
            await c.close()
    run(go())


def test_levels(data_dir):
    from igor_geo import registry
    from igor_geo.core import Geo
    from aiohttp import web

    reg = registry.Registry()

    @reg.route("GET", "/geo/essai/carte", level="carte")
    async def a(geo, request):
        return web.json_response({"a": 1})

    @reg.route("GET", "/geo/essai/tout", level="tout")
    async def b(geo, request):
        return web.json_response({"b": 1})

    @reg.route("POST", "/geo/essai/site", level="site")
    async def c_(geo, request):
        return web.json_response({"c": 1})

    async def go():
        c = await client_for(Geo(data_dir), registry=reg)
        try:
            assert (await c.get("/geo/essai/carte", headers=H("carte"))).status == 200
            assert (await c.get("/geo/essai/tout", headers=H("carte"))).status == 403
            assert (await c.get("/geo/essai/tout", headers=H("tout"))).status == 200
            assert (await c.post("/geo/essai/site", headers=H("tout"))).status == 403
            assert (await c.post("/geo/essai/site", headers=H("site"))).status == 200
            assert (await c.get("/geo/essai/carte", headers=H("n'importe"))).status == 403
        finally:
            await c.close()
    run(go())


def test_calls_validate_and_answer(data_dir):
    from igor_geo import registry
    from igor_geo.core import Geo

    reg = registry.Registry()

    @reg.call("double", vol.Schema({vol.Required("n"): vol.All(vol.Coerce(int), vol.Range(min=0, max=100))}), level="carte")
    async def double(geo, data):
        return {"n": data["n"] * 2}

    @reg.call("boum", vol.Schema({}), level="carte")
    async def boum(geo, data):
        raise RuntimeError("détail interne à ne pas montrer")

    async def go():
        c = await client_for(Geo(data_dir), registry=reg)
        try:
            r = await c.post("/geo/call/double", json={"n": 4}, headers=H("carte"))
            assert r.status == 200 and await r.json() == {"n": 8}
            r = await c.post("/geo/call/double", json={"n": 400}, headers=H("carte"))
            assert r.status == 400
            r = await c.post("/geo/call/double", data="pas du json", headers=H("carte"))
            assert r.status == 400
            r = await c.post("/geo/call/inconnu", json={}, headers=H("carte"))
            assert r.status == 404
            r = await c.post("/geo/call/boum", json={}, headers=H("carte"))
            assert r.status == 502 and "interne" not in await r.text()
        finally:
            await c.close()
    run(go())


def test_body_too_large_is_refused(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.post("/geo/call/rien", data=b"x" * (3 * 1024 * 1024), headers=H())
            assert r.status == 413
        finally:
            await c.close()
    run(go())


def test_here_daily_cap(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    assert g.here_take("route") and g.here_take("route")
    assert not g.here_take("route")  # here_daily = 2
    assert g.here_count()["n"] == 2


def test_diag_counts_and_cuts(data_dir):
    from igor_geo.core import Geo
    g = Geo(data_dir)
    g.diag("tomtom", True)
    g.diag("tomtom", False, "x" * 500)
    d = g.diag_all()["tomtom"]
    assert d["calls"] == 2 and d["fails"] == 1 and len(d["detail"]) == 240


def test_mapbox_gives_only_the_public_token(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.get("/geo/mapbox", headers=H("carte"))
            body = await r.json()
            assert body["token"] == "pk.public"
            assert "sk.secret" not in json.dumps(body)
        finally:
            await c.close()
    run(go())


def test_mapbox_answers_as_home_assistant_did(data_dir, tmp_path_factory):
    """La carte exige « ok » (comme /api/nives/mapbox) : sans lui, Mapbox était toujours refusé sur le site."""
    from igor_geo.core import Geo

    bare = tmp_path_factory.mktemp("sans-jeton")
    (bare / "geo.env").write_text(f"shared_secret={SECRET}\n", encoding="utf-8")

    async def go():
        c = await client_for(Geo(data_dir))
        c2 = await client_for(Geo(bare))
        try:
            body = await (await c.get("/geo/mapbox", headers=H("carte"))).json()
            assert body == {"ok": True, "token": "pk.public", "style": "mapbox://styles/mapbox/standard"}
            body = await (await c2.get("/geo/mapbox", headers=H("carte"))).json()
            assert body["ok"] is False and body["token"] == ""
        finally:
            await c.close()
            await c2.close()
    run(go())


def test_public_token_must_be_public(tmp_path):
    from igor_geo.core import Geo
    (tmp_path / "geo.env").write_text(f"shared_secret={SECRET}\nmapbox_public_token=sk.oups\n", encoding="utf-8")
    g = Geo(tmp_path)
    assert g.mapbox_public_token() == ""  # un jeton secret n'est jamais donné, même mal rangé


def test_a_guest_has_an_hourly_budget_for_paid_services(data_dir):
    """Relecture de sécurité : un rôle « carte » ne peut pas épuiser les quotas de la maison."""
    from igor_geo import app as A
    from igor_geo.core import Geo

    async def go():
        g = Geo(data_dir)
        c = await client_for(g)
        old = A.GUEST_BUDGET
        A.GUEST_BUDGET = 3
        try:
            for _ in range(3):
                assert (await c.post("/geo/call/inconnu", json={}, headers=H("carte", who="user:invite|invite"))).status == 404
            r = await c.post("/geo/call/inconnu", json={}, headers=H("carte", who="user:invite|invite"))
            assert r.status == 429 and "heure" in (await r.json())["error"]
            # un autre invité, le niveau « tout » et les tuiles ne sont pas comptés
            assert (await c.post("/geo/call/inconnu", json={}, headers=H("carte", who="user:autre|invite"))).status == 404
            assert (await c.post("/geo/call/inconnu", json={}, headers=H("tout", who="user:invite|invite"))).status == 404
            assert (await c.get("/geo/health", headers=H("carte", who="user:invite|invite"))).status == 200
        finally:
            A.GUEST_BUDGET = old
            await c.close()
    run(go())

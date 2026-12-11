"""Les clés des services (Réglages d'Igor) : niveau « site » seulement, écrites jamais relues,
geo.env réécrit sans toucher aux autres lignes, relu à chaud, aucune valeur dans une réponse ni le journal."""
from __future__ import annotations

import json
import logging
import os
import stat

from conftest import H, SECRET, client_for, run

URL = "/geo/internal/keys"


def _geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)


def test_only_the_site_level_reaches_the_keys(data_dir):
    async def go():
        c = await client_for(_geo(data_dir))
        try:
            for level in ("carte", "tout"):
                assert (await c.get(URL, headers=H(level))).status == 403
                assert (await c.post(URL, json={"name": "here_key", "value": "x"}, headers=H(level))).status == 403
            assert (await c.get(URL, headers={"X-Igor-Geo-Level": "site"})).status == 404  # sans le secret, rien n'existe
            assert (await c.get(URL, headers=H("site"))).status == 200
        finally:
            await c.close()
    run(go())


def test_list_says_set_or_not_never_a_value(data_dir):
    async def go():
        c = await client_for(_geo(data_dir))
        try:
            r = await c.get(URL, headers=H("site"))
            body = await r.json()
            text = json.dumps(body)
            for secret in ("TT", "pk.public", "sk.secret", SECRET):
                assert secret not in text
            assert body["ok"] is True
            names = [k["name"] for k in body["keys"]]
            assert names[:4] == ["mapbox_public_token", "mapbox_token", "traffic_key", "here_key"]
            assert len(names) == 12 and "tavily_key" not in names  # Tavily retirée en 0.69
            by = {k["name"]: k for k in body["keys"]}
            assert by["traffic_key"]["set"] is True and by["here_key"]["set"] is False
            assert by["traffic_key"]["label"].startswith("TomTom")
            assert {k["group"] for k in body["keys"]} == {"Carte", "Lieux", "Transports", "Météo", "Souvenirs"}
            assert all(set(k) == {"name", "label", "group", "set"} for k in body["keys"])
        finally:
            await c.close()
    run(go())


def test_replace_and_clear_keep_the_other_lines_and_reload_at_once(data_dir, caplog):
    env = data_dir / "geo.env"
    env.write_text(f"# commentaire gardé\nshared_secret={SECRET}\ntraffic_key=TT\nmapbox_public_token=pk.public\nmapbox_token=sk.secret\n", encoding="utf-8")
    os.chmod(env, 0o644)
    geo = _geo(data_dir)

    async def go():
        c = await client_for(geo)
        try:
            with caplog.at_level(logging.INFO, logger="igor_geo"):
                r = await c.post(URL, json={"name": "here_key", "value": "  NOUVELLE-CLE-HERE  "}, headers=H("site", who="user:camille|proprietaire"))
                assert r.status == 200
                body = await r.json()
                assert body == {"ok": True, "name": "here_key", "set": True}
                assert geo.opt("here_key") == "NOUVELLE-CLE-HERE"  # relue à chaud, sans redémarrer
                r = await c.post(URL, json={"name": "traffic_key", "value": "TT2"}, headers=H("site"))
                assert (await r.json())["set"] is True and geo.opt("traffic_key") == "TT2"
                r = await c.post(URL, json={"name": "mapbox_token", "value": None}, headers=H("site"))
                assert await r.json() == {"ok": True, "name": "mapbox_token", "set": False}
                r = await c.post(URL, json={"name": "mapbox_public_token", "value": ""}, headers=H("site"))
                assert (await r.json())["set"] is False and geo.mapbox_public_token() == ""
            lines = env.read_text(encoding="utf-8").splitlines()
            assert lines[0] == "# commentaire gardé" and lines[1] == f"shared_secret={SECRET}"
            assert "here_key=NOUVELLE-CLE-HERE" in lines and "traffic_key=TT2" in lines
            assert not any(l.startswith(("mapbox_token", "mapbox_public_token", "traffic_key=TT\n")) for l in lines)
            assert sum(l.startswith("traffic_key=") for l in lines) == 1
            assert stat.S_IMODE(os.stat(env).st_mode) == 0o600
            assert not [p for p in data_dir.iterdir() if p.name.startswith(".geo.env.")]  # pas de fichier temporaire laissé
            log = caplog.text
            assert "here_key remplacée" in log and "mapbox_token effacée" in log and "user:camille" in log
            for secret in ("NOUVELLE-CLE-HERE", "TT2", "sk.secret", "pk.public"):
                assert secret not in log
            assert geo.shared_secret == SECRET
        finally:
            await c.close()
    run(go())


def test_values_that_could_add_a_line_or_are_wrong_are_refused(data_dir):
    env = data_dir / "geo.env"
    before = env.read_text(encoding="utf-8")
    geo = _geo(data_dir)
    bad = [
        {"name": "here_key", "value": "a\nshared_secret=" + "x" * 40},
        {"name": "here_key", "value": "a\rb"},
        {"name": "here_key", "value": "a\x0bb"},
        {"name": "here_key", "value": "a\x85b"},
        {"name": "here_key", "value": "a b"},
        {"name": "here_key", "value": "a​b"},
        {"name": "here_key", "value": "a\x00b"},
        {"name": "here_key", "value": "x" * 513},
        {"name": "here_key", "value": 12},
        {"name": "here_key", "value": ["a"]},
        {"name": "shared_secret", "value": "y" * 40},
        {"name": "mapbox_style", "value": "mapbox://x"},
        {"name": "here_key"},
        {"name": "here_key", "value": "a", "autre": 1},
        {"name": "mapbox_public_token", "value": "sk.pas-public"},
        {"name": "nextcloud_url", "value": "http://nuage.example"},
        {"name": "nextcloud_url", "value": "https://"},
    ]

    async def go():
        c = await client_for(geo)
        try:
            for b in bad:
                r = await c.post(URL, json=b, headers=H("site"))
                assert r.status == 400, b
                body = await r.json()
                assert body["ok"] is False and isinstance(body["error"], str)
                if isinstance(b.get("value"), str) and len(b["value"]) >= 5 and b["value"] != "https://":
                    assert b["value"] not in json.dumps(body, ensure_ascii=False)
            r = await c.post(URL, data=b"pas du json", headers={**H("site"), "Content-Type": "application/json"})
            assert r.status == 400
            r = await c.post(URL, data=json.dumps({"name": "here_key", "value": "x" * 3000}), headers={**H("site"), "Content-Type": "application/json"})
            assert r.status == 413
            r = await c.post(URL, json={"name": "nextcloud_url", "value": "https://nuage.example/remote.php"}, headers=H("site"))
            assert (await r.json())["set"] is True
            r = await c.post(URL, json={"name": "here_key", "value": "x" * 512}, headers=H("site"))
            assert (await r.json())["set"] is True
        finally:
            await c.close()
    run(go())
    after = env.read_text(encoding="utf-8")
    assert after.startswith(before)  # rien d'autre n'a bougé
    assert after.count("shared_secret=") == 1

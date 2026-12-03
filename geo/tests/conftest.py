"""Essais d'igor-geo : un dossier de données neuf par essai, un secret partagé connu,
et le client de test d'aiohttp (sans greffon pytest : une petite boucle par essai)."""
from __future__ import annotations

import asyncio
import json
import pathlib
import sys

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
# Les modules purs de l'intégration (traffic.py, places.py…) : comme dans l'image, /opt/nives.
sys.path.insert(1, str(ROOT.parent / "nives/rootfs/opt/nives"))

SECRET = "s" * 40


@pytest.fixture
def data_dir(tmp_path):
    (tmp_path / "geo.env").write_text(f"shared_secret={SECRET}\ntraffic_key=TT\nmapbox_public_token=pk.public\nmapbox_token=sk.secret\n", encoding="utf-8")
    (tmp_path / "options.json").write_text(json.dumps({"home": {"lat": 48.99, "lon": 2.26}, "here_daily": 2}), encoding="utf-8")
    return tmp_path


def run(coro):
    return asyncio.run(coro)


async def client_for(geo, **extra):
    from aiohttp.test_utils import TestClient, TestServer
    from igor_geo.app import build_app

    app = build_app(geo, start_loops=False, **extra)
    c = TestClient(TestServer(app))
    await c.start_server()
    return c


def H(level="tout", who="device:abc|telephone", secret=SECRET):
    return {"X-Igor-Geo-Key": secret, "X-Igor-Geo-Level": level, "X-Igor-Geo-Who": who}

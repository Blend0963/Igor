"""L'essai des clés (écran « Les API d'Igor ») : niveau « site » seulement, un appel gratuit par clé réglée,
une réponse en mots fermés : jamais une clé, une adresse ni le texte d'un fournisseur."""
from __future__ import annotations

import asyncio
import json

from conftest import H, client_for, run
from fakenet import FakeHttp

URL = "/geo/internal/keys/test"
KEYS = {"traffic_key": "TT-SECRET-123", "here_key": "HE-SECRET-123", "mapbox_token": "sk.SECRET",
        "foursquare_key": "FSQ-SECRET", "meteofrance_key": "MF-SECRET", "sncf_key": "SNCF-SECRET"}


def _geo(data_dir, http, env):
    from igor_geo.core import Geo
    g = Geo(data_dir, env=env)
    g.http = http
    return g


def test_only_site_level(data_dir):
    async def go():
        c = await client_for(_geo(data_dir, FakeHttp(), {}))
        try:
            for level in ("carte", "tout"):
                assert (await c.get(URL, headers=H(level))).status == 403
        finally:
            await c.close()
    run(go())


def test_each_key_tried_and_said_in_closed_words(data_dir):
    http = FakeHttp([
        ("api.tomtom.com", (200, {"addresses": []})),
        ("hereapi.com", (401, {"error": "Unauthorized HE-SECRET-123 bad"})),
        ("api.mapbox.com", (200, {"version": 8})),
        ("foursquare.com", (429, {"message": "quota"})),
        ("meteofrance.fr", asyncio.TimeoutError()),
    ])

    async def go():
        c = await client_for(_geo(data_dir, http, KEYS))
        try:
            r = await c.get(URL, headers=H("site"))
            b = await r.json()
            text = json.dumps(b)
            assert r.status == 200 and b["ok"] is True
            a = b["apis"]
            assert a["tomtom"]["present"] and a["tomtom"]["ok"] and a["tomtom"]["detail"] == "OK"
            assert a["here"]["ok"] is False and a["here"]["detail"] == "clé refusée (401)"
            assert a["mapbox"]["ok"] is True
            assert a["foursquare"]["detail"] == "quota dépassé (429)"
            assert a["meteofrance"]["detail"] == "délai dépassé"
            assert a["sncf"]["detail"] == "injoignable"  # pas de règle : pas de réseau
            assert a["prim"] == {"present": False, "ok": None, "ms": None, "detail": "absente"}
            assert a["nextcloud"]["present"] is False
            for secret in KEYS.values():
                assert secret not in text
            assert "http" not in text and "Unauthorized" not in text
            assert isinstance(a["tomtom"]["ms"], int)
        finally:
            await c.close()
    run(go())

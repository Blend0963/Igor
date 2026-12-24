"""Le relief de la page Sport du mur (croquis 193 et 194) : un carreau d'altitudes public (« terrarium »), demandé par son
seul numéro, décodé ici et gardé. Sans réseau ; carreaux inventés."""
from __future__ import annotations

import asyncio
import base64
import struct
import zlib

import pytest

from conftest import H, client_for, run
from fake_net import FakeResponse, install
from igor_geo import relief as RL
from igor_geo.areas import relief as A

C = 256


def _morceau(t: bytes, d: bytes) -> bytes:
    return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))


def png(alt, filtres=(0,), cote=C, couleur=2, bits=8, entrelace=0) -> bytes:
    """Un PNG « terrarium » dont le point (i, j) est à alt(i, j) mètres, chaque ligne avec son filtre."""
    bpp = 4 if couleur == 6 else 3
    brut, avant = b"", bytes(cote * bpp)
    for j in range(cote):
        l = bytearray()
        for i in range(cote):
            v = round((alt(i, j) + 32768) * 256)
            l += bytes([v >> 16 & 255, v >> 8 & 255, v & 255] + ([255] if bpp == 4 else []))
        f = filtres[j % len(filtres)]
        out = bytearray()
        for k, x in enumerate(l):
            a = l[k - bpp] if k >= bpp else 0
            b, c = avant[k], avant[k - bpp] if k >= bpp else 0
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            paeth = a if pa <= pb and pa <= pc else b if pb <= pc else c
            out.append((x - (0, a, b, (a + b) // 2, paeth)[f]) & 255)
        brut += bytes([f]) + bytes(out)
        avant = bytes(l)
    ihdr = struct.pack(">IIBBBBB", cote, cote, bits, couleur, 0, 0, entrelace)
    return b"\x89PNG\r\n\x1a\n" + _morceau(b"IHDR", ihdr) + _morceau(b"IDAT", zlib.compress(brut)) + _morceau(b"IEND", b"")


def pente(i, j):
    return 300 + i * 2 - j


def lire(data: bytes) -> list[int]:
    return list(struct.unpack(f"<{C * C}h", data))


@pytest.mark.parametrize("couleur", [2, 6])
def test_decode_tous_les_filtres(couleur):
    v = lire(RL.decoder(png(pente, (0, 1, 2, 3, 4), couleur=couleur)))
    assert v[0] == 300 and v[255] == 810 and v[-1] == 300 + 510 - 255
    assert all(v[j * C + i] == pente(i, j) for j in range(0, C, 17) for i in range(0, C, 13))


def test_ce_qui_n_est_pas_un_carreau_est_refuse():
    bon = png(pente)
    mauvais = [b"", b"<html>", bon[:200], png(pente, cote=16), png(pente, entrelace=1), png(pente, bits=16),
               bon[:60] + b"\0\0\0\0" + bon[64:]]
    bombe = struct.pack(">IIBBBBB", C, C, 8, 2, 0, 0, 0)
    mauvais.append(b"\x89PNG\r\n\x1a\n" + _morceau(b"IHDR", bombe) + _morceau(b"IDAT", zlib.compress(bytes(30_000_000))) + _morceau(b"IEND", b""))
    for m in mauvais:
        with pytest.raises(ValueError):
            RL.decoder(m)


async def _get(c, t, level="site"):
    r = await c.get(f"/geo/relief?t={t}", headers=H(level, "site:montre"))
    return r.status, (await r.json() if r.content_type == "application/json" else None)


def test_un_carreau_est_demande_une_fois_puis_garde(geo):
    net = install(geo, lambda m, u, kw: FakeResponse(200, png(pente)))

    async def go():
        c = await client_for(geo)
        try:
            deux = await asyncio.gather(_get(c, "12/2126/1459"), _get(c, "12/2126/1459"))
            encore = await _get(c, "12/2126/1459")
        finally:
            await c.close()
        return *deux, encore
    a, b, e = run(go())
    assert a == b == e and a[0] == 200 and a[1]["ok"] is True
    assert lire(base64.b64decode(a[1]["alt"]))[1] == 302
    # Rien d'autre que le numéro du carreau ne sort : ni paramètre, ni en-tête du site.
    assert [(m, u) for m, u, _ in net.calls] == [("GET", "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/2126/1459.png")]
    assert not net.calls[0][2].get("params") and "headers" not in net.calls[0][2]
    assert geo.diag_all()["relief"]["ok"] is True


def test_niveau_et_numero(geo):
    net = install(geo, lambda m, u, kw: FakeResponse(200, png(pente)))

    async def go():
        c = await client_for(geo)
        try:
            return [(await _get(c, t))[0] for t in ("", "a/b/c", "14/0/0", "3/1/1", "12/4096/1", "12/-1/1", "12/1", "12/1/1/1")], [(await _get(c, "12/1/1", n))[0] for n in ("", "carte", "tout", "site")]
        finally:
            await c.close()
    mauvais, niveaux = run(go())
    assert mauvais == [400] * 8 and niveaux[0] in (401, 403) and niveaux[1:] == [200, 200, 200] and len(net.calls) == 1


@pytest.mark.parametrize("rep", [lambda: FakeResponse(503, b""), lambda: FakeResponse(200, b"<html>"), lambda: FakeResponse(200, b"x" * (A.PNG_MAX + 1)), "panne"])
def test_en_panne_rien_n_est_garde(geo, rep):
    import aiohttp
    etat = {"casse": True}

    def answer(m, u, kw):
        if not etat["casse"]:
            return FakeResponse(200, png(pente))
        if rep == "panne":
            raise aiohttp.ClientError("coupé")
        return rep()
    install(geo, answer)

    async def go():
        c = await client_for(geo)
        try:
            mal = await _get(c, "12/5/5")
            etat["casse"] = False
            return mal, await _get(c, "12/5/5")
        finally:
            await c.close()
    mal, bien = run(go())
    assert mal == (502, {"ok": False, "error": "relief injoignable"}) and bien[0] == 200
    assert "12/5/5" not in str(geo.diag_all()["relief"])


def test_la_garde_est_bornee(geo, monkeypatch):
    monkeypatch.setattr(A, "CARREAUX_MAX", 3)
    net = install(geo, lambda m, u, kw: FakeResponse(200, png(lambda i, j: 0)))

    async def go():
        c = await client_for(geo)
        try:
            for x in (1, 2, 3, 4, 4, 1):
                assert (await _get(c, f"12/{x}/1"))[0] == 200
        finally:
            await c.close()
    run(go())
    assert [u.split("/")[-2] for _, u, _ in net.calls] == ["1", "2", "3", "4", "1"]


@pytest.fixture
def geo(data_dir):
    from igor_geo.core import Geo
    return Geo(data_dir)

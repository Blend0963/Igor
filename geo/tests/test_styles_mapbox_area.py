"""Les routes du style (thèmes Lagune et Ardoise) et de leurs polices : le style rendu,
les valeurs par défaut, le remplacement des piles de polices, les glyphes, les refus."""
from __future__ import annotations

from conftest import client_for, run
from test_fonds import HB


def _geo(data_dir):
    from igor_geo.core import Geo

    return Geo(data_dir)


def _avec(data_dir, scenario):
    async def go():
        c = await client_for(_geo(data_dir))
        try:
            await scenario(c)
        finally:
            await c.close()

    run(go())


def test_style_lagune(data_dir):
    async def s(c):
        r = await c.get("/geo/styles/lagune.json?t=jour&p=barlow&b3=0", headers=HB())
        assert r.status == 200
        assert r.headers["Cache-Control"] == "max-age=3600"
        texte = await r.text()
        j = await r.json(content_type=None)
        assert j["glyphs"].endswith("/styles/fonts/barlow/{fontstack}/{range}.pbf")
        assert "igor-batiments-3d" not in texte
        assert "access_token" not in texte and "pk." not in texte and "sk." not in texte

    _avec(data_dir, s)


def test_style_avec_batiments_3d_par_defaut(data_dir):
    async def s(c):
        texte = await (await c.get("/geo/styles/ardoise.json", headers=HB())).text()
        assert "igor-batiments-3d" in texte

    _avec(data_dir, s)


def test_style_origine(data_dir):
    async def s(c):
        j = await (await c.get("/geo/styles/lagune.json?o=https://igor.example", headers=HB(base="/site/geo/"))).json()
        assert j["glyphs"].startswith("https://igor.example/site/geo/styles/fonts/oswald/")
        j = await (await c.get("/geo/styles/lagune.json?o=javascript:x", headers=HB(base="/site/geo/"))).json()
        assert j["glyphs"].startswith("/site/geo/styles/fonts/")

    _avec(data_dir, s)


def test_style_inconnu_404(data_dir):
    async def s(c):
        assert (await c.get("/geo/styles/autre.json", headers=HB())).status == 404

    _avec(data_dir, s)


def test_valeurs_par_defaut(data_dir):
    async def s(c):
        defaut = await (await c.get("/geo/styles/lagune.json", headers=HB())).json()
        assert await (await c.get("/geo/styles/lagune.json?t=zzz&p=zzz", headers=HB())).json() == defaut
        nuit_oswald = await (await c.get("/geo/styles/lagune.json?t=nuit&p=oswald&b3=1", headers=HB())).json()
        assert defaut == nuit_oswald
        assert defaut != await (await c.get("/geo/styles/lagune.json?t=jour", headers=HB())).json()

    _avec(data_dir, s)


def test_pile_inconnue_remplacee():
    from igor_geo.areas.styles_mapbox import remplacement

    assert remplacement("DIN Pro Bold,Arial Unicode MS Bold", "oswald") == "Oswald SemiBold"
    assert remplacement("Noto Sans Regular", "barlow") == "Barlow Condensed Medium"
    assert remplacement("Noto Sans Italic", "oswald") == "Crimson Pro Medium Italic"
    assert remplacement("Noto Sans Medium", "oswald") == "Oswald Medium"
    assert remplacement("Oswald Medium,DIN Pro Bold", "barlow") == "Oswald Medium"
    assert remplacement("Oswald Regular", "barlow") == "Oswald Regular"


def test_glyphe_servi(data_dir):
    async def s(c):
        r = await c.get("/geo/styles/fonts/oswald/DIN%20Pro%20Bold,Arial%20Unicode%20MS%20Bold/0-255.pbf", headers=HB())
        assert r.status == 200
        assert r.headers["Cache-Control"] == "max-age=604800"
        assert r.headers["Content-Type"] == "application/x-protobuf"
        assert len(await r.read()) > 1000

    _avec(data_dir, s)


def test_plage_absente_corps_vide(data_dir):
    async def s(c):
        r = await c.get("/geo/styles/fonts/oswald/Oswald%20Regular/60000-60255.pbf", headers=HB())
        assert r.status == 200 and await r.read() == b""

    _avec(data_dir, s)


def test_chemin_hostile(data_dir):
    async def s(c):
        for u in ["/geo/styles/fonts/oswald/..%2F..%2Fapp.py/0-255.pbf",
                  "/geo/styles/fonts/oswald/" + "A" * 300 + "/0-255.pbf",
                  "/geo/styles/fonts/oswald/Oswald%20Regular/abc.pbf",
                  "/geo/styles/fonts/oswald/Oswald%20Regular/0-255-1.pbf",
                  "/geo/styles/fonts/zzz/Oswald%20Regular/0-255.pbf"]:
            r = await c.get(u, headers=HB())
            assert r.status in (400, 404) or await r.read() == b"", u
            assert r.status != 500, u

    _avec(data_dir, s)


def test_saut_de_ligne_final_refuse(data_dir):
    """Un saut de ligne en fin de plage ou de pile (`%0A`) : refusé (400), pas lu comme un nom."""
    async def s(c):
        for u in ["/geo/styles/fonts/oswald/Oswald%20Regular/0-255%0A.pbf",
                  "/geo/styles/fonts/oswald/Oswald%20Regular%0A/0-255.pbf"]:
            r = await c.get(u, headers=HB())
            assert r.status == 400, u

    _avec(data_dir, s)


def test_niveau_carte_suffit_niveau_none_refuse(data_dir):
    async def s(c):
        assert (await c.get("/geo/styles/lagune.json", headers=HB("carte"))).status == 200
        assert (await c.get("/geo/styles/lagune.json", headers=HB("none"))).status in (401, 403, 404)
        assert (await c.get("/geo/styles/lagune.json")).status in (401, 403, 404)

    _avec(data_dir, s)


def test_faces_connues_seulement():
    from igor_geo.areas import styles_mapbox as SM
    from igor_geo import themes_mapbox as TM

    connues = {n for p in TM.POLICES.values() for n in p.values()}
    assert SM._faces() <= connues
    assert "LICENCES" not in SM._faces()
    # Un dossier nommé LICENCES ne se sert jamais comme une face : remplacement.
    assert SM.remplacement("LICENCES", "oswald") == "Oswald Regular"


def test_lecture_transitoire_503_sans_cache(data_dir, monkeypatch):
    from igor_geo.areas import styles_mapbox as SM

    def panne(fichier):
        raise PermissionError("disque occupé")

    monkeypatch.setattr(SM.Path, "read_bytes", lambda self: panne(self))

    async def s(c):
        r = await c.get("/geo/styles/fonts/oswald/Oswald%20Regular/0-255.pbf", headers=HB())
        assert r.status == 503
        assert r.headers["Cache-Control"] == "no-store"

    _avec(data_dir, s)

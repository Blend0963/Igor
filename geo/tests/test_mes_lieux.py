"""Les lieux gardés (« Garder », « Mes lieux ») : un petit magasin par personne,
partagé entre le site et le téléphone de la même personne."""
from __future__ import annotations

import json

from conftest import H, client_for, run

SITE = "user:corentin|proprietaire"
PHONE = "device:tel1|telephone"


def P(name="Le Petit Zinc", lat=48.8534, lon=2.3488, **extra):
    return {"name": name, "lat": lat, "lon": lon, **extra}


def test_keep_list_and_drop(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.get("/geo/saved", headers=H(who=SITE))
            assert r.status == 200
            j = await r.json()
            assert j == {"ok": True, "of": "personne", "home": None, "work": None, "places": [], "max": 200}
            r = await c.post("/geo/saved", json=P(address="12 rue Voltaire", kind="restaurant"), headers=H(who=SITE))
            assert r.status == 200
            j = await r.json()
            assert j["ok"] is True and len(j["places"]) == 1
            p = j["place"]
            assert p["name"] == "Le Petit Zinc" and p["lat"] == 48.8534 and p["lon"] == 2.3488
            assert p["address"] == "12 rue Voltaire" and p["kind"] == "restaurant"
            assert isinstance(p["id"], str) and len(p["id"]) == 12 and isinstance(p["at"], int)
            # Le même lieu gardé deux fois ne fait pas deux lignes.
            j = await (await c.post("/geo/saved", json=P(lat=48.85341), headers=H(who=SITE))).json()
            assert len(j["places"]) == 1 and j["place"]["id"] == p["id"]
            # Un autre lieu passe devant (le plus récent d'abord).
            j = await (await c.post("/geo/saved", json=P("Gare de Lyon", 48.8443, 2.3744), headers=H(who=SITE))).json()
            assert [x["name"] for x in j["places"]] == ["Gare de Lyon", "Le Petit Zinc"]
            r = await c.delete(f"/geo/saved/{p['id']}", headers=H(who=SITE))
            assert r.status == 200
            j = await r.json()
            assert j["removed"] is True and [x["name"] for x in j["places"]] == ["Gare de Lyon"]
            # Retirer ce qui n'est plus là : rien de cassé.
            j = await (await c.delete(f"/geo/saved/{p['id']}", headers=H(who=SITE))).json()
            assert j["ok"] is True and j["removed"] is False
        finally:
            await c.close()
    run(go())


def test_home_and_work_are_named_places(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            j = await (await c.post("/geo/saved", json=P("Maison", 48.99, 2.26, slot="home"), headers=H(who=SITE))).json()
            assert j["home"]["name"] == "Maison" and j["home"]["lat"] == 48.99 and j["places"] == []
            j = await (await c.post("/geo/saved", json=P("Bureau", 48.89, 2.24, slot="work"), headers=H(who=SITE))).json()
            assert j["work"]["name"] == "Bureau" and j["home"]["name"] == "Maison"
            # Remplacé, pas ajouté.
            j = await (await c.post("/geo/saved", json=P("Nouveau bureau", 48.88, 2.25, slot="work"), headers=H(who=SITE))).json()
            assert j["work"]["name"] == "Nouveau bureau" and j["places"] == []
            j = await (await c.delete("/geo/saved/work", headers=H(who=SITE))).json()
            assert j["removed"] is True and j["work"] is None and j["home"]["name"] == "Maison"
            assert (await c.post("/geo/saved", json=P(slot="garage"), headers=H(who=SITE))).status == 400
        finally:
            await c.close()
    run(go())


def test_shared_by_the_person_site_and_phone(data_dir):
    """Le téléphone appairé de Corentin (le site dit son propriétaire) voit ce que Corentin a gardé sur le site."""
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            await c.post("/geo/saved", json=P(), headers=H(who=SITE))
            phone = {**H(who=PHONE), "X-Igor-Geo-Owner": "corentin"}
            j = await (await c.get("/geo/saved", headers=phone)).json()
            assert j["of"] == "personne" and [x["name"] for x in j["places"]] == ["Le Petit Zinc"]
            await c.post("/geo/saved", json=P("Boulangerie", 48.85, 2.35), headers=phone)
            j = await (await c.get("/geo/saved", headers=H(who=SITE))).json()
            assert [x["name"] for x in j["places"]] == ["Boulangerie", "Le Petit Zinc"]
            # Un appareil sans propriétaire connu a sa propre liste ; une autre personne aussi.
            j = await (await c.get("/geo/saved", headers=H(who="device:kiosque|mur"))).json()
            assert j["of"] == "appareil" and j["places"] == []
            j = await (await c.get("/geo/saved", headers=H(who="user:alice|famille"))).json()
            assert j["places"] == []
            # Un propriétaire mal écrit ne vaut rien : l'appareil seul.
            j = await (await c.get("/geo/saved", headers={**H(who=PHONE), "X-Igor-Geo-Owner": "a b/../x"})).json()
            assert j["of"] == "appareil" and j["places"] == []
        finally:
            await c.close()
    run(go())


def test_bounds_and_refusals(data_dir):
    from igor_geo.core import Geo

    async def go():
        geo = Geo(data_dir)
        c = await client_for(geo)
        try:
            bad = [P(name=""), P(name="x" * 81), P(name="a\nb"), P(lat=91), P(lon=-181), P(lat=True), P(lat="48.8"),
                   {"name": "x", "lat": None, "lon": 2}, P(address="y" * 161), P(kind="k" * 41), ["liste"]]
            for b in bad:
                r = await c.post("/geo/saved", json=b, headers=H(who=SITE))
                assert r.status == 400, b
            assert (await c.post("/geo/saved", data=b"{pas du json", headers=H(who=SITE))).status == 400
            assert (await c.post("/geo/saved", data=b'{"name": "x", "lat": NaN, "lon": 2}', headers=H(who=SITE))).status == 400
            assert (await c.post("/geo/saved", data=json.dumps(P(address="z" * 5000)).encode(), headers=H(who=SITE))).status == 400
            # Niveau « carte » (un invité) : rien.
            assert (await c.get("/geo/saved", headers=H(level="carte", who=SITE))).status == 403
            assert (await c.post("/geo/saved", json=P(), headers=H(level="carte", who=SITE))).status == 403
            # Sans « qui » : refusé.
            assert (await c.get("/geo/saved", headers=H(who=""))).status == 400
            assert (await c.delete("/geo/saved/../../x", headers=H(who=SITE))).status in (400, 404)
            # 200 lieux au plus : le 201e est refusé, rien n'est perdu.
            for i in range(200):
                r = await c.post("/geo/saved", json=P(f"Lieu {i}", 45 + i * 0.01, 2.0), headers=H(who=SITE))
                assert r.status == 200
            r = await c.post("/geo/saved", json=P("Un de trop", 40.0, 2.0), headers=H(who=SITE))
            assert r.status == 409 and "200" in (await r.json())["error"]
            j = await (await c.get("/geo/saved", headers=H(who=SITE))).json()
            assert len(j["places"]) == 200
        finally:
            await c.close()
    run(go())


def test_survives_a_restart(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            await c.post("/geo/saved", json=P(slot="home", name="Maison"), headers=H(who=SITE))
            await c.post("/geo/saved", json=P(), headers=H(who=SITE))
        finally:
            await c.close()
        c = await client_for(Geo(data_dir))
        try:
            j = await (await c.get("/geo/saved", headers=H(who=SITE))).json()
            assert j["home"]["name"] == "Maison" and [x["name"] for x in j["places"]] == ["Le Petit Zinc"]
        finally:
            await c.close()
        assert (data_dir / "lieux_gardes.json").exists()
    run(go())

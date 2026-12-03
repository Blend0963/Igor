"""Les lieux gardés (« Garder », « Mes lieux ») : un petit magasin par personne,
partagé entre le site et le téléphone de la même personne."""
from __future__ import annotations

import base64
import json

from conftest import H, client_for, run

SITE = "user:corentin|proprietaire"
PHONE = "device:tel1|telephone"


def b64(name: str) -> str:
    """Le nom de la personne comme le site l'envoie : UTF-8 en base64url, sans « = »."""
    return base64.urlsafe_b64encode(name.encode("utf-8")).decode("ascii").rstrip("=")


def S(who=SITE, owner="corentin", **extra):
    """Le site, pour une personne connectée (il dit toujours qui elle est dans X-Igor-Geo-Owner)."""
    return {**H(who=who, **extra), "X-Igor-Geo-Owner": b64(owner)}


def P(name="Le Petit Zinc", lat=48.8534, lon=2.3488, **extra):
    return {"name": name, "lat": lat, "lon": lon, **extra}


def test_keep_list_and_drop(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.get("/geo/saved", headers=S())
            assert r.status == 200
            j = await r.json()
            assert j == {"ok": True, "of": "personne", "home": None, "work": None, "places": [], "max": 200}
            r = await c.post("/geo/saved", json=P(address="12 rue Voltaire", kind="restaurant"), headers=S())
            assert r.status == 200
            j = await r.json()
            assert j["ok"] is True and len(j["places"]) == 1
            p = j["place"]
            assert p["name"] == "Le Petit Zinc" and p["lat"] == 48.8534 and p["lon"] == 2.3488
            assert p["address"] == "12 rue Voltaire" and p["kind"] == "restaurant"
            assert isinstance(p["id"], str) and len(p["id"]) == 12 and isinstance(p["at"], int)
            # Le même lieu gardé deux fois ne fait pas deux lignes.
            j = await (await c.post("/geo/saved", json=P(lat=48.85341), headers=S())).json()
            assert len(j["places"]) == 1 and j["place"]["id"] == p["id"]
            # Un autre lieu passe devant (le plus récent d'abord).
            j = await (await c.post("/geo/saved", json=P("Gare de Lyon", 48.8443, 2.3744), headers=S())).json()
            assert [x["name"] for x in j["places"]] == ["Gare de Lyon", "Le Petit Zinc"]
            r = await c.delete(f"/geo/saved/{p['id']}", headers=S())
            assert r.status == 200
            j = await r.json()
            assert j["removed"] is True and [x["name"] for x in j["places"]] == ["Gare de Lyon"]
            # Retirer ce qui n'est plus là : rien de cassé.
            j = await (await c.delete(f"/geo/saved/{p['id']}", headers=S())).json()
            assert j["ok"] is True and j["removed"] is False
        finally:
            await c.close()
    run(go())


def test_home_and_work_are_named_places(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            j = await (await c.post("/geo/saved", json=P("Maison", 48.99, 2.26, slot="home"), headers=S())).json()
            assert j["home"]["name"] == "Maison" and j["home"]["lat"] == 48.99 and j["places"] == []
            j = await (await c.post("/geo/saved", json=P("Bureau", 48.89, 2.24, slot="work"), headers=S())).json()
            assert j["work"]["name"] == "Bureau" and j["home"]["name"] == "Maison"
            # Remplacé, pas ajouté.
            j = await (await c.post("/geo/saved", json=P("Nouveau bureau", 48.88, 2.25, slot="work"), headers=S())).json()
            assert j["work"]["name"] == "Nouveau bureau" and j["places"] == []
            j = await (await c.delete("/geo/saved/work", headers=S())).json()
            assert j["removed"] is True and j["work"] is None and j["home"]["name"] == "Maison"
            assert (await c.post("/geo/saved", json=P(slot="garage"), headers=S())).status == 400
        finally:
            await c.close()
    run(go())


def test_shared_by_the_person_site_and_phone(data_dir):
    """Le téléphone appairé de Corentin (le site dit son propriétaire) voit ce que Corentin a gardé sur le site."""
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            await c.post("/geo/saved", json=P(), headers=S())
            phone = {**H(who=PHONE), "X-Igor-Geo-Owner": b64("corentin")}
            j = await (await c.get("/geo/saved", headers=phone)).json()
            assert j["of"] == "personne" and [x["name"] for x in j["places"]] == ["Le Petit Zinc"]
            await c.post("/geo/saved", json=P("Boulangerie", 48.85, 2.35), headers=phone)
            j = await (await c.get("/geo/saved", headers=S())).json()
            assert [x["name"] for x in j["places"]] == ["Boulangerie", "Le Petit Zinc"]
            # Un appareil sans propriétaire connu a sa propre liste ; une autre personne aussi.
            j = await (await c.get("/geo/saved", headers=H(who="device:kiosque|mur"))).json()
            assert j["of"] == "appareil" and j["places"] == []
            j = await (await c.get("/geo/saved", headers=S("user:alice|famille", "alice"))).json()
            assert j["places"] == []
            # Un propriétaire mal écrit ne vaut rien : l'appareil seul.
            for bad in ["a b/../x", "corentin", b64("corentin") + "==", b64(" corentin"), b64("x" * 65), b64("zo\u200be"), "_w"]:
                j = await (await c.get("/geo/saved", headers={**H(who=PHONE), "X-Igor-Geo-Owner": bad})).json()
                assert j["of"] == "appareil" and j["places"] == [], bad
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
                r = await c.post("/geo/saved", json=b, headers=S())
                assert r.status == 400, b
            assert (await c.post("/geo/saved", data=b"{pas du json", headers=S())).status == 400
            assert (await c.post("/geo/saved", data=b'{"name": "x", "lat": NaN, "lon": 2}', headers=S())).status == 400
            assert (await c.post("/geo/saved", data=json.dumps(P(address="z" * 5000)).encode(), headers=S())).status == 400
            # Niveau « carte » (un invité) : rien.
            assert (await c.get("/geo/saved", headers=S(level="carte"))).status == 403
            assert (await c.post("/geo/saved", json=P(), headers=S(level="carte"))).status == 403
            # Sans « qui » : refusé.
            assert (await c.get("/geo/saved", headers={**H(who=""), "X-Igor-Geo-Owner": b64("corentin")})).status == 400
            assert (await c.delete("/geo/saved/../../x", headers=S())).status in (400, 404)
            # 200 lieux au plus : le 201e est refusé, rien n'est perdu.
            for i in range(200):
                r = await c.post("/geo/saved", json=P(f"Lieu {i}", 45 + i * 0.01, 2.0), headers=S())
                assert r.status == 200
            r = await c.post("/geo/saved", json=P("Un de trop", 40.0, 2.0), headers=S())
            assert r.status == 409 and "200" in (await r.json())["error"]
            j = await (await c.get("/geo/saved", headers=S())).json()
            assert len(j["places"]) == 200
        finally:
            await c.close()
    run(go())


def test_survives_a_restart(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            await c.post("/geo/saved", json=P(slot="home", name="Maison"), headers=S())
            await c.post("/geo/saved", json=P(), headers=S())
        finally:
            await c.close()
        c = await client_for(Geo(data_dir))
        try:
            j = await (await c.get("/geo/saved", headers=S())).json()
            assert j["home"]["name"] == "Maison" and [x["name"] for x in j["places"]] == ["Le Petit Zinc"]
        finally:
            await c.close()
        assert (data_dir / "lieux_gardes.json").exists()
    run(go())


def test_names_never_collide_and_never_come_from_who(data_dir):
    """« Zoé » et « Zoë » sont deux personnes ; une clé « user: » ne vient jamais de X-Igor-Geo-Who."""
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            await c.post("/geo/saved", json=P("Chez Zoé"), headers=S("user:Zo_|famille", "Zoé"))
            j = await (await c.get("/geo/saved", headers=S("user:Zo_|famille", "Zoë"))).json()
            assert j["of"] == "personne" and j["places"] == []
            j = await (await c.get("/geo/saved", headers=S("user:Zo_|famille", "Zoé"))).json()
            assert [x["name"] for x in j["places"]] == ["Chez Zoé"]
            # Sans propriétaire, une personne n'a rien (jamais « user:Zo_ » tiré de who).
            r = await c.get("/geo/saved", headers=H(who="user:Zo_|famille"))
            assert r.status == 400
            r = await c.post("/geo/saved", json=P(), headers=H(who="user:corentin|proprietaire"))
            assert r.status == 400
            # Un mur (pas de propriétaire envoyé par le site) garde ses lieux à lui.
            await c.post("/geo/saved", json=P("Pour le mur"), headers=H(who="device:mur1|mur"))
            j = await (await c.get("/geo/saved", headers=S("user:corentin|proprietaire", "corentin"))).json()
            assert j["places"] == []
            book = json.loads((data_dir / "lieux_gardes.json").read_text(encoding="utf-8"))
            assert set(book) == {"user:Zoé", "device:mur1"}
        finally:
            await c.close()
    run(go())


def test_an_unreadable_file_is_set_aside_not_overwritten(data_dir):
    from igor_geo.core import Geo

    (data_dir / "lieux_gardes.json").write_text("{abîmé", encoding="utf-8")

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            j = await (await c.get("/geo/saved", headers=S())).json()
            assert j["places"] == []
            assert (await c.post("/geo/saved", json=P(), headers=S())).status == 200
        finally:
            await c.close()
    run(go())
    aside = list(data_dir.glob("lieux_gardes.json.bad-*"))
    assert len(aside) == 1 and aside[0].read_text(encoding="utf-8") == "{abîmé"
    assert "Le Petit Zinc" in (data_dir / "lieux_gardes.json").read_text(encoding="utf-8")


def test_damaged_entries_are_left_without_an_error(data_dir):
    from igor_geo.core import Geo

    good = {"id": "0123456789ab", "name": "Bon", "lat": 48.0, "lon": 2.0, "at": 5}
    book = {
        "user:corentin": {"home": {"id": "home", "name": "Maison", "lat": 48.9, "lon": 2.2, "at": 1}, "work": "nimporte",
                          "places": [good, 1, None, {"id": "zz", "name": "x", "lat": 1, "lon": 1}, {"id": "0123456789ac", "name": "", "lat": 1, "lon": 1},
                                     {"id": "0123456789ad", "name": "Loin", "lat": 200, "lon": 1}], "at": 3},
        "user:alice": "pas un dict",
        "autre:clé": {"places": []},
        "device:mur1": {"places": "pas une liste"},
    }
    (data_dir / "lieux_gardes.json").write_text(json.dumps(book), encoding="utf-8")

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.get("/geo/saved", headers=S())
            assert r.status == 200
            j = await r.json()
            assert j["home"]["name"] == "Maison" and j["work"] is None and [x["name"] for x in j["places"]] == ["Bon"]
            r = await c.post("/geo/saved", json=P("Bon", 48.0, 2.0), headers=S())
            assert r.status == 200 and [x["id"] for x in (await r.json())["places"]] == ["0123456789ab"]
            assert (await (await c.get("/geo/saved", headers=H(who="device:mur1|mur"))).json())["places"] == []
        finally:
            await c.close()
    run(go())
    assert not list(data_dir.glob("lieux_gardes.json.bad-*"))


def test_many_writes_at_once_keep_the_last(data_dir):
    """Les écritures partent hors de la boucle ; le fichier finit avec tout ce qui a été gardé."""
    import asyncio

    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            rs = await asyncio.gather(*[c.post("/geo/saved", json=P(f"Lieu {i}", 45 + i * 0.01, 2.0), headers=S()) for i in range(30)])
            assert all(r.status == 200 for r in rs)
        finally:
            await c.close()
    run(go())
    book = json.loads((data_dir / "lieux_gardes.json").read_text(encoding="utf-8"))
    assert len(book["user:corentin"]["places"]) == 30

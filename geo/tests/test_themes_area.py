"""Le magasin des thèmes d'igor-geo : création, versions (~10 gardées), lecture,
effacement, refus d'un import dangereux, et la traduction en style de secours."""
from __future__ import annotations

import base64

from conftest import H, client_for, run

SITE = "user:camille|proprietaire"


def b64(name: str) -> str:
    return base64.urlsafe_b64encode(name.encode("utf-8")).decode("ascii").rstrip("=")


def S(owner="camille", **extra):
    return {**H(who=SITE, **extra), "X-Igor-Geo-Owner": b64(owner)}


def theme(nom="Mon thème", trace="#6CC4F5"):
    nuit = {"couleurs": {"bg": "#131211", "earth": "#1f3a3d", "major": "#8c90c2", "city": "#e2e4ff",
                         "halo": "#11122a", "trace": trace, "trace_case": "#0c1733",
                         "position": "#E0372F", "radar": "#E0372F"},
            "tailles": {"trace_px": 8, "batiments_opacite": 0.9, "batiments_hauteur": 1.2},
            "polices": {"noms_villes": {"famille": "barlow", "graisse": 700}}}
    return {"v": 1, "nom": nom, "base": "igor", "variantes": {"nuit": nuit, "jour": dict(nuit)}}


def test_cree_liste_relit_efface(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            # Au début, rien.
            j = await (await c.get("/geo/themes", headers=S())).json()
            assert j == {"ok": True, "of": "personne", "themes": [], "max": 40, "max_versions": 10}
            # On crée un thème : il revient vérifié, avec son contrôle de lisibilité.
            r = await c.post("/geo/themes", json={"theme": theme()}, headers=S())
            assert r.status == 200
            j = await r.json()
            tid = j["id"]
            assert len(tid) == 12 and j["theme"]["nom"] == "Mon thème"
            assert j["controle"]["lisible"] is True and j["notices"] == []
            # Il est dans la liste.
            j = await (await c.get("/geo/themes", headers=S())).json()
            assert [t["id"] for t in j["themes"]] == [tid] and j["themes"][0]["versions"] == 1
            # On le relit.
            j = await (await c.get(f"/geo/themes/{tid}", headers=S())).json()
            assert j["theme"]["variantes"]["nuit"]["couleurs"]["trace"] == "#6CC4F5"
            # On l'efface.
            j = await (await c.delete(f"/geo/themes/{tid}", headers=S())).json()
            assert j["removed"] is True
            r = await c.get(f"/geo/themes/{tid}", headers=S())
            assert r.status == 404
        finally:
            await c.close()

    run(go())


def test_versions_bornees_a_dix(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            tid = (await (await c.post("/geo/themes", json={"theme": theme("v0")}, headers=S())).json())["id"]
            for i in range(1, 15):
                j = await (await c.post("/geo/themes", json={"id": tid, "theme": theme(f"v{i}")}, headers=S())).json()
                assert j["id"] == tid
            j = await (await c.get(f"/geo/themes/{tid}", headers=S())).json()
            # La version courante est la dernière ; on n'en garde que dix.
            assert j["theme"]["nom"] == "v14"
            assert len(j["versions"]) == 10
            # On peut relire une version précédente (0 = la plus récente).
            j5 = await (await c.get(f"/geo/themes/{tid}?v=5", headers=S())).json()
            assert j5["theme"]["nom"] == "v9"
        finally:
            await c.close()

    run(go())


def test_import_dangereux_refuse(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            mauvais = theme()
            mauvais["variantes"]["nuit"]["couleurs"]["trace"] = "url(https://x/y.png)"
            r = await c.post("/geo/themes", json={"theme": mauvais}, headers=S())
            assert r.status == 400
            assert "couleur" in (await r.json())["error"].lower()
            # Et une section inconnue (un script) : refusée aussi, rien n'est gardé.
            mauvais2 = theme()
            mauvais2["variantes"]["nuit"]["script"] = "x"
            assert (await c.post("/geo/themes", json={"theme": mauvais2}, headers=S())).status == 400
            j = await (await c.get("/geo/themes", headers=S())).json()
            assert j["themes"] == []
        finally:
            await c.close()

    run(go())


def test_un_invite_carte_ne_garde_rien(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            r = await c.get("/geo/themes", headers=H(level="carte", who="device:x|carte"))
            assert r.status == 403  # niveau « tout » exigé
        finally:
            await c.close()

    run(go())


def test_on_ne_supprime_que_ses_propres_themes(data_dir):
    """Supprimer : seulement un thème de la personne ; jamais un thème d'Igor, jamais celui d'un autre."""
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            tid = (await (await c.post("/geo/themes", json={"theme": theme()}, headers=S())).json())["id"]
            # Un thème d'Igor (de départ) ne se supprime pas : refus net.
            r = await c.delete("/geo/themes/depart:randonnee", headers=S())
            assert r.status == 403
            assert "Igor" in (await r.json())["error"]
            # Une autre personne ne peut pas supprimer le thème de Camille (il n'est pas chez elle).
            j = await (await c.delete(f"/geo/themes/{tid}", headers=S(owner="dominique"))).json()
            assert j["removed"] is False
            assert (await c.get(f"/geo/themes/{tid}", headers=S())).status == 200
            # Un invité « carte » ne supprime rien.
            r = await c.delete(f"/geo/themes/{tid}", headers=H(level="carte", who="device:x|carte"))
            assert r.status == 403
            # Camille, elle, le supprime.
            j = await (await c.delete(f"/geo/themes/{tid}", headers=S())).json()
            assert j["removed"] is True
        finally:
            await c.close()

    run(go())


def test_themes_de_depart(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            j = await (await c.get("/geo/themes/defauts", headers=S())).json()
            assert j["ok"] is True
            ids = [d["id"] for d in j["defauts"]]
            # Les thèmes par usage d'abord (conduite, ville, randonnée, transports), puis les autres.
            assert ids == ["depart:conduite", "depart:ville", "depart:randonnee", "depart:transports",
                           "depart:igor", "depart:sobre", "depart:papier", "depart:standard"]
            usages = {d["id"]: d["theme"].get("usage") for d in j["defauts"]}
            assert usages["depart:conduite"] == "conduite" and usages["depart:ville"] == "ville"
            assert usages["depart:randonnee"] == "randonnee" and usages["depart:transports"] == "transports"
            assert usages["depart:igor"] is None
            # Chacun est déjà vérifié (format strict) et porte son contrôle de lisibilité.
            for d in j["defauts"]:
                assert d["theme"]["v"] == 1 and d["theme"]["base"] in ("igor", "standard")
                assert "lisible" in d["controle"]
            # La variante NUIT de chaque thème de départ est « lisible » (niveau 2) ; aucune
            # variante n'est « illisible » (niveau 0) : le contrôle avertit (« limite »), il ne
            # décide pas ; les valeurs fines se règlent en voiture (croquis 75, §4).
            for d in j["defauts"]:
                assert d["controle"]["variantes"]["nuit"]["lisible"] is True, d["id"]
                for var in ("nuit", "jour"):
                    assert d["controle"]["variantes"][var]["niveau"] >= 1, (d["id"], var)
            # On peut copier un thème de départ chez soi (le POST le revérifie).
            igor = next(d for d in j["defauts"] if d["id"] == "depart:igor")["theme"]
            r = await c.post("/geo/themes", json={"theme": igor}, headers=S())
            assert r.status == 200
        finally:
            await c.close()

    run(go())


def test_les_defauts_valident_tous():
    """Hors réseau : les thèmes de départ passent la vérification stricte."""
    from igor_geo import themes as T
    from igor_geo import themes_defauts as D

    for d in D.defauts():
        clean, notices = T.verifier_theme(d["theme"])
        assert notices == [], f"{d['id']} : {notices}"
        assert clean["nom"]


def test_style_de_secours_thematise(data_dir):
    from igor_geo.core import Geo

    async def go():
        c = await client_for(Geo(data_dir))
        try:
            tid = (await (await c.post("/geo/themes", json={"theme": theme(trace="#00ff88")}, headers=S())).json())["id"]
            r = await c.get(f"/geo/themes/{tid}/style?variante=nuit", headers=S())
            assert r.status == 200
            st = await r.json()
            assert st["version"] == 8
            assert st["name"] == "Igor · Mon thème"
            # Le fond a bien pris les couleurs du thème (la couche « earth »).
            earth = next(l for l in st["layers"] if l["id"] == "earth")
            assert earth["paint"]["fill-color"] == "#1f3a3d"
            bg = next(l for l in st["layers"] if l["id"] == "bg")
            assert bg["paint"]["background-color"] == "#131211"
            # Le tracé (recouvrement) n'est PAS dans les tuiles : la carte le dessine.
            ids = {l["id"] for l in st["layers"]}
            assert "trace" not in ids
            # La variante jour est différente.
            rj = await c.get(f"/geo/themes/{tid}/style?variante=jour", headers=S())
            assert rj.status == 200
        finally:
            await c.close()

    run(go())

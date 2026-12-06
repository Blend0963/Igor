"""Le lien Home Assistant ↔ cœur (contrat K1) côté intégration.

Un faux cœur (aiohttp, sur 127.0.0.1) répond à `/api/health`,
`/api/ha/pair` et `/api/auth/check` comme le contrat K1 le décrit ; le vrai
est construit par un autre lot. Home Assistant est simulé (faux_ha.py).
"""

from __future__ import annotations

import ast
import json
import pathlib

import aiohttp
from aiohttp import web

import faux_ha

SRC = faux_ha.SRC
JETON = "ab" * 32
CODE = "ABCD-EF23"


class FauxCoeur:
    """Le cœur d'Igor tel que K1 le décrit, réduit à l'appairage."""

    def __init__(self, code=CODE, jeton=JETON, check=200):
        self.code, self.jeton, self.check = code, jeton, check
        self.demandes: list[tuple[str, str, dict]] = []

    def app(self) -> web.Application:
        app = web.Application()

        async def health(request):
            self.demandes.append(("GET", request.path, {}))
            return web.json_response({"status": "ok"})

        async def pair(request):
            corps = await request.json()
            self.demandes.append(("POST", request.path, corps))
            if request.headers.get("Authorization"):
                return web.json_response({"error": "pas de jeton ici"}, status=400)
            if corps.get("code") != self.code:
                return web.json_response({"error": "code refusé"}, status=403)
            return web.json_response({"token": self.jeton})

        async def check(request):
            self.demandes.append(("GET", request.path, {"auth": request.headers.get("Authorization")}))
            if self.check != 200 or request.headers.get("Authorization") != f"Bearer {self.jeton}":
                return web.json_response({"error": "jeton refusé"}, status=401)
            return web.json_response({"porte": "ha"})

        async def autre(request):
            self.demandes.append((request.method, request.path, {}))
            return web.json_response({"error": "inattendu"}, status=404)

        app.router.add_get("/api/health", health)
        app.router.add_post("/api/ha/pair", pair)
        app.router.add_get("/api/auth/check", check)
        app.router.add_route("*", "/{tout:.*}", autre)
        return app


async def _avec_coeur(coeur: FauxCoeur, fn):
    runner = web.AppRunner(coeur.app())
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]
    try:
        async with aiohttp.ClientSession() as session:
            return await fn(session, f"http://127.0.0.1:{port}")
    finally:
        await runner.cleanup()


def _flux(hass, contexte=None):
    cf = faux_ha.charger("config_flow")
    flux = cf.ConfigFlow()
    flux.hass = hass
    flux.context = contexte or {"source": "user"}
    return flux


# ── L'appairage ───────────────────────────────────────────────────────────


def test_appairage_reussi_ecrit_le_jeton():
    coeur = FauxCoeur()

    async def essai(session, url):
        flux = _flux(faux_ha.FauxHass(session))
        return await flux.async_step_user({"api_url": url + "/", "code": " abcd-ef23 "})

    res = faux_ha.lancer(_avec_coeur(coeur, essai))
    assert res["type"] == "create_entry"
    assert res["data"]["api_token"] == JETON
    assert res["data"]["api_url"].startswith("http://127.0.0.1:") and not res["data"]["api_url"].endswith("/")
    assert "code" not in res["data"]  # le code ne sert qu'une fois : il n'est pas gardé
    # Le code est envoyé sans jeton, puis le jeton est vérifié par /api/auth/check.
    assert ("POST", "/api/ha/pair", {"code": CODE}) in coeur.demandes
    assert ("GET", "/api/auth/check", {"auth": f"Bearer {JETON}"}) in coeur.demandes


def test_adresse_en_http_un_avertissement_clair(caplog):
    """Le cœur en http:// : appairé quand même (le VLAN est isolé), mais le journal le dit."""
    link = faux_ha.charger("link")
    assert link.is_plain_http("http://192.0.2.10:3100") is True
    assert link.is_plain_http("HTTP://igor.lan") is True
    assert link.is_plain_http("https://igor.example") is False
    coeur = FauxCoeur()

    async def essai(session, url):
        flux = _flux(faux_ha.FauxHass(session))
        return await flux.async_step_user({"api_url": url, "code": CODE})

    with caplog.at_level("WARNING"):
        res = faux_ha.lancer(_avec_coeur(coeur, essai))
    assert res["type"] == "create_entry"  # pas de refus
    avertis = [r.getMessage() for r in caplog.records if "http://" in r.getMessage()]
    assert avertis and "not encrypted" in avertis[0]
    # Ni le code ni le jeton dans le journal.
    for r in caplog.records:
        assert JETON not in r.getMessage() and CODE not in r.getMessage()


def test_la_notice_du_formulaire_parle_du_http():
    for fichier in ("strings.json", "translations/en.json", "translations/fr.json"):
        textes = json.loads((SRC / fichier).read_text(encoding="utf-8"))
        for etape in ("user", "reconfigure"):
            aide = textes["config"]["step"][etape]["data_description"]["api_url"]
            assert "http://" in aide and ("chiffr" in aide or "encrypt" in aide), (fichier, etape)


def test_appairage_code_faux_affiche_erreur():
    coeur = FauxCoeur()

    async def essai(session, url):
        flux = _flux(faux_ha.FauxHass(session))
        faux = await flux.async_step_user({"api_url": url, "code": "ZZZZ-ZZZZ"})
        mal_forme = await flux.async_step_user({"api_url": url, "code": "abc"})
        return faux, mal_forme

    faux, mal_forme = faux_ha.lancer(_avec_coeur(coeur, essai))
    assert faux["type"] == "form" and faux["errors"] == {"code": "invalid_code"}
    assert mal_forme["type"] == "form" and mal_forme["errors"] == {"code": "invalid_code"}
    # Un code mal formé n'est même pas envoyé (il compterait parmi les essais).
    assert [d for d in coeur.demandes if d[1] == "/api/ha/pair"] == [("POST", "/api/ha/pair", {"code": "ZZZZ-ZZZZ"})]


def test_appairage_trop_d_essais_et_coeur_injoignable():
    link = faux_ha.charger("link")

    async def trop(session, url):
        return await _flux(faux_ha.FauxHass(session)).async_step_user({"api_url": url, "code": CODE})

    class Ferme(FauxCoeur):
        def app(self):
            app = web.Application()

            async def pair(request):
                return web.json_response({"error": "trop d'essais"}, status=429)

            app.router.add_post("/api/ha/pair", pair)
            return app

    res = faux_ha.lancer(_avec_coeur(Ferme(), trop))
    assert res["errors"] == {"base": "too_many_tries"}

    async def injoignable():
        async with aiohttp.ClientSession() as session:
            flux = _flux(faux_ha.FauxHass(session))
            a = await flux.async_step_user({"api_url": "http://127.0.0.1:9", "code": CODE})
            b = await flux.async_step_user({"api_url": "ftp://example.invalid", "code": CODE})
            return a, b

    a, b = faux_ha.lancer(injoignable())
    assert a["errors"] == {"base": "cannot_connect"}
    assert b["errors"] == {"api_url": "invalid_url"}
    assert link.normalize_code("abcd ef23") == CODE


def test_jeton_refuse_par_auth_check():
    coeur = FauxCoeur(check=401)

    async def essai(session, url):
        return await _flux(faux_ha.FauxHass(session)).async_step_user({"api_url": url, "code": CODE})

    res = faux_ha.lancer(_avec_coeur(coeur, essai))
    assert res["type"] == "form" and res["errors"] == {"base": "invalid_auth"}


def test_reconfigure_garde_les_options():
    coeur = FauxCoeur()
    options = {"user_id": "maison", "key_entity": "binary_sensor.cle", "traffic_key": "XXX"}
    entree = faux_ha.ConfigEntry(
        data={"api_url": "http://192.0.2.10:3100", "api_token": "ancien", "user_id": "default"},
        options=options,
    )

    async def essai(session, url):
        hass = faux_ha.FauxHass(session, [entree])
        flux = _flux(hass, {"source": "reconfigure", "entry_id": entree.entry_id})
        formulaire = await flux.async_step_reconfigure(None)
        fin = await flux.async_step_reconfigure({"api_url": url, "code": CODE})
        return hass, formulaire, fin

    hass, formulaire, fin = faux_ha.lancer(_avec_coeur(coeur, essai))
    assert formulaire["type"] == "form" and formulaire["step_id"] == "reconfigure"
    assert fin == {"type": "abort", "reason": "reconfigure_successful"}
    assert entree.data["api_token"] == JETON
    assert entree.data["user_id"] == "default"  # le reste des données demeure
    assert entree.options == options  # les options ne bougent pas
    assert all(m["options"] is None for m in hass.config_entries.mises_a_jour)
    assert hass.config_entries.recharges == [entree.entry_id]


def test_reconfigure_code_faux_ne_touche_rien():
    entree = faux_ha.ConfigEntry(data={"api_url": "http://192.0.2.10:3100", "api_token": "ancien"}, options={"a": 1})

    async def essai(session, url):
        hass = faux_ha.FauxHass(session, [entree])
        flux = _flux(hass, {"source": "reconfigure", "entry_id": entree.entry_id})
        return hass, await flux.async_step_reconfigure({"api_url": url, "code": "ZZZZ-ZZZZ"})

    hass, res = faux_ha.lancer(_avec_coeur(FauxCoeur(), essai))
    assert res["errors"] == {"code": "invalid_code"}
    assert entree.data["api_token"] == "ancien" and hass.config_entries.mises_a_jour == []


# ── Le 401 : refaire l'appairage ──────────────────────────────────────────


def test_401_cree_un_probleme_de_reparation():
    link = faux_ha.charger("link")
    hass = faux_ha.FauxHass()
    link.report_status(hass, 500)
    assert hass.problemes == {}
    link.report_status(hass, 401)
    probleme = hass.problemes[("nives", link.ISSUE_ID)]
    assert probleme["translation_key"] == link.ISSUE_ID
    assert probleme["is_fixable"] is False
    link.report_status(hass, 200)  # reconnu de nouveau : le problème s'efface
    assert hass.problemes == {}
    assert "refaites l'appairage" in link.error_speech(401, "fr-FR")
    assert "pair" in link.error_speech(401, "en")
    assert link.error_speech(500, "fr") is None
    assert "propriétaire" in link.error_speech(503, "fr", 'API error 503: {"error":"propriétaire d\'Igor non réglé"}')
    assert link.error_speech(503, "fr", "autre chose") is None
    # Les textes du problème existent, en français et en anglais.
    for fichier in ("strings.json", "translations/en.json", "translations/fr.json"):
        textes = json.loads((SRC / fichier).read_text(encoding="utf-8"))
        assert textes["issues"][link.ISSUE_ID]["title"]
        assert textes["config"]["step"]["reconfigure"]["data"]["code"]
    fr = json.loads((SRC / "translations/fr.json").read_text(encoding="utf-8"))
    assert "refaites l'appairage" in fr["issues"][link.ISSUE_ID]["title"]


def _appels(fichier: str) -> set[str]:
    arbre = ast.parse((SRC / fichier).read_text(encoding="utf-8"))
    noms = set()
    for n in ast.walk(arbre):
        if isinstance(n, ast.Call):
            noms.add(getattr(n.func, "attr", None) or getattr(n.func, "id", None))
    return noms


def test_chaque_route_du_coeur_signale_le_401():
    # Assist (flux et repli), la transcription, la voix, les tâches IA, le verrou (toutes les 5 min).
    for fichier in ("conversation.py", "stt.py", "tts.py", "ai_task.py", "__init__.py"):
        assert "report_status" in _appels(fichier), fichier
    assert "error_speech" in _appels("conversation.py")


# ── Ce qui disparaît ──────────────────────────────────────────────────────


def _texte(fichier: str) -> str:
    return (SRC / fichier).read_text(encoding="utf-8")


def test_fichier_api_token_ignore(tmp_path):
    # Un vieux fichier de l'add-on traîne dans /config : il n'est plus lu.
    (tmp_path / "nives").mkdir()
    (tmp_path / "nives/.api_token").write_text("vieux-jeton-de-l-add-on")
    link = faux_ha.charger("link")
    assert link.entry_token({"api_token": " " + JETON + " "}) == JETON
    assert link.entry_token({}) is None
    for fichier in SRC.glob("*.py"):
        texte = fichier.read_text(encoding="utf-8")
        assert "nives/.api_token" not in texte and ".api_token.ack" not in texte, fichier.name
        assert "TOKEN_FILE_RELPATH" not in texte and "TOKEN_ACK_RELPATH" not in texte, fichier.name
    assert "_async_resolve_token" not in _texte("__init__.py")
    assert "entry_token" in _appels("__init__.py") or "entry_token" in _texte("__init__.py")


def test_plus_de_fusion_memoire():
    for fichier in SRC.glob("*.py"):
        texte = fichier.read_text(encoding="utf-8")
        assert "/merge" not in texte, fichier.name
        assert "API_MEMORY_ENDPOINT" not in texte, fichier.name
        assert "/api/memory" not in texte, fichier.name
    assert "_async_merge_memory" not in _texte("__init__.py")


def test_plus_d_annonce_de_l_add_on():
    assert "async_step_hassio" not in _texte("config_flow.py")
    assert "hassio_confirm" not in _texte("strings.json")
    manifeste = json.loads(_texte("manifest.json"))
    assert "hassio" not in manifeste.get("after_dependencies", [])


def test_les_textes_du_formulaire_sont_coherents():
    for fichier in ("strings.json", "translations/en.json", "translations/fr.json"):
        textes = json.loads((SRC / fichier).read_text(encoding="utf-8"))
        for etape in ("user", "reconfigure"):
            assert set(textes["config"]["step"][etape]["data"]) == {"api_url", "code"}, (fichier, etape)
        erreurs = textes["config"]["error"]
        for cle in ("cannot_connect", "invalid_code", "invalid_auth", "too_many_tries", "invalid_url", "unknown"):
            assert erreurs.get(cle), (fichier, cle)
        assert textes["config"]["abort"]["reconfigure_successful"]

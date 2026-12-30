"""`nives.dns_rule` : une règle personnelle d'AdGuard Home, sans jamais perdre les autres. AdGuard est faux ici."""

import ast
import asyncio
import importlib.util
import json
import pathlib
import sys
import types

import pytest

from faux_ha import charger

SRC = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives"


def _charger(nom):
    s = importlib.util.spec_from_file_location(f"nives_{nom}_essai", SRC / f"{nom}.py")
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


D = _charger("dns")
O = charger("opnsense")


@pytest.mark.parametrize("mauvais", [
    "", "com", "a b.fr", "exemple.test\n||*^", "exemple.test\n", "||exemple.test^", "@@exemple.test", "exemple.test^$important", "*.exemple.test",
    "/exemple/", "exemple..test", ".exemple.test", "exemple.test.", "-a.test", "a-.test", "192.0.2.1", "exemplé.test", "http://exemple.test",
    "a" * 64 + ".test", ".".join(["abcdefgh"] * 30), "exemple.test#", None, 3, ["exemple.test"],
])
def test_un_domaine_et_rien_d_autre(mauvais):
    with pytest.raises(ValueError):
        D.rule_domain(mauvais)


def test_un_domaine_accepte():
    assert D.rule_domain("Pub.Exemple.TEST") == "pub.exemple.test"
    assert D.rule_domain("_dmarc.xn--exempl-gva.test") == "_dmarc.xn--exempl-gva.test"


def test_les_autres_regles_restent_a_leur_place():
    avant = ["! mes règles", "||autre.test^", "", "||exemple.test^", "||a.exemple.test^", "||exemple.test^$client=tablette"]
    apres = D.with_rule(avant, "exemple.test", True)
    assert apres == ["! mes règles", "||autre.test^", "", "||a.exemple.test^", "||exemple.test^$client=tablette", "@@||exemple.test^"]
    assert D.with_rule(apres, "exemple.test", True) == apres
    assert D.with_rule(apres, "exemple.test", False)[-1] == "||exemple.test^" and "@@||exemple.test^" not in D.with_rule(apres, "exemple.test", False)
    for illisible in (None, "||a^", [1], {}):
        with pytest.raises(ValueError):
            D.with_rule(illisible, "exemple.test", True)


class _Reponse:
    def __init__(self, status, corps):
        self.status, self._corps = status, corps

    async def json(self, content_type=None):
        return self._corps

    async def __aenter__(self):
        await asyncio.sleep(0)
        return self

    async def __aexit__(self, *_):
        return False


class _AdGuard:
    def __init__(self, regles, statut=200, cle="user_rules", sourd=False):
        self.regles, self.statut, self.cle, self.sourd, self.ecrits = regles, statut, cle, sourd, []

    def get(self, url, **k):
        assert url == "http://192.0.2.9:3000/control/filtering/status" and k["allow_redirects"] is False
        return _Reponse(self.statut, {self.cle: None if self.regles is None else list(self.regles)})

    def post(self, url, json=None, **k):
        assert url == "http://192.0.2.9:3000/control/filtering/set_rules"
        self.ecrits.append(json["rules"])
        if not self.sourd:
            self.regles = json["rules"]
        return _Reponse(200, None)


def _hass(monkeypatch, *adguards):
    class ClientError(Exception):
        pass

    faux = {
        "aiohttp": types.SimpleNamespace(BasicAuth=lambda *a: a, ClientTimeout=lambda total: total, ClientError=ClientError),
        "homeassistant.config_entries": types.SimpleNamespace(ConfigEntryState=types.SimpleNamespace(LOADED="oui")),
        "homeassistant.helpers.aiohttp_client": types.SimpleNamespace(async_get_clientsession=lambda hass, verif: hass.sessions.pop(0)),
    }
    for nom in ("homeassistant", "homeassistant.helpers"):
        faux[nom] = types.ModuleType(nom)
    for nom, m in faux.items():
        monkeypatch.setitem(sys.modules, nom, m)
    entree = types.SimpleNamespace(state="oui", title="AdGuard", data={"host": "192.0.2.9", "port": 3000, "username": "essai", "password": "essai"})
    return types.SimpleNamespace(sessions=list(adguards), config_entries=types.SimpleNamespace(async_entries=lambda d: [entree] * (1 if adguards else 0)))


def test_la_preuve_du_coeur():
    import hashlib
    import hmac as h

    def preuve(domaine="un.test", action="autoriser", quand=1000, cle="jeton-d-essai", alea="0123456789abcdef"):
        debut = f"{quand}.{alea}"
        return f"{debut}." + h.new(hashlib.sha256(cle.encode()).hexdigest().encode(), f"nives.dns_rule\n{debut}\n{action}\n{domaine}".encode(), hashlib.sha256).hexdigest()

    bon = preuve()
    for faux in (None, "", 3, bon[:-1], preuve(cle="autre"), preuve(quand=800), preuve(quand=1300), preuve(domaine="deux.test"), preuve(action="bloquer")):
        assert D.check_proof(faux, "un.test", "autoriser", "jeton-d-essai", 1000.5) is False
    for sans in (None, ""):
        assert D.check_proof(preuve(cle=""), "un.test", "autoriser", sans, 1000.5) is False
    assert D.check_proof(bon, "un.test", "autoriser", "jeton-d-essai", 1000.5) is True
    assert D.check_proof(bon, "un.test", "autoriser", "jeton-d-essai", 1001) is False  # une seule fois
    assert D.check_proof(preuve(alea="f" * 16), "un.test", "autoriser", "jeton-d-essai", 1001) is True
    # Le même calcul que le cœur (site/homelab/dns.ts), sur la même preuve.
    assert D.check_proof("1000.aaaaaaaaaaaaaaaa.dfec719e5d9a5b896ca44d1acd2f9dfbad0591ab7d56e2ba318da8b84e7f78a1", "un.test", "autoriser", "jeton-d-essai", 1000) is True


def test_deux_adguard_rien_n_est_ecrit_si_l_un_ne_repond_pas(monkeypatch):
    bon, muet = _AdGuard(["||a.test^"]), _AdGuard([], statut=500)
    h = _hass(monkeypatch, bon, muet)
    entree = h.config_entries.async_entries("adguard")[0]
    h.config_entries.async_entries = lambda d: [entree, entree]
    with pytest.raises(LookupError):
        asyncio.run(D.async_set_rule(h, "un.test", False))
    assert bon.ecrits == []


def test_toutes_les_regles_ou_seulement_les_flottantes():
    assert O.rules_full({"rows": [{"uuid": "x"}, {"legacy": True}]}) is True
    assert O.rules_full({"rows": [{"uuid": "x"}]}) is False and O.rules_full({}) is False


def test_deux_ordres_en_meme_temps_ne_se_perdent_pas(monkeypatch):
    a = _AdGuard(["||garde.test^"])

    async def deux():
        h = _hass(monkeypatch, a, a)
        return await asyncio.gather(D.async_set_rule(h, "un.test", False), D.async_set_rule(h, "deux.test", True))

    assert asyncio.run(deux()) == [True, True]
    assert a.regles == ["||garde.test^", "||un.test^", "@@||deux.test^"]


def test_rien_n_est_ecrit_sans_la_liste(monkeypatch):
    for a in (_AdGuard(["||a.test^"], cle="autre"), _AdGuard(["||a.test^"], statut=403), _AdGuard([3])):
        with pytest.raises(LookupError):
            asyncio.run(D.async_set_rule(_hass(monkeypatch, a), "un.test", False))
        assert a.ecrits == []
    with pytest.raises(LookupError):
        asyncio.run(D.async_set_rule(_hass(monkeypatch), "un.test", False))


def test_une_liste_vide_une_regle_deja_la_un_ecrit_sans_effet(monkeypatch):
    a = _AdGuard(None)
    assert asyncio.run(D.async_set_rule(_hass(monkeypatch, a), "un.test", False)) is True and a.regles == ["||un.test^"]
    assert asyncio.run(D.async_set_rule(_hass(monkeypatch, a), "un.test", False)) is False and len(a.ecrits) == 1
    with pytest.raises(LookupError):
        asyncio.run(D.async_set_rule(_hass(monkeypatch, _AdGuard([], sourd=True)), "un.test", False))


def test_le_service_est_aux_administrateurs_et_decrit():
    arbre = ast.parse((SRC / "__init__.py").read_text())
    f = next(n for n in ast.walk(arbre) if isinstance(n, ast.FunctionDef) and n.name == "_async_register_dns_rule")
    appels = [n.func.id for n in ast.walk(f) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)]
    assert "async_register_admin_service" in appels and "services.async_register(" not in ast.unparse(f)
    assert "dns_rule:" in (SRC / "services.yaml").read_text()
    for nom in ("strings.json", "translations/en.json"):
        assert set(json.loads((SRC / nom).read_text())["services"]["dns_rule"]["fields"]) == {"domaine", "action"}


def test_la_portee_d_une_regle_du_pare_feu():
    ligne = {"enabled": "1", "action": "pass", "interface": "opt1", "quick": "1", "source_net": "opt1", "source_not": "0", "destination_net": "PRIVES",
             "destination_not": True, "interfacenot": "0", "source_port": "", "gateway": "SORTIE", "ipprotocol": "inet", "sort_order": "400000.0000001"}
    lue = O.parse_rules({"rows": [ligne]})[0]
    assert (lue["quick"], lue["src_not"], lue["dst_not"], lue["iface_not"], lue["gateway"], lue["ipv"], lue["order"]) == (True, False, True, False, "SORTIE", "inet", "400000.0000001")
    # Ce qu'OPNsense ne dit pas n'est pas « non ».
    assert "quick" not in O.parse_rules({"rows": [{"enabled": "1"}]})[0]
    assert O.rules_total({"total": 900, "rows": [ligne]}) == 900 and O.rules_total({"rows": []}) is None

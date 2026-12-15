"""Un faux Home Assistant, juste assez grand pour charger config_flow.py et link.py.

Home Assistant n'est pas installé pour les essais : ce module pose dans
sys.modules les quelques noms que ces deux fichiers importent, puis charge
l'intégration comme un paquet (`nives_essai`) pour que ses imports relatifs
(`.const`, `.link`) marchent. Il ne prétend pas imiter Home Assistant : il
enregistre ce que l'intégration lui demande (entrées mises à jour, problèmes
de réparation créés ou effacés) pour que les essais le vérifient.
"""

from __future__ import annotations

import asyncio
import importlib
import pathlib
import sys
import types

SRC = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives"
PAQUET = "nives_essai"


def _module(nom: str) -> types.ModuleType:
    mod = sys.modules.get(nom)
    if mod is None:
        mod = types.ModuleType(nom)
        sys.modules[nom] = mod
        parent, _, court = nom.rpartition(".")
        if parent:
            setattr(_module(parent), court, mod)
    return mod


class HomeAssistantError(Exception):
    pass


class ConfigEntry:
    def __init__(self, data=None, options=None, entry_id="entree1"):
        self.data = dict(data or {})
        self.options = dict(options or {})
        self.entry_id = entry_id


class _Flux:
    """Le socle commun des flux : ce que config_flow appelle, enregistré."""

    hass = None
    context: dict = {}

    def async_show_form(self, *, step_id, data_schema=None, errors=None, description_placeholders=None):
        return {"type": "form", "step_id": step_id, "errors": errors or {}, "schema": data_schema}

    def async_create_entry(self, *, title, data, options=None):
        return {"type": "create_entry", "title": title, "data": data, "options": options}

    def async_abort(self, *, reason):
        return {"type": "abort", "reason": reason}


class ConfigFlow(_Flux):
    def __init_subclass__(cls, domain=None, **kwargs):
        super().__init_subclass__(**kwargs)
        cls.DOMAIN = domain


class OptionsFlow(_Flux):
    pass


class _Entrees:
    def __init__(self, entrees):
        self.entrees = {e.entry_id: e for e in entrees}
        self.mises_a_jour: list[dict] = []
        self.recharges: list[str] = []

    def async_get_entry(self, entry_id):
        return self.entrees.get(entry_id)

    def async_entries(self, domain=None):
        return list(self.entrees.values())

    def async_update_entry(self, entry, *, data=None, options=None, **_):
        self.mises_a_jour.append({"data": data, "options": options})
        if data is not None:
            entry.data = dict(data)
        if options is not None:
            entry.options = dict(options)
        return True

    async def async_reload(self, entry_id):
        self.recharges.append(entry_id)
        return True


class FauxHass:
    def __init__(self, session=None, entrees=()):
        self.session = session
        self.config_entries = _Entrees(entrees)
        self.problemes: dict[tuple[str, str], dict] = {}

    async def async_add_executor_job(self, fn, *args):
        return fn(*args)


def _installer() -> None:
    ha = _module("homeassistant")
    ce = _module("homeassistant.config_entries")
    ce.ConfigFlow = ConfigFlow
    ce.OptionsFlow = OptionsFlow
    ce.ConfigEntry = ConfigEntry
    ce.ConfigFlowResult = dict
    core = _module("homeassistant.core")
    core.HomeAssistant = FauxHass
    core.callback = lambda fn: fn
    exc = _module("homeassistant.exceptions")
    exc.HomeAssistantError = HomeAssistantError
    sel = _module("homeassistant.helpers.selector")

    class _Libre:
        def __init__(self, *a, **k):
            self.a, self.k = a, k

        def __call__(self, v):
            return v

        def __getattr__(self, nom):
            if nom.startswith("__"):
                raise AttributeError(nom)
            return nom

    for nom in ("EntitySelector", "EntitySelectorConfig", "TextSelector", "TextSelectorConfig",
                "SelectSelector", "SelectSelectorConfig", "NumberSelector", "NumberSelectorConfig",
                "BooleanSelector"):
        setattr(sel, nom, _Libre)
    sel.TextSelectorType = _Libre()
    sel.NumberSelectorMode = _Libre()
    sel.SelectOptionDict = dict
    client = _module("homeassistant.helpers.aiohttp_client")
    client.async_get_clientsession = lambda hass: hass.session
    ir = _module("homeassistant.helpers.issue_registry")

    class IssueSeverity:
        WARNING = "warning"
        ERROR = "error"

    def async_create_issue(hass, domain, issue_id, **kw):
        hass.problemes[(domain, issue_id)] = kw

    def async_delete_issue(hass, domain, issue_id):
        hass.problemes.pop((domain, issue_id), None)

    ir.IssueSeverity = IssueSeverity
    ir.async_create_issue = async_create_issue
    ir.async_delete_issue = async_delete_issue
    _module("homeassistant.helpers").issue_registry = ir
    del ha


def charger(nom: str):
    """Le module `nom` de l'intégration (config_flow, link, const…)."""
    _installer()
    if PAQUET not in sys.modules:
        paquet = types.ModuleType(PAQUET)
        paquet.__path__ = [str(SRC)]
        sys.modules[PAQUET] = paquet
    return importlib.import_module(f"{PAQUET}.{nom}")


def lancer(coro):
    return asyncio.run(coro)

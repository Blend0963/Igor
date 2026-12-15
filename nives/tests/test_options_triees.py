"""Le tri des options de l'intégration (lot 2, point 9).

Les options que plus rien ne lit quittent le formulaire, et leurs valeurs
enregistrées (dont les clés) sont effacées de l'entrée au chargement. Les
autres restent, telles quelles.
"""

from __future__ import annotations

import faux_ha


class _Auth:
    async def async_get_users(self):
        return []


def _options(current):
    cf = faux_ha.charger("config_flow")
    flux = cf.OptionsFlow()
    hass = faux_ha.FauxHass()
    hass.auth = _Auth()
    flux.hass = hass
    flux.config_entry = faux_ha.ConfigEntry(data={"api_url": "https://igor.lan", "api_token": "XXX"}, options=current)
    return flux


def _cles(schema) -> set[str]:
    return {str(k) for k in schema.schema}


def test_le_formulaire_ne_propose_plus_tavily():
    res = faux_ha.lancer(_options({}).async_step_init())
    cles = _cles(res["schema"])
    assert "tavily_key" not in cles
    # Ce qui sert encore reste proposé.
    for garde in ("foursquare_key", "prim_key", "sncf_key", "traffic_key", "here_key", "mapbox_token",
                  "nextcloud_url", "leave_on_time", "leave_notify", "key_station_secret", "new_disarm_code"):
        assert garde in cles, garde


def test_enregistrer_ne_reprend_pas_l_ancienne_cle_tavily():
    current = {"tavily_key": "XXX-tavily", "foursquare_key": "XXX-fsq"}
    saisie = {"shared_memory": True, "user_id": "default", "voice_display": False}
    res = faux_ha.lancer(_options(current).async_step_init(saisie))
    assert res["type"] == "create_entry"
    assert "tavily_key" not in res["data"]
    # Une clé encore utile, laissée vide dans le formulaire, est gardée.
    assert res["data"]["foursquare_key"] == "XXX-fsq"


def test_au_chargement_les_options_retirees_sont_effacees():
    tri = faux_ha.charger("options_triees")
    entree = faux_ha.ConfigEntry(
        data={"api_url": "https://igor.lan", "api_token": "XXX", "tavily_key": "XXX-vieux"},
        options={"tavily_key": "XXX-tavily", "foursquare_key": "XXX-fsq", "leave_on_time": True},
    )
    hass = faux_ha.FauxHass(entrees=[entree])
    assert tri.effacer_options_retirees(hass, entree) is True
    assert "tavily_key" not in entree.options and "tavily_key" not in entree.data
    assert entree.options == {"foursquare_key": "XXX-fsq", "leave_on_time": True}
    assert entree.data == {"api_url": "https://igor.lan", "api_token": "XXX"}
    # Une deuxième fois : rien à faire, aucune écriture.
    avant = len(hass.config_entries.mises_a_jour)
    assert tri.effacer_options_retirees(hass, entree) is False
    assert len(hass.config_entries.mises_a_jour) == avant


def test_la_liste_des_options_retirees():
    tri = faux_ha.charger("options_triees")
    assert tri.OPTIONS_RETIREES == ("tavily_key",)

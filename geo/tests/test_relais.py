"""Le relais : seules les adresses prévues, sans redirection, réponses plafonnées."""
from __future__ import annotations

import pytest

from conftest import run
from fake_net import FakeResponse, install


def test_only_the_planned_hosts():
    from igor_geo.areas import relais
    assert relais.allowed("https://overpass-api.de/api/interpreter")
    assert relais.allowed("https://api.sncf.com/v1/coverage/sncf/stop_areas/x/departures")
    assert relais.allowed("https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json")
    for bad in ("http://overpass-api.de/api/interpreter", "https://evil.exemple/", "https://user:pw@overpass-api.de/",
                "https://overpass-api.de.evil.exemple/", "file:///etc/passwd", "https://192.168.1.1/", "", "https://[::1/"):
        assert not relais.allowed(bad), bad
    assert not relais.allowed("https://nuage.exemple.fr/x")
    assert relais.allowed("https://nuage.exemple.fr/x", relais.nextcloud_host("https://nuage.exemple.fr"))
    assert relais.nextcloud_host("http://nuage.exemple.fr") is None


def test_fetch_refuses_before_any_request_and_caps(data_dir):
    from igor_geo.areas import relais
    from igor_geo.core import Geo
    g = Geo(data_dir)
    net = install(g, lambda m, u, kw: FakeResponse(200, b"x" * 1000))
    with pytest.raises(relais.Refused):
        run(relais.fetch(g, "GET", "https://evil.exemple/", cap=10, timeout=1))
    assert net.calls == []
    with pytest.raises(relais.TooLarge):
        run(relais.fetch(g, "GET", "https://places-api.foursquare.com/places/search", cap=999, timeout=1))
    assert run(relais.fetch(g, "GET", "https://places-api.foursquare.com/places/search", cap=1000, timeout=1))[2] == b"x" * 1000
    assert len(run(relais.fetch(g, "GET", "https://places-api.foursquare.com/places/search", cap=10, timeout=1, truncate=True))[2]) == 10
    # Tavily est retirée (0.69) : son adresse n'est plus permise.
    with pytest.raises(relais.Refused):
        run(relais.fetch(g, "GET", "https://api.tavily.com/search", cap=10, timeout=1))
    assert all(kw["allow_redirects"] is False for _, _, kw in net.calls)

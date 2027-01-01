"""Les garde-fous purs de l'intégration (garde.py) et le relais TomTom."""

import importlib.util
import pathlib

RACINE = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives"
_SPEC = importlib.util.spec_from_file_location("nives_garde", RACINE / "garde.py")
G = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(G)


def test_seules_les_adresses_d_internet_sont_publiques():
    for ip in ("93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"):
        assert G.adresse_publique(ip), ip
    for ip in ("127.0.0.1", "10.0.0.5", "192.168.1.10", "172.16.3.4", "169.254.169.254", "100.64.0.1",
               "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:192.168.1.10", "::ffff:127.0.0.1",
               "224.0.0.1", "pas une adresse", ""):
        assert not G.adresse_publique(ip), ip


def test_un_nom_aux_adresses_melangees_est_refuse():
    assert G.toutes_publiques(["93.184.216.34"])
    assert not G.toutes_publiques(["93.184.216.34", "192.168.1.1"])
    assert not G.toutes_publiques([])


def test_hote_d_une_adresse():
    assert G.hote_de("https://exemple.fr/flux.xml") == ("exemple.fr", 443)
    assert G.hote_de("http://exemple.fr:8080/x") == ("exemple.fr", 8080)
    for url in ("ftp://exemple.fr/x", "file:///etc/passwd", "https://moi:secret@exemple.fr/", "https://", "http://exemple.fr:99999/"):
        assert G.hote_de(url) is None, url


def test_plage_de_fichier():
    assert G.plage("bytes=0-99", 1000) == (0, 99)
    assert G.plage("bytes=900-", 1000) == (900, 999)
    assert G.plage("bytes=10-5000", 1000) == (10, 999)
    for mauvais in ("bytes=100-5", "bytes=1000-", "bytes=-5", "bytes=a-b", "octets=0-5", "bytes=0-1,5-9", "bytes", "bytes=0-1=2"):
        assert G.plage(mauvais, 1000) is None, mauvais


def test_remontee_de_chemin_meme_encodee():
    assert G.chemin_sans_remontee("maps/orbis/x.pbf")
    for mauvais in ("maps/../search", "maps/%2e%2e/search", "maps/%2E%2E/search", "maps/%252e%252e/search", "maps\\..\\x", "maps/%zz"):
        assert not G.chemin_sans_remontee(mauvais), mauvais


def test_la_position_n_ecrit_que_les_traceurs_d_igor():
    # Un traceur neuf, ou déjà créé par Igor Explorer : oui.
    assert G.entite_position_permise("device_tracker.igor_telephone", False, None, False)
    assert G.entite_position_permise("device_tracker.igor_voiture", False, "Igor Explorer", True)
    # Le téléphone de quelqu'un (une autre intégration) : jamais.
    assert not G.entite_position_permise("device_tracker.telephone_de_quelqu_un", True, None, True)
    assert not G.entite_position_permise("device_tracker.autre", False, "router", True)
    assert not G.entite_position_permise("device_tracker.autre", False, None, True)


def test_le_relais_tomtom_refuse_la_remontee_encodee():
    spec = importlib.util.spec_from_file_location("nives_traffic_garde", RACINE / "traffic.py")
    T = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(T)
    assert T.relay_ok("maps/orbis/x.pbf")
    assert T.relay_ok("maps/orbis/x.pbf?view=Unified&a=1%2C2")
    assert not T.relay_ok("maps/%2e%2e/search/2/search/x.json")
    assert not T.relay_ok("maps/%252e%252e/search")
    assert not T.relay_ok("maps/../search")

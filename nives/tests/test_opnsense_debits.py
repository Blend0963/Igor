"""Les débits et les passerelles d'OPNsense : rien que ce qui est mesuré, jamais un chiffre inventé."""

import importlib.util
import pathlib

_F = pathlib.Path(__file__).resolve().parents[1] / "rootfs/opt/nives/opnsense_debits.py"
_S = importlib.util.spec_from_file_location("nives_opnsense_debits", _F)
D = importlib.util.module_from_spec(_S)
_S.loader.exec_module(D)


def corps(t, **ifs):
    return {"time": t, "interfaces": {k: {"name": n, "inbytes": i, "outbytes": o} for k, (n, i, o) in ifs.items()}}


def test_debit_entre_deux_releves():
    a = D.parse_traffic(corps(100.0, wan=("WAN", 1000, 2000), opt1=("MAISON", 0, 0)))
    b = D.parse_traffic(corps(110.0, wan=("WAN", 12_501_000, 1500), opt1=("MAISON", 0, 0)))
    # wan : 12,5 Mo reçus en 10 s = 10 Mbit/s ; un compteur qui recule (redémarrage) n'est pas un débit.
    assert D.debits(a, b) == [{"key": "opt1", "name": "MAISON", "in": 0.0, "out": 0.0}]
    b = D.parse_traffic(corps(110.0, wan=("WAN", 12_501_000, 1_252_000), opt1=("MAISON", 0, 0)))
    assert D.debits(a, b)[1] == {"key": "wan", "name": "WAN", "in": 10.0, "out": 1.0}


def test_l_ancien_nom_des_compteurs():
    b = D.parse_traffic({"time": 1, "interfaces": {"lan": {"name": "LAN", "bytes received": "5", "bytes transmitted": 6}}})
    assert b["ifs"]["lan"] == {"name": "LAN", "in": 5, "out": 6}


def test_pas_de_debit_sans_releve_proche():
    a, b = D.parse_traffic(corps(0, wan=("WAN", 0, 0))), D.parse_traffic(corps(5000, wan=("WAN", 9, 9)))
    assert D.debits(None, b) == [] and D.debits(a, b) == [] and D.debits(b, a) == [] and D.debits(b, b) == []


def test_un_corps_inattendu_ne_casse_rien():
    for x in (None, [], "", {"interfaces": []}, {"interfaces": {"wan": 3}}, {"time": "x", "interfaces": {}}):
        assert D.parse_traffic(x)["ifs"] == {}
    for x in (None, [], {"rows": 4}, {"rows": [3, {}]}):
        assert D.parse_gateways(x, x) == []


def test_les_passerelles_et_leur_genre():
    lues = D.parse_gateways(
        {"rows": [
            {"name": "WAN_DHCP", "interface": "wan", "interface_descr": "WAN", "if": "igc0", "defaultgw": True, "disabled": False, "status": "En ligne"},
            {"name": "LTE_DHCP", "interface": "opt5", "interface_descr": "SECOURS", "if": "ue0", "defaultgw": False, "disabled": False},
            {"name": "SORTIE", "interface": "opt9", "interface_descr": "DEHORS", "if": "wg1", "defaultgw": False, "disabled": "0"},
            {"name": "VIEUX", "interface": "opt7", "disabled": True},
        ]},
        {"items": [{"name": "WAN_DHCP", "status": "none", "delay": "8.1 ms", "loss": "0.0 %"}, {"name": "LTE_DHCP", "status": "down"},
                   {"name": "SORTIE", "status": "delay+loss", "delay": "~", "loss": "12 %"}]},
    )
    assert [(g["name"], g["genre"], g["etat"], g["active"], g["key"]) for g in lues] == [
        ("WAN_DHCP", "internet", "ok", True, "wan"), ("LTE_DHCP", "mobile", "coupee", False, "opt5"), ("SORTIE", "tunnel", "lente", False, "opt9")]
    assert lues[0]["delai"] == 8.1 and lues[0]["perte"] == 0.0 and "delai" not in lues[2]


def test_sans_etat_la_passerelle_est_inconnue():
    lue = D.parse_gateways({"rows": [{"name": "WAN", "interface": "wan"}]}, None)
    assert lue[0]["etat"] == "inconnue"


def test_deux_familles_d_adresses_une_seule_ligne():
    rows = [{"name": "WAN_DHCP6", "interface": "wan", "ipprotocol": "inet6"}, {"name": "WAN_DHCP", "interface": "wan", "ipprotocol": "inet", "defaultgw": True}]
    assert [g["name"] for g in D.parse_gateways({"rows": rows}, None)] == ["WAN_DHCP"]


def etat(o, port="443", src="192.0.2.5"):
    return {"src": src, "sport": "5000", "dst": "198.51.100.1", "port": port, "proto": "tcp", "bytes": o}


def test_octets_frais_de_chaque_connexion():
    avant = D.memoire_etats([etat(1000), etat(10, "80")])
    maintenant = [etat(4000), etat(4000), etat(5, "80"), etat(700, "22")]
    D.octets_frais(avant, maintenant, complet=True)
    # le double de la même connexion compte pareil (build_map n'en garde qu'un) ; un compteur qui recule repart de zéro ; une nouvelle connexion compte.
    assert [s["frais"] for s in maintenant] == [3000, 3000, 5, 700]
    tronques = [etat(700, "22")]
    D.octets_frais(avant, tronques, complet=False)
    assert "frais" not in tronques[0]


def test_debit_des_echanges():
    liens = [{"a": "x", "b": "y", "frais": 2_500_000}, {"a": "x", "b": "z"}]
    D.poser_debits(liens, 10.0)
    assert liens == [{"a": "x", "b": "y", "mbps": 2.0}, {"a": "x", "b": "z"}]
    liens = [{"a": "x", "b": "y", "frais": 5}]
    D.poser_debits(liens, 0)
    assert liens == [{"a": "x", "b": "y"}]


def test_build_map_porte_les_octets_frais(monkeypatch):
    """La carte somme les octets frais une fois par connexion, y compris pour les opérateurs regroupés."""
    import sys
    import types
    paquet = types.ModuleType("nives_paquet_debits")
    paquet.__path__ = [str(_F.parent)]
    monkeypatch.setitem(sys.modules, "nives_paquet_debits", paquet)
    import importlib
    O = importlib.import_module("nives_paquet_debits.opnsense")
    s = etat(4000) | {"src": "192.168.9.5", "dst": "192.168.8.1"}
    avant = D.memoire_etats([s | {"bytes": 1000}])
    vus = [dict(s), dict(s)]
    D.octets_frais(avant, vus, True)
    lien = O.build_map(vus, {}, set())["edges"][0]
    assert lien["bytes"] == 4000 and lien["frais"] == 3000
    assert "frais" not in O.build_map([s], {}, set())["edges"][0]


def test_net_map_rend_le_compte_de_connexions_d_opnsense():
    source = (_F.parent / "__init__.py").read_text()
    # Le total que dit OPNsense ; `states` ne compte que les lignes lues et retenues.
    assert 'out["states_total"] = rules_total(states_body)' in source

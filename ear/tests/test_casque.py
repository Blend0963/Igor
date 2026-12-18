"""Le casque Bluetooth depuis le mur : commandes simulées (jamais de vrai pactl ni bluetoothctl)."""
import json

import pytest

from igor_ear import casque
from test_sound import HEADSET, PHONE, FakeSystem, make
from test_sound_api import AUTH, IP, TOKEN, FakeWpctl, call
from igor_ear.sound_api import Api

MAC = "00:11:22:33:44:55"
PAIRED_HEADSET = HEADSET.replace("Paired: no", "Paired: yes")


class Systeme(FakeSystem):
    """FakeSystem plus les sorties de PipeWire : l'égaliseur, la Xonar, un casque."""

    def __init__(self):
        super().__init__()
        self.casque_branche = False
        self.sortie = 1            # l'index de la sortie où va l'égaliseur
        self.moves = []

    def sinks(self):
        out = [{"index": 1, "name": "alsa_output.pci-0000_01_00.0.analog-stereo"},
               {"index": 2, "name": "igor_egaliseur"}]
        if self.casque_branche:
            out.append({"index": 3, "name": "bluez_output.00_11_22_33_44_55.1"})
        return out

    def run(self, cmd, timeout=10):
        if cmd[:1] == ["pactl"]:
            if cmd[1:] == ["-f", "json", "list", "sinks"]:
                self.calls.append(list(cmd))
                return True, json.dumps(self.sinks())
            if cmd[1:] == ["-f", "json", "list", "sink-inputs"]:
                self.calls.append(list(cmd))
                return True, json.dumps([
                    {"index": 7, "sink": self.sortie, "properties": {
                        "node.name": "igor_egaliseur.sortie",
                        "target.object": "alsa_output.pci-0000_01_00.0.analog-stereo"}},
                    {"index": 42, "sink": 1, "owner_module": "", "properties": {"node.name": "output.loopback-1"}},
                ])
            if cmd[1] == "move-sink-input":
                self.calls.append(list(cmd))
                assert cmd[2] == "7"
                self.moves.append(cmd[3])
                self.sortie = next(s["index"] for s in self.sinks() if s["name"] == cmd[3])
                return True, ""
        if cmd[:2] == ["bluetoothctl", "connect"] and cmd[2] in self.devices:
            self.casque_branche = True
        if cmd[:2] == ["bluetoothctl", "disconnect"]:
            self.casque_branche = False
        return super().run(cmd, timeout)


@pytest.fixture
def env():
    so, _, _, _ = make()
    system = Systeme()
    so.run = system.run
    system.devices[MAC] = PAIRED_HEADSET
    system.paired.add(MAC)
    return so, system


def test_les_casques_appaires_sont_listes_sans_le_telephone(env):
    so, system = env
    system.devices["AA:BB:CC:DD:EE:01"] = PHONE
    system.paired.add("AA:BB:CC:DD:EE:01")
    assert casque.appaires(so) == [{"mac": MAC, "nom": "Casque d'essai", "connecte": False}]
    system.connected.add(MAC)
    assert casque.appaires(so)[0]["connecte"] is True


def test_au_plus_huit_appareils(env):
    so, system = env
    for i in range(12):
        mac = f"00:11:22:33:44:{i:02X}"
        system.devices[mac] = PAIRED_HEADSET.replace(MAC, mac)
        system.paired.add(mac)
    assert len(casque.appaires(so)) == casque.APPAREILS_MAX == 8


def test_connecter_branche_le_casque_et_y_envoie_tout_le_son(env):
    so, system = env
    assert casque.connecter(so, MAC) is True
    assert MAC in system.connected
    assert system.moves == ["bluez_output.00_11_22_33_44_55.1"]
    assert casque.sortie(so) == "casque"


def test_connecter_refuse_une_adresse_mal_formee_ou_inconnue(env):
    so, system = env
    with pytest.raises(ValueError):
        casque.connecter(so, "00:11:22:33:44")
    with pytest.raises(ValueError):
        casque.connecter(so, "00:11:22:33:44:55; reboot")
    with pytest.raises(ValueError):
        casque.connecter(so, "AA:BB:CC:DD:EE:09")  # pas appairé
    system.devices["AA:BB:CC:DD:EE:01"] = PHONE
    system.paired.add("AA:BB:CC:DD:EE:01")
    with pytest.raises(ValueError):
        casque.connecter(so, "AA:BB:CC:DD:EE:01")  # appairé, mais pas un casque
    assert not system.connected and not system.moves


def test_retour_aux_enceintes_vers_la_cible_de_l_egaliseur(env):
    so, system = env
    casque.connecter(so, MAC)
    assert casque.basculer(so, "enceintes") is True
    assert system.moves[-1] == "alsa_output.pci-0000_01_00.0.analog-stereo"
    assert casque.sortie(so) == "enceintes"


def test_forcer_le_casque_sans_casque_branche_echoue(env):
    so, system = env
    assert casque.basculer(so, "casque") is False
    assert not system.moves


def test_deconnecter_ramene_le_son_aux_enceintes(env):
    so, system = env
    casque.connecter(so, MAC)
    casque.deconnecter(so)
    assert system.moves[-1].startswith("alsa_output.")
    assert not system.connected


def test_sans_egaliseur_rien_n_est_deplace(env):
    so, system = env
    real = system.run

    def sans(cmd, timeout=10):
        if cmd[1:] == ["-f", "json", "list", "sink-inputs"]:
            return True, "[]"
        return real(cmd, timeout)

    so.run = sans
    system.casque_branche = True
    assert casque.basculer(so, "casque") is False
    assert casque.sortie(so) is None


# ----- par l'API -----
@pytest.fixture
def api(env):
    so, system = env
    w = FakeWpctl(system)
    so.run = w.run
    return Api(so, TOKEN, [IP]), so, system


def test_api_liste_les_appareils_et_connecte(api):
    a, so, system = api
    code, out = call(a, "GET", "/son")
    assert code == 200
    assert out["bluetooth"]["appareils"] == [{"mac": MAC, "nom": "Casque d'essai", "connecte": False}]
    code, out = call(a, "POST", "/son/bluetooth", {"action": "connecter", "appareil": MAC})
    assert code == 200 and out["general"]["sortie"] == "casque"
    assert out["bluetooth"]["appareils"][0]["connecte"] is True


def test_api_force_la_sortie(api):
    a, so, system = api
    call(a, "POST", "/son/bluetooth", {"action": "connecter", "appareil": MAC})
    code, out = call(a, "POST", "/son/bluetooth", {"action": "enceintes"})
    assert code == 200 and out["general"]["sortie"] == "enceintes"
    code, out = call(a, "POST", "/son/bluetooth", {"action": "casque"})
    assert code == 200 and out["general"]["sortie"] == "casque"


@pytest.mark.parametrize("body", [
    {"action": "connecter"},
    {"action": "connecter", "appareil": 3},
    {"action": "connecter", "appareil": "pas une adresse"},
    {"action": "connecter", "appareil": "AA:BB:CC:DD:EE:09"},
    {"action": "allumer", "appareil": MAC},
    {"action": "casque", "appareil": MAC},
])
def test_api_corps_refuses(api, body):
    a, so, system = api
    assert call(a, "POST", "/son/bluetooth", body)[0] == 400
    assert not system.connected


def test_api_casque_sans_casque_est_502(api):
    a, so, system = api
    assert call(a, "POST", "/son/bluetooth", {"action": "casque"})[0] == 502

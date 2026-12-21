"""L'appli Bluetooth du mur : rechercher, appairer, connecter, oublier, sur l'adaptateur
des casques seulement, et le son toujours en qualité musique (A2DP).
Commandes simulées : un faux BlueZ par D-Bus (busctl) et un faux PipeWire (pactl)."""
import json

import pytest

from igor_ear import appli_bt
from test_sound import make

TEL_AD = "18:69:45:F3:3D:8B"   # l'adaptateur du téléphone
CAS_AD = "00:1A:7D:DA:71:13"   # l'adaptateur des casques
CASQUE = "00:11:22:33:44:55"
NOUVEAU = "00:11:22:33:44:66"
CLAVIER = "00:11:22:33:44:77"
TEL = "AA:BB:CC:DD:EE:01"
A2DP = "0000110b-0000-1000-8000-00805f9b34fb"
HFP = "0000111e-0000-1000-8000-00805f9b34fb"
HID = "00001124-0000-1000-8000-00805f9b34fb"
HFP_AG = "0000111f-0000-1000-8000-00805f9b34fb"


def v(t, d):
    return {"type": t, "data": d}


def _q(x):
    """Une chaîne comme busctl l'écrit : entre guillemets, échappée, octets non ASCII en octal."""
    out = []
    for b in x.encode("utf-8"):
        c = chr(b)
        out.append({'"': '\\"', "\\": "\\\\", "\n": "\\n", "\t": "\\t"}.get(c) or (c if 32 <= b < 127 else "\\%03o" % b))
    return '"' + "".join(out) + '"'


def _val_texte(t, d):
    if t in ("s", "o", "g"):
        return _q(d)
    if t == "b":
        return "true" if d else "false"
    if t in "ynqiuxt":
        return str(d)
    if t == "as":
        return " ".join([str(len(d))] + [_q(x) for x in d])
    if t == "a{qv}":   # données fabricant : {id: ("ay", [octets])}
        return " ".join([str(len(d))] + [f"{k} ay {len(o)} " + " ".join(map(str, o)) for k, o in d.items()])
    raise AssertionError(t)


def texte_busctl(objs):
    """GetManagedObjects comme `busctl call` sans --json l'écrit."""
    parts = ["a{oa{sa{sv}}}", str(len(objs))]
    for path, ifaces in objs.items():
        parts += [_q(path), str(len(ifaces))]
        for iface, props in ifaces.items():
            parts += [_q(iface), str(len(props))]
            for k, var in props.items():
                parts += [_q(k), var["type"], _val_texte(var["type"], var["data"])]
    return " ".join(parts) + "\n"


class Bluez:
    """BlueZ et PipeWire, simulés : hci0 = téléphone, hci1 = casques."""

    def __init__(self):
        self.calls = []
        self.adapters = {"/org/bluez/hci0": [TEL_AD, True], "/org/bluez/hci1": [CAS_AD, True]}
        self.devs = {}       # chemin -> dict de propriétés simples
        self.profil = {}     # mac -> profil actif de la carte
        self.codec = "aac"
        self.sortie = 1
        self.moves = []
        self.fail = set()
        self.json_casse = False   # busctl --json refuse (données fabricant a{qv}, systemd ≤ 255)

    def ajoute(self, ad, mac, nom, uuids, classe=None, icone=None, paired=False, connected=False, rssi=None, batterie=None):
        path = ad + "/dev_" + mac.replace(":", "_")
        self.devs[path] = {"Address": mac, "Name": nom, "Alias": nom, "UUIDs": uuids, "Class": classe, "Icon": icone,
                           "Paired": paired, "Connected": connected, "RSSI": rssi, "Adapter": ad, "Batterie": batterie}
        return path

    def objets(self):
        out = {"/org/bluez": {"org.bluez.AgentManager1": {}}}
        for path, (mac, on) in self.adapters.items():
            out[path] = {"org.bluez.Adapter1": {"Address": v("s", mac), "Powered": v("b", on)}}
        for path, d in self.devs.items():
            props = {"Address": v("s", d["Address"]), "Name": v("s", d["Name"]), "Alias": v("s", d["Alias"]),
                     "UUIDs": v("as", d["UUIDs"]), "Paired": v("b", d["Paired"]), "Connected": v("b", d["Connected"]),
                     "Adapter": v("o", d["Adapter"])}
            if d["Class"] is not None:
                props["Class"] = v("u", d["Class"])
            if d["Icon"]:
                props["Icon"] = v("s", d["Icon"])
            if d["RSSI"] is not None:
                props["RSSI"] = v("n", d["RSSI"])
            if d.get("Fabricant"):
                props["ManufacturerData"] = v("a{qv}", d["Fabricant"])
            ifaces = {"org.bluez.Device1": props}
            if d["Batterie"] is not None:
                ifaces["org.bluez.Battery1"] = {"Percentage": v("y", d["Batterie"])}
            out[path] = ifaces
        return out

    def cartes(self):
        out = []
        for path, d in self.devs.items():
            if d["Connected"] and d["Adapter"] == "/org/bluez/hci1":
                mac = d["Address"].replace(":", "_")
                out.append({"name": "bluez_card." + mac, "active_profile": self.profil.get(d["Address"], "a2dp-sink"),
                            "profiles": {"off": {"available": True}, "a2dp-sink": {"available": True},
                                         "a2dp-sink-sbc": {"available": True},
                                         "headset-head-unit": {"available": True}}})
        return out

    def sinks(self):
        out = [{"index": 1, "name": "alsa_output.pci-0000_01_00.0.analog-stereo", "properties": {}},
               {"index": 2, "name": "igor_egaliseur", "properties": {}}]
        for i, c in enumerate(self.cartes()):
            mac = c["name"].split(".", 1)[1]
            prof = c["active_profile"]
            codec = self.codec if prof.startswith("a2dp") else "msbc"
            out.append({"index": 10 + i, "name": f"bluez_output.{mac}.1", "properties": {"api.bluez5.codec": codec}})
        return out

    def run(self, cmd, timeout=10):
        self.calls.append(list(cmd))
        assert isinstance(cmd, list) and all(isinstance(c, str) for c in cmd)
        if cmd[0] == "busctl":
            args = [c for c in cmd[1:] if not c.startswith("--")]
            if args[0] in self.fail:
                return False, ""
            if args == ["call", "org.bluez", "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects"]:
                if "--json=short" not in cmd:
                    return True, texte_busctl(self.objets())
                if self.json_casse:
                    return False, ""
                return True, json.dumps({"type": "a{oa{sa{sv}}}", "data": [self.objets()]})
            if args[0] == "set-property":
                path, iface, prop, _, val = args[2:7]
                if iface == "org.bluez.Adapter1" and prop == "Powered":
                    self.adapters[path][1] = val == "true"
                    return True, ""
                if iface == "org.bluez.Device1" and prop == "Trusted":
                    self.devs[path]["Trusted"] = val == "true"
                    return True, ""
            if args[0] == "call" and args[3] == "org.bluez.Device1":
                path, meth = args[2], args[4]
                d = self.devs[path]
                if meth in self.fail:
                    return False, ""
                if meth == "Connect":
                    d["Connected"] = True
                elif meth == "Disconnect":
                    d["Connected"] = False
                elif meth == "Pair":
                    d["Paired"] = True
                    d["UUIDs"] = d.get("UUIDs_apres", d["UUIDs"])
                return True, ""
            if args[0] == "call" and args[3:5] == ["org.bluez.Adapter1", "RemoveDevice"]:
                del self.devs[args[6]]
                return True, ""
        if cmd[0] == "bluetoothctl":
            return False, ""   # l'ancien chemin (Home Assistant) : rien ici
        if cmd[0] == "pactl":
            if cmd[1:] == ["-f", "json", "list", "cards"]:
                return True, json.dumps(self.cartes())
            if cmd[1:] == ["-f", "json", "list", "sinks"]:
                return True, json.dumps(self.sinks())
            if cmd[1:] == ["-f", "json", "list", "sink-inputs"]:
                return True, json.dumps([{"index": 7, "sink": self.sortie, "properties": {
                    "node.name": "igor_egaliseur.sortie", "target.object": "alsa_output.pci-0000_01_00.0.analog-stereo"}}])
            if cmd[1] == "move-sink-input":
                self.moves.append(cmd[3])
                self.sortie = next(s["index"] for s in self.sinks() if s["name"] == cmd[3])
                return True, ""
            if cmd[1] == "set-card-profile":
                mac = cmd[2].split(".", 1)[1].replace("_", ":")
                self.profil[mac] = cmd[3]
                return True, ""
            if cmd[1:] == ["list", "short", "modules"]:
                return True, ""   # pas de boucle de la télé ici
        raise AssertionError(f"commande inattendue {cmd}")


class Recherche:
    """Le bluetoothctl de la recherche : ce qu'on lui écrit."""

    def __init__(self):
        self.ecrit = []
        self.fini = False

    def ecrire(self, texte):
        self.ecrit.append(texte)

    def arreter(self):
        self.fini = True


@pytest.fixture
def env(tmp_path, monkeypatch):
    so, _, _, clock = make()
    bz = Bluez()
    so.run = bz.run
    monkeypatch.setattr(appli_bt, "FICHIER_TELEPHONE", tmp_path / "adaptateur-telephone")
    # Le téléphone, appairé sur son adaptateur : ce n'est pas celui des casques.
    bz.ajoute("/org/bluez/hci0", TEL, "Pixel", [HFP_AG], classe=0x5A020C, paired=True, connected=True)
    bz.ajoute("/org/bluez/hci1", CASQUE, "Casque d'essai", [A2DP, HFP], classe=0x240404, paired=True, batterie=80)
    return so, bz, clock


def test_l_adaptateur_des_casques_est_celui_sans_telephone(env):
    so, bz, _ = env
    assert appli_bt.adaptateur(so, appli_bt.objets(so)) == ("/org/bluez/hci1", CAS_AD)


def test_l_adaptateur_regle_l_emporte(env):
    so, bz, _ = env
    so.s.adaptateur_casques = TEL_AD
    assert appli_bt.adaptateur(so, appli_bt.objets(so))[1] == TEL_AD
    so.s.adaptateur_casques = "00:00:00:00:00:09"   # absent : aucun, jamais un autre
    assert appli_bt.adaptateur(so, appli_bt.objets(so)) is None


def test_le_fichier_du_telephone_ecarte_son_adaptateur(env):
    so, bz, _ = env
    for d in list(bz.devs):
        if bz.devs[d]["Address"] == TEL:
            del bz.devs[d]                          # plus de téléphone appairé à voir
    assert appli_bt.adaptateur(so, appli_bt.objets(so)) is None   # deux adaptateurs : ambigu
    appli_bt.FICHIER_TELEPHONE.write_text(TEL_AD.lower() + "\n")
    assert appli_bt.adaptateur(so, appli_bt.objets(so))[1] == CAS_AD


def test_un_seul_adaptateur_est_le_bon(env):
    so, bz, _ = env
    del bz.adapters["/org/bluez/hci0"]
    bz.devs = {p: d for p, d in bz.devs.items() if d["Adapter"] != "/org/bluez/hci0"}
    assert appli_bt.adaptateur(so, appli_bt.objets(so))[1] == CAS_AD


def test_l_etat_ne_montre_que_les_casques_de_leur_adaptateur(env):
    so, bz, _ = env
    bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enceinte", [A2DP], classe=0x240414, rssi=-60)
    bz.ajoute("/org/bluez/hci1", CLAVIER, "Clavier", [HID, A2DP], classe=0x240404, rssi=-40)
    bz.ajoute("/org/bluez/hci0", "00:11:22:33:44:88", "Casque sur l'autre", [A2DP], classe=0x240404, rssi=-30)
    e = appli_bt.etat(so)
    assert e["adaptateur"] is True and e["actif"] is True
    assert e["connus"] == [{"mac": CASQUE, "nom": "Casque d'essai", "connecte": False, "batterie": 80}]
    assert e["trouves"] == [{"mac": NOUVEAU, "nom": "Enceinte", "signal": -60}]
    assert e["recherche"] is False and e["qualite"] is None


def test_sans_adaptateur_l_etat_le_dit(env):
    so, bz, _ = env
    so.s.adaptateur_casques = "00:00:00:00:00:09"
    e = appli_bt.etat(so)
    assert e == {"adaptateur": False, "actif": False, "recherche": False, "connus": [], "trouves": [], "qualite": None}


def test_rechercher_choisit_l_adaptateur_et_s_arrete_seul(env, monkeypatch):
    so, bz, clock = env
    r = Recherche()
    monkeypatch.setattr(appli_bt, "lancer_bluetoothctl", lambda: r)
    lance = []
    monkeypatch.setattr(appli_bt, "en_fond", lambda f: lance.append(f))
    assert appli_bt.rechercher(so) is True
    assert r.ecrit == [f"select {CAS_AD}\n", "scan on\n"]
    assert appli_bt.etat(so)["recherche"] is True
    assert appli_bt.rechercher(so) is True        # déjà en cours : rien de plus
    assert len(lance) == 1
    lance[0]()                                     # le fil : attend, puis arrête
    assert r.ecrit[-2:] == ["scan off\n", "quit\n"] and r.fini
    assert appli_bt.etat(so)["recherche"] is False


def test_appairer_un_casque_trouve_le_connecte_en_musique(env):
    so, bz, _ = env
    bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enceinte", [A2DP], classe=0x240414, rssi=-60)
    assert appli_bt.appairer(so, NOUVEAU.lower()) is True
    d = bz.devs["/org/bluez/hci1/dev_00_11_22_33_44_66"]
    assert d["Paired"] and d["Trusted"] and d["Connected"]
    assert bz.moves == ["bluez_output.00_11_22_33_44_66.1"]
    pair = next(c for c in bz.calls if "Pair" in c)
    assert pair[:2] == ["busctl", "--timeout=40"]


def test_appairer_refuse_un_clavier_un_inconnu_ou_l_autre_adaptateur(env):
    so, bz, _ = env
    bz.ajoute("/org/bluez/hci1", CLAVIER, "Clavier", [HID, A2DP], classe=0x240404, rssi=-40)
    bz.ajoute("/org/bluez/hci0", NOUVEAU, "Enceinte", [A2DP], classe=0x240414, rssi=-60)
    for mac in (CLAVIER, NOUVEAU, "00:11:22:33:44:99", "00:11:22:33:44", CASQUE):
        with pytest.raises(ValueError):
            appli_bt.appairer(so, mac)
    assert not any("Pair" in c for c in bz.calls)


def test_un_appareil_qui_se_revele_clavier_une_fois_appaire_est_retire(env):
    so, bz, _ = env
    p = bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enceinte", [A2DP], classe=0x240414, rssi=-60)
    bz.devs[p]["UUIDs_apres"] = [A2DP, HID]
    assert appli_bt.appairer(so, NOUVEAU) is False
    assert p not in bz.devs
    assert not any("Trusted" in c for c in bz.calls)


def test_connecter_impose_la_musique_et_y_envoie_le_son(env):
    so, bz, _ = env
    bz.profil[CASQUE] = "headset-head-unit"   # le casque arrive en mains-libres
    assert appli_bt.connecter(so, CASQUE) is True
    assert bz.profil[CASQUE] == "a2dp-sink"
    assert bz.moves == ["bluez_output.00_11_22_33_44_55.1"]
    assert appli_bt.etat(so)["qualite"] == {"profil": "musique", "codec": "AAC"}


def test_connecter_refuse_un_inconnu_ou_un_appareil_d_un_autre_adaptateur(env):
    so, bz, _ = env
    for mac in (TEL, "00:11:22:33:44:99", "x"):
        with pytest.raises(ValueError):
            appli_bt.connecter(so, mac)


def test_la_garde_remet_la_musique_mais_ne_touche_jamais_au_telephone(env):
    so, bz, _ = env
    appli_bt.connecter(so, CASQUE)
    bz.profil[CASQUE] = "headset-head-unit"
    assert appli_bt.etat(so)["qualite"]["profil"] == "telephone"
    assert appli_bt.garder_musique(so) == 1
    assert bz.profil[CASQUE] == "a2dp-sink"
    assert appli_bt.garder_musique(so) == 0
    assert not any(c[:2] == ["pactl", "set-card-profile"] and TEL.replace(":", "_") in c[2] for c in bz.calls)


def test_oublier_ramene_le_son_puis_retire_l_appareil(env):
    so, bz, _ = env
    appli_bt.connecter(so, CASQUE)
    assert appli_bt.oublier(so, CASQUE) is True
    assert bz.moves[-1].startswith("alsa_output.")
    assert "/org/bluez/hci1/dev_00_11_22_33_44_55" not in bz.devs
    with pytest.raises(ValueError):
        appli_bt.oublier(so, TEL)                # jamais un appareil de l'autre adaptateur


def test_deconnecter_un_casque(env):
    so, bz, _ = env
    appli_bt.connecter(so, CASQUE)
    assert appli_bt.deconnecter(so, CASQUE) is True
    assert bz.moves[-1].startswith("alsa_output.")
    assert appli_bt.etat(so)["connus"][0]["connecte"] is False


def test_allumer_et_eteindre_l_adaptateur_des_casques_seulement(env):
    so, bz, _ = env
    assert appli_bt.allumer(so, False) is True
    assert bz.adapters["/org/bluez/hci1"][1] is False and bz.adapters["/org/bluez/hci0"][1] is True


def test_un_nom_d_appareil_est_nettoye_et_coupe(env):
    so, bz, _ = env
    bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enc\x07einte\n" + "x" * 200, [A2DP], classe=0x240414, rssi=-60)
    nom = appli_bt.etat(so)["trouves"][0]["nom"]
    assert "\n" not in nom and "\x07" not in nom and len(nom) <= 60


def test_un_objets_illisible_ne_casse_rien(env):
    so, bz, _ = env
    so.run = lambda cmd, timeout=10: (True, "pas du json")
    assert appli_bt.etat(so)["adaptateur"] is False


# ----- par l'API du son -----
@pytest.fixture
def api(env, monkeypatch):
    from test_sound_api import FakeWpctl
    from igor_ear.sound_api import Api
    so, bz, clock = env
    w = FakeWpctl(bz)
    so.run = w.run
    monkeypatch.setattr("igor_ear.sound_api.lire_volume_igor", lambda: 100)
    return Api(so, "t" * 40, ["192.0.2.1"]), so, bz


def appel(a, method, path, body=None):
    from test_sound_api import call
    return call(a, method, path, body)


def test_api_etat_avec_l_appli(api):
    a, so, bz = api
    bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enceinte", [A2DP], classe=0x240414, rssi=-60)
    code, out = appel(a, "GET", "/son")
    assert code == 200
    b = out["bluetooth"]
    assert b["adaptateur"] is True and b["recherche"] is False and b["qualite"] is None
    assert b["appareils"][0]["mac"] == CASQUE and b["trouves"][0]["mac"] == NOUVEAU


def test_api_appairer_puis_oublier(api):
    a, so, bz = api
    bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enceinte", [A2DP], classe=0x240414, rssi=-60)
    code, out = appel(a, "POST", "/son/bluetooth", {"action": "appairer", "appareil": NOUVEAU})
    assert code == 200 and out["general"]["sortie"] == "casque"
    code, out = appel(a, "POST", "/son/bluetooth", {"action": "oublier", "appareil": NOUVEAU})
    assert code == 200 and all(x["mac"] != NOUVEAU for x in out["bluetooth"]["appareils"])


@pytest.mark.parametrize("body", [
    {"action": "oublier"},
    {"action": "oublier", "appareil": TEL},
    {"action": "appairer", "appareil": CLAVIER},
    {"action": "rechercher", "appareil": CASQUE},
    {"action": "musique", "appareil": CASQUE},
    {"action": "connecter", "appareil": CASQUE, "x": 1},
])
def test_api_refuse(api, body):
    a, so, bz = api
    bz.ajoute("/org/bluez/hci1", CLAVIER, "Clavier", [HID, A2DP], classe=0x240404, rssi=-40)
    assert appel(a, "POST", "/son/bluetooth", body)[0] == 400


def test_api_musique_remet_la_qualite(api):
    a, so, bz = api
    appel(a, "POST", "/son/bluetooth", {"action": "connecter", "appareil": CASQUE})
    bz.profil[CASQUE] = "headset-head-unit"
    code, out = appel(a, "POST", "/son/bluetooth", {"action": "musique"})
    assert code == 200 and out["bluetooth"]["qualite"]["profil"] == "musique"


# ----- busctl --json refusé (21 déc. 2026, vm-son) -----
# systemd 255 : `busctl --json` échoue (« Failed to create new json object ») dès qu'un appareil
# découvert porte des données fabricant (a{qv} : clés entières). Igor relit alors la sortie texte.
VRAI_TEXTE = ('a{oa{sa{sv}}} 2 "/org/bluez/hci0" 1 "org.bluez.Adapter1" 3 "Address" s "18:69:45:F3:3D:8B" '
              '"Powered" b true "Name" s "vm-son \\"#1\\" \\\\ \\303\\251\\nx" '
              '"/org/bluez/hci0/dev_AA_BB_CC_DD_EE_01" 2 "org.bluez.Device1" 5 "Address" s "AA:BB:CC:DD:EE:01" '
              '"Class" u 2360344 "RSSI" n -61 "ManufacturerData" a{qv} 1 76 ay 2 1 2 '
              '"ServiceData" a{sv} 1 "0000fe2c-0000-1000-8000-00805f9b34fb" ay 1 0 "org.bluez.Battery1" 1 "Percentage" y 80\n')


def test_texte_de_busctl_lu():
    objs = appli_bt.lire_texte_busctl(VRAI_TEXTE)
    ad = objs["/org/bluez/hci0"]["org.bluez.Adapter1"]
    assert ad["Address"] == "18:69:45:F3:3D:8B" and ad["Powered"] is True
    assert ad["Name"] == 'vm-son "#1" \\ é\nx'
    dev = objs["/org/bluez/hci0/dev_AA_BB_CC_DD_EE_01"]
    assert dev["org.bluez.Device1"]["Class"] == 2360344 and dev["org.bluez.Device1"]["RSSI"] == -61
    assert dev["org.bluez.Device1"]["ManufacturerData"] == {76: [1, 2]}
    assert dev["org.bluez.Battery1"]["Percentage"] == 80


@pytest.mark.parametrize("texte", ["", "rien", 'a{oa{sa{sv}}} 2 "/x" 1', 'a{oa{sa{sv}}} 1 "/x" 1 "i" 1 "k" zz 3',
                                   'a{oa{sa{sv}}} 99999999 "/x"', 'a{oa{sa{sv}}} 1 "/x 0'])
def test_texte_de_busctl_illisible_donne_vide(texte):
    assert appli_bt.lire_texte_busctl(texte) == {}


def test_json_refuse_l_adaptateur_reste_trouve(env):
    so, bz, _ = env
    bz.json_casse = True
    bz.ajoute("/org/bluez/hci1", NOUVEAU, "Enceinte voisine", [A2DP], classe=0x240414, rssi=-70, )
    bz.devs["/org/bluez/hci1/dev_" + NOUVEAU.replace(":", "_")]["Fabricant"] = {76: [1, 2, 3]}
    objs = appli_bt.objets(so)
    assert appli_bt.adaptateur(so, objs) == ("/org/bluez/hci1", CAS_AD)
    noms = [d["Name"] for d in appli_bt._appareils(objs, "/org/bluez/hci1")]
    assert "Casque d'essai" in noms and "Enceinte voisine" in noms

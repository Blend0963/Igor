"""L'appli Bluetooth du mur : rechercher, appairer, connecter, déconnecter, oublier un
casque ou une enceinte, et garder le son en qualité musique.

**Un seul adaptateur, celui des casques.** vm-son peut en avoir deux : celui du
téléphone (la maison en kit mains-libres) n'est jamais touché. Tout passe donc par
D-Bus (`busctl`), où chaque appareil est rangé sous son adaptateur, et non par
`bluetoothctl`, qui agit sur l'adaptateur « par défaut ». L'adaptateur des casques :
celui du réglage `[sound] adaptateur_casques` (absent : aucun) ; sinon, parmi les
adaptateurs, ceux qui ne sont ni l'adaptateur retenu pour le téléphone
(`~/.config/igor-son/adaptateur-telephone`) ni un adaptateur où un téléphone est
appairé ; s'il en reste exactement un, c'est lui ; sinon aucun (l'écran le dit).

**La recherche** a besoin d'un client qui reste là (BlueZ arrête la recherche quand
son demandeur s'en va) : un `bluetoothctl` à qui l'on écrit `select <adaptateur>`
puis `scan on`, arrêté après 30 s.

**Jamais un clavier ni un téléphone** : un appareil n'est proposé, appairé ou connecté
que s'il est audio par ses profils, sa classe ou son icône, et rien qui dise une
entrée (HID, icône input-, apparence HID, classe hors Audio/Vidéo) ; relu après
l'appairage, et retiré s'il se révèle clavier.

**La qualité musique** : PipeWire peut passer un casque en mains-libres (HFP, son
de téléphone) dès qu'un programme ouvre son micro. Igor n'en a jamais besoin : à la
connexion et toutes les 5 s, la carte d'un casque de cet adaptateur qui n'est pas
en A2DP y est remise (`pactl set-card-profile`). Les cartes des autres adaptateurs
(le téléphone en appel) ne sont jamais touchées.

Chaque commande est une liste d'arguments, sans shell ; un nom d'appareil n'est
jamais que du texte nettoyé.
"""

from __future__ import annotations

import json
import logging
import re
import subprocess
import threading
from pathlib import Path

from . import casque
from .sound import AUDIO_ICONS, AUDIO_MINORS, AUDIO_SINK_UUIDS, MAC, clean_name

log = logging.getLogger("igor-ear")

FICHIER_TELEPHONE = Path("~/.config/igor-son/adaptateur-telephone").expanduser()
RECHERCHE_SECONDES = 30.0
CONNUS_MAX = 8
TROUVES_MAX = 12
NOM_MAX = 60
HID_UUIDS = ("00001124-", "00001812-")
# Profils d'un téléphone (passerelles audio, source A2DP) : un adaptateur qui en a un
# appairé est celui du téléphone.
PHONE_UUIDS = {"111f", "1112", "110a"}
CODECS = {"sbc": "SBC", "sbc_xq": "SBC XQ", "aac": "AAC", "aptx": "aptX", "aptx_hd": "aptX HD",
          "aptx_ll": "aptX LL", "ldac": "LDAC", "lc3": "LC3", "msbc": "mSBC", "cvsd": "CVSD", "faststream": "FastStream"}

_verrou = threading.Lock()


# ----- D-Bus -----
def _val(x):
    return x.get("data") if isinstance(x, dict) and "type" in x else x


APPEL_OBJETS = ["call", "org.bluez", "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects"]


def objets(so) -> dict:
    """{chemin: {interface: {propriété: valeur}}} de BlueZ ; {} si illisible.

    `busctl --json` échoue avec systemd 255 (« Failed to create new json object ») dès qu'un
    appareil découvert porte des données fabricant (`a{qv}` : des clés entières, impossibles en
    JSON) : c'est le cas de presque tous pendant une recherche. On relit alors la sortie texte."""
    ok, out = so.run(["busctl", "--json=short", *APPEL_OBJETS])
    try:
        data = json.loads(out) if ok else None
    except ValueError:
        data = None
    data = data.get("data") if isinstance(data, dict) else None
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        ok, out = so.run(["busctl", *APPEL_OBJETS])
        return lire_texte_busctl(out) if ok else {}
    res = {}
    for path, ifaces in data.items():
        if not isinstance(path, str) or not isinstance(ifaces, dict):
            continue
        res[path] = {i: {k: _val(p) for k, p in props.items()} for i, props in ifaces.items() if isinstance(props, dict)}
    return res


# ----- la sortie texte de busctl (sans --json) -----
# Forme : la signature, puis les valeurs à la suite : un tableau = son nombre puis ses éléments,
# un variant = sa signature puis sa valeur, une chaîne entre guillemets (échappements C, octets
# non ASCII en octal). Lue selon la signature ; au moindre écart : {} (comme un JSON illisible).
class _Illisible(Exception):
    pass


_ECHAPPES = {"n": b"\n", "t": b"\t", "r": b"\r", "a": b"\a", "b": b"\b", "f": b"\f", "v": b"\v"}
_PROFONDEUR_MAX = 16


def _jetons(texte: str) -> list[tuple[bool, str]]:
    """(chaîne entre guillemets ?, texte) pour chaque mot."""
    out, i, n = [], 0, len(texte)
    while i < n:
        c = texte[i]
        if c.isspace():
            i += 1
            continue
        if c != '"':
            j = i
            while j < n and not texte[j].isspace():
                j += 1
            out.append((False, texte[i:j]))
            i = j
            continue
        i, buf = i + 1, bytearray()
        while True:
            if i >= n:
                raise _Illisible
            c = texte[i]
            if c == '"':
                i += 1
                break
            if c != "\\":
                buf += c.encode("utf-8")
                i += 1
                continue
            m = re.match(r"[0-7]{1,3}", texte[i + 1:i + 4])
            if m:
                buf.append(int(m.group(), 8) & 0xFF)
                i += 1 + len(m.group())
            elif i + 1 < n:
                buf += _ECHAPPES.get(texte[i + 1], texte[i + 1].encode("utf-8"))
                i += 2
            else:
                raise _Illisible
        out.append((True, buf.decode("utf-8", "replace")))
    return out


def _fin_type(sig: str, i: int) -> int:
    """L'indice juste après le type complet qui commence en sig[i]."""
    if i >= len(sig):
        raise _Illisible
    c = sig[i]
    if c == "a":
        return _fin_type(sig, i + 1)
    if c in "({":
        fin, j = (")" if c == "(" else "}"), i + 1
        while j < len(sig) and sig[j] != fin:
            j = _fin_type(sig, j)
        if j >= len(sig):
            raise _Illisible
        return j + 1
    if c in "sogbynqiuxthdv":
        return i + 1
    raise _Illisible


def _lire(sig: str, jt: list, pos: int, prof: int = 0):
    """(valeur, position suivante) pour le type complet `sig`."""
    if prof > _PROFONDEUR_MAX or pos >= len(jt):
        raise _Illisible
    cite, mot = jt[pos]
    c = sig[0]
    if c in "sog":
        if not cite:
            raise _Illisible
        return mot, pos + 1
    if cite:
        raise _Illisible
    try:
        if c == "b":
            if mot not in ("true", "false"):
                raise _Illisible
            return mot == "true", pos + 1
        if c in "ynqiuxth":
            return int(mot), pos + 1
        if c == "d":
            return float(mot), pos + 1
        if c == "v":
            if _fin_type(mot, 0) != len(mot):
                raise _Illisible
            return _lire(mot, jt, pos + 1, prof + 1)
        if c == "a":
            nb, pos = int(mot), pos + 1
            if not 0 <= nb <= len(jt) - pos:
                raise _Illisible
            dedans = sig[1:]
            if dedans.startswith("{"):
                k_fin = _fin_type(dedans, 1)
                k_sig, v_sig = dedans[1:k_fin], dedans[k_fin:-1]
                d = {}
                for _ in range(nb):
                    k, pos = _lire(k_sig, jt, pos, prof + 1)
                    d[k], pos = _lire(v_sig, jt, pos, prof + 1)
                return d, pos
            items = []
            for _ in range(nb):
                x, pos = _lire(dedans, jt, pos, prof + 1)
                items.append(x)
            return items, pos
        if c == "(":
            items, j = [], 1
            while sig[j] != ")":
                fin = _fin_type(sig, j)
                x, pos = _lire(sig[j:fin], jt, pos, prof + 1)
                items.append(x)
                j = fin
            return items, pos
    except (ValueError, IndexError):
        raise _Illisible from None
    raise _Illisible


def lire_texte_busctl(texte: str) -> dict:
    """GetManagedObjects lu dans la sortie texte de busctl ; {} si illisible."""
    try:
        jt = _jetons(texte or "")
        if not jt or jt[0] != (False, "a{oa{sa{sv}}}"):
            return {}
        data, pos = _lire("a{oa{sa{sv}}}", jt, 1)
    except (_Illisible, RecursionError):
        return {}
    if pos != len(jt):
        return {}
    return data


def _adaptateurs(objs) -> list[tuple[str, str]]:
    out = []
    for path, ifaces in sorted(objs.items()):
        a = ifaces.get("org.bluez.Adapter1")
        if a and isinstance(a.get("Address"), str) and MAC.fullmatch(a["Address"]):
            out.append((path, a["Address"].upper()))
    return out


def _appareils(objs, apath: str) -> list[dict]:
    out = []
    for path, ifaces in sorted(objs.items()):
        d = ifaces.get("org.bluez.Device1")
        if not d or d.get("Adapter") != apath or not path.startswith(apath + "/dev_"):
            continue
        if not isinstance(d.get("Address"), str) or not MAC.fullmatch(d["Address"]):
            continue
        d = dict(d, _path=path, _batterie=(ifaces.get("org.bluez.Battery1") or {}).get("Percentage"))
        out.append(d)
    return out


def _uuids16(d) -> set[str]:
    out = set()
    for u in d.get("UUIDs") or []:
        if isinstance(u, str) and re.fullmatch(r"[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}", u):
            out.add(u[4:8].lower())
    return out


def _est_telephone(d) -> bool:
    cls = d.get("Class")
    return bool(_uuids16(d) & PHONE_UUIDS) or (isinstance(cls, int) and (cls >> 8) & 0x1F == 2)


def est_audio(d) -> bool:
    """Une sortie audio (casque, enceinte), jamais une entrée ni un téléphone."""
    uu = [u.lower() for u in d.get("UUIDs") or [] if isinstance(u, str)]
    if any(u.startswith(h) for u in uu for h in HID_UUIDS):
        return False
    icon = d.get("Icon") if isinstance(d.get("Icon"), str) else ""
    if icon.startswith("input-"):
        return False
    app = d.get("Appearance")
    if isinstance(app, int) and 0x03C0 <= app <= 0x03CF:
        return False
    cls = d.get("Class")
    if cls is not None and (not isinstance(cls, int) or (cls >> 8) & 0x1F != 4):
        return False
    if _uuids16(d) & AUDIO_SINK_UUIDS:
        return True
    if isinstance(cls, int) and (cls >> 2) & 0x3F in AUDIO_MINORS:
        return True
    return icon in AUDIO_ICONS


def _telephone_retenu() -> str | None:
    try:
        t = FICHIER_TELEPHONE.read_text(encoding="utf-8").strip().upper()
    except (OSError, UnicodeDecodeError):
        return None
    return t if MAC.fullmatch(t) else None


def adaptateur(so, objs) -> tuple[str, str] | None:
    """(chemin, adresse) de l'adaptateur des casques, ou None."""
    ads = _adaptateurs(objs)
    regle = str(getattr(so.s, "adaptateur_casques", "") or "").strip().upper()
    if regle:
        return next((a for a in ads if a[1] == regle), None)
    tel = _telephone_retenu()
    restants = [a for a in ads if a[1] != tel and not any(_est_telephone(d) and d.get("Paired") for d in _appareils(objs, a[0]))]
    return restants[0] if len(restants) == 1 else None


def _nom(d) -> str:
    for k in ("Alias", "Name"):
        n = clean_name(d.get(k) or "")[:NOM_MAX].strip()
        if n:
            return n
    return d["Address"].upper()


# ----- PipeWire : la carte et sa qualité -----
def _pactl_json(so, quoi: str) -> list[dict]:
    ok, out = so.run(["pactl", "-f", "json", "list", quoi])
    try:
        items = json.loads(out) if ok else []
    except ValueError:
        return []
    return [x for x in items if isinstance(x, dict)] if isinstance(items, list) else []


def _carte(so, mac: str) -> dict | None:
    nom = "bluez_card." + mac.upper().replace(":", "_")
    return next((c for c in _pactl_json(so, "cards") if c.get("name") == nom), None)


def _profil(nom: str) -> str | None:
    nom = str(nom or "")
    if nom.startswith("a2dp"):
        return "musique"
    if nom.startswith(("headset", "handsfree")) or "hfp" in nom or "hsp" in nom:
        return "telephone"
    return None


def _codec(so, mac: str) -> str | None:
    debut = "bluez_output." + mac.upper().replace(":", "_")
    for s in _pactl_json(so, "sinks"):
        if str(s.get("name") or "").startswith(debut):
            c = str((s.get("properties") or {}).get("api.bluez5.codec") or "").lower()
            if re.fullmatch(r"[a-z0-9_]{1,16}", c):
                return CODECS.get(c, c.upper())
    return None


def forcer_musique(so, mac: str) -> bool:
    """Met la carte du casque en A2DP. Faux sans carte ou sans profil A2DP."""
    carte = _carte(so, mac)
    if carte is None:
        return False
    profils = carte.get("profiles") if isinstance(carte.get("profiles"), dict) else {}
    dispo = [n for n, p in profils.items() if str(n).startswith("a2dp-sink") and (not isinstance(p, dict) or p.get("available") is not False)]
    if not dispo:
        return False
    cible = "a2dp-sink" if "a2dp-sink" in dispo else sorted(dispo)[0]
    ok, _ = so.run(["pactl", "set-card-profile", carte["name"], cible])
    log.info("Bluetooth: casque remis en qualité musique (%s)", "fait" if ok else "échec")
    return ok


def _branche(so) -> tuple[list[dict], tuple[str, str] | None]:
    objs = objets(so)
    ad = adaptateur(so, objs)
    if ad is None:
        return [], None
    return [d for d in _appareils(objs, ad[0]) if d.get("Paired") and est_audio(d)], ad


def garder_musique(so) -> int:
    """Remet en musique les casques connectés de l'adaptateur qui sont en mains-libres."""
    n = 0
    connus, _ = _branche(so)
    for d in connus:
        if d.get("Connected"):
            carte = _carte(so, d["Address"])
            if carte and _profil(carte.get("active_profile")) == "telephone" and forcer_musique(so, d["Address"]):
                n += 1
    return n


# ----- l'état -----
def etat(so) -> dict:
    objs = objets(so)
    ad = adaptateur(so, objs)
    vide = {"adaptateur": False, "actif": False, "recherche": False, "connus": [], "trouves": [], "qualite": None}
    if ad is None:
        return vide
    powered = (objs.get(ad[0], {}).get("org.bluez.Adapter1") or {}).get("Powered") is True
    connus, trouves, qualite = [], [], None
    for d in _appareils(objs, ad[0]):
        if not est_audio(d):
            continue
        mac = d["Address"].upper()
        if d.get("Paired"):
            if len(connus) < CONNUS_MAX:
                b = d.get("_batterie")
                connus.append({"mac": mac, "nom": _nom(d), "connecte": d.get("Connected") is True,
                               "batterie": b if isinstance(b, int) and 0 <= b <= 100 else None})
            if d.get("Connected") and qualite is None:
                carte = _carte(so, mac)
                if carte:
                    qualite = {"profil": _profil(carte.get("active_profile")), "codec": _codec(so, mac)}
        elif isinstance(d.get("RSSI"), int):
            trouves.append({"mac": mac, "nom": _nom(d), "signal": d["RSSI"]})
    for c in connus:
        if c["batterie"] is None:
            del c["batterie"]
    trouves.sort(key=lambda t: -t["signal"])
    return {"adaptateur": True, "actif": powered, "recherche": getattr(so, "_bt_recherche", None) is not None,
            "connus": connus, "trouves": trouves[:TROUVES_MAX], "qualite": qualite}


# ----- les gestes -----
def _mac(mac) -> str:
    if not isinstance(mac, str) or not MAC.fullmatch(mac):
        raise ValueError("appareil")
    return mac.upper()


def _trouver(so, mac: str, paired: bool) -> tuple[dict, tuple[str, str]]:
    objs = objets(so)
    ad = adaptateur(so, objs)
    if ad is None:
        raise ValueError("adaptateur")
    for d in _appareils(objs, ad[0]):
        if d["Address"].upper() == mac and bool(d.get("Paired")) == paired and est_audio(d):
            return d, ad
    raise ValueError("appareil")


def _device(so, path: str, meth: str, timeout: int = 30) -> bool:
    ok, _ = so.run(["busctl", f"--timeout={timeout}", "call", "org.bluez", path, "org.bluez.Device1", meth], timeout=timeout + 5)
    return ok


def _vers_casque(so, mac: str) -> None:
    # PipeWire crée la carte et la sortie du casque un peu après la connexion.
    for _ in range(10):
        carte = _carte(so, mac)
        if carte is not None:
            if _profil(carte.get("active_profile")) != "musique":
                forcer_musique(so, mac)
            if casque.basculer(so, "casque"):
                return
        so.sleep(0.5)


def allumer(so, on: bool) -> bool:
    objs = objets(so)
    ad = adaptateur(so, objs)
    if ad is None:
        return False
    ok, _ = so.run(["busctl", "set-property", "org.bluez", ad[0], "org.bluez.Adapter1", "Powered", "b",
                    "true" if on else "false"])
    return ok


def lancer_bluetoothctl():
    p = subprocess.Popen(["bluetoothctl"], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, text=True)

    class Client:
        def ecrire(self, texte):
            p.stdin.write(texte)
            p.stdin.flush()

        def arreter(self):
            try:
                p.stdin.close()
                p.wait(timeout=5)
            except Exception:  # noqa: BLE001
                p.kill()
    return Client()


def en_fond(f) -> None:
    threading.Thread(target=f, daemon=True, name="bt-recherche").start()


def rechercher(so) -> bool:
    """Lance 30 s de recherche sur l'adaptateur des casques. Faux sans adaptateur."""
    with _verrou:
        if getattr(so, "_bt_recherche", None) is not None:
            return True
        objs = objets(so)
        ad = adaptateur(so, objs)
        if ad is None:
            return False
        if (objs.get(ad[0], {}).get("org.bluez.Adapter1") or {}).get("Powered") is not True:
            allumer(so, True)
        try:
            client = lancer_bluetoothctl()
            client.ecrire(f"select {ad[1]}\n")
            client.ecrire("scan on\n")
        except Exception as err:  # noqa: BLE001
            log.warning("Bluetooth: recherche impossible (%s)", err.__class__.__name__)
            return False
        so._bt_recherche = client
    log.info("Bluetooth: recherche pendant %.0f s", RECHERCHE_SECONDES)

    def finir():
        try:
            so.sleep(RECHERCHE_SECONDES)
            client.ecrire("scan off\n")
            client.ecrire("quit\n")
        except Exception:  # noqa: BLE001
            pass
        finally:
            client.arreter()
            so._bt_recherche = None
    en_fond(finir)
    return True


def appairer(so, mac) -> bool:
    """Appaire un appareil audio trouvé par la recherche, lui fait confiance, le connecte
    et y envoie le son. ValueError s'il n'est pas un appareil audio trouvé sur l'adaptateur."""
    mac = _mac(mac)
    d, ad = _trouver(so, mac, paired=False)
    path = d["_path"]
    if not _device(so, path, "Pair", 40):
        log.warning("Bluetooth: appairage refusé")
        return False
    objs = objets(so)
    apres = next((x for x in _appareils(objs, ad[0]) if x["_path"] == path), None)
    if apres is None or not est_audio(apres):
        log.warning("Bluetooth: l'appareil n'est pas seulement audio une fois appairé ; retiré")
        so.run(["busctl", "call", "org.bluez", ad[0], "org.bluez.Adapter1", "RemoveDevice", "o", path])
        return False
    so.run(["busctl", "set-property", "org.bluez", path, "org.bluez.Device1", "Trusted", "b", "true"])
    if not _device(so, path, "Connect"):
        log.warning("Bluetooth: appairé, pas connecté")
        return False
    _vers_casque(so, mac)
    log.info("Bluetooth: appareil appairé et connecté")
    return True


def connecter(so, mac) -> bool:
    mac = _mac(mac)
    d, ad = _trouver(so, mac, paired=True)
    if not _device(so, d["_path"], "Connect"):
        log.warning("Bluetooth: casque non connecté")
        return False
    _vers_casque(so, mac)
    return True


def deconnecter(so, mac) -> bool:
    mac = _mac(mac)
    d, _ = _trouver(so, mac, paired=True)
    if casque.sortie(so) == "casque":
        casque.basculer(so, "enceintes")
    return _device(so, d["_path"], "Disconnect")


def oublier(so, mac) -> bool:
    mac = _mac(mac)
    d, ad = _trouver(so, mac, paired=True)
    if d.get("Connected") and casque.sortie(so) == "casque":
        casque.basculer(so, "enceintes")
    ok, _ = so.run(["busctl", "call", "org.bluez", ad[0], "org.bluez.Adapter1", "RemoveDevice", "o", d["_path"]])
    log.info("Bluetooth: appareil %s", "oublié" if ok else "non oublié")
    return ok

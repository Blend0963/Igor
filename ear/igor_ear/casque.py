"""Le casque Bluetooth, depuis le mur : lister les casques appairés, en connecter un,
et envoyer tout le son de la maison dans le casque ou le ramener aux enceintes.

Tout le son passe par la sortie par défaut, l'égaliseur d'Igor (`igor_egaliseur`) ;
son flux de sortie (`igor_egaliseur.sortie`) va normalement à la Xonar (son
`target.object`). Basculer, c'est déplacer ce seul flux (`pactl move-sink-input`)
vers la sortie Bluetooth du casque (`bluez_output.*`), ou le ramener à sa cible.
L'annulation d'écho peut rester : sa référence devient silencieuse quand le son
part dans le casque, ce qui ne gêne pas l'oreille.

Une adresse vient du mur : elle doit être une adresse Bluetooth bien formée, d'un
appareil déjà appairé et audio (jamais un clavier ni un téléphone), sinon ValueError.
"""

from __future__ import annotations

import json
import logging

from .sound import MAC, device_name, is_audio, macs, succeeded

log = logging.getLogger("igor-ear")

APPAREILS_MAX = 8
FLUX_EGALISEUR = "igor_egaliseur.sortie"


def _json(so, what: str) -> list[dict]:
    ok, out = so.run(["pactl", "-f", "json", "list", what])
    try:
        items = json.loads(out) if ok else []
    except ValueError:
        return []
    return [x for x in items if isinstance(x, dict)] if isinstance(items, list) else []


def appaires(so) -> list[dict]:
    """Les appareils audio appairés : {mac, nom, connecte}, 8 au plus."""
    ok, out = so.run(["bluetoothctl", "devices", "Paired"])
    if not ok:
        return []
    ok, conn = so.run(["bluetoothctl", "devices", "Connected"])
    connectes = set(macs(conn)) if ok else set()
    found = []
    for mac in macs(out):
        info = so.info(mac)
        if is_audio(info):
            found.append({"mac": mac.upper(), "nom": device_name(info, mac)[:60], "connecte": mac in connectes})
        if len(found) >= APPAREILS_MAX:
            break
    return found


def _flux(so) -> dict | None:
    for x in _json(so, "sink-inputs"):
        props = x.get("properties") or {}
        if props.get("node.name") == FLUX_EGALISEUR and isinstance(x.get("index"), int):
            return x
    return None


def _cible(sinks: list[dict], flux: dict, vers: str) -> str | None:
    noms = [str(s.get("name") or "") for s in sinks]
    if vers == "casque":
        return next((n for n in noms if n.startswith("bluez_output.")), None)
    target = str((flux.get("properties") or {}).get("target.object") or "")
    if target and target in noms and not target.startswith("bluez_output."):
        return target
    return next((n for n in noms if n.startswith("alsa_output.")), None)


def sortie(so) -> str | None:
    """« casque » ou « enceintes » selon où va l'égaliseur ; None sans égaliseur."""
    flux = _flux(so)
    if flux is None:
        return None
    sink = flux.get("sink")
    for s in _json(so, "sinks"):
        if s.get("index") == sink:
            return "casque" if str(s.get("name") or "").startswith("bluez_output.") else "enceintes"
    return "enceintes"


def basculer(so, vers: str) -> bool:
    """Envoie le son de l'égaliseur vers « casque » ou « enceintes ». Faux si impossible."""
    if vers not in ("casque", "enceintes"):
        raise ValueError("vers")
    flux = _flux(so)
    if flux is None:
        log.warning("Sound: no equaliser stream; output not switched")
        return False
    nom = _cible(_json(so, "sinks"), flux, vers)
    if nom is None:
        log.info("Sound: no %s output to switch to", "headset" if vers == "casque" else "speaker")
        return False
    ok, out = so.run(["pactl", "move-sink-input", str(flux["index"]), nom])
    log.info("Sound: output %s %s", vers, "switched" if ok else "not switched")
    return ok


def connecter(so, mac: str) -> bool:
    """Connecte un casque déjà appairé, puis y envoie le son. ValueError si l'adresse
    n'est pas celle d'un appareil audio appairé."""
    if not isinstance(mac, str) or not MAC.fullmatch(mac):
        raise ValueError("appareil")
    mac = mac.upper()
    if mac not in {a["mac"] for a in appaires(so)}:
        raise ValueError("appareil")
    if not so.read_powered():
        so.set_powered(True)
        so.publish_powered()
    if not succeeded(*so.run(["bluetoothctl", "connect", mac], timeout=30)):
        log.warning("Sound: headset not connected")
        return False
    # PipeWire crée la sortie du casque un peu après la connexion.
    for _ in range(10):
        if basculer(so, "casque"):
            break
        so.sleep(0.5)
    so.publish_device(force=True)
    return True


def deconnecter(so) -> None:
    """Ramène le son aux enceintes, puis déconnecte les appareils audio."""
    if sortie(so) == "casque":
        basculer(so, "enceintes")
    so.disconnect()

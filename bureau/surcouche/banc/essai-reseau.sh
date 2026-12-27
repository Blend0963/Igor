#!/usr/bin/env bash
# Essai des listes Wi-Fi et Bluetooth : le vrai code de la surcouche (services/reel/ReseauReel.qml) face à un faux
# NetworkManager et un faux BlueZ (python-dbusmock) sur un bus à part. Les listes doivent se remplir, un réseau
# inconnu doit partir avec son mot de passe, et ce mot de passe ne doit apparaître dans aucun journal de la surcouche.
#   bash bureau/surcouche/banc/essai-reseau.sh        # va chercher ses outils tout seul
# Ce que cet essai ne dit pas : une vraie carte Wi-Fi, un vrai refus de mot de passe, un vrai appairage.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"
if [ -z "${IGOR_ESSAI_OUTILS:-}" ]; then
    py="$(nix build --no-link --print-out-paths --impure --expr 'with (builtins.getFlake "nixpkgs").legacyPackages.${builtins.currentSystem}; python3.withPackages (p: [ p.python-dbusmock ])')" || exit 2
    exec env IGOR_ESSAI_OUTILS=1 PATH="$py/bin:$PATH" nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#dbus -c bash "$0"
fi
reel="$ici/../services/reel"
t="$(mktemp -d)"; pids=""
fin() { for p in $pids; do kill "$p" 2>/dev/null; done; rm -rf "$t"; }
[ -n "${GARDE:-}" ] && echo "$t" || trap fin EXIT
export XDG_RUNTIME_DIR="$t/run" HOME="$t/home" XDG_CACHE_HOME="$t/cache" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state"
mkdir -p "$XDG_RUNTIME_DIR" "$HOME"; chmod 700 "$XDG_RUNTIME_DIR"
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland LC_ALL=C.UTF-8
cat > "$t/bus.conf" <<XML
<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>unix:path=$t/bus</listen><auth>EXTERNAL</auth><policy context="default"><allow send_destination="*" eavesdrop="true"/><allow receive_sender="*"/><allow eavesdrop="true"/><allow own="*"/><allow user="*"/></policy></busconfig>
XML
dbus-daemon --config-file="$t/bus.conf" --nofork > "$t/bus.log" 2>&1 & pids="$pids $!"; sleep 1
export DBUS_SYSTEM_BUS_ADDRESS="unix:path=$t/bus" DBUS_SESSION_BUS_ADDRESS="unix:path=$t/bus"
python3 -m dbusmock --system --template networkmanager > "$t/nm.log" 2>&1 & pids="$pids $!"
python3 -m dbusmock --system --template bluez5 > "$t/bt.log" 2>&1 & pids="$pids $!"
sleep 2
python3 - <<'PY' || exit 1
import dbus
b = dbus.SystemBus()
M = 'org.freedesktop.DBus.Mock'
nm = dbus.Interface(b.get_object('org.freedesktop.NetworkManager', '/org/freedesktop/NetworkManager'), M)
N = 'org.freedesktop.NetworkManager'
# Ce que Quickshell demande et que le faux NetworkManager n'a pas.
nm.AddMethod(N, 'GetAllDevices', '', 'ao', 'ret = [k for k in objects if "/Devices/" in k]')
w = nm.AddWiFiDevice('w0', 'wlan0', 100)
nm.AddAccessPoint(w, 'ap1', 'Essai-Ferme', '00:00:00:00:00:A1', 2, 2412, 54000, dbus.Byte(80), 0x188)
nm.AddAccessPoint(w, 'ap2', 'Essai-Ouvert', '00:00:00:00:00:A2', 2, 2412, 54000, dbus.Byte(30), 0)
bz = dbus.Interface(b.get_object('org.bluez', '/org/bluez'), 'org.bluez.Mock')
bz.AddAdapter('hci0', 'essai')
bz.AddDevice('hci0', '00:00:00:00:00:B1', 'Casque essai')
PY
printf 'output HEADLESS-1 resolution 800x600\n' > "$t/sway.conf"
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & pids="$pids $!"; sleep 2
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
mkdir -p "$t/q"; cp "$reel/ReseauReel.qml" "$t/q/"
cat > "$t/q/shell.qml" <<'QML'
import QtQuick
import Quickshell
ShellRoot {
    ReseauReel { id: r }
    Timer { interval: 1000; running: true; onTriggered: r.wifiChercher(true) }
    Timer { interval: 3000; running: true; onTriggered: {
        console.log("WIFI " + r.wifiPresent + " " + JSON.stringify(r.wifiReseaux));
        console.log("BT " + r.bluetoothPresent + " " + JSON.stringify(r.btAppareils));
        r.wifiRelier("Essai-Ferme", "phrase-de-l-essai"); } }
    Timer { interval: 5000; running: true; onTriggered: { r.wifiChercher(false); console.log("FIN"); Qt.quit(); } }
}
QML
timeout 15 quickshell -p "$t/q" > "$t/qs.log" 2>&1
grep -E "WIFI|BT |FIN|TypeError|ReferenceError|not defined|Cannot" "$t/qs.log"
code=0
vu() { if grep -q "$1" "$2"; then echo "ok : $3"; else echo "ÉCHEC : $3"; code=1; fi; }
vu 'WIFI true .*"nom":"Essai-Ferme","force":4,"ferme":true' "$t/qs.log" "le réseau fermé est dans la liste, à sa force"
vu '"nom":"Essai-Ouvert","force":2,"ferme":false' "$t/qs.log" "le réseau ouvert est dans la liste"
vu 'BT true .*"nom":"Casque essai"' "$t/qs.log" "l'appareil Bluetooth est dans la liste"
vu 'phrase-de-l-essai' "$t/nm.log" "le mot de passe arrive à NetworkManager"
if grep -q "phrase-de-l-essai" "$t/qs.log"; then echo "ÉCHEC : le mot de passe est dans le journal de la surcouche"; code=1; else echo "ok : le mot de passe n'est pas dans le journal de la surcouche"; fi
if grep -qE "TypeError|ReferenceError" "$t/qs.log"; then echo "ÉCHEC : erreur dans la surcouche"; code=1; fi
[ -n "${VOIR:-}" ] && { tail -30 "$t/qs.log"; tail -15 "$t/nm.log"; tail -5 "$t/bt.log"; }
exit $code

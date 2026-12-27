#!/usr/bin/env bash
# Essai du son réel : un vrai PipeWire et un vrai WirePlumber, sans carte son (une sortie factice à 40 %). La
# surcouche doit lire 40 %, puis régler 70 %, et PipeWire doit le confirmer. C'est l'essai du défaut de la 0.113.0 :
# le volume restait à 0 et ne se réglait pas.
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#pipewire nixpkgs#wireplumber nixpkgs#dbus nixpkgs#pulseaudio \
#     -c bash bureau/surcouche/banc/essai-son.sh
# Ce que cet essai ne dit pas : une vraie carte son, le casque Bluetooth, les touches du clavier elles-mêmes.
set -u
reel="${1:-$(cd "$(dirname "$0")/../services/reel" && pwd)}"   # dossier contenant AudioReel.qml
wp="$(dirname "$(dirname "$(readlink -f "$(command -v wireplumber)")")")"
export XDG_DATA_DIRS="$wp/share"
t="$(mktemp -d)"
export XDG_RUNTIME_DIR="$t/run"; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
export XDG_CACHE_HOME="$t/cache" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state" HOME="$t/home"; mkdir -p "$HOME"
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland LC_ALL=C.UTF-8
pids=""
fin() { for p in $pids; do kill "$p" 2>/dev/null; done; }
trap fin EXIT
dbus-daemon --session --address="unix:path=$XDG_RUNTIME_DIR/bus" --nofork >/dev/null 2>&1 & pids="$pids $!"
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
pipewire > "$t/pw.log" 2>&1 & pids="$pids $!"; sleep 1
wireplumber -c "$wp/share/wireplumber/wireplumber.conf" > "$t/wp.log" 2>&1 & pids="$pids $!"; sleep 2
pipewire-pulse > "$t/pp.log" 2>&1 & pids="$pids $!"; sleep 2
pactl load-module module-null-sink sink_name=factice > "$t/node.log" 2>&1; sleep 2
wpctl set-volume @DEFAULT_AUDIO_SINK@ 40% 2>>"$t/node.log"
printf 'output HEADLESS-1 resolution 800x600\n' > "$t/sway.conf"
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & pids="$pids $!"; sleep 3
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
mkdir -p "$t/q"; cp "$reel/AudioReel.qml" "$t/q/"
cat > "$t/q/shell.qml" <<'QML'
import QtQuick
import Quickshell
ShellRoot {
    AudioReel { id: a }
    Timer { interval: 2500; running: true; onTriggered: { console.log("LU pret=" + a.pret + " volume=" + a.volume.toFixed(2)); a.regler(0.70); } }
    Timer { interval: 4000; running: true; onTriggered: { console.log("APRES volume=" + a.volume.toFixed(2)); Qt.quit(); } }
}
QML
timeout 12 quickshell -p "$t/q" > "$t/qs.log" 2>&1
lu="$(grep -E "LU |APRES |TypeError|ReferenceError|Cannot" "$t/qs.log" | sed 's/^.*qml[^:]*: //')"
echo "$lu"
dit="$(wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>&1)"
echo "PipeWire dit : $dit"
if echo "$lu" | grep -q "LU pret=true volume=0.40" && echo "$lu" | grep -q "APRES volume=0.70" && [ "$dit" = "Volume: 0.70" ]; then
    echo "essai du son : passé"; exit 0
fi
echo "ÉCHEC : le volume n'est pas lu ou pas réglé"; exit 1

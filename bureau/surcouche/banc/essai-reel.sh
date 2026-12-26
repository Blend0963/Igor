#!/usr/bin/env bash
# L'essai « sans démonstration » : la surcouche lit le vrai chemin (fichier d'état et prise) d'un faux service
# d'Igor, on ouvre le volet par un geste, on tape une question au clavier, et l'on vérifie que la prise l'a
# reçue, que la concentration et « faire sonner » passent, et que rien dans le journal ne vient de QML.
#
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim nixpkgs#wtype -c bash bureau/surcouche/banc/essai-reel.sh
#
# Les services du portable (PipeWire, UPower, NetworkManager, BlueZ…) n'existent pas ici : leurs avertissements
# sont attendus, et tout ce qui en dépend doit simplement s'effacer.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; surcouche="$(dirname "$ici")"
t="$(mktemp -d)"
export XDG_RUNTIME_DIR="$t/run"; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
export XDG_CACHE_HOME="$t/cache" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state"
polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null)"
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
  for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done
  echo "<cachedir>$t/cache/fontconfig</cachedir></fontconfig>"; } > "$t/fonts.conf"
export FONTCONFIG_FILE="$t/fonts.conf" LC_ALL=C.UTF-8
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE IGOR_DEMO
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\n' > "$t/sway.conf"
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & S=$!; sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
python3 "$ici/fauxigor.py" > "$t/faux.log" 2>&1 & F=$!; sleep 1
quickshell -p "$surcouche/shell.qml" > "$t/qs.log" 2>&1 & Q=$!; sleep 6
geste() { quickshell -p "$surcouche/shell.qml" ipc call igor "$1"; }
geste volet; sleep 2
wtype -s 800 -d 20 "bonjour Igor" -s 300 -k Return; sleep 4
grim "$ici/captures/reel-conversation.png"
geste concentration; sleep 1
geste telephone; sleep 2
geste reglages; sleep 2
grim "$ici/captures/reel-rapide.png"
kill $Q $S $F 2>/dev/null; wait 2>/dev/null

code=0
grep -q "'commande': 'parler', 'texte': 'bonjour Igor'" "$t/faux.log" || { echo "ÉCHEC : la question n'est pas arrivée à la prise"; code=1; }
grep -q "'commande': 'concentration'" "$t/faux.log" || { echo "ÉCHEC : la concentration n'est pas arrivée à la prise"; code=1; }
grep -q "'commande': 'sonner'" "$t/faux.log" || { echo "ÉCHEC : « faire sonner » n'est pas arrivé à la prise"; code=1; }
if grep -E "qml|\.qml" "$t/qs.log" | grep -E "WARN|ERROR"; then echo "ÉCHEC : QML se plaint"; code=1; fi
cp "$t/qs.log" "$ici/qs.log"; rm -rf "$t"
[ $code -eq 0 ] && echo "essai réel : tout est passé (captures reel-*.png)"
exit $code

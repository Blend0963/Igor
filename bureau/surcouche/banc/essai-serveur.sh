#!/usr/bin/env bash
# Mettre à jour le serveur d'Igor depuis le volet, sans démonstration : le vrai chemin (fichier d'état et prise) d'un faux
# service. On ouvre le volet, on clique sur « Installer », et l'on vérifie : une seule demande, le volet refermé, le suivi
# (malgré un silence du serveur qui redémarre), la notification de la fin, puis « À jour » sans bouton. Une minute environ.
# La question du service (igor-question) n'est pas jouée ici : bureau/tests/test_coeur_maj.py essaie qu'elle est posée.
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim -c bash bureau/surcouche/banc/essai-serveur.sh
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; surcouche="$(dirname "$ici")"; t="$(mktemp -d)"; code=0
rate() { echo "RATÉ : $*"; code=1; }
export XDG_RUNTIME_DIR="$t/run" XDG_CACHE_HOME="$t/cache" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state" HOME="$t/maison"
mkdir -p "$XDG_RUNTIME_DIR" "$HOME"; chmod 700 "$XDG_RUNTIME_DIR"
polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik)" || exit 1
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
  for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done
  echo "<cachedir>$t/cache/fontconfig</cachedir></fontconfig>"; } > "$t/fonts.conf"
export FONTCONFIG_FILE="$t/fonts.conf" LC_ALL=C.UTF-8 WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE IGOR_DEMO
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\n' > "$t/sway.conf"
arreter() { kill ${Q:-} ${F:-} 2>/dev/null; for d in /proc/[0-9]*; do tr '\0' ' ' < "$d/cmdline" 2>/dev/null | grep -qF -- "-c $t/sway.conf" && kill "${d#/proc/}" 2>/dev/null; done; }
trap arreter EXIT
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
python3 "$ici/fauxigor.py" > "$t/faux.log" 2>&1 & F=$!; sleep 1
env --default-signal=INT quickshell -p "$surcouche/shell.qml" > "$t/qs.log" 2>&1 & Q=$!; sleep 6
geste() { quickshell -p "$surcouche/shell.qml" ipc call igor "$1" > /dev/null; }
demandes() { grep -c "'commande': 'igor_maj', 'quoi': '$1'" "$t/faux.log"; }

geste volet; sleep 5; grim "$ici/captures/reel-serveur-avant.png"
[ "$(demandes etat)" -eq 1 ] || rate "à l'ouverture du volet, la version du serveur n'est pas lue une fois ($(demandes etat))"
[ "$(demandes installer)" -eq 0 ] || rate "une mise à jour est partie sans geste"
python3 "$ici/pointeur.py" 1440 900 "${IGOR_X:-339}" "${IGOR_Y:-826}" gauche; sleep 2
[ "$(demandes installer)" -eq 1 ] || rate "« Installer » n'a pas demandé la mise à jour une fois ($(demandes installer))"
sleep 15; grim "$ici/captures/reel-serveur-fini.png"; sleep 6
n="$(demandes etat)"; [ "$n" -ge 5 ] || rate "la mise à jour n'est pas suivie ($n lectures)"
sleep 7; [ "$(demandes etat)" -le $((n + 1)) ] || rate "le suivi continue une fois la mise à jour finie"
geste volet; sleep 5; grim "$ici/captures/reel-serveur-apres.png"
if grep -E "\.qml" "$t/qs.log" | grep -E "WARN|ERROR"; then rate "QML se plaint"; fi
arreter; wait 2>/dev/null; cd /; rm -rf "$t"
[ $code -eq 0 ] && echo "essai du serveur : tout est passé (captures reel-serveur-*.png)"
exit $code

#!/usr/bin/env bash
# L'élan, essayé pour de vrai : deux doigts (un pavé tactile simulé) font défiler un panneau, se lèvent, et l'image doit
# continuer de bouger, puis se poser. Dans les deux sens. Chaque panneau a son écran à lui.
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim -c bash bureau/surcouche/banc/elan.sh [DOSSIER]
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; t="$(mktemp -d)"; sortie="${1:-$t/images}"; mkdir -p "$sortie"
export LC_ALL=C.UTF-8 WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE
arreter() { for d in /proc/[0-9]*; do if tr '\0' ' ' 2>/dev/null < "$d/cmdline" | grep -qF -- "-c $t/sway.conf"; then kill "${d#/proc/}" 2>/dev/null; fi; done; rm -rf "$t"; }
trap arreter EXIT
printf 'output HEADLESS-1 resolution 1280x600\noutput * bg #141416 solid_color\n' > "$t/sway.conf"
essai() {       # panneau x y premier-sens second-sens
    export XDG_RUNTIME_DIR="$t/run-$1" HOME="$t/$1"; mkdir -p "$XDG_RUNTIME_DIR" "$HOME"; chmod 700 "$XDG_RUNTIME_DIR"
    export XDG_CACHE_HOME="$HOME/cache" XDG_CONFIG_HOME="$HOME/config" XDG_DATA_HOME="$HOME/data" XDG_STATE_HOME="$HOME/state"
    sway -c "$t/sway.conf" > "$HOME/sway.log" 2>&1 &
    for _ in $(seq 100); do ls "$XDG_RUNTIME_DIR" | grep -q '^wayland-[0-9]*$' && break; sleep 0.1; done; sleep 1
    export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
    IGOR_DEMO=1 IGOR_OUVRIR="$1" quickshell -p "$(dirname "$ici")/shell.qml" > "$sortie/$1.log" 2>&1 & Q=$!
    sleep 9
    for sens in "$4" "$5"; do
        python3 "$ici/pointeur.py" 1280 600 "$2" "$3" "$sens" > "$HOME/dit" & P=$!
        for _ in $(seq 400); do grep -q leves "$HOME/dit" 2>/dev/null && break; sleep 0.01; done
        sleep 0.06; grim "$sortie/$1-$sens-1.png"; sleep 0.15; grim "$sortie/$1-$sens-2.png"
        sleep 1.1; grim "$sortie/$1-$sens-3.png"; sleep 0.2; grim "$sortie/$1-$sens-4.png"; wait $P       # le pointeur est encore là
        a=$(cksum < "$sortie/$1-$sens-1.png"); b=$(cksum < "$sortie/$1-$sens-2.png"); c=$(cksum < "$sortie/$1-$sens-3.png"); d=$(cksum < "$sortie/$1-$sens-4.png")
        if [ "$a" = "$b" ] && [ "$a" = "$c" ]; then echo "ÉCHEC : $1 ($sens) s'arrête net"; elif [ "$c" != "$d" ]; then echo "ÉCHEC : $1 ($sens) ne se pose pas"; else echo "$1 ($sens) : continue, puis se pose"; fi
    done
    kill $Q
}
(essai lanceur-applis 640 350 bas haut) & (essai volet 210 420 bas haut) & (essai volet-compose 210 330 haut bas) & wait

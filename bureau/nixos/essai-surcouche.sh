#!/usr/bin/env bash
# Essai du branchement de la surcouche dans le module, sans portable :
#   1. Hyprland lit la configuration produite par le module (« --verify-config »), une fois telle quelle, une fois
#      en version stricte (les réglages enveloppés par « sur » ne sont plus rattrapés : un seul refus fait échouer) ;
#   2. la commande « igor-surcouche » construite par le module lance la surcouche dans un compositeur sans écran
#      (sway, rendu logiciel), puis chacun des gestes que les raccourcis demandent doit être accepté.
# À lancer depuis bureau/ :
#   nix shell nixpkgs#hyprland nixpkgs#sway -c bash nixos/essai-surcouche.sh
# Ce que cet essai ne dit pas : le flou, les touches elles-mêmes, le son et la luminosité réels (il n'y a ici ni
# PipeWire ni rétroéclairage), la lumière de nuit.
set -u
cd "$(dirname "$0")/.."
machine="path:$PWD#nixosConfigurations.exemple.config"
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT
export XDG_RUNTIME_DIR="$t/run" HOME="$t/home"
mkdir -p "$XDG_RUNTIME_DIR" "$HOME"; chmod 700 "$XDG_RUNTIME_DIR"
code=0

# --- 1. la configuration de Hyprland ---
nix eval --raw "$machine.environment.etc.\"igor/hyprland.lua\".text" > "$t/hyprland.lua" || exit 1
sed 's|^  local ok, erreur = pcall(reglage)$|  local ok, erreur = true, reglage()|' "$t/hyprland.lua" > "$t/strict.lua"
cmp -s "$t/hyprland.lua" "$t/strict.lua" && { echo "ÉCHEC : la version stricte n'a pas pu être fabriquée"; exit 1; }
# Hyprland refuse de tourner en root ; ici il ne fait que lire un fichier (conteneur d'essai).
[ "$(id -u)" = 0 ] && racine="--i-am-really-stupid" || racine=""
for f in hyprland strict; do
    if Hyprland $racine --verify-config --config "$t/$f.lua" > "$t/$f.log" 2>&1; then
        echo "Hyprland --verify-config ($f.lua) : $(grep -m1 '^config ' "$t/$f.log")"
    else
        echo "ÉCHEC : Hyprland refuse $f.lua"; tail -n 5 "$t/$f.log"; code=1
    fi
done

# --- 2. la commande igor-surcouche, telle que le module la construit ---
commande="$(nix build --no-link --print-out-paths "$machine.igor.bureau.outils.surcouche")/bin/igor-surcouche" || exit 1
gestes="$(grep -o 'igor-surcouche [A-Za-z]*' "$t/hyprland.lua" | cut -d' ' -f2 | grep -v '^lancer$' | sort -u)"
polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null)"
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
  for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done
  echo "<cachedir>$t/cache/fontconfig</cachedir></fontconfig>"; } > "$t/fonts.conf"
export FONTCONFIG_FILE="$t/fonts.conf" LC_ALL=C.UTF-8 XDG_CACHE_HOME="$t/cache" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state"
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE IGOR_DEMO
printf 'output HEADLESS-1 resolution 1440x900\n' > "$t/sway.conf"
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & S=$!; sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
[ -n "$WAYLAND_DISPLAY" ] || { echo "sway n'a pas démarré"; kill $S 2>/dev/null; exit 1; }

# Avant que la surcouche tourne : un geste de panneau ne doit rien casser (repli), un mot inconnu est refusé.
"$commande" fermer; [ $? -eq 0 ] || { echo "ÉCHEC : « fermer » sans surcouche"; code=1; }
"$commande" 'volet; echo non' 2>/dev/null; [ $? -eq 2 ] || { echo "ÉCHEC : un mot inconnu n'est pas refusé"; code=1; }

"$commande" > "$t/qs.log" 2>&1 & Q=$!; sleep 7
dossier="$(grep -o "/nix/store/[a-z0-9]*-igor-surcouche-qml" "$commande" | head -n 1)"
quickshell="$(grep -o '/nix/store/[a-z0-9]*-quickshell-[^/]*/bin/quickshell' "$commande" | head -n 1)"
n=0
for g in $gestes; do
    # Directement, sans le repli de la commande : la surcouche doit connaître le geste.
    if QS_CONFIG_PATH="$dossier" "$quickshell" ipc call igor "$g" > "$t/geste.log" 2>&1; then n=$((n + 1))
    else echo "ÉCHEC : la surcouche refuse le geste « $g » : $(tail -n 1 "$t/geste.log")"; code=1; fi
    sleep 0.3
done
echo "gestes des raccourcis acceptés par la surcouche : $n sur $(echo "$gestes" | wc -w) ($(echo $gestes))"
"$commande" volet; [ $? -eq 0 ] || { echo "ÉCHEC : igor-surcouche volet"; code=1; }
kill $Q $S 2>/dev/null; wait $Q $S 2>/dev/null
[ "$n" -gt 0 ] || code=1
# Les services du portable manquent ici (leurs avertissements sont attendus) ; QML, lui, ne doit pas se plaindre.
if grep -E "qml|\.qml" "$t/qs.log" | grep -E "WARN|ERROR"; then echo "ÉCHEC : QML se plaint"; code=1; fi
[ $code -eq 0 ] && echo "essai du branchement : tout est passé"
exit $code

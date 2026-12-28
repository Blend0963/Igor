#!/usr/bin/env bash
# Essai du branchement de la surcouche dans le module, sans portable :
#   1. Hyprland lit la configuration produite par le module (« --verify-config »), une fois telle quelle, une fois
#      en version stricte (les réglages enveloppés par « sur » ne sont plus rattrapés : un seul refus fait échouer) ;
#   2. la commande « igor-surcouche » construite par le module lance la surcouche dans un compositeur sans écran
#      (sway, rendu logiciel), puis chacun des gestes que les raccourcis demandent doit être accepté.
# À lancer depuis bureau/ :
#   nix shell nixpkgs#hyprland nixpkgs#sway -c bash nixos/essai-surcouche.sh
# Ce que cet essai ne dit pas : le flou, les touches elles-mêmes (dont « tenue puis relâchée » pour la voix), le son,
# le micro et la luminosité réels (il n'y a ici ni PipeWire ni rétroéclairage), la lumière de nuit.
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

# Le navigateur isolé partage le réseau du portable : XWayland ne doit pas ouvrir de prise abstraite.
grep -q 'create_abstract_socket = false' "$t/hyprland.lua" || { echo "ÉCHEC : la prise abstraite de XWayland n'est pas fermée"; code=1; }

# Le verrouillage ne se laisse pas empêcher par un programme d'un autre compte nommé « hyprlock » : un vrai et un
# faux tournent ici sous un autre nom de compte (impossible sans second compte : on vérifie la commande, et qu'elle
# ne lance rien quand un hyprlock de CE compte tourne déjà).
verrouiller="$(nix eval --raw "$machine.environment.etc.\"igor/hypridle.conf\".text" | sed -n 's/^ *lock_cmd = //p')"
case "$verrouiller" in /nix/store/*-igor-verrouiller) ;; *) echo "ÉCHEC : lock_cmd n'est pas la commande d'Igor : $verrouiller"; code=1 ;; esac
nix build --no-link "$machine.system.build.etc" > /dev/null 2>&1 || true
if [ -x "$verrouiller" ] || nix-store --realise "$verrouiller" > /dev/null 2>&1; then
    grep -q -- '-u "\$(.*id -u)" -x' "$verrouiller" || { echo "ÉCHEC : le verrouillage ne se limite pas aux programmes de ce compte"; code=1; }
    grep -q "igor-surcouche finEveil .*&$" "$verrouiller" || { echo "ÉCHEC : verrouiller n'éteint pas « Éveil »"; code=1; }
else echo "(la commande de verrouillage n'a pas pu être construite ici : son texte n'est pas vérifié)"; fi
# Le droit USBGuard du compte : lister et écouter, jamais autoriser.
droits="$(nix eval --raw "$machine.systemd.services.igor-usb-preparer.serviceConfig.ExecStart" 2>/dev/null)"
if [ -n "$droits" ] && nix-store --realise "$droits" > /dev/null 2>&1; then
    fichier="$(grep -o '/nix/store/[a-z0-9]*-igor-usbguard-droits' "$droits" | head -n 1)"
    [ -n "$fichier" ] && nix-store --realise "$fichier" > /dev/null 2>&1 && [ "$(cat "$fichier")" = "Devices=list,listen" ] || { echo "ÉCHEC : le compte reçoit d'autres droits USBGuard que lister et écouter : $(cat "$fichier" 2>/dev/null)"; code=1; }
else echo "ÉCHEC : les droits USBGuard du compte n'ont pas pu être lus"; code=1; fi

# Le tunnel de la maison monte seul à chaque démarrage, par défaut, et son relevé (le cadenas de la barre) aussi.
[ "$(nix eval --json "$machine.networking.wg-quick.interfaces.maison.autostart")" = true ] || { echo "ÉCHEC : le tunnel n'est pas monté au démarrage (autostart)"; code=1; }
nix eval --json "$machine.systemd.services.wg-quick-maison.wantedBy" | grep -q '"multi-user.target"' || { echo "ÉCHEC : l'unité du tunnel n'est pas tirée par le démarrage"; code=1; }
nix eval --json "$machine.systemd.services.igor-tunnel-etat.wantedBy" | grep -q '"multi-user.target"' || { echo "ÉCHEC : le relevé de l'état du tunnel n'est pas lancé au démarrage"; code=1; }
[ "$(nix eval --json "$machine.systemd.services.igor-tunnel-etat.serviceConfig.CapabilityBoundingSet")" = '["CAP_NET_ADMIN"]' ] || { echo "ÉCHEC : le relevé du tunnel a d'autres droits que CAP_NET_ADMIN"; code=1; }
# Les fenêtres flottantes : le raccourci, et le redimensionnement en tirant le bord.
for mot in 'SUPER + SHIFT + F' 'hl.dsp.window.float({ action = "toggle" })' 'resize_on_border = true' 'extend_border_grab_area = 12' 'hl.dsp.window.resize()' 'hl.dsp.window.drag()'; do
    grep -qF "$mot" "$t/hyprland.lua" || { echo "ÉCHEC : la configuration de Hyprland n'a pas « $mot »"; code=1; }
done
if [ -f "$t/hyprland.log" ] && grep -q "flottante\|par le bord" "$XDG_RUNTIME_DIR/igor-hyprland-erreurs.txt" 2>/dev/null; then echo "ÉCHEC : Hyprland refuse un réglage des fenêtres flottantes"; code=1; fi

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
# Le banc arrête SON compositeur quoi qu'il arrive (fin normale, échec, interruption) : il le reconnaît à son fichier de
# configuration, car l'enveloppe « sway » se détache parfois du vrai processus, que « kill $S » ne touche alors pas.
arreter_sway() { for d in /proc/[0-9]*; do if tr '\0' ' ' < "$d/cmdline" 2>/dev/null | grep -qF -- "-c $t/sway.conf"; then kill "${d#/proc/}" 2>/dev/null; fi; done; }
trap 'arreter_sway; rm -rf "$t"' EXIT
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
for g in voixDebut voixFin; do
    echo " $(echo $gestes) " | grep -q " $g " || { echo "ÉCHEC : aucun raccourci ne demande « $g »"; code=1; }
done
# La voix : aucun de ses raccourcis ne doit valoir écran verrouillé (« locked »), et sans le service d'Igor (c'est
# le cas ici) le geste ne doit ni ouvrir le micro ni laisser un enregistrement.
if grep -E 'igor-surcouche voix(Debut|Fin)' "$t/hyprland.lua" | grep -q 'locked'; then echo "ÉCHEC : un raccourci de la voix vaut écran verrouillé"; code=1; fi
"$commande" voixDebut; sleep 1; "$commande" voixFin; sleep 0.5
if [ -e "$XDG_RUNTIME_DIR/igor/voix.wav" ] || pgrep -f "pw-record .*$XDG_RUNTIME_DIR/igor/voix.wav" > /dev/null; then echo "ÉCHEC : le micro s'est ouvert sans Igor"; code=1; fi
# Les outils que la surcouche appelle par leur nom sont sur le chemin que la commande lui donne.
chemin="$(grep -o "PATH='[^']*'" "$commande" | head -n 1 | cut -d"'" -f2)"
for outil in fd xdg-open pw-record sh brightnessctl nmcli igor-maj-terminal igor-maj-verifier; do
    PATH="$chemin" command -v "$outil" > /dev/null || { echo "ÉCHEC : « $outil » n'est pas sur le chemin de la surcouche"; code=1; }
done
"$commande" finEveil; [ $? -eq 0 ] || { echo "ÉCHEC : igor-surcouche finEveil"; code=1; }
"$commande" volet; [ $? -eq 0 ] || { echo "ÉCHEC : igor-surcouche volet"; code=1; }
kill $Q $S 2>/dev/null; wait $Q $S 2>/dev/null
[ "$n" -gt 0 ] || code=1
# Les services du portable manquent ici (leurs avertissements sont attendus) ; QML, lui, ne doit pas se plaindre.
if grep -E "qml|\.qml" "$t/qs.log" | grep -E "WARN|ERROR"; then echo "ÉCHEC : QML se plaint"; code=1; fi
[ $code -eq 0 ] && echo "essai du branchement : tout est passé"
exit $code

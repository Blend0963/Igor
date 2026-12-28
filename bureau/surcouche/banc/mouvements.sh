#!/usr/bin/env bash
# Les mouvements, vus au ralenti : une copie de la surcouche où tout dure sept fois plus longtemps, et des images prises
# en cours de route. Sans carte graphique : le verre y est un aplat sombre.
#
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim nixpkgs#libnotify nixpkgs#dbus nixpkgs#glib -c bash bureau/surcouche/banc/mouvements.sh notifs|tunnel|points|barre|mots|clic|parole|tout DOSSIER
#
#   notifs : de vraies notifications (notify-send) arrivent, la première est fermée par son programme, puis la dernière ;
#   tunnel : un vrai clic sur le rond « Tunnel », puis sur « Annuler » ;
#   barre  : la souris sur le Wi-Fi (le groupe entier doit s'éclairer), puis sur l'arche (elle seule), puis un clic sur la pile ;
#   clic   : une vraie notification avec une action « au clic » sans nom (jamais un bouton) et un bouton ; on la clique ;
#   parole : Igor parle, le long nom de la fenêtre s'efface, puis revient ;
#   mots   : l'arche dit « Tor bloqué », puis ravale ses mots ;
#   tout   : le lanceur (wtype en plus) : ses catégories, les flèches, les fréquentes, les réglages, la recherche ;
#   points : un espace de travail naît, on y va, il disparaît (les espaces de la démonstration : pas de Hyprland ici).
set -u
[ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ] && [ -n "${IGOR_MOUVEMENTS:-}" ] || IGOR_MOUVEMENTS=1 exec dbus-run-session --config-file="$(dirname "$(readlink -f "$(command -v dbus-run-session)")")/../share/dbus-1/session.conf" bash "$0" "$@"
scene="$1"; sortie="$2"; mkdir -p "$sortie"
ici="$(cd "$(dirname "$0")" && pwd)"; t="$(mktemp -d)"
cp -r "$(dirname "$ici")" "$t/surcouche"; q="$t/surcouche"; rm -rf "$q/banc"
sed -i 's/property int duree: 200/property int duree: 1400/' "$q/Theme.qml"
export XDG_RUNTIME_DIR="$t/run"; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
export XDG_CACHE_HOME="$t/cache" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state" HOME="$t"
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
  for p in $(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null); do echo "<dir>$p/share/fonts</dir>"; done
  echo "<cachedir>$t/cache/fontconfig</cachedir></fontconfig>"; } > "$t/fonts.conf"
export FONTCONFIG_FILE="$t/fonts.conf" LC_ALL=C.UTF-8 WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE IGOR_DEMO
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\n' > "$t/sway.conf"
arreter() { for d in /proc/[0-9]*; do if tr '\0' ' ' 2>/dev/null < "$d/cmdline" | grep -qF -- "-c $t/sway.conf"; then kill "${d#/proc/}" 2>/dev/null; fi; done; kill "${Q:-0}" 2>/dev/null; rm -rf "$t"; }
trap arreter EXIT
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & sleep 3
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
photo() { grim -g "$zone" "$sortie/$scene-$1.png"; }
clic() { python3 "$ici/pointeur.py" 1440 900 "$1" "$2" gauche; }
case "$scene" in
    points) sed -i 's/readonly property var espaces: .*/property var espaces: [false, true]\n    Timer { running: true; interval: 9000; onTriggered: { parent_.espaces = [false, false, false, true]; } }/; s/parent_\./Demo./' "$q/services/Demo.qml"; export IGOR_DEMO=1; zone="0,0 400x58" ;;
    tunnel) export IGOR_DEMO=1 IGOR_OUVRIR=rapide; zone="1030,50 410x800" ;;
    barre) export IGOR_DEMO=1; zone="1080,0 360x120" ;;
    parole) export IGOR_DEMO=1 IGOR_DEMO_PAROLE="${IGOR_DEMO_PAROLE:-ambre}" IGOR_DEMO_TITRE="Un très long nom de fenêtre, une page du web dont le titre ne finit pas"; zone="0,0 800x58" ;;
    mots) export IGOR_DEMO=1 IGOR_DEMO_WHONIX=bloquee; zone="1080,0 360x58" ;;
    tout)
        # Deux fausses applications, qui notent leur lancement (sans démonstration : le vrai chemin).
        mkdir -p "$XDG_DATA_HOME/applications"; export XDG_DATA_DIRS="$t/rien"        # (pas celles de cette machine)
        for n in Alpha Zoulou; do printf '[Desktop Entry]\nType=Application\nName=%s\nExec=touch %s/lance-%s\n' "$n" "$XDG_RUNTIME_DIR" "$n" > "$XDG_DATA_HOME/applications/$n.desktop"; done
        zone="0,0 1440x900" ;;
    notifs | clic) zone="960,40 480x360" ;;
esac
quickshell -p "$q/shell.qml" > "$sortie/$scene.log" 2>&1 & Q=$!
case "$scene" in
    notifs)
        sleep 7
        n1=$(notify-send -p -a Messagerie "Nouveau message" "J'arrive dans dix minutes."); sleep 0.7; photo 1-arrive; sleep 0.6; photo 2-arrive; sleep 2; photo 3-posee
        n2=$(notify-send -p -a Igor "La machine à laver a terminé"); sleep 1.4; photo 4-seconde; sleep 2
        fermer() { gdbus call --session -d org.freedesktop.Notifications -o /org/freedesktop/Notifications -m org.freedesktop.Notifications.CloseNotification "$1" > /dev/null; }
        fermer "$n1"; sleep 1; photo 5-part; sleep 1.1; photo 6-remonte; sleep 1.5
        fermer "$n2"; sleep 1; photo 7-derniere-part; sleep 3; photo 8-vide ;;
    tunnel) sleep 7; photo 0; clic 1276 109; sleep 0.3; photo 1; sleep 0.4; photo 2; sleep 2; photo 3; clic 1104 825; sleep 0.4; photo 4; sleep 2; photo 5 ;;
    barre) sleep 7; for p in 1324 1255; do python3 "$ici/pointeur.py" 1440 900 $p 29 survol & sleep 3; photo "$p"; wait $!; done; clic 1405 29; sleep 2.5; photo clic ;;
    clic)
        sleep 7; o=(--session --dest org.freedesktop.Notifications)
        gdbus monitor "${o[@]}" > "$sortie/clic.txt" & M=$!; sleep 1
        # Comme GeForce Infinity : « default » sans mots (notify-send, lui, l'enlèverait).
        gdbus call "${o[@]}" -o /org/freedesktop/Notifications -m org.freedesktop.Notifications.Notify Jeu 0 "" "Votre partie est prête" "Cliquez pour y aller." "['default', '', 'voir', 'Voir']" "{}" 6000 > /dev/null
        sleep 3; photo 1; clic 1200 90; sleep 2; photo 2; kill "$M"; echo "action reçue : $(grep -o "ActionInvoked.*" "$sortie/clic.txt")" ;;
    tout)
        # Le bouton près de l'œil, la page Applications, Entrée (deux fois Zoulou : elle passe en tête des fréquentes), puis la recherche.
        sleep 6; touches() { wtype -s 300 "$@"; sleep 1; }; fautes=0
        attendu() { [ -e "$XDG_RUNTIME_DIR/lance-$1" ] && rm "$XDG_RUNTIME_DIR/lance-$1" || { echo "ÉCHEC : $1 n'a pas été lancée"; fautes=1; }; }
        clic 79 29; sleep 2; photo 1-ouvert; touches -k Down -s 100 -k Return; photo 1-applis; touches -k Right -s 100 -k Return; attendu Zoulou
        clic 79 29; sleep 1.5; touches -k Down -s 100 -k Return; photo 2-frequente; touches -k Return; attendu Zoulou
        grep -q '"Zoulou":2' "$XDG_STATE_HOME/igor-surcouche/applis.json" || { echo "ÉCHEC : le compte n'est pas gardé"; fautes=1; }
        clic 79 29; sleep 1.5; touches -k Down -s 100 -k Right -s 100 -k Return; photo 3-reglages; touches -k Down -s 100 -k Down; photo 4-fleches; touches -k BackSpace
        touches "raccour"; photo 5-cherche; touches -k Return; photo 6-page; touches -k Escape
        [ $fautes = 0 ] && echo "le lanceur : tout est passé" ;;
    parole | mots) for i in $(seq -w 1 36); do photo "$i"; sleep 0.35; done ;;
    points) sleep 9; for i in $(seq -w 1 30); do photo "$i"; sleep 0.1; done ;;
esac
grep -E "WARN|ERROR" "$sortie/$scene.log" | grep -vE "render device|query render|Render format|Pipewire|UPower|NetworkManager|bluez|DBus|dbus|IPC" | head
true

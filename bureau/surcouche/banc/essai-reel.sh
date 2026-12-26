#!/usr/bin/env bash
# L'essai « sans démonstration » : la surcouche lit le vrai chemin (fichier d'état et prise) d'un faux service
# d'Igor, on ouvre le volet par un geste, on tape une question au clavier, et l'on vérifie que la prise l'a
# reçue, que la concentration et « faire sonner » passent, et que rien dans le journal ne vient de QML.
# Puis la maison (tuiles de la pièce, recherche du lanceur, Entrée qui bascule), les fichiers (le vrai « fd » dans
# un dossier personnel fabriqué, un nom de fichier piégé, un faux « xdg-open » qui note ce qu'il reçoit) et la voix
# (un faux « pw-record » qui écrit un fichier WAV fabriqué : il n'y a ici ni micro ni PipeWire).
#
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim nixpkgs#wtype nixpkgs#fd -c bash bureau/surcouche/banc/essai-reel.sh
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
# Un dossier personnel fabriqué, avec un nom de fichier piégé et un dossier caché.
export HOME="$t/maison"; mkdir -p "$HOME/Documents" "$HOME/.cache" "$HOME/Notes"
touch "$HOME/Documents/plan-bureau.pdf" "$HOME/.cache/bureau-cache.txt" "$HOME/Notes/bureau \$(touch PIRATE) ; pirate.txt"
# De faux outils, devant les vrais : ils notent leurs arguments, un par ligne.
mkdir -p "$t/faux-outils"
cat > "$t/faux-outils/xdg-open" <<FIN
#!/bin/sh
echo "\$# argument(s)" >> "$t/ouvert.log"; for a; do printf '%s\n' "\$a" >> "$t/ouvert.log"; done
FIN
cat > "$t/faux-outils/pw-record" <<FIN
#!/bin/sh
echo "pw-record \$*" >> "$t/micro.log"
for a; do f="\$a"; done
# Un vrai en-tête WAV (mono, 16 kHz, 16 bits) et une demi-seconde de silence.
python3 -c 'import struct,sys; n=16000; sys.stdout.buffer.write(b"RIFF"+struct.pack("<I",36+n)+b"WAVEfmt "+struct.pack("<IHHIIHH",16,1,1,16000,32000,2,16)+b"data"+struct.pack("<I",n)+bytes(n))' > "\$f"
trap 'echo "arrêt par INT" >> "$t/micro.log"; exit 0' INT
trap 'echo "arrêt par TERM" >> "$t/micro.log"; exit 0' TERM
while :; do sleep 0.1; done
FIN
chmod +x "$t/faux-outils/xdg-open" "$t/faux-outils/pw-record"
export PATH="$t/faux-outils:$PATH"
: > "$t/micro.log"; : > "$t/ouvert.log"

python3 "$ici/fauxigor.py" > "$t/faux.log" 2>&1 & F=$!; sleep 1
# Tout se passe dans le dossier d'essai (rien ne peut tomber dans le dépôt). Un programme lancé en arrière-plan par
# un script ignore SIGINT, et ses enfants aussi : on le rétablit, pour voir le faux pw-record arrêté comme le vrai.
cd "$t"
env --default-signal=INT quickshell -p "$surcouche/shell.qml" > "$t/qs.log" 2>&1 & Q=$!; sleep 6
geste() { quickshell -p "$surcouche/shell.qml" ipc call igor "$1"; }
code=0
rate() { echo "ÉCHEC : $1"; code=1; }

# --- le volet : les tuiles de la pièce viennent de la prise ; puis une question au clavier ---
geste volet; sleep 2
grim "$ici/captures/reel-volet.png"
wtype -s 800 -d 20 "bonjour Igor" -s 300 -k Return; sleep 4
grim "$ici/captures/reel-conversation.png"
geste concentration; sleep 1
geste telephone; sleep 2
geste reglages; sleep 2
grim "$ici/captures/reel-rapide.png"

# --- le lanceur : la maison et les fichiers ---
geste lanceur; sleep 1
wtype -s 300 -d 20 "bureau"; sleep 3
grim "$ici/captures/lanceur-maison-fichiers.png"
# (wtype pose sa table de touches à chaque appel : sans une courte attente, la première touche se perd.)
# Entrée tout de suite : rien de la maison n'est choisi par défaut (« Demander à Igor » ici, faute d'application).
# Une flèche vers le bas choisit le premier résultat, la lampe ; Entrée la bascule.
wtype -s 400 -k Down -s 400 -k Return; sleep 2
grep -q "'commande': 'maison', 'q': 'bureau'" "$t/faux.log" || rate "la recherche « maison » n'est pas arrivée à la prise"
grep "'commande': 'maison_action'" "$t/faux.log" | grep "'id': 'a1'" | grep -q "'action': 'basculer'" || rate "Entrée n'a pas basculé la lampe"
# Un nom de fichier piégé : il doit arriver à xdg-open en UN argument, tel quel, et rien ne doit s'exécuter.
wtype -s 400 -M ctrl a -m ctrl -s 200 -d 20 "pirate"; sleep 3
wtype -s 400 -k Down -s 400 -k Return; sleep 2
[ "$(sed -n 1p "$t/ouvert.log")" = "1 argument(s)" ] && [ "$(sed -n 2p "$t/ouvert.log")" = "$HOME/Notes/bureau \$(touch PIRATE) ; pirate.txt" ] || rate "xdg-open n'a pas reçu le chemin en un seul argument : $(cat "$t/ouvert.log")"
[ -z "$(find "$t" -name PIRATE)" ] || rate "un nom de fichier a été exécuté"
grep -q "bureau-cache" "$t/ouvert.log" && rate "un fichier d'un dossier caché a été proposé"
# Un motif qui ressemble à une option ou à une commande : pris à la lettre, il ne trouve rien et ne casse rien.
geste lanceur; sleep 1
wtype -s 300 -d 20 -- '--exec touch PIRATE2 $(touch PIRATE2)'; sleep 3
geste fermer; sleep 1
[ -z "$(find "$t" -name PIRATE2)" ] || rate "le texte tapé a été exécuté"

# --- la voix ---
# Un simple appui : le micro ne s'ouvre pas, le volet s'ouvre pour écrire.
geste voixDebut; geste voixFin; sleep 1
[ ! -s "$t/micro.log" ] || rate "un simple appui a ouvert le micro"
geste fermer; sleep 1
# Écran verrouillé (dit par le fichier d'état) : le micro ne s'ouvre pas.
kill -USR1 $F; sleep 2
geste voixDebut; sleep 1.5; geste voixFin; sleep 1
[ ! -s "$t/micro.log" ] || rate "le micro s'est ouvert écran verrouillé"
kill -USR1 $F; sleep 2
geste fermer; sleep 1
# Touche tenue : l'écoute (témoin dans la barre), puis la transcription part comme une question ordinaire.
geste voixDebut; sleep 2
grim "$ici/captures/reel-voix.png"
[ -f "$XDG_RUNTIME_DIR/igor/voix.wav" ] || rate "pas d'enregistrement pendant l'écoute"
geste voixFin; sleep 5
grim "$ici/captures/reel-voix-question.png"
grep -q -- "--rate 16000 --channels 1 --format s16 --sample-count 480000 -- $XDG_RUNTIME_DIR/igor/voix.wav" "$t/micro.log" || rate "pw-record n'a pas reçu les arguments prévus : $(cat "$t/micro.log")"
[ "$(grep -c '^pw-record' "$t/micro.log")" = 1 ] || rate "le micro a été ouvert $(grep -c '^pw-record' "$t/micro.log") fois"
grep -q "arrêt par INT" "$t/micro.log" || rate "pw-record n'a pas été arrêté par SIGINT"
grep -q "^voix 16044 0o600 b'RIFF' b'WAVE'" "$t/faux.log" || rate "l'enregistrement n'est pas arrivé entier et en 600 à la prise : $(grep '^voix' "$t/faux.log")"
[ ! -e "$XDG_RUNTIME_DIR/igor/voix.wav" ] || rate "l'enregistrement n'a pas été supprimé"
grep -q "'commande': 'parler', 'texte': 'allume la lampe du bureau'" "$t/faux.log" || rate "le texte reconnu n'est pas parti comme une question"
kill $Q $S $F 2>/dev/null; wait 2>/dev/null

grep -q "'commande': 'piece'" "$t/faux.log" || rate "la pièce n'a pas été demandée à la prise"
grep -q "'commande': 'parler', 'texte': 'bonjour Igor'" "$t/faux.log" || rate "la question n'est pas arrivée à la prise"
grep -q "'commande': 'concentration'" "$t/faux.log" || rate "la concentration n'est pas arrivée à la prise"
grep -q "'commande': 'sonner'" "$t/faux.log" || rate "« faire sonner » n'est pas arrivé à la prise"
if grep -E "qml|\.qml" "$t/qs.log" | grep -E "WARN|ERROR"; then echo "ÉCHEC : QML se plaint"; code=1; fi
cp "$t/qs.log" "$ici/qs.log"
cd /; [ -n "${IGOR_BANC_GARDER:-}" ] && echo "dossier d'essai gardé : $t" || rm -rf "$t"
[ $code -eq 0 ] && echo "essai réel : tout est passé (captures reel-*.png, lanceur-maison-fichiers.png)"
exit $code

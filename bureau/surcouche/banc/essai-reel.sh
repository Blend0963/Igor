#!/usr/bin/env bash
# L'essai « sans démonstration » : la surcouche lit le vrai chemin (fichier d'état et prise) d'un faux service
# d'Igor, on ouvre le volet par un geste, on tape une question au clavier, et l'on vérifie que la prise l'a
# reçue, que la concentration et « faire sonner » passent, et que rien dans le journal ne vient de QML.
# Puis la maison (tuiles de la pièce, recherche du lanceur, Entrée qui bascule), les fichiers (le vrai « fd » dans
# un dossier personnel fabriqué, un nom de fichier piégé, un faux « xdg-open » qui note ce qu'il reçoit) et la voix
# (un faux « pw-record » qui écrit un fichier WAV fabriqué : il n'y a ici ni micro ni PipeWire).
# Puis les fils de discussion (une question part dans un vrai fil, la réponse arrive au fur et à mesure, le bouton
# « Arrêter » apparaît, un fil trouvé par le lanceur s'ouvre et se continue), et USBGuard (un faux « usbguard » et un faux
# « pgrep » : la notification d'un appareil bloqué au nom hostile ; les boutons ne sont pas appuyés : pas de pointeur ici).
# Puis l'écran qui se verrouille PENDANT l'écoute (le micro s'arrête aussitôt, rien ne part), et enfin un PC borné
# (le site lui ferme les fils : la question part par le chemin simple, le volet ne propose plus les fils).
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
# Plusieurs « nix » à la fois se gênent parfois : on réessaie, et sans le paquet on s'arrête (un banc sans polices ne prouve rien).
paquets() { for _ in 1 2 3 4; do nix build --no-link --print-out-paths "$@" 2>/dev/null && return; sleep 2; done; echo "ÉCHEC : nix n'a pas donné $*" >&2; return 1; }
polices="$(paquets nixpkgs#barlow nixpkgs#rubik)" || exit 1
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
  for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done
  echo "<cachedir>$t/cache/fontconfig</cachedir></fontconfig>"; } > "$t/fonts.conf"
export FONTCONFIG_FILE="$t/fonts.conf" LC_ALL=C.UTF-8
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE IGOR_DEMO
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\n' > "$t/sway.conf"
# Le banc arrête SON compositeur quoi qu'il arrive (fin normale, échec, interruption) : il le reconnaît à son fichier de
# configuration, car l'enveloppe « sway » se détache parfois du vrai processus, que « kill $S » ne touche alors pas.
arreter_sway() { for d in /proc/[0-9]*; do if tr '\0' ' ' < "$d/cmdline" 2>/dev/null | grep -qF -- "-c $t/sway.conf"; then kill "${d#/proc/}" 2>/dev/null; fi; done; }
trap arreter_sway EXIT
sway -c "$t/sway.conf" > "$t/sway.log" 2>&1 & S=$!; sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
# Un dossier personnel fabriqué, avec un nom de fichier piégé et un dossier caché.
export HOME="$t/maison"; mkdir -p "$HOME/Documents" "$HOME/.cache" "$HOME/Notes"
touch "$HOME/Documents/plan-bureau.pdf" "$HOME/.cache/bureau-cache.txt" "$HOME/Notes/bureau \$(touch PIRATE) ; pirate.txt"
# Ce qui ne doit jamais s'ouvrir directement : un lanceur, un script, un programme sans suffixe.
printf '[Desktop Entry]\nType=Application\nName=Facture\nExec=touch %s/PIRATE3\n' "$t" > "$HOME/Documents/lanceurpiege.desktop"
printf '#!/bin/sh\ntouch %s/PIRATE3\n' "$t" > "$HOME/Documents/scriptpiege.sh"
printf '#!/bin/sh\ntouch %s/PIRATE3\n' "$t" > "$HOME/Documents/outilpiege"; chmod +x "$HOME/Documents/outilpiege"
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
# Un faux USBGuard : « watch » signale un changement chaque seconde, « list-devices --blocked » rend le fichier
# usb.txt, tout le reste est noté. Et un faux « pgrep » : l'écran est « verrouillé » tant que le fichier verrou existe.
cat > "$t/faux-outils/usbguard" <<FIN
#!/bin/sh
case "\$1" in
  watch) while :; do echo "[device] PresenceChanged: id=1 event=Insert target=block"; sleep 1; done ;;
  list-devices) [ "\$2" = "--blocked" ] && [ "\$#" = 2 ] && cat "$t/usb.txt" 2>/dev/null ;;
  *) echo "\$# argument(s) : \$*" >> "$t/usb.log" ;;
esac
FIN
cat > "$t/faux-outils/pgrep" <<FIN
#!/bin/sh
echo "pgrep \$*" >> "$t/pgrep.log"
[ -e "$t/verrou" ] && exit 0
exit 1
FIN
# Un faux « igor-fenetre » : la fenêtre Maison n'est pas lancée ici, on note seulement comment elle est demandée.
cat > "$t/faux-outils/igor-fenetre" <<FIN
#!/bin/sh
echo "\$# argument(s) : \$*" >> "$t/fenetre.log"
FIN
: > "$t/fenetre.log"
chmod +x "$t/faux-outils/igor-fenetre"
chmod +x "$t/faux-outils/xdg-open" "$t/faux-outils/pw-record" "$t/faux-outils/usbguard" "$t/faux-outils/pgrep"
export IGOR_USBGUARD=1
: > "$t/usb.log"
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
wtype -s 800 -d 20 "bonjour Igor" -s 300 -k Return; sleep 1.2
grim "$ici/captures/reel-fil-flux.png"          # la réponse en train d'arriver : l'étape, le début du texte, « Arrêter »
sleep 3
grim "$ici/captures/reel-conversation.png"
# Une longue réponse en cours : le bouton « Arrêter » l'arrête aussi côté site, et la suite reste possible.
wtype -s 400 -d 20 "raconte" -s 300 -k Return; sleep 2
grim "$ici/captures/reel-fil-arrete.png"
python3 "$ici/pointeur.py" 1440 900 350 788 gauche; sleep 2
grep -q "'commande': 'parler_arreter'" "$t/faux.log" && grep -q "^fin interrompu" "$t/faux.log" || rate "« Arrêter » n'a pas arrêté la réponse sur le site"
geste concentration; sleep 1
geste telephone; sleep 2
geste reglages; sleep 2
grim "$ici/captures/reel-rapide.png"

# --- la fenêtre Maison : le geste, puis le lanceur ---
# Chaque entrée doit lancer la MÊME commande fixe, « igor-fenetre maison », et rien d'autre.
fenetres() { grep -c '^1 argument(s) : maison$' "$t/fenetre.log"; }
geste fermer; sleep 0.5
geste maison; sleep 1
[ "$(fenetres)" = 1 ] || rate "le geste « maison » n'a pas lancé « igor-fenetre maison »"
geste lanceur; sleep 1
wtype -s 300 -d 20 "maison"; sleep 1.5
grim "$ici/captures/reel-lanceur-maison.png"
wtype -s 400 -k Return; sleep 1.5
[ "$(fenetres)" = 2 ] || rate "Entrée sur la ligne « Maison » du lanceur n'a pas ouvert la fenêtre"
[ "$(wc -l < "$t/fenetre.log")" = "$(fenetres)" ] || rate "« igor-fenetre » a reçu autre chose que « maison » : $(grep -v '^1 argument(s) : maison$' "$t/fenetre.log" | head -3)"

# Une fenêtre d'Igor en demande une autre : la surcouche l'ouvre, une seule fois, quoi que le fichier d'état redise ensuite.
kill -HUP $F; sleep 1.5
[ "$(grep -c '^3 argument(s) : pages --page notes$' "$t/fenetre.log")" = 1 ] || rate "la page demandée par l'autre fenêtre ne s'est pas ouverte"
kill -USR1 $F; sleep 1.5; kill -USR1 $F; sleep 1.5
[ "$(grep -c 'pages --page notes' "$t/fenetre.log")" = 1 ] || rate "la page demandée s'est ouverte plusieurs fois"

# --- le panneau de l'heure (croquis 221) : un clic sur l'heure l'ouvre, il lit l'agenda, les rappels, la météo ---
journees() { grep "'commande': 'heure'" "$t/faux.log" | grep -c "'quoi': '$1'"; }
python3 "$ici/pointeur.py" 1440 900 720 29 gauche; sleep 2
grim "$ici/captures/reel-heure.png"
[ "$(journees agenda) $(journees rappels) $(journees meteo)" = "1 1 1" ] || rate "à l'ouverture, le panneau de l'heure devait lire une fois l'agenda, les rappels et la météo"
wtype -s 400 -k Next -s 60 -k Next -s 60 -k Next; sleep 1.5
[ "$(journees agenda)" = 2 ] || rate "trois mois passés vite devaient faire une seule lecture de plus"
avant="$(wc -l < "$t/fenetre.log")"
wtype -s 400 -k Escape; sleep 1
[ "$(wc -l < "$t/fenetre.log")" = "$avant" ] || rate "refermer le panneau de l'heure a lancé quelque chose"

# --- le lanceur : la maison et les fichiers ---
deja="$(grep -c "'commande': 'maison_action'" "$t/faux.log")"      # les clics sur la pastille, juste avant
geste lanceur; sleep 1
wtype -s 300 -d 20 "bureau"; sleep 3
grim "$ici/captures/lanceur-maison-fichiers.png"
# (wtype pose sa table de touches à chaque appel : sans une courte attente, la première touche se perd.)
# Entrée tout de suite : rien de la maison n'est choisi par défaut (« Demander à Igor » ici, faute d'application).
# Une flèche vers le bas choisit le premier résultat, la lampe ; Entrée la bascule.
wtype -s 400 -k Down -s 400 -k Return; sleep 2
grep -q "'commande': 'maison', 'q': 'bureau'" "$t/faux.log" || rate "la recherche « maison » n'est pas arrivée à la prise"
# Six touches rapprochées : une seule demande au site, pour le mot entier.
[ "$(grep -c "'commande': 'maison', 'q': 'bureau'" "$t/faux.log")" = 1 ] || rate "la recherche a fait $(grep -c "'commande': 'maison', 'q': 'bureau'" "$t/faux.log") demandes pour un mot"
[ "$(grep -c "'commande': 'fils', 'q': 'bureau'" "$t/faux.log")" = 1 ] || rate "la recherche des fils a fait $(grep -c "'commande': 'fils', 'q': 'bureau'" "$t/faux.log") demandes pour un mot"
grep "'commande': 'maison_action'" "$t/faux.log" | grep "'id': 'a1'" | grep -q "'action': 'basculer'" || rate "Entrée n'a pas basculé la lampe"
# « Trop de demandes » (le faux site le dit pour « bureaux ») : la lampe trouvée juste avant reste à l'écran, et se
# commande encore.
wtype -s 400 -d 20 "x"; sleep 1.5
grim "$ici/captures/reel-lanceur-trop-de-demandes.png"
grep -q "'commande': 'maison', 'q': 'bureaux'" "$t/faux.log" || rate "la seconde recherche n'est pas partie"
wtype -s 400 -k Down -s 400 -k Return; sleep 1.5
[ "$(grep -c "'commande': 'maison_action'" "$t/faux.log")" = "$((deja + 2))" ] || rate "après « trop de demandes », le dernier résultat n'est plus là"
# Un nom de fichier piégé : il doit arriver à xdg-open en UN argument, tel quel, et rien ne doit s'exécuter.
wtype -s 400 -M ctrl a -m ctrl -s 200 -d 20 "pirate"; sleep 3
wtype -s 400 -k Down -s 400 -k Return; sleep 2
[ "$(sed -n 1p "$t/ouvert.log")" = "1 argument(s)" ] && [ "$(sed -n 2p "$t/ouvert.log")" = "$HOME/Notes/bureau \$(touch PIRATE) ; pirate.txt" ] || rate "xdg-open n'a pas reçu le chemin en un seul argument : $(cat "$t/ouvert.log")"
[ -z "$(find "$t" -name PIRATE)" ] || rate "un nom de fichier a été exécuté"
grep -q "bureau-cache" "$t/ouvert.log" && rate "un fichier d'un dossier caché a été proposé"
# Un lanceur, un script, un programme : c'est leur dossier qui s'ouvre, jamais eux.
for piege in lanceurpiege scriptpiege outilpiege; do
  : > "$t/ouvert.log"
  geste lanceur; sleep 1
  wtype -s 300 -d 20 "$piege"; sleep 3
  wtype -s 400 -k Down -s 400 -k Return; sleep 2
  [ "$(cat "$t/ouvert.log")" = "1 argument(s)
$HOME/Documents" ] || rate "« $piege » : xdg-open a reçu autre chose que son dossier : $(cat "$t/ouvert.log")"
done
[ -z "$(find "$t" -name PIRATE3)" ] || rate "un lanceur, un script ou un programme a été lancé"
# Un fil trouvé par le lanceur s'ouvre dans le volet (son titre et ses textes « sales » restent du texte), et se continue.
geste lanceur; sleep 1
wtype -s 300 -d 20 "vacances"; sleep 3
grim "$ici/captures/reel-lanceur-fils.png"
wtype -s 400 -k Down -s 400 -k Return; sleep 3
grim "$ici/captures/reel-fil-ouvert.png"
grep -q "'commande': 'fil', 'id': '22222222-2222-4222-8222-222222222222'" "$t/faux.log" || rate "le fil choisi dans le lanceur n'a pas été demandé à la prise"
wtype -s 400 -d 20 "et ensuite" -s 300 -k Return; sleep 4
grep -q "'commande': 'fil_message', 'id': '22222222-2222-4222-8222-222222222222', 'texte': 'et ensuite'" "$t/faux.log" || rate "la suite n'est pas partie dans le fil ouvert"
geste fermer; sleep 1
geste volet; sleep 1.5
wtype -s 400 -d 20 "sans fil" -s 300 -k Return; sleep 3
grep -q "'commande': 'parler', 'texte': 'sans fil', 'voix': False" "$t/faux.log" || rate "le volet refermé puis rouvert, la question n'est pas partie dans la conversation générale"
# Ce qui s'est dit au téléphone et au mur est au-dessus (à regarder : repères, textes « sales » tels quels, aucun doublon).
grep -q "'commande': 'conversation'" "$t/faux.log" || rate "la conversation générale n'a pas été relue"
grim "$ici/captures/reel-conversation-generale.png"
geste fermer; sleep 1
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
# L'écran vient de se verrouiller, mais le fichier d'état dit encore « actif » : la prise, interrogée à l'instant, le
# sait, et le micro reste fermé.
kill -USR2 $F; sleep 1
geste voixDebut; sleep 1.5; geste voixFin; sleep 1
[ ! -s "$t/micro.log" ] || rate "le micro s'est ouvert alors que l'écran venait de se verrouiller"
grep -q "'commande': 'session'" "$t/faux.log" || rate "l'état de la session n'a pas été redemandé à l'instant"
kill -USR2 $F; sleep 1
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
grep -q "'commande': 'parler', 'texte': 'allume la lampe du bureau', 'voix': True" "$t/faux.log" || rate "le texte reconnu n'est pas parti comme une question, dans la conversation générale"
# Question dite au micro : la réponse est aussi dite à voix haute ; les questions tapées, elles, ne l'ont jamais été.
[ "$(grep -c "'commande': 'dire'" "$t/faux.log")" = 1 ] || rate "$(grep -c "'commande': 'dire'" "$t/faux.log") réponses dites à voix haute (une attendue)"
grep -q "'commande': 'dire', 'texte': 'Il fait 19 degrés" "$t/faux.log" || rate "ce n'est pas la réponse qui a été dite"
geste fermer; sleep 1
# F12 : un appui ouvre le micro (le volet aussi), un second envoie.
: > "$t/micro.log"
geste microAppui; geste microRelache; sleep 2
grim "$ici/captures/reel-voix-f12.png"
[ "$(grep -c '^pw-record' "$t/micro.log")" = 1 ] || rate "un appui sur F12 n'a pas ouvert le micro"
grep -q "arrêt par" "$t/micro.log" && rate "F12 relâchée, le micro s'est refermé"
geste microAppui; geste microRelache; sleep 1.5
grep -q "arrêt par INT" "$t/micro.log" || rate "le second appui sur F12 n'a pas envoyé"
sleep 2
grim "$ici/captures/reel-voix-dite.png"
[ "$(grep -c "'commande': 'dire'" "$t/faux.log")" = 2 ] || rate "la réponse à F12 n'a pas été dite à voix haute"
# Refermer le volet fait taire Igor.
geste fermer; sleep 1
grep -q "'commande': 'taire'" "$t/faux.log" || rate "refermer le volet n'a pas fait taire Igor"
# L'écran se verrouille pendant l'écoute : l'enregistrement s'arrête dans la seconde, est supprimé, et rien ne part.
: > "$t/micro.log"; avant_voix="$(grep -c "'commande': 'parler'" "$t/faux.log")"
geste voixDebut; sleep 2
[ "$(grep -c '^pw-record' "$t/micro.log")" = 1 ] || rate "le micro ne s'est pas ouvert avant le verrouillage de l'essai"
kill -USR2 $F; sleep 2.5
grep -q "arrêt par" "$t/micro.log" || rate "l'écran s'est verrouillé pendant l'écoute et le micro enregistre encore"
[ ! -e "$XDG_RUNTIME_DIR/igor/voix.wav" ] || rate "l'enregistrement d'une écoute coupée par le verrouillage n'a pas été supprimé"
grep -q "^voix annulee" "$t/faux.log" || rate "l'écoute coupée par le verrouillage n'a pas été annulée auprès du service"
geste voixFin; sleep 2
[ "$(grep -c "'commande': 'parler'" "$t/faux.log")" = "$avant_voix" ] || rate "une écoute coupée par le verrouillage est partie comme une question"
[ "$(grep -c '^voix 16044' "$t/faux.log")" = 2 ] || rate "une écoute coupée par le verrouillage a été envoyée à la transcription"
kill -USR2 $F; sleep 1
geste fermer; sleep 1

# --- USBGuard : un appareil bloqué, au nom hostile ---
printf '%s\n' '12: block id 1234:5678 serial "x" name "Clavier <b>sûr</b> $(touch PIRATE4) \" with-interface 08:06:50" hash "h" parent-hash "p" via-port "1-2" with-interface { 03:01:01 08:06:50 } with-connect-type "hotplug"' > "$t/usb.txt"
sleep 4
grim "$ici/captures/reel-usb.png"
# Sans appui sur le bouton (le banc n'a pas de pointeur), rien n'est autorisé, et rien n'est même tenté.
[ ! -s "$t/usb.log" ] || rate "un appareil a été autorisé sans aucun geste : $(cat "$t/usb.log")"
[ -z "$(find "$t" -name PIRATE4)" ] || rate "le nom d'un appareil USB a été exécuté"
grep -q "usb\|USB\|1234:5678" "$t/faux.log" && rate "quelque chose d'un appareil USB est parti vers le service d'Igor"
kill $Q $F 2>/dev/null; wait $Q $F 2>/dev/null

# --- un PC borné : le site lui ferme les fils (le service rend « pas_le_droit ») ---
rm -f "$t/usb.txt"
IGOR_FAUX_BORNE=1 python3 "$ici/fauxigor.py" > "$t/faux-borne.log" 2>&1 & F=$!; sleep 1
env --default-signal=INT quickshell -p "$surcouche/shell.qml" > "$t/qs-borne.log" 2>&1 & Q=$!; sleep 6
geste volet; sleep 2
wtype -s 800 -d 20 "quelle temperature" -s 300 -k Return; sleep 3
grim "$ici/captures/reel-volet-borne.png"
grep -q "'commande': 'parler', 'texte': 'quelle temperature'" "$t/faux-borne.log" || rate "PC borné : la question n'est pas partie par le chemin simple (parler)"
grep -q "'commande': 'fil_message'" "$t/faux-borne.log" && rate "PC borné : un message est parti dans un fil"
# Aucun fil n'est jamais demandé pour une question.
wtype -s 400 -d 20 "et dehors" -s 300 -k Return; sleep 3
grep -q "'commande': 'parler', 'texte': 'et dehors'" "$t/faux-borne.log" || rate "PC borné : la deuxième question n'est pas partie"
grep -q "'commande': 'fil_nouveau'" "$t/faux-borne.log" && rate "PC borné : un fil a été demandé"
geste fermer; sleep 1
# Le lanceur demande la liste une fois, apprend que les fils sont fermés, n'y cherche plus et n'en propose pas.
geste lanceur; sleep 1
wtype -s 300 -d 20 "vacances"; sleep 3
grim "$ici/captures/reel-lanceur-borne.png"
[ "$(grep -c "'commande': 'fils'" "$t/faux-borne.log")" -le 1 ] || rate "PC borné : le lanceur cherche encore dans les fils"
geste fermer; sleep 1
if grep -E "qml|\.qml" "$t/qs-borne.log" | grep -E "WARN|ERROR"; then echo "ÉCHEC : QML se plaint (PC borné)"; code=1; fi
kill $Q $S $F 2>/dev/null; wait 2>/dev/null

grep -q "'commande': 'piece'" "$t/faux.log" || rate "la pièce n'a pas été demandée à la prise"
grep -q "'commande': 'fil_nouveau'" "$t/faux.log" && rate "un fil a été créé sans qu'on le demande"
grep -q "'commande': 'parler', 'texte': 'bonjour Igor', 'voix': False" "$t/faux.log" || rate "la question tapée n'est pas partie dans la conversation générale"
grep -q "'commande': 'concentration'" "$t/faux.log" || rate "la concentration n'est pas arrivée à la prise"
grep -q "'commande': 'sonner'" "$t/faux.log" || rate "« faire sonner » n'est pas arrivé à la prise"
if grep -E "qml|\.qml" "$t/qs.log" | grep -E "WARN|ERROR"; then echo "ÉCHEC : QML se plaint"; code=1; fi
cp "$t/qs.log" "$ici/qs.log"
cd /; [ -n "${IGOR_BANC_GARDER:-}" ] && echo "dossier d'essai gardé : $t" || rm -rf "$t"
[ $code -eq 0 ] && echo "essai réel : tout est passé (captures reel-*.png, lanceur-maison-fichiers.png)"
exit $code

#!/usr/bin/env bash
# Le banc d'essai de l'hôte de la fenêtre « Maison » : un compositeur sans écran (sway), un FAUX service (maison
# inventée), le VRAI hôte lancé par le VRAI gabarit de cloison (igor-fenetre.sh : bubblewrap), sous un compte sans droits.
#
#   nix shell nixpkgs#sway nixpkgs#grim nixpkgs#bubblewrap nixpkgs#nodejs -c bash bureau/fenetre/banc/banc.sh
#   IGOR_BANC_PYTHON=/chemin/vers/python3   un Python qui a PySide6 (avec QtWebEngine) ; sinon « python3 »
#
# Lancé en administrateur (conteneur d'essai), il se relance lui-même sous le compte « nobody » : le bac à sable de
# Chromium n'est JAMAIS coupé, ni ici ni ailleurs. Ce que le banc prouve (et écrit) :
#   1. la fenêtre s'ouvre dans la cloison, parle au service par le pont, et la capture n'est pas vide ;
#   2. les processus du moteur web n'ont pas « --no-sandbox », le moteur de rendu est sous seccomp et dans ses propres
#      espaces de noms ; tout le programme est dans un espace réseau à lui (aucune interface) ;
#   3. un second lancement ne crée pas de seconde fenêtre et montre la pièce demandée ;
#   4. écran verrouillé : la fenêtre se vide ;
#   5. une page hostile (banc/hostile.js) ne sort pas : ni réseau, ni fichier, ni fenêtre, ni navigation, ni eval, ni
#      commande hors liste ; l'écouteur local ne reçoit aucune connexion ;
#   6. l'hôte refuse de démarrer si l'environnement veut couper le bac à sable ;
#   7. une sonde lancée dans la cloison ne voit ni dossier personnel, ni réseau, ni rien d'autre de /run que la prise
#      réservée à la fenêtre (ni la prise entière du service, ni son fichier d'état) ;
#   8. la page hostile détruit son pont (« deleteLater ») : la fenêtre se ferme, elle ne reste pas affichée sans garde.
# Limite connue : sans carte graphique ni EGL (conteneur), le moteur web tourne avec « --disable-gpu » (drapeau du
# banc seulement) : la maquette 3D n'y est pas dessinée, la fenêtre montre ses tuiles. La maquette elle-même est
# essayée dans Chromium par fenetre/test/page.mjs.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; fenetre="$(dirname "$ici")"
PY="${IGOR_BANC_PYTHON:-python3}"
for outil in sway grim bwrap node swaymsg setpriv pkill pgrep "$PY"; do
    command -v "$outil" >/dev/null || { echo "il manque « $outil » : lancez le banc par nix shell (voir l'en-tête)" >&2; exit 2; }
done
"$PY" -c "import PySide6.QtWebEngineWidgets" 2>/dev/null || { echo "ce Python n'a pas PySide6 avec QtWebEngine : IGOR_BANC_PYTHON=…" >&2; exit 2; }

if [ "$(id -u)" -eq 0 ]; then
    travail="$(mktemp -d /tmp/igor-banc.XXXXXX)"; chmod 755 "$travail"; chown nobody "$travail"
    # Les polices d'Igor se cherchent ici : le compte sans droits ne peut pas interroger le magasin.
    polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null | tr '\n' ' ')"
    setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups env IGOR_BANC_TRAVAIL="$travail" IGOR_BANC_POLICES="$polices" IGOR_BANC_PYTHON="$PY" PATH="$PATH" bash "$0" "$@"; code=$?
    mkdir -p "$ici/captures"; cp "$travail"/hote-[!p]*.png "$ici/captures/" 2>/dev/null
    rm -rf "$travail"; exit $code
fi
travail="${IGOR_BANC_TRAVAIL:-$(mktemp -d)}"
export XDG_RUNTIME_DIR="$travail/run" HOME="$travail/maison-du-banc" XDG_CACHE_HOME="$travail/cache"
mkdir -p "$XDG_RUNTIME_DIR" "$HOME" "$XDG_CACHE_HOME"; chmod 700 "$XDG_RUNTIME_DIR"
echo "un secret du banc" > "$HOME/secret"; echo "un autre" > "$XDG_RUNTIME_DIR/autre-prise"
# Ce que le vrai service pose à côté de la prise de la fenêtre, et que la cloison ne doit PAS montrer : son état, sa prise entière.
mkdir -p -m 700 "$XDG_RUNTIME_DIR/igor"; echo '{}' > "$XDG_RUNTIME_DIR/igor/etat.json"; echo "la prise entière" > "$XDG_RUNTIME_DIR/igor/prise"
sortie="$ici/captures"; [ -w "$sortie" ] || sortie="$travail"
rate=0
dire() { if [ "$1" -eq 0 ]; then echo "  ok   $2"; else echo "  RATÉ $2"; rate=$((rate + 1)); fi; }
# Le banc arrête tout ce qu'il a lancé (son sway, reconnu à SON fichier de configuration : l'enveloppe « sway » se
# détache du vrai compositeur ; son faux service, son écouteur, ses fenêtres), quoi qu'il arrive, et rien d'autre.
LANCES=""
menage() { pkill -f -- "-c $travail/sway.conf" 2>/dev/null; for p in $LANCES; do pkill -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done; for p in $LANCES; do wait "$p" 2>/dev/null; done; }
trap menage EXIT
trap 'exit 130' INT TERM

polices="${IGOR_BANC_POLICES:-$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null)}"
[ -n "$polices" ] || echo "(les polices d'Igor n'ont pas été trouvées : la capture sera sans texte)" >&2
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'; for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done; echo "<cachedir>/tmp/maison/cache/fontconfig</cachedir></fontconfig>"; } > "$travail/fonts.conf"
node -e 'import(process.argv[1]).then((m) => console.log(JSON.stringify({ plan: m.PLAN, vue: m.vue() })))' "$fenetre/test/maison-fictive.mjs" > "$travail/maison.json"
# La page hostile : la même page, app.js remplacé.
mkdir "$travail/hostile"; cp "$fenetre"/page/* "$travail/hostile/"; cp "$ici/hostile.js" "$travail/hostile/app.js"
# Le gabarit de la cloison, avec les chemins du banc. `@plus@` : ce que le banc ajoute (le dépôt en lecture seule à la
# place du magasin, le rendu logiciel). Trois rendus : la vraie page, la page hostile, la sonde.
gabarit() { # $1 page  $2 fichier  [$3 remplace le programme]
    sed -e 's|@chemin@|$PATH|' -e "s|@bwrap@|$(command -v bwrap)|; s|@python@|$(command -v "$PY")|; s|@paquet@|$fenetre|; s|@page@|$1|; s|@polices@|$travail/fonts.conf|" \
        -e "s|@plus@|--ro-bind $fenetre $fenetre --ro-bind $travail/hostile $travail/hostile --ro-bind $travail/fonts.conf $travail/fonts.conf --ro-bind-try /usr /usr --ro-bind-try /lib /lib --ro-bind-try /lib64 /lib64 --ro-bind-try /bin /bin --setenv QTWEBENGINE_CHROMIUM_FLAGS --disable-gpu --setenv QT_QUICK_BACKEND software|" \
        ${3:+-e "s|-P -m igor_fenetre \"\$@\"|$3|"} "$fenetre/igor-fenetre.sh" > "$2"; chmod +x "$2"
}
gabarit "$fenetre/page" "$travail/igor-fenetre"
gabarit "$travail/hostile" "$travail/igor-fenetre-hostile"
gabarit "$fenetre/page" "$travail/igor-sonde" "$ici/sonde.py 47999 $HOME/secret $XDG_RUNTIME_DIR/autre-prise"

export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 LC_ALL=C.UTF-8
unset HYPRLAND_INSTANCE_SIGNATURE QTWEBENGINE_CHROMIUM_FLAGS QTWEBENGINE_DISABLE_SANDBOX
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\ndefault_border none\n' > "$travail/sway.conf"
sway -c "$travail/sway.conf" > "$travail/sway.log" 2>&1 & S=$!; LANCES="$LANCES $S"
"$PY" "$ici/faux_service.py" "$XDG_RUNTIME_DIR/igor/fenetre/prise" "$travail/maison.json" "$travail/journal" & F=$!; LANCES="$LANCES $F"
"$PY" -c 'import socket, sys
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("127.0.0.1", 47999)); s.listen(8)
while True:
    c, _ = s.accept(); open(sys.argv[1], "a").write("connexion\n"); c.close()' "$travail/ecoute" & E=$!; LANCES="$LANCES $E"
sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
export SWAYSOCK="$(ls "$XDG_RUNTIME_DIR"/sway-ipc.*.sock 2>/dev/null | head -1)"
[ -n "$WAYLAND_DISPLAY" ] || { echo "sway n'a pas démarré :" >&2; cat "$travail/sway.log" >&2; kill $S $F $E 2>/dev/null; exit 1; }
fenetres() { swaymsg -t get_tree | grep -c '"app_id": "igor-maison"'; }
couleurs() { "$PY" -c 'import sys
from PySide6.QtGui import QImage
i = QImage(sys.argv[1]); print(len({i.pixel(x, y) for x in range(0, i.width(), 16) for y in range(0, i.height(), 16)}))' "$1" 2>/dev/null; }
fini() { kill "$@" 2>/dev/null; for p in "$@"; do wait "$p" 2>/dev/null; done; }

echo "1. La fenêtre, dans sa cloison"
"$travail/igor-fenetre" maison > "$travail/hote.log" 2>&1 & H=$!; LANCES="$LANCES $H"
sleep "${IGOR_BANC_ATTENTE:-12}"
grim "$travail/hote-maison.png"
[ "$(fenetres)" = 1 ]; dire $? "une fenêtre « igor-maison » est ouverte"
grep -q '^maison_vue' "$travail/journal" && grep -q '^maison_plan' "$travail/journal"; dire $? "la page a lu la vue et le plan par le pont (vrai QWebChannel, vraie prise)"
[ "$(couleurs "$travail/hote-maison.png")" -gt 40 ]; dire $? "la capture n'est pas vide ($(couleurs "$travail/hote-maison.png") couleurs)"

echo "2. Le bac à sable de Chromium et la cloison"
moteurs="$(pgrep -f QtWebEngineProcess)"
[ -n "$moteurs" ]; dire $? "le moteur web tourne ($(echo $moteurs | wc -w) processus)"
! cat $(for p in $moteurs $(pgrep -f 'igor_fenetre'); do echo /proc/$p/cmdline; done) 2>/dev/null | tr '\0' '\n' | grep -qx -- '--no-sandbox\|--disable-seccomp-filter-sandbox\|--disable-namespace-sandbox\|--single-process'; dire $? "aucun processus n'a « --no-sandbox » ni un drapeau qui coupe le bac à sable"
# Les processus nés du zygote gardent sa ligne de commande : le moteur de rendu se reconnaît à son filtre seccomp.
rendu=""; for p in $moteurs; do grep -q '^Seccomp:[[:space:]]*2' /proc/$p/status && rendu="$rendu $p"; done
[ -n "$rendu" ]; dire $? "un processus du moteur web au moins est sous seccomp, mode filtre (processus$rendu)"
hote=""; for p in $(pgrep -f -- '-m igor_fenetre'); do [ "$(cat /proc/$p/comm)" = bwrap ] || hote=$p; done
ok=0; for p in $rendu; do [ "$(readlink /proc/$p/ns/pid)" != "$(readlink /proc/$hote/ns/pid)" ] && [ "$(readlink /proc/$p/ns/user)" != "$(readlink /proc/$hote/ns/user)" ] || ok=1; done; dire $ok "le moteur de rendu a ses propres espaces de noms (utilisateur, processus), distincts de ceux de l'hôte"
[ "$(readlink /proc/$hote/ns/net)" != "$(readlink /proc/self/ns/net)" ] && [ "$(readlink /proc/$hote/ns/user)" != "$(readlink /proc/self/ns/user)" ] && [ "$(readlink /proc/$hote/ns/mnt)" != "$(readlink /proc/self/ns/mnt)" ]; dire $? "l'hôte entier est dans la cloison (espaces réseau, utilisateur et montage à lui)"

echo "3. Une seule fenêtre"
timeout 10 "$travail/igor-fenetre" maison --piece 3; dire $? "un second lancement (« --piece 3 ») rend la main tout de suite"
sleep 3
[ "$(fenetres)" = 1 ]; dire $? "toujours une seule fenêtre"
grim "$travail/hote-piece.png"
timeout 5 "$travail/igor-fenetre" maison --piece 12 2>/dev/null; [ $? -eq 2 ]; dire $? "un argument hors de la forme admise est refusé (code 2)"
timeout 5 "$travail/igor-fenetre" maison --remote-debugging-port=9222 2>/dev/null; [ $? -eq 2 ]; dire $? "aucune option n'atteint le moteur web (code 2)"

echo "4. Écran verrouillé"
echo verrouille > "$travail/journal.etat"; sleep 5
grim "$travail/hote-verrouille.png"
[ "$(couleurs "$travail/hote-verrouille.png")" -lt 8 ]; dire $? "la fenêtre est vidée (page vide : $(couleurs "$travail/hote-verrouille.png") couleurs)"
: > "$travail/journal"; sleep 3
! grep -q '^maison_' "$travail/journal"; dire $? "verrouillée, la page ne demande plus rien de la maison"
echo normal > "$travail/journal.etat"; sleep 6
grep -q '^maison_vue' "$travail/journal"; dire $? "déverrouillée, elle relit la maison"
fini $H

echo "5. Une page hostile"
: > "$travail/journal"; rm -f "$travail/ecoute"
"$travail/igor-fenetre-hostile" maison > "$travail/hostile.log" 2>&1 & H=$!; LANCES="$LANCES $H"
sleep "${IGOR_BANC_ATTENTE:-12}"
grep -q '^maison_ambiance scene\.bilan_' "$travail/journal"; dire $? "la page hostile a rendu son bilan par le pont"
grep -qx 'maison_ambiance scene.bilan_rien' "$travail/journal"; dire $? "rien n'est passé : $(grep '^maison_ambiance scene.bilan_' "$travail/journal" | head -1)"
grep -qx 'maison_ambiance scene.toujours_la' "$travail/journal"; dire $? "la navigation hors de la page a été refusée (la page est toujours là)"
[ ! -s "$travail/ecoute" ]; dire $? "l'écouteur local n'a reçu aucune connexion"
! grep -qv '^maison_\|^session' "$travail/journal"; dire $? "le service n'a reçu que des commandes de la maison"
grep -qx 'maison_ambiance scene.pont_minimal' "$travail/journal"; dire $? "le pont n'offre à la page que demander, pret et ses trois signaux (rien d'interne)"
# En dernier, la page hostile détruit son pont : l'hôte vide la page et ferme la fenêtre (elle ne reste pas sans garde).
sleep 6
! kill -0 $H 2>/dev/null; dire $? "pont détruit par la page : l'hôte s'est arrêté de lui-même"
[ "$(fenetres)" = 0 ]; dire $? "et la fenêtre est fermée"
fini $H

echo "6. Les refus de l'hôte (hors cloison : la cloison, elle, remet l'environnement à zéro)"
(export PYTHONPATH="$fenetre"; QTWEBENGINE_DISABLE_SANDBOX=1 timeout 10 "$PY" -P -m igor_fenetre maison 2>/dev/null); [ $? -eq 2 ]; dire $? "QTWEBENGINE_DISABLE_SANDBOX : refus (code 2)"
(export PYTHONPATH="$fenetre"; QTWEBENGINE_CHROMIUM_FLAGS="--no-sandbox" timeout 10 "$PY" -P -m igor_fenetre maison 2>/dev/null); [ $? -eq 2 ]; dire $? "QTWEBENGINE_CHROMIUM_FLAGS=--no-sandbox : refus (code 2)"
(export PYTHONPATH="$fenetre"; QTWEBENGINE_CHROMIUM_FLAGS="--remote-debugging-port=9222" timeout 10 "$PY" -P -m igor_fenetre maison 2>/dev/null); [ $? -eq 2 ]; dire $? "débogage à distance : refus (code 2)"
[ "$(fenetres)" = 0 ]; dire $? "aucune fenêtre n'est née de ces essais"

echo "7. Ce qu'on voit depuis la cloison (sonde)"
QTWEBENGINE_DISABLE_SANDBOX=1 SECRET_DU_BANC=oui "$travail/igor-sonde" maison > "$travail/sonde.json" 2> "$travail/sonde.log"
"$PY" - "$travail/sonde.json" "$(basename "$WAYLAND_DISPLAY")" <<'PYEOF'; dire $? "la sonde : $(cat "$travail/sonde.verdict" 2>/dev/null)"
import json, os, sys
try:
    v = json.load(open(sys.argv[1]))
except ValueError:
    open(os.path.dirname(sys.argv[1]) + "/sonde.verdict", "w").write("pas de réponse de la sonde")
    sys.exit(1)
faux = []
if v["interfaces"] not in ([], ["lo"]): faux.append("interfaces " + str(v["interfaces"]))
if v["boucle_locale"]: faux.append("la boucle locale de la machine est joignable")
# /home n'existe dans la cloison du banc que parce que le dépôt y est (en lecture seule, à la place du magasin).
if v["root"] is not None or v["secrets"]: faux.append("un dossier personnel ou une autre prise est visible")
if sorted(v["execution"]) != sorted(["igor", "igor-fenetre", sys.argv[2]]): faux.append("dossier d'exécution : " + str(v["execution"]))
if v["igor"] != ["fenetre"] or v["fenetre"] != ["prise"]: faux.append("dossier du service : " + str(v["igor"]) + " " + str(v["fenetre"]))
if v["prise_entiere"] is not None: faux.append("la prise entière du service est joignable")
if v["passes"]: faux.append("par la prise de la fenêtre passent : " + " ".join(v["passes"]))
if v["run"] not in ([], ["user"], ["opengl-driver"], ["opengl-driver", "user"]): faux.append("/run : " + str(v["run"]))
if not v["service"]: faux.append("la prise du service ne répond pas")
if v["ecrit_magasin"]: faux.append("le magasin est inscriptible")
if any(k in v["environnement"] for k in ("QTWEBENGINE_DISABLE_SANDBOX", "SECRET_DU_BANC", "SWAYSOCK", "DBUS_SESSION_BUS_ADDRESS", "SSH_AUTH_SOCK")): faux.append("l'environnement n'est pas remis à zéro")
open(os.path.dirname(sys.argv[1]) + "/sonde.verdict", "w").write("; ".join(faux) or "ni réseau, ni dossier personnel, ni autre prise ; du service, la seule prise de la fenêtre, qui répond et refuse parler, les fils, la position du téléphone ; environnement remis à zéro (racine : " + " ".join(v["racine"]) + ")")
sys.exit(1 if faux else 0)
PYEOF

fini $S $F $E
if [ "$sortie" != "$travail" ]; then cp "$travail"/hote-*.png "$sortie/"; fi
[ $rate -eq 0 ] || { echo "--- journal de l'hôte"; tail -5 "$travail/hote.log" "$travail/hostile.log" "$travail/sonde.log" 2>/dev/null | cut -c1-300; }
[ -n "${IGOR_BANC_TRAVAIL:-}" ] || rm -rf "$travail"
[ $rate -eq 0 ] && echo "Tout passe." || echo "$rate essai(s) RATÉ(S)."
exit $rate

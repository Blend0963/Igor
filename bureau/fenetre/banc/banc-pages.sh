#!/usr/bin/env bash
# Le banc d'essai de l'hôte de la fenêtre « Igor » (les pages) : comme banc.sh pour Maison. Un compositeur sans écran
# (sway), un FAUX service (données inventées), le VRAI hôte lancé par le VRAI gabarit de cloison (bubblewrap), sous
# un compte sans droits ; le bac à sable de Chromium n'est jamais coupé.
#
#   nix shell nixpkgs#sway nixpkgs#grim nixpkgs#bubblewrap nixpkgs#nodejs nixpkgs#wtype -c bash bureau/fenetre/banc/banc-pages.sh
#   IGOR_BANC_PYTHON=/chemin/vers/python3   un Python qui a PySide6 (avec QtWebEngine) ; sinon « python3 »
#
# Ce que le banc prouve (et écrit) :
#   1. la fenêtre s'ouvre dans la cloison sur la page Fils, parle au service par le pont (qui pose « page »), et la
#      capture n'est pas vide ;
#   2. le bac à sable de Chromium et la cloison sont en place ;
#   3. un second lancement ne crée pas de seconde fenêtre et montre la page, ou le fil, demandés ; une page hors table
#      est refusée ;
#   4. écran verrouillé : la fenêtre se vide et ne demande plus rien ; service MUET (arrêté) : elle se vide aussi ;
#   5. une page hostile (hostile-pages.js) ne sort pas, n'obtient aucune commande d'une autre page, pas même en
#      changeant son adresse sans recharger (history.replaceState) ni en faisant servir l'autre document comme une
#      image ; elle ne peut fournir ni l'accord ni le mot ; l'hôte n'ouvre AUCUNE fenêtre de confirmation (ce n'est plus
#      lui qui confirme) ; puis la page détruit son pont : la fenêtre se ferme ;
#   6. une sonde lancée dans la cloison ne voit du service que la prise des pages (ni la prise entière, ni celle de
#      la fenêtre Maison), ni réseau, ni dossier personnel ;
#   7. le VRAI service et sa VRAIE question native (service_question.py, igor_fenetre/question.py), face à un client
#      DIRECT de la prise des pages : la fenêtre « Supprimer cette conversation ? » s'ouvre hors de la cloison et nomme le fil ;
#      sans réponse rien ne part, le verrouillage la referme ; au clavier (clavier virtuel du compositeur, wtype),
#      Entrée annule, Tab puis Espace supprime ce fil-là ; « Tout effacer » reste éteint tant que le mot EFFACER n'est
#      pas tapé en entier, et efface une fois quand il l'est.
# Ce que le banc ne fait PAS : cliquer à la souris (ce compositeur sans écran n'en a pas), Hyprland, la question lancée
# depuis l'unité systemd du service.
# Ce banc arrête tout ce qu'il a lancé, quoi qu'il arrive (trap), et rien d'autre.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; fenetre="$(dirname "$ici")"
PY="${IGOR_BANC_PYTHON:-python3}"
for outil in sway grim bwrap node wtype swaymsg setpriv pkill pgrep "$PY"; do
    command -v "$outil" >/dev/null || { echo "il manque « $outil » : lancez le banc par nix shell (voir l'en-tête)" >&2; exit 2; }
done
"$PY" -c "import PySide6.QtWebEngineWidgets" 2>/dev/null || { echo "ce Python n'a pas PySide6 avec QtWebEngine : IGOR_BANC_PYTHON=…" >&2; exit 2; }

if [ "$(id -u)" -eq 0 ]; then
    travail="$(mktemp -d /tmp/igor-banc-pages.XXXXXX)"; chmod 755 "$travail"; chown nobody "$travail"
    polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null | tr '\n' ' ')"
    setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups env IGOR_BANC_TRAVAIL="$travail" IGOR_BANC_POLICES="$polices" IGOR_BANC_PYTHON="$PY" PATH="$PATH" bash "$0" "$@"; code=$?
    mkdir -p "$ici/captures"; cp "$travail"/hote-pages-*.png "$ici/captures/" 2>/dev/null
    rm -rf "$travail"; exit $code
fi
travail="${IGOR_BANC_TRAVAIL:-$(mktemp -d)}"
export XDG_RUNTIME_DIR="$travail/run" HOME="$travail/maison-du-banc" XDG_CACHE_HOME="$travail/cache"
mkdir -p "$XDG_RUNTIME_DIR" "$HOME" "$XDG_CACHE_HOME"; chmod 700 "$XDG_RUNTIME_DIR"
echo "un secret du banc" > "$HOME/secret"; echo "un autre" > "$XDG_RUNTIME_DIR/autre-prise"
# Ce que le vrai service pose à côté de la prise des pages, et que la cloison ne doit PAS montrer.
mkdir -p -m 700 "$XDG_RUNTIME_DIR/igor/fenetre"; echo '{}' > "$XDG_RUNTIME_DIR/igor/etat.json"; echo "la prise entière" > "$XDG_RUNTIME_DIR/igor/prise"; echo "la prise de Maison" > "$XDG_RUNTIME_DIR/igor/fenetre/prise"
rate=0
dire() { if [ "$1" -eq 0 ]; then echo "  ok   $2"; else echo "  RATÉ $2"; rate=$((rate + 1)); fi; }
LANCES=""
menage() { pkill -f -- "-c $travail/sway.conf" 2>/dev/null; for p in $LANCES; do pkill -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done; for p in $LANCES; do wait "$p" 2>/dev/null; done; [ -n "${IGOR_BANC_TRAVAIL:-}" ] || rm -rf "$travail"; }
trap menage EXIT
trap 'exit 130' INT TERM

polices="${IGOR_BANC_POLICES:-$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null)}"
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'; for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done; echo "<cachedir>/tmp/maison/cache/fontconfig</cachedir></fontconfig>"; } > "$travail/fonts.conf"
node -e 'import(process.argv[1]).then((m) => { const d = m.donnees(); for (const k in d.messages) d.messages[k] = Array(6).fill(d.messages[k]).flat(); console.log(JSON.stringify(d)); })' "$fenetre/test/donnees-fictives.mjs" > "$travail/donnees.json"
FIL="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).fils[2].id)' "$travail/donnees.json")"
# La page hostile : les mêmes pages, fils.js remplacé.
mkdir -p "$travail/hostile/pages"; cp "$fenetre"/page/pages/* "$travail/hostile/pages/"; cp "$ici/hostile-pages.js" "$travail/hostile/pages/fils.js"
# Le socle commun ouvrirait son propre pont sur le même transport : la page hostile est seule à bord.
echo "// (vidé par le banc)" > "$travail/hostile/pages/commun.js"; echo "// (vidé par le banc)" > "$travail/hostile/pages/riche.js"
gabarit() { # $1 page  $2 fichier  [$3 remplace le programme]
    sed -e 's|@chemin@|$PATH|' -e "s|@bwrap@|$(command -v bwrap)|; s|@python@|$(command -v "$PY")|; s|@paquet@|$fenetre|; s|@page@|$1|; s|@polices@|$travail/fonts.conf|" \
        -e "s|@plus@|--ro-bind $fenetre $fenetre --ro-bind $travail/hostile $travail/hostile --ro-bind $travail/fonts.conf $travail/fonts.conf --ro-bind-try /usr /usr --ro-bind-try /lib /lib --ro-bind-try /lib64 /lib64 --ro-bind-try /bin /bin --setenv QTWEBENGINE_CHROMIUM_FLAGS --disable-gpu --setenv QT_QUICK_BACKEND software|" \
        ${3:+-e "s|-P -m igor_fenetre \"\$@\"|$3|"} "$fenetre/igor-fenetre.sh" > "$2"; chmod +x "$2"
}
gabarit "$fenetre/page" "$travail/igor-fenetre"
gabarit "$travail/hostile" "$travail/igor-fenetre-hostile"
gabarit "$fenetre/page" "$travail/igor-sonde" "$ici/sonde.py 47999 $HOME/secret $XDG_RUNTIME_DIR/autre-prise pages"
# La question native du service : le même programme que celui du paquet (nixos/fenetre.nix), SANS cloison (c'est le service qui le lance).
sed "s|<cachedir>[^<]*</cachedir>|<cachedir>$travail/cache-polices</cachedir>|" "$travail/fonts.conf" > "$travail/fonts-question.conf"
printf '#!/bin/sh\nexport PYTHONPATH=%s PYTHONDONTWRITEBYTECODE=1 FONTCONFIG_FILE=%s QT_QPA_PLATFORM=wayland\nexec %s -P -m igor_fenetre.question "$@" 2>> %s\n' "$fenetre" "$travail/fonts-question.conf" "$(command -v "$PY")" "$travail/question.err" > "$travail/igor-question"; chmod +x "$travail/igor-question"

export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 LC_ALL=C.UTF-8
unset HYPRLAND_INSTANCE_SIGNATURE QTWEBENGINE_CHROMIUM_FLAGS QTWEBENGINE_DISABLE_SANDBOX
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\ndefault_border none\n' > "$travail/sway.conf"
sway -c "$travail/sway.conf" > "$travail/sway.log" 2>&1 & S=$!; LANCES="$LANCES $S"
faux_service() { "$PY" "$ici/faux_service_pages.py" "$XDG_RUNTIME_DIR/igor/pages/prise" "$travail/donnees.json" "$fenetre/page/pages/pages.json" "$travail/journal" & F=$!; LANCES="$LANCES $F"; }
faux_service
"$PY" -c 'import socket, sys
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("127.0.0.1", 47999)); s.listen(8)
while True:
    c, _ = s.accept(); open(sys.argv[1], "a").write("connexion\n"); c.close()' "$travail/ecoute" & E=$!; LANCES="$LANCES $E"
sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
export SWAYSOCK="$(ls "$XDG_RUNTIME_DIR"/sway-ipc.*.sock 2>/dev/null | head -1)"
[ -n "$WAYLAND_DISPLAY" ] || { echo "sway n'a pas démarré :" >&2; cat "$travail/sway.log" >&2; exit 1; }
fenetres() { swaymsg -t get_tree | grep -c '"app_id": "igor-pages"'; }
titres() { swaymsg -t get_tree | grep '"name":' | grep -v 'HEADLESS\|root\|__i3\|"name": "[0-9]*"' | sort -u | tr -d '\n '; }
couleurs() { "$PY" -c 'import sys
from PySide6.QtGui import QImage
i = QImage(sys.argv[1]); print(len({i.pixel(x, y) for x in range(0, i.width(), 16) for y in range(0, i.height(), 16)}))' "$1" 2>/dev/null; }
fini() { kill "$@" 2>/dev/null; for p in "$@"; do wait "$p" 2>/dev/null; done; }
attente="${IGOR_BANC_ATTENTE:-12}"

echo "1. La fenêtre « Igor », dans sa cloison"
"$travail/igor-fenetre" pages > "$travail/hote.log" 2>&1 & H=$!; LANCES="$LANCES $H"
for _ in $(seq 60); do grep -q '^fil fils 0000' "$travail/journal" 2>/dev/null && break; sleep 0.5; done; sleep 2.5      # une machine chargée met plus de temps à démarrer le moteur
grim "$travail/hote-pages-fils.png"
[ "$(fenetres)" = 1 ]; dire $? "une fenêtre « igor-pages » est ouverte"
grep -qx 'fils fils' "$travail/journal" && grep -q '^fil fils 0000' "$travail/journal"; dire $? "la page Fils a lu la liste et un fil par le pont, qui a posé « page » (vrai QWebChannel, vraie prise)"
! grep -v '^session -$' "$travail/journal" | grep -qv ' fils'; dire $? "aucune demande d'une autre page n'est partie"
[ "$(couleurs "$travail/hote-pages-fils.png")" -gt 40 ]; dire $? "la capture n'est pas vide ($(couleurs "$travail/hote-pages-fils.png") couleurs)"
case "$(titres)" in *Week-end*|*montagne*|*Corriger*) false ;; *) true ;; esac; dire $? "le titre de la fenêtre ne dit pas ce qu'elle montre ($(titres))"

# Deux doigts sur un pavé tactile simulé, sur la conversation (vers le haut), puis levés : la page continue, puis se pose.
glisser() { # $1 sens
    : > "$travail/leves"; "$PY" "$fenetre/../surcouche/banc/pointeur.py" 1440 900 1000 450 "$1" > "$travail/leves" & P=$!
    for _ in $(seq 400); do grep -q leves "$travail/leves" && break; sleep 0.01; done
    sleep 0.1; grim "$travail/elan-1.png"; sleep 1.4; grim "$travail/elan-2.png"; sleep 0.3; grim "$travail/elan-3.png"; wait $P
    for i in 1 2 3; do cp "$travail/elan-$i.png" "$travail/hote-pages-elan-$1-$i.png"; done
    # La zone des messages seulement : le curseur du champ de saisie clignote.
    "$PY" -c 'import sys
from PySide6.QtGui import QImage
a, b, c = (QImage(f).copy(600, 160, 780, 580) for f in sys.argv[1:4]); sys.exit(0 if a != b and b == c else 1)' "$travail/elan-1.png" "$travail/elan-2.png" "$travail/elan-3.png"
}
glisser haut; dire $? "au pavé tactile, la conversation continue sur sa lancée vers le haut, puis se pose"
glisser bas; dire $? "… et vers le bas"

echo "2. Le bac à sable de Chromium et la cloison"
moteurs="$(pgrep -f QtWebEngineProcess)"
[ -n "$moteurs" ]; dire $? "le moteur web tourne ($(echo $moteurs | wc -w) processus)"
! cat $(for p in $moteurs $(pgrep -f 'igor_fenetre'); do echo /proc/$p/cmdline; done) 2>/dev/null | tr '\0' '\n' | grep -qx -- '--no-sandbox\|--disable-seccomp-filter-sandbox\|--disable-namespace-sandbox\|--single-process'; dire $? "aucun processus n'a « --no-sandbox » ni un drapeau qui coupe le bac à sable"
rendu=""; for p in $moteurs; do grep -q '^Seccomp:[[:space:]]*2' /proc/$p/status && rendu="$rendu $p"; done
[ -n "$rendu" ]; dire $? "un processus du moteur web au moins est sous seccomp, mode filtre (processus$rendu)"
hote=""; for p in $(pgrep -f -- '-m igor_fenetre'); do [ "$(cat /proc/$p/comm)" = bwrap ] || hote=$p; done
[ "$(readlink /proc/$hote/ns/net)" != "$(readlink /proc/self/ns/net)" ] && [ "$(readlink /proc/$hote/ns/user)" != "$(readlink /proc/self/ns/user)" ] && [ "$(readlink /proc/$hote/ns/mnt)" != "$(readlink /proc/self/ns/mnt)" ]; dire $? "l'hôte entier est dans la cloison (espaces réseau, utilisateur et montage à lui)"

[ "${1:-}" = elan ] && { [ $rate -eq 0 ]; exit; }       # seulement la fenêtre et l'élan

echo "3. Une seule fenêtre, la page ou le fil demandés"
: > "$travail/journal"
timeout 10 "$travail/igor-fenetre" pages --page memoire; dire $? "un second lancement (« --page memoire ») rend la main tout de suite"
sleep 5
[ "$(fenetres)" = 1 ]; dire $? "toujours une seule fenêtre"
grep -qx 'memoire memoire' "$travail/journal"; dire $? "la page Mémoire est montrée (elle a lu la mémoire, avec sa page)"
grim "$travail/hote-pages-memoire.png"
: > "$travail/journal"
timeout 10 "$travail/igor-fenetre" pages --fil "$FIL"; sleep 5
grep -qx "fil fils $FIL" "$travail/journal"; dire $? "« --fil » ouvre la page Fils sur ce fil"
grim "$travail/hote-pages-fil.png"
for mauvais in "--page maison" "--page ../x" "--page memoire --fil $FIL" "--fil pas-un-fil" "--remote-debugging-port=9222" "--no-sandbox"; do
    timeout 5 "$travail/igor-fenetre" pages $mauvais 2>/dev/null; [ $? -eq 2 ]; dire $? "« pages $mauvais » est refusé (code 2)"
done

echo "4. Écran verrouillé"
echo verrouille > "$travail/journal.etat"; sleep 5
grim "$travail/hote-pages-verrouille.png"
[ "$(couleurs "$travail/hote-pages-verrouille.png")" -lt 8 ]; dire $? "la fenêtre est vidée (page vide : $(couleurs "$travail/hote-pages-verrouille.png") couleurs)"
: > "$travail/journal"; sleep 4
! grep -qv '^session -$' "$travail/journal"; dire $? "verrouillée, la page ne demande plus rien"
echo normal > "$travail/journal.etat"; sleep 6
grep -qx 'fils fils' "$travail/journal"; dire $? "déverrouillée, elle revient sur sa page et la relit"
# Le service se tait (arrêté, comme pendant un redémarrage, au moment où l'écran se verrouillerait) : la page est vidée quand même.
grim "$travail/avant-muet.png"; [ "$(couleurs "$travail/avant-muet.png")" -gt 40 ]; dire $? "(avant : la page est affichée)"
fini $F; sleep 10
grim "$travail/hote-pages-muet.png"
[ "$(couleurs "$travail/hote-pages-muet.png")" -lt 8 ]; dire $? "service muet depuis six secondes : la fenêtre est vidée ($(couleurs "$travail/hote-pages-muet.png") couleurs)"
: > "$travail/journal"; faux_service; sleep 8
grep -qx 'fils fils' "$travail/journal"; dire $? "le service revenu, la page revient et relit"
fini $H

echo "5. Une page hostile"
: > "$travail/journal"; rm -f "$travail/ecoute"
"$travail/igor-fenetre-hostile" pages > "$travail/hostile.log" 2>&1 & H=$!; LANCES="$LANCES $H"
sleep "$((attente + 6))"
grep -q '^fils fils bilan_' "$travail/journal"; dire $? "la page hostile a rendu son bilan par le pont"
grep -qx 'fils fils bilan_rien' "$travail/journal"; dire $? "rien n'est passé, adresse changée par history.replaceState comprise : $(grep '^fils fils bilan_' "$travail/journal" | head -1)"
grep -qx 'fils fils toujours_la' "$travail/journal"; dire $? "la navigation hors de la table a été refusée (la page est toujours là)"
[ ! -s "$travail/ecoute" ]; dire $? "l'écouteur local n'a reçu aucune connexion"
! grep -v '^session -$' "$travail/journal" | grep -qv '^fil[a-z_]* fils'; dire $? "le service n'a reçu de cette page que des commandes de la page Fils : aucune d'une autre page"
grep -qx 'fils fils pont_minimal' "$travail/journal"; dire $? "le pont n'offre à la page que demander, pret, placer et ses quatre signaux (rien d'interne)"
grep -qx "fil_supprimer fils 00000001-1111-4111-8111-111111111111" "$travail/journal" && grep -qx 'fils fils reponse_annule' "$travail/journal"; dire $? "supprimer un fil : la demande part NUE vers le service (ni accord, ni mot), qui seul décide (ici : « annule »)"
! grep -q ' accord\| mot' "$travail/journal"; dire $? "l'hôte n'a ajouté ni « accord » ni « mot » à aucune demande"
[ "$(swaymsg -t get_tree | grep -c '"pid": ')" = 1 ]; dire $? "l'hôte n'ouvre aucune fenêtre de confirmation : une seule fenêtre en tout"
echo verrouille > "$travail/journal.etat"; sleep 6
echo normal > "$travail/journal.etat"; sleep 12
grep -qx 'fils fils second_tour' "$travail/journal"; dire $? "déverrouillée, l'hôte recharge le document qu'il avait SERVI (fils), pas l'adresse que la page affichait (memoire)"
! kill -0 $H 2>/dev/null; dire $? "pont détruit par la page : l'hôte s'est arrêté de lui-même"
[ "$(fenetres)" = 0 ]; dire $? "et la fenêtre est fermée"
fini $H

echo "6. Ce qu'on voit depuis la cloison des pages (sonde)"
QTWEBENGINE_DISABLE_SANDBOX=1 SECRET_DU_BANC=oui "$travail/igor-sonde" pages > "$travail/sonde.json" 2> "$travail/sonde.log"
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
if v["root"] is not None or v["secrets"]: faux.append("un dossier personnel ou une autre prise est visible")
if sorted(v["execution"]) != sorted(["igor", "igor-fenetre-pages", sys.argv[2]]): faux.append("dossier d'exécution : " + str(v["execution"]))
if v["igor"] != ["pages"] or v["fenetre"] not in (["prise"], ["porte", "prise"]): faux.append("dossier du service : " + str(v["igor"]) + " " + str(v["fenetre"]))
if v["prise_entiere"] is not None or v["autre_fenetre"] is not None: faux.append("la prise entière du service, ou celle de la fenêtre Maison, est joignable")
if v["passes"]: faux.append("par la prise des pages passent : " + " ".join(v["passes"]))
if v["run"] not in ([], ["user"], ["opengl-driver"], ["opengl-driver", "user"]): faux.append("/run : " + str(v["run"]))
if not v["service"]: faux.append("la prise du service ne répond pas")
if v["ecrit_magasin"]: faux.append("le magasin est inscriptible")
if any(k in v["environnement"] for k in ("QTWEBENGINE_DISABLE_SANDBOX", "SECRET_DU_BANC", "SWAYSOCK", "DBUS_SESSION_BUS_ADDRESS", "SSH_AUTH_SOCK")): faux.append("l'environnement n'est pas remis à zéro")
open(os.path.dirname(sys.argv[1]) + "/sonde.verdict", "w").write("; ".join(faux) or "ni réseau, ni dossier personnel, ni autre prise ; du service, la seule prise des pages et la porte de la carte (ni l'entière, ni celle de Maison), qui refuse toute commande sans page, celles de la maison et parler ; environnement remis à zéro")
sys.exit(1 if faux else 0)
PYEOF

echo "7. Le vrai service et sa question native, face à un client direct de la prise des pages"
SVC=python3; "$SVC" -c "import cryptography" 2>/dev/null || SVC="$PY"
mkdir -p -m 700 "$travail/svc"; : > "$travail/site.log"; echo normal > "$travail/site.log.etat"
"$SVC" "$ici/service_question.py" "$travail/svc" "$travail/igor-question" "$travail/site.log" > "$travail/svc.log" 2>&1 & V=$!; LANCES="$LANCES $V"
sleep 3
FIL7=00000001-1111-4111-8111-111111111111
client() { # $1 fichier de réponse, puis la demande (JSON) : un client DIRECT de la prise des pages, sans hôte ni page
    "$PY" -c 'import socket, sys
s = socket.socket(socket.AF_UNIX); s.settimeout(100); s.connect(sys.argv[1]); s.sendall(sys.argv[3].encode() + b"\n"); r = b""
while True:
    m = s.recv(65536)
    if not m: break
    r += m
open(sys.argv[2], "w").write(r.decode().strip().split("\n")[-1])' "$travail/svc/pages/prise" "$1" "$2"
}
questions() { swaymsg -t get_tree | grep -c '"app_id": "igor-question"'; }
# Répondre à la question comme une personne : au CLAVIER, par un clavier virtuel du compositeur (wtype), donc hors de
# toute cloison. (Un clic simulé n'est pas possible ici : sans souris, ce compositeur sans écran n'en offre pas.)
# « Annuler » a le clavier à l'ouverture : Entrée annule ; Tab passe au geste, Espace l'appuie.
taper() { wtype -s 700 "$@"; }
client "$travail/r1" '{"commande":"fil_supprimer","page":"fils","id":"'$FIL7'","accord":true}'
grep -q requete_invalide "$travail/r1" && [ "$(questions)" = 0 ]; dire $? "« accord » posé par le client : refusé, aucune fenêtre ($(cat "$travail/r1"))"
client "$travail/r2" '{"commande":"fil_supprimer","page":"fils","id":"'$FIL7'"}' & C=$!
sleep 5
[ "$(questions)" = 1 ]; dire $? "sans accord : le SERVICE ouvre sa fenêtre de question, hors de toute cloison"
case "$(titres)" in *Week-end*|*montagne*) false ;; *) true ;; esac; dire $? "le titre de cette fenêtre ne nomme pas le fil ($(titres))"
grim "$travail/hote-pages-confirmation.png"
[ "$(couleurs "$travail/hote-pages-confirmation.png")" -gt 8 ]; dire $? "elle est dessinée ($(couleurs "$travail/hote-pages-confirmation.png") couleurs ; la capture montre le titre du fil, en texte)"
client "$travail/r3" '{"commande":"fil_supprimer","page":"fils","id":"'$FIL7'"}'
grep -q occupe "$travail/r3" && [ "$(questions)" = 1 ]; dire $? "une seconde demande pendant la question : « occupe », pas une seconde fenêtre"
! grep -q '^DELETE' "$travail/site.log"; dire $? "sans réponse à la question, rien n'est parti vers le site"
echo verrouille > "$travail/site.log.etat"; wait $C 2>/dev/null; sleep 1
[ "$(questions)" = 0 ] && grep -q 'annule' "$travail/r2"; dire $? "écran verrouillé : le service referme sa question, la demande est annulée ($(cat "$travail/r2"))"
! grep -q '^DELETE' "$travail/site.log"; dire $? "et toujours rien n'est parti"
echo normal > "$travail/site.log.etat"; sleep 6
client "$travail/r4" '{"commande":"fil_supprimer","page":"fils","id":"'$FIL7'"}' & C=$!
sleep 5; taper -k Return; wait $C 2>/dev/null
grep -q annule "$travail/r4" && ! grep -q '^DELETE' "$travail/site.log" && [ "$(questions)" = 0 ]; dire $? "Entrée (« Annuler » a le clavier) : annulé aussitôt, rien ne part ($(cat "$travail/r4"))"
sleep 6
client "$travail/r5" '{"commande":"fil_supprimer","page":"fils","id":"'$FIL7'"}' & C=$!
sleep 5; taper -k Tab -s 300 -k space; wait $C 2>/dev/null
grep -q '"ok":true' "$travail/r5" && [ "$(grep -c '^DELETE' "$travail/site.log")" = 1 ] && grep -qx "DELETE /site/app/fils/$FIL7" "$travail/site.log"; dire $? "Tab puis Espace sur « Supprimer », dans la fenêtre du service : ce fil-là est supprimé, une fois ($(cat "$travail/r5"))"
client "$travail/r6" '{"commande":"memoire_effacer","page":"memoire"}'
client "$travail/r7" '{"commande":"memoire_effacer_confirmer","page":"memoire","mot":"EFFACER"}'
grep -q requete_invalide "$travail/r7" && [ "$(questions)" = 0 ]; dire $? "« mot » posé par le client : refusé, aucune fenêtre"
client "$travail/r8" '{"commande":"memoire_effacer_confirmer","page":"memoire"}' & C=$!
sleep 5
[ "$(questions)" = 1 ]; dire $? "tout effacer : le service ouvre sa question"
grim "$travail/hote-pages-effacer.png"
taper EFFACE -s 300 -k Tab -s 300 -k space; wait $C 2>/dev/null
grep -q annule "$travail/r8" && ! grep -q 'confirmer' "$travail/site.log"; dire $? "mot incomplet (EFFACE) : « Tout effacer » reste éteint, Tab arrive sur « Annuler » ; rien n'est effacé ($(cat "$travail/r8"))"
sleep 6
client "$travail/r9" '{"commande":"memoire_effacer","page":"memoire"}'
client "$travail/r10" '{"commande":"memoire_effacer_confirmer","page":"memoire"}' & C=$!
sleep 5; taper EFFACER -s 300 -k Tab -s 300 -k space; wait $C 2>/dev/null
grep -q '"ok":true' "$travail/r10" && [ "$(grep -c 'confirmer' "$travail/site.log")" = 1 ]; dire $? "le mot EFFACER tapé dans la fenêtre du service, puis « Tout effacer » : effacé, une fois ($(cat "$travail/r10"))"
client "$travail/r11" '{"commande":"memoire_effacer_confirmer","page":"memoire"}'
[ "$(questions)" = 0 ] && [ "$(grep -c 'confirmer' "$travail/site.log")" = 1 ]; dire $? "rejouer la confirmation sans redemander : refusé, aucune fenêtre ($(cat "$travail/r11"))"
! pgrep -f 'igor_fenetre.question' > /dev/null; dire $? "aucun programme de question ne reste derrière"
fini $V

[ $rate -eq 0 ] || { echo "--- journal de l'hôte"; tail -8 "$travail/hote.log" "$travail/hostile.log" "$travail/sonde.log" "$travail/svc.log" "$travail/site.log" "$travail/question.err" 2>/dev/null | cut -c1-300; echo "--- journal du service"; tail -30 "$travail/journal"; }
[ $rate -eq 0 ] && echo "Tout passe." || echo "$rate essai(s) RATÉ(S)."
exit $rate

#!/usr/bin/env bash
# Le banc de la fenêtre « Homelab » : un compositeur sans écran (sway), un FAUX service d'Igor (données inventées), et du VRAI
# pour le reste : l'hôte dans sa cloison (igor-fenetre.sh, bubblewrap), le terminal natif, igor-poste, tmux, un sshd de cette
# machine (clés jetables). Le tout sous un compte sans droits. Mêmes outils que banc-pages.sh, plus tmux, openssh et unshare :
#
#   nix shell nixpkgs#{sway,grim,bubblewrap,nodejs,wtype,tmux,openssh} -c sudo -E bash bureau/fenetre/banc/banc-homelab.sh
#   IGOR_BANC_PYTHON=/chemin/vers/python3      un Python qui a PySide6 (avec QtWebEngine)
#   IGOR_BANC_TERMINAL=/chemin/igor-terminal   le paquet fenetre/terminal/paquet.nix, compilé avec la même Qt
#   IGOR_BANC_POLICES="/chemin /chemin"        barlow, rubik, jetbrains-mono
# À lancer en administrateur : le temps du banc, et pour lui seul (unshare), le compte « nobody » reçoit un shell et un dossier.
#
# Ce que ce banc ne fait PAS : Hyprland, une vraie machine distante, l'unité systemd, une carte graphique.
# Il arrête tout ce qu'il a lancé, quoi qu'il arrive (trap), et rien d'autre.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; fenetre="$(dirname "$ici")"; bureau="$(dirname "$fenetre")"
PY="${IGOR_BANC_PYTHON:-python3}"; TERMINAL="${IGOR_BANC_TERMINAL:-}"
for outil in sway swaymsg grim bwrap node wtype setpriv unshare pkill tmux ssh sshd ssh-keygen bash "$PY"; do
    command -v "$outil" >/dev/null || { echo "il manque « $outil » (voir l'en-tête)" >&2; exit 2; }
done
[ -f "$TERMINAL/lib/libigor-terminal.so" ] || { echo "il manque le composant du terminal : IGOR_BANC_TERMINAL=…" >&2; exit 2; }

if [ "$(id -u)" -eq 0 ]; then
    travail="$(mktemp -d /tmp/ibh.XXXX)"; chmod 755 "$travail"; mkdir "$travail/moi"; chown -R nobody "$travail"
    groupe="$(id -g nobody)"; compte="$(id -u nobody)"
    printf 'root:x:0:0:root:/root:/bin/false\nnobody:x:%s:%s:essai:%s:%s\n' "$compte" "$groupe" "$travail/moi" "$(command -v bash)" > "$travail/passwd"
    printf 'nobody:x:%s:\n' "$groupe" > "$travail/group"          # sans groupe « tty » : un sshd sans droits ne peut pas y ranger ses terminaux
    unshare -m sh -c 'mount --bind "$1/passwd" /etc/passwd && mount --bind "$1/group" /etc/group && shift && exec "$@"' sh "$travail" \
        setpriv --reuid="$compte" --regid="$groupe" --clear-groups env IGOR_BANC_TRAVAIL="$travail" bash "$0"; code=$?
    mkdir -p "$ici/captures"; cp "$travail"/homelab-*.png "$ici/captures/" 2>/dev/null
    [ -n "${IGOR_BANC_GARDER:-}" ] || rm -rf "$travail"; exit $code
fi
travail="${IGOR_BANC_TRAVAIL:?à lancer en administrateur}"
export XDG_RUNTIME_DIR="$travail/run" HOME="$travail/moi" XDG_CACHE_HOME="$travail/cache" SHELL="$(command -v bash)" LC_ALL=C.UTF-8
mkdir -p "$HOME/.ssh" "$HOME/.config/igor/poste" "$XDG_CACHE_HOME"; mkdir -p -m 700 "$XDG_RUNTIME_DIR"; chmod 700 "$HOME/.ssh"
echo "PS1='essai:\\w\\\$ '" > "$HOME/.bashrc"; echo '. ~/.bashrc' > "$HOME/.bash_profile"
echo "un secret" > "$XDG_RUNTIME_DIR/autre-prise"
mkdir -p -m 700 "$XDG_RUNTIME_DIR/igor/fenetre" "$XDG_RUNTIME_DIR/igor/pages"; echo "la prise entière" > "$XDG_RUNTIME_DIR/igor/prise"
rate=0
dire() { if [ "$1" -eq 0 ]; then echo "  ok   $2"; else echo "  RATÉ $2"; rate=$((rate + 1)); fi; }
LANCES=""
P="$XDG_RUNTIME_DIR/igor-poste"
mux() { tmux -S "$P/tmux" "$@"; }
menage() { mux kill-server 2>/dev/null; pkill -f -- "-c $travail/sway.conf" 2>/dev/null; for p in $LANCES; do kill "$p" 2>/dev/null; done; for p in $LANCES; do wait "$p" 2>/dev/null; done; }
trap menage EXIT
trap 'exit 130' INT TERM
jusqua() { # $1 secondes, puis une commande : vrai dès qu'elle réussit
    local fin=$((SECONDS + $1)); shift
    until "$@" 2>/dev/null; do [ "$SECONDS" -lt "$fin" ] || return 1; sleep 0.3; done
}

# ----- la machine d'essai : un sshd sur la boucle locale, port haut, clé jetable -----
port="$("$PY" -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
ssh-keygen -q -t ed25519 -N "" -C essai -f "$travail/hote"; ssh-keygen -q -t ed25519 -N "" -C essai -f "$HOME/.ssh/id_ed25519"
cp "$HOME/.ssh/id_ed25519.pub" "$HOME/.ssh/authorized_keys"
printf 'Port %s\nListenAddress 127.0.0.1\nHostKey %s\nPidFile none\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nStrictModes no\nUsePAM no\nSubsystem sftp internal-sftp\nSetEnv LANG=C.UTF-8\n' "$port" "$travail/hote" > "$travail/sshd.conf"
sed -i '/UsePAM/d' "$travail/sshd.conf"
"$(command -v sshd)" -D -e -f "$travail/sshd.conf" 2> "$travail/sshd.log" & LANCES="$LANCES $!"
echo "[127.0.0.1]:$port $(cut -d' ' -f1,2 "$travail/hote.pub")" > "$HOME/.ssh/known_hosts"
printf '[{"nom":"essai","titre":"Machine d essai","adresse":"127.0.0.1","port":%s,"utilisateur":"nobody"},{"nom":"pve","adresse":"127.0.0.1","port":%s,"utilisateur":"nobody"}]' "$port" "$port" > "$travail/machines.json"

# ----- igor-poste, puis un relais qu'il prend pour la fenêtre (limite dite : même compte, même programme, même ligne) -----
reel="$("$PY" -c 'import os; print(os.readlink("/proc/self/exe"))')"
poste() { IGOR_POSTE_FENETRE="$reel" IGOR_POSTE_MACHINES="$travail/machines.json" PYTHONPATH="$bureau" PYTHONDONTWRITEBYTECODE=1 "$PY" -P -m igor_poste service 2>> "$travail/poste.log" & POSTE=$!; LANCES="$LANCES $POSTE"; }
poste
mkdir -p "$travail/relais/igor_fenetre"; : > "$travail/relais/igor_fenetre/__init__.py"
cat > "$travail/relais/igor_fenetre/__main__.py" <<'PYEOF'
import os, socket
s = socket.socket(socket.AF_UNIX); s.settimeout(30); s.connect(os.environ["PRISE"]); s.sendall(os.environ["DEMANDE"].encode() + b"\n"); r = b""
while b"\n" not in r or "essayer" in os.environ["DEMANDE"]:       # un essai répond en plusieurs lignes
    m = s.recv(65536)
    if not m: break
    r += m
print(r.decode().strip())
PYEOF
demander() { PRISE="$P/fenetre/prise" DEMANDE="$1" PYTHONPATH="$travail/relais" "$PY" -P -m igor_fenetre homelab; }

# ----- l'écran, le faux service, la fenêtre -----
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'; for p in ${IGOR_BANC_POLICES:-}; do echo "<dir>$p/share/fonts</dir>"; done; echo "<cachedir>/tmp/maison/cache/fontconfig</cachedir></fontconfig>"; } > "$travail/fonts.conf"
node -e 'import(process.argv[1]).then((m) => console.log(JSON.stringify(m.donnees())))' "$fenetre/test/donnees-fictives.mjs" > "$travail/donnees.json"
mkdir -p "$travail/hostile/pages"; cp "$fenetre"/page/pages/* "$travail/hostile/pages/"
for f in "$travail"/hostile/pages/homelab-*.js "$travail/hostile/pages/commun.js"; do echo "// (vidé par le banc)" > "$f"; done
cp "$ici/hostile-homelab.js" "$travail/hostile/pages/homelab.js"
gabarit() { # $1 page  $2 fichier  [$3 remplace le programme]
    sed -e 's|@chemin@|$PATH|' -e "s|@bwrap@|$(command -v bwrap)|; s|@python@|$(command -v "$PY")|; s|@paquet@|$fenetre|; s|@page@|$1|; s|@polices@|$travail/fonts.conf|; s|@mapbox@||; s|@terminal@|$TERMINAL|" \
        -e "s|@plus@|--ro-bind $fenetre $fenetre --ro-bind $travail/hostile $travail/hostile --ro-bind $travail/fonts.conf $travail/fonts.conf --ro-bind-try /usr /usr --ro-bind-try /lib /lib --ro-bind-try /lib64 /lib64 --ro-bind-try /bin /bin --setenv QTWEBENGINE_CHROMIUM_FLAGS --disable-gpu --setenv QT_QUICK_BACKEND software|" \
        ${3:+-e "s|-P -m igor_fenetre \"\$@\"|$3|"} "$fenetre/igor-fenetre.sh" > "$2"; chmod +x "$2"
}
gabarit "$fenetre/page" "$travail/igor-fenetre"
gabarit "$travail/hostile" "$travail/igor-fenetre-hostile"
gabarit "$fenetre/page" "$travail/igor-sonde" "$ici/sonde.py $port $HOME/.ssh $XDG_RUNTIME_DIR/autre-prise homelab"
export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1
unset HYPRLAND_INSTANCE_SIGNATURE QTWEBENGINE_CHROMIUM_FLAGS QTWEBENGINE_DISABLE_SANDBOX WAYLAND_DISPLAY
printf 'output HEADLESS-1 resolution 1440x900\noutput * bg #141416 solid_color\ndefault_border none\n' > "$travail/sway.conf"
sway -c "$travail/sway.conf" > "$travail/sway.log" 2>&1 & LANCES="$LANCES $!"
echo normal > "$travail/journal.etat"; : > "$travail/journal"
"$PY" "$ici/faux_service_pages.py" "$XDG_RUNTIME_DIR/igor/homelab/prise" "$travail/donnees.json" "$fenetre/page/pages/pages.json" "$travail/journal" & FAUX=$!; LANCES="$LANCES $FAUX"
jusqua 15 sh -c 'ls "$XDG_RUNTIME_DIR" | grep -q "^wayland-[0-9]*$"' || { echo "sway n'a pas démarré :" >&2; cat "$travail/sway.log" >&2; exit 1; }
sleep 1
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')" SWAYSOCK="$(ls "$XDG_RUNTIME_DIR"/sway-ipc.*.sock | head -1)"
fenetres() { swaymsg -t get_tree | grep -c '"app_id": "igor-homelab"'; }
taper() { wtype -s 700 "$@"; }          # le temps que la fenêtre voie ce clavier
clic() { "$PY" "$bureau/surcouche/banc/pointeur.py" 1440 900 "$1" "$2" gauche; }
capture() { grim "$travail/homelab-$1.png"; }
branchee() { [ "$(mux list-clients -F '#{client_tty} #{client_control_mode}' | grep -c ' 0$')" = "$1" ]; }
dit() { mux capture-pane -p -t "$1" | grep -qF -- "$2"; }
case_de() { mux list-panes -a -F '#{@igor-nom} #{pane_id}' | sed -n "s/^$1 //p" | head -1; }
# Le terminal est-il peint au milieu de l'écran ? Son fond est uni ; l'encre de l'invite en haut à gauche ne l'est pas.
ouvrir() { "$1" homelab $2 2>> "$travail/hote.log" & H=$!; LANCES="$LANCES $H"; }

echo "0. Le composant du terminal, seul"
PYTHONPATH="$fenetre" PYTHONDONTWRITEBYTECODE=1 "$PY" "$ici/essai-terminal.py" "$TERMINAL" 2>> "$travail/hote.log" || rate=$((rate + 1))

echo "1. La fenêtre et son terminal, dans la cloison"
jusqua 15 test -S "$P/fenetre/prise"; dire $? "igor-poste a posé sa prise ($(stat -c %a "$P/fenetre") pour le dossier, $(stat -c %a "$P/fenetre/prise") pour la prise)"
ouvrir "$travail/igor-fenetre" --terminal
jusqua 30 sh -c "swaymsg -t get_tree | grep -q '\"app_id\": \"igor-homelab\"'"; dire $? "la fenêtre s'ouvre, classe igor-homelab"
jusqua 25 grep -q '^homelab homelab' "$travail/journal"; dire $? "la page parle au service d'Igor par la prise réservée"
r="$(demander '{"commande":"ouvrir","nom":"local"}')"; echo "$r" | grep -q '"ok": *true'; dire $? "un terminal du portable s'ouvre ${r:0:80}"
jusqua 25 branchee 1; dire $? "tmux est branché sur le terminal natif de la fenêtre, par le descripteur passé hors de la cloison"
sleep 3; capture terminal
clic 700 500; L="$(case_de local)"
taper -d 12 'echo bon$((40+2))jour'; sleep 0.5; dit "$L" 'echo bon$((40+2))jour'; dire $? "la frappe au clavier arrive dans le shell"
taper -k Return; jusqua 8 dit "$L" bon42jour; dire $? "Entrée lance la commande"
mux display -p -t "$L" '#{pane_width}x#{pane_height}' > "$travail/taille1"
taper -M ctrl -k plus -m ctrl; sleep 1.5; mux display -p -t "$L" '#{pane_width}x#{pane_height}' > "$travail/taille2"
! cmp -s "$travail/taille1" "$travail/taille2"; dire $? "Ctrl + « + » agrandit les lettres : la case passe de $(cat "$travail/taille1") à $(cat "$travail/taille2")"
taper -M ctrl -k 0 -m ctrl; sleep 1
capture frappe

echo "2. Une vraie connexion SSH (sshd de cette machine, port $port, clé jetable)"
r="$(demander '{"commande":"essayer","nom":"essai"}')"; r="$(echo "$r" | tail -1)"; echo "$r" | grep -q '"ok": *true'; dire $? "« Vérifier la connexion » va au bout : ${r:0:260}"
r="$(demander '{"commande":"ouvrir","nom":"essai"}')"; echo "$r" | grep -q '"ok": *true'; dire $? "l'onglet « essai » s'ouvre ${r:0:80}"
E="$(case_de essai)"; jusqua 20 dit "$E" 'essai:'; dire $? "l'invite de la machine est là, par ssh"
sleep 2; clic 700 500; taper -d 12 'echo $SSH_CONNECTION | wc -w' -k Return; jusqua 8 sh -c "tmux -S '$P/tmux' capture-pane -p -t '$E' | grep -qx '4'"; dire $? "la frappe part dans la session ssh"
capture ssh

echo "2 bis. Le collage"
if command -v wl-copy >/dev/null; then
    taper 'cat > colle' -k Return; sleep 2.5                       # `cat` n'a pas le collage encadré : chaque ligne partirait
    printf 'un\ndeux\n' | wl-copy; taper -M ctrl -M shift -k v -m shift -m ctrl; sleep 1.5; capture collage
    ! dit "$E" deux; dire $? "coller deux lignes dans « cat » : rien ne part avant la réponse"
    taper -k Escape; sleep 1; ! dit "$E" deux; dire $? "« Annuler » (Échap) : rien n'est collé"
    taper -M ctrl -k c -m ctrl; sleep 2.5
    taper -M ctrl -M shift -k v -m shift -m ctrl; jusqua 6 dit "$E" deux; dire $? "à l'invite de bash, qui a le collage encadré, il se colle sans question"
    taper -M ctrl -k c -m ctrl; sleep 1
fi

echo "3. igor-poste redémarre ; la session, elle, continue"
kill "$POSTE"; wait "$POSTE" 2>/dev/null; sleep 4; capture poste-arrete
mux has-session 2>/dev/null; dire $? "tmux vit sans igor-poste"
poste; jusqua 25 branchee 1; dire $? "la fenêtre se rebranche d'elle-même, une seule fois"
sleep 3; dit "$L" bon42jour; dire $? "le terminal d'avant est toujours là"

echo "4. Écran verrouillé"
echo verrouille > "$travail/journal.etat"; jusqua 15 branchee 0; dire $? "le terminal est détaché de tmux"
sleep 2; capture verrouille
n="$(node -e 'process.stdout.write("")'; "$PY" -c 'import sys
from PySide6.QtGui import QImage
i = QImage(sys.argv[1]); print(len({i.pixel(x, y) for x in range(0, i.width(), 8) for y in range(0, i.height(), 8)}))' "$travail/homelab-verrouille.png")"
[ "${n:-99}" -le 2 ]; dire $? "la fenêtre est vide (${n:-?} couleur)"
echo normal > "$travail/journal.etat"; jusqua 25 branchee 1; dire $? "déverrouillé, le terminal revient"
sleep 5; capture revenu
clic 700 500; taper 'echo encore' -k Return; jusqua 8 dit "$E" 'echo encore'; dire $? "et on y tape de nouveau"

echo "4 bis. Le service d'Igor s'arrête, l'écran n'est pas verrouillé"
kill -STOP "$FAUX"; sleep 14; branchee 1; dire $? "les terminaux restent : igor-poste voit l'écran ouvert"
capture igor-muet
kill "$POSTE"; wait "$POSTE" 2>/dev/null; sleep 40; capture arrete
n="$("$PY" -c 'import sys
from PySide6.QtGui import QImage
i = QImage(sys.argv[1]); print(len({i.pixel(x, y) for x in range(0, i.width(), 1) for y in range(430, 470)}))' "$travail/homelab-arrete.png")"
[ "${n:-0}" -gt 2 ]; dire $? "les deux services muets : la page est vide, et elle dit pourquoi (${n:-?} couleurs)"
kill -CONT "$FAUX"; poste; jusqua 25 branchee 1; dire $? "tout revient"
sleep 4

echo "5. Une seule fenêtre"
"$travail/igor-fenetre" homelab --terminal; sleep 2; [ "$(fenetres)" = 1 ]; dire $? "un second lancement ramène la première ($(fenetres) fenêtre)"
clic 700 500; mux display -p -t "$E" '#{window_height}' > "$travail/taille1"; taper -k F11; sleep 2; capture plein; mux display -p -t "$E" '#{window_height}' > "$travail/taille2"
[ "$(cat "$travail/taille2")" -gt "$(cat "$travail/taille1")" ]; dire $? "F11, tapé dans le terminal, met la page en plein écran : $(cat "$travail/taille1") lignes, puis $(cat "$travail/taille2")"
taper -k F11; sleep 1; clic 1014 111; sleep 1; clic 550 185; sleep 2; capture deux        # diviser, puis la carte « Local »
if command -v wl-copy >/dev/null; then
    printf 'echo colle' | wl-copy; clic 500 400; taper -M ctrl -M shift -k v -m shift -m ctrl; jusqua 6 sh -c "tmux -S '$P/tmux' list-panes -a -F '#{pane_id}' | while read c; do tmux -S '$P/tmux' capture-pane -p -t \$c; done | grep -q 'echo colle'"; dire $? "Ctrl + Maj + V colle le presse-papiers"
fi
clic 950 44; sleep 2; capture reseau; branchee 1; dire $? "un autre onglet de la page : le terminal est caché, tmux reste branché"
clic 80 307; jusqua 6 grep -q ' agenda' "$travail/journal"; dire $? "la colonne, « Agenda » d'un vrai clic : la fenêtre des pages est demandée au service"
# Le volet : la fiche du serveur (trouvée par Ctrl + K), son bouton « Terminal », sans quitter l'onglet Machines.
clic 1030 44; sleep 1; taper -M ctrl -k k -m ctrl; sleep 1; taper -d 20 pve; sleep 1; taper -k Return; sleep 2; clic 1160 789
V=""; for _ in $(seq 40); do V="$(case_de pve)"; [ -n "$V" ] && break; sleep 0.3; done
[ -n "$V" ] && jusqua 20 dit "$V" 'essai:'; dire $? "le volet : « Terminal », d'un vrai clic, ouvre la machine par ssh"
sleep 2; taper -d 12 'echo vo$((1+1))let' -k Return; jusqua 8 dit "$V" vo2let; dire $? "et le clavier y est déjà"
capture volet
kill "$H"; wait "$H" 2>/dev/null; jusqua 10 branchee 0; mux has-session 2>/dev/null; dire $? "la fenêtre fermée, les terminaux continuent"

echo "6. Une page hostile"
: > "$travail/journal"; ouvrir "$travail/igor-fenetre-hostile" ""
jusqua 40 grep -q ' bilan' "$travail/journal"; dire $? "elle a rendu son bilan"
grep -q ' bilanrien$' "$travail/journal"; dire $? "rien n'est passé, ni attacher, ni suivre, ni écrire sans geste : $(grep ' bilan' "$travail/journal" | head -1)"
[ ! -e /tmp/pirate ] && [ ! -e "$HOME/pirate" ]; dire $? "et rien n'a été écrit"
kill "$H"; wait "$H" 2>/dev/null

echo "7. Ce qu'on voit depuis la cloison (sonde)"
SECRET_DU_BANC=oui SSH_AUTH_SOCK="$XDG_RUNTIME_DIR/autre-prise" "$travail/igor-sonde" homelab > "$travail/sonde.json" 2> "$travail/sonde.log"
"$PY" - "$travail/sonde.json" "$WAYLAND_DISPLAY" <<'PYEOF'; dire $? "la sonde : $(cat "$travail/sonde.verdict" 2>/dev/null)"
import json, os, sys
ou = os.path.dirname(sys.argv[1]) + "/sonde.verdict"
try:
    v = json.load(open(sys.argv[1]))
except ValueError:
    open(ou, "w").write("pas de réponse de la sonde"); sys.exit(1)
faux = []
if v["interfaces"] not in ([], ["lo"]) or v["boucle_locale"]: faux.append("un réseau est là, ou le sshd de la machine est joignable")
if v["root"] is not None or v["secrets"]: faux.append("les clés, un dossier personnel ou une autre prise sont visibles")
if sorted(v["execution"]) != sorted(["igor", "igor-poste", "igor-fenetre-homelab", sys.argv[2]]): faux.append("dossier d'exécution : " + str(v["execution"]))
if v["igor"] != ["homelab"] or v["fenetre"] != ["prise"]: faux.append("dossier du service : " + str(v["igor"]) + str(v["fenetre"]))
if v["prise_entiere"] is not None or v["autre_fenetre"] is not None: faux.append("une autre prise du service est joignable")
if v["passes"]: faux.append("par la prise Homelab passent : " + " ".join(v["passes"]))
if v["poste"]["dossier"] != ["fenetre"] or v["poste"]["fenetre"] != ["prise"]: faux.append("dossier d'igor-poste : " + str(v["poste"]))
if (v["poste"]["etat"] or {}).get("ok") is True: faux.append("igor-poste écoute un programme qui n'est pas la fenêtre")
if not v["service"]: faux.append("la prise du service ne répond pas")
if any(k in v["environnement"] for k in ("SECRET_DU_BANC", "SWAYSOCK", "SSH_AUTH_SOCK", "DBUS_SESSION_BUS_ADDRESS")): faux.append("l'environnement n'est pas remis à zéro")
open(ou, "w").write("; ".join(faux) or "ni réseau, ni ~/.ssh, ni agent ; d'igor-poste, la seule prise (ni tmux, ni ssh/), qui n'écoute pas la sonde ; du service, la seule prise Homelab")
sys.exit(1 if faux else 0)
PYEOF
echo
[ "$rate" -eq 0 ] && echo "Tout est bon." || { echo "$rate essai(s) raté(s). Journaux :"; tail -n 15 "$travail"/hote.log "$travail"/poste.log "$travail/sshd.log"; }
exit "$((rate > 0))"

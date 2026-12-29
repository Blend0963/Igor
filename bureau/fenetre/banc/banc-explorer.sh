#!/usr/bin/env bash
# Le banc d'essai de la fenêtre « Explorer » : le VRAI hôte dans la VRAIE cloison (igor-fenetre.sh), le VRAI service et sa
# VRAIE porte, un faux site et un FAUX Mapbox (service_explorer.py) ; sous un compte sans droits, bac à sable actif.
#
#   IGOR_BANC_PYTHON=/chemin/vers/python3 (avec PySide6)  IGOR_BANC_MESA=/nix/store/…-mesa-…  IGOR_BANC_MAPBOX=/dossier/de/mapbox-gl.{js,css} \
#   nix shell nixpkgs#bubblewrap -c bash bureau/fenetre/banc/banc-explorer.sh [carte|hostile|telephone]
# Sans mot : les trois parties (la carte, une page hostile, la carte de la page « Téléphone »). Elles peuvent aussi tourner en même temps, chacune avec son IGOR_BANC_X (le numéro d'écran).
# IGOR_BANC_PYTHON_SERVICE : un Python qui a « cryptography », pour le service (sinon celui du système).
#
# Deux écarts avec la réalité, dits : l'affichage est Xvfb (le compositeur du banc n'a pas de WebGL), donc la cloison reçoit
# la prise X11 du banc et un rendu logiciel ; et le certificat du faux Mapbox est accepté (hote_explorer_banc.py).
# NON ESSAYÉ ICI : le vrai Mapbox, le vrai jeton et ses adresses autorisées, une vraie carte graphique, Hyprland.
set -u; partie="${1:-}"
ici="$(cd "$(dirname "$0")" && pwd)"; fenetre="$(dirname "$ici")"; bureau="$(dirname "$fenetre")"
PY="${IGOR_BANC_PYTHON:-python3}"; M="${IGOR_BANC_MESA:?le paquet mesa de Nix}"; X=":${IGOR_BANC_X:-79}"
for outil in Xvfb import bwrap openssl setpriv "$PY"; do command -v "$outil" >/dev/null || { echo "il manque « $outil »" >&2; exit 2; }; done
if [ "$(id -u)" -eq 0 ]; then
    travail="$(mktemp -d /tmp/igor-banc-explorer.XXXXXX)"; chmod 755 "$travail"; mkdir "$travail/mapbox"
    cp "${IGOR_BANC_MAPBOX:?le dossier de mapbox-gl.js et mapbox-gl.css}"/mapbox-gl.{js,css} "$travail/mapbox/"; chmod -R a+rX "$travail"; chown nobody "$travail"
    polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null | tr '\n' ' ')"
    setpriv --reuid=nobody --regid="$(id -g nobody)" --clear-groups env IGOR_BANC_TRAVAIL="$travail" IGOR_BANC_POLICES="$polices" PATH="$PATH" bash "$0" "$partie"; code=$?
    mkdir -p "$ici/captures"; cp "$travail"/explorer-*.png "$ici/captures/" 2>/dev/null
    if [ -n "${IGOR_BANC_GARDER:-}" ]; then echo "journaux : $travail"; else rm -rf "${travail:?}"; fi
    exit $code
fi
T="$IGOR_BANC_TRAVAIL"; cd "$T"; export XDG_RUNTIME_DIR="$T/run" HOME="$T/maison" LC_ALL=C.UTF-8 DISPLAY="$X"
mkdir -p run maison etapes; chmod 700 run; echo secret > maison/secret
rate=0; dire() { if [ "$1" -eq 0 ]; then echo "  ok   $2"; else echo "  RATÉ $2"; rate=$((rate + 1)); fi; }
LANCES=""; menage() { for p in $LANCES; do pkill -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; done; }; trap menage EXIT; trap 'exit 130' INT TERM
openssl req -x509 -newkey rsa:2048 -nodes -keyout k.pem -out c.pem -days 2 -subj /CN=banc -addext "subjectAltName=DNS:api.mapbox.com,DNS:events.mapbox.com" 2>/dev/null
empreinte="$(openssl x509 -in c.pem -outform DER | sha256sum | cut -d' ' -f1)"
{ echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'; for p in ${IGOR_BANC_POLICES:-}; do echo "<dir>$p/share/fonts</dir>"; done; echo '<cachedir>/tmp/maison/cache/fontconfig</cachedir></fontconfig>'; } > fonts.conf
cp -r "$fenetre/page" hostile; cp "$ici/hostile-explorer.js" hostile/explorer/explorer.js
Xvfb "$X" -screen 0 1280x800x24 -ac > /dev/null 2>&1 & LANCES="$LANCES $!"
PYTHONDONTWRITEBYTECODE=1 "${IGOR_BANC_PYTHON_SERVICE:-/usr/bin/python3}" "$ici/service_explorer.py" "$XDG_RUNTIME_DIR/igor" "$T/journal" c.pem k.pem > service.log 2>&1 & LANCES="$LANCES $!"
touch journal
"$PY" -c 'import socket, sys; socket.socket(socket.AF_UNIX).bind(sys.argv[1])' run/wayland-9     # le gabarit demande une prise d'affichage ; personne n'y est
gabarit() { # $1 la page  $2 le fichier
    sed -e 's|@chemin@|$PATH|' -e "s|@bwrap@|$(command -v bwrap)|; s|@python@|$(command -v "$PY")|; s|@paquet@|$fenetre|; s|@page@|$1|; s|@polices@|$T/fonts.conf|; s|@mapbox@|$T/mapbox|g" \
        -e "s|@plus@|--ro-bind $fenetre $fenetre --ro-bind $T/hostile $T/hostile --ro-bind $T/mapbox $T/mapbox --ro-bind $T/etapes $T/etapes --ro-bind $T/fonts.conf $T/fonts.conf --ro-bind /tmp/.X11-unix /tmp/.X11-unix --ro-bind-try /usr /usr --ro-bind-try /lib /lib --ro-bind-try /lib64 /lib64 --ro-bind-try /bin /bin --setenv DISPLAY $X --setenv QT_QPA_PLATFORM xcb --setenv LD_LIBRARY_PATH $M/lib --setenv __GLX_VENDOR_LIBRARY_NAME mesa --setenv __EGL_VENDOR_LIBRARY_FILENAMES $M/share/glvnd/egl_vendor.d/50_mesa.json --setenv LIBGL_DRIVERS_PATH $M/lib/dri --setenv LIBGL_ALWAYS_SOFTWARE 1 --setenv QTWEBENGINE_CHROMIUM_FLAGS '--ignore-gpu-blocklist --disable-gpu-compositing'|" \
        -e "s|-P -m igor_fenetre \"\$@\"|$ici/hote_explorer_banc.py $empreinte $T/etapes \"\$1\"|" "$fenetre/igor-fenetre.sh" > "$2"; chmod +x "$2"
}
gabarit "$fenetre/page" igor; gabarit "$T/hostile" hostile.sh
export WAYLAND_DISPLAY=wayland-9
joue() { printf '%s' "$2" > "$T/etapes/.$1"; mv "$T/etapes/.$1" "$T/etapes/$1.js"; }
attend() { for _ in $(seq "${3:-60}"); do grep -q -- "$2" "$1" 2>/dev/null && return 0; sleep .25; done; return 1; }
rendu() { attend hote.log "ETAPE $1.js" 40; grep "ETAPE $1.js" hote.log | sed "s/ETAPE $1.js //"; }
couleurs() { "$PY" -c 'import sys
from PySide6.QtGui import QImage
i = QImage(sys.argv[1]); print(len({i.pixel(x, y) for x in range(0, i.width(), 16) for y in range(0, i.height(), 16)}))' "$1"; }
attend service.log pret || { cat service.log; exit 1; }

if [ -z "$partie" ] || [ "$partie" = carte ]; then
echo "1. La carte, dans la cloison"
./igor explorer > hote.log 2>&1 & H=$!; LANCES="$LANCES $H"
attend journal "GET api.mapbox.com" 60; r=$?; dire $r "le style est demandé à Mapbox par la porte"; [ $r -eq 0 ] || { tail -20 hote.log; exit 1; }
sleep 4; joue 01 'document.body.dataset.carte + " " + document.querySelectorAll("canvas").length + " " + getComputedStyle(document.querySelector(".mapboxgl-canvas-container")).position'
r="$(rendu 01)"; [ "$r" = "prete 1 absolute" ] || [ "$r" = "prete 1 relative" ] || [ "$r" = "prete 1 static" ]; dire $? "la carte est prête ($r)"
for p in $(pgrep -f QtWebEngineProcess); do grep -q '^Seccomp:[[:space:]]*2' /proc/$p/status && s=1; done; [ -n "${s:-}" ]; dire $? "le bac à sable du moteur web est actif"
! grep -q 'position' journal; dire $? "votre position n'est pas demandée à l'ouverture"
joue 02 'document.getElementById("viser").click(); 1'; sleep 5
joue 025 'var l = [].map.call(document.querySelectorAll(".pastille:not([hidden])"), function (n) { return n.title; }); l.length > 8 && ["Maison", "Votre voiture"].every(function (n) { return l.indexOf(n) >= 0; }) ? "oui " + l.length : l.join(",")'
r="$(rendu 025)"; [ "${r%% *}" = oui ]; dire $? "toutes les familles, la maison et la voiture sont sur la carte ($r pastilles)"; import -window root explorer-lieux.png
r="$("$PY" -c 'import sys
from PySide6.QtGui import QImage
i = QImage(sys.argv[1]); print(sum(1 for x in range(0, i.width(), 8) for y in range(0, i.height(), 8) if i.pixelColor(x, y).lightness() > 170) * 100 // (i.width() * i.height() // 64))' explorer-lieux.png)"; [ "$r" -lt 6 ]; dire $? "le fond est celui d'Igor : $r % de clair"
joue 03 'document.querySelector("#familles button").click(); 1'; sleep 3; joue 04 '[].filter.call(document.querySelectorAll(".pastille:not(.repere)"), function (n) { return /Musée|Tour|Chapelle|Galerie/.test(n.title); }).length + " " + document.querySelectorAll(".pastille:not(.repere)").length + " " + document.querySelectorAll(".ici").length'
r="$(rendu 04)"; dire "$(echo "$r" | awk '{ exit !($1 >= 4 && $1 == $2 && $3 == 1) }'; echo $?)" "la famille seule, lieux de la carte et d'Igor réunis, et votre position ($r)"
joue 05 'document.querySelector(".pastille[title=\"Musée inventé <b>\"]").click(); 1'; sleep 4; import -window root explorer-lieu.png
joue 06 'document.querySelector("#fiche h1").textContent + "|" + document.querySelectorAll("#fiche b").length + "|" + document.querySelector("#fiche").innerText.replace(/\n+/g, "/")'; echo "       fiche : $(rendu 06)"
case "$(rendu 06)" in "Musée inventé <b>|0|"*) true ;; *) false ;; esac; dire $? "un nom piégé reste du texte"
joue 07 'document.querySelector("#fiche .or").click(); 1'; sleep 5; import -window root explorer-trajet.png
joue 08 '[].map.call(document.querySelectorAll(".modes button"), function (b) { return b.innerText; }).join(",")'; r="$(rendu 08)"; [ "$r" = "5 min,9 min,3 min,7 min" ]; dire $? "les quatre façons d'y aller ($r)"
joue 09 'document.querySelectorAll(".modes button")[1].click(); 1'; sleep 4; import -window root explorer-transports.png
joue 10 'document.querySelector("#fiche .bts .or").click(); 1'; sleep 1; grep -q 'POST /site/app/bureau/explorer/telephone' journal; dire $? "le trajet part au téléphone"
joue 11 'document.querySelector(".fermer") ? 1 : document.querySelector(".bout button").click(); document.getElementById("q").value = "musée"; document.getElementById("recherche").requestSubmit(); 1'; sleep 2; import -window root explorer-recherche.png
joue 12 'document.querySelectorAll("#liste .li").length'; r="$(rendu 12)"; [ "$r" = 4 ] || [ "$r" = 4.0 ]; dire $? "la recherche donne quatre lieux ($r)"
joue 13 'document.getElementById("fond").click(); document.getElementById("relief").click(); document.querySelectorAll("#echelles button")[3].click(); 1'; sleep 4
grep -q 'standard-satellite' journal; dire $? "le fond satellite est demandé"
[ "$(couleurs explorer-lieu.png)" -gt 200 ]; dire $? "la capture n'est pas vide ($(couleurs explorer-lieu.png) couleurs)"
! grep '^mapbox' journal | grep -qv 'Host\|api.mapbox.com\|events.mapbox.com' && ! grep '^mapbox' journal | grep -v ' OPTIONS ' | grep -qv 'referer=https://[^ ]*/ '; dire $? "chaque demande porte l'adresse du site en Referer"
grep -q 'mapbox POST events.mapbox.com' journal; dire $? "le comptage de Mapbox passe (sa licence le demande)"
! grep -q 'porte REFUS' journal; dire $? "la porte n'a rien eu à refuser"
sed 's/^/       /' <(grep -v '^ETAPE' hote.log | sort | uniq -c | head -12)

echo "2. Écran verrouillé"
echo verrouille > journal.etat; sleep 6; import -window root explorer-verrouille.png
[ "$(couleurs explorer-verrouille.png)" -lt 8 ]; dire $? "la fenêtre est vidée ($(couleurs explorer-verrouille.png) couleurs)"
: > journal; sleep 4; ! grep -q 'mapbox\|porte [ae]\|site' journal; dire $? "plus rien ne part"
echo actif > journal.etat; attend journal "GET api.mapbox.com" 60; dire $? "déverrouillée, la carte revient"
kill $H; wait $H 2>/dev/null
fi
if [ -z "$partie" ] || [ "$partie" = hostile ]; then
echo "3. Une page hostile"
rm -f etapes/*; : > journal; ./hostile.sh explorer > hote.log 2>&1 & H=$!; LANCES="$LANCES $H"
sleep 11; joue 50 'window.__bilan + " @" + location.host'; r="$(rendu 50)"; [ "$r" = "rien @explorer" ]; dire $? "rien ne passe, et la page ne part pas ailleurs (« $r »)"
sed 's/^/       /' <(grep '^porte\|^mapbox' journal | sort | uniq -c | head)
! grep -q 'mapbox GET api.mapbox.com /\(partie\|image\|x.js\)' journal; dire $? "Mapbox n'a reçu ni page, ni image, ni script demandés par elle"
kill $H; wait $H 2>/dev/null
fi
if [ -z "$partie" ] || [ "$partie" = telephone ]; then
echo "4. La carte de la page « Téléphone »"
rm -f etapes/*; : > journal; echo actif > journal.etat; ./igor pages > hote.log 2>&1 & H=$!; LANCES="$LANCES $H"
attend journal "GET api.mapbox.com" 80; r=$?; dire $r "le style est demandé à Mapbox par la porte des pages"; [ $r -eq 0 ] || { cat hote.log service.log journal | tail -30; exit 1; }
sleep 7; joue 60.lieu 'document.title + " " + document.querySelectorAll(".ici").length + " " + [].map.call(document.querySelectorAll(".repere"), function (n) { return n.title; }).join(",") + " " + (window.qt && window.qt.webChannelTransport ? "PONT" : "sans pont")'
r="$(rendu 60.lieu)"; [ "$r" = "prete 1 Maison,Votre voiture,Travail,Club inventé sans pont" ]; dire $? "la carte est prête, avec la position et les repères, et sans pont ($r)"
import -window root explorer-telephone.png
joue 61 'fetch("https://api.mapbox.com/x").then(function () { window.__f = "sorti"; }, function () { window.__f = "bloqué"; }); 1'; sleep 1; joue 62 'window.__f'; r="$(rendu 62)"; [ "$r" = bloqué ]; dire $? "la page d'Igor, elle, ne joint pas Mapbox ($r)"
joue 63 'new Promise(function () {}); qt.webChannelTransport ? (new QWebChannel(qt.webChannelTransport, function (c) { c.objects.pont.repondu.connect(function (k, t) { if (k === 777) window.__r = t; }); c.objects.pont.demander(777, "{\"commande\":\"telephone_carte\"}"); }), 1) : 0'; sleep 1; joue 64 'window.__r'
case "$(rendu 64)" in *requete_invalide*) true ;; *) false ;; esac; dire $? "elle n'obtient pas le jeton de la carte ($(rendu 64))"
echo verrouille > journal.etat; sleep 6; import -window root explorer-telephone-verrouille.png; [ "$(couleurs explorer-telephone-verrouille.png)" -lt 8 ]; dire $? "écran verrouillé, tout est vidé ($(couleurs explorer-telephone-verrouille.png) couleurs)"
echo actif > journal.etat; sleep 9; joue 65.lieu 'document.title'; r="$(rendu 65.lieu)"; [ "$r" = prete ]; dire $? "déverrouillé, la carte revient ($r)"
joue 66 'location.href = "igor://pages/notes.html"; 1'; sleep 2; joue 67.lieu 'document.title + " " + document.querySelectorAll("canvas").length'; r="$(rendu 67.lieu)"; [ "$r" = "Explorer 0" ]; dire $? "une autre page, et la carte est vidée ($r)"
sed 's/^/       /' <(grep -v '^ETAPE' hote.log | sort | uniq -c | head -12)
kill $H; wait $H 2>/dev/null
fi
echo; [ "$rate" -eq 0 ] && echo "Tout est passé." || echo "$rate essai(s) raté(s)."; exit "$rate"

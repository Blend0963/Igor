#!/usr/bin/env bash
# Le banc d'essai de la surcouche : un compositeur sans écran (sway), la surcouche en mode démonstration, une capture.
# Ni Hyprland ni son flou ici. Et sans vraie carte graphique, Quickshell ne copie pas l'écran : les panneaux s'ouvrent avec
# la simple teinte de repli. Pour voir la copie déviée, donnez dans IGOR_BANC_QUICKSHELL un quickshell bâti par banc/verre.nix.
#
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim -c bash bureau/surcouche/banc/banc.sh [panneau] [fichier.png]
#   … banc.sh tout        # toutes les captures, dans banc/captures/
#
# panneau : barre (rien d'ouvert), volet, conversation, rapide, indicateur, lanceur, notifs, aide, heure ;
#           volet-fil : une conversation pendant qu'Igor répond ; volet-fils : la liste des conversations ;
#           lanceur : la recherche (« bureau » tapé) ; lanceur-accueil : ses six catégories (croquis 226) ;
#           lanceur-applis, lanceur-maison, lanceur-reglages, lanceur-fichiers, lanceur-conversations : les catégories ;
#           voix : le volet pendant qu'Igor écoute (témoin de micro dans la barre, œil ouvert) ;
#           volet-parle : la conversation générale, la réponse lue à voix haute (« Arrêter ») ;
#           volet-compose-haut, volet-compose : des réponses mises en page (tableau, graphes, liste, boutons) ;
#           reglage : le volet avec la glissière de la lampe ;
#           rapide-wifi, rapide-wifi-cle (le mot de passe), rapide-bluetooth : les listes ouvertes par la flèche des tuiles (croquis 220) ;
#           volet-petit : le volet sur un écran de 1280×720, où son contenu dépasse (indice de défilement).
#           volet-maj : le volet quand des mises à jour sont disponibles depuis 3 jours ;
#           volet-maj-pause : le volet pendant la pause du coupe-circuit (« Vérification suspendue ») ;
#           notif-maj : la notification locale « Mises à jour disponibles » ;
#           barre-pile-80, barre-pile-15, barre-pile-7, barre-pile-45c : la pile de la barre à plusieurs niveaux (« c » : en charge) ;
#           barre-tunnel-essai : le cadenas ouvert, ambre, « Connexion… » ; notifs-tunnel : les deux notifications du tunnel ;
#           barre-hors-tunnel : la barre pendant la pause du coupe-circuit (pastille rouge « Hors tunnel »).
#           rapide-tunnel : la question avant de couper le tunnel ; rapide-hors-tunnel : les réglages pendant la pause ;
#           rapide-whonix : le détail de la passerelle ; barre-whonix-attente, -recale, -bloquee, -arret : son témoin.
#           rapide-ecrans, rapide-ecrans-trois, rapide-ecrans-essai (la question), rapide-son : ces pages des réglages.
#           barre-son-fort, barre-son-zero : le volume dans la barre ; barre-cable, rapide-cable : le câble relié ; rapide-eveil : la tasse.
#           barre-musique, barre-musique-longue : la pastille de la musique ; musique : la surface qui en naît ; bureau-anime : le
#           spectre sous les fenêtres (bureau-discret : le même bureau, éteint) ; rapide-musique : son rond dans les réglages.
#           autorisation-doigt, -doigt-rate, -passe, -passe-rate, -usb, -commande : l'encart « empreinte ou mot de passe ».
# IGOR_BANC_FOND=ffffff change la couleur derrière la surcouche (une page blanche : tout doit rester lisible).
# IGOR_BANC_ECRAN=1280x720 change la taille de l'écran pour n'importe quel panneau.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"
surcouche="$(dirname "$ici")"

if [ "${1:-}" = "tout" ]; then
    for p in barre barre-son-fort barre-son-zero barre-cable rapide-cable rapide-eveil barre-pile-80 barre-pile-15 barre-pile-7 barre-pile-45c barre-tunnel-essai notifs-tunnel barre-hors-tunnel volet volet-petit conversation volet-fil volet-fils rapide rapide-wifi rapide-wifi-cle rapide-bluetooth rapide-tunnel rapide-hors-tunnel rapide-whonix rapide-ecrans rapide-ecrans-essai rapide-ecrans-trois rapide-son barre-whonix-attente barre-whonix-recale barre-whonix-bloquee barre-whonix-arret indicateur lanceur lanceur-accueil lanceur-applis lanceur-maison machines lanceur-reglages lanceur-fichiers lanceur-conversations notifs aide heure voix reglage volet-compose volet-compose-haut volet-maj volet-maj-pause volet-parle notif-maj barre-musique barre-musique-longue musique bureau-anime rapide-musique autorisation-doigt autorisation-doigt-rate autorisation-passe autorisation-passe-rate autorisation-usb autorisation-commande; do
        bash "$0" "$p" "$ici/captures/$p.png" || exit 1
    done
    exit 0
fi
panneau="${1:-barre}"; [ "$panneau" = "barre" ] && ouvrir="" || ouvrir="$panneau"
ecran="${IGOR_BANC_ECRAN:-1440x900}"
[ "$panneau" = "volet-petit" ] && { ouvrir="volet"; ecran="1280x720"; }
[ "$panneau" = "barre-hors-tunnel" ] && ouvrir="hors-tunnel"
[ "$panneau" = "barre-tunnel-essai" ] && ouvrir="tunnel-essai"
entree=shell.qml
case "$panneau" in autorisation-*) export IGOR_AUTORISATION="${panneau#autorisation-}"; ouvrir=""; entree=autorisation.qml ;; esac
case "$panneau" in barre-whonix-*) export IGOR_DEMO_WHONIX="${panneau#barre-whonix-}"; ouvrir="" ;; esac
[ "$panneau" = rapide-eveil ] && { export IGOR_DEMO_EVEIL=1; ouvrir="rapide"; }
case "$panneau" in barre-son-*) export IGOR_DEMO_SON="${panneau#barre-son-}"; ouvrir="" ;; esac
case "$panneau" in barre-cable|rapide-cable) export IGOR_DEMO_CABLE=1; ouvrir="${panneau%-cable}"; [ "$ouvrir" = barre ] && ouvrir="" ;; esac
case "$panneau" in barre-musique|bureau-discret) export IGOR_DEMO_MUSIQUE=phares; ouvrir="" ;; barre-musique-longue) export IGOR_DEMO_MUSIQUE=arcs; ouvrir="" ;; esac
[ "$panneau" = bureau-anime ] && { export IGOR_DEMO_MUSIQUE=neon IGOR_DEMO_ANIME=1; ouvrir=""; }
[ "$panneau" = rapide-musique ] && { export IGOR_DEMO_MUSIQUE=phares; ouvrir="rapide"; }
case "$panneau" in barre-pile-*) export IGOR_DEMO_BATTERIE="${panneau#barre-pile-}"; ouvrir="" ;; esac
case "$ecran" in *[!0-9x]*|"") echo "IGOR_BANC_ECRAN : une taille comme 1280x720" >&2; exit 2 ;; esac
sortie="${2:-$ici/captures/$panneau.png}"

for outil in quickshell sway grim nix; do
    command -v "$outil" >/dev/null || { echo "il manque « $outil » : lancez le banc par nix shell (voir l'en-tête)" >&2; exit 2; }
done

travail="$(mktemp -d)"
export XDG_RUNTIME_DIR="$travail/run"; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"
export XDG_CACHE_HOME="$travail/cache" XDG_CONFIG_HOME="$travail/config" XDG_DATA_HOME="$travail/data" XDG_STATE_HOME="$travail/state"

# Les polices d'Igor, prises dans nixpkgs et montrées au banc par un fontconfig à lui.
# Plusieurs « nix » à la fois se gênent parfois : on réessaie, et sans le paquet on s'arrête (un banc sans polices ne prouve rien).
paquets() { for _ in 1 2 3 4; do nix build --no-link --print-out-paths "$@" 2>/dev/null && return; sleep 2; done; echo "ÉCHEC : nix n'a pas donné $*" >&2; return 1; }
polices="$(paquets nixpkgs#barlow nixpkgs#rubik)" || exit 1
{
    echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
    for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done
    echo "<cachedir>$travail/cache/fontconfig</cachedir></fontconfig>"
} > "$travail/fonts.conf"
export FONTCONFIG_FILE="$travail/fonts.conf"

export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1
export LC_ALL=C.UTF-8 QT_QPA_PLATFORM=wayland
# Le verre est un dessin de carte graphique : on en imite une par le logiciel (Mesa). IGOR_BANC_SANS_CARTE=1 : sans, comme
# sur une machine qui n'en a pas (le verre devient un aplat sombre).
if [ -n "${IGOR_BANC_SANS_CARTE:-}" ]; then
    export QT_QUICK_BACKEND=software
else
    mesa="$(paquets nixpkgs#mesa)" || exit 1; mesa="${mesa%%$'\n'*}"
    export __EGL_VENDOR_LIBRARY_DIRS="$mesa/share/glvnd/egl_vendor.d" LIBGL_DRIVERS_PATH="$mesa/lib/dri" GBM_BACKENDS_PATH="$mesa/lib/gbm" LIBGL_ALWAYS_SOFTWARE=1
fi
unset HYPRLAND_INSTANCE_SIGNATURE
fond="${IGOR_BANC_FOND:-141416}"; case "$fond" in *[!0-9a-f]*|"") echo "IGOR_BANC_FOND : une couleur comme ffffff" >&2; exit 2 ;; esac
printf 'output HEADLESS-1 resolution %s\noutput * bg #%s solid_color\n' "$ecran" "$fond" > "$travail/sway.conf"
# Le banc arrête SON compositeur quoi qu'il arrive (fin normale, échec, interruption) : il le reconnaît à son fichier de
# configuration, car l'enveloppe « sway » se détache parfois du vrai processus, que « kill $S » ne touche alors pas.
arreter_sway() { for d in /proc/[0-9]*; do if tr '\0' ' ' < "$d/cmdline" 2>/dev/null | grep -qF -- "-c $travail/sway.conf"; then kill "${d#/proc/}" 2>/dev/null; fi; done; }
trap arreter_sway EXIT
sway -c "$travail/sway.conf" > "$travail/sway.log" 2>&1 & S=$!
sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
[ -n "$WAYLAND_DISPLAY" ] || { echo "sway n'a pas démarré :" >&2; cat "$travail/sway.log" >&2; kill $S 2>/dev/null; exit 1; }

IGOR_DEMO=1 IGOR_OUVRIR="$ouvrir" ${IGOR_BANC_QUICKSHELL:-quickshell} -p "$surcouche/$entree" > "$travail/qs.log" 2>&1 & Q=$!
sleep "${IGOR_BANC_ATTENTE:-7}"
mkdir -p "$(dirname "$sortie")"
grim "$sortie"; code=$?
kill $Q $S 2>/dev/null; wait $Q $S 2>/dev/null

cp "$travail/qs.log" "$ici/qs.log"
# Le journal doit être propre : aucune erreur ni avertissement. On tolère la seule plainte propre au banc sans vraie
# carte graphique (dmabuf absent, repli SHM) : sur le portable, elle n'arrive pas.
bruit='quickshell.wayland.buffer(\.dmabuf)?: (Failed to (find render device|query render formats)|Render format initialization failed)'
# Le journal est colorisé (codes ANSI) : on les retire avant de filtrer, sinon « .dmabuf<ANSI>: » ne correspond pas.
if sed 's/\x1b\[[0-9;]*m//g' "$travail/qs.log" | grep -E "WARN|ERROR|warning|error|Error" | grep -vE "$bruit"; then
    echo "→ le journal de quickshell n'est pas propre (voir $ici/qs.log)" >&2; code=1
fi
rm -rf "$travail"
[ $code -eq 0 ] && echo "capture : $sortie"
exit $code

#!/usr/bin/env bash
# Le banc d'essai de la surcouche : un compositeur sans écran (sway, rendu logiciel), la surcouche en mode
# démonstration, une capture. Ni flou ni Hyprland ici.
#
#   nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim -c bash bureau/surcouche/banc/banc.sh [panneau] [fichier.png]
#   … banc.sh tout        # toutes les captures, dans banc/captures/
#
# panneau : barre (rien d'ouvert), volet, conversation, rapide, indicateur, lanceur, notifs, aide, heure ;
#           volet-fil : un fil de discussion pendant qu'Igor répond ; volet-fils : la liste des fils ;
#           lanceur-fils : le lanceur qui propose aussi les fils ;
#           lanceur-maison : le lanceur quand on tape « maison » (la ligne qui ouvre la fenêtre Maison) ;
#           voix : le volet pendant qu'Igor écoute (témoin de micro dans la barre, œil ouvert) ;
#           reglage : le volet avec la glissière de la lampe ;
#           rapide-wifi, rapide-wifi-cle (le mot de passe), rapide-bluetooth : les listes ouvertes par la flèche des tuiles (croquis 220) ;
#           volet-petit : le volet sur un écran de 1280×720, où son contenu dépasse (indice de défilement).
#           volet-maj : le volet quand des mises à jour sont disponibles depuis 3 jours ;
#           volet-maj-pause : le volet pendant la pause du coupe-circuit (« relevé suspendu ») ;
#           notif-maj : la notification locale « Des mises à jour sont disponibles depuis 3 jours » ;
#           barre-pile-80, barre-pile-15, barre-pile-7, barre-pile-45c : la pile de la barre à plusieurs niveaux (« c » : en charge) ;
#           barre-tunnel-essai : le cadenas ouvert, ambre, « Connexion… » ; notifs-tunnel : les deux notifications du tunnel ;
#           barre-hors-tunnel : la barre pendant la pause du coupe-circuit (pastille rouge « Hors tunnel »).
# IGOR_BANC_ECRAN=1280x720 change la taille de l'écran pour n'importe quel panneau.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"
surcouche="$(dirname "$ici")"

if [ "${1:-}" = "tout" ]; then
    for p in barre barre-pile-80 barre-pile-15 barre-pile-7 barre-pile-45c barre-tunnel-essai notifs-tunnel barre-hors-tunnel volet volet-petit conversation volet-fil volet-fils rapide rapide-wifi rapide-wifi-cle rapide-bluetooth indicateur lanceur lanceur-fils lanceur-maison notifs aide heure voix reglage volet-maj volet-maj-pause notif-maj; do
        bash "$0" "$p" "$ici/captures/$p.png" || exit 1
    done
    exit 0
fi
panneau="${1:-barre}"; [ "$panneau" = "barre" ] && ouvrir="" || ouvrir="$panneau"
ecran="${IGOR_BANC_ECRAN:-1440x900}"
[ "$panneau" = "volet-petit" ] && { ouvrir="volet"; ecran="1280x720"; }
[ "$panneau" = "barre-hors-tunnel" ] && ouvrir="hors-tunnel"
[ "$panneau" = "barre-tunnel-essai" ] && ouvrir="tunnel-essai"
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
polices="$(nix build --no-link --print-out-paths nixpkgs#barlow nixpkgs#rubik 2>/dev/null)"
{
    echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'
    for p in $polices; do echo "<dir>$p/share/fonts</dir>"; done
    echo "<cachedir>$travail/cache/fontconfig</cachedir></fontconfig>"
} > "$travail/fonts.conf"
export FONTCONFIG_FILE="$travail/fonts.conf"

export WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1
export LC_ALL=C.UTF-8 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland
unset HYPRLAND_INSTANCE_SIGNATURE
printf 'output HEADLESS-1 resolution %s\noutput * bg #141416 solid_color\n' "$ecran" > "$travail/sway.conf"
# Le banc arrête SON compositeur quoi qu'il arrive (fin normale, échec, interruption) : il le reconnaît à son fichier de
# configuration, car l'enveloppe « sway » se détache parfois du vrai processus, que « kill $S » ne touche alors pas.
arreter_sway() { for d in /proc/[0-9]*; do if tr '\0' ' ' < "$d/cmdline" 2>/dev/null | grep -qF -- "-c $travail/sway.conf"; then kill "${d#/proc/}" 2>/dev/null; fi; done; }
trap arreter_sway EXIT
sway -c "$travail/sway.conf" > "$travail/sway.log" 2>&1 & S=$!
sleep 4
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
[ -n "$WAYLAND_DISPLAY" ] || { echo "sway n'a pas démarré :" >&2; cat "$travail/sway.log" >&2; kill $S 2>/dev/null; exit 1; }

IGOR_DEMO=1 IGOR_OUVRIR="$ouvrir" quickshell -p "$surcouche/shell.qml" > "$travail/qs.log" 2>&1 & Q=$!
sleep "${IGOR_BANC_ATTENTE:-7}"
mkdir -p "$(dirname "$sortie")"
grim "$sortie"; code=$?
kill $Q $S 2>/dev/null; wait $Q $S 2>/dev/null

cp "$travail/qs.log" "$ici/qs.log"
# Le journal doit être propre : aucune erreur ni avertissement.
if grep -E "WARN|ERROR|warning|error|Error" "$travail/qs.log"; then
    echo "→ le journal de quickshell n'est pas propre (voir $ici/qs.log)" >&2; code=1
fi
rm -rf "$travail"
[ $code -eq 0 ] && echo "capture : $sortie"
exit $code

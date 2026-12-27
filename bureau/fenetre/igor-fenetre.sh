#!/bin/sh
# igor-fenetre : lance la fenêtre « Maison » d'Igor ENFERMÉE (bubblewrap).
# Ce fichier est un gabarit : les mots entre arobases sont remplacés par des chemins du magasin Nix (nixos/fenetre.nix) ou par le
# banc d'essai (fenetre/banc/banc.sh), qui lance donc exactement la même cloison que celle qui est livrée.
#
# Dans la cloison, le programme ne voit que :
#   - le magasin Nix, en lecture seule (son code, la page embarquée, Qt, les polices) ;
#   - la prise que le service d'Igor RÉSERVE à la fenêtre ($XDG_RUNTIME_DIR/igor/fenetre/, qui ne contient qu'elle) :
#     le service n'y sert que les commandes de la fenêtre. Ni la prise entière, ni rien d'autre du dossier du service ;
#   - la prise Wayland de la session (l'affichage), la carte graphique, le fuseau horaire ;
#   - son petit dossier $XDG_RUNTIME_DIR/igor-fenetre (une seule fenêtre à la fois).
# Il n'a PAS : le réseau (aucune interface, pas même la boucle locale), le dossier personnel, les clés, le bus de
# session, le presse-papiers d'un autre programme, le reste de /run. Son environnement est remis à zéro.
# Le bac à sable de Chromium reste actif À L'INTÉRIEUR de la cloison (il s'ajoute, il n'est pas remplacé).
set -eu
PATH="@chemin@"      # id, mkdir : rien d'autre n'est appelé par son nom
[ "$(id -u)" -ne 0 ] || { echo "igor-fenetre ne se lance pas en administrateur" >&2; exit 2; }
execution="${XDG_RUNTIME_DIR:-}"
case "$execution" in /*) ;; *) echo "igor-fenetre : pas de dossier d'exécution (XDG_RUNTIME_DIR)" >&2; exit 2 ;; esac
affichage="${WAYLAND_DISPLAY:-}"
case "$affichage" in ""|*/*|.*) echo "igor-fenetre : pas d'affichage Wayland" >&2; exit 2 ;; esac
[ -S "$execution/$affichage" ] || { echo "igor-fenetre : pas d'affichage Wayland" >&2; exit 2; }
# Les seuls arguments admis (revérifiés par le programme) : « maison », « maison --piece N ».
case "$#:${1:-}:${2:-}:${3:-}" in 1:maison::|3:maison:--piece:[1-9]) ;; *) echo "usage : igor-fenetre maison [--piece 1..9]" >&2; exit 2 ;; esac
mkdir -p -m 700 "$execution/igor-fenetre"
# Aucune image mémoire si le programme plante : ce qu'il montre (la maison, le plan) n'ira pas au disque par ce chemin.
ulimit -c 0

exec @bwrap@ --unshare-all --die-with-parent --new-session --clearenv --cap-drop ALL \
    --ro-bind /nix/store /nix/store \
    --proc /proc --dev /dev --tmpfs /tmp --tmpfs /run --dir /tmp/maison \
    --ro-bind-try /run/opengl-driver /run/opengl-driver \
    --ro-bind-try /etc/localtime /etc/localtime \
    --dev-bind-try /dev/dri /dev/dri --ro-bind-try /sys/dev/char /sys/dev/char --ro-bind-try /sys/devices /sys/devices \
    --dir "$execution" \
    --ro-bind "$execution/$affichage" "$execution/$affichage" \
    --ro-bind-try "$execution/igor/fenetre" "$execution/igor/fenetre" \
    --bind "$execution/igor-fenetre" "$execution/igor-fenetre" \
    --chdir /tmp/maison \
    --setenv HOME /tmp/maison --setenv XDG_CACHE_HOME /tmp/maison/cache --setenv XDG_CONFIG_HOME /tmp/maison/config --setenv XDG_DATA_HOME /tmp/maison/data \
    --setenv XDG_RUNTIME_DIR "$execution" --setenv WAYLAND_DISPLAY "$affichage" --setenv QT_QPA_PLATFORM wayland \
    --setenv LC_ALL C.UTF-8 --setenv FONTCONFIG_FILE @polices@ \
    --setenv PYTHONPATH @paquet@ --setenv PYTHONDONTWRITEBYTECODE 1 \
    --setenv IGOR_FENETRE_PAGE @page@ @plus@ \
    -- @python@ -P -m igor_fenetre "$@"

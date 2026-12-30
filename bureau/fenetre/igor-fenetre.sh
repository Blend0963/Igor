#!/bin/sh
# igor-fenetre : lance une fenêtre d'Igor ENFERMÉE (bubblewrap) : « maison » (la maquette), « pages » (les pages d'Igor), « explorer » (la carte)
# ou « homelab » (le homelab et ses terminaux).
# Ce fichier est un gabarit : les mots entre arobases sont remplacés par des chemins du magasin Nix (nixos/fenetre.nix) ou par le
# banc d'essai (fenetre/banc/banc.sh), qui lance donc exactement la même cloison que celle qui est livrée.
#
# Dans la cloison, le programme ne voit que :
#   - le magasin Nix, en lecture seule (son code, la page embarquée, Qt, les polices) ;
#   - la prise que le service d'Igor RÉSERVE à CETTE fenêtre ($XDG_RUNTIME_DIR/igor/fenetre/ pour Maison, …/igor/pages/
#     pour les pages ; chaque dossier ne contient que sa prise) : le service n'y sert que les commandes de cette
#     fenêtre. Ni la prise entière, ni celle de l'autre fenêtre, ni rien d'autre du dossier du service ;
#     Explorer reçoit …/igor/explorer/ : sa prise, et la PORTE du service (igor_bureau/porte.py), qui ne mène qu'à deux
#     adresses de Mapbox. Il n'a pas de réseau pour autant : sa boucle locale est celle de la cloison, personne d'autre n'y est ;
#     les pages reçoivent la même porte (…/igor/pages/porte) pour la carte de la page « Téléphone », seule vue qui s'en sert ;
#     Homelab reçoit …/igor/homelab/ (sa prise), et, SEULE, …/igor-poste/fenetre/ : la prise du service des terminaux
#     (igor_poste), qui vérifie que c'est bien elle qui appelle. Ni son tmux, ni ses connexions ssh, ni la liste des
#     machines ne sont ici : ils sont dans d'autres dossiers, que la cloison ne voit pas ;
#   - la prise Wayland de la session (l'affichage), la carte graphique, le fuseau horaire ;
#   - son petit dossier $XDG_RUNTIME_DIR/igor-fenetre (Maison), …/igor-fenetre-pages …/igor-fenetre-explorer ou …/igor-fenetre-homelab (une seule fenêtre de chaque sorte).
# Il n'a PAS : le réseau (aucune interface vers le dehors, ni la boucle locale du portable), le dossier personnel, les clés, le bus de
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
# Les seuls arguments admis (revérifiés par le programme, qui tient la table des pages) : « maison », « maison --piece N »,
# « pages », « pages --page NOM », « pages --fil UUID », « explorer », « homelab », « homelab --terminal ». Pour les pages : cinq mots au plus, faits de minuscules, chiffres et tirets.
usage() { echo "usage : igor-fenetre maison [--piece 1..9] | igor-fenetre pages [--page NOM] [--fil UUID] | igor-fenetre explorer | igor-fenetre homelab [--terminal]" >&2; exit 2; }
case "${1:-}" in
    maison) case "$#:${2:-}:${3:-}" in 1::|3:--piece:[1-9]) ;; *) usage ;; esac; prise=fenetre; instance=igor-fenetre ;;
    pages) [ "$#" -le 5 ] || usage; for mot in "$@"; do case "$mot" in ""|*[!a-z0-9-]*) usage ;; esac; done; prise=pages; instance=igor-fenetre-pages ;;
    explorer) [ "$#" -eq 1 ] && [ -n "@mapbox@" ] || usage; prise=explorer; instance=igor-fenetre-explorer ;;
    homelab) case "$#:${2:-}" in 1:|2:--terminal) ;; *) usage ;; esac; prise=homelab; instance=igor-fenetre-homelab ;;
    *) usage ;;
esac
# Le service des terminaux : pour Homelab seulement (ailleurs, un dossier vide de la cloison).
poste=/var/empty/igor; [ "$prise" != homelab ] || poste="$execution/igor-poste/fenetre"
mkdir -p -m 700 "$execution/$instance"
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
    --ro-bind-try "$execution/igor/$prise" "$execution/igor/$prise" \
    --ro-bind-try "$poste" "$poste" \
    --bind "$execution/$instance" "$execution/$instance" \
    --chdir /tmp/maison \
    --setenv HOME /tmp/maison --setenv XDG_CACHE_HOME /tmp/maison/cache --setenv XDG_CONFIG_HOME /tmp/maison/config --setenv XDG_DATA_HOME /tmp/maison/data \
    --setenv XDG_RUNTIME_DIR "$execution" --setenv WAYLAND_DISPLAY "$affichage" --setenv QT_QPA_PLATFORM wayland \
    --setenv LC_ALL C.UTF-8 --setenv FONTCONFIG_FILE @polices@ \
    --setenv PYTHONPATH @paquet@ --setenv PYTHONDONTWRITEBYTECODE 1 \
    --setenv IGOR_FENETRE_PAGE @page@ --setenv IGOR_FENETRE_MAPBOX "@mapbox@" --setenv IGOR_FENETRE_TERMINAL "@terminal@" @plus@ \
    -- @python@ -P -m igor_fenetre "$@"

# igor-musique-touche [verrou] basculer | suivant | precedent : les touches multimédia, et les boutons de l'écran verrouillé.
#   1. un logiciel de ce PC joue (une vidéo, un disque) : la touche est pour lui ;
#   2. sinon la musique de la maison, là où elle joue : la commande part par Igor (« igor musique ») ;
#   3. sinon (Igor absent, aucune musique) : le dernier logiciel de ce PC, comme avant.
# Le lecteur d'Igor sur ce PC (mpv) est traité par Igor, qui seul connaît la suite : on le reconnaît à son fichier.
# Ce que la touche a mis en pause ici, elle le reprend à l'appui suivant (un quart d'heure au plus). Au verrou, la carte montre
# la musique d'Igor : ses boutons ne sont que pour elle.
set -u
session="${XDG_RUNTIME_DIR:-/nonexistent}"
retenu="$session/igor-touche"
if [ "${1:-}" = verrou ]; then
  shift; verrou=1
  [ -r "${XDG_RUNTIME_DIR:-/nonexistent}/igor/musique/titre" ] || exit 0 # rien n'est montré : le bouton n'existe pas
fi
case "${1:-}" in
  basculer) ici=play-pause ;;
  suivant) ici=next ;;
  precedent) ici=previous ;;
  *) echo "igor-musique-touche [verrou] basculer | suivant | precedent" >&2; exit 2 ;;
esac
if [ -n "${verrou:-}" ]; then exec timeout 15 igor musique "$1" > /dev/null 2>&1; fi
tab="$(printf '\t')"
autre=""; reprendre=""; dernier=""; maison=""
if [ "$1" = basculer ] && [ -f "$retenu" ] && [ ! -L "$retenu" ] && [ -n "$(find "$retenu" -mmin -15 2>/dev/null)" ]; then IFS= read -r dernier < "$retenu"; fi
rm -f "${retenu:?}"
while IFS="$tab" read -r etat nom adresse; do
  case "$adresse" in "file://$session/igor/"*) [ "$etat" = Playing ] && maison=1; continue ;; esac
  case "$nom" in ""|-*|*[!A-Za-z0-9._-]*) continue ;; esac
  if [ "$etat" = Playing ]; then
    if [ "$1" = basculer ]; then (umask 077; printf '%s\n' "$nom" > "$retenu") 2>/dev/null; fi
    exec timeout 5 playerctl -p "$nom" "$ici"
  fi
  if [ "$nom" = "$dernier" ] && [ "$etat" = Paused ]; then reprendre="$nom"; fi
  [ -n "$autre" ] || autre="$nom"
done <<FIN
$(timeout 3 playerctl -a -f "{{status}}$tab{{playerInstance}}$tab{{xesam:url}}" metadata 2>/dev/null)
FIN
if [ -n "$reprendre" ] && [ -z "$maison" ]; then exec timeout 5 playerctl -p "$reprendre" "$ici"; fi
# Quatre secondes : loin de la maison, le site ne répond pas, et la touche doit quand même servir ici.
timeout 4 igor musique "$1" > /dev/null 2>&1 && exit 0
[ -n "$autre" ] || exit 0
exec timeout 5 playerctl -p "$autre" "$ici"

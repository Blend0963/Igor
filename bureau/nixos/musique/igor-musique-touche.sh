# igor-musique-touche [verrou] basculer | suivant | precedent : les touches multimédia, et les boutons de l'écran verrouillé.
#   1. un logiciel de ce PC joue (une vidéo, un disque) : la touche est pour lui ;
#   2. sinon la musique de la maison, là où elle joue : la commande part par Igor (« igor musique ») ;
#   3. sinon (Igor absent, aucune musique) : le dernier logiciel de ce PC, comme avant.
# Le lecteur d'Igor sur ce PC (mpv) est traité par Igor, qui seul connaît la suite : on le reconnaît à son fichier.
set -u
if [ "${1:-}" = verrou ]; then
  shift
  [ -r "${XDG_RUNTIME_DIR:-/nonexistent}/igor/musique/titre" ] || exit 0 # rien n'est montré : le bouton n'existe pas
fi
case "${1:-}" in
  basculer) ici=play-pause ;;
  suivant) ici=next ;;
  precedent) ici=previous ;;
  *) echo "igor-musique-touche [verrou] basculer | suivant | precedent" >&2; exit 2 ;;
esac
tab="$(printf '\t')"
autre=""
while IFS="$tab" read -r etat nom adresse; do
  case "$adresse" in "appending://${XDG_RUNTIME_DIR:-/nonexistent}/igor/"*) continue ;; esac
  case "$nom" in ""|-*|*[!A-Za-z0-9._-]*) continue ;; esac
  if [ "$etat" = Playing ]; then exec timeout 5 playerctl -p "$nom" "$ici"; fi
  [ -n "$autre" ] || autre="$nom"
done <<FIN
$(timeout 3 playerctl -a -f "{{status}}$tab{{playerInstance}}$tab{{xesam:url}}" metadata 2>/dev/null)
FIN
timeout 15 igor musique "$1" > /dev/null 2>&1 && exit 0
[ -n "$autre" ] || exit 0
exec timeout 5 playerctl -p "$autre" "$ici"

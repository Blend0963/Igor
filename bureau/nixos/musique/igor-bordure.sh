# igor-bordure RRGGBB | rendre : la fenêtre active prend la couleur de la pochette (bureau animé), puis retrouve la sienne.
# Ce que Hyprland avait est gardé DANS Hyprland, dans une variable de sa configuration : relu à chaque chargement, il n'en
# reste donc rien si la surcouche s'arrête net et que la configuration est rechargée. « rendre » sans rien à rendre ne fait rien.
# Essayé avec le moteur de configuration du vrai Hyprland : nixos/essai-musique.sh.
set -u
couleur="${1:-}"
case "$couleur" in
  rendre)
    code='if igor_bordure then local o = igor_bordure; igor_bordure = nil; hl.config({ general = { border_size = o[1], col = { active_border = o[2], inactive_border = o[3] } }, decoration = { shadow = { color = o[4] } } }) end' ;;
  [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f])
    # Bordure de 2 points ; l'ombre de la fenêtre active devient une lueur (45 %). Les autres fenêtres : bord invisible.
    code='if not igor_bordure then igor_bordure = { hl.get_config("general.border_size"), hl.get_config("general.col.active_border"), hl.get_config("general.col.inactive_border"), hl.get_config("decoration.shadow.color") } end; hl.config({ general = { border_size = 2, col = { active_border = "rgb('"$couleur"')", inactive_border = "rgba(00000000)" } }, decoration = { shadow = { color = "rgba('"$couleur"'73)" } } })' ;;
  *) echo "igor-bordure RRGGBB | rendre" >&2; exit 2 ;;
esac
if [ -n "${IGOR_BORDURE_DIRE:-}" ]; then printf '%s\n' "$code"; exit 0; fi # pour l'essai
[ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ] || exit 0
timeout 3 hyprctl eval "$code" > /dev/null 2>&1 || exit 1

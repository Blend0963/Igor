# igor-musique-verrou titre | artiste | carte | pochette | fond <image du fond> : ce que l'écran verrouillé montre de la musique.
# igor-musique-verrou preparer : la pochette du morceau en cours, refaite d'avance (nixos/verrou.nix le lance à chaque morceau).
# igor-musique-verrou depart <image du fond> : la carte, la pochette et le fond, une ligne chacun, pour la première image de
# l'écran verrouillé ; il attend une pochette en préparation, une seconde au plus.
# Il ne fait que lire deux fichiers que le service d'Igor tient à jour quand la musique joue (igor_bureau/partout.py). Fichier
# absent, illisible ou étrange : l'écran de toujours. hyprlock attend la réponse : rien ici ne dure, la pochette est
# préparée à part. hyprlock n'ouvre JAMAIS l'image reçue : ImageMagick la refait (format imposé, taille, mémoire et temps bornés).
set -u
pieces="${IGOR_VERROU_PIECES:?}"
source="${XDG_RUNTIME_DIR:-/nonexistent}/igor/musique"
prets="${XDG_RUNTIME_DIR:-/nonexistent}/igor-verrou"
ligne() { [ -r "$source/titre" ] && sed -n "$1p" "$source/titre" 2>/dev/null; }
# Une ligne de texte : sans balise (hyprlock lit du Pango), coupée proprement.
texte() { ligne "$1" | tr -d '<>&$\\' | awk -v n="$2" 'length($0) > n { print substr($0, 1, n - 1) "…"; next } { print }'; }

# Plus de musique : aucune copie de pochette ne reste. (Le service les efface aussi, à l'ouverture de l'écran.)
ranger() {
  if [ -d "$prets" ] && [ ! -L "$prets" ]; then rm -rf "${prets:?}"/pochette-* "${prets:?}"/fond-* "${prets:?}"/refus-*; fi
}

preparer() { # $1 image reçue, $2 nom
  umask 077
  mkdir -p "$prets" && [ ! -L "$prets" ] || return
  # Un calcul dure onze secondes au plus : un dossier plus vieux vient d'un arrêt net, il est repris.
  if ! mkdir "$prets/$2.encours" 2>/dev/null; then
    ne="$(stat -c %Y "$prets/$2.encours" 2>/dev/null)" && [ $(($(date +%s) - ne)) -gt 15 ] || return
    rm -rf "${prets:?}/$2.encours"
    mkdir "$prets/$2.encours" 2>/dev/null || return
  fi
  bornes="-limit memory 128MiB -limit map 128MiB -limit disk 0 -limit area 64MP -limit width 8KP -limit height 8KP -limit time 8 -limit thread 1"
  f="${1##*.}"; [ "$f" = jpg ] && f=jpeg
  # shellcheck disable=SC2086
  timeout -k 1 10 magick $bornes "$f:$1[0]" -auto-orient -strip -thumbnail '480x480^' -gravity center -extent 480x480 \
      \( +clone -resize 96x96 -blur 0x5 -gravity center -crop 96x60+0+0 +repage -resize '480x300!' -blur 0x2.5 -resize '1920x1200!' -modulate 50 -write "jpeg:$prets/$2.encours/fond" +delete \) \
      "png:$prets/$2.encours/pochette" > /dev/null 2>&1 \
    && mv -f "$prets/$2.encours/fond" "$prets/fond-$2.jpg" && mv -f "$prets/$2.encours/pochette" "$prets/pochette-$2.png" \
    || : > "$prets/refus-$2"
  rm -rf "${prets:?}/$2.encours"
  [ -r "$source/titre" ] || { ranger; return; } # la musique s'est arrêtée entre-temps
  for vieux in "$prets"/*; do case "$vieux" in *"-$2".*|*"-$2") ;; *) rm -rf "$vieux" ;; esac; done
}

# La pochette du morceau en cours : `image` et son `nom`, si leur forme est la bonne.
courante() {
  [ -r "$source/titre" ] || return 1
  for image in "$source"/pochette-*; do
    [ -f "$image" ] && [ ! -L "$image" ] || return 1
    nom="${image##*/pochette-}"; nom="${nom%.*}"
    case "$nom" in ""|*[!A-Za-z0-9_-]*) return 1 ;; esac
    case "$image" in *.jpg|*.png|*.webp) return 0 ;; *) return 1 ;; esac
  done
  return 1
}
# À part, sans garder la sortie ouverte : qui lit la réponse n'attend pas la fin du calcul.
lancer() { [ -e "$prets/refus-$nom" ] || { exec < /dev/null > /dev/null 2>&1; preparer "$image" "$nom"; } & }
# Refaite, si elle est prête ; sinon on la prépare, sans attendre.
prete() { # $1 pochette | fond, $2 extension
  courante || return 1
  if [ -r "$prets/$1-$nom.$2" ]; then echo "$prets/$1-$nom.$2"; return 0; fi
  lancer
  return 1
}
carte() {
  case "$(ligne 3)" in
    lecture) echo "$pieces/musique-lecture.png" ;;
    "") echo "$pieces/vide.png" ;;
    *) echo "$pieces/musique-pause.png" ;;
  esac
}
pochette() { prete pochette png || { [ -n "$(ligne 1)" ] && echo "$pieces/musique-sans.png" || echo "$pieces/vide.png"; }; }

[ -r "$source/titre" ] || ranger

case "${1:-}" in
  titre) texte 1 30 ;;
  artiste) texte 2 40 ;;
  carte) carte ;;
  pochette) pochette ;;
  fond) prete fond jpg || echo "${2:?}" ;;
  preparer) courante && [ ! -r "$prets/pochette-$nom.png" ] && [ ! -e "$prets/refus-$nom" ] && preparer "$image" "$nom" < /dev/null; exit 0 ;;
  depart)
    if courante; then
      [ -r "$prets/pochette-$nom.png" ] || lancer
      for _ in 1 2 3 4 5 6 7 8 9 10; do
        [ -r "$prets/pochette-$nom.png" ] || [ -e "$prets/refus-$nom" ] && break
        sleep 0.1
      done
    fi
    carte; pochette; prete fond jpg || echo "${2:?}" ;;
  *) echo "igor-musique-verrou titre | artiste | carte | pochette | fond <image> | preparer | depart <image>" >&2; exit 2 ;;
esac

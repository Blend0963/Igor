#!/usr/bin/env bash
# Essai de l'habillage de Firefox : chaque variable que nos feuilles changent existe-t-elle encore dans le Firefox du
# module ? (Une variable renommée ne casse rien : elle ne fait plus rien, et la couleur d'origine revient.)
# À lancer depuis bureau/ :
#   nix shell nixpkgs#unzip -c bash nixos/essai-habillage.sh
# Ce que cet essai ne dit pas : l'allure à l'écran.
set -u
cd "$(dirname "$0")/.."
machine="path:$PWD#nixosConfigurations.exemple"
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT
f="$(nix build --no-link --print-out-paths "$machine.pkgs.firefox-unwrapped")/lib/firefox" || exit 1
# « omni.ja » est un zip un peu particulier : unzip le lit, avec un avertissement.
unzip -qo "$f/omni.ja" '*.css' -d "$t/plateforme" 2> /dev/null
unzip -qo "$f/browser/omni.ja" '*.css' -d "$t/navigateur" 2> /dev/null
# Lues (« var(--x ») : une variable définie mais jamais lue ne servirait à rien.
grep -rhoE -- 'var\(--[a-z0-9-]+' "$t/plateforme" "$t/navigateur" | sed 's/^var(//' | sort -u > "$t/lues"
[ "$(wc -l < "$t/lues")" -gt 500 ] || { echo "ÉCHEC : les feuilles de Firefox n'ont pas pu être lues"; exit 1; }
code=0
for feuille in userChrome userContent; do
    css="$(nix build --no-link --print-out-paths "$machine.config.igor.bureau.habillage.fichiers.$feuille")" || exit 1
    grep -oE -- '^ *--[a-z0-9-]+:' "$css" | tr -d ' :' | sort -u > "$t/nos"
    absentes="$(comm -23 "$t/nos" "$t/lues")"
    if [ -n "$absentes" ]; then echo "ÉCHEC : $feuille.css change des variables que Firefox ne lit plus : $(echo $absentes)"; code=1
    else echo "$feuille.css : $(wc -l < "$t/nos") variables, toutes lues par $(basename "$(dirname "$(dirname "$f")")" | cut -d- -f2-)"; fi
done
exit $code

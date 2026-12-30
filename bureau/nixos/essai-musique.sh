#!/usr/bin/env bash
# Essai de la bordure du bureau animé avec le moteur de configuration du VRAI Hyprland (« --verify-config », sans écran) :
# la configuration du module, puis poser deux fois et rendre deux fois ; la bordure et l'ombre d'origine doivent revenir.
#   nix shell nixpkgs#hyprland -c bash nixos/essai-musique.sh      (depuis bureau/)
# Ce que cet essai ne dit pas : l'allure de la lueur sur un vrai écran.
set -u
cd "$(dirname "$0")/.."
t="$(mktemp -d)"; trap 'rm -rf "${t:?}"' EXIT
export XDG_RUNTIME_DIR="$t"
nix eval --raw "path:$PWD#nixosConfigurations.exemple.config.environment.etc.\"igor/hyprland.lua\".text" > "$t/essai.lua" || exit 1
dire() { IGOR_BORDURE_DIRE=1 bash nixos/musique/igor-bordure.sh "$1"; }
cat >> "$t/essai.lua" <<FIN
local function vu()
  local function c(cle) return table.concat(hl.get_config(cle).colors, "+") end
  return hl.get_config("general.border_size") .. " " .. c("general.col.active_border") .. " " .. c("general.col.inactive_border") .. " " .. c("decoration.shadow.color")
end
local avant = vu()
$(dire rendre)
assert(vu() == avant, "rendre sans rien à rendre a changé quelque chose")
$(dire be4f95)
$(dire 7e6bbe)
assert(vu():find("^2 0xFF7E6BBE 0x00000000 0x737E6BBE"), "posée : " .. vu())
$(dire rendre)
$(dire rendre)
assert(vu() == avant, "rendue : " .. vu() .. " au lieu de " .. avant)
FIN
[ "$(id -u)" = 0 ] && racine="--i-am-really-stupid" || racine=""
if Hyprland $racine --verify-config --config "$t/essai.lua" > "$t/journal" 2>&1; then echo "la bordure se pose et se rend : $(grep -m1 '^config ' "$t/journal")"
else echo "ÉCHEC"; tail -n 8 "$t/journal"; exit 1; fi

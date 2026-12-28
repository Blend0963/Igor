# igor-cloisons-maj : renouvelle CHAQUE JOUR, sans rien demander, ce qui tourne dans les cloisons : la machine jetable
# et son navigateur, et le navigateur isolé. Lancé par une unité du système, sous un compte à lui (cloisons-maj.nix).
#
# CE QU'IL CHANGE : seulement la version de NixOS (« nixos-unstable ») dont ces deux commandes sont faites. Le code
# d'Igor et vos réglages restent ceux du système EN SERVICE : on vérifie d'abord que /etc/nixos les redonne à
# l'identique (sinon : vous êtes en train d'y toucher, on attend). Le système lui-même n'est jamais touché.
# CE QUI PROTÈGE : pas de droit d'administrateur ; Nix vérifie la signature ou l'empreinte de tout ce qu'il télécharge ;
# une construction ratée laisse la version d'avant ; le lien ne change qu'une fois tout construit.
# LIMITE : on fait confiance à NixOS, comme pour le reste du portable. Rien ne demande votre avis : c'est le but.
#
# Les variables CLOISONS_* sont posées par cloisons-maj.nix (et par tests/test_cloisons_maj.py).
set -euo pipefail
unset "${!GIT_@}"
export LC_ALL=C GIT_TERMINAL_PROMPT=0 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ALLOW_PROTOCOL=https

dire() { printf 'igor-cloisons-maj : %s\n' "$*"; }
suspendu() { [ -e "$CLOISONS_PAUSE" ]; }          # « igor-tunnel pause » : rien ne part à découvert
# « verifie » : la dernière fois où tout était à jour (au premier passage : maintenant). Au bout d'une semaine sans
# succès, les commandes le disent à l'ouverture (cloisons-maj.nix).
verifie() { date +%s > "$CLOISONS_ETAT/.verifie"; mv -f "$CLOISONS_ETAT/.verifie" "$CLOISONS_ETAT/verifie"; }
[ -e "$CLOISONS_ETAT/verifie" ] || verifie
ancienne="$(cat "$CLOISONS_ETAT/revision" 2> /dev/null || true)"

nixer() { nix --extra-experimental-features "nix-command flakes" "$@"; }
attribut() { printf 'path:%s#nixosConfigurations.%s.config.igor.portable.cloisons.commandes.%s' "$CLOISONS_DOSSIER" "$CLOISONS_MACHINE" "$1"; }

suspendu && { dire "tunnel en pause, rien n'est fait"; exit 0; }
revision="$(timeout 60 git ls-remote https://github.com/NixOS/nixpkgs refs/heads/nixos-unstable 2> /dev/null | cut -f1)" || revision=""
if ! printf '%s' "$revision" | grep -Eqx '[0-9a-f]{40}'; then dire "hors ligne, prochain essai plus tard"; exit 0; fi

# CLOISONS_COMMANDES : « nom=/nix/store/… » pour chaque commande installée, telle que le système en service la donne.
# Déjà fait pour cette révision et pour ce système ? Alors rien (l'évaluation coûte une minute de calcul).
a_faire=""
for c in $CLOISONS_COMMANDES; do
  nom="${c%%=*}"; base="$(basename "${c#*=}")"
  [ "$ancienne" = "$revision" ] && [ -e "$CLOISONS_ETAT/$base" ] || a_faire="$a_faire $nom"
done
if [ -z "$a_faire" ]; then verifie; dire "déjà à jour"; exit 0; fi

for c in $CLOISONS_COMMANDES; do
  nom="${c%%=*}"; attendu="${c#*=}"
  vu="$(nixer eval --raw --no-write-lock-file "$(attribut "$nom").outPath")" || { dire "/etc/nixos ne s'évalue pas"; exit 1; }
  if [ "$vu" != "$attendu" ]; then dire "/etc/nixos n'est plus celui du système en service : on attend"; exit 0; fi
done
suspendu && { dire "tunnel mis en pause, on s'arrête"; exit 0; }

# D'abord tout construire, sans rien mettre en service ; puis seulement poser les liens (qui protègent du ménage de Nix).
for lier in non oui; do
  for c in $CLOISONS_COMMANDES; do
    nom="${c%%=*}"; base="$(basename "${c#*=}")"
    if [ "$lier" = oui ]; then sortie=(--out-link "$CLOISONS_ETAT/$base"); else sortie=(--no-link); fi
    nixer build "${sortie[@]}" --no-write-lock-file --override-input nixpkgs "github:NixOS/nixpkgs/$revision" "$(attribut "$nom")" \
      || { dire "« $nom » ne se construit pas avec la nouvelle version : l'ancienne reste"; exit 1; }
  done
done
printf '%s\n' "$revision" > "$CLOISONS_ETAT/.revision" && mv -f "$CLOISONS_ETAT/.revision" "$CLOISONS_ETAT/revision"

# Les liens d'anciens systèmes ne servent plus : le ménage de Nix pourra reprendre leur place.
for l in "$CLOISONS_ETAT"/*; do
  [ -L "$l" ] || continue
  garder=non
  for c in $CLOISONS_COMMANDES; do [ "$(basename "$l")" = "$(basename "${c#*=}")" ] && garder=oui; done
  [ "$garder" = oui ] || rm -f -- "$l"
done
verifie; dire "cloisons à jour (NixOS ${revision:0:10})"

# igor-cloisons-maj : renouvelle CHAQUE JOUR, sans rien demander, ce qui tourne DANS les cloisons : la machine jetable
# (QEMU, son système, son navigateur) et le navigateur isolé. Lancé par une unité du système, sous un compte à lui
# (cloisons-maj.nix).
#
# CE QU'IL CHANGE : seulement la version de NixOS (« nixos-unstable ») dont ces deux intérieurs sont faits. Ce qui les
# enferme (les commandes, cage, bubblewrap, le pare-feu) reste celui du système. Le code d'Igor et vos réglages restent
# ceux du système EN SERVICE : on vérifie d'abord que /etc/nixos les redonne à l'identique (sinon : vous êtes en train
# d'y toucher, on attend). Le système lui-même n'est jamais touché.
# CE QUI PROTÈGE : pas de droit d'administrateur ; Nix vérifie la signature ou l'empreinte de tout ce qu'il télécharge ;
# jamais une version plus vieille ; une construction ratée laisse la version d'avant, et n'arrête pas l'autre cloison.
# LIMITE : on fait confiance à NixOS, comme pour le reste du portable. Rien ne demande votre avis : c'est le but.
#
# Les variables CLOISONS_* sont posées par cloisons-maj.nix (et par tests/test_cloisons_maj.py).
set -euo pipefail
unset "${!GIT_@}"
export LC_ALL=C GIT_TERMINAL_PROMPT=0 GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ALLOW_PROTOCOL=https

dire() { printf 'igor-cloisons-maj : %s\n' "$*"; }
suspendu() { [ -e "$CLOISONS_PAUSE" ]; }          # « igor-tunnel pause » : rien ne part à découvert
poser() { printf '%s\n' "$2" > "$CLOISONS_ETAT/.$1"; mv -f "$CLOISONS_ETAT/.$1" "$CLOISONS_ETAT/$1"; }
lire() { head -c 64 "$CLOISONS_ETAT/$1" 2> /dev/null || true; }
# « verifie » : la dernière fois où tout était à jour. « cause » : ce qui a manqué au dernier passage, un mot connu des
# commandes, qui le disent à l'ouverture au bout d'une semaine sans succès (cloisons-maj.nix).
verifie() { rm -f "$CLOISONS_ETAT/cause"; poser verifie "$(date +%s)"; }
nixer() { nix --extra-experimental-features "nix-command flakes" "$@"; }
attribut() { printf 'path:%s#nixosConfigurations.%s.config.igor.portable.cloisons.interieurs.%s' "$CLOISONS_DOSSIER" "$CLOISONS_MACHINE" "$1"; }

suspendu && { dire "tunnel en pause, rien n'est fait"; exit 0; }
revision="$(timeout 60 git ls-remote https://github.com/NixOS/nixpkgs refs/heads/nixos-unstable 2> /dev/null | cut -f1)" || revision=""
if ! printf '%s' "$revision" | grep -Eqx '[0-9a-f]{40}'; then poser cause reseau; dire "hors ligne, prochain essai plus tard"; exit 0; fi

# CLOISONS_INTERIEURS : « nom=/nix/store/… » pour chaque cloison installée, telle que le système en service la donne.
# Déjà fait pour cette révision et pour ce système ? Alors rien (l'évaluation coûte une minute de calcul).
a_faire=""
for c in $CLOISONS_INTERIEURS; do
  base="$(basename "${c#*=}")"
  if [ "$(lire "$base.revision")" != "$revision" ] || [ ! -e "$CLOISONS_ETAT/$base" ]; then a_faire="$a_faire $c"; fi
done
if [ -z "$a_faire" ]; then verifie; dire "déjà à jour"; exit 0; fi

# Une construction peut demander plusieurs gigaoctets : jamais au point de remplir le disque du portable.
libre="$(df -Pk "$CLOISONS_MAGASIN" | awk 'NR == 2 { print int($4 / 1048576) }')"
if [ "$libre" -lt "$CLOISONS_PLACE" ]; then poser cause place; dire "$libre Gio libres seulement : rien n'est téléchargé"; exit 0; fi

# Jamais en arrière : ni avant la dernière version posée, ni avant celle du système.
version="$(nixer eval --raw "github:NixOS/nixpkgs/$revision#lib.version")" || version=""
date="$(printf '%s' "$version" | sed -nE 's/^[0-9.]+(pre)?\.([0-9]{8})\.[0-9a-f]+$/\2/p')"
[ -n "$date" ] || { poser cause reseau; dire "la date de la nouvelle version est illisible"; exit 1; }
for d in "$(lire date)" "$CLOISONS_DATE"; do
  if printf '%s' "$d" | grep -Eqx '[0-9]{8}' && [ "$date" -lt "$d" ]; then poser cause recul; dire "version du $date, plus vieille que celle du $d : refusée"; exit 1; fi
done

for c in $a_faire; do
  vu="$(nixer eval --raw --no-write-lock-file "$(attribut "${c%%=*}").outPath")" || { poser cause construction; dire "/etc/nixos ne s'évalue pas"; exit 1; }
  if [ "$vu" != "${c#*=}" ]; then dire "/etc/nixos n'est plus celui du système en service : on attend"; exit 0; fi
done

# Chaque cloison à part : le lien n'est posé qu'une fois la sienne construite (et la protège du ménage de Nix).
rate=non
for c in $a_faire; do
  nom="${c%%=*}"; base="$(basename "${c#*=}")"
  suspendu && { dire "tunnel mis en pause, on s'arrête"; exit 0; }
  # « exec » : c'est nix lui-même qu'une pause arrête, pas un intermédiaire.
  ( exec nix --extra-experimental-features "nix-command flakes" build --out-link "$CLOISONS_ETAT/$base" --no-write-lock-file --override-input nixpkgs "github:NixOS/nixpkgs/$revision" "$(attribut "$nom")" ) &
  travail=$!
  while kill -0 "$travail" 2> /dev/null; do
    if suspendu; then kill "$travail" 2> /dev/null || true; wait "$travail" || true; dire "tunnel mis en pause, on s'arrête"; exit 0; fi
    sleep "$CLOISONS_PAS"
  done
  if wait "$travail"; then poser "$base.revision" "$revision"; dire "« $nom » à jour (NixOS du $date)"
  else rate=oui; dire "« $nom » ne se construit pas avec la nouvelle version : l'ancienne reste"; fi
done

# Les liens d'anciens systèmes ne servent plus : le ménage de Nix pourra reprendre leur place.
for l in "$CLOISONS_ETAT"/*; do
  [ -L "$l" ] || continue
  garder=non
  for c in $CLOISONS_INTERIEURS; do [ "$(basename "$l")" = "$(basename "${c#*=}")" ] && garder=oui; done
  [ "$garder" = oui ] || rm -f -- "$l" "$l.revision"
done
if [ "$rate" = oui ]; then poser cause construction; exit 1; fi
poser date "$date"; verifie

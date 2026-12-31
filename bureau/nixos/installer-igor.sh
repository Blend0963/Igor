#!/usr/bin/env bash
# Pose Igor sur un NixOS fraîchement installé par l'installateur graphique.
#
#   sudo bash installer-igor.sh            pose les fichiers, vérifie, construit le bureau d'Igor
#   sudo bash installer-igor.sh maj        sur un portable déjà installé : corrige le clavier du démarrage, suit la
#                                          version publiée d'Igor, met Igor à jour
#   sudo bash installer-igor.sh etat       dit où en est l'installation, sans rien changer
#
# Ce que ce script ne fait PAS, et ne fera jamais : effacer ou chiffrer un disque, écrire un secret, toucher au
# démarrage sécurisé ou au déverrouillage du disque, redémarrer la machine. La suite (mots de passe, phrase du
# disque, empreinte, tunnel, appairage, modules, clé FIDO2) est la commande « sudo igor-suite », installée avec Igor.
#
# Au premier passage, tout ce qui est risqué est ÉTEINT (tunnel, USBGuard, cloisons, Whonix, déverrouillage) :
# chaque module s'allume ensuite d'une ligne dans /etc/nixos/igor.nix.
#
# La pose a servi sur un vrai portable. « maj » n'a tourné que sur un banc, avec un dossier à la place de /etc/nixos.
set -euo pipefail

# Pour les essais seulement : un autre dossier que /etc/nixos, une autre source, et pas de construction.
dossier="${IGOR_DOSSIER:-/etc/nixos}"
conf_tunnel="${IGOR_FICHIER_TUNNEL:-/etc/igor/maison.conf}"
branche="${IGOR_BRANCHE:-master}"
depot="Blend0963/Igor"
construit=""
garde=""

dire() { printf '%s\n' "$*"; }
titre() { printf '\n== %s ==\n' "$*"; }
arret() { printf '\nARRÊT : %s\n' "$*" >&2; exit 1; }

demander() { # demander "question" "valeur par défaut"
  local reponse
  if [ -n "${2:-}" ]; then read -r -p "$1 [$2] : " reponse || true; else read -r -p "$1 : " reponse || true; fi
  printf '%s' "${reponse:-${2:-}}"
}

# Une valeur qui ira entre guillemets dans un fichier .nix : ni guillemet, ni barre oblique inverse, ni « $ ».
propre() { case "$1" in *'"'*|*'\'*|*'$'*) return 1 ;; *) return 0 ;; esac; }

construire() { # construire boot|switch. Rend 1 si la construction échoue : rien n'a alors changé.
  if [ -n "${IGOR_SANS_CONSTRUIRE:-}" ]; then dire "(essai : pas de construction)"; return 0; fi
  local ici; ici="$(mktemp -d)"   # « build » pose un lien « result » dans le dossier courant
  export NIX_CONFIG="experimental-features = nix-command flakes"
  if ! (cd "$ici" && nixos-rebuild build --flake "$dossier#portable"); then rm -rf "$ici"; return 1; fi
  rm -rf "$ici"
  construit=1   # la version existe : les fichiers restent accordés à elle
  nixos-rebuild "$1" --flake "$dossier#portable" || arret "la nouvelle version est construite, mais sa mise en service a échoué en partie : les lignes ci-dessus disent où. Les fichiers de $dossier gardent le changement. Avant de redémarrer, réglez cela puis relancez : sudo nixos-rebuild $1 --flake $dossier#portable"
}

sauvegarder() { # garde une copie datée d'un fichier qu'on va réécrire
  [ -e "$1" ] || return 0
  cp -a "$1" "$1.avant-igor-$(date +%Y%m%d-%H%M%S)"
}

disque_chiffre() { # écrit « nom-du-volume version » pour la racine, ou rien
  local source nom parent version
  source="$(findmnt -n -o SOURCE / 2>/dev/null || true)"
  case "$source" in /dev/mapper/*) nom="${source#/dev/mapper/}" ;; *) return 0 ;; esac
  parent="$(cryptsetup status "$nom" 2>/dev/null | awk '$1 == "device:" { print $2 }')"
  [ -n "$parent" ] || return 0
  version="$(cryptsetup luksDump "$parent" 2>/dev/null | awk '$1 == "Version:" { print $2; exit }')"
  printf '%s %s' "$nom" "${version:-?}"
}

etat() {
  titre "Où en est l'installation"
  [ -e "$dossier/configuration.nix" ] && dire "configuration.nix : présent" || dire "configuration.nix : ABSENT (NixOS est-il installé ?)"
  [ -e "$dossier/flake.nix" ] && dire "flake.nix : présent ($(grep -o 'igor.url = "[^"]*"' "$dossier/flake.nix" || echo 'sans ligne igor.url'))" || dire "flake.nix : absent"
  if [ -e "$dossier/igor.nix" ]; then
    dire "igor.nix : présent"
    grep -nE '^\s*(enable|usbguard\.enable|navigateurIsole\.enable|machineJetable\.enable|whonix\.enable|miseAJour\.enable) *=' "$dossier/igor.nix" | sed 's/^/    ligne /' || true
  else
    dire "igor.nix : absent"
  fi
  if [ -e "$conf_tunnel" ]; then dire "fichier du tunnel : déposé"; else dire "fichier du tunnel : pas encore déposé"; fi
  local d; d="$(disque_chiffre || true)"
  if [ -n "$d" ]; then dire "disque chiffré : volume « ${d% *} », LUKS version ${d#* }"; else dire "disque chiffré : la racine n'est PAS sur un volume chiffré (ou je ne sais pas le lire)"; fi
}

poser() {
  [ "$(id -u)" = 0 ] || arret "lancez-moi avec sudo : sudo bash installer-igor.sh"
  [ -e "$dossier/configuration.nix" ] || arret "$dossier/configuration.nix n'existe pas : installez d'abord NixOS avec l'installateur, redémarrez dessus, puis relancez-moi."
  [ -e "$dossier/hardware-configuration.nix" ] || arret "$dossier/hardware-configuration.nix n'existe pas."

  titre "1. Ce que l'installateur a posé"
  # Un bureau complet (GNOME, Plasma…) se battrait avec celui d'Igor pour l'écran d'ouverture de session.
  if grep -qE '^\s*services\.(xserver\.)?(desktopManager|displayManager)\.[A-Za-z0-9]+\.enable *= *true' "$dossier/configuration.nix"; then
    dire "L'installateur a posé un bureau (GNOME, Plasma ou autre) dans configuration.nix."
    dire "Il entrerait en conflit avec le bureau d'Igor. Deux solutions :"
    dire "  - réinstaller en choisissant « Pas de bureau » (No desktop) dans l'installateur ;"
    dire "  - ou retirer à la main, dans $dossier/configuration.nix, les lignes desktopManager et displayManager."
    arret "je ne retire rien moi-même de configuration.nix."
  fi
  dire "Pas de bureau concurrent dans configuration.nix : bien."

  local d; d="$(disque_chiffre || true)"
  if [ -z "$d" ]; then
    dire "ATTENTION : la racine ne semble pas être sur un disque chiffré. Si vous vouliez le chiffrement, c'est à"
    dire "l'installateur qu'il fallait cocher « Chiffrer le système » : il faut réinstaller, je ne peux pas l'ajouter."
    [ "$(demander "Continuer quand même ? (oui/non)" "non")" = "oui" ] || arret "arrêt à votre demande."
  else
    dire "Disque chiffré : volume « ${d% *} », LUKS version ${d#* }."
    dire "  Notez ce nom : c'est la valeur de « disque » pour le déverrouillage du disque (DEMARRAGE.md)."
    [ "${d#* }" = 2 ] || dire "  LUKS version ${d#* } : le déverrouillage par clé FIDO ou à la maison demande LUKS 2 (DEMARRAGE.md dit quoi faire). Le reste marche."
  fi

  titre "2. Vos réglages"
  local compte piece wifi1 wifi2 liste_wifi
  compte="$(demander "Le nom de votre compte" "${SUDO_USER:-}")"
  [ -n "$compte" ] && [ "$compte" != root ] || arret "il me faut le nom de votre compte (pas root)."
  if [ -z "${IGOR_DOSSIER:-}" ]; then id "$compte" >/dev/null 2>&1 || arret "le compte « $compte » n'existe pas sur cette machine."; fi
  piece="$(demander "La pièce où est le portable à la maison (le nom exact d'une zone de Home Assistant)" "Bureau")"
  wifi1="$(demander "Le nom du Wi-Fi de la maison (vide si aucun)" "")"
  wifi2=""
  [ -z "$wifi1" ] || wifi2="$(demander "Un second Wi-Fi de la maison (vide si aucun)" "")"
  for v in "$compte" "$piece" "$wifi1" "$wifi2"; do propre "$v" || arret "une valeur contient un guillemet, une barre oblique inverse ou un « \$ » : je ne sais pas l'écrire sans risque."; done
  liste_wifi=""
  [ -z "$wifi1" ] || liste_wifi="\"$wifi1\""
  [ -z "$wifi2" ] || liste_wifi="$liste_wifi \"$wifi2\""

  titre "3. Les fichiers d'Igor"
  local source="https://raw.githubusercontent.com/$depot/$branche/bureau/nixos/EXEMPLE-flake.nix" tmp
  tmp="$(mktemp)"
  if [ -n "${IGOR_EXEMPLE_FLAKE:-}" ]; then
    cp "$IGOR_EXEMPLE_FLAKE" "$tmp"
  elif ! curl -fsSL -o "$tmp" "$source"; then
    dire "La branche « $branche » ne répond pas : j'essaie « master »."
    branche="master"
    curl -fsSL -o "$tmp" "https://raw.githubusercontent.com/$depot/master/bureau/nixos/EXEMPLE-flake.nix" || arret "impossible de télécharger le fichier d'exemple : pas de réseau ?"
  fi
  grep -q 'igor.url = "github:Blend0963/Igor?dir=bureau";' "$tmp" || arret "le fichier d'exemple téléchargé n'a pas la forme attendue : je ne l'installe pas."
  if [ "$branche" != master ] && [ -z "${IGOR_SOURCE:-}" ]; then
    sed -i "s|igor.url = \"github:Blend0963/Igor?dir=bureau\";|igor.url = \"github:Blend0963/Igor?dir=bureau\&ref=$branche\";|" "$tmp"
  fi
  # Pour les essais : la source d'Igor prise sur place.
  [ -z "${IGOR_SOURCE:-}" ] || sed -i "s|igor.url = \"github:Blend0963/Igor?dir=bureau\";|igor.url = \"$IGOR_SOURCE\";|" "$tmp"
  sauvegarder "$dossier/flake.nix"
  install -m 644 "$tmp" "$dossier/flake.nix"
  rm -f "$tmp"
  dire "flake.nix posé (source : branche « $branche »)."

  sauvegarder "$dossier/igor.nix"
  cat > "$dossier/igor.nix" <<FIN
# Igor sur le portable. Écrit par installer-igor.sh ; c'est le seul fichier à retoucher ensuite.
# Aucun secret ici : ni clé, ni mot de passe, ni adresse du tunnel.
{ lib, ... }:
{
  # Le clavier dès le tout début du démarrage (la phrase de passe du disque). « fr-latin9 » et non « fr », qui n'a
  # pas les accents.
  console.keyMap = lib.mkForce "fr-latin9";
  console.earlySetup = lib.mkDefault true;

  igor.bureau = {
    enable = true;
    utilisateur = "$compte";
    piece = "$piece";
    wifiMaison = [ $liste_wifi ];
    clavier.disposition = "fr";
    versionsGardees = 10;
    applications.firefox = true;
    applications.flatpak = true;             # Bazaar, le magasin ; Flathub s'ajoute par « sudo igor-suite applis »
    applications.distrobox = true;
    habillage.enable = true;
    miseAJour.enable = false;                # « true » quand tout marche : dit quand des mises à jour existent
  };

  # Le tunnel de la maison et son coupe-circuit : « sudo igor-suite tunnel » dépose votre fichier
  # WireGuard dans /etc/igor/maison.conf et l'allume.
  igor.tunnel = {
    enable = false;
    fichier = "/etc/igor/maison.conf";
    coupeCircuit = true;
  };

  igor.portable = {
    enable = true;
    empreinte = true;
    usbguard.enable = false;                 # à allumer ensuite, tout appareil USB inutile débranché
    navigateurIsole.enable = false;
    navigateurIsole.son = true;
    navigateurIsole.pressePapiers = true;
    machineJetable.enable = false;
    whonix.enable = false;                   # demande le tunnel et le coupe-circuit
  };
}
FIN
  chmod 644 "$dossier/igor.nix"
  dire "igor.nix posé : tunnel, USBGuard, cloisons et Whonix éteints pour ce premier passage."

  titre "4. Construction"
  dire "C'est long la première fois (plusieurs Go). Rien ne change tant que la construction n'a pas réussi."
  construire boot || arret "la construction a échoué : rien n'a changé sur le portable. Les dernières lignes ci-dessus disent pourquoi."

  titre "Terminé"
  dire "Le bureau d'Igor démarrera au prochain redémarrage : sudo reboot"
  dire "Si l'écran reste noir : au démarrage, tapotez Espace et choisissez la ligne juste en dessous (la version d'avant)."
  dire ""
  dire "Ensuite, dans un terminal du bureau : sudo igor-suite"
  dire "Il passe avec vous les mots de passe, la phrase du disque, l'empreinte, le tunnel, l'appairage et les modules."
  dire "TANT QUE LE TUNNEL N'EST PAS ALLUMÉ, le portable sort à découvert, sans coupe-circuit."
}

maj() {
  [ "$(id -u)" = 0 ] || arret "lancez-moi avec sudo : sudo bash installer-igor.sh maj"
  [ -e "$dossier/flake.nix" ] && [ -e "$dossier/igor.nix" ] || arret "Igor n'est pas encore posé ici : lancez d'abord « sudo bash installer-igor.sh »."
  local f; garde="$(mktemp -d)"
  for f in flake.nix flake.lock igor.nix; do [ ! -e "$dossier/$f" ] || cp -p "$dossier/$f" "$garde/"; done
  # Échec, Ctrl + C ou terminal fermé avant que la version soit construite : tout revient comme avant.
  revenir() {
    [ -n "$garde" ] || return 0
    if [ -z "$construit" ]; then
      if ! { cp -p "$garde"/*.nix "$dossier/" && { [ ! -e "$garde/flake.lock" ] || cp -p "$garde/flake.lock" "$dossier/"; }; }; then
        local ou="$garde"; garde=""
        arret "je n'ai pas pu remettre les fichiers d'avant (disque plein ?). Ils sont dans $ou : recopiez-les dans $dossier avant tout redémarrage de la machine."
      fi
      [ -e "$garde/flake.lock" ] || rm -f "$dossier/flake.lock"
    fi
    rm -rf "$garde"; garde=""
  }
  trap revenir EXIT
  annuler() { revenir; arret "$1 Tout est revenu comme avant, rien n'a changé."; }

  titre "1. Le clavier du démarrage"
  # « fr » n'a pas les accents : une phrase du disque ou un mot de passe avec un « é » y serait refusé.
  if grep -qE '^[[:space:]]*console\.keyMap[[:space:]]*=.*"fr"' "$dossier/igor.nix"; then
    sed -i 's/^\([[:space:]]*\)console\.keyMap[[:space:]]*=.*"fr".*/\1console.keyMap = lib.mkForce "fr-latin9";/' "$dossier/igor.nix"
    dire "Corrigé : la carte française complète, avec les accents."
  else
    dire "Rien à corriger dans igor.nix."
  fi

  titre "2. La version d'Igor suivie"
  local voulue="github:$depot?dir=bureau"
  [ "$branche" = master ] || voulue="$voulue\\&ref=$branche"
  grep -q 'igor\.url = "github:Blend0963/Igor?dir=bureau' "$dossier/flake.nix" || annuler "flake.nix n'a pas la ligne « igor.url » attendue."
  sed -i "s|igor\.url = \"github:Blend0963/Igor?dir=bureau[^\"]*\";|igor.url = \"$voulue\";|" "$dossier/flake.nix"
  dire "Ce portable suit : $(grep -o 'igor\.url = "[^"]*"' "$dossier/flake.nix")"

  titre "3. Mise à jour d'Igor et construction"
  if [ -n "${IGOR_SANS_CONSTRUIRE:-}" ]; then dire "(essai : pas de mise à jour)"; else
    # La révision demandée au dépôt lui-même : Nix la demanderait à api.github.com, qui refuse souvent derrière un VPN partagé.
    local fixe=() revision=""
    revision="$(GIT_TERMINAL_PROMPT=0 timeout 40 git ls-remote "https://github.com/$depot" "refs/heads/$branche" 2>/dev/null | cut -f1)" || revision=""
    if printf '%s' "$revision" | grep -Eqx '[0-9a-f]{40}'; then fixe=(--override-input igor "github:$depot/$revision?dir=bureau"); fi
    NIX_CONFIG="experimental-features = nix-command flakes" nix flake update igor --flake "$dossier" "${fixe[@]}" || annuler "Igor n'a pas pu être téléchargé (réseau ?)."
  fi
  construire switch || annuler "La construction a échoué : les dernières lignes ci-dessus disent pourquoi."

  titre "Terminé"
  dire "Fermez puis rouvrez la session (ou redémarrez) pour voir le nouveau bureau. Puis, pour la suite : sudo igor-suite"
}

suite() {
  command -v igor-suite >/dev/null || arret "cette étape est maintenant dans « igor-suite », absente d'ici. Faites d'abord : sudo bash installer-igor.sh maj"
  exec igor-suite "$@"
}

case "${1:-installer}" in
  installer) poser ;;
  maj) maj ;;
  tunnel) suite tunnel ;;
  suite) suite ;;
  etat) etat ;;
  *) dire "Usage : sudo bash installer-igor.sh [installer|maj|suite|etat]"; exit 2 ;;
esac

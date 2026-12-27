#!/usr/bin/env bash
# Pose Igor sur un NixOS fraîchement installé par l'installateur graphique.
#
#   sudo bash installer-igor.sh            pose les fichiers, vérifie, construit le bureau d'Igor
#   sudo bash installer-igor.sh tunnel     allume le tunnel et le coupe-circuit (fichier WireGuard déjà déposé)
#   sudo bash installer-igor.sh etat       dit où en est l'installation, sans rien changer
#
# Ce que ce script ne fait PAS, et ne fera jamais : effacer ou chiffrer un disque, écrire un secret, toucher au
# démarrage sécurisé ou au déverrouillage du disque, redémarrer la machine. Le fichier WireGuard, l'empreinte, le
# code d'appairage à Igor et la clé FIDO restent des gestes à vous (INSTALLER.md, DEMARRAGE.md).
#
# Au premier passage, tout ce qui est risqué est ÉTEINT (tunnel, USBGuard, cloisons, Whonix, déverrouillage) :
# chaque module s'allume ensuite d'une ligne dans /etc/nixos/igor.nix.
#
# Jamais essayé sur un vrai portable. Le script a tourné sur un banc, avec un dossier à la place de /etc/nixos.
set -euo pipefail

# Pour les essais seulement : un autre dossier que /etc/nixos, une autre source, et pas de construction.
dossier="${IGOR_DOSSIER:-/etc/nixos}"
conf_tunnel="${IGOR_FICHIER_TUNNEL:-/etc/igor/maison.conf}"
branche="${IGOR_BRANCHE:-claude/igor-pages-fenetre}"
depot="Blend0963/Igor"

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

construire() { # construire boot|switch
  if [ -n "${IGOR_SANS_CONSTRUIRE:-}" ]; then dire "(essai : pas de construction)"; return 0; fi
  NIX_CONFIG="experimental-features = nix-command flakes" nixos-rebuild "$1" --flake "$dossier#portable"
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
    applications.distrobox = true;
    habillage.enable = true;
    miseAJour.enable = false;                # « true » quand tout marche : dit quand des mises à jour existent
  };

  # Le tunnel de la maison et son coupe-circuit : « sudo bash installer-igor.sh tunnel » l'allume,
  # une fois le fichier WireGuard déposé par vous dans /etc/igor/maison.conf.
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
  dire "Ensuite, à la main (INSTALLER.md) : l'empreinte (fprintd-enroll), le fichier WireGuard dans $conf_tunnel,"
  dire "puis : sudo bash installer-igor.sh tunnel"
  dire "TANT QUE LE TUNNEL N'EST PAS ALLUMÉ, le portable sort à découvert, sans coupe-circuit."
}

tunnel() {
  [ "$(id -u)" = 0 ] || arret "lancez-moi avec sudo : sudo bash installer-igor.sh tunnel"
  [ -e "$dossier/igor.nix" ] || arret "$dossier/igor.nix n'existe pas : lancez d'abord « sudo bash installer-igor.sh »."
  [ -f "$conf_tunnel" ] || arret "le fichier du tunnel n'est pas déposé dans $conf_tunnel (INSTALLER.md, partie 3). Sans lui, allumer le coupe-circuit couperait tout le réseau."

  titre "1. Le fichier du tunnel"
  # On ne l'affiche jamais : on compte seulement les lignes attendues.
  if [ -z "${IGOR_DOSSIER:-}" ]; then
    chown root:root "$conf_tunnel"
  fi
  chmod 600 "$conf_tunnel"
  local manque=0
  verifier() { if grep -qiE "$1" "$conf_tunnel"; then dire "  présent : $2"; else dire "  MANQUE  : $2"; manque=1; fi; }
  verifier '^\s*PrivateKey\s*=' "PrivateKey (dans [Interface])"
  verifier '^\s*Address\s*=' "Address (dans [Interface])"
  verifier '^\s*DNS\s*=' "DNS (dans [Interface]) : le DNS de la maison"
  verifier '^\s*FwMark\s*=\s*51820\s*$' "FwMark = 51820 (dans [Interface]) : la marque du coupe-circuit"
  verifier '^\s*PublicKey\s*=' "PublicKey (dans [Peer])"
  verifier '^\s*AllowedIPs\s*=.*0\.0\.0\.0/0' "AllowedIPs = 0.0.0.0/0, ::/0 (dans [Peer])"
  verifier '^\s*Endpoint\s*=\s*[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:[0-9]+\s*$' "Endpoint en chiffres, avec le port (dans [Peer])"
  verifier '^\s*PersistentKeepalive\s*=' "PersistentKeepalive = 25 (dans [Peer]) : pour le cadenas de la barre"
  [ "$manque" = 0 ] || arret "complétez le fichier (sudo nano $conf_tunnel), puis relancez-moi. Je n'ai rien changé."
  dire "Le fichier a la forme attendue, et n'est lisible que de l'administrateur."

  titre "2. Allumer le tunnel"
  grep -qE '^\s*igor\.tunnel\s*=\s*\{' "$dossier/igor.nix" || arret "je ne retrouve pas le bloc « igor.tunnel = { » dans igor.nix : allumez-le à la main (enable = true)."
  sauvegarder "$dossier/igor.nix"
  # Seule la ligne « enable » du bloc igor.tunnel change.
  sed -i '/^\s*igor\.tunnel\s*=\s*{/,/^\s*};/ s/^\(\s*enable\s*=\s*\)false;/\1true;/' "$dossier/igor.nix"
  sed -n '/^\s*igor\.tunnel\s*=\s*{/,/^\s*};/p' "$dossier/igor.nix" | grep -qE '^\s*enable\s*=\s*true;' || arret "je n'ai pas réussi à allumer le tunnel dans igor.nix."
  dire "Si le fichier est faux, le portable n'aura PLUS DE RÉSEAU DU TOUT après le redémarrage : c'est le rôle du"
  dire "coupe-circuit. Le retour : au démarrage, tapotez Espace et choisissez la version d'avant."
  [ "$(demander "Construire maintenant ? (oui/non)" "oui")" = "oui" ] || { dire "igor.nix est prêt ; rien n'est construit."; return 0; }
  construire boot || arret "la construction a échoué : rien n'a changé sur le portable."

  titre "Terminé"
  dire "Redémarrez : sudo reboot"
  dire "Ce que vous devez voir : le cadenas de la barre fermé et vert, « Maison ». Puis : igor-tunnel etat"
}

case "${1:-installer}" in
  installer) poser ;;
  tunnel) tunnel ;;
  etat) etat ;;
  *) dire "Usage : sudo bash installer-igor.sh [installer|tunnel|etat]"; exit 2 ;;
esac

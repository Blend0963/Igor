#!/usr/bin/env bash
# igor-suite : tout ce qui reste à faire après l'installation, une étape à la fois.
#
#   sudo igor-suite                 passe toutes les étapes dans l'ordre ; chacune se saute, et ce qui est fait est dit
#   sudo igor-suite etat            dit où l'on en est, sans rien changer
#   sudo igor-suite motdepasse      le mot de passe du compte et celui de l'administrateur
#   sudo igor-suite disque          la phrase du disque : ajouter la nouvelle, puis retirer l'ancienne
#   sudo igor-suite empreinte       enregistrer un doigt
#   sudo igor-suite tunnel          déposer le fichier WireGuard, allumer le tunnel et son coupe-circuit
#   sudo igor-suite appairer        présenter ce portable à Igor (le tunnel doit être monté)
#   sudo igor-suite modules         USBGuard, mises à jour assistées, navigateur isolé, machine jetable, Whonix
#   sudo igor-suite cle             ouvrir le disque avec une clé FIDO2
#   sudo igor-suite micrologiciel   le BIOS et le lecteur d'empreinte (fwupd)
#
# Les secrets (mots de passe, phrases du disque, code de la clé, code d'appairage) sont demandés par les outils du
# système eux-mêmes : ce script ne les lit pas, ne les garde pas et ne les affiche pas. Du fichier WireGuard, il ne
# montre que les noms des lignes attendues.
#
# Ce qu'il ne fait pas : le démarrage sécurisé, le mot de passe du BIOS et l'ouverture du disque à la maison (Tang).
# Ces étapes passent par le BIOS ou demandent d'être à la maison (DEMARRAGE.md).
#
# Essayé sur banc (tests/test_suite.py) : la phrase du disque avec le vrai cryptsetup sur des fichiers LUKS de test,
# le reste avec de fausses commandes. JAMAIS essayé sur un vrai portable.
set -euo pipefail

dossier="${IGOR_SUITE_DOSSIER:-/etc/nixos}"
conf_tunnel="${IGOR_SUITE_TUNNEL:-/etc/igor/maison.conf}"
memoire="${IGOR_SUITE_MEMOIRE:-/var/lib/igor-suite}"
amorce="${IGOR_SUITE_AMORCE:-/proc/sys/kernel/random/boot_id}"
vconsole="${IGOR_SUITE_VCONSOLE:-/etc/vconsole.conf}"
reglages="$dossier/igor.nix"

dire() { printf '%s\n' "$*"; }
titre() { printf '\n== %s ==\n' "$*"; }
arret() { printf '\nARRÊT : %s\n' "$*" >&2; exit 1; }
demander() { # demander "question" "valeur par défaut"
  local reponse=""
  read -r -p "$1${2:+ [$2]} : " reponse || true
  printf '%s' "${reponse:-${2:-}}"
}
oui() { case "$(demander "$1 (oui/non)" "${2:-non}")" in oui|o|OUI|Oui) return 0 ;; *) return 1 ;; esac; }

compte() { sed -n 's/^[[:space:]]*utilisateur[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$reglages" | head -n 1; }

# ----- les réglages : igor.nix est toujours remis comme avant si la construction échoue -----

copie=""
garder() {
  local neuve; neuve="$(mktemp "$dossier/.igor.nix.XXXXXX")" && cp -p "$reglages" "$neuve" || { dire "Je n'ai pas pu garder une copie de igor.nix : je n'y touche pas." >&2; return 1; }
  copie="$neuve"
}
remettre() { [ -z "$copie" ] || mv -f "$copie" "$reglages"; copie=""; }
construire() {
  dire "Construction en cours : c'est parfois long. Rien ne change sur le portable si elle échoue."
  if nixos-rebuild boot --flake "$dossier#portable"; then
    rm -f "$copie"; copie=""
    dire "Construit. Ce sera en service au prochain redémarrage : sudo reboot"
    return 0
  fi
  remettre
  dire "La construction a échoué : igor.nix est revenu comme avant, rien n'a changé. Les lignes ci-dessus disent pourquoi." >&2
  return 1
}

# Le texte d'un bloc « nom = { … }; » de igor.nix.
bloc() { sed -n "/^[[:space:]]*${1//./\\.}[[:space:]]*=[[:space:]]*{/,/^[[:space:]]*};/p" "$reglages"; }
est_allume() { bloc "$1" | grep -qE "^[[:space:]]*${2//./\\.}[[:space:]]*=[[:space:]]*true;"; }
allumer() { # allumer bloc réglage : « réglage = false; » devient « true; », dans ce bloc seulement
  est_allume "$1" "$2" && return 0
  sed -i "/^[[:space:]]*${1//./\\.}[[:space:]]*=[[:space:]]*{/,/^[[:space:]]*};/ s/^\([[:space:]]*${2//./\\.}[[:space:]]*=[[:space:]]*\)false;/\1true;/" "$reglages"
  est_allume "$1" "$2" && return 0
  dire "Je ne trouve pas la ligne « $2 = false; » dans le bloc « $1 » de igor.nix : écrivez vous-même « $2 = true; »." >&2
  return 1
}

# ----- le clavier : une phrase avec un accent serait refusée au démarrage avec l'ancienne carte -----

clavier_sur() {
  grep -q '^KEYMAP=fr-latin9' "$vconsole" 2>/dev/null && return 0
  dire "ATTENTION : ce portable démarre encore avec une carte de clavier sans accents (ou une autre que la française)."
  dire "Une phrase choisie ici avec un é, un è, un ç ou un à y serait refusée. Faites d'abord : sudo bash installer-igor.sh maj"
  oui "Continuer quand même, avec des lettres sans accent seulement ?"
}

# ----- les volumes chiffrés ouverts au démarrage : « nom<TAB>partition », lus dans la configuration du portable -----

volumes() {
  local f
  for f in "$dossier/hardware-configuration.nix" "$dossier/configuration.nix"; do
    [ -r "$f" ] || continue
    sed -n 's/^[[:space:]]*boot\.initrd\.luks\.devices\."\([^"]*\)"\.device[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1\t\2/p' "$f"
  done | sort -u
}

# L'emplacement qu'ouvre la phrase tapée (rien n'est monté). cryptsetup la demande lui-même, sans l'afficher.
emplacement() {
  LC_ALL=C cryptsetup open --test-passphrase --disable-external-tokens -v "$1" </dev/tty \
    | sed -n 's/^Key slot \([0-9][0-9]*\) unlocked\.$/\1/p' | head -n 1
}

faire_disque() {
  titre "La phrase du disque"
  local liste noms=() parts=() nom part i
  liste="$(volumes)"
  if [ -z "$liste" ]; then dire "Aucun volume chiffré dans la configuration de ce portable : rien à faire."; return 0; fi
  while IFS=$'\t' read -r nom part; do noms+=("$nom"); parts+=("$part"); done <<< "$liste"
  dire "Volumes chiffrés ouverts au démarrage : ${#parts[@]}."
  if [ "${#parts[@]}" -gt 1 ]; then dire "(la racine et la mémoire d'échange, en général : la phrase doit être changée sur CHACUN)"; fi
  if [ -e "$memoire/phrase-verifiee" ]; then
    if [ "$(cat "$memoire/phrase-verifiee")" = "$(cat "$amorce")" ]; then
      dire "La nouvelle phrase est en place sur chaque volume. Redémarrez en la tapant, puis relancez : sudo igor-suite disque"
      dire "L'ancienne ne se retire qu'après ce redémarrage : c'est la preuve que la nouvelle marche avec le clavier du démarrage."
      return 0
    fi
    retirer_ancienne; return
  fi

  clavier_sur || return 0
  dire "Choisissez une phrase longue. Évitez ^ ¨ € et les caractères obtenus avec AltGr : le clavier du démarrage peut les rendre autrement."
  case "$(demander "Ajouter une nouvelle phrase (a), en vérifier une déjà ajoutée (v), ou passer (p)" "p")" in
    a|A)
      for i in "${!parts[@]}"; do
        dire ""; dire "--- ${noms[$i]} : d'abord la phrase ACTUELLE, puis la NOUVELLE deux fois ---"
        cryptsetup luksAddKey "${parts[$i]}" </dev/tty || { dire "La phrase n'a pas été ajoutée. L'ancienne marche toujours." >&2; return 1; }
      done ;;
    v|V) ;;
    *) dire "Passé."; return 0 ;;
  esac
  for i in "${!parts[@]}"; do
    dire ""; dire "--- ${noms[$i]} : tapez la NOUVELLE phrase, pour la vérifier ---"
    if [ -z "$(emplacement "${parts[$i]}")" ]; then
      dire "Elle n'ouvre pas ce volume. Relancez « sudo igor-suite disque » et choisissez « a ». L'ancienne marche toujours." >&2
      return 1
    fi
  done
  install -d -m 700 "$memoire"
  cat "$amorce" > "$memoire/phrase-verifiee" || return 1
  dire ""
  dire "La nouvelle phrase ouvre chaque volume. Redémarrez en la tapant, puis relancez : sudo igor-suite disque"
  dire "Je proposerai alors de retirer l'ancienne."
}

retirer_ancienne() {
  local i nouveau ancien neufs=() vieux=() reste=0
  dire "Le portable a redémarré depuis que la nouvelle phrase est en place."
  if ! oui "Avez-vous ouvert le disque avec la NOUVELLE phrase à ce démarrage-ci ?"; then
    dire "Je ne retire rien. Redémarrez en tapant la nouvelle phrase, puis relancez-moi."
    return 0
  fi
  # Tout est vérifié sur tous les volumes AVANT de retirer quoi que ce soit.
  for i in "${!parts[@]}"; do
    dire ""; dire "--- ${noms[$i]} : la NOUVELLE phrase (celle que vous gardez) ---"
    nouveau="$(emplacement "${parts[$i]}")" || true
    [ -n "$nouveau" ] || { dire "Elle n'ouvre pas ${noms[$i]} : je ne retire rien, nulle part." >&2; return 1; }
    dire "--- ${noms[$i]} : l'ANCIENNE phrase (celle à retirer) ---"
    ancien="$(emplacement "${parts[$i]}")" || true
    if [ "$ancien" = "$nouveau" ]; then dire "C'est la même phrase : je ne retire rien, nulle part." >&2; return 1; fi
    neufs+=("$nouveau"); vieux+=("$ancien")
    if [ -n "$ancien" ]; then reste=1; else dire "Cette phrase n'ouvre pas ${noms[$i]} : rien à y retirer."; fi
  done
  if [ "$reste" = 0 ]; then dire "Aucune ancienne phrase trouvée : rien n'est retiré."; return 0; fi
  dire ""
  dire "Retirer l'ancienne phrase est DÉFINITIF. Seule la nouvelle (et une clé FIDO2, si vous en avez inscrit une) ouvrira le disque."
  [ "$(demander "Pour confirmer, tapez RETIRER" "")" = "RETIRER" ] || { dire "Rien n'est retiré."; return 0; }
  for i in "${!parts[@]}"; do
    [ -n "${vieux[$i]}" ] || continue
    dire ""; dire "--- ${noms[$i]} : une dernière fois, la NOUVELLE phrase ---"
    # cryptsetup refuse lui-même si la phrase tapée n'ouvre pas un AUTRE emplacement que celui qu'on retire.
    cryptsetup luksKillSlot "${parts[$i]}" "${vieux[$i]}" </dev/tty || { dire "Rien n'a été retiré de ${noms[$i]}." >&2; return 1; }
    dire "L'ancienne phrase est retirée de ${noms[$i]}."
  done
  rm -f "$memoire/phrase-verifiee"
  dire "Fait. Si vous aviez sauvegardé l'en-tête du disque, l'ancienne phrase ouvre encore cette sauvegarde : détruisez-la."
}

# ----- les mots de passe -----

faire_motdepasse() {
  titre "Les mots de passe"
  local c; c="$(compte)"
  clavier_sur || return 0
  if [ -n "$c" ] && oui "Changer le mot de passe de « $c » (ouverture de session, verrouillage, sudo) ?"; then passwd "$c" || dire "Il n'a pas changé." >&2; fi
  if oui "Changer celui de l'administrateur (root), qui sert au dépannage ?"; then passwd root || dire "Il n'a pas changé." >&2; fi
}

# ----- l'empreinte -----

faire_empreinte() {
  titre "L'empreinte"
  local c; c="$(compte)"
  [ -n "$c" ] || { dire "Je ne trouve pas le nom de votre compte dans igor.nix." >&2; return 1; }
  command -v fprintd-enroll >/dev/null || { dire "Le lecteur est éteint : « empreinte = true; » dans igor.nix, puis reconstruisez."; return 0; }
  if fprintd-list "$c" 2>/dev/null | grep -q ' - #'; then dire "Un doigt est déjà enregistré pour « $c »."; oui "En enregistrer de nouveau un ?" || return 0
  else oui "Enregistrer un doigt maintenant ? Il se pose plusieurs fois sur le bouton d'allumage, sans appuyer" oui || return 0; fi
  fprintd-enroll "$c" || { dire "L'enregistrement n'a pas abouti. Une mise à jour du micrologiciel aide parfois : sudo igor-suite micrologiciel" >&2; return 1; }
  dire "Posez le doigt une fois de plus, pour vérifier."
  fprintd-verify "$c" || dire "Le doigt n'a pas été reconnu : recommencez avec « sudo igor-suite empreinte »." >&2
  dire "Il déverrouille l'écran et confirme les fenêtres d'administrateur. La connexion au démarrage et « sudo » gardent le mot de passe."
}

# ----- le tunnel -----

deposer_tunnel() {
  local c origine provisoire
  c="$(compte)"
  dire "Il faut le fichier WireGuard de ce portable, exporté du routeur de la maison. Il contient une clé : ne l'envoyez à personne."
  origine="$(demander "Où est ce fichier ? (par exemple /home/${c:-vous}/Téléchargements/portable.conf ; vide pour passer)" "")"
  [ -n "$origine" ] || { dire "Passé."; return 1; }
  [ -f "$origine" ] || { dire "Je ne trouve pas ce fichier." >&2; return 1; }
  install -d -m 700 "$(dirname "$conf_tunnel")"
  # mktemp : lisible de root seul. Toute erreur s'arrête ici, avant de parler d'effacer l'original.
  provisoire="$(mktemp "$(dirname "$conf_tunnel")/.maison.XXXXXX")" && tr -d '\r' < "$origine" > "$provisoire" || { dire "La copie a échoué." >&2; return 1; }
  # Deux lignes que les routeurs n'écrivent pas, et qui ne sont pas des secrets.
  grep -qiE '^[[:space:]]*FwMark[[:space:]]*=' "$provisoire" || sed -i '0,/^[[:space:]]*\[Interface\]/s//&\nFwMark = 51820/' "$provisoire"
  grep -qiE '^[[:space:]]*PersistentKeepalive[[:space:]]*=' "$provisoire" || sed -i '0,/^[[:space:]]*\[Peer\]/s//&\nPersistentKeepalive = 25/' "$provisoire"
  chmod 600 "$provisoire"
  mv -f "$provisoire" "$conf_tunnel" || { dire "La copie a échoué." >&2; return 1; }
  dire "Fichier déposé dans $conf_tunnel, lisible de l'administrateur seul."
  if oui "Effacer l'original ($origine) ? La clé n'a pas à traîner ailleurs"; then rm -f -- "$origine" && dire "Original effacé."; fi
}

verifier_tunnel() {
  local manque=0
  present() { if grep -qiE "$1" "$conf_tunnel"; then dire "  présent : $2"; else dire "  MANQUE  : $2"; manque=1; fi; }
  present '^[[:space:]]*PrivateKey[[:space:]]*=' "PrivateKey (dans [Interface])"
  present '^[[:space:]]*Address[[:space:]]*=' "Address (dans [Interface])"
  present '^[[:space:]]*DNS[[:space:]]*=' "DNS (dans [Interface]) : le DNS de la maison"
  present '^[[:space:]]*FwMark[[:space:]]*=[[:space:]]*51820[[:space:]]*$' "FwMark = 51820 (dans [Interface]) : la marque du coupe-circuit"
  present '^[[:space:]]*PublicKey[[:space:]]*=' "PublicKey (dans [Peer])"
  present '^[[:space:]]*AllowedIPs[[:space:]]*=.*0\.0\.0\.0/0' "AllowedIPs = 0.0.0.0/0, ::/0 (dans [Peer])"
  present '^[[:space:]]*Endpoint[[:space:]]*=[[:space:]]*[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:[0-9]+[[:space:]]*$' "Endpoint en chiffres, avec le port (dans [Peer])"
  present '^[[:space:]]*PersistentKeepalive[[:space:]]*=' "PersistentKeepalive = 25 (dans [Peer]) : pour le cadenas de la barre"
  if grep -qiE '^[[:space:]]*(Pre|Post)(Up|Down)[[:space:]]*=' "$conf_tunnel"; then
    dire "  REFUSÉ  : une ligne PreUp, PostUp, PreDown ou PostDown. Elle lancerait une commande en administrateur à chaque connexion ; un fichier exporté d'un routeur n'en a pas besoin."
    manque=1
  fi
  [ "$manque" = 0 ]
}

faire_tunnel() {
  titre "Le tunnel de la maison"
  if [ ! -f "$conf_tunnel" ]; then deposer_tunnel || return 0
  elif oui "Un fichier WireGuard est déjà déposé. Le remplacer ?"; then deposer_tunnel || return 0; fi
  if ! verifier_tunnel; then dire "Corrigez le fichier (sudo nano $conf_tunnel), puis relancez : sudo igor-suite tunnel. Le tunnel n'est pas touché." >&2; return 1; fi
  if est_allume igor.tunnel enable; then dire "Le tunnel est déjà allumé dans igor.nix. Un nouveau fichier est lu au prochain redémarrage."; return 0; fi
  dire "Une fois allumé, plus rien ne sort du portable hors du tunnel. Si le fichier est faux, il n'y aura PLUS DE RÉSEAU DU TOUT :"
  dire "le retour se fait au démarrage, en tapotant Espace et en choisissant la version d'avant."
  oui "Allumer le tunnel et son coupe-circuit ?" oui || { dire "Passé."; return 0; }
  garder || return 1
  allumer igor.tunnel enable || { remettre; return 1; }
  construire || return 1
  dire "Après le redémarrage, le cadenas de la barre doit être fermé et vert, « Maison ». Pour vérifier : igor-tunnel etat"
}

# ----- l'appairage à Igor -----

faire_appairer() {
  titre "Présenter ce portable à Igor"
  local c maison; c="$(compte)"
  maison="$(getent passwd "$c" | cut -d: -f6)" || true
  [ -n "$c" ] && [ -n "$maison" ] || { dire "Je ne trouve pas votre compte." >&2; return 1; }
  if [ -e "$maison/.config/igor/cle.pem" ]; then dire "Ce portable a déjà une clé d'appairage."; oui "Recommencer l'appairage (supprimez d'abord l'appareil sur le site) ?" || return 0; fi
  dire "Sur le site d'Igor, dans Appareils, créez un code pour ce PC : il vaut dix minutes. Le tunnel doit être monté."
  oui "Avez-vous ce code sous les yeux ?" || { dire "Passé."; return 0; }
  # Le compte, jamais root : la clé naît dans votre dossier personnel et vous appartient.
  runuser -u "$c" -- env -u XDG_CONFIG_HOME HOME="$maison" igor-bureau appairer || return 1
  systemctl --user --machine="$c@.host" restart igor-bureau 2>/dev/null || dire "Fermez puis rouvrez la session pour que le bureau se relie à Igor."
}

# ----- les modules -----

faire_modules() {
  titre "Les modules"
  local change=0
  proposer() { # proposer bloc réglage "ce que c'est"
    if est_allume "$1" "$2"; then dire "Déjà allumé : $3"; return 0; fi
    if oui "Allumer : $3 ?"; then allumer "$1" "$2" && change=1; fi
    return 0
  }
  garder || return 1
  proposer igor.bureau miseAJour.enable "l'avis de mise à jour et la commande igor-maj (rien n'est automatique)"
  dire "USBGuard accepte pour toujours ce qui est branché à son premier démarrage : débranchez tout appareil USB inutile avant de redémarrer."
  proposer igor.portable usbguard.enable "USBGuard, un appareil USB branché après le démarrage attend votre accord"
  proposer igor.portable navigateurIsole.enable "le navigateur isolé, pour la banque"
  proposer igor.portable machineJetable.enable "la machine jetable (plusieurs Go)"
  if est_allume igor.tunnel enable; then proposer igor.portable whonix.enable "Whonix, tout par Tor (images à installer ensuite : WHONIX.md)"
  else dire "Whonix demande le tunnel : allumez-le d'abord."; fi
  if [ "$change" = 0 ]; then rm -f "$copie"; copie=""; dire "Rien à construire."; return 0; fi
  construire
}

# ----- la clé FIDO2 -----

faire_cle() {
  titre "Ouvrir le disque avec une clé FIDO2"
  if command -v igor-demarrage >/dev/null; then
    igor-demarrage etat || true
    dire "La clé doit avoir un code. La phrase du disque continue de marcher : elle reste le filet."
    while oui "Brancher une clé et l'inscrire maintenant ? (faites-le deux fois si vous avez une clé de secours)"; do
      igor-demarrage cle || { dire "La clé n'a pas été inscrite." >&2; return 1; }
    done
    return 0
  fi
  if grep -qE '^[[:space:]]*igor\.portable\.demarrage' "$reglages"; then dire "Le réglage est déjà dans igor.nix : redémarrez, puis relancez : sudo igor-suite cle"; return 0; fi
  local liste nom part premier="" autres=""
  liste="$(volumes)"
  [ -n "$liste" ] || { dire "Aucun volume chiffré dans la configuration : rien à faire."; return 0; }
  while IFS=$'\t' read -r nom part; do
    [[ "$nom" =~ ^[A-Za-z0-9._-]+$ ]] || { dire "Le nom du volume a une forme que je n'écris pas dans igor.nix : voir DEMARRAGE.md." >&2; return 1; }
    cryptsetup isLuks --type luks2 "$part" || { dire "$nom n'est pas en LUKS2 : une clé FIDO2 ne peut pas s'y inscrire (DEMARRAGE.md)."; return 0; }
    if [ -z "$premier" ]; then premier="$nom"; else autres="$autres \"$nom\""; fi
  done <<< "$liste"
  oui "Préparer le démarrage pour une clé FIDO2 ?" || { dire "Passé."; return 0; }
  garder || return 1
  local fin; fin="$(grep -nE '^}[[:space:]]*$' "$reglages" | tail -n 1 | cut -d: -f1)" || true
  [ -n "$fin" ] || { remettre; dire "Je ne reconnais pas la fin de igor.nix : ajoutez le bloc à la main (DEMARRAGE.md)." >&2; return 1; }
  { head -n "$((fin - 1))" "$copie"
    printf '\n  # Le disque s'\''ouvre avec une clé FIDO2 ; sans elle, la phrase est demandée. Écrit par igor-suite.\n'
    printf '  igor.portable.demarrage = {\n    enable = true;\n    disque = "%s";\n    autresDisques = [%s ];\n    cleFido.enable = true;\n  };\n' "$premier" "$autres"
    tail -n "+$fin" "$copie"
  } > "$reglages"
  construire || return 1
  dire "Redémarrez, puis inscrivez la clé : sudo igor-suite cle"
}

# ----- le micrologiciel -----

faire_micrologiciel() {
  titre "Le micrologiciel"
  oui "Chercher les mises à jour du BIOS et du lecteur d'empreinte ? (portable sur le secteur)" || { dire "Passé."; return 0; }
  fwupdmgr refresh || true
  fwupdmgr update || dire "Rien d'installé, ou une mise à jour a échoué : voir ci-dessus."
}

# ----- où l'on en est -----

faire_etat() {
  titre "Où en est le portable"
  local c nom part; c="$(compte)"
  dit() { if "${@:2}"; then dire "  fait      $1"; else dire "  à faire   $1"; fi; }
  dit "le clavier français complet au démarrage" grep -q '^KEYMAP=fr-latin9' "$vconsole"
  while IFS=$'\t' read -r nom part; do
    [ -n "$nom" ] || continue
    dire "  disque    $nom : $(cryptsetup luksDump "$part" 2>/dev/null | grep -cE '^  [0-9]+: luks2|^Key Slot [0-9]+: ENABLED' || true) façon(s) de l'ouvrir"
  done <<< "$(volumes)"
  [ ! -e "$memoire/phrase-verifiee" ] || dire "  à faire   retirer l'ancienne phrase du disque (sudo igor-suite disque)"
  doigt() { fprintd-list "$c" 2>/dev/null | grep -q ' - #'; }
  dit "l'empreinte" doigt
  dit "le fichier du tunnel" test -f "$conf_tunnel"
  dit "le tunnel et son coupe-circuit" est_allume igor.tunnel enable
  appaire() { [ -e "$(getent passwd "$c" | cut -d: -f6)/.config/igor/cle.pem" ]; }
  dit "l'appairage à Igor" appaire
  dit "l'avis de mise à jour" est_allume igor.bureau miseAJour.enable
  dit "USBGuard" est_allume igor.portable usbguard.enable
  dit "le navigateur isolé" est_allume igor.portable navigateurIsole.enable
  dit "la machine jetable" est_allume igor.portable machineJetable.enable
  dit "Whonix" est_allume igor.portable whonix.enable
  dit "la clé FIDO2 au démarrage" est_allume igor.portable.demarrage cleFido.enable
}

reste_a_la_main() {
  titre "Ce qui reste à la main"
  dire "- Dans le BIOS (F2 à l'allumage) : un mot de passe, et la limite de charge de la batterie."
  dire "- Le démarrage sécurisé, puis l'ouverture du disque à la maison (Tang) : DEMARRAGE.md. À faire une fois chez vous."
  dire "Pour reprendre où vous en êtes : sudo igor-suite"
}

trap 'remettre' EXIT
etape="${1:-tout}"
case "$etape" in
  tout|etat|motdepasse|disque|empreinte|tunnel|appairer|modules|cle|micrologiciel) ;;
  *) dire "Usage : sudo igor-suite [etat|motdepasse|disque|empreinte|tunnel|appairer|modules|cle|micrologiciel]"; exit 2 ;;
esac
[ $# -le 1 ] || arret "une seule étape à la fois."
[ "$(id -u)" = 0 ] || arret "lancez-moi avec sudo : sudo igor-suite"
[ -f "$reglages" ] || arret "$reglages n'existe pas : posez d'abord Igor avec installer-igor.sh."
if [ "$etape" = tout ]; then
  faire_etat
  # Une étape qui échoue n'empêche pas les suivantes : elle a dit pourquoi, et n'a rien laissé à moitié.
  for e in motdepasse disque empreinte tunnel appairer modules cle micrologiciel; do "faire_$e" || dire "(étape « $e » non terminée ; pour y revenir : sudo igor-suite $e)"; done
  reste_a_la_main
else
  "faire_$etape"
fi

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
#   sudo igor-suite applis          Flatpak, Bazaar (le magasin), Flathub (la source des logiciels), Flatseal
#   sudo igor-suite modules         l'avis de mise à jour, USBGuard
#   sudo igor-suite vm              le navigateur isolé, la machine jetable, Whonix (tout par Tor) et ses images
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
profils="${IGOR_SUITE_PROFILS:-/nix/var/nix/profiles}"
images_whonix="${IGOR_SUITE_IMAGES:-/var/lib/igor/whonix}"
script_whonix="${IGOR_SUITE_WHONIX:-$(dirname "$0")/igor-suite-whonix.sh}"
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
  local ici; ici="$(mktemp -d)"   # « build » pose un lien « result » dans le dossier courant
  if ! (cd "$ici" && nixos-rebuild build --flake "$dossier#portable"); then
    rm -rf "$ici"; remettre
    dire "La construction a échoué : igor.nix est revenu comme avant, rien n'a changé. Les lignes ci-dessus disent pourquoi." >&2
    return 1
  fi
  rm -rf "$ici"
  # À partir d'ici la version existe : igor.nix reste accordé à elle, même si son inscription au démarrage échoue.
  rm -f "$copie"; copie=""
  inscrire
}
# Le témoin « a-inscrire » reste tant que la version construite n'est pas au menu de démarrage : sans lui, l'étape
# relancée dirait « déjà allumé », alors que le portable redémarrerait sur l'ancienne version, sans le tunnel par exemple.
inscrire() {
  mkdir -p "$memoire" && : > "$memoire/a-inscrire" || dire "Je n'ai pas pu noter que l'inscription est en cours (disque plein ?)." >&2
  if ! nixos-rebuild boot --flake "$dossier#portable"; then
    dire "La version est construite, mais son inscription au menu de démarrage a échoué (la partition /boot est peut-être pleine)." >&2
    dire "igor.nix garde le changement. NE REDÉMARREZ PAS avant d'avoir réglé ce que disent les lignes ci-dessus, puis relancez : sudo igor-suite" >&2
    return 1
  fi
  rm -f "$memoire/a-inscrire"
  dire "Construit. Ce sera en service au prochain redémarrage : sudo reboot"
}

# Le texte d'un bloc « nom = { … }; » de igor.nix.
bloc() { sed -n "/^[[:space:]]*${1//./\\.}[[:space:]]*=[[:space:]]*{/,/^[[:space:]]*};/p" "$reglages"; }
est_allume() { bloc "$1" | grep -qE "^[[:space:]]*${2//./\\.}[[:space:]]*=[[:space:]]*true;"; }
allumer() { # allumer bloc réglage : « réglage = false; » devient « true; », dans ce bloc seulement
  est_allume "$1" "$2" && return 0
  # Un igor.nix écrit avant que ce réglage n'existe : la ligne s'ajoute en tête du bloc. Seulement s'il n'est écrit
  # nulle part et si le bloc est simple (sans bloc dedans) : sinon, une définition en double ferait échouer la construction.
  if [ "$(bloc "$1" | grep -c '{')" = 1 ] && bloc "$1" | head -n 1 | grep -qE '\{[[:space:]]*(#.*)?$' && ! grep -v '^[[:space:]]*#' "$reglages" | grep -qE "${2//./\\.}|${2%%.*}[[:space:]]*=[[:space:]]*\{"; then
    sed -i "/^[[:space:]]*${1//./\\.}[[:space:]]*=[[:space:]]*{/a\\    $2 = true;" "$reglages"
  fi
  sed -i "/^[[:space:]]*${1//./\\.}[[:space:]]*=[[:space:]]*{/,/^[[:space:]]*};/ s/^\([[:space:]]*${2//./\\.}[[:space:]]*=[[:space:]]*\)false;/\1true;/" "$reglages"
  est_allume "$1" "$2" && return 0
  dire "Je ne trouve pas la ligne « $2 = false; » dans le bloc « $1 » de igor.nix : écrivez vous-même « $2 = true; »." >&2
  return 1
}

# ----- le clavier : une phrase avec un accent serait refusée au démarrage avec l'ancienne carte -----

clavier_sur() {
  # Les deux : la carte en service, et celle qu'écrirait la prochaine construction.
  if grep -q '^KEYMAP=fr-latin9' "$vconsole" 2>/dev/null && ! grep -qE '^[[:space:]]*console\.keyMap[[:space:]]*=.*"fr"' "$reglages"; then return 0; fi
  dire "ATTENTION : ce portable démarre encore avec une carte de clavier sans accents (ou une autre que la française)."
  dire "Une phrase choisie ici avec un é, un è, un ç ou un à y serait refusée. Faites d'abord : sudo bash installer-igor.sh maj"
  oui "Continuer quand même, avec des lettres sans accent seulement ?"
}

# ----- les volumes chiffrés ouverts au démarrage : « nom<TAB>partition », lus dans la configuration du portable -----

volumes() {
  local f
  for f in "$dossier/hardware-configuration.nix" "$dossier/configuration.nix"; do
    [ -r "$f" ] || continue
    sed -n 's/^[[:space:]]*boot\.initrd\.luks\.devices\."\{0,1\}\([^".]*\)"\{0,1\}\.device[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1\t\2/p' "$f"
  done | sort -u
}

chiffres() { lsblk -rno FSTYPE 2>/dev/null | grep -c '^crypto_LUKS$' || true; }
facons() { cryptsetup luksDump "$1" 2>/dev/null | grep -cE '^  [0-9]+: luks2|^Key Slot [0-9]+: ENABLED' || true; }
# Les versions du système gardées au menu de démarrage dont le clavier n'a pas les accents.
versions_sans_accents() {
  local v n=0
  for v in "$profils"/system-*-link; do
    [ -e "$v/etc/vconsole.conf" ] || continue
    grep -q '^KEYMAP=fr-latin9' "$v/etc/vconsole.conf" || n=$((n + 1))
  done
  printf '%s' "$n"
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
  if [ -z "$liste" ]; then
    if [ "$(chiffres)" -gt 0 ]; then dire "Ce portable a un volume chiffré, mais sa configuration l'écrit d'une façon que je ne lis pas : je n'y touche pas." >&2; return 1; fi
    dire "Aucun volume chiffré dans la configuration de ce portable : rien à faire."; return 0
  fi
  while IFS=$'\t' read -r nom part; do noms+=("$nom"); parts+=("$part"); done <<< "$liste"
  dire "Volumes chiffrés ouverts au démarrage : ${#parts[@]}."
  if [ "${#parts[@]}" -gt 1 ]; then dire "(la racine et la mémoire d'échange, en général : la phrase doit être changée sur CHACUN)"; fi
  if [ "$(chiffres)" -gt "${#parts[@]}" ]; then dire "ATTENTION : il y a plus de partitions chiffrées branchées que cela (un disque externe, ou un volume que je ne lis pas) : je ne m'occupe que des volumes ci-dessus."; fi
  if [ -s "$memoire/phrase-verifiee" ]; then
    if [ "$(cat "$memoire/phrase-verifiee")" = "$(cat "$amorce")" ]; then
      dire "La nouvelle phrase est en place sur chaque volume. Redémarrez en la tapant, puis relancez : sudo igor-suite disque"
      dire "L'ancienne ne se retire qu'après ce redémarrage : c'est la preuve que la nouvelle marche avec le clavier du démarrage."
      return 0
    fi
    retirer_ancienne; return
  fi

  clavier_sur || return 0
  dire "Choisissez une phrase longue. Évitez ^ ¨ € et les caractères obtenus avec AltGr : le clavier du démarrage peut les rendre autrement."
  dire "Le plus sûr est une phrase SANS accent : les versions du système d'avant la correction du clavier, votre secours, ne savent pas les écrire."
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
  install -d -m 700 "$memoire" && cat "$amorce" > "$memoire/.neuf" && [ -s "$memoire/.neuf" ] && mv -f "$memoire/.neuf" "$memoire/phrase-verifiee" \
    || { dire "Je n'ai pas pu noter que c'est vérifié (disque plein ?). Les deux phrases marchent ; relancez-moi." >&2; return 1; }
  dire ""
  dire "La nouvelle phrase ouvre chaque volume. Redémarrez en la tapant, puis relancez : sudo igor-suite disque"
  dire "Je proposerai alors de retirer l'ancienne."
}

retirer_ancienne() {
  local i nouveau ancien vieux=() trouvees=0 sens="" ce_sens n
  dire "Le portable a redémarré depuis que la nouvelle phrase est en place."
  if ! oui "Avez-vous ouvert le disque avec la NOUVELLE phrase à ce démarrage-ci ?"; then
    dire "Je ne retire rien : l'ancienne marche toujours."
    if oui "La nouvelle a-t-elle été refusée, et voulez-vous en choisir une autre ?"; then
      rm -f "$memoire/phrase-verifiee"
      dire "D'accord. (Celle qui a été refusée reste inscrite, sans gêner.) Relancez : sudo igor-suite disque"
    fi
    return 0
  fi
  # Tout est vérifié sur tous les volumes AVANT de retirer quoi que ce soit.
  for i in "${!parts[@]}"; do
    dire ""; dire "--- ${noms[$i]} : la NOUVELLE phrase (celle que vous gardez) ---"
    nouveau="$(emplacement "${parts[$i]}")" || true
    if [ -z "$nouveau" ]; then
      rm -f "$memoire/phrase-verifiee"
      dire "Elle n'ouvre pas ${noms[$i]} : je ne retire rien, nulle part. Relancez-moi pour l'y ajouter." >&2; return 1
    fi
    while :; do
      dire "--- ${noms[$i]} : l'ANCIENNE phrase (celle à retirer) ---"
      ancien="$(emplacement "${parts[$i]}")" || true
      [ -z "$ancien" ] || break
      dire "Cette phrase n'ouvre pas ${noms[$i]}."
      oui "Réessayer ? (non : il n'y a rien à retirer de ce volume)" oui || break
    done
    if [ "$ancien" = "$nouveau" ]; then dire "C'est la même phrase : je ne retire rien, nulle part." >&2; return 1; fi
    if [ -n "$ancien" ]; then
      trouvees=$((trouvees + 1))
      if [ "$nouveau" -gt "$ancien" ]; then ce_sens=apres; else ce_sens=avant; fi
      if [ -n "$sens" ] && [ "$sens" != "$ce_sens" ]; then
        dire "Sur ce volume, les deux phrases sont inscrites dans l'ordre inverse du précédent : vous les avez peut-être interverties."
        oui "Êtes-vous certain de l'ordre ?" || { dire "Je ne retire rien, nulle part."; return 1; }
      fi
      sens="$ce_sens"
    fi
    vieux+=("$ancien")
  done
  if [ "$trouvees" = 0 ]; then rm -f "$memoire/phrase-verifiee"; dire "Aucune ancienne phrase trouvée : rien n'est retiré."; return 0; fi
  dire ""
  n="$(versions_sans_accents)"
  if [ "$n" -gt 0 ]; then
    dire "ATTENTION : $n version(s) du système gardée(s) au menu de démarrage ont l'ancien clavier, sans accents. Si votre nouvelle"
    dire "phrase a un accent, vous ne pourrez plus l'y taper : ces versions ne pourront plus vous servir de secours."
  fi
  dire "Retirer l'ancienne phrase est DÉFINITIF. Seule la nouvelle (et une clé FIDO2, si vous en avez inscrit une) ouvrira le disque."
  [ "$(demander "Pour confirmer, tapez RETIRER" "")" = "RETIRER" ] || { dire "Rien n'est retiré."; return 0; }
  for i in "${!parts[@]}"; do
    [ -n "${vieux[$i]}" ] || continue
    dire ""; dire "--- ${noms[$i]} : une dernière fois, la NOUVELLE phrase ---"
    # cryptsetup refuse lui-même si la phrase tapée n'ouvre pas un AUTRE emplacement que celui qu'on retire.
    cryptsetup luksKillSlot "${parts[$i]}" "${vieux[$i]}" </dev/tty || { dire "Rien n'a été retiré de ${noms[$i]}." >&2; return 1; }
    dire "Retirée de ${noms[$i]}."
  done
  rm -f "$memoire/phrase-verifiee"
  dire ""
  for i in "${!parts[@]}"; do
    dire "${noms[$i]} : $(facons "${parts[$i]}") façon(s) de l'ouvrir$([ -n "${vieux[$i]}" ] || printf ' (rien n%sy a été retiré)' "'")."
  done
  dire "Si vous aviez sauvegardé l'en-tête du disque, l'ancienne phrase ouvre encore cette sauvegarde : détruisez-la."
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
  local c origine provisoire ici
  c="$(compte)"; ici="$(dirname "$conf_tunnel")"
  dire "Il faut le fichier WireGuard de ce portable, exporté du routeur de la maison. Il contient une clé : ne l'envoyez à personne."
  origine="$(demander "Où est ce fichier ? (par exemple /home/${c:-vous}/Téléchargements/portable.conf ; vide pour passer)" "")"
  [ -n "$origine" ] || { dire "Passé."; return 2; }
  [ -f "$origine" ] || { dire "Je ne trouve pas ce fichier." >&2; return 1; }
  if [ "$origine" -ef "$conf_tunnel" ]; then dire "C'est le fichier déjà en place : je le garde tel quel."; return 0; fi
  # Ce dossier porte aussi la configuration du bureau et du verrouillage, que votre session doit pouvoir lire : 755.
  # Seul le fichier du tunnel est fermé (600).
  [ -d "$ici" ] || install -d -m 755 "$ici" || return 1
  # mktemp : lisible de root seul. Le fichier est contrôlé AVANT de remplacer quoi que ce soit.
  provisoire="$(mktemp "$ici/.maison.XXXXXX")" && tr -d '\r' < "$origine" > "$provisoire" || { dire "La copie a échoué." >&2; return 1; }
  # Deux lignes que les routeurs n'écrivent pas, et qui ne sont pas des secrets.
  grep -qaiE '^[[:space:]]*FwMark[[:space:]]*=' "$provisoire" || sed -i '0,/^[[:space:]]*\[Interface\]/s//&\nFwMark = 51820/' "$provisoire"
  grep -qaiE '^[[:space:]]*PersistentKeepalive[[:space:]]*=' "$provisoire" || sed -i '0,/^[[:space:]]*\[Peer\]/s//&\nPersistentKeepalive = 25/' "$provisoire"
  chmod 600 "$provisoire"
  if ! verifier_tunnel "$provisoire"; then
    rm -f "$provisoire"
    dire "Ce fichier ne convient pas : je ne l'ai pas déposé, et rien n'a changé. Corrigez-le, puis relancez : sudo igor-suite tunnel" >&2
    return 1
  fi
  if [ -f "$conf_tunnel" ]; then cp -p "$conf_tunnel" "$conf_tunnel.avant" && chmod 600 "$conf_tunnel.avant" || { rm -f "$provisoire"; return 1; }; dire "L'ancien fichier est gardé : $conf_tunnel.avant (il contient l'ancienne clé : effacez-le quand le nouveau tunnel marche, sudo rm $conf_tunnel.avant)"; fi
  mv -f "$provisoire" "$conf_tunnel" || { dire "La copie a échoué." >&2; return 1; }
  dire "Fichier déposé dans $conf_tunnel, lisible de l'administrateur seul."
  if oui "Effacer l'original ($origine) ? La clé n'a pas à traîner ailleurs"; then
    # Sous votre compte, pas en root : un chemin de votre dossier ne doit rien pouvoir effacer d'autre.
    if runuser -u "$c" -- rm -f -- "$origine"; then dire "Original effacé."; else dire "Je n'ai pas pu l'effacer : faites-le vous-même." >&2; fi
  fi
}

verifier_tunnel() { # verifier_tunnel fichier : ne montre que des noms de lignes, jamais une valeur
  local f="$1" manque=0 cle
  if [ "$(tr -d '\11\12\40-\176\200-\377' < "$f" | wc -c)" != 0 ]; then dire "  REFUSÉ  : le fichier contient des caractères invisibles."; return 1; fi
  present() { if grep -qaiE "$1" "$f"; then dire "  présent : $2"; else dire "  MANQUE  : $2"; manque=1; fi; }
  present '^[[:space:]]*PrivateKey[[:space:]]*=' "PrivateKey (dans [Interface])"
  present '^[[:space:]]*Address[[:space:]]*=' "Address (dans [Interface])"
  present '^[[:space:]]*DNS[[:space:]]*=' "DNS (dans [Interface]) : le DNS de la maison"
  present '^[[:space:]]*FwMark[[:space:]]*=[[:space:]]*51820[[:space:]]*$' "FwMark = 51820 (dans [Interface]) : la marque du coupe-circuit"
  present '^[[:space:]]*PublicKey[[:space:]]*=' "PublicKey (dans [Peer])"
  present '^[[:space:]]*AllowedIPs[[:space:]]*=.*0\.0\.0\.0/0' "AllowedIPs = 0.0.0.0/0, ::/0 (dans [Peer])"
  present '^[[:space:]]*Endpoint[[:space:]]*=[[:space:]]*[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:[0-9]+[[:space:]]*$' "Endpoint en chiffres, avec le port (dans [Peer])"
  present '^[[:space:]]*PersistentKeepalive[[:space:]]*=' "PersistentKeepalive = 25 (dans [Peer]) : pour le cadenas de la barre"
  # Seules les lignes connues passent : « PostUp » et ses pareilles lanceraient une commande en administrateur.
  while IFS= read -r cle; do
    [ -n "$cle" ] || continue
    dire "  REFUSÉ  : une ligne « $cle », que ce fichier ne doit pas contenir (PostUp et ses pareilles lancent des commandes en administrateur)."
    manque=1
  done < <(sed -e 's/#.*//' -e '/^[[:space:]]*$/d' -e '/^[[:space:]]*\[\(Interface\|Peer\)\][[:space:]]*$/Id' "$f" \
    | grep -aviE '^[[:space:]]*(PrivateKey|Address|DNS|MTU|ListenPort|FwMark|PublicKey|PresharedKey|AllowedIPs|Endpoint|PersistentKeepalive)[[:space:]]*=' \
    | sed -e 's/^[[:space:]]*\([A-Za-z]\{1,20\}\)[[:space:]]*=.*/\1/;t' -e 's/.*/(illisible)/' | sort -u)
  [ "$manque" = 0 ]
}

faire_tunnel() {
  titre "Le tunnel de la maison"
  if [ ! -f "$conf_tunnel" ]; then deposer_tunnel || { [ $? = 2 ]; return; }
  elif oui "Un fichier WireGuard est déjà déposé. Le remplacer ?"; then deposer_tunnel || { [ $? = 2 ]; return; }; fi
  if ! verifier_tunnel "$conf_tunnel"; then dire "Corrigez le fichier (sudo nano $conf_tunnel), puis relancez : sudo igor-suite tunnel. Je n'ai rien changé." >&2; return 1; fi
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

# ----- les logiciels : Flatpak, son magasin Bazaar, sa source Flathub -----

flathub_la() { flatpak remotes --system --columns=name 2>/dev/null | grep -qx flathub; }
faire_applis() {
  titre "Les logiciels (Flatpak et Bazaar)"
  if ! command -v flatpak >/dev/null; then
    if est_allume igor.bureau applications.flatpak; then dire "Flatpak est prêt : redémarrez, puis relancez : sudo igor-suite applis"; return 0; fi
    dire "Bazaar est un magasin de logiciels : on cherche, on clique, c'est installé. Ses logiciels viennent de Flathub."
    oui "Installer Flatpak et Bazaar ?" oui || { dire "Passé."; return 0; }
    garder || return 1
    allumer igor.bureau applications.flatpak || { remettre; return 1; }
    construire || return 1
    dire "Redémarrez, puis relancez : sudo igor-suite applis (il ajoutera Flathub)."
    return 0
  fi
  if flathub_la; then dire "Flathub est déjà ajouté."
  else
    oui "Ajouter Flathub, la source des logiciels de Bazaar ?" oui || { dire "Passé : sans elle, Bazaar est vide."; return 0; }
    flatpak remote-add --system --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo && flathub_la || { dire "Flathub n'a pas pu être ajouté (réseau ?)." >&2; return 1; }
    dire "Flathub est ajouté."
  fi
  if flatpak info --system com.github.tchx84.Flatseal >/dev/null 2>&1; then dire "Flatseal est déjà installé."
  elif oui "Installer Flatseal, qui montre et réduit ce que chaque logiciel peut voir ?" oui; then
    flatpak install --system --assumeyes flathub com.github.tchx84.Flatseal || { dire "Flatseal n'a pas pu être installé." >&2; return 1; }
  fi
  dire "Ouvrez Bazaar par le lanceur (touche Super). Un logiciel marqué « vérifié » est publié par son auteur."
  dire "Si un logiciel installé n'apparaît pas dans le lanceur, fermez et rouvrez la session."
}

# ----- les modules -----

change=0
proposer() { # proposer bloc réglage "ce que c'est"
  if est_allume "$1" "$2"; then dire "Déjà allumé : $3"; return 0; fi
  if oui "Allumer : $3 ?"; then allumer "$1" "$2" && change=1; fi
  return 0
}
appliquer() {
  if [ "$change" = 0 ]; then rm -f "$copie"; copie=""; dire "Rien à construire."; return 0; fi
  construire
}

faire_modules() {
  titre "Les modules"
  change=0
  garder || return 1
  proposer igor.bureau miseAJour.enable "l'avis de mise à jour et la commande igor-maj (rien n'est automatique)"
  dire "USBGuard accepte pour toujours ce qui est branché à son premier démarrage : débranchez tout appareil USB inutile avant de redémarrer."
  proposer igor.portable usbguard.enable "USBGuard, un appareil USB branché après le démarrage attend votre accord"
  appliquer
}

# ----- les cloisons et les machines virtuelles -----

images_la() { [ -e "$images_whonix/passerelle.qcow2" ] && [ -e "$images_whonix/poste.qcow2" ]; }
faire_vm() {
  titre "Les cloisons et les machines virtuelles"
  [ -e /dev/kvm ] || dire "ATTENTION : la virtualisation est éteinte (/dev/kvm manque). Allumez « SVM » dans le BIOS, sinon les machines seront très lentes ou ne démarreront pas."
  change=0
  garder || return 1
  proposer igor.portable navigateurIsole.enable "le navigateur isolé, pour la banque (igor-navigateur-banque)"
  if est_allume igor.portable navigateurIsole.enable; then proposer igor.portable navigateurIsole.pressePapiers "le copier-coller avec le navigateur isolé (Super + Maj + C : texte seulement, dans un sens à la fois)"; fi
  proposer igor.portable machineJetable.enable "la machine jetable, pour ouvrir un fichier ou un lien douteux (igor-jetable ; environ 1,2 Go)"
  proposer igor.portable machines.enable "les machines que l'on garde, avec le système de votre choix (GNOME Boxes ; environ 1,5 Go)"
  if est_allume igor.tunnel enable; then proposer igor.portable whonix.enable "Whonix, un navigateur jetable où tout passe par Tor (compter 8 Go de mémoire libre)"
  else dire "Whonix ne sort que par le tunnel de la maison : allumez-le d'abord (sudo igor-suite tunnel), puis revenez ici."; fi
  appliquer || return 1

  est_allume igor.portable whonix.enable || return 0
  if ! command -v igor-whonix-installer >/dev/null; then dire "Whonix est prêt à démarrer : redémarrez, puis relancez : sudo igor-suite vm (il rangera les images)."; return 0; fi
  if images_la; then dire "Les images de Whonix sont en place."
  else
    oui "Vérifier et installer maintenant les images de Whonix que vous avez téléchargées ?" || { dire "Passé. Pour y revenir : sudo igor-suite vm"; return 0; }
    bash "$script_whonix" || return 1
    images_la || return 0
  fi
  dire "La première fois : « igor-whonix demarrer », « igor-whonix ecran » (mettez la passerelle à jour), puis « igor-whonix modele » (mettez le poste à jour)."
  dire "Ensuite, tous les jours : « Navigateur Tor jetable » dans le lanceur. Fermer sa fenêtre détruit tout."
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
  [ ! -e "$memoire/a-inscrire" ] || dire "  À FAIRE   inscrire la dernière version au menu de démarrage : ce qui est « fait » ci-dessous n'est pas encore en service (sudo igor-suite)"
  while IFS=$'\t' read -r nom part; do
    [ -n "$nom" ] || continue
    dire "  disque    $nom : $(facons "$part") façon(s) de l'ouvrir"
  done <<< "$(volumes)"
  [ ! -e "$memoire/phrase-verifiee" ] || dire "  à faire   retirer l'ancienne phrase du disque (sudo igor-suite disque)"
  doigt() { fprintd-list "$c" 2>/dev/null | grep -q ' - #'; }
  dit "l'empreinte" doigt
  dit "le fichier du tunnel" test -f "$conf_tunnel"
  dit "le tunnel et son coupe-circuit" est_allume igor.tunnel enable
  appaire() { [ -e "$(getent passwd "$c" | cut -d: -f6)/.config/igor/cle.pem" ]; }
  dit "l'appairage à Igor" appaire
  dit "Flatpak et Bazaar" est_allume igor.bureau applications.flatpak
  dit "Flathub" flathub_la
  dit "l'avis de mise à jour" est_allume igor.bureau miseAJour.enable
  dit "USBGuard" est_allume igor.portable usbguard.enable
  dit "le navigateur isolé" est_allume igor.portable navigateurIsole.enable
  dit "la machine jetable" est_allume igor.portable machineJetable.enable
  dit "les machines que l'on garde" est_allume igor.portable machines.enable
  dit "Whonix" est_allume igor.portable whonix.enable
  if est_allume igor.portable whonix.enable; then dit "les images de Whonix" images_la; fi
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
  tout|etat|motdepasse|disque|empreinte|tunnel|appairer|applis|modules|vm|cle|micrologiciel) ;;
  *) dire "Usage : sudo igor-suite [etat|motdepasse|disque|empreinte|tunnel|appairer|applis|modules|vm|cle|micrologiciel]"; exit 2 ;;
esac
[ $# -le 1 ] || arret "une seule étape à la fois."
[ "$(id -u)" = 0 ] || arret "lancez-moi avec sudo : sudo igor-suite"
[ -f "$reglages" ] || arret "$reglages n'existe pas : posez d'abord Igor avec installer-igor.sh."
if [ -e "$memoire/a-inscrire" ] && [ "$etape" != etat ]; then
  dire "La dernière version construite n'a pas pu être inscrite au menu de démarrage : je recommence d'abord cela."
  inscrire || exit 1
fi
if [ "$etape" = tout ]; then
  faire_etat
  # Une étape qui échoue n'empêche pas les suivantes : elle a dit pourquoi, et n'a rien laissé à moitié.
  for e in motdepasse disque empreinte tunnel appairer applis modules vm cle micrologiciel; do "faire_$e" || dire "(étape « $e » non terminée ; pour y revenir : sudo igor-suite $e)"; done
  reste_a_la_main
else
  "faire_$etape"
fi

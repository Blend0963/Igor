#!/usr/bin/env bash
# Essai du déverrouillage du disque au démarrage (demarrage.nix). Deux parties.
#
# 1. LES RÉGLAGES PRODUITS (sans droits particuliers) : la configuration d'exemple est évaluée sans le module,
#    module éteint, puis avec chaque voie seule et les deux ensemble ; on regarde crypttab, les services de
#    l'initrd, son réseau (câble seulement, rien qui survive), l'absence de Wi-Fi et de secret dans l'initrd,
#    le démarrage sécurisé (lanzaboote), les refus.
# 2. POUR DE VRAI, AUTANT QU'ON PEUT SANS MATÉRIEL (en root) : le véritable initrd est construit et déballé ;
#    un serveur Tang et une puce simulée (swtpm) tournent dans un réseau isolé ; un fichier LUKS de test y est
#    inscrit PAR LA COMMANDE DU MODULE (« igor-demarrage maison ») ; puis, ENFERMÉ DANS L'INITRD DÉBALLÉ (chroot :
#    seuls ses programmes existent), on rejoue des « démarrages » (la puce simulée est relancée, ses registres
#    repartent de zéro) : Clevis retrouve la clé tant que le registre 15 est vierge, plus après le service qui
#    ferme la porte, ni si le registre 7 change, ni si Tang se tait, ni avec une autre puce.
#
# À lancer depuis bureau/ :   bash nixos/essai-demarrage.sh        (partie 1 seule sans root)
#                             sudo bash nixos/essai-demarrage.sh   (les deux)
#
# CE QUE CET ESSAI NE DIT PAS : il ne démarre aucune machine. Le noyau d'ici n'a pas le « device-mapper » : le
# volume n'est jamais réellement ouvert (on s'arrête à la clé retrouvée et vérifiée). Ne sont donc essayés ni
# l'ordre des services dans un vrai initrd (en particulier : que la porte se ferme bien avant la demande de clé
# ou de mot de passe), ni systemd-cryptsetup trouvant le volume déjà ouvert, ni le réseau de l'initrd (pilote,
# DHCP, coupure, retrait des adresses), ni une vraie puce, ni une clé FIDO2, ni le démarrage sécurisé lui-même
# (lanzaboote est évalué, pas construit ; les variables EFI sont de faux fichiers).
set -euo pipefail
cd "$(dirname "$0")/.."

rate=0
ok() { printf '  ok   %s\n' "$1"; }
ko() { printf '  RATÉ %s\n' "$1"; rate=1; }

tmp="$(mktemp -d)"
nettoyer() { rm -rf "$tmp"; }
trap nettoyer EXIT

# $1 : des modules Nix en plus de l'exemple ; $2 : une expression sur « c » (la configuration) et « s » (le système).
evaluer() {
  nix eval --json --impure --expr "
    let
      f = builtins.getFlake \"path:$PWD\";
      lib = f.inputs.nixpkgs.lib;
      s = f.nixosConfigurations.exemple.extendModules { modules = [ $1 ]; };
      c = s.config;
    in $2"
}
disque='{ boot.initrd.luks.devices.coffre.device = "/dev/disk/by-uuid/00000000-0000-0000-0000-000000000000"; }'
base='igor.portable.demarrage.enable = true; igor.portable.demarrage.disque = "coffre";'
maison='igor.portable.demarrage.maison.enable = true; igor.portable.demarrage.maison.adresse = "http://192.168.1.10:7500";'
fido='igor.portable.demarrage.cleFido.enable = true;'
securise='igor.portable.demarrage.demarrageSecurise.enable = true;'

# Ce que l'on relève d'une configuration.
releve='{
  crypttab = c.boot.initrd.luks.devices.coffre.crypttabExtraOpts;
  fichierCle = c.boot.initrd.luks.devices.coffre.keyFile;
  services = builtins.filter (lib.hasPrefix "igor-") (builtins.attrNames c.boot.initrd.systemd.services);
  unite = (c.boot.initrd.systemd.units."igor-demarrage-maison-coffre.service" or { text = ""; }).text;
  fermeture = (c.boot.initrd.systemd.units."igor-demarrage-fermer.service" or { text = ""; }).text;
  lanzaboote = c.boot.lanzaboote.enable;
  editeurLanzaboote = c.boot.lanzaboote.settings.editor;
  systemdBoot = c.boot.loader.systemd-boot.enable;
  reseauInitrd = c.boot.initrd.systemd.network.enable;
  reseaux = lib.mapAttrs (_: u: u.text) (lib.filterAttrs (n: _: lib.hasSuffix ".network" n) c.boot.initrd.systemd.network.units);
  resolution = c.boot.initrd.services.resolved.enable;
  retrait = c.boot.initrd.network.flushBeforeStage2;
  secrets = builtins.attrNames c.boot.initrd.secrets;
  fichiersClevis = builtins.attrNames c.boot.initrd.clevis.devices;
  clevis = c.boot.initrd.clevis.enable;
  pilotes = c.boot.initrd.availableKernelModules ++ c.boot.initrd.kernelModules;
  chemins = map (p: toString (p.source or p)) c.boot.initrd.systemd.storePaths ++ builtins.attrNames c.boot.initrd.systemd.extraBin;
  editeur = c.boot.loader.systemd-boot.editor;
  secours = c.boot.initrd.systemd.emergencyAccess;
  commande = builtins.any (p: (p.name or "") == "igor-demarrage") c.environment.systemPackages;
  reseauSysteme = c.systemd.network.enable;
  refus = map (a: a.message) (builtins.filter (a: !a.assertion) c.assertions);
}'

# $1 : le relevé (JSON) ; $2 : une expression Python sur « r » ; $3 : ce que l'on vérifie.
verifier() {
  if python3 -c 'import json,sys; r=json.loads(sys.argv[1]); sys.exit(0 if eval(sys.argv[2]) else 1)' "$1" "$2"; then ok "$3"; else ko "$3"; fi
}
sansWifi='not any(w in p.lower() for p in r["pilotes"]+r["chemins"] for w in ("wpa_supplicant","iwd","wireless","cfg80211","mac80211","iwlwifi","mt79","ath1","rtw8","brcmfmac"))'

echo "Module éteint :"
identite="$(nix eval --json --impure --expr "
  let
    f = builtins.getFlake \"path:$PWD\";
    avec = f.nixosConfigurations.exemple;
    sans = avec.extendModules { modules = [ { disabledModules = [ \"\${f}/nixos/demarrage.nix\" ]; } ]; };
  in {
    memeSysteme = avec.config.system.build.toplevel.drvPath == sans.config.system.build.toplevel.drvPath;
    moduleRetire = !(sans.options.igor.portable ? demarrage);
    eteint = !avec.config.igor.portable.demarrage.enable;
  }")"
verifier "$identite" 'r["eteint"] and r["moduleRetire"]' "l'exemple ne l'active pas, et l'essai sait retirer le module"
verifier "$identite" 'r["memeSysteme"]' "le système construit est exactement le même avec le module éteint que sans le module"

echo "La clé FIDO2 seule :"
r="$(evaluer "$disque { $base $fido }" "$releve")"
verifier "$r" 'r["crypttab"] == ["fido2-device=auto", "token-timeout=30s"]' "crypttab : fido2-device=auto, attente de trente secondes"
verifier "$r" 'r["services"] == [] and not r["reseauInitrd"] and not r["clevis"] and r["reseaux"] == {}' "ni service de la maison, ni réseau, ni Clevis dans l'initrd"
verifier "$r" 'r["secrets"] == [] and r["fichierCle"] is None' "aucun secret ni fichier de clé dans l'initrd"
verifier "$r" 'r["editeur"] is True and r["systemdBoot"] and not r["lanzaboote"]' "le chargeur et la ligne de démarrage ne sont pas touchés (aucune ouverture sans personne)"
verifier "$r" 'r["commande"] and r["refus"] == []' "la commande igor-demarrage est installée, aucun refus"

echo "La maison seule :"
r="$(evaluer "$disque { $base $maison $securise }" "$releve")"
verifier "$r" 'r["crypttab"] == [] and r["fichierCle"] is None' "crypttab inchangé : le mot de passe reste demandé si la maison ne répond pas"
verifier "$r" 'r["services"] == ["igor-demarrage-fermer", "igor-demarrage-maison-coffre"]' "un service de la maison pour le volume, et celui qui ferme la porte"
verifier "$r" '"After=igor-demarrage-maison-coffre.service" in r["fermeture"] and "Before=systemd-cryptsetup@coffre.service" in r["fermeture"] and "WantedBy=systemd-cryptsetup@coffre.service" in r["fermeture"]' "la porte se ferme après la tentative et avant toute demande de clé ou de mot de passe"
verifier "$r" 'r["lanzaboote"] and not r["systemdBoot"] and r["editeurLanzaboote"] is False' "démarrage sécurisé : lanzaboote à la place de systemd-boot, ligne de démarrage non modifiable"
verifier "$r" '"Before=systemd-cryptsetup@coffre.service" in r["unite"] and "WantedBy=systemd-cryptsetup@coffre.service" in r["unite"] and "RequiredBy" not in r["unite"]' "il passe avant systemd-cryptsetup, sans que celui-ci en dépende"
verifier "$r" '"TimeoutStartSec=27" in r["unite"] and "Type=oneshot" in r["unite"]' "il est borné dans le temps (douze secondes, et quinze de marge)"
verifier "$r" 'list(r["reseaux"]) == ["10-igor-demarrage.network"]' "un seul réseau dans l'initrd"
n='r["reseaux"]["10-igor-demarrage.network"]'
verifier "$r" "'Type=ether' in $n and 'Name=en*' in $n and 'DHCP=ipv4' in $n" "ce réseau : le câble seulement (Type=ether), DHCP en IPv4"
verifier "$r" "'KeepConfiguration=false' in $n and r['retrait'] is True and not r['reseauSysteme']" "rien n'en survit : adresses retirées avant le système, et le système n'utilise pas ce réseau"
verifier "$r" "'SendHostname=false' in $n and 'UseDNS=false' in $n and 'IPv6AcceptRA=false' in $n and 'LinkLocalAddressing=no' in $n and r['resolution'] is False" "il ne donne pas le nom du portable, ne résout aucun nom, pas d'IPv6"
verifier "$r" "$sansWifi" "ni Wi-Fi ni son mot de passe dans l'initrd (aucun pilote, aucun programme)"
verifier "$r" 'r["secrets"] == [] and r["fichiersClevis"] == [] and r["clevis"]' "Clevis y est, sans fichier de clé : aucun secret dans l'initrd"
verifier "$r" '"r8152" in r["pilotes"]' "le pilote de la prise réseau est dans l'initrd"
verifier "$r" 'r["editeur"] is False and r["secours"] is False' "ligne de démarrage non modifiable, pas de console de secours ouverte"
verifier "$r" 'r["refus"] == []' "aucun refus"

echo "Les deux voies :"
r="$(evaluer "$disque { $base $maison $fido $securise }" "$releve")"
verifier "$r" 'r["crypttab"] == ["fido2-device=auto", "token-timeout=30s"] and r["services"] == ["igor-demarrage-fermer", "igor-demarrage-maison-coffre"] and r["refus"] == []' "la maison d'abord (service), puis la clé (crypttab), puis le mot de passe"
verifier "$r" 'r["secrets"] == [] and r["fichierCle"] is None' "toujours aucun secret dans l'initrd"

echo "Ce que le module refuse :"
sansExiger='igor.portable.demarrage.maison.exigerDemarrageSecurise = false;'
r="$(evaluer "$disque { $base $maison }" "$releve")"
verifier "$r" 'any("exige le démarrage sécurisé" in m for m in r["refus"])' "la maison sans démarrage sécurisé (c'est le réglage par défaut)"
r="$(evaluer "$disque { $base $maison $sansExiger }" "$releve")"
verifier "$r" 'r["refus"] == [] and r["editeur"] is False' "…sauf renoncement écrit (exigerDemarrageSecurise = false) : accepté, ligne de démarrage fermée"
r="$(evaluer "$disque ({ lib, ... }: { $base $maison $sansExiger boot.loader.systemd-boot.enable = lib.mkForce false; boot.loader.grub.enable = true; boot.loader.grub.device = \"nodev\"; })" "$releve")"
verifier "$r" 'any("chargeur" in m for m in r["refus"])' "la maison avec un autre chargeur que systemd-boot ou lanzaboote (GRUB)"
r="$(evaluer "$disque { $base $securise igor.portable.demarrage.maison.enable = true; }" "$releve")"
verifier "$r" 'any("adresse" in m for m in r["refus"])' "la maison sans adresse du serveur Tang"
r="$(evaluer "$disque { $base $securise igor.portable.demarrage.maison.enable = true; igor.portable.demarrage.maison.adresse = \"http://198.51.100.7:7500\"; }" "$releve")"
verifier "$r" 'any("réseau local" in m for m in r["refus"])' "une adresse de serveur Tang qui n'est pas de réseau local"
r="$(evaluer "$disque { $base $maison $securise boot.initrd.systemd.emergencyAccess = true; }" "$releve")"
verifier "$r" 'any("emergencyAccess" in m for m in r["refus"])' "la maison avec une console de secours sans mot de passe"
r="$(evaluer "$disque { $base $maison $securise boot.initrd.systemd.tpm2.pcrosseparator.enable = true; }" "$releve")"
verifier "$r" 'any("pcrosseparator" in m for m in r["refus"])' "la maison avec un service qui écrit dans le registre 7 pendant l'initrd"
for mauvais in '9,7' '7,15' '7,7'; do
  r="$(evaluer "$disque { $base $maison $securise igor.portable.demarrage.maison.pcr = \"$mauvais\"; }" "$releve")"
  verifier "$r" 'any("ordre croissant" in m for m in r["refus"])' "des registres mal choisis ($mauvais)"
done
r="$(evaluer "$disque { igor.portable.demarrage.enable = true; igor.portable.demarrage.disque = \"inconnu\"; $maison $securise }" "$releve // { crypttab = [ ]; fichierCle = null; }")"
verifier "$r" 'any("inconnu" in m for m in r["refus"])' "un volume chiffré qui n'existe pas"
for mauvaise in 'http://tang.example:7500' 'https://192.168.1.10' 'http://192.168.1.10/'; do
  if evaluer "$disque { $base igor.portable.demarrage.maison.enable = true; igor.portable.demarrage.maison.adresse = \"$mauvaise\"; }" 'c.igor.portable.demarrage.maison.adresse' >/dev/null 2>&1; then
    ko "une adresse qui n'est pas « http:// » suivi de chiffres ($mauvaise)"
  else
    ok "une adresse qui n'est pas « http:// » suivi de chiffres ($mauvaise)"
  fi
done

if [ "$(id -u)" != 0 ]; then
  echo "Partie 2 (Clevis, Tang et la puce simulée, dans le véritable initrd) : NON LANCÉE, il faut être root."
  [ "$rate" = 0 ] && echo "Partie 1 conforme." || echo "Des essais ont RATÉ."
  exit "$rate"
fi

echo "Pour de vrai, dans l'initrd déballé (réseau isolé, Tang local, puce simulée) :"
# Le même module, avec un faux serveur de la maison sur cette machine, un fichier à la place du disque, et de
# faux fichiers à la place des variables EFI.
essai="{ boot.initrd.luks.devices.coffre.device = \"$tmp/coffre.img\"; $base $fido $securise igor.portable.demarrage.maison.enable = true; igor.portable.demarrage.maison.adresse = \"http://127.0.0.1:7500\"; igor.portable.demarrage.variablesEfi = \"$tmp/efi\"; }"
construire() {
  nix build --no-link --print-out-paths --impure --expr "
    let
      f = builtins.getFlake \"path:$PWD\";
      p = f.inputs.nixpkgs.legacyPackages.x86_64-linux;
      s = f.nixosConfigurations.exemple.extendModules { modules = [ $essai ]; };
      c = s.config;
    in $1"
}
initrd="$(construire 'c.system.build.initialRamdisk')/initrd"
commande="$(construire 'c.igor.portable.demarrage.commandes.commande')/bin/igor-demarrage"
outils="$(construire 'p.buildEnv { name = "essai-demarrage-outils"; paths = [ p.clevis p.tang p.cryptsetup p.swtpm p.tpm2-tools p.cpio p.zstd p.iproute2 p.util-linux p.coreutils ]; pathsToLink = [ "/bin" "/libexec" ]; }')"

TMP="$tmp" INITRD="$initrd" COMMANDE="$commande" OUTILS="$outils" "$outils/bin/unshare" -n -m bash -uo pipefail -c '
export PATH="$OUTILS/bin:$PATH"
rate=0
ok() { printf "  ok   %s\n" "$1"; }
ko() { printf "  RATÉ %s\n" "$1"; rate=1; }
R="$TMP/initrd"
mkdir -p "$R" "$TMP/tang" "$TMP/tpm" "$TMP/efi"
(cd "$R" && zstd -dc "$INITRD" | cpio -id --quiet 2>/dev/null)
mkdir -p "$R/proc" "$R/sys" "$R/dev" "$R$TMP"
mount --make-rprivate /
mount --rbind /dev "$R/dev"; mount -t proc proc "$R/proc"; mount -t sysfs sys "$R/sys"
ip link set lo up
service="$(cd "$R" && ls -d nix/store/*-igor-demarrage-maison)"
fermer="$(cd "$R" && ls -d nix/store/*-igor-demarrage-fermer)"
export TPM2TOOLS_TCTI="swtpm:host=127.0.0.1,port=2321"
dedans() { chroot "$R" /bin/env -i PATH=/bin:/sbin TPM2TOOLS_TCTI="$TPM2TOOLS_TCTI" "$@"; } # enfermé dans l initrd
cle() { dedans /bin/clevis luks unlock -d "$TMP/coffre.img" -t 1 2>/dev/null; }             # Clevis retrouve-t-il la clé ?
arreter() { kill "$@" 2>/dev/null; wait "$@" 2>/dev/null; }
SB=0000000000000000000000000000000000000000000000000000000000000007   # ce que le micrologiciel écrirait dans le registre 7
AUTRE=00000000000000000000000000000000000000000000000000000000000000ff # … pour un autre système, ou d autres clés
vierge=0x0000000000000000000000000000000000000000000000000000000000000000
registre15() { tpm2_pcrread sha256:15 | sed -n "s/^ *15 *: *//p"; }

# Ce que contient l initrd.
if grep -q "^coffre $TMP/coffre.img - fido2-device=auto,token-timeout=30s\$" "$R/etc/crypttab"; then ok "crypttab de l initrd : le volume, sans fichier de clé, avec la clé FIDO2"; else ko "crypttab de l initrd"; fi
if [ -e "$R/etc/systemd/system/igor-demarrage-maison-coffre.service" ] && [ -x "$R/$service" ] && [ -e "$R/etc/systemd/system/igor-demarrage-fermer.service" ] && [ -x "$R/$fermer" ]; then ok "les deux services (ouvrir, fermer la porte) et leurs programmes sont dans l initrd"; else ko "un service manque dans l initrd"; fi
if find "$R" -xdev \( -iname "*wpa_supplicant*" -o -iname "iwd" -o -iname "cfg80211*" -o -iname "mac80211*" -o -iname "*.psk" \) | grep -q .; then ko "du Wi-Fi dans l initrd"; else ok "aucun programme ni pilote de Wi-Fi dans l initrd"; fi
if find "$R" -xdev -name "r8152.ko*" | grep -q . && ! find "$R" -xdev \( -name "cdc_ether.ko*" -o -name "cdc_ncm.ko*" \) | grep -q .; then ok "le pilote r8152 est dans l initrd, pas ceux d un téléphone en partage USB"; else ko "les pilotes de la prise réseau"; fi
if find "$R" -xdev \( -name "*.jwe" -o -name "*.key" -o -path "*/etc/clevis/*" -o -path "*cryptsetup-keys.d/*" \) | grep -q .; then ko "un fichier de clé dans l initrd"; else ok "aucun fichier de clé dans l initrd"; fi

# La commande ne sait rien effacer d autre que la voie de la maison.
if grep -qE "wipe-slot|luksKillSlot|luksRemoveKey|luksErase|erase" "$COMMANDE"; then ko "la commande igor-demarrage contient de quoi effacer un emplacement"; else ok "la commande igor-demarrage ne contient aucune commande d effacement d emplacement (seulement « clevis luks unbind »)"; fi

# Le faux serveur de la maison et la puce simulée. « demarrer » = un démarrage : les registres repartent de zéro,
# puis le micrologiciel écrit le registre 7.
"$OUTILS/libexec/tangd-keygen" "$TMP/tang" >/dev/null 2>&1
tang_demarrer() { "$OUTILS/libexec/tangd" -l -p 7500 "$TMP/tang" >/dev/null 2>&1 & tang=$!; sleep 1; }
demarrer() { # $1 : ce que le micrologiciel écrit dans le registre 7
  [ -z "${tpm:-}" ] || arreter "$tpm"
  swtpm socket --tpm2 --tpmstate "dir=$TMP/tpm" --server type=tcp,port=2321 --ctrl type=tcp,port=2322 --flags not-need-init,startup-clear >/dev/null 2>&1 & tpm=$!; sleep 1
  tpm2_pcrextend "7:sha256=$1"
}
tang_demarrer
printf "mot de passe de secours" > "$TMP/secours"
secours() { cryptsetup open --test-passphrase -d "$TMP/secours" "$TMP/coffre.img"; }
volume() { rm -f "$TMP/coffre.img"; truncate -s 32M "$TMP/coffre.img"; cryptsetup luksFormat -q --type luks2 --pbkdf pbkdf2 --pbkdf-force-iterations 1000 -d "$TMP/secours" "$TMP/coffre.img"; }
copier() { cp "$TMP/coffre.img" "$R$TMP/coffre.img"; }
efi() { printf "\\006\\000\\000\\000\\$2" > "$TMP/efi/$1-8be4df61-93ca-11d2-aa0d-00e098032b2c"; }
inscrire() { printf "mot de passe de secours\ny\n" | script -qec "$COMMANDE maison" /dev/null 2>&1; } # avec un terminal : la commande pose ses deux questions

# --- La voie réseau seule (Tang, sans la puce) : Clevis et Tang, pour de vrai ---
demarrer "$SB"
if volume && clevis luks bind -y -k "$TMP/secours" -d "$TMP/coffre.img" tang "{\"url\":\"http://127.0.0.1:7500\"}" >/dev/null 2>&1; then ok "Tang seul : un fichier LUKS de test est inscrit auprès du Tang local"; else ko "Tang seul : inscription"; fi
copier
if cle; then ok "Tang seul : dans l initrd, Clevis retrouve la clé et elle ouvre l emplacement"; else ko "Tang seul : Clevis ne retrouve pas la clé dans l initrd"; fi
if clevis luks pass -d "$TMP/coffre.img" -s 1 | cryptsetup open --test-passphrase -d - "$TMP/coffre.img"; then ok "Tang seul : la clé retrouvée est bien une clé du volume"; else ko "Tang seul : la clé retrouvée n ouvre pas le volume"; fi
sortie="$(dedans "$service" "$TMP/coffre.img" coffre 2>&1)"; code=$?
# Sans « device-mapper » ici, l ouverture elle-même échoue : on vérifie que le service est allé jusque-là, sans erreur.
if [ "$code" = 0 ] && grep -q "device-mapper" <<<"$sortie" && grep -q "le serveur de la maison répond" <<<"$sortie"; then ok "le service du module va jusqu à l ouverture (refusée ici : pas de device-mapper) et sort sans erreur"; else ko "le service du module, Tang présent : code $code : $sortie"; fi

# --- L inscription par la commande du module : le démarrage sécurisé d abord ---
volume
sortie="$(inscrire)"
if grep -q "REFUSÉ" <<<"$sortie" && ! clevis luks list -d "$TMP/coffre.img" | grep -q .; then ok "« igor-demarrage maison » refuse sans démarrage sécurisé (variables EFI absentes), rien n est inscrit"; else ko "sans démarrage sécurisé : $sortie"; fi
efi SecureBoot 000; efi SetupMode 000
sortie="$(inscrire)"
if grep -q "REFUSÉ" <<<"$sortie"; then ok "… refuse démarrage sécurisé éteint"; else ko "démarrage sécurisé éteint : pas de refus"; fi
efi SecureBoot 001; efi SetupMode 001
sortie="$(inscrire)"
if grep -q "REFUSÉ" <<<"$sortie"; then ok "… refuse en mode d installation des clés"; else ko "mode d installation : pas de refus"; fi
efi SecureBoot 001; efi SetupMode 000

# Comme sur le portable : au moment d inscrire, le système est lancé, la porte est donc déjà fermée (registre 15 écrit).
dedans "$fermer" >/dev/null 2>&1
if [ "$(registre15)" != "$vierge" ]; then ok "le service qui ferme la porte écrit bien dans le registre 15 (depuis l initrd)"; else ko "le registre 15 est resté vierge"; fi
sortie="$(inscrire)"
liste="$(clevis luks list -d "$TMP/coffre.img")"
if grep -q "^1: sss .{\"t\":2," <<<"$liste" && grep -q "\"pcr_ids\":\"7,15\"" <<<"$liste" && grep -q "\"url\":\"http://127.0.0.1:7500\"" <<<"$liste"; then ok "démarrage sécurisé allumé : la commande inscrit la puce (registres 7 et 15) et Tang, seuil 2"; else ko "inscription par la commande : $sortie"; fi
copier
if cle; then ko "système lancé : la part de la puce se reprend encore"; else ok "système lancé (porte fermée) : même root ne reprend pas la clé, Tang présent"; fi
sortie="$("$COMMANDE" essayer 2>&1)"
if grep -q "la voie de la maison est inscrite" <<<"$sortie"; then ok "« igor-demarrage essayer » voit Tang et l inscription, et renvoie au redémarrage"; else ko "« igor-demarrage essayer »"; fi
sortie="$("$COMMANDE" etat 2>&1)"
if grep -q "1: sss" <<<"$sortie"; then ok "« igor-demarrage etat » montre la voie inscrite"; else ko "« igor-demarrage etat »"; fi

# --- Un démarrage à la maison ---
demarrer "$SB"
if [ "$(registre15)" = "$vierge" ] && cle; then ok "démarrage à la maison (registre 15 vierge, même registre 7) : dans l initrd, Clevis retrouve la clé"; else ko "démarrage à la maison : Clevis ne retrouve pas la clé"; fi
dedans "$fermer" >/dev/null 2>&1
if cle; then ko "porte fermée : la clé se retrouve encore"; else ok "une fois la porte fermée, plus personne ne retrouve la clé jusqu au prochain démarrage (le faux disque n y gagne rien)"; fi

# --- Ce qui doit échouer ---
demarrer "$AUTRE"
if cle; then ko "autre registre 7 : la voie s ouvre"; else ok "démarrage d un autre système ou avec d autres clés (registre 7 différent) : refusé, Tang présent"; fi
demarrer "$SB"; arreter "$tang"
if cle; then ko "Tang éteint : la puce seule a suffi"; else ok "Tang éteint : la puce seule ne suffit pas"; fi
debut=$SECONDS; sortie="$(dedans "$service" "$TMP/coffre.img" coffre 2>&1)"; code=$?; duree=$((SECONDS - debut))
if [ "$code" = 0 ] && [ "$duree" -le 7 ] && grep -q "pas de câble" <<<"$sortie"; then ok "Tang éteint, pas de câble : le service rend la main en $duree s, sans erreur"; else ko "Tang éteint, pas de câble : code $code, $duree s : $sortie"; fi
ip link add enfaux0 type veth peer name enfaux1 && ip link set enfaux0 up && ip link set enfaux1 up
debut=$SECONDS; sortie="$(dedans "$service" "$TMP/coffre.img" coffre 2>&1)"; code=$?; duree=$((SECONDS - debut))
if [ "$code" = 0 ] && [ "$duree" -le 14 ] && grep -q "ne répond pas" <<<"$sortie"; then ok "Tang éteint, câble branché ailleurs : le service rend la main en $duree s, sans erreur"; else ko "Tang éteint, câble branché : code $code, $duree s : $sortie"; fi
tang_demarrer
arreter "$tpm"; rm -rf "$TMP/tpm"; mkdir "$TMP/tpm"; demarrer "$SB"
if cle; then ko "une autre puce : la voie s ouvre"; else ok "une autre puce (le disque dans une autre machine) : Tang seul ne suffit pas"; fi

# --- Le mot de passe, et le retrait ---
if secours; then ok "le mot de passe de secours ouvre toujours le volume"; else ko "le mot de passe de secours"; fi
sortie="$(printf "mot de passe de secours" | "$COMMANDE" mot-de-passe 2>&1)"
if grep -q "ouvre toujours" <<<"$sortie"; then ok "« igor-demarrage mot-de-passe » le confirme"; else ko "« igor-demarrage mot-de-passe »"; fi
if printf "faux" | "$COMMANDE" mot-de-passe >/dev/null 2>&1; then ko "« igor-demarrage mot-de-passe » accepte un faux mot de passe"; else ok "… et refuse un faux mot de passe"; fi
"$COMMANDE" retirer-maison >/dev/null 2>&1
if ! clevis luks list -d "$TMP/coffre.img" | grep -q . && secours; then ok "« igor-demarrage retirer-maison » retire la voie de la maison, et le mot de passe ouvre toujours"; else ko "« igor-demarrage retirer-maison »"; fi
"$COMMANDE" retirer-maison >/dev/null 2>&1
if secours && cryptsetup luksDump "$TMP/coffre.img" | grep -q "^  0: luks2"; then ok "… relancée sans voie inscrite, elle ne touche à rien (l emplacement du mot de passe est là)"; else ko "« retirer-maison » a touché au mot de passe"; fi

arreter "$tang" "$tpm"
exit "$rate"
' || rate=1

[ "$rate" = 0 ] && echo "Tout est conforme." || echo "Des essais ont RATÉ."
exit "$rate"

#!/usr/bin/env bash
# Essai du déverrouillage du disque au démarrage (demarrage.nix). Deux parties.
#
# 1. LES RÉGLAGES PRODUITS (sans droits particuliers) : la configuration d'exemple est évaluée sans le module,
#    module éteint, puis avec chaque voie seule et les deux ensemble ; on regarde crypttab, le service de l'initrd,
#    son réseau (câble seulement, rien qui survive), l'absence de Wi-Fi et de secret dans l'initrd, les refus.
# 2. POUR DE VRAI, AUTANT QU'ON PEUT SANS MATÉRIEL (en root) : le véritable initrd est construit et déballé ;
#    un serveur Tang et une puce simulée (swtpm) tournent dans un réseau isolé ; un fichier LUKS de test y est
#    inscrit ; puis, ENFERMÉ DANS L'INITRD DÉBALLÉ (chroot : seuls ses programmes existent), on vérifie que
#    Clevis retrouve la clé par Tang seul, par la puce ET Tang, qu'il échoue si un registre de la puce change
#    ou si Tang se tait, et que le service du module s'arrête sans erreur et dans les délais.
#
# À lancer depuis bureau/ :   bash nixos/essai-demarrage.sh        (partie 1 seule sans root)
#                             sudo bash nixos/essai-demarrage.sh   (les deux)
#
# CE QUE CET ESSAI NE DIT PAS : il ne démarre aucune machine. Le noyau d'ici n'a pas le « device-mapper » : le
# volume n'est jamais réellement ouvert (on s'arrête à la clé retrouvée et vérifiée). Ne sont donc essayés ni
# l'ordre des services dans un vrai initrd, ni systemd-cryptsetup trouvant le volume déjà ouvert, ni le réseau
# de l'initrd (pilote, DHCP, retrait des adresses avant le système), ni une vraie puce, ni une clé FIDO2,
# ni le démarrage sécurisé.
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
maison='igor.portable.demarrage.maison.enable = true; igor.portable.demarrage.maison.adresse = "http://192.0.2.10:7500";'
fido='igor.portable.demarrage.cleFido.enable = true;'

# Ce que l'on relève d'une configuration.
releve='{
  crypttab = c.boot.initrd.luks.devices.coffre.crypttabExtraOpts;
  fichierCle = c.boot.initrd.luks.devices.coffre.keyFile;
  services = builtins.filter (lib.hasPrefix "igor-") (builtins.attrNames c.boot.initrd.systemd.services);
  unite = (c.boot.initrd.systemd.units."igor-demarrage-maison-coffre.service" or { text = ""; }).text;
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
verifier "$r" 'r["editeur"] is True' "la ligne de démarrage n'est pas touchée (aucune ouverture sans personne)"
verifier "$r" 'r["commande"] and r["refus"] == []' "la commande igor-demarrage est installée, aucun refus"

echo "La maison seule :"
r="$(evaluer "$disque { $base $maison }" "$releve")"
verifier "$r" 'r["crypttab"] == [] and r["fichierCle"] is None' "crypttab inchangé : le mot de passe reste demandé si la maison ne répond pas"
verifier "$r" 'r["services"] == ["igor-demarrage-maison-coffre"]' "un service de la maison pour le volume"
verifier "$r" '"Before=systemd-cryptsetup@coffre.service" in r["unite"] and "WantedBy=systemd-cryptsetup@coffre.service" in r["unite"] and "RequiredBy" not in r["unite"]' "il passe avant systemd-cryptsetup, sans que celui-ci en dépende"
verifier "$r" '"TimeoutStartSec=22" in r["unite"] and "Type=oneshot" in r["unite"]' "il est borné dans le temps (douze secondes, et dix de marge)"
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
r="$(evaluer "$disque { $base $maison $fido }" "$releve")"
verifier "$r" 'r["crypttab"] == ["fido2-device=auto", "token-timeout=30s"] and r["services"] == ["igor-demarrage-maison-coffre"] and r["refus"] == []' "la maison d'abord (service), puis la clé (crypttab), puis le mot de passe"
verifier "$r" 'r["secrets"] == [] and r["fichierCle"] is None' "toujours aucun secret dans l'initrd"

echo "Ce que le module refuse :"
r="$(evaluer "$disque { $base igor.portable.demarrage.maison.enable = true; }" "$releve")"
verifier "$r" 'any("adresse" in m for m in r["refus"])' "la maison sans adresse du serveur Tang"
r="$(evaluer "$disque { $base $maison boot.initrd.systemd.emergencyAccess = true; }" "$releve")"
verifier "$r" 'any("emergencyAccess" in m for m in r["refus"])' "la maison avec une console de secours sans mot de passe"
r="$(evaluer "$disque { $base $maison igor.portable.demarrage.maison.exigerDemarrageSecurise = true; }" "$releve")"
verifier "$r" 'any("lanzaboote" in m for m in r["refus"])' "le démarrage sécurisé exigé alors que lanzaboote n'est pas là"
r="$(evaluer "$disque { igor.portable.demarrage.enable = true; igor.portable.demarrage.disque = \"inconnu\"; $maison }" "$releve // { crypttab = [ ]; fichierCle = null; }")"
verifier "$r" 'any("inconnu" in m for m in r["refus"])' "un volume chiffré qui n'existe pas"
for mauvaise in 'http://tang.example:7500' 'https://192.0.2.10' 'http://192.0.2.10/'; do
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
# Le même module, avec un faux serveur de la maison sur cette machine et un fichier à la place du disque.
essai="{ boot.initrd.luks.devices.coffre.device = \"$tmp/coffre.img\"; $base $fido igor.portable.demarrage.maison.enable = true; igor.portable.demarrage.maison.adresse = \"http://127.0.0.1:7500\"; }"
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
mkdir -p "$R" "$TMP/tang" "$TMP/tpm"
(cd "$R" && zstd -dc "$INITRD" | cpio -id --quiet 2>/dev/null)
mkdir -p "$R/proc" "$R/sys" "$R/dev" "$R$TMP"
mount --make-rprivate /
mount --rbind /dev "$R/dev"; mount -t proc proc "$R/proc"; mount -t sysfs sys "$R/sys"
ip link set lo up
service="$(cd "$R" && ls -d nix/store/*-igor-demarrage-maison)"
dedans() { chroot "$R" /bin/env -i PATH=/bin:/sbin TPM2TOOLS_TCTI="$TPM2TOOLS_TCTI" "$@"; } # enfermé dans l initrd
arreter() { kill "$@" 2>/dev/null; wait "$@" 2>/dev/null; }

# Ce que contient l initrd.
if grep -q "^coffre $TMP/coffre.img - fido2-device=auto,token-timeout=30s\$" "$R/etc/crypttab"; then ok "crypttab de l initrd : le volume, sans fichier de clé, avec la clé FIDO2"; else ko "crypttab de l initrd"; fi
if [ -e "$R/etc/systemd/system/igor-demarrage-maison-coffre.service" ] && [ -x "$R/$service" ]; then ok "le service de la maison et son programme sont dans l initrd"; else ko "le service de la maison manque dans l initrd"; fi
if find "$R" -xdev \( -iname "*wpa_supplicant*" -o -iname "iwd" -o -iname "cfg80211*" -o -iname "mac80211*" -o -iname "*.psk" \) | grep -q .; then ko "du Wi-Fi dans l initrd"; else ok "aucun programme ni pilote de Wi-Fi dans l initrd"; fi
if find "$R" -xdev -name "r8152.ko*" | grep -q .; then ok "le pilote r8152 est dans l initrd"; else ko "le pilote r8152 manque"; fi
if find "$R" -xdev \( -name "*.jwe" -o -name "*.key" -o -path "*/etc/clevis/*" -o -path "*cryptsetup-keys.d/*" \) | grep -q .; then ko "un fichier de clé dans l initrd"; else ok "aucun fichier de clé dans l initrd"; fi

# Le faux serveur de la maison et la puce simulée.
"$OUTILS/libexec/tangd-keygen" "$TMP/tang" >/dev/null 2>&1
tang_demarrer() { "$OUTILS/libexec/tangd" -l -p 7500 "$TMP/tang" >/dev/null 2>&1 & tang=$!; sleep 1; }
tpm_demarrer() { swtpm socket --tpm2 --tpmstate "dir=$TMP/tpm" --server type=tcp,port=2321 --ctrl type=tcp,port=2322 --flags not-need-init,startup-clear >/dev/null 2>&1 & tpm=$!; sleep 1; }
tang_demarrer; tpm_demarrer
export TPM2TOOLS_TCTI="swtpm:host=127.0.0.1,port=2321"
printf "mot de passe de secours" > "$TMP/secours"
volume() { # $1 : le fichier ; le reste : la voie Clevis à inscrire
  local fichier="$1"; shift
  rm -f "$fichier"; truncate -s 32M "$fichier"
  cryptsetup luksFormat -q --type luks2 --pbkdf pbkdf2 --pbkdf-force-iterations 1000 -d "$TMP/secours" "$fichier" \
    && clevis luks bind -y -k "$TMP/secours" -d "$fichier" "$@" >/dev/null 2>&1
}

# --- La voie réseau seule (Tang, sans la puce) ---
if volume "$TMP/coffre.img" tang "{\"url\":\"http://127.0.0.1:7500\"}"; then ok "Tang seul : un fichier LUKS de test est inscrit auprès du Tang local"; else ko "Tang seul : inscription"; fi
cp "$TMP/coffre.img" "$R$TMP/coffre.img"
if dedans /bin/clevis luks unlock -d "$TMP/coffre.img" -t 1 2>/dev/null; then ok "Tang seul : dans l initrd, Clevis retrouve la clé et elle ouvre l emplacement"; else ko "Tang seul : Clevis ne retrouve pas la clé dans l initrd"; fi
if clevis luks pass -d "$TMP/coffre.img" -s 1 | cryptsetup open --test-passphrase -d - "$TMP/coffre.img"; then ok "Tang seul : la clé retrouvée est bien une clé du volume"; else ko "Tang seul : la clé retrouvée n ouvre pas le volume"; fi
sortie="$(dedans "$service" "$TMP/coffre.img" coffre 2>&1)"; code=$?
# Sans « device-mapper » ici, l ouverture elle-même échoue : on vérifie que le service est allé jusque-là, sans erreur.
if [ "$code" = 0 ] && grep -q "device-mapper" <<<"$sortie" && grep -q "le serveur de la maison répond" <<<"$sortie"; then ok "le service du module va jusqu à l ouverture (refusée ici : pas de device-mapper) et sort sans erreur"; else ko "le service du module, Tang présent : code $code : $sortie"; fi
if cryptsetup open --test-passphrase -d "$TMP/secours" "$TMP/coffre.img"; then ok "le mot de passe de secours ouvre toujours le volume"; else ko "le mot de passe de secours"; fi

# --- La puce ET Tang (le réglage exact que la commande igor-demarrage inscrit) ---
reglage="$(sed -n "s/^reglage='"'"'\(.*\)'"'"'\$/\1/p" "$COMMANDE")"
if grep -q "\"t\":2" <<<"$reglage" && grep -q "\"pcr_ids\":\"7\"" <<<"$reglage" && grep -q "\"pcr_bank\":\"sha256\"" <<<"$reglage" && grep -q "\"url\":\"http://127.0.0.1:7500\"" <<<"$reglage"; then ok "le réglage de la commande : seuil 2, la puce (registre 7, sha256) et Tang"; else ko "le réglage de la commande : $reglage"; fi
if volume "$TMP/coffre.img" sss "$reglage"; then ok "puce et Tang : inscription avec ce réglage"; else ko "puce et Tang : inscription"; fi
cp "$TMP/coffre.img" "$R$TMP/coffre.img"
if dedans /bin/clevis luks unlock -d "$TMP/coffre.img" -t 1 2>/dev/null; then ok "puce et Tang : dans l initrd, Clevis retrouve la clé"; else ko "puce et Tang : Clevis ne retrouve pas la clé dans l initrd"; fi
if "$COMMANDE" essayer 2>&1 | grep -q "emplacement 1 s.ouvre par la maison"; then ok "« igor-demarrage essayer » le confirme"; else ko "« igor-demarrage essayer »"; fi
if "$COMMANDE" etat 2>&1 | grep -q "1: sss"; then ok "« igor-demarrage etat » montre la voie inscrite"; else ko "« igor-demarrage etat »"; fi

arreter "$tang"
if dedans /bin/clevis luks unlock -d "$TMP/coffre.img" -t 1 2>/dev/null; then ko "Tang éteint : la puce seule a suffi"; else ok "Tang éteint : la puce seule ne suffit pas"; fi
debut=$SECONDS; sortie="$(dedans "$service" "$TMP/coffre.img" coffre 2>&1)"; code=$?; duree=$((SECONDS - debut))
if [ "$code" = 0 ] && [ "$duree" -le 7 ] && grep -q "pas de câble" <<<"$sortie"; then ok "Tang éteint, pas de câble : le service rend la main en $duree s, sans erreur"; else ko "Tang éteint, pas de câble : code $code, $duree s : $sortie"; fi
ip link add enfaux0 type veth peer name enfaux1 && ip link set enfaux0 up && ip link set enfaux1 up
debut=$SECONDS; sortie="$(dedans "$service" "$TMP/coffre.img" coffre 2>&1)"; code=$?; duree=$((SECONDS - debut))
if [ "$code" = 0 ] && [ "$duree" -le 14 ] && grep -q "ne répond pas" <<<"$sortie"; then ok "Tang éteint, câble branché ailleurs : le service rend la main en $duree s, sans erreur"; else ko "Tang éteint, câble branché : code $code, $duree s : $sortie"; fi
tang_demarrer

tpm2_pcrextend 7:sha256=0000000000000000000000000000000000000000000000000000000000000001
if dedans /bin/clevis luks unlock -d "$TMP/coffre.img" -t 1 2>/dev/null; then ko "registre 7 changé : la voie s ouvre encore"; else ok "registre 7 changé (démarrage différent) : la voie de la maison se ferme, Tang présent"; fi
arreter "$tpm"; rm -rf "$TMP/tpm"; mkdir "$TMP/tpm"; tpm_demarrer
if dedans /bin/clevis luks unlock -d "$TMP/coffre.img" -t 1 2>/dev/null; then ko "une autre puce : la voie s ouvre"; else ok "une autre puce (le disque dans une autre machine) : Tang seul ne suffit pas"; fi
if cryptsetup open --test-passphrase -d "$TMP/secours" "$TMP/coffre.img"; then ok "le mot de passe de secours ouvre toujours le volume"; else ko "le mot de passe de secours"; fi

arreter "$tang" "$tpm"
exit "$rate"
' || rate=1

[ "$rate" = 0 ] && echo "Tout est conforme." || echo "Des essais ont RATÉ."
exit "$rate"

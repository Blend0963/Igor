#!/usr/bin/env bash
# Vérifie et range les images de Whonix que VOUS avez téléchargées (étape « vm » de igor-suite). En root.
#
# Aucune adresse ni empreinte n'est écrite ici, exprès : l'empreinte de la clé se lit sur le site officiel, et c'est
# vous qui la tapez. Sans signature valable faite par CETTE clé, rien n'est installé.
#
# L'archive est copiée hors de portée de votre session avant d'être vérifiée : ce qui est vérifié est ce qui est
# installé. gpg et tar, qui lisent des fichiers venus d'Internet, tournent sous un compte sans droits, jamais en root.
#
# Essayé avec une fausse archive et une clé de test ; jamais avec la vraie archive de Whonix.
set -euo pipefail

atelier="${IGOR_SUITE_MEMOIRE:-/var/lib/igor-suite}"
images="${IGOR_SUITE_IMAGES:-/var/lib/igor/whonix}"
dire() { printf '%s\n' "$*"; }
arret() { printf '%s\n' "$*" >&2; exit 1; }
demander() { local r=""; read -r -p "$1 : " r || true; printf '%s' "$r"; }
sans_droits() { setpriv --reuid 65534 --regid 65534 --clear-groups --no-new-privs env -i PATH="$PATH" HOME="$t/cles" GNUPGHOME="$t/cles" LC_ALL=C.UTF-8 "$@"; }

[ "$(id -u)" = 0 ] || arret "À lancer par : sudo igor-suite vm"
dire "Sur le site officiel de Whonix (whonix.org), page de la version KVM, téléchargez trois fichiers : l'archive, sa signature"
dire "(« .asc ») et la clé de signature. Laissez ouverte la page qui montre l'EMPREINTE de cette clé."
archive="$(demander "Où est l'archive ? (vide pour passer)")"
[ -n "$archive" ] || { dire "Passé."; exit 0; }
signature="$(demander "Où est sa signature (.asc) ?")"
cle="$(demander "Où est la clé de signature ?")"
for f in "$archive" "$signature" "$cle"; do [ -f "$f" ] || arret "Je ne trouve pas « $f » : rien n'est installé."; done
empreinte="$(demander "L'empreinte de la clé, recopiée du site (40 caractères, les espaces ne comptent pas)")"
empreinte="$(printf '%s' "$empreinte" | tr -d '[:space:]' | tr '[:lower:]' '[:upper:]')"
[[ "$empreinte" =~ ^[0-9A-F]{40}$ ]] || arret "Ce n'est pas une empreinte complète (40 chiffres et lettres de A à F) : rien n'est installé."

mkdir -p "$atelier"
# 711 : le compte sans droits traverse le dossier sans pouvoir le lister.
chmod 711 "$atelier"
t="$(mktemp -d "$atelier/whonix.XXXXXX")"
trap 'rm -rf -- "$t"' EXIT
chmod 711 "$t"
taille="$(stat -Lc %s "$archive")"; libre="$(($(df --output=avail -k "$t" | tail -n 1) * 1024))"
[ "$libre" -gt "$((taille * 8))" ] || dire "ATTENTION : il reste peu de place (l'archive, puis les images décompressées, tiennent côte à côte un moment)."
dire "Copie…"
install -m 644 "$archive" "$t/archive"; install -m 644 "$signature" "$t/signature"; install -m 644 "$cle" "$t/cle"
install -d -m 700 -o 65534 -g 65534 "$t/cles" "$t/images"

dire "Vérification de la signature…"
sans_droits gpg --batch --quiet --no-autostart --import "$t/cle" || arret "La clé n'a pas pu être lue : rien n'est installé."
verdict="$(sans_droits gpg --batch --no-autostart --status-fd 1 --verify-options show-notations --verify "$t/signature" "$t/archive")" \
  || arret "SIGNATURE REFUSÉE : ce fichier n'est pas celui que cette clé a signé. Rien n'est installé ; téléchargez-le de nouveau."
# gpg accepte aussi une clé révoquée ou périmée, avec un simple avertissement : ici, c'est non.
if ! printf '%s\n' "$verdict" | grep -q '^\[GNUPG:\] GOODSIG ' || printf '%s\n' "$verdict" | grep -qE '^\[GNUPG:\] (REVKEYSIG|EXPKEYSIG|EXPSIG|BADSIG|ERRSIG|KEYREVOKED) '; then
  arret "SIGNATURE REFUSÉE : la clé (ou la signature) est révoquée ou périmée. Rien n'est installé ; lisez la page de la clé sur le site officiel."
fi
# VALIDSIG : le dernier champ est l'empreinte de la clé PRINCIPALE, celle que montre le site.
[ "$(printf '%s\n' "$verdict" | sed -n 's/^\[GNUPG:\] VALIDSIG .* \([0-9A-F]\{40\}\)$/\1/p')" = "$empreinte" ] \
  || arret "SIGNATURE REFUSÉE : la clé qui a signé n'a pas l'empreinte que vous avez recopiée. Rien n'est installé."
dire "Signature valable, faite par la clé dont vous avez donné l'empreinte."
dire "Lisez au-dessus la date et le nom de fichier signés (« file@name ») : ils doivent être ceux de la version que vous vouliez."
[ "$(demander "Est-ce la bonne version ? (oui/non)")" = oui ] || { dire "Rien n'est installé."; exit 0; }

dire "Décompression… (plusieurs minutes)"
sans_droits tar -xSf "$t/archive" -C "$t/images" || arret "L'archive n'a pas pu être décompressée (place sur le disque ?) : rien n'est installé."
rm -f "$t/archive"
une() { # l'unique image dont le nom contient ce mot
  local l; l="$(find "$t/images" -maxdepth 2 -type f -iname "*$1*.qcow2")"
  [ -n "$l" ] && [ "$(printf '%s\n' "$l" | wc -l)" = 1 ] || return 1
  printf '%s' "$l"
}
passerelle="$(une gateway)" && poste="$(une workstation)" \
  || arret "Je ne reconnais pas les deux images (une « Gateway », une « Workstation ») dans l'archive : suivez WHONIX.md, étape 3."
ranger() { # ranger rôle fichier : une image déjà en place reste (la passerelle y perdrait l'état de Tor)
  if [ -e "$images/$1.qcow2" ]; then dire "L'image « $1 » est déjà en place : je la garde."; return 0; fi
  igor-whonix-installer "$1" "$2" || arret "L'image « $1 » n'a pas pu être installée (les lignes ci-dessus disent pourquoi). Pour finir : sudo igor-suite vm ; ce qui est déjà en place sera gardé."
}
ranger passerelle "$passerelle"
ranger poste "$poste"
dire "Les deux images sont en place. Vous pouvez effacer ce que vous avez téléchargé."

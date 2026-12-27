#!/usr/bin/env bash
# Le témoin de Whonix dans la barre : ce que le portable voit, DE DEHORS, de la passerelle Tor. Une fois, puis fini.
#
# Il ne fait que LIRE, avec les droits de votre compte ; il n'entre pas dans la machine (elle est close, exprès) :
#   passerelle : absente (pas d'image), arret, demarre, marche ou fin (elle s'éteint) : ce que systemd en dit ;
#   pont       : oui si la carte interne de la passerelle est branchée sur le pont où sont les navigateurs jetables ;
#   liaisons   : les connexions établies vers le dehors par le compte de la passerelle, le seul qui ait du réseau.
#                Dans la passerelle, seul Tor sort : au moins une veut dire que Tor tient un relais.
#   postes     : les navigateurs jetables ouverts.
# LIMITE : c'est un bon signe, pas une preuve. Seule une page de vérification de Tor, ouverte dans le navigateur
# jetable, dit que tout le chemin marche.
#
# Lancé par whonix.nix avec des chemins fixes ; les variables ne servent qu'à lui et aux essais (test_whonix_etat.py).
set -u

IMAGE="${IGOR_WHONIX_IMAGE:-/var/lib/igor/whonix/passerelle.qcow2}"
RESEAU="${IGOR_WHONIX_RESEAU:-/sys/class/net}"
TCP="${IGOR_WHONIX_TCP:-/proc/net/tcp}"
COMPTE="${IGOR_WHONIX_UID:-791}"
POSTES="${IGOR_WHONIX_POSTES:-}"

[ -e "$IMAGE" ] || { echo "passerelle=absente"; exit 0; }

etat() { systemctl show -P ActiveState "$1" 2> /dev/null; }

# Comptés même passerelle éteinte : un navigateur ouvert lui survit (sans réseau).
postes=0
for u in $POSTES; do [ "$(etat "$u")" = active ] && postes=$((postes + 1)); done

case "$(etat igor-whonix-passerelle.service)" in
    active) echo "passerelle=marche" ;;
    activating) echo "passerelle=demarre" ;;
    deactivating) echo "passerelle=fin" ;;
    *) echo "passerelle=arret"; echo "pont=non"; echo "liaisons=0"; echo "postes=$postes"; exit 0 ;;
esac

# La carte « tap » n'a de porteuse que si QEMU la tient ouverte ; « brport » : elle est bien dans un pont.
porteuse=0
[ ! -r "$RESEAU/wx-gw/carrier" ] || porteuse="$(cat "$RESEAU/wx-gw/carrier" 2> /dev/null)"
if [ "$porteuse" = 1 ] && [ -d "$RESEAU/wx-gw/brport" ]; then echo "pont=oui"; else echo "pont=non"; fi

# Colonnes du noyau : 3 l'adresse distante, 4 l'état (01 : établie), 8 le compte. « …7F: » : 127.x, le portable lui-même.
liaisons="$(awk -v compte="$COMPTE" 'NR > 1 && $4 == "01" && $8 == compte && $3 !~ /7F:/ { n++ } END { print n + 0 }' "$TCP" 2> /dev/null)"
echo "liaisons=${liaisons:-0}"
echo "postes=$postes"

#!/usr/bin/env bash
# Essai du coupe-circuit dans un réseau isolé (rien ne touche le réseau de la machine).
# Il charge les vraies règles du module dans le noyau, avec deux fausses interfaces (« maison » pour le
# tunnel, « wlfaux » pour le Wi-Fi), et vérifie ce qui sort et ce qui est refusé, portail ouvert puis refermé ;
# puis le point d'accès épinglé (un paquet marqué ne sort que vers lui), avec la vraie commande du module nourrie
# de fausses lignes de « wg show » ; puis ce qui traverse la machine (un faux invité, comme une machine virtuelle).
# À lancer en root, depuis bureau/ :
#   sudo nix shell nixpkgs#nftables nixpkgs#python3 nixpkgs#iproute2 nixpkgs#util-linux -c bash nixos/essai-coupe-circuit.sh
# Ce que cet essai ne dit pas : le comportement avec un vrai tunnel WireGuard et un vrai Wi-Fi (en particulier,
# que les paquets de WireGuard portent bien la marque et partent bien vers l'adresse que « wg show » annonce).
set -euo pipefail
cd "$(dirname "$0")/.."

regles="$(mktemp)"
trap 'rm -f "$regles"' EXIT
{
  echo "table inet igor_coupe_circuit {"
  nix eval --raw "path:$PWD#nixosConfigurations.exemple.config.networking.nftables.tables.igor_coupe_circuit.content"
  echo "}"
} > "$regles"
remplir="$(nix build --no-link --print-out-paths "path:$PWD#nixosConfigurations.exemple.config.igor.tunnel.commandes.remplir")/bin/igor-point-acces-remplir"

REGLES="$regles" REMPLIR="$remplir" unshare -n bash -euo pipefail -c '
ip link set lo up
for n in maison wlfaux; do
  ip link add "$n" type veth peer name "${n}p"
  ip link set "$n" up; ip link set "${n}p" up
done
ip addr add 10.8.8.2/24 dev maison; ip neigh add 10.8.8.9 lladdr 02:00:00:00:00:01 dev maison
ip addr add 10.9.9.2/24 dev wlfaux; ip neigh add 10.9.9.9 lladdr 02:00:00:00:00:02 dev wlfaux
ip neigh add 10.9.9.8 lladdr 02:00:00:00:00:03 dev wlfaux
nft -f "$REGLES"

essayer() { python3 - "$@" <<"PY"
import socket, sys
TUNNEL, DEHORS, AUTRE = "10.8.8.9", "10.9.9.9", "10.9.9.8"
def sort(ip, port, tcp=False, marque=None, source=None):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM if tcp else socket.SOCK_DGRAM)
    s.settimeout(1)
    if marque: s.setsockopt(socket.SOL_SOCKET, socket.SO_MARK, marque)
    if source: s.bind(("0.0.0.0", source))
    try:
        s.connect((ip, port)) if tcp else s.sendto(b"x", (ip, port))
    except (socket.timeout, ConnectionRefusedError):
        return True          # le paquet est parti ; personne ne répond, c est normal
    except OSError:
        return False         # refusé par le coupe-circuit
    return True
portail = sys.argv[1] == "ouvert"
epingle = len(sys.argv) > 2          # le point d acces DEHORS:4000 a été relevé
attendu = [
    ("par le tunnel",                   sort(TUNNEL, 4000),               True),
    ("hors tunnel",                     sort(DEHORS, 4000),               False),
    ("marque, vers le point d accès",   sort(DEHORS, 4000, marque=51820), epingle),
    ("marque, vers un autre port",      sort(DEHORS, 4001, marque=51820), False),
    ("marque, vers une autre adresse",  sort(AUTRE, 4000, marque=51820),  False),
    ("marque, en TCP",                  sort(DEHORS, 4000, tcp=True, marque=51820), False),
    ("DHCP (68 vers 67)",               sort(DEHORS, 67, source=68),      True),
    ("vers 67 sans le port source 68",  sort(DEHORS, 67),                 False),
    ("DNS hors tunnel",                 sort(DEHORS, 53),                 portail),
    ("web (443) hors tunnel",           sort(DEHORS, 443, tcp=True),      portail),
    ("autre port (22) hors tunnel",     sort(DEHORS, 22, tcp=True),       False),
]
rate = False
for nom, obtenu, voulu in attendu:
    ok = obtenu == voulu
    rate |= not ok
    print("  %-4s %-34s %s" % ("ok" if ok else "RATÉ", nom, "sort" if obtenu else "refusé"))
sys.exit(1 if rate else 0)
PY
}
echo "Coupe-circuit fermé :";  essayer ferme
nft add element inet igor_coupe_circuit portail "{ \"wlfaux\" timeout 130s }"
echo "Portail ouvert :";       essayer ouvert
nft flush set inet igor_coupe_circuit portail
echo "Portail refermé :";      essayer ferme

# --- le point d accès épinglé : la vraie commande du module, nourrie de lignes comme celles de « wg show » ---
printf "%s\n" "cle1 10.9.9.9:4000" "cle2 (none)" "cle3 10.9.9.8;reboot:4000" "cle4 10.9.9.8:99999x" "cle5 [2001:db8::7%wlfaux]:51820" "cle6 \$(reboot):1" | "$REMPLIR"
echo "Point d accès relevé :"; essayer ferme epingle
nft list set inet igor_coupe_circuit acces4 | grep -q "10.9.9.9 . 4000" || { echo "  RATÉ le point d accès IPv4 n est pas dans la liste"; exit 1; }
[ "$(nft -j list set inet igor_coupe_circuit acces4 | grep -o "10\.9\.9\.[0-9]*" | sort -u)" = "10.9.9.9" ] || { echo "  RATÉ une ligne de mauvaise forme est entrée dans la liste"; exit 1; }
nft list set inet igor_coupe_circuit acces6 | grep -q "2001:db8::7 . 51820" || { echo "  RATÉ le point d accès IPv6 n est pas dans la liste"; exit 1; }
echo "  ok   les lignes de mauvaise forme sont écartées, l IPv6 est relevée"
"$REMPLIR" < /dev/null
echo "Tunnel descendu (listes vidées) :"; essayer ferme

# --- ce qui traverse la machine : un invité (comme une machine virtuelle), dans son propre réseau ---
unshare -n sleep 60 & invite=$!
sleep 0.3
ip link add vinv type veth peer name vinvp
ip link set vinvp netns "$invite"
ip addr add 10.7.7.1/24 dev vinv; ip link set vinv up
sysctl -qw net.ipv4.ip_forward=1
dans() { nsenter -t "$invite" -n "$@"; }
dans ip link set lo up; dans ip addr add 10.7.7.2/24 dev vinvp; dans ip link set vinvp up; dans ip route add default via 10.7.7.1
# Le refus est compté par la règle elle-même (son message de refus ne revient pas à l invité : il sortirait hors
# du tunnel). Un paquet qui traverse ne fait pas bouger le compteur.
refuses() { nft list chain inet igor_coupe_circuit transit | sed -n "s/.*counter packets \([0-9]*\).*/\1/p"; }
arrives() { ip -j -s link show maisonp | python3 -c "import json,sys; print(json.load(sys.stdin)[0][\"stats64\"][\"rx\"][\"packets\"])"; }
transit() { # nom, adresse, attendu (0 : traverse, 1 : refusé)
  local avant recus obtenu=0; avant="$(refuses)"; recus="$(arrives)"
  dans python3 -c "import socket,sys; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.sendto(b\"x\", (sys.argv[1], 4000))" "$2"
  sleep 0.3
  [ "$(refuses)" = "$avant" ] || obtenu=1
  # « traverse » se prouve : le paquet est arrivé à l autre bout du faux tunnel.
  [ "$obtenu" = 1 ] || [ "$(arrives)" -gt "$recus" ] || obtenu=perdu
  [ "$obtenu" = "$3" ] && printf "  ok   %-36s %s\n" "$1" "$([ "$obtenu" = 0 ] && echo traverse || echo refusé)" || { printf "  RATÉ %-36s\n" "$1"; kill "$invite"; exit 1; }
}
echo "Ce qui traverse la machine :"
transit "invité, vers le tunnel" 10.8.8.9 0
transit "invité, hors tunnel" 10.9.9.9 1
nft add element inet igor_coupe_circuit portail "{ \"wlfaux\" timeout 130s }"
transit "invité, hors tunnel, portail ouvert" 10.9.9.9 1
nft flush set inet igor_coupe_circuit portail
printf "%s\n" "cle1 10.9.9.9:4000" | "$REMPLIR"
transit "invité, vers le point d accès" 10.9.9.9 1
kill "$invite"
echo "Tout est conforme."
'

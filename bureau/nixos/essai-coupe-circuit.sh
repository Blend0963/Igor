#!/usr/bin/env bash
# Essai du coupe-circuit dans un réseau isolé (rien ne touche le réseau de la machine).
# Il charge les vraies règles du module dans le noyau, avec deux fausses interfaces (« maison » pour le
# tunnel, « wlfaux » pour le Wi-Fi), et vérifie ce qui sort et ce qui est refusé, portail ouvert puis refermé.
# À lancer en root, depuis bureau/ :   sudo nix shell nixpkgs#nftables nixpkgs#python3 -c bash nixos/essai-coupe-circuit.sh
# Ce que cet essai ne dit pas : le comportement avec un vrai tunnel WireGuard et un vrai Wi-Fi.
set -euo pipefail
cd "$(dirname "$0")/.."

regles="$(mktemp)"
trap 'rm -f "$regles"' EXIT
{
  echo "table inet igor_coupe_circuit {"
  nix eval --raw "path:$PWD#nixosConfigurations.exemple.config.networking.nftables.tables.igor_coupe_circuit.content"
  echo "}"
} > "$regles"

REGLES="$regles" unshare -n bash -euo pipefail -c '
ip link set lo up
for n in maison wlfaux; do
  ip link add "$n" type veth peer name "${n}p"
  ip link set "$n" up; ip link set "${n}p" up
done
ip addr add 10.8.8.2/24 dev maison; ip neigh add 10.8.8.9 lladdr 02:00:00:00:00:01 dev maison
ip addr add 10.9.9.2/24 dev wlfaux; ip neigh add 10.9.9.9 lladdr 02:00:00:00:00:02 dev wlfaux
nft -f "$REGLES"

essayer() { python3 - "$@" <<"PY"
import socket, sys
TUNNEL, DEHORS = "10.8.8.9", "10.9.9.9"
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
attendu = [
    ("par le tunnel",                   sort(TUNNEL, 4000),               True),
    ("hors tunnel",                     sort(DEHORS, 4000),               False),
    ("hors tunnel, marque WireGuard",   sort(DEHORS, 4000, marque=51820), True),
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
echo "Tout est conforme."
'

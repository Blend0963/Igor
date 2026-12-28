#!/usr/bin/env bash
# Essai du coupe-circuit dans un réseau isolé (rien ne touche le réseau de la machine).
# Il charge les vraies règles du module dans le noyau, avec deux fausses interfaces (« maison » pour le
# tunnel, « wlfaux » pour le Wi-Fi), et vérifie ce qui sort et ce qui est refusé, portail ouvert puis refermé ;
# le tunnel est reconnu à son NOM ET à son GENRE : une interface d'un autre genre simplement nommée « maison »
# (ce qu'un programme de la session peut créer par NetworkManager, tunnel descendu) ne laisse rien sortir ;
# puis le point d'accès épinglé (un paquet marqué ne sort que vers lui), avec la vraie commande du module nourrie
# de fausses lignes de « wg show » ; puis ce qui traverse la machine (un faux invité, comme une machine virtuelle) ;
# puis un conteneur sans privilège (podman, distrobox, la machine jetable : leur trafic sort par un relais qui est un
# programme ordinaire du portable, ici slirp4netns) ; puis la pause (« igor-tunnel pause ») : tout sort, la reprise
# referme (avec la vraie commande de reprise du module), et des règles rechargées, comme à un redémarrage, sont fermées ;
# et la relance du tunnel (le bouton « Réessayer ») : le coupe-circuit est fermé tout du long.
# À lancer en root, depuis bureau/ :
#   sudo nix shell nixpkgs#nftables nixpkgs#python3 nixpkgs#iproute2 nixpkgs#util-linux nixpkgs#slirp4netns -c bash nixos/essai-coupe-circuit.sh
# Le noyau d'ici n'a pas WireGuard : les règles du portable (genre « wireguard ») ne servent qu'au premier essai,
# celui du refus ; pour tout le reste, les mêmes règles sont évaluées avec le genre de la fausse interface
# (« veth », option interne igor.tunnel.genreInterface), et l'usurpation y est rejouée avec un autre genre.
# Ce que cet essai ne dit pas : le comportement avec un vrai tunnel WireGuard et un vrai Wi-Fi (en particulier,
# que l'interface de wg-quick est bien du genre « wireguard » pour le noyau, que les paquets de WireGuard portent
# bien la marque et partent bien vers l'adresse que « wg show » annonce), ni la création d'une interface par
# NetworkManager lui-même ; ni un vrai conteneur podman ou distrobox (seulement le chemin que prend leur trafic) ; ni
# l'unité « igor-tunnel-pause » elle-même (systemd, polkit, la descente du tunnel) : ici la liste « pause » est
# remplie à la main, comme le fait la commande de l'unité, dont seul le texte est vérifié ; ni une vraie mise en
# veille (la pause doit y survivre : relu dans l'unité évaluée).
set -euo pipefail
cd "$(dirname "$0")/.."

regles="$(mktemp)"; portable="$(mktemp)"
trap 'rm -f "$regles" "$portable"' EXIT
# Les règles du portable, telles quelles (le tunnel est du genre « wireguard »).
{
  echo "table inet igor_coupe_circuit {"
  nix eval --raw "path:$PWD#nixosConfigurations.exemple.config.networking.nftables.tables.igor_coupe_circuit.content"
  echo "}"
} > "$portable"
grep -q 'oifname "maison" meta oifkind "wireguard" accept' "$portable" || { echo "RATÉ : les règles du portable ne reconnaissent pas le tunnel à son genre (wireguard)"; exit 1; }
grep 'ifname "maison"' "$portable" | grep -vq 'kind "wireguard"' && { echo "RATÉ : une règle fait confiance au seul nom « maison »"; exit 1; }
# Les mêmes, pour un faux tunnel du genre « veth » (le seul que ce noyau sache créer).
{
  echo "table inet igor_coupe_circuit {"
  nix eval --raw --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { igor.tunnel.genreInterface = \"veth\"; } ]; }).config.networking.nftables.tables.igor_coupe_circuit.content"
  echo "}"
} > "$regles"
reprendre="$(nix build --no-link --print-out-paths "path:$PWD#nixosConfigurations.exemple.config.igor.tunnel.commandes.reprendre")"
suspendre="$(nix build --no-link --print-out-paths "path:$PWD#nixosConfigurations.exemple.config.igor.tunnel.commandes.suspendre")"
garder="$(nix build --no-link --print-out-paths "path:$PWD#nixosConfigurations.exemple.config.igor.tunnel.commandes.garderPause")"
relancer="$(nix build --no-link --print-out-paths "path:$PWD#nixosConfigurations.exemple.config.igor.tunnel.commandes.relancer")"
# La pause ne retire rien des règles : elle remplit une liste qu'elles consultent, vide à leur chargement ; la reprise
# referme AVANT de relancer le tunnel.
grep -q 'oifname @pause accept' "$portable" || { echo "RATÉ : les règles ne consultent pas la liste « pause »"; exit 1; }
grep -A3 'set pause' "$portable" | grep -q 'elements' && { echo "RATÉ : la liste « pause » n est pas vide au chargement"; exit 1; }
grep -q 'add element inet igor_coupe_circuit pause' "$suspendre" && ! grep -Eq 'flush ruleset|delete table|flush table|flush chain' "$suspendre" || { echo "RATÉ : la pause ne passe pas par la liste « pause »"; exit 1; }
[ "$(grep -n 'flush set inet igor_coupe_circuit pause' "$reprendre" | cut -d: -f1)" -lt "$(grep -n 'systemctl start' "$reprendre" | cut -d: -f1)" ] || { echo "RATÉ : la reprise ne referme pas avant de relancer le tunnel"; exit 1; }
[ "$(nix eval --json "path:$PWD#nixosConfigurations.exemple.config.systemd.services.igor-tunnel-pause.wantedBy")" = "[]" ] || { echo "RATÉ : la pause serait lancée au démarrage"; exit 1; }
# La pause survit à une mise en veille et à une mise à jour : rien ne lie l unité au sommeil, et elle n est pas relancée
# si elle change (relu dans la configuration évaluée ; systemd ne tourne pas ici).
[ "$(nix eval --json "path:$PWD#nixosConfigurations.exemple.config.systemd.services.igor-tunnel-pause" --apply 'u: [ u.conflicts u.before u.restartIfChanged ]')" = '[[],[],false]' ] || { echo "RATÉ : la pause s arrêterait toute seule"; exit 1; }
remplir="$(nix build --no-link --print-out-paths "path:$PWD#nixosConfigurations.exemple.config.igor.tunnel.commandes.remplir")/bin/igor-point-acces-remplir"

# --- une interface simplement nommée « maison » : rien ne sort, rien ne traverse ---
PORTABLE="$portable" REGLES="$regles" unshare -n bash -euo pipefail -c '
ip link set lo up
ip link add wlfaux type veth peer name wlfauxp; ip link set wlfaux up; ip link set wlfauxp up
sorti() { ip -j -s link show "$1" | python3 -c "import json,sys; print(json.load(sys.stdin)[0][\"stats64\"][\"tx\"][\"packets\"])"; }
usurper() { # $1 : les règles ; $2 : le genre de la fausse interface « maison » ; le reste : sa création
  local regles="$1" genre="$2"; shift 2
  nft flush ruleset; nft -f "$regles"
  "$@"
  ip link set maison up; ip addr add 10.8.8.2/24 dev maison; ip neigh replace 10.8.8.9 lladdr 02:00:00:00:00:01 dev maison
  local avant; avant="$(sorti maison)"
  if python3 -c "import socket; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.sendto(b\"x\", (\"10.8.8.9\", 4000))" 2>/dev/null || [ "$(sorti maison)" != "$avant" ]; then
    printf "  RATÉ %-52s sort\n" "une interface « $genre » nommée « maison »"; exit 1
  fi
  nft list chain inet igor_coupe_circuit transit | grep -q "oifname \"maison\" meta oifkind" || { echo "  RATÉ le transit fait confiance au seul nom"; exit 1; }
  printf "  ok   %-52s refusé\n" "une interface « $genre » nommée « maison »"
  ip link del maison
}
echo "Une interface simplement nommée « maison » (tunnel descendu) :"
# Avec les règles du portable : ni une paire veth, ni un macvlan posé sur le Wi-Fi.
usurper "$PORTABLE" veth ip link add maison type veth peer name maisonp
usurper "$PORTABLE" macvlan ip link add maison link wlfaux type macvlan mode bridge
# Avec les règles de l essai (genre attendu : veth), le même refus pour un autre genre : c est bien le genre qui compte.
usurper "$REGLES" macvlan ip link add maison link wlfaux type macvlan mode bridge
'

REGLES="$regles" REMPLIR="$remplir" REPRENDRE="$reprendre" GARDER="$garder" RELANCER="$relancer" unshare -n bash -euo pipefail -c '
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
pause = sys.argv[1] == "pause"       # « igor-tunnel pause » : tout sort par le Wi-Fi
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
    voulu = voulu or pause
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

# --- la pause survit à un rechargement des règles (la vraie commande, avec un faux /sys et un faux /run) ---
faux="$(mktemp -d)"; mkdir -p "$faux/net/wlfaux/device" "$faux/net/maison"
sed "s|/sys/class/net|$faux/net|; s|/run/igor-tunnel/pause|$faux/pause|g" "$GARDER" > "$faux/garder"
recharger() { nft delete table inet igor_coupe_circuit; nft -f "$REGLES"; bash "$faux/garder"; }
recharger; echo "Règles rechargées, sans pause :"; essayer ferme
touch "$faux/pause"; recharger; echo "Règles rechargées pendant une pause :"; essayer pause
nft list set inet igor_coupe_circuit pause | grep -q maison && { echo "  RATÉ une interface qui n est pas matérielle est ouverte"; exit 1; }
rm "$faux/pause"; recharger; echo "Règles rechargées après la reprise :"; essayer ferme
rm -r "$faux"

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

# --- un conteneur sans privilège : son trafic sort par un relais, programme ordinaire du portable ---
if command -v slirp4netns > /dev/null && [ -c /dev/net/tun ]; then
  sorti() { ip -j -s link show "$1" | python3 -c "import json,sys; print(json.load(sys.stdin)[0][\"stats64\"][\"tx\"][\"packets\"])"; }
  f="$(mktemp -u)"; mkfifo "$f.ns" "$f.pret"
  unshare --user --map-root-user --net -- bash -c "echo ici > $f.ns; read -r _ < $f.pret; sleep 60" & conteneur=$!
  read -r _ < "$f.ns"
  slirp4netns --configure --mtu=65520 --disable-host-loopback --ready-fd=3 "$conteneur" tap0 3> "$f.pret" > /dev/null 2>&1 & relais=$!
  sleep 1
  du_conteneur() { nsenter -t "$conteneur" -U -n --preserve-credentials python3 -c "import socket,sys; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.sendto(b\"x\", (sys.argv[1], 4000))" "$1"; sleep 0.5; }
  echo "Un conteneur sans privilège (relais slirp4netns) :"
  avant="$(sorti wlfaux)"; du_conteneur 10.9.9.9
  [ "$(sorti wlfaux)" = "$avant" ] && printf "  ok   %-36s %s\n" "conteneur, hors tunnel" "refusé" || { printf "  RATÉ %-36s sort\n" "conteneur, hors tunnel"; kill "$conteneur" "$relais" "$invite"; exit 1; }
  avant="$(sorti maison)"; du_conteneur 10.8.8.9
  [ "$(sorti maison)" -gt "$avant" ] && printf "  ok   %-36s %s\n" "conteneur, vers le tunnel" "sort" || { printf "  RATÉ %-36s\n" "conteneur, vers le tunnel"; kill "$conteneur" "$relais" "$invite"; exit 1; }
  kill "$conteneur" "$relais" 2>/dev/null || true; rm -f "$f.ns" "$f.pret"
else
  echo "Un conteneur sans privilège : NON ESSAYÉ (il faut slirp4netns et /dev/net/tun)."
fi

# --- la pause du coupe-circuit : tout sort ; ce qui traverse reste refusé ; la reprise et le rechargement referment ---
nft add element inet igor_coupe_circuit pause "{ \"wlfaux\" }"
echo "Coupe-circuit en pause (« igor-tunnel pause ») :"; essayer pause
transit "invité, hors tunnel, en pause" 10.9.9.9 1
# La vraie commande de reprise du module (son « systemctl » est remplacé : il n y a pas de tunnel à relancer ici).
faux="$(mktemp -d)"; printf "#!/bin/sh\necho \"\$*\" >> %s/appels\n" "$faux" > "$faux/systemctl"; chmod +x "$faux/systemctl"
PATH="$faux:$PATH" bash "$REPRENDRE"
grep -q "^start wg-quick-maison.service" "$faux/appels" || { echo "  RATÉ la reprise ne relance pas le tunnel"; exit 1; }
rm -f "$faux/systemctl" "$faux/appels"; rmdir "$faux"
echo "Après la reprise (la vraie commande) :"; essayer ferme epingle
# La relance du tunnel (« igor-tunnel relance », le bouton « Réessayer »), la vraie commande : au moment même où le
# tunnel redémarre, le coupe-circuit est fermé, même si une liste était restée ouverte ; portail en cours, elle ne fait rien.
faux="$(mktemp -d)"
cat > "$faux/systemctl" <<FIN
#!/bin/sh
case "\$1" in
  is-active) [ -e $faux/portail ] && [ "\$2" = igor-portail.service ] && echo active || echo inactive ;;
  restart) echo "\$*" >> $faux/appels; nft list set inet igor_coupe_circuit portail >> $faux/listes; nft list set inet igor_coupe_circuit pause >> $faux/listes ;;
esac
FIN
chmod +x "$faux/systemctl"
nft add element inet igor_coupe_circuit pause "{ \"wlfaux\" }"; nft add element inet igor_coupe_circuit portail "{ \"wlfaux\" timeout 130s }"
touch "$faux/portail"; PATH="$faux:$PATH" bash "$RELANCER" > /dev/null
[ ! -e "$faux/appels" ] && printf "  ok   %s\n" "relance pendant un portail : rien" || { echo "  RATÉ la relance touche au tunnel pendant un portail"; exit 1; }
rm "$faux/portail"; PATH="$faux:$PATH" bash "$RELANCER"
[ "$(cat "$faux/appels")" = "restart wg-quick-maison.service" ] && ! grep -q elements "$faux/listes" && printf "  ok   %s\n" "pendant la relance, les deux listes sont vides" || { echo "  RATÉ le coupe-circuit est entrouvert pendant la relance"; exit 1; }
echo "Après la relance (la vraie commande) :"; essayer ferme epingle
# Sans les règles, la relance ne touche pas au tunnel.
rm "$faux/appels"; nft list ruleset > "$faux/regles"; nft delete table inet igor_coupe_circuit
PATH="$faux:$PATH" bash "$RELANCER" 2> /dev/null && { echo "  RATÉ la relance réussit sans coupe-circuit"; exit 1; }
[ ! -e "$faux/appels" ] && printf "  ok   %s\n" "sans les règles, elle ne touche pas au tunnel" || { echo "  RATÉ le tunnel redémarre sans coupe-circuit"; exit 1; }
nft -f "$faux/regles"; rm -r "$faux"
nft add element inet igor_coupe_circuit pause "{ \"wlfaux\" }"
nft delete table inet igor_coupe_circuit; nft -f "$REGLES"
echo "En pause, puis règles rechargées (comme à un redémarrage) :"; essayer ferme
kill "$invite"
echo "Tout est conforme."
'

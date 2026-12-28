#!/usr/bin/env bash
# Essai de Whonix sur le portable, sans KVM ni image de Whonix (rien ne touche le réseau de la machine).
#
# 1. Le coupe-circuit de tunnel.nix, avec Whonix, ne gagne qu une ligne : le pont interne vers lui-même (pour
#    « br_netfilter »). Sans Whonix, elle n existe pas.
# 2. Les lignes de commande de QEMU et les bacs systemd, relus tels que le module les produit : ce qui doit y
#    être (filtre d'appels système, compte sans droits, système en lecture seule…) et ce qui ne doit pas (appareil USB,
#    partage de dossier, port série relié à quelque chose, son audible, presse-papiers, carte réseau hors du réseau interne pour un poste).
# 3. Les vraies règles nftables (coupe-circuit + Whonix), chargées dans un vrai noyau, dans un réseau isolé avec
#    de fausses interfaces : un pont « wx-int », une fausse passerelle et deux faux postes (chacun dans son propre
#    réseau), un faux tunnel « maison », un faux Wi-Fi. On y vérifie : poste → passerelle accepté ; poste → portable,
#    poste → dehors (par le tunnel ou à découvert), poste → poste refusés ; le compte de la passerelle ne sort que
#    par « maison » ; les comptes des postes ne sortent pas du tout ; tunnel coupé → rien ; pendant une pause du
#    coupe-circuit, le reste du portable sort et Whonix ne sort pas du tout. Le réseau interne est essayé deux
#    fois, sans puis avec « br_netfilter » : mêmes résultats. Chaque refus a son témoin : sans les tables de
#    Whonix, le même paquet passe (l'essai sait donc voir une fuite).
# 4. Le vrai script du réseau interne et le vrai QEMU du module, lancés sous les comptes sans droits, en émulation
#    (pas de KVM ici) avec un disque vide : QEMU accepte la ligne, se branche sur sa carte sans aucun droit (et pas
#    sur celle d'une autre machine), son filtre d'appels système est actif ; sa prise d'affichage s'ouvre à votre
#    compte, pas au compte d'une autre machine ni à un compte quelconque.
# 5. La vraie commande igor-whonix-installer, dans un dossier à part : elle range une image saine avec les bons
#    droits, et refuse une image qui s'appuie sur un autre fichier, un fichier qui n'est pas du qcow2, un lien.
#
# À lancer en root, depuis n'importe où :
#   sudo nix shell nixpkgs#nftables nixpkgs#python3 nixpkgs#iproute2 nixpkgs#util-linux nixpkgs#jq -c bash nixos/essai-whonix.sh
#
# Ce que cet essai ne dit pas : rien n'a démarré avec KVM, aucune image de Whonix n'a été lancée, Tor n'a pas
# tourné ; les bacs systemd sont relus, pas exécutés (pas de systemd ici) ; la fenêtre (SPICE) n'a pas été
# ouverte ; polkit est essayé à part (essai-whonix-droits.nix) ; avec « br_netfilter », le filtre « chemin de retour » du pare-feu de NixOS
# n'est pas chargé ici ; les fausses interfaces sont des « veth », pas des « tap » (sauf au point 4)
# et le faux tunnel n'est pas WireGuard. La liste des essais à faire sur le vrai portable est dans WHONIX.md.
set -euo pipefail
cd "$(dirname "$0")/.."

T="$(mktemp -d)"
trap 'rm -rf -- "$T"' EXIT
exemple="path:$PWD#nixosConfigurations.exemple"
# La machine d'exemple, pour l'essai : deux postes (pour essayer poste → poste), faux tunnel du genre « veth ».
variante() { # réglages Nix en plus, attribut
  nix eval "${@:3}" --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ ({ lib, ... }: { $1 }) ]; }).config.$2"
}
essai="igor.tunnel.genreInterface = \"veth\"; igor.portable.whonix.postes = 2;"

# ---------- 1. le coupe-circuit n'est pas touché ----------
echo "Le coupe-circuit :"
variante "igor.portable.whonix.enable = true;" networking.nftables.tables.igor_coupe_circuit.content --raw > "$T/avec"
variante "igor.portable.whonix.enable = lib.mkForce false;" networking.nftables.tables.igor_coupe_circuit.content --raw > "$T/sans"
# Une seule ligne de plus avec Whonix, la première de la chaîne « transit » : ce qui entre ET sort par le pont
# interne, entre adresses du réseau interne (ce qui ne quitte donc pas le portable). Elle ne sert que si le module
# « br_netfilter » fait repasser les trames du pont devant le pare-feu des paquets ; sans Whonix, elle n existe pas.
INTERNE='iifname "wx-int" oifname "wx-int" ip saddr 10.152.128.0/18 ip daddr 10.152.128.0/18 accept'
sans_commentaires() { grep -v '^ *#' "$1" | grep -v '^ *$' | sed 's/^ *//'; }
[ -s "$T/sans" ] && ! grep -q 'wx-int' "$T/sans" || { echo "  RATÉ sans Whonix, le coupe-circuit nomme le pont de Whonix"; exit 1; }
[ "$(diff <(sans_commentaires "$T/sans") <(sans_commentaires "$T/avec") | grep '^[<>]')" = "> $INTERNE" ] \
  || { echo "  RATÉ avec Whonix, le coupe-circuit change d autre chose que la ligne du réseau interne :"; diff <(sans_commentaires "$T/sans") <(sans_commentaires "$T/avec"); exit 1; }
[ "$(sans_commentaires "$T/avec" | grep -A2 '^chain transit' | sed -n 3p)" = "$INTERNE" ] || { echo "  RATÉ la ligne du réseau interne n est pas la première de « transit »"; exit 1; }
echo "  ok   le coupe-circuit, avec Whonix : une seule ligne de plus (le pont interne vers lui-même, adresses internes)"
[ "$(variante "igor.portable.whonix.enable = true;" networking.nftables.tables.igor_whonix_pont.family --raw)" = bridge ] \
  && [ "$(variante "igor.portable.whonix.enable = true;" networking.nftables.tables.igor_whonix_pont.name --raw)" = igor_whonix ] \
  || { echo "  RATÉ la table du pont n'est pas « bridge igor_whonix »"; exit 1; }
{
  echo "table inet igor_coupe_circuit {"; variante "$essai" networking.nftables.tables.igor_coupe_circuit.content --raw; echo "}"
} > "$T/coupe-circuit.nft"
{
  echo "table inet igor_whonix {"; variante "$essai" networking.nftables.tables.igor_whonix.content --raw; echo "}"
  echo "table bridge igor_whonix {"; variante "$essai" networking.nftables.tables.igor_whonix_pont.content --raw; echo "}"
} > "$T/whonix.nft"
# Dans la table « inet » de Whonix, trois acceptations : le compte de la passerelle vers le tunnel, la même chose une
# fois chiffrée par WireGuard (reconnue à sa marque), et la même ligne
# du réseau interne, en tête de sa chaîne « transit ».
[ "$(sed -n '/^table inet igor_whonix/,/^table bridge/p' "$T/whonix.nft" | grep -v '^ *#' | grep -c ' accept$')" = 3 ] \
  && [ "$(sed -n '/^table inet igor_whonix/,/^table bridge/p' "$T/whonix.nft" | sans_commentaires /dev/stdin | grep -A2 '^chain transit' | sed -n 3p)" = "$INTERNE" ] \
  || { echo "  RATÉ la table de Whonix accepte autre chose que la passerelle vers le tunnel et le réseau interne vers lui-même"; exit 1; }
echo "  ok   Whonix n'accepte que trois choses : la passerelle vers le tunnel, son enveloppe chiffrée, le réseau interne vers lui-même"

# ---------- 2. les lignes de commande de QEMU et les bacs ----------
variante "igor.portable.whonix.postes = 2;" igor.portable.whonix.essai --json --apply 'e: { inherit (e) lignes bacs comptes groupes groupesUtilisateur conflits; }' > "$T/defaut.json"
variante "igor.portable.whonix.pressePapiers = true; igor.portable.whonix.son = true;" igor.portable.whonix.essai --json --apply 'e: { inherit (e) lignes bacs comptes; }' > "$T/options.json"
echo "Les lignes de commande de QEMU et les bacs :"
python3 - "$T/defaut.json" "$T/options.json" nixos/whonix-officiel.json <<'PY'
import collections, json, sys
defaut, options, officiel = (json.load(open(f)) for f in sys.argv[1:4])
rate = False
def dit(ok, quoi):
    global rate
    rate |= not ok
    print("  %-4s %s" % ("ok" if ok else "RATÉ", quoi))

def valeurs(ligne, option):
    return [ligne[i + 1] for i, a in enumerate(ligne[:-1]) if a == option]

INTERDITS = ["usb-", "usb=on", "9p", "virtfs", "virtiofs", "vhost-user", "fsdev", "hostfwd", "guestfwd", "smb=", "tftp=",
             "vnc", "gdbstub", "-s ", "pcspk", "floppy", "cdrom", "hostdev", "vfio", "scsi-block", "qmp", "telnet", "tcp:"]
for nom, ligne in sorted(defaut["lignes"].items()):
    texte = " ".join(ligne).lower().replace(",usb=off,", ",")
    poste = nom.startswith("poste-")
    dit("-nodefaults" in ligne and "-no-user-config" in ligne, f"{nom} : aucun périphérique par défaut")
    bac = valeurs(ligne, "-sandbox")
    dit(len(bac) == 1 and bac[0].startswith("on,") and all(x in bac[0] for x in
        ("obsolete=deny", "elevateprivileges=deny", "spawn=deny", "resourcecontrol=deny")), f"{nom} : filtre d'appels système de QEMU, complet")
    dit(not [x for x in INTERDITS if x in texte], f"{nom} : ni USB, ni partage de dossier, ni renvoi de port, ni VNC, ni prise TCP"
        + "".join(" [" + x + "]" for x in INTERDITS if x in texte))
    # La liste FERMÉE des options, et combien de fois chacune : une option de trop (« -smbios », un second « -cpu ») se voit.
    compte_options, i, inattendu = collections.Counter(), 1, []
    while i < len(ligne):
        if not ligne[i].startswith("-"): inattendu.append(ligne[i])
        compte_options[ligne[i]] += 1
        i += 1 if ligne[i] in ("-nodefaults", "-no-user-config") else 2
    reseau = 2 if nom == "passerelle" else 1
    permis = {o: 1 for o in ("-name", "-nodefaults", "-no-user-config", "-sandbox", "-machine", "-cpu", "-m", "-smp", "-uuid", "-rtc", "-boot",
        "-display", "-parallel", "-drive", "-spice", "-audiodev", "-monitor")}
    permis.update({"-object": 2, "-chardev": 2, "-global": 4, "-netdev": reseau, "-device": 17 + 2 * (reseau - 1)})
    dit(dict(compte_options) == permis and not inattendu, f"{nom} : ces options-là et aucune autre"
        + "".join(f" [{o} : {compte_options[o]} au lieu de {permis.get(o, 0)}]" for o in sorted(set(permis) | set(compte_options)) if compte_options[o] != permis.get(o, 0)))
    dit(valeurs(ligne, "-object") == ["memory-backend-ram,id=pc.ram,size=1908M", "rng-random,id=hasard,filename=/dev/random"], f"{nom} : mémoire et hasard, comme Whonix")
    # Le matériel que voit l'invité : celui de Whonix, exactement (whonix-officiel.json).
    ref = officiel["passerelle" if nom == "passerelle" else "poste"]
    appareils = [json.loads(v) for v in valeurs(ligne, "-device")]
    vus = [{c: v for c, v in a.items() if c not in ("mac", "guid", "netdev", "chardev", "drive", "audiodev", "rng")} for a in appareils]
    trier = lambda l: sorted(json.dumps(a, sort_keys=True) for a in l)
    dit(trier(vus) == trier(ref["device"]), f"{nom} : les {len(vus)} périphériques de Whonix, aux mêmes places, et eux seuls")
    for a in set(trier(vus)) ^ set(trier(ref["device"])): print("         écart :", a)
    seul = lambda o: (valeurs(ligne, o) or [""])[0]
    dit(sorted(x for x in seul("-machine").split(",") if x not in ("q35", "accel=kvm")) == ref["machine"] and {"q35", "accel=kvm"} <= set(seul("-machine").split(",")) and seul("-cpu") == ref["cpu"]
        and seul("-smp") == ref["smp"] and seul("-rtc") == ref["rtc"] and seul("-boot") == ref["boot"]
        and int(seul("-m")[:-1]) * 1024 == ref["memoireKio"] and sorted(valeurs(ligne, "-global")) == ref["global"],
        f"{nom} : carte mère, processeur, cœurs, mémoire et horloges de Whonix")
    dit(seul("-uuid") == "@uuid@" and [a["mac"] for a in appareils if "mac" in a] == ["@mac1@", "@mac2@"][:len(valeurs(ligne, "-netdev"))]
        and [a["guid"] for a in appareils if "guid" in a] == ["auto"], f"{nom} : identifiant et adresses matérielles tirés au lancement, aucun en dur")
    dit("-serial" not in ligne and valeurs(ligne, "-chardev") == ["null,id=serie", "spicevmc,id=agent,name=vdagent"] and valeurs(ligne, "-parallel") == ["none"]
        and valeurs(ligne, "-display") == ["none"], f"{nom} : port série branché sur rien, ni port parallèle, ni écran hors de la prise locale")
    dit(valeurs(ligne, "-audiodev") == ["none,id=son"] and "duplex" not in texte and "micro" not in texte, f"{nom} : la carte son ne mène nulle part, pas de micro")
    spice = valeurs(ligne, "-spice")
    dit(len(spice) == 1 and spice[0].startswith(f"unix=on,addr=/run/igor-whonix/{nom}/ecran.sock,") and "port=" not in spice[0]
        and "disable-copy-paste=on" in spice[0] and "disable-agent-file-xfer=on" in spice[0],
        f"{nom} : fenêtre par une prise locale, sans presse-papiers ni transfert de fichiers")
    reseaux = valeurs(ligne, "-netdev")
    interne = "wx-gw" if nom == "passerelle" else "wx-modele" if nom == "modele" else "wx-p" + nom[-1]
    tap = f"tap,id=interne,ifname={interne},script=no,downscript=no,vhost=off,vnet_hdr=off"
    if nom == "passerelle":
        dit(reseaux == ["user,id=externe,ipv6=off", tap], f"{nom} : carte externe sans renvoi de port, puis carte interne ({interne})")
    else:
        dit(reseaux == [tap] and "-nic" not in ligne, f"{nom} : une seule carte réseau, sur le réseau interne ({interne})")
    disques = valeurs(ligne, "-drive")
    voulu = {"passerelle": "/var/lib/igor/whonix/passerelle.qcow2", "modele": "/var/lib/igor/whonix/poste.qcow2"}.get(nom, "/tmp/surcouche.qcow2")
    dit(disques == [f"file={voulu},format=qcow2,if=none,id=disque,discard=unmap"] and "-blockdev" not in ligne and "-hda" not in ligne,
        f"{nom} : un seul disque, {voulu}" + (" (la surcouche en mémoire, jamais le modèle)" if poste else ""))
    moniteur = valeurs(ligne, "-monitor")
    dit(moniteur == (["none"] if poste else [f"unix:/run/igor-whonix-{nom}/moniteur.sock,server=on,wait=off"]),
        f"{nom} : " + ("pas de moniteur" if poste else "moniteur sur une prise locale fermée (pour éteindre proprement)"))

    b = defaut["bacs"]["igor-whonix-" + nom]
    compte = defaut["comptes"][nom]
    autres = [m for m in defaut["lignes"] if m != nom]
    dit(b["User"] == compte["nom"] and compte["uid"] not in (0, None) and b["User"] != "root"
        and not [m for m in autres if defaut["comptes"][m]["uid"] == compte["uid"] or defaut["comptes"][m]["nom"] == compte["nom"]],
        f"{nom} : lancé sous un compte sans droits à elle seule ({compte['nom']}), jamais root")
    ecrans = {m: defaut["bacs"]["igor-whonix-" + m]["Group"] for m in defaut["lignes"]}
    dit(b["Group"] == "igor-whonix-ecran-" + nom and not [m for m in autres if ecrans[m] == b["Group"]]
        and not [g for g in b["SupplementaryGroups"] if g in ecrans.values()]
        and sorted(defaut["groupesUtilisateur"]) == sorted(ecrans.values())
        and b["UMask"] == "0007" and b["RuntimeDirectoryMode"] == "0750",
        f"{nom} : sa prise d'affichage a son propre groupe (vous y êtes, aucune autre machine)")
    dit(all(("-/run/igor-whonix/" + m) in b["InaccessiblePaths"] for m in autres)
        and ("-/run/igor-whonix/" + nom) not in b["InaccessiblePaths"],
        f"{nom} : les dossiers des prises des autres machines lui sont cachés (complément)")
    if poste:
        dit(defaut["conflits"]["igor-whonix-" + nom] == ["igor-whonix-modele.service"],
            f"{nom} : jamais en même temps que le modèle ouvert en écriture (Conflicts)")
    dit(b["NoNewPrivileges"] is True and b["CapabilityBoundingSet"] == "" and b["AmbientCapabilities"] == "" and b["RestrictSUIDSGID"] is True,
        f"{nom} : aucune capacité, aucune montée en droits")
    dit(b["ProtectSystem"] == "strict" and b["ProtectHome"] is True and "-/etc/igor" in b["InaccessiblePaths"],
        f"{nom} : système en lecture seule ; ni /home, ni /root, ni /run/user, ni /etc/igor")
    dit(b["DevicePolicy"] == "closed" and sorted(b["DeviceAllow"]) == ["/dev/kvm rw", "/dev/net/tun rw"],
        f"{nom} : pour tout périphérique de l'hôte, /dev/kvm et /dev/net/tun")
    dit(all(b[k] is True for k in ("ProtectKernelTunables", "ProtectKernelModules", "ProtectKernelLogs", "ProtectControlGroups",
        "RestrictNamespaces", "LockPersonality", "PrivateIPC")) and b["ProtectProc"] == "invisible" and b["KeyringMode"] == "private",
        f"{nom} : noyau, autres processus, trousseau et espaces de noms fermés")
    if poste:
        dit(b.get("ReadWritePaths") is None and b["ReadOnlyPaths"] == ["/var/lib/igor/whonix"]
            and "-/var/lib/igor/whonix/passerelle.qcow2" in b["InaccessiblePaths"] and b["SupplementaryGroups"] == ["kvm", "igor-whonix-poste"]
            and any(t.startswith("/tmp:") and "size=" in t and "noexec" in t for t in b["TemporaryFileSystem"]),
            f"{nom} : n'écrit que dans sa surcouche en mémoire (bornée) ; images en lecture seule, celle de la passerelle invisible")
    else:
        image = "/var/lib/igor/whonix/" + ("passerelle" if nom == "passerelle" else "poste") + ".qcow2"
        dit(b["ReadWritePaths"] == [image, f"/run/igor-whonix-{nom}"] and b["PrivateTmp"] is True,
            f"{nom} : n'écrit que son image et sa prise d'extinction")

for nom, ligne in sorted(options["lignes"].items()):
    texte = " ".join(ligne)
    dit("disable-copy-paste" not in texte and "disable-agent-file-xfer=on" in texte and "name=vdagent" in texte,
        f"{nom}, presse-papiers demandé : ouvert, toujours sans transfert de fichiers")
    dit(valeurs(ligne, "-audiodev") == ["spice,id=son"] and "hda-output" in texte and "hda-duplex" not in texte and "hda-micro" not in texte,
        f"{nom}, son demandé : en sortie seulement, pas de micro")
sys.exit(1 if rate else 0)
PY

# La règle polkit (relue, pas exécutée) : les unités de la passerelle et des postes, « start » et « stop », votre
# compte ; jamais le modèle ; et elle disparaît avec « demarrerSansMotDePasse = false ».
variante "igor.portable.whonix.postes = 2;" security.polkit.extraConfig --raw > "$T/polkit"
variante "igor.portable.whonix.demarrerSansMotDePasse = false;" security.polkit.extraConfig --raw > "$T/polkit-ferme"
grep -q '"igor-whonix-passerelle.service","igor-whonix-poste-1.service","igor-whonix-poste-2.service"' "$T/polkit" && ! grep -q 'igor-whonix-modele' "$T/polkit" \
  && grep -q 'geste == "start" || geste == "stop"' "$T/polkit" && grep -q 'subject.local && subject.active' "$T/polkit" \
  || { echo "  RATÉ la règle polkit n'est plus celle attendue"; exit 1; }
grep -q 'igor-whonix' "$T/polkit-ferme" && { echo "  RATÉ « demarrerSansMotDePasse = false » laisse une règle polkit pour Whonix"; exit 1; }
echo "  ok   polkit : démarrer et arrêter la passerelle et les postes, rien d'autre ; « demarrerSansMotDePasse = false » retire la règle"

# ---------- 3. les règles, dans un vrai noyau ----------
cat > "$T/emettre.py" <<'PY'
# Envoie un paquet UDP ; 0 : parti, 1 : refusé sur place.
import os, socket, sys
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM if len(sys.argv) > 3 else socket.SOCK_DGRAM)
s.settimeout(1)
if os.environ.get("SOURCE"):
    s.bind((os.environ["SOURCE"], 0))
try:
    s.connect((sys.argv[1], int(sys.argv[2]))) if len(sys.argv) > 3 else s.sendto(b"igor", (sys.argv[1], int(sys.argv[2])))
except (socket.timeout, ConnectionRefusedError):
    sys.exit(0)
except OSError:
    sys.exit(1)
PY
cat > "$T/ecouter.py" <<'PY'
# Attend un paquet UDP sur le port 4000 pendant 1,5 s ; 0 : reçu.
import socket, sys
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.bind(("0.0.0.0", 4000)); s.settimeout(1.5)
try:
    s.recvfrom(100)
except socket.timeout:
    sys.exit(1)
PY
chmod -R a+rX "$T"

cat > "$T/reseau.sh" <<'SH'
set -euo pipefail
T="$1"
PASSERELLE=791; MODELE=793; POSTE=794; POSTE2=795   # les comptes du module (vérifiés ci-dessous)
grep -q "meta skuid $PASSERELLE oifname \"maison\" meta oifkind \"veth\" accept" "$T/whonix.nft" && grep -q "meta skuid { $MODELE, $POSTE, $POSTE2 }" "$T/whonix.nft" \
  || { echo "  RATÉ les numéros de compte de l essai ne sont plus ceux du module"; exit 1; }
vivants=()
trap 'for p in "${vivants[@]}"; do kill "$p" 2>/dev/null || true; done' EXIT
sysctl -qw net.ipv6.conf.all.disable_ipv6=1 net.ipv6.conf.default.disable_ipv6=1 2>/dev/null || true   # pas de bruit dans les compteurs
ip link set lo up
for n in maison wlfaux; do ip link add "$n" type veth peer name "${n}p"; ip link set "$n" up; ip link set "${n}p" up; done
ip addr add 10.8.8.2/24 dev maison; ip neigh add 10.8.8.9 lladdr 02:00:00:00:00:01 dev maison
ip addr add 10.9.9.2/24 dev wlfaux; ip neigh add 10.9.9.9 lladdr 02:00:00:00:00:02 dev wlfaux
# Une adresse publique (de documentation) au bout du tunnel : un relais Tor. 10.8.8.9, elle, joue le réseau de la maison.
ip route add 203.0.113.0/24 dev maison; ip neigh add 203.0.113.9 lladdr 02:00:00:00:00:01 dev maison
# Des plages réservées qui ne sont pas « privées » au sens courant (essais de réseau, opérateurs) : par le tunnel aussi.
for plage in 198.18.0.0/15 192.0.0.0/24 100.64.0.0/10; do ip route add "$plage" dev maison; done

# Le pont, sans adresse, et trois machines : la passerelle et deux postes, chacune dans son propre réseau.
ip link add wx-int address 02:00:00:00:10:01 type bridge stp_state 0; ip link set wx-int up
MACPONT="$(ip -j link show wx-int | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["address"])')"
machine() { # nom, interface côté pont, adresse, isolée
  unshare -n sleep 300 & local pid=$!; vivants+=("$pid"); sleep 0.2
  ip link add "$2" type veth peer name eth0 netns "$pid"
  ip link set "$2" master wx-int; bridge link set dev "$2" isolated "$4"; ip link set "$2" up
  nsenter -t "$pid" -n sh -c "sysctl -qw net.ipv6.conf.all.disable_ipv6=1 2>/dev/null || true; ip link set lo up; ip addr add $3/24 dev eth0; ip link set eth0 up
    for a in 10.8.8.2 10.8.8.9 10.9.9.9; do ip route add \$a dev eth0; ip neigh add \$a lladdr $MACPONT dev eth0; done"
  eval "$1=$pid"
}
# Chaque machine connaît d avance l adresse matérielle du pont et s en sert comme d une route vers le portable,
# le tunnel et le dehors : c est ce que ferait un invité malveillant.
machine gw wx-gw 10.152.152.10 off
machine p1 wx-p1 10.152.152.11 on
machine p2 wx-p2 10.152.152.12 on
# Un poste qui se donnerait en plus une adresse hors du réseau interne (la passerelle ne trie pas ses arrivées ici).
dans() { local pid="$1"; shift; nsenter -t "$pid" -n "$@"; }
dans "$p1" ip addr add 192.0.2.77/32 dev eth0
dans "$gw" sysctl -qw net.ipv4.conf.all.rp_filter=0 net.ipv4.conf.eth0.rp_filter=0
# Le portable, lui, se laisserait traverser et aurait une route vers le réseau interne : au pire.
sysctl -qw net.ipv4.ip_forward=1 net.ipv4.conf.all.rp_filter=0 net.ipv4.conf.wx-int.rp_filter=0
ip route add 10.152.152.0/24 dev wx-int
# Le cas ordinaire : les trames du pont ne repassent pas par le pare-feu des paquets (module « br_netfilter »
# absent, ou débranché). Le cas contraire est essayé plus bas.
BRNF=/proc/sys/net/bridge/bridge-nf-call-iptables
[ ! -e "$BRNF" ] || echo 0 > "$BRNF"

recus() { ip -j -s link show "$1" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["stats64"]["rx"]["packets"])'; }
rate() { printf "  RATÉ %-58s %s\n" "$1" "$2"; exit 1; }
bien() { printf "  ok   %-58s %s\n" "$1" "$2"; }
# D une machine à une autre (ou au portable : « ici ») : le paquet est-il REÇU ?
recu() { # source, destination, adresse
  if [ "$2" = ici ]; then python3 "$T/ecouter.py" & else dans "$2" python3 "$T/ecouter.py" & fi
  local e=$!; sleep 0.3
  dans "$1" python3 "$T/emettre.py" "$3" 4000 || true
  wait "$e"
}
joint() { if recu "$2" "$3" "$4"; then bien "$1" "reçu"; else rate "$1" "perdu"; fi; }
jamais() { if recu "$2" "$3" "$4"; then rate "$1" "REÇU"; else bien "$1" "refusé"; fi; }
# D une machine vers le dehors, à travers le portable : arrive-t-il au bout du faux tunnel ou du faux Wi-Fi ?
traverse() { # source, adresse, bout
  local avant; avant="$(recus "$3")"
  dans "$1" python3 "$T/emettre.py" "$2" 4000 || true
  sleep 0.3
  [ "$(recus "$3")" -gt "$avant" ]
}
passe() { if traverse "$2" "$3" "$4"; then bien "$1" "traverse"; else rate "$1" "perdu"; fi; }
bloque() { if traverse "$2" "$3" "$4"; then rate "$1" "TRAVERSE"; else bien "$1" "refusé"; fi; }
# Un programme du portable, sous un compte donné : part-il ?
compte() { # numéro, adresse, port, [tcp]
  local n="$1"; shift
  setpriv --reuid "$n" --regid "$n" --clear-groups python3 "$T/emettre.py" "$@"
}
sort() { # nom, bout où il doit arriver, compte, adresse, port…
  local nom="$1" bout="$2" avant; avant="$(recus "$2")"; shift 2
  compte "$@" || rate "$nom" "refusé"
  sleep 0.2; [ "$(recus "$bout")" -gt "$avant" ] || rate "$nom" "perdu"
  bien "$nom" "sort"
}
reste() { local nom="$1"; shift; if compte "$@"; then rate "$nom" "SORT"; else bien "$nom" "refusé"; fi; }

# --- les témoins : coupe-circuit seul, sans les tables de Whonix, ces paquets passent ---
nft -f "$T/coupe-circuit.nft"
echo "Témoins (coupe-circuit seul, sans les tables de Whonix : ce que l essai doit savoir voir) :"
joint  "poste → portable"                        "$p1" ici 10.8.8.2
passe  "poste → dehors, par le tunnel (sans Tor)" "$p1" 10.8.8.9 maisonp
bridge link set dev wx-p1 isolated off; bridge link set dev wx-p2 isolated off
joint  "poste → poste, isolation du pont retirée" "$p1" "$p2" 10.152.152.12
bridge link set dev wx-p1 isolated on; bridge link set dev wx-p2 isolated on
python3 "$T/ecouter.py" & e=$!; sleep 0.3; compte "$PASSERELLE" 127.0.0.1 4000; wait "$e" && bien "compte de la passerelle → le portable lui-même" "reçu" || rate "compte de la passerelle → le portable lui-même" "perdu"
sort   "compte d un poste → tunnel" maisonp "$POSTE" 10.8.8.9 4000
sort   "compte de la passerelle → réseau de la maison" maisonp "$PASSERELLE" 10.8.8.9 443 tcp
sort   "compte de la passerelle → plage réservée (198.18)" maisonp "$PASSERELLE" 198.18.0.1 4000

# --- avec les tables de Whonix ---
nft -f "$T/whonix.nft"
interne() { # ce qui doit valoir avec ET sans « br_netfilter »
  joint  "poste → passerelle"                  "$p1" "$gw" 10.152.152.10
  joint  "passerelle → poste"                  "$gw" "$p1" 10.152.152.11
  joint  "second poste → passerelle"           "$p2" "$gw" 10.152.152.10
  jamais "poste → portable"                    "$p1" ici 10.8.8.2
  bloque "poste → dehors, par le tunnel"       "$p1" 10.8.8.9 maisonp
  bloque "poste → dehors, à découvert"         "$p1" 10.9.9.9 wlfauxp
  jamais "poste → poste"                       "$p1" "$p2" 10.152.152.12
  bridge link set dev wx-p1 isolated off; bridge link set dev wx-p2 isolated off
  jamais "poste → poste, isolation du pont retirée" "$p1" "$p2" 10.152.152.12
  bridge link set dev wx-p1 isolated on; bridge link set dev wx-p2 isolated on
  nft add element inet igor_coupe_circuit portail '{ "wlfaux" timeout 130s }'
  bloque "poste → dehors, portail ouvert"      "$p1" 10.9.9.9 wlfauxp
  jamais "poste → portable, portail ouvert"    "$p1" ici 10.8.8.2
  jamais "passerelle → portable"               "$gw" ici 10.8.8.2
  bloque "passerelle → dehors, par le pont"    "$gw" 10.8.8.9 maisonp
  bloque "passerelle → dehors à découvert, par le pont" "$gw" 10.9.9.9 wlfauxp
  nft flush set inet igor_coupe_circuit portail
}
echo "Les postes jetables et la passerelle, côté réseau interne :"
interne
SOURCE=192.0.2.77 joint "poste, adresse hors du réseau interne → passerelle (témoin : le pont seul la laisse)" "$p1" "$gw" 10.152.152.10
if [ -e "$BRNF" ]; then
  # Avec « br_netfilter » (Docker le charge, par exemple), les trames du pont repassent devant le pare-feu des
  # paquets, donc devant le coupe-circuit : la ligne du réseau interne les rend, et rien d autre ne s ouvre.
  echo 1 > "$BRNF"
  echo "Les mêmes, avec « br_netfilter » branché (le réseau interne marche, rien d autre ne s ouvre) :"
  interne
  SOURCE=192.0.2.77 jamais "poste, adresse hors du réseau interne → passerelle" "$p1" "$gw" 10.152.152.10
  # Sans la ligne du réseau interne, ce même paquet est perdu : c est bien elle qui le rend.
  nft -a list chain inet igor_coupe_circuit transit | sed -n 's/.*iifname "wx-int" oifname "wx-int".*# handle \([0-9]*\)$/\1/p' > "$T/poignee"
  [ -s "$T/poignee" ] || rate "la ligne du réseau interne" "absente du coupe-circuit chargé"
  nft delete rule inet igor_coupe_circuit transit handle "$(cat "$T/poignee")"
  jamais "témoin : sans la ligne dans le coupe-circuit, poste → passerelle" "$p1" "$gw" 10.152.152.10
  nft insert rule inet igor_coupe_circuit transit iifname "wx-int" oifname "wx-int" ip saddr 10.152.128.0/18 ip daddr 10.152.128.0/18 accept
  joint  "la ligne remise, poste → passerelle" "$p1" "$gw" 10.152.152.10
  echo 0 > "$BRNF"
else
  echo "(« br_netfilter » absent de ce noyau : son cas n est pas essayé.)"
fi
nft add element inet igor_coupe_circuit portail '{ "wlfaux" timeout 130s }'
echo "Le portable :"
reste  "portable → réseau interne"           0 10.152.152.11 4000
[ -z "$(ip -o addr show dev wx-int)" ] && bien "le pont n a aucune adresse" "" || rate "le pont a une adresse" ""
sort   "le reste du portable → tunnel"       maisonp 0 10.8.8.9 4000
sort   "le reste du portable, portail ouvert → web"  wlfauxp 0 10.9.9.9 443 tcp
echo "Le compte de la passerelle (c est par lui que Tor sort), portail ouvert :"
sort   "→ Internet, par le tunnel"           maisonp "$PASSERELLE" 203.0.113.9 9001 tcp
reste  "→ réseau de la maison, par le tunnel" "$PASSERELLE" 10.8.8.9 443 tcp
for a in 198.18.0.1 198.19.255.254 192.0.0.1 100.64.0.1 100.127.255.254 240.0.0.1; do
  reste "→ plage réservée, par le tunnel ($a)" "$PASSERELLE" "$a" 4000
done
reste  "→ dehors, hors tunnel (web)"         "$PASSERELLE" 10.9.9.9 443 tcp
reste  "→ dehors, hors tunnel (DNS)"         "$PASSERELLE" 10.9.9.9 53
reste  "→ le portable lui-même"              "$PASSERELLE" 127.0.0.1 4000
reste  "→ réseau interne"                    "$PASSERELLE" 10.152.152.11 4000
# L'enveloppe : ce que WireGuard envoie sur le Wi-Fi pour elle porte SON compte et la marque du tunnel. La maison (veth) de
# cet essai ne chiffre rien : on imite donc ce paquet (prise ouverte par le compte, marque posée par root).
enveloppe() { # adresse, port : envoyé avec la marque du tunnel ?
  python3 - "$PASSERELLE" "$MARQUE" "$1" "$2" <<'PY'
import os, socket, sys
compte, marque, adresse, port = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], int(sys.argv[4])
os.seteuid(compte); s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); os.seteuid(0)
s.setsockopt(socket.SOL_SOCKET, 36, marque)
try: s.sendto(b"x", (adresse, port))
except OSError: sys.exit(1)
PY
}
MARQUE="$(sed -n "s/.*meta skuid $PASSERELLE meta mark \([0-9]*\) .*/\1/p" "$T/whonix.nft")"
nft add element inet igor_coupe_circuit acces4 "{ 10.9.9.9 . 51820 }"
if enveloppe 10.9.9.9 51820; then bien "son paquet chiffré → le point d accès de la maison" "part"; else rate "son paquet chiffré → le point d accès de la maison" "REFUSÉ (Tor resterait à 5 %)"; fi
if enveloppe 10.9.9.9 51821; then rate "un paquet marqué → un autre port" "SORT"; else bien "un paquet marqué → un autre port" "refusé"; fi
if enveloppe 10.9.9.8 51820; then rate "un paquet marqué → une autre adresse" "SORT"; else bien "un paquet marqué → une autre adresse" "refusé"; fi
nft flush set inet igor_coupe_circuit acces4
nft flush set inet igor_coupe_circuit portail
reste  "→ dehors, hors tunnel, portail refermé" "$PASSERELLE" 10.9.9.9 443 tcp
echo "Les comptes des postes et du modèle (leur QEMU n ouvre aucune connexion) :"
for c in "$POSTE" "$POSTE2" "$MODELE"; do
  reste "compte $c → tunnel"                 "$c" 10.8.8.9 4000
  reste "compte $c → dehors"                 "$c" 10.9.9.9 443 tcp
  reste "compte $c → le portable lui-même"   "$c" 127.0.0.1 4000
done

echo "Tunnel coupé :"
ip link del maison
ip route add default via 10.9.9.9
reste  "compte de la passerelle → relais Tor"        "$PASSERELLE" 203.0.113.9 9001 tcp
reste  "compte de la passerelle → web"               "$PASSERELLE" 10.9.9.9 443 tcp
reste  "le reste du portable → dehors"               0 10.8.8.9 4000
bloque "poste → dehors"                              "$p1" 10.9.9.9 wlfauxp
joint  "poste → passerelle (réseau interne intact)"  "$p1" "$gw" 10.152.152.10
if [ -e "$BRNF" ]; then
  echo 1 > "$BRNF"
  bloque "poste → dehors, « br_netfilter » branché"           "$p1" 10.9.9.9 wlfauxp
  joint  "poste → passerelle, « br_netfilter » branché"       "$p1" "$gw" 10.152.152.10
  echo 0 > "$BRNF"
fi
# La pause du coupe-circuit (« igor-tunnel pause » : le tunnel est descendu, les cartes matérielles sont ouvertes).
# Le reste du portable sort à découvert ; Whonix, lui, ne sort PAS DU TOUT : Tor ne passe que par le tunnel.
echo "Pause du coupe-circuit (tunnel descendu) :"
nft add element inet igor_coupe_circuit pause '{ "wlfaux" }'
sort   "le reste du portable → dehors, à découvert"  wlfauxp 0 10.9.9.9 443 tcp
reste  "compte de la passerelle → relais Tor"        "$PASSERELLE" 203.0.113.9 9001 tcp
reste  "compte de la passerelle → web, à découvert"  "$PASSERELLE" 10.9.9.9 443 tcp
reste  "compte de la passerelle → DNS, à découvert"  "$PASSERELLE" 10.9.9.9 53
reste  "compte d un poste → dehors"                  "$POSTE" 10.9.9.9 443 tcp
bloque "poste → dehors"                              "$p1" 10.9.9.9 wlfauxp
bloque "passerelle → dehors, par le pont"            "$gw" 10.9.9.9 wlfauxp
nft flush set inet igor_coupe_circuit pause
reste  "pause finie : le reste du portable → dehors" 0 10.9.9.9 443 tcp
# Une interface d un autre genre simplement nommée « maison » ne rouvre rien.
ip route del default
ip link add maison link wlfaux type macvlan mode bridge; ip link set maison up
ip addr add 10.8.8.2/24 dev maison; ip neigh replace 10.8.8.9 lladdr 02:00:00:00:00:01 dev maison
ip route add 203.0.113.0/24 dev maison; ip neigh replace 203.0.113.9 lladdr 02:00:00:00:00:01 dev maison
reste  "compte de la passerelle, fausse « maison »"  "$PASSERELLE" 203.0.113.9 9001 tcp
bloque "poste → dehors, fausse « maison »"           "$p1" 10.8.8.9 wlfauxp
SH
unshare -n bash "$T/reseau.sh" "$T"

# ---------- 4. le vrai réseau interne et le vrai QEMU, en émulation ----------
construire() { nix build --no-link --print-out-paths "$@"; }
commandes="igor.portable.whonix.essai.commandes"
if monter="$(variante "igor.portable.whonix.postes = 2;" "$commandes.reseauMonter" --raw 2>/dev/null)" \
   && construire --impure --expr "((builtins.getFlake \"path:$PWD\").nixosConfigurations.exemple.extendModules { modules = [ { igor.portable.whonix.postes = 2; } ]; }).config.$commandes.reseauMonter" > /dev/null \
   && installer="$(construire "$exemple.config.$commandes.installer")" \
   && qemu="$(construire "$exemple.pkgs.qemu_kvm")"; then
  jq -c '.lignes' "$T/defaut.json" > "$T/lignes.json"
  # Chaque machine telle que systemd la lancerait : son compte, le groupe de sa prise d'affichage (un numéro de
  # groupe par NOM de groupe du module : deux machines au même groupe auraient ici le même numéro), ses groupes en plus.
  python3 - "$T/defaut.json" > "$T/machines" <<'PY'
import json, sys
e = json.load(open(sys.argv[1]))
fixes = {c["nom"]: c["uid"] for c in e["comptes"].values()}
fixes.update(e.get("groupes", {}))
ecrans = sorted({b["Group"] for b in e["bacs"].values()})
for nom in sorted(e["lignes"]):
    b = e["bacs"]["igor-whonix-" + nom]
    plus = [str(fixes[g]) for g in b["SupplementaryGroups"] if g != "kvm"]
    print(nom, fixes[b["User"]], 7900 + ecrans.index(b["Group"]), ",".join(plus) or "-", b["UMask"], b["RuntimeDirectoryMode"])
# Vous : le compte du bureau, avec les groupes que le module lui donne.
print("vous", 1000, 1000, ",".join(str(7900 + ecrans.index(g)) for g in e.get("groupesUtilisateur", ecrans) if g in ecrans) or "-", "-", "-")
PY
  cat > "$T/ouvrir.py" <<'PY'
# Se branche sur une prise locale ; 0 : branché, 1 : refusé.
import socket, sys
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
try:
    s.connect(sys.argv[1])
except OSError:
    sys.exit(1)
PY
  cat > "$T/qemu.sh" <<'SH'
set -euo pipefail
MONTER="$1"; QEMU="$2"; ORIGINE="$3"
# Un dossier à nous à la place de /tmp, /run et /var/lib : rien n est écrit ailleurs.
mount --make-rprivate /
mount --bind "$ORIGINE" /tmp; T=/tmp
mkdir -p "$T/run" "$T/var"; mount --bind "$T/run" /run; mount --bind "$T/var" /var/lib
rate() { printf "  RATÉ %s\n" "$1"; exit 1; }
bien() { printf "  ok   %s\n" "$1"; }
ip link set lo up
# « br_netfilter » branché ou non, le vrai script monte le réseau (les règles s en chargent : voir plus haut).
[ ! -e /proc/sys/net/bridge/bridge-nf-call-iptables ] || echo 1 > /proc/sys/net/bridge/bridge-nf-call-iptables
"$MONTER" || rate "le vrai script ne monte pas le réseau interne"
[ ! -e /proc/sys/net/bridge/bridge-nf-call-iptables ] || echo 0 > /proc/sys/net/bridge/bridge-nf-call-iptables
[ -z "$(ip -o addr show dev wx-int)" ] || rate "le pont a une adresse"
for n in wx-int wx-gw wx-p1 wx-p2 wx-modele; do [ ! -e /proc/sys/net/ipv6/conf/$n/disable_ipv6 ] || [ "$(cat /proc/sys/net/ipv6/conf/$n/disable_ipv6)" = 1 ] || rate "IPv6 reste ouvert sur $n"; done
iso() { bridge -d -j link show dev "$1" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["isolated"])'; }
[ "$(iso wx-p1)" = True ] && [ "$(iso wx-p2)" = True ] && [ "$(iso wx-modele)" = True ] && [ "$(iso wx-gw)" = False ] || rate "l isolation des postes dans le pont"
bien "le vrai script monte le pont sans adresse ni IPv6, postes isolés entre eux"

mkdir -p /var/lib/igor/whonix /run/igor-whonix-passerelle /run/igor-whonix-modele
"$QEMU/bin/qemu-img" create -q -f qcow2 /var/lib/igor/whonix/poste.qcow2 64M
"$QEMU/bin/qemu-img" create -q -f qcow2 /var/lib/igor/whonix/passerelle.qcow2 64M
chown 793:792 /var/lib/igor/whonix/poste.qcow2   # comme igor-whonix-installer : au compte du modèle, lisible du groupe des postes
chmod 0640 /var/lib/igor/whonix/poste.qcow2
chown 791:0 /var/lib/igor/whonix/passerelle.qcow2; chmod 0600 /var/lib/igor/whonix/passerelle.qcow2
chown 791 /run/igor-whonix-passerelle; chown 793 /run/igor-whonix-modele; chmod 0700 /run/igor-whonix-passerelle /run/igor-whonix-modele
chmod 1777 /tmp
# Ici, /dev/net/tun est réservé à root (sur NixOS il est ouvert à tous, et c est l appartenance de chaque carte qui
# décide) : on lui substitue, dans cet essai seulement, le même périphérique ouvert à tous.
if [ "$(stat -c %a /dev/net/tun)" != 666 ]; then
  mknod "$T/tun" c 10 200; chmod 666 "$T/tun"; mount --bind "$T/tun" /dev/net/tun
fi

fiche() { grep "^$1 " "$T/machines"; }   # nom, compte, groupe de l écran, groupes en plus, masque, droits du dossier
sous() { # nom de la machine (ou « vous »), commande… : lancée avec le compte et les groupes de cette machine
  local nom uid gid plus masque droits; read -r nom uid gid plus masque droits < <(fiche "$1"); shift
  if [ "$plus" = - ]; then setpriv --reuid "$uid" --regid "$gid" --clear-groups "$@"; else setpriv --reuid "$uid" --regid "$gid" --groups "$plus" "$@"; fi
}
[ "$(fiche poste-1 | cut -d" " -f2)" != "$(fiche passerelle | cut -d" " -f2)" ] || rate "le poste et la passerelle ont le même compte"
lancer() { # nom de la ligne, interface
  local nom="$1" carte="$2" pid uid gid plus masque droits autre
  read -r nom uid gid plus masque droits < <(fiche "$1")
  # Le dossier de la prise d affichage, comme systemd le crée (RuntimeDirectory) : au compte et au groupe de l unité.
  mkdir -p "/run/igor-whonix/$nom"; chown "$uid:$gid" "/run/igor-whonix/$nom"; chmod "$droits" "/run/igor-whonix/$nom"
  # La ligne du module, à ceci près : émulation au lieu de KVM (il n y en a pas ici), et peu de mémoire.
  mapfile -d '' -t ligne < <(python3 - "$T/lignes.json" "$nom" <<'PY'
import json, sys
ligne = json.load(open(sys.argv[1]))[sys.argv[2]]
for i, a in enumerate(ligne):
    if a == "-machine": ligne[i + 1] = ligne[i + 1].replace("accel=kvm", "accel=tcg")
    if a == "-cpu": ligne[i + 1] = "max"
    if a == "-m": ligne[i + 1] = "128M"
    if a.startswith("memory-backend-ram"): ligne[i] = "memory-backend-ram,id=pc.ram,size=128M"
ligne = [a.replace("@uuid@", "3f0c1d2e-0000-4000-8000-000000000001").replace("@mac1@", "52:54:00:00:00:01").replace("@mac2@", "52:54:00:00:00:02") for a in ligne]
sys.stdout.write("\0".join(ligne) + "\0")
PY
  )
  if [ "${nom#poste-}" != "$nom" ]; then   # chaque poste a son /tmp à lui (ici : on vide celui du poste d avant)
    rm -f /tmp/surcouche.qcow2
    sous "$nom" "$QEMU/bin/qemu-img" create -q -f qcow2 -F qcow2 -b /var/lib/igor/whonix/poste.qcow2 /tmp/surcouche.qcow2
  fi
  ( umask "$masque"; sous "$nom" --no-new-privs "${ligne[@]}" > "$T/qemu-$nom.log" 2>&1 ) &
  sleep 4
  pid="$(pgrep -n -U "$uid" -f "igor-whonix-$nom" || true)"
  [ -n "$pid" ] || { cat "$T/qemu-$nom.log"; rate "$nom : QEMU refuse sa ligne de commande"; }
  kill -0 "$pid" 2>/dev/null || { cat "$T/qemu-$nom.log"; rate "$nom : QEMU refuse sa ligne de commande"; }
  [ -S "/run/igor-whonix/$nom/ecran.sock" ] || { kill "$pid"; rate "$nom : pas de prise d affichage"; }
  [ "$(sed -n 's/^Seccomp:[[:space:]]*//p' "/proc/$pid/status")" = 2 ] || { kill "$pid"; rate "$nom : le filtre d appels système n est pas actif"; }
  [ "$(sed -n 's/^Uid:[[:space:]]*\([0-9]*\).*/\1/p' "/proc/$pid/status")" = "$uid" ] || { kill "$pid"; rate "$nom : mauvais compte"; }
  ls -l "/proc/$pid/fd" | grep -q /dev/net/tun || { kill "$pid"; rate "$nom : pas branché sur sa carte"; }
  ip -d link show "$carte" | grep -q "LOWER_UP" || { kill "$pid"; rate "$nom : la carte $carte n est pas tenue par QEMU"; }
  # La prise d affichage (écran ET clavier de la machine) : vous l ouvrez ; le QEMU d une AUTRE machine, non ; un
  # compte quelconque non plus.
  sous vous python3 "$T/ouvrir.py" "/run/igor-whonix/$nom/ecran.sock" || { kill "$pid"; rate "$nom : votre compte ne peut pas ouvrir sa fenêtre"; }
  for autre in $(cut -d" " -f1 "$T/machines"); do
    [ "$autre" != "$nom" ] && [ "$autre" != vous ] || continue
    if sous "$autre" python3 "$T/ouvrir.py" "/run/igor-whonix/$nom/ecran.sock"; then kill "$pid"; rate "$nom : le QEMU de « $autre » peut ouvrir sa prise d affichage (écran et clavier)"; fi
  done
  if setpriv --reuid 1001 --regid 1001 --clear-groups python3 "$T/ouvrir.py" "/run/igor-whonix/$nom/ecran.sock"; then kill "$pid"; rate "$nom : un compte quelconque ouvre sa prise d affichage"; fi
  kill "$pid"; while kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
  bien "$nom : le vrai QEMU (en émulation) accepte sa ligne sous le compte $uid, se branche sur $carte sans droit, filtre actif ; sa prise d affichage s ouvre à vous, à aucune autre machine"
}
lancer poste-1 wx-p1
lancer poste-2 wx-p2
lancer modele wx-modele
lancer passerelle wx-gw
# Le poste ne peut pas écrire le modèle, ni lire l image de la passerelle ; un autre compte ne se branche pas sur sa carte.
for p in poste-1 poste-2; do
  sous "$p" sh -c ': < /var/lib/igor/whonix/poste.qcow2' 2>/dev/null || rate "le compte de $p ne peut pas lire le modèle"
  sous "$p" sh -c ': >> /var/lib/igor/whonix/poste.qcow2' 2>/dev/null && rate "le compte de $p peut écrire le modèle"
  sous "$p" sh -c ': < /var/lib/igor/whonix/passerelle.qcow2' 2>/dev/null && rate "le compte de $p peut lire l image de la passerelle"
done
bien "les comptes des postes lisent le modèle, ne peuvent ni l écrire ni lire l image de la passerelle"
mapfile -d '' -t ligne < <(python3 -c 'import json,sys; l=json.load(open(sys.argv[1]))["poste-1"]; l=[a.replace("accel=kvm","accel=tcg").replace("@uuid@","3f0c1d2e-0000-4000-8000-000000000001").replace("@mac1@","52:54:00:00:00:01").replace("wx-p1","wx-gw") for a in l]; l[l.index("-cpu")+1]="max"; sys.stdout.write("\0".join(l)+"\0")' "$T/lignes.json")
if timeout 4 setpriv --reuid "$(fiche poste-1 | cut -d" " -f2)" --regid 792 --clear-groups "${ligne[@]}" > "$T/qemu-vol.log" 2>&1; [ $? = 124 ]; then rate "le compte d un poste se branche sur la carte de la passerelle"; fi
bien "le compte d un poste ne peut pas se brancher sur la carte de la passerelle"
mapfile -d '' -t ligne < <(python3 -c 'import json,sys; l=json.load(open(sys.argv[1]))["poste-1"]; l=[a.replace("accel=kvm","accel=tcg").replace("@uuid@","3f0c1d2e-0000-4000-8000-000000000001").replace("@mac1@","52:54:00:00:00:01").replace("wx-p1","wx-p2") for a in l]; l[l.index("-cpu")+1]="max"; sys.stdout.write("\0".join(l)+"\0")' "$T/lignes.json")
if timeout 4 setpriv --reuid "$(fiche poste-1 | cut -d" " -f2)" --regid 792 --clear-groups "${ligne[@]}" > "$T/qemu-vol.log" 2>&1; [ $? = 124 ]; then rate "le compte d un poste se branche sur la carte d un autre poste"; fi
bien "le compte d un poste ne peut pas se brancher sur la carte d un autre poste"
SH
  echo "Le vrai réseau interne et le vrai QEMU (émulation, disque vide) :"
  unshare -n -m bash "$T/qemu.sh" "$monter" "$qemu" "$T"

  # ---------- 5. igor-whonix-installer ----------
  cat > "$T/installer.sh" <<'SH'
set -euo pipefail
INSTALLER="$1"; QEMU="$2"; ORIGINE="$3"
mount --make-rprivate /
mount --bind "$ORIGINE" /tmp; T=/tmp
mkdir -p "$T/var2"; mount --bind "$T/var2" /var/lib
rate() { printf "  RATÉ %s\n" "$1"; exit 1; }
bien() { printf "  ok   %s\n" "$1"; }
I="$INSTALLER/bin/igor-whonix-installer"
"$QEMU/bin/qemu-img" create -q -f qcow2 "$T/saine.qcow2" 64M
printf secret > "$T/secret"
"$QEMU/bin/qemu-img" create -q -f qcow2 -F raw -b "$T/secret" "$T/appuyee.qcow2"
head -c 100000 /dev/zero > "$T/brute.img"
ln -s "$T/saine.qcow2" "$T/lien.qcow2"
"$I" poste "$T/saine.qcow2" > /dev/null || rate "une image saine est refusée"
[ "$(stat -c '%u:%g %a' /var/lib/igor/whonix/poste.qcow2)" = "793:792 640" ] || rate "droits du modèle : $(stat -c '%u:%g %a' /var/lib/igor/whonix/poste.qcow2)"
"$I" passerelle "$T/saine.qcow2" > /dev/null || rate "une image saine est refusée (passerelle)"
[ "$(stat -c '%u:%g %a' /var/lib/igor/whonix/passerelle.qcow2)" = "791:0 600" ] || rate "droits de la passerelle"
[ "$(stat -c '%u:%g %a' /var/lib/igor/whonix)" = "0:0 755" ] || rate "droits du dossier"
bien "une image saine est rangée : modèle lisible des postes seulement, passerelle à son seul compte, dossier à root"
"$I" poste "$T/saine.qcow2" > /dev/null 2>&1 && rate "une image installée est remplacée sans --remplacer"
bien "pas de remplacement sans --remplacer"
for mauvaise in appuyee.qcow2 brute.img lien.qcow2; do
  "$I" poste "$T/$mauvaise" --remplacer > /dev/null 2>&1 && rate "$mauvaise est acceptée"
done
"$I" autre "$T/saine.qcow2" > /dev/null 2>&1 && rate "un rôle inconnu est accepté"
"$QEMU/bin/qemu-img" info /var/lib/igor/whonix/poste.qcow2 | grep -q "backing file" && rate "le modèle installé s appuie sur un autre fichier"
[ -z "$(ls -A /var/lib/igor/whonix | grep -v -x -e poste.qcow2 -e passerelle.qcow2)" ] || rate "un fichier provisoire est resté"
bien "refusés : image appuyée sur un autre fichier, fichier qui n est pas du qcow2, lien, rôle inconnu ; rien ne reste"
SH
  echo "igor-whonix-installer :"
  unshare -m bash "$T/installer.sh" "$installer" "$qemu" "$T"
else
  echo "Points 4 et 5 NON FAITS : QEMU n'a pas pu être obtenu ici (pas de réseau vers le cache de Nix ?)."
  exit 1
fi
echo "Tout est conforme."

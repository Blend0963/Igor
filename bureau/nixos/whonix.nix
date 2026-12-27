# Whonix sur le portable : la vraie Whonix-Gateway (passerelle Tor) et de vraies Whonix-Workstation JETABLES
# (Tor Browser), l'équivalent des « disposables » Whonix de Qubes. La marche à suivre est dans WHONIX.md.
#
# CE N'EST PAS QUBES : même noyau hôte pour tout le monde, KVM et QEMU entre l'invité et le portable.
#
# Le dessin, en entier :
#
#   poste jetable ──(wx-pN)──┐
#   poste jetable ──(wx-pN)──┼── pont « wx-int » (aucune adresse sur le portable) ──(wx-gw)── passerelle
#   modèle (mise à jour) ────┘                                                                    │
#                                                             réseau « utilisateur » de QEMU (10.0.2.x) : de
#                                                             simples connexions du compte de la passerelle,
#                                                             que le coupe-circuit ne laisse sortir que par
#                                                             le tunnel « maison »
#
# - Les images ne sont ni dans le dépôt ni fabriquées par Nix : vous les téléchargez et les vérifiez vous-même,
#   puis `igor-whonix-installer` les range dans /var/lib/igor/whonix (voir WHONIX.md).
# - Chaque machine est un QEMU lancé par systemd sous un compte sans droits, à elle seule (jamais root, jamais
#   votre compte, jamais celui d'une autre machine), dans un bac : pas de dossier personnel, pas de /run/user (donc ni clés, ni prise d'Igor), système en
#   lecture seule, aucune capacité, pour tout périphérique /dev/kvm et /dev/net/tun, plus le filtre d'appels
#   système de QEMU (`-sandbox on`).
# - Le matériel virtuel est celui des définitions officielles de Whonix pour KVM, à l'identique (voir plus bas) : ni
#   plus, ni moins, pour ne pas se distinguer. Rien du portable n'y entre : aucun appareil USB, aucun dossier partagé,
#   port série branché sur rien, son muet (option), presse-papiers refusé (option), jamais de transfert de fichiers.
# - Le poste jetable écrit dans une surcouche en mémoire, propre à son lancement ; l'image du modèle n'est que lue.
# - Vous lancez et arrêtez ces machines sans devenir root : polkit autorise VOTRE compte, depuis la session ouverte
#   à l'écran, à démarrer et arrêter ces unités-là et aucune autre. (Le groupe « libvirt » aurait donné à votre
#   compte l'équivalent de root : on ne s'en sert pas, ni de libvirt.) La mise à jour du modèle, elle, demande le
#   mot de passe d'administrateur.
# - Igor n'y touche pas : ni le service ni le site ne lancent ces commandes, et aucun ordre distant n'y mène. Le
#   service d'Igor ne voit pas non plus les prises d'affichage (service.nix les lui cache). C'est vrai du code et
#   du chemin direct ; ce n'est pas une garantie contre un service détourné (voir les limites).
#
# LE COUPE-CIRCUIT : ce fichier ajoute deux tables nftables à lui (« igor_whonix »), qui refusent ; aucune règle
# de tunnel.nix n'est retirée ni contournée (une acceptation ici ne dispense pas de passer devant le coupe-circuit,
# qui juge à son tour). UNE ligne est ajoutée au coupe-circuit, en tête de sa chaîne « transit », et la même en
# tête de celle d'ici : ce qui entre ET sort par le pont interne, entre adresses du réseau interne. Elle ne sert
# que si le module « br_netfilter » (Docker le charge) fait repasser les trames du pont devant le pare-feu des
# paquets ; sans elle, le poste ne joindrait plus la passerelle. Elle n'ouvre rien vers le dehors : un paquet qui
# entre et sort par ce pont ne quitte pas le portable, le pont n'a ni adresse ni carte matérielle, et la table
# « bridge » continue de trier (poste vers passerelle seulement). Voir essai-whonix.sh, qui essaie les deux cas.
#
# LES LIMITES, franchement :
#   - Rien de tout cela n'a tourné : ni KVM ni images ici. Les règles réseau ont été chargées dans un vrai noyau
#     avec de fausses interfaces (essai-whonix.sh) ; les lignes de commande de QEMU et les bacs sont vérifiés à la
#     lecture, pas à l'exécution. WHONIX.md donne les essais à faire sur le vrai portable.
#   - Tor passe PAR-DESSUS le tunnel de la maison : le premier relais Tor voit l'adresse de la maison.
#   - Une faille de KVM ou du noyau sort de tout ; une faille de QEMU donne un compte sans droits dans un bac,
#     qui n'a ni la carte réseau ni la prise d'affichage (écran et clavier) d'une autre machine.
#   - La passerelle ne sort que vers des adresses publiques, par le tunnel : ni le portable, ni le réseau de la
#     maison. Les postes ne joignent que la passerelle.
#   - Si le module « br_netfilter » est branché (Docker), le réseau interne passe par la ligne ci-dessus (essayé
#     dans un vrai noyau). Non essayé : le filtre « chemin de retour » du pare-feu de NixOS, qui voit alors aussi
#     ces trames et peut les jeter quand le tunnel est descendu (cela ferme, cela n'ouvre pas).
#   - Pendant « igor-tunnel pause », Whonix ne sort pas du tout : la passerelle ne sort que par le tunnel (voulu).
#   - Tout programme de votre session peut ouvrir la fenêtre d'une machine en marche (c'est votre compte qui en a
#     le droit) : la voir, y taper.
#   - Tout programme de votre compte peut DÉMARRER et ARRÊTER la passerelle et les postes sans mot de passe, le
#     service d'Igor compris : polkit ne sait pas distinguer un service de votre session de vous-même (pour lui,
#     c'est la même session, ouverte à l'écran ; lu dans sa documentation, non essayé). Démarrer la passerelle,
#     c'est faire partir du Tor depuis l'adresse de la maison. « demarrerSansMotDePasse = false » retire cette
#     règle : chaque démarrage et chaque arrêt demandent alors le mot de passe d'administrateur.
#   - Avec « demarrageAuto » (le défaut), la passerelle est allumée tant que le portable l'est : du Tor sort de la
#     maison en permanence. Elle est redémarrée d'elle-même si son heure a décroché ou si Tor reste sans liaison
#     (igor-whonix-veille.py) ; jamais essayé avec une vraie passerelle.
#   - Tous les postes ont la même adresse (celle que Whonix leur fixe) : un seul à la fois par défaut.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.portable.whonix;
  tun = config.igor.tunnel;
  utilisateur = config.igor.bureau.utilisateur;

  dossier = "/var/lib/igor/whonix";
  images = {
    passerelle = "${dossier}/passerelle.qcow2";
    poste = "${dossier}/poste.qcow2";
  };

  numeros = lib.range 1 cfg.postes;
  nomPoste = n: "poste-${toString n}";

  # Un compte sans droits PAR MACHINE, aux numéros fixes : les règles nftables les nomment par leur numéro (elles
  # sont vérifiées à la construction, là où les noms de compte n'existent pas). Un QEMU compromis n'a donc ni le
  # compte, ni la carte réseau, ni la prise d'affichage d'une autre machine.
  comptes = {
    passerelle = { nom = "igor-whonix-passerelle"; uid = 791; }; # le seul qui ait du réseau
    modele = { nom = "igor-whonix-modele"; uid = 793; }; # le seul à écrire le modèle (mise à jour)
  } // lib.listToAttrs (map (n: lib.nameValuePair (nomPoste n) {
    nom = "igor-whonix-poste-${toString n}"; # lit le modèle, ne peut pas l'écrire
    uid = 793 + n;
  }) numeros);
  uidsSansReseau = [ comptes.modele.uid ] ++ map (n: comptes.${nomPoste n}.uid) numeros;
  # Le groupe qui LIT le modèle : les comptes des postes, et personne d'autre.
  groupeLecture = { nom = "igor-whonix-poste"; gid = 792; };
  # La prise d'affichage d'une machine, c'est son écran ET son clavier. Un groupe PAR MACHINE : votre compte est
  # dans tous, chaque QEMU dans le sien seulement (sinon une faille de QEMU dans le poste jetable donnerait le
  # clavier de la passerelle, donc les réglages de Tor).
  machines = lib.attrNames comptes;
  groupeEcran = machine: "igor-whonix-ecran-${machine}";

  # Les interfaces du réseau interne. Elles n'ont jamais d'adresse sur le portable.
  pont = "wx-int";
  ifPasserelle = "wx-gw";
  ifModele = "wx-modele";
  ifPoste = n: "wx-p${toString n}";
  ifPostes = map ifPoste numeros ++ [ ifModele ];
  ifToutes = [ ifPasserelle ] ++ ifPostes;
  liste = noms: lib.concatMapStringsSep ", " (n: ''"${n}"'') noms;

  unitePasserelle = "igor-whonix-passerelle.service";
  uniteModele = "igor-whonix-modele.service";
  unitePoste = n: "igor-whonix-poste-${toString n}.service";
  unitesLibres = [ unitePasserelle ] ++ map unitePoste numeros; # celles que votre compte démarre et arrête seul

  ecran = nom: "/run/igor-whonix/${nom}/ecran.sock";
  moniteur = nom: "/run/igor-whonix-${nom}/moniteur.sock";

  # ----- les règles nftables -----
  # Le tunnel est reconnu comme dans tunnel.nix : à son nom ET à son genre.
  tunnelSortant = ''oifname "maison" meta oifkind "${tun.genreInterface}"'';
  # Le réseau interne de Whonix (10.152.152.0/18 dans sa documentation ; écrit ici à l'adresse de sa plage).
  reseauInterne = "10.152.128.0/18";
  # Ce qui entre ET sort par le pont, entre adresses internes : en tête des deux chaînes « transit » (voir en haut).
  transitInterne = ''iifname "${pont}" oifname "${pont}" ip saddr ${reseauInterne} ip daddr ${reseauInterne} accept'';
  refus = "counter reject with icmpx type admin-prohibited";
  # Tout ce qui n'est pas une adresse publique d'Internet : la même liste que pour la machine jetable
  # (cloisons.nix), et les plages que vous y avez ajoutées (un réseau de la maison aux adresses publiques).
  adressesPrivees = config.igor.portable.cloisons.plagesReservees ++ config.igor.portable.machineJetable.plagesInterdites;

  reglesInet = ''
    # Rien de ce qui vient du réseau interne n'arrive au portable lui-même.
    chain entree {
      type filter hook input priority filter - 5; policy accept;
      iifname { ${liste ([ pont ] ++ ifToutes)} } counter drop
    }

    chain sortie {
      type filter hook output priority filter - 5; policy accept;

      # Le portable ne parle pas au réseau interne.
      oifname { ${liste ([ pont ] ++ ifToutes)} } ${refus}
      # Les QEMU des postes et du modèle n'ouvrent aucune connexion : leur seul réseau est leur carte virtuelle.
      meta skuid { ${lib.concatMapStringsSep ", " toString uidsSansReseau} } ${refus}
      # Le QEMU de la passerelle (c'est par lui que Tor sort) : par le tunnel, et rien d'autre. Ni le portable
      # lui-même (« lo »), ni le réseau local, ni le portail d'un Wi-Fi, ni l'obtention d'une adresse.
      # « accept » ne vaut que pour cette table : le coupe-circuit juge ensuite, comme pour tout le monde.
      # Et dans le tunnel, vers Internet seulement : jamais vers une adresse privée (le réseau de la maison est
      # au bout du tunnel ; Tor n'a rien à y faire), jamais en IPv6 (la passerelle n'en a pas).
      # D'abord, l'enveloppe : le paquet chiffré que WireGuard envoie pour elle garde son compte. Sans cette ligne, il est
      # refusé à la sortie du Wi-Fi, et Tor reste à 5 % (« Connection refused »). Il se reconnaît à la marque du
      # tunnel, qu'un compte sans droits ne peut pas poser ; le coupe-circuit vérifie ensuite sa destination.
      meta skuid ${toString comptes.passerelle.uid} meta mark ${toString tun.marque} meta l4proto udp accept
      meta skuid ${toString comptes.passerelle.uid} ip daddr { ${lib.concatStringsSep ", " adressesPrivees} } ${refus}
      meta skuid ${toString comptes.passerelle.uid} meta nfproto ipv6 ${refus}
      meta skuid ${toString comptes.passerelle.uid} ${tunnelSortant} accept
      meta skuid ${toString comptes.passerelle.uid} ${refus}
    }

    # Le réseau interne ne traverse pas le portable : ni vers le tunnel, ni vers ailleurs, ni dans l'autre sens.
    chain transit {
      type filter hook forward priority filter - 5; policy accept;
      # Seulement sous « br_netfilter » (sinon aucune trame du pont n'arrive ici) : le réseau interne vers lui-même.
      ${transitInterne}
      iifname { ${liste ([ pont ] ++ ifToutes)} } counter drop
      oifname { ${liste ([ pont ] ++ ifToutes)} } counter drop
    }
  '';

  # Dans le pont lui-même (les trames, avant toute adresse) : un poste ne joint que la passerelle.
  reglesPont = ''
    # Vers le portable (le pont a beau n'avoir aucune adresse, le noyau répondrait pour celles des autres
    # interfaces) : rien, pas même une demande d'adresse matérielle.
    chain entree {
      type filter hook input priority filter; policy accept;
      iifname { ${liste ifToutes} } counter drop
    }
    chain sortie {
      type filter hook output priority filter; policy accept;
      oifname { ${liste ifToutes} } counter drop
    }
    chain transit {
      type filter hook forward priority filter; policy accept;
      # IPv4 et sa résolution d'adresses, rien d'autre (Whonix n'a pas d'IPv6).
      iifname { ${liste ifToutes} } ether type != { ip, arp } counter drop
      # Poste vers passerelle, passerelle vers poste.
      iifname { ${liste ifPostes} } oifname "${ifPasserelle}" accept
      iifname "${ifPasserelle}" oifname { ${liste ifPostes} } accept
      # Tout le reste (d'un poste à l'autre, vers une autre interface du pont) est jeté.
      iifname { ${liste ifToutes} } counter drop
      oifname { ${liste ifToutes} } counter drop
    }
  '';

  # ----- le réseau interne, préparé par le système (root, une fois) -----
  # Des interfaces « tap » qui existent d'avance, chacune au compte de la machine qui s'y branche : QEMU s'y
  # branche sans aucun droit. Les postes sont « isolés » dans le pont : ils ne se voient pas entre eux.
  ip = "${pkgs.iproute2}/bin/ip";
  bridge = "${pkgs.iproute2}/bin/bridge";
  reseauMonter = pkgs.writeShellScript "igor-whonix-reseau-monter" ''
    set -eu
    # Pas d'IPv6 sur ces interfaces (donc pas d'adresse « de lien » que le noyau poserait tout seul).
    sans6() { [ ! -e "/proc/sys/net/ipv6/conf/$1/disable_ipv6" ] || echo 1 > "/proc/sys/net/ipv6/conf/$1/disable_ipv6"; }
    ${ip} link show ${pont} > /dev/null 2>&1 || ${ip} link add ${pont} type bridge stp_state 0
    sans6 ${pont}
    prise() { # nom, numéro du compte, isolée (on, off)
      ${ip} link show "$1" > /dev/null 2>&1 || ${ip} tuntap add dev "$1" mode tap user "$2"
      sans6 "$1"
      ${ip} link set "$1" master ${pont}
      ${bridge} link set dev "$1" isolated "$3"
      ${ip} link set "$1" up
    }
    prise ${ifPasserelle} ${toString comptes.passerelle.uid} off
    prise ${ifModele} ${toString comptes.modele.uid} on
    ${lib.concatMapStringsSep "\n" (n: "prise ${ifPoste n} ${toString comptes.${nomPoste n}.uid} on") numeros}
    ${ip} link set ${pont} up
  '';
  reseauDefaire = pkgs.writeShellScript "igor-whonix-reseau-defaire" ''
    ${lib.concatMapStringsSep "\n" (n: "${ip} link del ${n} 2> /dev/null || true") (ifToutes ++ [ pont ])}
  '';

  # ----- les lignes de commande de QEMU -----
  # CE QUE L'INVITÉ VOIT DE SA MACHINE EST CELUI DE TOUT LE MONDE. Whonix cherche à ce que tous ses utilisateurs se
  # ressemblent : le matériel virtuel est donc celui de ses définitions officielles pour KVM (Whonix/libvirt-dist,
  # Whonix-Gateway.xml et Whonix-Workstation.xml, relevées le 27 décembre 2026), tel que libvirt 12.8 les traduit
  # pour QEMU : un cœur, 2 Go, ces horloges-là, ces cartes-là à ces places-là. essai-whonix.sh compare ligne à ligne
  # avec whonix-officiel.json. On n'y change rien « pour améliorer » : ce serait se distinguer.
  # Ce qui diffère est du côté du portable (comptes, bac, prises, réseau interne), que l'invité ne voit pas ; et le
  # port série, présent comme chez les autres, mais branché sur rien.
  # L'identifiant et les adresses matérielles sont tirés à chaque lancement, comme libvirt les tire à l'installation :
  # des valeurs fixes seraient les mêmes sur tous les portables d'Igor, et sur eux seuls.
  # Écrites comme des listes : essai-whonix.sh les relit telles quelles (ce qui s'y trouve, ce qui ne doit pas).
  qemu = pkgs.qemu_kvm;
  json = builtins.toJSON;
  appareil = attrs: [ "-device" (json attrs) ];
  # Les places, comme libvirt les donne : cartes réseau, canal, USB (vide), disque, hasard ; une de plus reste libre.
  ligneQemu = { nom, passerelle ? false, memoire, coeurs, disque, cartes }:
    let
      rang = lib.length cartes; # 1 pour un poste, 2 pour la passerelle
      place = n: "pci.${toString n}";
    in [
      "${qemu}/bin/qemu-system-x86_64"
      "-name" "igor-whonix-${nom}"
      # Rien par défaut : chaque périphérique ci-dessous est voulu.
      "-nodefaults" "-no-user-config"
      # Le filtre d'appels système de QEMU : pas de nouveau programme, pas de montée en droits.
      "-sandbox" "on,obsolete=deny,elevateprivileges=deny,spawn=deny,resourcecontrol=deny"
      "-machine" "q35,accel=kvm,usb=off,vmport=off,dump-guest-core=off,mem-merge=off,memory-backend=pc.ram,hpet=off,acpi=on"
      "-cpu" "host,migratable=on,kvmclock=${if passerelle then "on" else "off"},kvm-pv-unhalt=on,pmu=off"
      "-m" "${toString memoire}M"
      "-object" "memory-backend-ram,id=pc.ram,size=${toString memoire}M"
      "-smp" "${toString coeurs},sockets=1,cores=${toString coeurs},threads=1"
      "-uuid" "@uuid@"
      "-rtc" (if passerelle then "base=utc,clock=vm,driftfix=slew" else "base=utc")
      "-global" "kvm-pit.lost_tick_policy=delay"
      "-global" "ICH9-LPC.disable_s3=1"
      "-global" "ICH9-LPC.disable_s4=1"
      "-global" "ICH9-LPC.noreboot=off"
      "-boot" "menu=on,strict=on"
      "-display" "none" "-parallel" "none"
    ]
    # Dit au noyau de l'invité qu'il est une copie : chaque poste jetable refait son hasard.
    ++ appareil { driver = "vmgenid"; guid = "auto"; id = "vmgenid0"; }
    ++ lib.concatMap (n: appareil ({
      driver = "pcie-root-port"; port = 15 + n; chassis = n; id = place n; bus = "pcie.0";
      addr = if n == 1 then "0x2" else "0x2.0x${toString (n - 1)}";
    } // lib.optionalAttrs (n == 1) { multifunction = true; })) (lib.range 1 (rang + 5))
    # Un contrôleur USB VIDE, comme chez les autres : aucun appareil, ni du portable ni virtuel, n'y est branché.
    ++ appareil { driver = "qemu-xhci"; id = "usb"; bus = place (rang + 2); addr = "0x0"; }
    ++ appareil { driver = "virtio-serial-pci"; id = "virtio-serial0"; bus = place (rang + 1); addr = "0x0"; }
    ++ [ "-drive" "file=${disque},format=qcow2,if=none,id=disque,discard=unmap" ]
    ++ appareil { driver = "virtio-blk-pci"; bus = place (rang + 3); addr = "0x0"; drive = "disque"; id = "virtio-disk0"; bootindex = 1; }
    ++ lib.concatLists (lib.imap1 (n: carte: [ "-netdev" carte.vers ]
      ++ appareil { driver = "virtio-net-pci"; netdev = carte.id; id = "net${toString (n - 1)}"; mac = "@mac${toString n}@"; bus = place n; addr = "0x0"; }) cartes)
    ++ [ "-chardev" "null,id=serie" ]
    ++ appareil { driver = "isa-serial"; chardev = "serie"; id = "serial0"; index = 0; }
    # Le canal de la fenêtre (pointeur). Il existe toujours, comme chez les autres ; le presse-papiers et les
    # fichiers y sont refusés par « -spice », du côté du portable.
    ++ [ "-chardev" "spicevmc,id=agent,name=vdagent" ]
    ++ appareil { driver = "virtserialport"; bus = "virtio-serial0.0"; nr = 1; chardev = "agent"; id = "channel0"; name = "com.redhat.spice.0"; }
    # La fenêtre : une prise locale (SPICE), sans transfert de fichiers.
    ++ [
      "-spice" ("unix=on,addr=${ecran nom},disable-ticketing=on,disable-agent-file-xfer=on"
        + lib.optionalString (!cfg.pressePapiers) ",disable-copy-paste=on")
    ]
    ++ appareil { driver = "virtio-vga"; id = "video0"; max_outputs = 1; bus = "pcie.0"; addr = "0x1"; }
    # La carte son existe toujours (sortie seulement, jamais de micro) ; sans l'option, elle ne mène nulle part.
    ++ [ "-audiodev" "${if cfg.son then "spice" else "none"},id=son" ]
    ++ appareil { driver = "ich9-intel-hda"; id = "sound0"; bus = "pcie.0"; addr = "0x1b"; }
    ++ appareil { driver = "hda-output"; id = "sound0-codec0"; bus = "sound0.0"; cad = 0; audiodev = "son"; }
    ++ [ "-object" "rng-random,id=hasard,filename=/dev/random" ]
    ++ appareil { driver = "virtio-rng-pci"; rng = "hasard"; id = "rng0"; max-bytes = 1024; period = 1000; bus = place (rang + 4); addr = "0x0"; };
  # « vnet_hdr=off » : sans lui, la carte annonce à l'invité des calculs délégués que n'a pas l'échange UDP officiel.
  carteInterne = interface: { id = "interne"; vers = "tap,id=interne,ifname=${interface},script=no,downscript=no,vhost=off,vnet_hdr=off"; };
  avecMoniteur = nom: [ "-monitor" "unix:${moniteur nom},server=on,wait=off" ]; # pour éteindre proprement
  sansMoniteur = [ "-monitor" "none" ];

  surcouche = "/tmp/surcouche.qcow2"; # /tmp du bac : de la mémoire, propre à ce lancement
  lignes = {
    # La passerelle : sa carte externe d'abord (eth0 : le réseau « utilisateur » de QEMU, aux adresses que Whonix
    # attend, 10.0.2.x), puis l'interne (eth1). Aucun renvoi de port vers elle.
    passerelle = ligneQemu {
      nom = "passerelle"; passerelle = true; memoire = cfg.memoirePasserelle; coeurs = 1; disque = images.passerelle;
      cartes = [ { id = "externe"; vers = "user,id=externe,ipv6=off"; } (carteInterne ifPasserelle) ];
    } ++ avecMoniteur "passerelle";
    modele = ligneQemu {
      nom = "modele"; memoire = cfg.memoirePoste; coeurs = cfg.coeursPoste; disque = images.poste; cartes = [ (carteInterne ifModele) ];
    } ++ avecMoniteur "modele";
  } // lib.listToAttrs (map (n: lib.nameValuePair "poste-${toString n}" (ligneQemu {
    nom = "poste-${toString n}"; memoire = cfg.memoirePoste; coeurs = cfg.coeursPoste; disque = surcouche; cartes = [ (carteInterne (ifPoste n)) ];
  } ++ sansMoniteur)) numeros);

  # Tire l'identifiant et les adresses matérielles (52:54:00 : le préfixe de libvirt), puis lance.
  tirer = nom: ''
    hasard() { read -r h < /proc/sys/kernel/random/uuid; echo "$h"; }
    adresse() { h="$(hasard)"; echo "52:54:00:''${h:0:2}:''${h:2:2}:''${h:4:2}"; }
    uuid="$(hasard)"; mac1="$(adresse)"; mac2="$(adresse)"
    ligne=(${lib.escapeShellArgs lignes.${nom}})
    ligne=("''${ligne[@]//@uuid@/$uuid}"); ligne=("''${ligne[@]//@mac1@/$mac1}"); ligne=("''${ligne[@]//@mac2@/$mac2}")
    exec "''${ligne[@]}"
  '';
  lancer = nom: pkgs.writeShellScript "igor-whonix-${nom}" ''
    set -eu
    ${tirer nom}
  '';
  lancerPoste = n: pkgs.writeShellScript "igor-whonix-poste-${toString n}" ''
    set -eu
    # La surcouche : neuve à chaque lancement, en mémoire, par-dessus le modèle qui n'est que lu.
    ${qemu}/bin/qemu-img create -q -f qcow2 -F qcow2 -b ${images.poste} ${surcouche}
    ${tirer "poste-${toString n}"}
  '';
  # Éteindre comme on appuie sur le bouton (le disque de la passerelle et celui du modèle sont gardés).
  eteindre = nom: pkgs.writeShellScript "igor-whonix-eteindre-${nom}" ''
    [ -n "''${MAINPID:-}" ] || exit 0
    printf 'system_powerdown\n' | ${pkgs.socat}/bin/socat - UNIX-CONNECT:${moniteur nom} > /dev/null 2>&1 || exit 0
    ${pkgs.coreutils}/bin/timeout 90 ${pkgs.coreutils}/bin/tail --pid="$MAINPID" -f /dev/null || true
  '';

  # ----- le bac de chaque QEMU (systemd) -----
  # Ce qu'une machine ne doit pas voir des autres : leur prise d'affichage, leur prise d'extinction. C'est un
  # complément : la barrière, ce sont les groupes (un dossier créé APRÈS le démarrage de l'unité n'est pas caché).
  cheminsDesAutres = machine:
    map (m: "-/run/igor-whonix/${m}") (lib.remove machine machines)
    ++ map (m: "-/run/igor-whonix-${m}") (lib.remove machine [ "passerelle" "modele" ]);
  bac = machine: {
    User = comptes.${machine}.nom;
    # Le groupe de SA fenêtre : la prise d'affichage est créée à ce groupe, et rien d'autre ne lui est ouvert.
    Group = groupeEcran machine;
    # KVM ; et, pour un poste, le groupe qui lit le modèle.
    SupplementaryGroups = [ "kvm" ] ++ lib.optional (lib.hasPrefix "poste-" machine) groupeLecture.nom;
    UMask = "0007";
    NoNewPrivileges = true;
    CapabilityBoundingSet = "";
    AmbientCapabilities = "";
    # Le système en lecture seule ; ni /home, ni /root, ni /run/user (clés, prise et réglages d'Igor compris).
    ProtectSystem = "strict";
    ProtectHome = true;
    InaccessiblePaths = [ "-/etc/igor" "-/etc/nixos" ] ++ cheminsDesAutres machine;
    # Pour tout périphérique : KVM et la carte réseau virtuelle. Ni disque, ni USB, ni caméra, ni son de l'hôte.
    DevicePolicy = "closed";
    DeviceAllow = [ "/dev/kvm rw" "/dev/net/tun rw" ];
    ProtectProc = "invisible";
    ProtectKernelTunables = true;
    ProtectKernelModules = true;
    ProtectKernelLogs = true;
    ProtectControlGroups = true;
    ProtectClock = true;
    ProtectHostname = true;
    RestrictNamespaces = true;
    RestrictSUIDSGID = true;
    RestrictRealtime = true;
    LockPersonality = true;
    SystemCallArchitectures = "native";
    PrivateIPC = true;
    RemoveIPC = true;
    KeyringMode = "private";
    RuntimeDirectoryMode = "0750";
    Restart = "no";
  };
  # Ce qui manque au bac, et pourquoi : pas de réseau privé (la carte virtuelle vit dans le réseau du portable ;
  # ce sont les règles nftables par compte qui ferment), pas de filtre d'appels système de systemd par-dessus
  # celui de QEMU, pas d'interdiction de la mémoire exécutable (non essayés avec un vrai QEMU : mieux vaut un
  # bac qui démarre).

  description = {
    passerelle = "Whonix-Gateway : la passerelle Tor (disque gardé)";
    modele = "Whonix-Workstation : le modèle, ouvert en écriture pour sa mise à jour";
  };
  unites = {
    igor-whonix-reseau = {
      description = "Le réseau interne de Whonix (aucune adresse sur le portable)";
      after = [ "nftables.service" ];
      requires = [ "nftables.service" ];
      serviceConfig = {
        Type = "oneshot";
        RemainAfterExit = true;
        ExecStart = "${reseauMonter}";
        ExecStop = "${reseauDefaire}";
      };
    };
    igor-whonix-passerelle = {
      description = description.passerelle;
      requires = [ "igor-whonix-reseau.service" ];
      after = [ "igor-whonix-reseau.service" ];
      unitConfig.ConditionPathExists = images.passerelle;
      serviceConfig = bac "passerelle" // {
        ExecStart = "${lancer "passerelle"}";
        ExecStop = "${eteindre "passerelle"}";
        TimeoutStopSec = 120;
        PrivateTmp = true;
        RuntimeDirectory = "igor-whonix/passerelle";
        ReadWritePaths = [ images.passerelle "/run/igor-whonix-passerelle" ];
      };
    };
    igor-whonix-modele = {
      description = description.modele;
      requires = [ "igor-whonix-reseau.service" ];
      wants = [ unitePasserelle ];
      after = [ "igor-whonix-reseau.service" unitePasserelle ];
      unitConfig.ConditionPathExists = images.poste;
      serviceConfig = bac "modele" // {
        ExecStart = "${lancer "modele"}";
        ExecStop = "${eteindre "modele"}";
        TimeoutStopSec = 120;
        PrivateTmp = true;
        RuntimeDirectory = "igor-whonix/modele";
        ReadWritePaths = [ images.poste "/run/igor-whonix-modele" ];
      };
    };
  } // lib.listToAttrs (map (n: lib.nameValuePair "igor-whonix-poste-${toString n}" {
    description = "Whonix-Workstation jetable ${toString n} (rien ne survit à l'arrêt)";
    requires = [ "igor-whonix-reseau.service" ];
    # La passerelle démarre avec le premier poste ; l'arrêter ne ferme pas le poste : il reste sans réseau.
    wants = [ unitePasserelle ];
    after = [ "igor-whonix-reseau.service" unitePasserelle ];
    # Jamais en même temps que le modèle ouvert en écriture : démarrer l'un arrête l'autre (systemd y veille, même
    # pour un « systemctl start » tapé à la main ; les commandes, elles, refusent avant d'en arriver là).
    conflicts = [ uniteModele ];
    unitConfig.ConditionPathExists = images.poste;
    serviceConfig = bac (nomPoste n) // {
      ExecStart = "${lancerPoste n}";
      RuntimeDirectory = "igor-whonix/poste-${toString n}";
      # /tmp et /var/tmp du bac : de la mémoire, bornée, propre à ce lancement, perdue à l'arrêt.
      TemporaryFileSystem = [ "/tmp:rw,nodev,nosuid,noexec,mode=1777,size=${cfg.surcouche}" "/var/tmp:ro" ];
      # Le poste n'écrit nulle part ailleurs : ni l'image du modèle, ni celle de la passerelle.
      ReadOnlyPaths = [ dossier ];
      InaccessiblePaths = (bac (nomPoste n)).InaccessiblePaths ++ [ "-${images.passerelle}" ];
    };
  }) numeros);

  # ----- la veille : à l'heure, et reliée (voir igor-whonix-veille.py) -----
  veille = pkgs.writeShellScript "igor-whonix-veille" ''
    export PATH=${lib.makeBinPath [ config.systemd.package pkgs.wireguard-tools ]}
    unset IGOR_VEILLE_DOSSIER IGOR_VEILLE_TCP IGOR_VEILLE_PRISES IGOR_VEILLE_PAUSE
    export IGOR_VEILLE_UID=${toString comptes.passerelle.uid}
    export IGOR_VEILLE_POSTES="${lib.concatMapStringsSep " " unitePoste numeros}"
    exec ${pkgs.python3}/bin/python3 -I ${builtins.path { path = ./igor-whonix-veille.py; name = "igor-whonix-veille.py"; }}
  '';

  # ----- les commandes -----
  systemctl = "${config.systemd.package}/bin/systemctl";
  visionneuse = "${pkgs.virt-viewer}/bin/remote-viewer";
  # Attend la prise d'affichage, ouvre la fenêtre, rend la main quand elle se ferme.
  fenetre = ''
    fenetre() { # nom de la machine, titre
      i=0
      while [ ! -S "/run/igor-whonix/$1/ecran.sock" ]; do
        i=$((i + 1))
        [ "$i" -le 100 ] || { echo "La machine « $1 » n'a pas ouvert son écran (journalctl -u igor-whonix-$1)." >&2; return 1; }
        ${pkgs.coreutils}/bin/sleep 0.2
      done
      # L'écran de l'invité garde sa taille de départ, une valeur courante : il ne prend pas celle, unique, de votre
      # fenêtre. L'image est agrandie ou réduite pour y tenir.
      ${visionneuse} --auto-resize never --title "$2" "spice+unix:///run/igor-whonix/$1/ecran.sock" || true
    }
  '';
  manque = ''
    manque() { # image, rôle
      [ -e "$1" ] && return 0
      echo "L'image « $2 » n'est pas installée ($1). Voir WHONIX.md : igor-whonix-installer $2 <fichier.qcow2>" >&2
      exit 1
    }
  '';

  igorWhonix = pkgs.writeShellScriptBin "igor-whonix" ''
    set -u
    ${fenetre}
    ${manque}
    actif() { ${systemctl} is-active --quiet "$1"; }
    case "''${1:-}" in
      demarrer)
        manque ${images.passerelle} passerelle
        ${systemctl} start ${unitePasserelle} && echo "La passerelle démarre (Tor met une à deux minutes à se connecter)." ;;
      arreter)
        ${systemctl} stop ${lib.concatMapStringsSep " " unitePoste numeros} ${unitePasserelle} \
          && echo "Postes jetables détruits, passerelle éteinte." ;;
      ecran)
        actif ${unitePasserelle} || { echo "La passerelle est arrêtée : igor-whonix demarrer" >&2; exit 1; }
        # Fermer cette fenêtre (Super + Q) n'éteint rien : la visionneuse n'a pas à demander « close the session? ».
        # Pour un poste ou le modèle, elle le demande toujours : là, fermer éteint vraiment.
        reglages="''${XDG_RUNTIME_DIR:-/run/user/$(${pkgs.coreutils}/bin/id -u)}/igor-visionneuse"
        ${pkgs.coreutils}/bin/mkdir -p "$reglages/virt-viewer" \
          && printf '[virt-viewer]\nask-quit=false\n' > "$reglages/virt-viewer/settings" \
          && export XDG_CONFIG_HOME="$reglages"
        fenetre passerelle "Whonix-Gateway (passerelle Tor)" ;;
      modele)
        manque ${images.poste} poste
        for u in ${lib.concatMapStringsSep " " unitePoste numeros}; do
          if actif "$u"; then echo "Un poste jetable tourne : fermez-le avant de mettre le modèle à jour." >&2; exit 1; fi
        done
        echo "Le MODÈLE du poste s'ouvre EN ÉCRITURE : ce que vous y faites reste, et tous les postes jetables"
        echo "suivants en partiront. N'y faites que la mise à jour (voir WHONIX.md), puis éteignez-le."
        # Hors de la liste de polkit, exprès : le mot de passe d'administrateur est demandé.
        ${systemctl} start ${uniteModele} || exit 1
        trap '${systemctl} stop ${uniteModele}' EXIT
        trap 'exit 143' HUP INT TERM
        fenetre modele "MODÈLE du poste Whonix — EN ÉCRITURE" ;;
      maj)
        # La mise à jour reste votre geste, dans la machine : rien n'y entre d'ici. Cette commande ouvre la bonne
        # fenêtre, dit quoi taper, et note le jour quand vous dites que c'est fait (c'est ce que lit le rappel).
        case "''${2:-}" in
          passerelle) titre="Vérifier la passerelle" ; quoi="Dans son terminal : updatecheck. S'il en annonce : redémarrez-la, ligne SYSMAINT, puis « Install Updates »" ; geste=ecran ;;
          poste) titre="Vérifier le navigateur Tor" ; quoi="Dans son terminal : updatecheck. S'il en annonce : redémarrez, ligne SYSMAINT, puis « Install Updates ». Navigateur Tor périmé : update-torbrowser, en session normale" ; geste=modele ;;
          *) echo "Usage : igor-whonix maj passerelle | poste" >&2; exit 2 ;;
        esac
        if [ "$geste" = ecran ] && ! actif ${unitePasserelle}; then "$0" demarrer || exit 1; fi
        ${pkgs.libnotify}/bin/notify-send -a Igor "$titre" "$quoi. Gardez la fenêtre ouverte jusqu'à la fin." || true
        debut="$(${pkgs.coreutils}/bin/date +%s)"
        "$0" "$geste" || exit 1
        # Ouverte moins de vingt secondes : elle n'a pas pu servir, on ne demande rien.
        [ $(($(${pkgs.coreutils}/bin/date +%s) - debut)) -ge 20 ] || exit 0
        reponse="$(${pkgs.libnotify}/bin/notify-send -a Igor -u critical -A "fait=Oui, à jour" -A "non=Pas encore" "$titre" "updatecheck dit-il « No updates available » ?")" || exit 0
        [ "$reponse" = fait ] || exit 0
        dossier="''${XDG_STATE_HOME:-$HOME/.local/state}/igor"
        ${pkgs.coreutils}/bin/mkdir -p "$dossier" && ${pkgs.coreutils}/bin/touch "$dossier/whonix-maj-$2" ;;
      etat)
        dit() { if actif "$2"; then echo "  $1 : en marche"; else echo "  $1 : à l'arrêt"; fi; }
        image() { if [ -e "$2" ]; then echo "  image $1 : installée"; else echo "  image $1 : absente (igor-whonix-installer $1 <fichier.qcow2>)"; fi; }
        image passerelle ${images.passerelle}
        image poste ${images.poste}
        dit "passerelle" ${unitePasserelle}
        ${lib.concatMapStringsSep "\n" (n: ''dit "poste jetable ${toString n}" ${unitePoste n}'') numeros}
        dit "modèle (en écriture)" ${uniteModele}
        if ${ip} link show maison up 2> /dev/null | ${pkgs.gnugrep}/bin/grep -q maison; then
          echo "  tunnel de la maison : monté"
        else
          echo "  tunnel de la maison : descendu (rien ne sort, Tor non plus)"
        fi
        if [ -e /run/igor-tunnel/pause ]; then
          echo "  PAUSE du coupe-circuit en cours : Whonix ne sort pas du tout (Tor ne passe que par le tunnel)"
        fi
        if [ "$(${pkgs.coreutils}/bin/cat /proc/sys/net/bridge/bridge-nf-call-iptables 2> /dev/null || echo 0)" != 0 ]; then
          echo "  br_netfilter est branché : prévu par les règles, mais jamais essayé sur un vrai portable (voir WHONIX.md)"
        fi ;;
      *)
        echo "Usage : igor-whonix demarrer   démarre la passerelle Tor" >&2
        echo "        igor-whonix arreter    détruit les postes jetables et éteint la passerelle" >&2
        echo "        igor-whonix etat       ce qui est installé, ce qui tourne" >&2
        echo "        igor-whonix ecran      ouvre la fenêtre de la passerelle (mise à jour, réglages de Tor)" >&2
        echo "        igor-whonix maj passerelle | poste   ouvre la fenêtre pour la mise à jour, et retient le jour" >&2
        echo "        igor-whonix modele     ouvre le MODÈLE du poste en écriture, pour le mettre à jour" >&2
        echo "Le poste jetable : igor-jetable-tor" >&2
        exit 2 ;;
    esac
  '';

  # igor-jetable-tor : un poste Whonix jetable. Pas d'argument : aucun lien, aucun fichier n'entre dans le poste
  # par cette commande (il n'y a pas d'agent dans l'invité pour le recevoir ; voir WHONIX.md).
  jetableTor = pkgs.writeShellScriptBin "igor-jetable-tor" ''
    set -u
    ${fenetre}
    ${manque}
    if [ "$#" -ne 0 ]; then
      echo "Usage : igor-jetable-tor      (sans argument)" >&2
      echo "Un lien ne se passe pas par la commande : tapez-le dans le Tor Browser du poste." >&2
      exit 2
    fi
    manque ${images.passerelle} passerelle
    manque ${images.poste} poste
    if ${systemctl} is-active --quiet ${uniteModele}; then
      echo "Le modèle est ouvert en écriture (mise à jour) : éteignez-le d'abord." >&2; exit 1
    fi
    # Une place libre, choisie sous verrou (deux lancements à la fois ne prennent pas la même).
    verrou="''${XDG_RUNTIME_DIR:-/run/user/$(${pkgs.coreutils}/bin/id -u)}/igor-jetable-tor.verrou"
    exec 9> "$verrou"
    ${pkgs.util-linux}/bin/flock 9
    n=""
    for i in ${lib.concatMapStringsSep " " toString numeros}; do
      if ! ${systemctl} is-active --quiet "igor-whonix-poste-$i.service"; then n="$i"; break; fi
    done
    if [ -z "$n" ]; then
      echo "${if cfg.postes == 1 then "Un poste jetable tourne déjà (un seul à la fois : ils ont tous la même adresse)." else "Les ${toString cfg.postes} postes jetables tournent déjà."}" >&2
      exit 1
    fi
    # La passerelle démarre avec lui si elle ne tourne pas.
    ${systemctl} start "igor-whonix-poste-$n.service" || exit 1
    trap '${systemctl} stop "igor-whonix-poste-$n.service"' EXIT
    trap 'exit 143' HUP INT TERM
    ${pkgs.util-linux}/bin/flock -u 9
    exec 9>&-
    # Fermer la fenêtre détruit le poste.
    fenetre "poste-$n" "Navigateur Tor jetable $n"
  '';
  # Le témoin de la barre : ce que votre compte peut voir de dehors, en lecture seule (rien n'entre dans la passerelle).
  releve = pkgs.writeShellScriptBin "igor-whonix-etat" ''
    export PATH=${lib.makeBinPath [ pkgs.coreutils pkgs.gawk config.systemd.package ]}
    export IGOR_WHONIX_IMAGE=${images.passerelle} IGOR_WHONIX_UID=${toString comptes.passerelle.uid}
    export IGOR_WHONIX_POSTES="${lib.concatMapStringsSep " " unitePoste numeros}"
    unset IGOR_WHONIX_RESEAU IGOR_WHONIX_TCP IGOR_WHONIX_VEILLE IGOR_WHONIX_MAJ
    exec ${pkgs.bash}/bin/bash ${builtins.path { path = ./igor-whonix-etat.sh; name = "igor-whonix-etat.sh"; }}
  '';
  jetableTorBureau = pkgs.makeDesktopItem {
    name = "igor-jetable-tor";
    desktopName = "Navigateur Tor jetable";
    genericName = "poste Whonix jetable, par Tor";
    comment = "Une Whonix-Workstation neuve à chaque fois, qui ne sort que par Tor ; fermer la fenêtre la détruit";
    exec = "igor-jetable-tor";
    icon = "web-browser";
    categories = [ "Network" ];
  };

  # igor-whonix-installer : range une image DÉJÀ téléchargée et vérifiée par vous. En root (sudo).
  # L'image est d'abord copiée, puis lue par un compte sans droits : une image qui s'appuierait sur un autre
  # fichier du portable (« fichier de base ») est refusée, elle le ferait lire à la machine.
  installer = pkgs.writeShellScriptBin "igor-whonix-installer" ''
    set -eu
    export PATH=${lib.makeBinPath [ pkgs.coreutils pkgs.util-linux pkgs.jq qemu config.systemd.package ]}
    usage() {
      echo "Usage : sudo igor-whonix-installer passerelle|poste <fichier.qcow2> [--remplacer]" >&2
      echo "Le fichier est une image qcow2 de Whonix que VOUS avez téléchargée et vérifiée (voir WHONIX.md)." >&2
      exit 2
    }
    [ "$#" -ge 2 ] && [ "$#" -le 3 ] || usage
    role="$1"; source="$2"; remplacer="''${3:-}"
    [ -z "$remplacer" ] || [ "$remplacer" = --remplacer ] || usage
    case "$role" in
      passerelle) cible=${images.passerelle}; proprietaire=${toString comptes.passerelle.uid}; groupe=0; droits=0600
                  unites="${unitePasserelle}" ;;
      poste) cible=${images.poste}; proprietaire=${toString comptes.modele.uid}; groupe=${toString groupeLecture.gid}; droits=0640
             unites="${uniteModele} ${lib.concatMapStringsSep " " unitePoste numeros}" ;;
      *) usage ;;
    esac
    [ "$(id -u)" = 0 ] || { echo "À lancer en root : sudo igor-whonix-installer …" >&2; exit 1; }
    [ -f "$source" ] && [ ! -L "$source" ] || { echo "« $source » n'est pas un fichier ordinaire." >&2; exit 1; }
    for u in $unites; do
      if systemctl is-active --quiet "$u" 2> /dev/null; then echo "$u tourne : arrêtez-la d'abord (igor-whonix arreter)." >&2; exit 1; fi
    done
    if [ -e "$cible" ] && [ -z "$remplacer" ]; then
      echo "Une image « $role » est déjà installée. Pour la remplacer : ajoutez --remplacer." >&2
      [ "$role" != passerelle ] || echo "(La passerelle y perd son état : Tor repart de zéro, avec de nouveaux gardes.)" >&2
      exit 1
    fi
    mkdir -p ${dossier}
    chown 0:0 ${dossier}; chmod 0755 ${dossier}
    provisoire="${dossier}/.$role.import"
    trap 'rm -f -- "$provisoire"' EXIT
    echo "Copie…"
    cp --sparse=always --no-preserve=all -- "$source" "$provisoire"
    chown "$proprietaire:$groupe" "$provisoire"; chmod 0600 "$provisoire"
    # Lecture de l'en-tête par le compte sans droits, jamais par root.
    fiche="$(setpriv --reuid "$proprietaire" --regid "$proprietaire" --clear-groups qemu-img info -f qcow2 --output=json -- "$provisoire")" \
      || { echo "Ce fichier n'est pas une image qcow2 (une archive .xz ou .tar se décompresse d'abord : voir WHONIX.md)." >&2; exit 1; }
    printf '%s' "$fiche" | jq -e '
      .format == "qcow2"
      and (has("backing-filename") | not) and (has("full-backing-filename") | not)
      and ((."format-specific".data."data-file" // null) == null)
      and ((.encrypted // false) == false)' > /dev/null \
      || { echo "Image refusée : elle s'appuie sur un autre fichier, ou elle est chiffrée. Rien n'est installé." >&2; exit 1; }
    chmod "$droits" "$provisoire"
    mv -f -- "$provisoire" "$cible"
    trap - EXIT
    echo "Image « $role » installée : $cible"
  '';
in
{
  options.igor.portable.whonix = {
    enable = lib.mkEnableOption "Whonix : la passerelle Tor (`igor-whonix`) et le poste jetable (`igor-jetable-tor`) ; images à installer vous-même, voir WHONIX.md";
    postes = lib.mkOption {
      type = lib.types.ints.between 1 4;
      default = 1;
      description = ''
        Le nombre de postes jetables qui peuvent tourner en même temps. Un seul par défaut : tous les postes
        naissent du même modèle, avec la même adresse fixe, et deux machines à la même adresse se gênent.
        N'augmentez que si votre modèle donne à chaque poste une adresse différente (voir WHONIX.md).
      '';
    };
    memoirePasserelle = lib.mkOption {
      type = lib.types.ints.between 512 16384;
      default = 1908;
      description = "La mémoire de la passerelle, en Mio. Par défaut celle de Whonix (2 Go) : la changer vous distingue des autres.";
    };
    memoirePoste = lib.mkOption {
      type = lib.types.ints.between 1024 65536;
      default = 1908;
      description = "La mémoire de chaque poste jetable, en Mio. Par défaut celle de Whonix (2 Go) : la changer vous distingue des autres.";
    };
    coeursPoste = lib.mkOption {
      type = lib.types.ints.between 1 64;
      default = 1;
      description = "Le nombre de cœurs de chaque poste jetable. Par défaut celui de Whonix (un) : le changer vous distingue des autres.";
    };
    surcouche = lib.mkOption {
      type = lib.types.strMatching "[1-9][0-9]{0,4}[MG]";
      default = "4G";
      description = ''
        La place, EN MÉMOIRE, de ce qu'un poste jetable écrit (téléchargements, cache) : elle s'ajoute à sa
        mémoire, et tout est perdu à l'arrêt. Plein, le poste se fige.
      '';
    };
    demarrageAuto = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        La passerelle s'allume avec le portable, dès que ses images sont installées. `false` : elle s'allume avec le
        premier navigateur Tor jetable, ou par `igor-whonix demarrer`.
      '';
    };
    demarrerSansMotDePasse = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Votre compte démarre et arrête la passerelle et les postes jetables sans mot de passe, depuis la session
        ouverte à l'écran. Tout programme de votre compte le peut alors aussi (le service d'Igor compris : polkit
        ne les distingue pas de vous). `false` : le mot de passe d'administrateur est demandé à chaque fois.
      '';
    };
    pressePapiers = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = ''
        Le copier-coller entre le bureau et les machines Whonix (passerelle, modèle et postes). Fermé par défaut :
        ouvert, ce que vous copiez sur le bureau (un mot de passe, par exemple) peut être lu par le poste.
      '';
    };
    son = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Le son des machines Whonix, en sortie seulement (jamais de micro). Coupé par défaut.";
    };
    releve = lib.mkOption {
      internal = true;
      type = lib.types.nullOr lib.types.package;
      default = null;
      description = "Le relevé en lecture seule du témoin de la barre (`igor-whonix-etat`).";
    };
    essai = lib.mkOption {
      internal = true;
      type = lib.types.attrs;
      default = { };
      description = "Les lignes de commande de QEMU et les bacs (pour essai-whonix.sh).";
    };
  };

  config = lib.mkIf cfg.enable {
    assertions = [
      {
        assertion = tun.enable && tun.coupeCircuit;
        message = "igor.portable.whonix : demande le tunnel et son coupe-circuit (igor.tunnel.enable, igor.tunnel.coupeCircuit) ; la passerelle ne sort que par le tunnel.";
      }
      {
        assertion = config.igor.bureau.enable;
        message = "igor.portable.whonix : demande le bureau d'Igor (igor.bureau.enable), pour savoir quel compte lance les machines.";
      }
      {
        assertion = pkgs.stdenv.hostPlatform.isx86_64;
        message = "igor.portable.whonix : seulement sur x86_64 (les images KVM de Whonix).";
      }
    ];

    igor.portable.whonix.releve = releve;
    igor.portable.whonix.essai = {
      inherit lignes comptes;
      groupes = { ${groupeLecture.nom} = groupeLecture.gid; };
      groupesUtilisateur = map groupeEcran machines;
      conflits = lib.mapAttrs (_: u: u.conflicts or [ ]) unites;
      bacs = lib.mapAttrs (_: u: u.serviceConfig) (lib.filterAttrs (n: _: n != "igor-whonix-reseau") unites);
      interfaces = { inherit pont; passerelle = ifPasserelle; postes = ifPostes; };
      commandes = { inherit installer reseauMonter reseauDefaire igorWhonix jetableTor; };
      lancerPoste = lancerPoste 1;
    };

    # Un compte par machine ; un groupe de fenêtre par machine (votre compte est dans tous, aucun QEMU dans celui
    # d'une autre) ; le groupe qui lit le modèle (les postes).
    users.users = lib.mapAttrs' (machine: c: lib.nameValuePair c.nom {
      isSystemUser = true;
      uid = c.uid;
      group = if lib.hasPrefix "poste-" machine then groupeLecture.nom else c.nom;
      description = "Machine Whonix (QEMU)";
    }) comptes // {
      ${utilisateur}.extraGroups = map groupeEcran machines;
    };
    users.groups = { ${groupeLecture.nom}.gid = groupeLecture.gid; }
      // lib.listToAttrs (map (m: lib.nameValuePair comptes.${m}.nom { gid = comptes.${m}.uid; }) [ "passerelle" "modele" ])
      // lib.genAttrs (map groupeEcran machines) (_: { });

    # Les images (à root ; chaque image a ensuite son compte, posé par igor-whonix-installer), et la prise
    # d'extinction de la passerelle et du modèle, fermée à tout autre compte que le leur.
    systemd.tmpfiles.rules = [
      "d ${dossier} 0755 root root -"
      "d /run/igor-whonix 0755 root root -"
      "d /run/igor-whonix-passerelle 0700 ${comptes.passerelle.nom} root -"
      "d /run/igor-whonix-modele 0700 ${comptes.modele.nom} root -"
    ];

    # Une mise à jour du système ne coupe aucune machine, ni le réseau qui les porte : elle prend au prochain démarrage.
    systemd.services = lib.mapAttrs (_: u: u // { restartIfChanged = false; }) unites // {
      # Avec le portable, si vous le voulez : une seule fois par démarrage. (Un « wantedBy » sur la passerelle elle-même la
      # rallumerait à chaque mise à jour du système, même éteinte exprès.)
      igor-whonix-allumage = lib.mkIf cfg.demarrageAuto {
        description = "Whonix : allume la passerelle avec le portable";
        wantedBy = [ "multi-user.target" ];
        # Après le tunnel : avant lui, le coupe-circuit refuse tout, et Tor (« Connection refused ») espace ses essais.
        after = [ "wg-quick-maison.service" ];
        unitConfig.ConditionPathExists = images.passerelle;
        restartIfChanged = false;
        serviceConfig = { Type = "oneshot"; RemainAfterExit = true; ExecStart = "${systemctl} start --no-block ${unitePasserelle}"; };
      };
      igor-whonix-veille = {
        description = "Whonix : garde la passerelle à l'heure et reliée";
        serviceConfig = {
          Type = "oneshot";
          ExecStart = "${veille}";
          TimeoutStartSec = 330;
          RuntimeDirectory = "igor-whonix-veille";
          RuntimeDirectoryPreserve = true;
          # root, pour redémarrer la passerelle et lire l'état du tunnel ; tout le reste lui est fermé.
          CapabilityBoundingSet = "CAP_NET_ADMIN";
          NoNewPrivileges = true;
          ProtectSystem = "strict";
          ProtectHome = true;
          PrivateTmp = true;
          PrivateDevices = true;
          ProtectClock = true;
          ProtectKernelModules = true;
          ProtectKernelTunables = true;
          RestrictAddressFamilies = [ "AF_UNIX" "AF_NETLINK" ];
          LockPersonality = true;
          MemoryDenyWriteExecute = true;
        };
      };
    };
    systemd.timers.igor-whonix-veille = {
      wantedBy = [ "timers.target" ];
      timerConfig = { OnBootSec = "2min"; OnUnitInactiveSec = "2min"; AccuracySec = "30s"; };
    };
    # Au réveil, tout de suite : c'est là que l'heure de la passerelle a décroché.
    powerManagement.resumeCommands = "${systemctl} start --no-block igor-whonix-veille.service || true";

    # NetworkManager ne s'occupe pas du réseau interne.
    networking.networkmanager.unmanaged = map (n: "interface-name:${n}") ([ pont ] ++ ifToutes);

    # Deux tables à part ; celle du coupe-circuit (tunnel.nix) ne gagne qu'une ligne, en tête de son « transit ».
    igor.tunnel.transitInterne = ''
      # Whonix, seulement sous « br_netfilter » : le pont interne vers lui-même (rien n'y quitte le portable).
      ${transitInterne}
    '';
    networking.nftables.tables.igor_whonix = {
      family = "inet";
      content = reglesInet;
    };
    networking.nftables.tables.igor_whonix_pont = {
      name = "igor_whonix";
      family = "bridge";
      content = reglesPont;
    };

    # Votre compte, depuis la session ouverte à l'écran, démarre et arrête la passerelle et les postes jetables :
    # ces unités-là, ces deux gestes-là, rien d'autre. Tout le reste (dont le modèle) demande l'administrateur.
    # « Depuis la session ouverte à l'écran » n'écarte pas un service de votre session (voir les limites, en haut).
    security.polkit.extraConfig = lib.mkIf cfg.demarrerSansMotDePasse ''
      polkit.addRule(function(action, subject) {
        if (action.id == "org.freedesktop.systemd1.manage-units"
            && subject.user == ${builtins.toJSON utilisateur} && subject.local && subject.active) {
          var unites = ${builtins.toJSON unitesLibres};
          var geste = action.lookup("verb");
          if (unites.indexOf(action.lookup("unit")) >= 0 && (geste == "start" || geste == "stop")) {
            return polkit.Result.YES;
          }
        }
      });
    '';

    environment.systemPackages = [ igorWhonix jetableTor jetableTorBureau installer ];
  };
}

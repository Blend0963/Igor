# Le tunnel de la maison (WireGuard, par wg-quick) et son coupe-circuit (nftables).
#
# Ce que le dépôt ne connaît pas : l'adresse du point d'accès, son port, les clés. Tout cela est dans le
# fichier que vous déposez (igor.tunnel.fichier). Le coupe-circuit reconnaît les paquets de WireGuard à leur
# marque de pare-feu (« fwmark »), celle que wg-quick pose lui-même : il n'a donc besoin d'aucune adresse.
#
# Dans votre fichier wg-quick, pour que tout marche :
#   - « AllowedIPs = 0.0.0.0/0, ::/0 » (tout passe par le tunnel) ;
#   - « DNS = … » (le DNS de la maison : wg-quick l'impose tant que le tunnel est monté) ;
#   - « FwMark = 51820 » (la marque, dite explicitement) ;
#   - « Endpoint = » une adresse en chiffres plutôt qu'un nom : un nom ne peut pas être résolu tant que le
#     coupe-circuit est fermé (il faudrait alors « igor-portail » à chaque démarrage hors de la maison).
#
# LES LIMITES, franchement :
#   - Les règles ont été chargées dans un vrai noyau, dans un réseau isolé avec de fausses interfaces
#     (voir essai-coupe-circuit.sh) : elles laissent passer et refusent ce qui est prévu. Elles n'ont pas
#     été essayées avec un vrai tunnel WireGuard, ni sur le portable.
#   - Le coupe-circuit protège contre une fuite par accident (tunnel tombé, Wi-Fi qui change). Il ne
#     protège pas d'un programme lancé en root, qui peut changer les règles.
#   - La marque ne suffit pas à sortir : un paquet marqué ne passe que vers le point d'accès du tunnel
#     (adresse et port), relevé sur le tunnel lui-même à chaque montée (« wg show maison endpoints »).
#     Un autre tunnel WireGuard, fabriqué par exemple dans NetworkManager avec la même marque, ne sort donc
#     pas ailleurs. Revers : si l'adresse de la maison change pendant que le tunnel est monté, il faut le
#     relancer (« sudo systemctl restart wg-quick-maison »). Ce relevé n'a été essayé qu'avec un faux « wg » ;
#     « igor.tunnel.pointAccesEpingle = false » revient à la marque seule.
#   - Le tunnel est reconnu à son nom et à son genre (« wireguard » pour le noyau) : une interface d'un autre
#     genre simplement nommée « maison » ne laisse rien sortir (essayé). Une AUTRE interface WireGuard nommée
#     « maison », créée par NetworkManager quand le vrai tunnel est descendu, serait reconnue : ses paquets
#     chiffrés, eux, ne sortent que vers le point d'accès épinglé, dont les listes sont vides tant que le vrai
#     tunnel n'est pas monté (raisonné, pas essayé ; ne vaut plus avec « pointAccesEpingle = false »).
#   - Ce que le portable ROUTE (machine virtuelle, conteneur, partage de connexion) ne sort que par le
#     tunnel ; pendant « igor-portail », seul le portable lui-même sort à découvert.
#   - Ces règles ne voient pas ce qui est RELIÉ EN PONT (couche 2) : une carte de machine virtuelle mise dans un
#     même pont que la carte du réseau local passerait à découvert, sans passer devant le coupe-circuit (essayé
#     par la relecture ; avec le module « br_netfilter » chargé, elle est bloquée). Aucun outil d'Igor ne crée un
#     tel pont (le seul pont, celui de Whonix, ne contient aucune carte matérielle et sa table à lui le ferme) ;
#     en créer un demande root, ou une connexion système de NetworkManager. Ne le faites pas.
#   - L'obtention d'une adresse (DHCP) et la découverte des voisins (IPv6) sortent hors du tunnel : sans
#     elles, pas de réseau du tout. Le nom du portable peut donc être vu du réseau local.
#   - Pendant « igor-portail », tous les programmes du portable (pas seulement le navigateur) peuvent
#     sortir à découvert par le DNS et les ports du web, pendant deux minutes.
#   - Pendant « igor-tunnel pause », il n'y a plus de coupe-circuit pour ce qui part du portable : tout sort à
#     découvert, navigateur isolé et machine jetable compris. Ce que le portable ROUTE (partage de connexion)
#     reste refusé. WHONIX, LUI, NE SORT PAS DU TOUT pendant une pause : sa passerelle ne sort que par le tunnel,
#     qui est descendu (voulu : jamais de Tor à découvert ; essayé dans essai-whonix.sh).
#   - La pause dure jusqu'à « igor-tunnel reprise », une mise en veille, un redémarrage, ou un rechargement des
#     règles du pare-feu. Une reconstruction du système ne recharge les règles que si elles ont changé : une
#     reconstruction qui n'y touche pas LAISSE la pause. Il n'y a pas de durée maximale. La fin à la mise en
#     veille (unité liée à « sleep.target ») n'a pas été essayée : ici, pas de systemd.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.tunnel;
  nom = "maison"; # le nom de l'interface du tunnel
  # Le tunnel est reconnu à son nom ET à son genre : une interface d'un autre genre (macvlan, pont, veth…) qu'un
  # programme de la session ferait nommer « maison » par NetworkManager, tunnel descendu, ne laisse rien sortir.
  tunnelSortant = ''oifname "${nom}" meta oifkind "${cfg.genreInterface}"'';
  tunnelEntrant = ''iifname "${nom}" meta iifkind "${cfg.genreInterface}"'';
  unite = "wg-quick-${nom}.service";
  table = "igor_coupe_circuit";
  nft = "${pkgs.nftables}/bin/nft";
  ports = lib.concatMapStringsSep ", " toString cfg.portsPortail;

  regles = ''
    # Les interfaces ouvertes par « igor-portail » ; chaque entrée s'efface seule (le noyau tient le compte).
    set portail {
      type ifname
      flags timeout
    }

    # Les interfaces ouvertes par « igor-tunnel pause » (une panne de la maison qui dure) : tout ce qui part du
    # portable y sort à découvert, jusqu'à « igor-tunnel reprise ». Vide au chargement des règles : au démarrage,
    # et chaque fois que les règles sont rechargées, le coupe-circuit est donc fermé.
    set pause {
      type ifname
    }

    # Le point d'accès du tunnel (adresse et port), relevé à chaque montée : la seule destination d'un paquet marqué.
    set acces4 {
      type ipv4_addr . inet_service
    }
    set acces6 {
      type ipv6_addr . inet_service
    }

    chain sortie {
      type filter hook output priority filter; policy drop;

      # La machine se parle à elle-même.
      oifname "lo" accept
      # Tout ce qui entre dans le tunnel (une interface WireGuard nommée « ${nom} », pas seulement ce nom).
      ${tunnelSortant} accept
      # Les paquets chiffrés de WireGuard lui-même : c'est la seule sortie vers Internet. Ils sont reconnus à
      # leur marque${if cfg.pointAccesEpingle then " ET à leur destination (le point d'accès relevé sur le tunnel) : la marque seule ne suffit pas" else ""}.
      ${if cfg.pointAccesEpingle then ''
        meta mark ${toString cfg.marque} ip daddr . udp dport @acces4 accept
        meta mark ${toString cfg.marque} ip6 daddr . udp dport @acces6 accept
      '' else ''
        meta mark ${toString cfg.marque} meta l4proto udp accept
      ''}
      # Obtenir une adresse sur le réseau où l'on se trouve (DHCP, DHCPv6, voisins IPv6).
      udp sport 68 udp dport 67 accept
      udp sport 546 udp dport 547 accept
      icmpv6 type { nd-router-solicit, nd-neighbor-solicit, nd-neighbor-advert } accept
      ${lib.optionalString (cfg.reseauLocal != [ ]) ''
        # Le réseau local strictement nécessaire (igor.tunnel.reseauLocal).
        ip daddr { ${lib.concatStringsSep ", " cfg.reseauLocal} } accept
      ''}
      # Le portail d'un Wi-Fi public, pendant « igor-portail » seulement : DNS et pages web.
      oifname @portail meta l4proto { tcp, udp } th dport 53 accept
      oifname @portail tcp dport { ${ports} } accept
      # La pause du coupe-circuit (« igor-tunnel pause ») : tout sort par ces interfaces, à découvert.
      oifname @pause accept

      # Tout le reste est refusé tout de suite (un programme le sait aussitôt, au lieu d'attendre).
      counter reject with icmpx type admin-prohibited
    }

    # Ce que le portable route (machine virtuelle, conteneur, partage de connexion) : par le tunnel, ou pas du tout.
    chain transit {
      type filter hook forward priority filter; policy drop;

      ${cfg.transitInterne}
      # Vers le tunnel.
      ${tunnelSortant} accept
      # Les réponses qui en reviennent, pour une connexion sortie par lui.
      ${tunnelEntrant} ct state established,related accept
      counter reject with icmpx type admin-prohibited
    }
  '';

  # igor-point-acces : relève le point d'accès du tunnel et le donne au coupe-circuit (lancé en root quand le
  # tunnel monte et quand les règles sont rechargées ; à la main : « sudo igor-point-acces »). Tunnel absent :
  # les deux listes restent vides, rien de marqué ne sort.
  # La première moitié lit sur son entrée les lignes de « wg show … endpoints » (« clé, point d'accès ») : seules
  # une adresse et un port de bonne forme entrent dans les règles. C'est elle que essai-coupe-circuit.sh essaie.
  remplir = pkgs.writeShellScriptBin "igor-point-acces-remplir" ''
    export PATH=${lib.makeBinPath [ pkgs.nftables pkgs.gnugrep ]}:$PATH
    nft flush set inet ${table} acces4 || exit 0
    nft flush set inet ${table} acces6 || exit 0
    while read -r _ point; do
      port="''${point##*:}"
      adresse="''${point%:*}"
      printf '%s' "$port" | grep -Eqx '[0-9]{1,5}' || continue
      case "$adresse" in
        \[*\])
          adresse="''${adresse#[}"; adresse="''${adresse%]}"; adresse="''${adresse%%\%*}"
          printf '%s' "$adresse" | grep -Eqx '[0-9A-Fa-f:.]{2,45}' || continue
          nft add element inet ${table} acces6 "{ $adresse . $port }" || true ;;
        *)
          printf '%s' "$adresse" | grep -Eqx '([0-9]{1,3}\.){3}[0-9]{1,3}' || continue
          nft add element inet ${table} acces4 "{ $adresse . $port }" || true ;;
      esac
    done
    exit 0
  '';
  pointAcces = pkgs.writeShellScriptBin "igor-point-acces" ''
    ${pkgs.nftables}/bin/nft list table inet ${table} > /dev/null 2>&1 || exit 0
    if [ "''${1:-}" = vider ]; then
      ${remplir}/bin/igor-point-acces-remplir < /dev/null
    else
      ${pkgs.wireguard-tools}/bin/wg show ${nom} endpoints 2> /dev/null | ${remplir}/bin/igor-point-acces-remplir
    fi
    exit 0
  '';

  # igor-portail-ouvrir : lancé en root par l'unité ci-dessous.
  ouvrir = pkgs.writeShellScript "igor-portail-ouvrir" ''
    set -u
    # Le tunnel descend : le DNS redevient celui du Wi-Fi, sans quoi la page du portail ne s'ouvre pas.
    systemctl stop ${unite} || true
    # On ouvre les seules interfaces matérielles (Wi-Fi, Ethernet), pour 130 secondes au plus.
    for chemin in /sys/class/net/*; do
      [ -e "$chemin/device" ] || continue
      ${nft} add element inet ${table} portail "{ \"$(basename "$chemin")\" timeout 130s }" || true
    done
    sleep 120
  '';

  # igor-portail-fermer : quoi qu'il arrive à la commande d'avant.
  fermer = pkgs.writeShellScript "igor-portail-fermer" ''
    # Le tunnel remonte pendant que la porte est encore entrouverte (utile si son point d'accès est un nom)…
    timeout 20 systemctl start ${unite} || true
    # … puis on referme.
    ${nft} flush set inet ${table} portail || true
  '';

  # ----- igor-tunnel pause | reprise | etat : une panne de la maison qui dure -----
  # Le tunnel ne monte plus, donc plus d'Internet (c'est le rôle du coupe-circuit). « pause » le suspend : le tunnel
  # descend et tout sort à découvert, jusqu'à « reprise », une mise en veille, un rechargement des règles (une
  # reconstruction qui les change ; une qui n'y touche pas laisse la pause), ou le prochain redémarrage. Rien n'est
  # écrit sur le disque : l'état vit dans /run (en mémoire) et dans une liste des règles, vide à leur chargement.
  # Les règles ne sont ni vidées ni retirées : elles consultent la liste « pause ».
  # QUI PEUT LE FAIRE : comme « igor-portail », c'est une unité du système que votre compte demande à démarrer ;
  # polkit ouvre la fenêtre d'administrateur (mot de passe, ou le doigt si igor.portable.empreinte). Ni le service
  # d'Igor ni le site ne la lancent : le service ne fait que LIRE le fichier d'état (essai : tests/test_tunnel.py).
  unitePause = "igor-tunnel-pause.service";
  etatPause = "/run/igor-tunnel/pause";
  # Lancé en root par l'unité, sans argument.
  suspendre = pkgs.writeShellScript "igor-tunnel-suspendre" ''
    set -u
    # Le tunnel descend d'abord : le DNS et la route redeviennent ceux du réseau où l'on est.
    systemctl stop ${unite} || true
    # Puis on ouvre les seules interfaces matérielles (Wi-Fi, Ethernet), sans limite de temps.
    for chemin in /sys/class/net/*; do
      [ -e "$chemin/device" ] || continue
      ${nft} add element inet ${table} pause "{ \"$(basename "$chemin")\" }" || true
    done
    umask 022
    printf 'depuis=%s\n' "$(date +%s)" > ${etatPause}
  '';
  # Quoi qu'il arrive à la commande d'avant, et à chaque rechargement des règles : d'abord refermer, ensuite le tunnel.
  reprendre = pkgs.writeShellScript "igor-tunnel-reprendre" ''
    ${nft} flush set inet ${table} pause || true
    rm -f ${etatPause}
    timeout 20 systemctl start ${unite} || true
  '';
  # ----- igor-tunnel relance : le tunnel redémarre, le coupe-circuit RESTE FERMÉ -----
  # C'est aussi le bouton « Réessayer » de l'avis « Tunnel déconnecté » (tunnel-etat.nix). Une unité fixe, sans
  # argument, demandée par votre compte comme les deux autres (polkit). Pendant une pause ou un portail, elle ne fait
  # rien : ces deux-là relancent le tunnel eux-mêmes en se refermant.
  uniteRelance = "igor-tunnel-relance.service";
  # Lancé en root par l'unité, sans argument. Elle n'ouvre jamais rien : elle vérifie d'abord que les deux listes
  # qui ouvrent le coupe-circuit sont vides ; si les règles ne sont pas là, elle ne touche pas au tunnel.
  relancer = pkgs.writeShellScript "igor-tunnel-relancer" ''
    set -u
    if [ -e ${etatPause} ]; then echo "Coupe-circuit en pause : rien à relancer."; exit 0; fi
    for u in ${unitePause} igor-portail.service; do
      case "$(systemctl is-active "$u")" in
        active|activating|deactivating|reloading) echo "$u est en cours : rien à relancer."; exit 0 ;;
      esac
    done
    ${nft} flush set inet ${table} portail || exit 1
    ${nft} flush set inet ${table} pause || exit 1
    exec timeout 45 systemctl restart ${unite}
  '';
  tunnel = pkgs.writeShellScriptBin "igor-tunnel" ''
    usage() {
      echo "Usage : igor-tunnel pause     suspend le coupe-circuit (panne de la maison) : tout sort à découvert" >&2
      echo "        igor-tunnel reprise   remet le coupe-circuit, puis relance le tunnel" >&2
      echo "        igor-tunnel relance   redémarre le tunnel, coupe-circuit fermé" >&2
      echo "        igor-tunnel etat      dit où l'on en est" >&2
      exit 2
    }
    [ $# -eq 1 ] || usage
    case "$1" in
      pause)
        if [ -e ${etatPause} ]; then echo "Le coupe-circuit est déjà en pause : le portable sort hors tunnel. Pour reprendre : igor-tunnel reprise"; exit 0; fi
        echo "Le tunnel va descendre et le coupe-circuit être suspendu : TOUT le portable sortira à découvert, sans la"
        echo "maison (le réseau où vous êtes voit votre trafic, les sites voient son adresse), y compris le navigateur"
        echo "isolé et la machine jetable. Whonix, lui, ne sort plus du tout (Tor ne passe que par le tunnel)."
        echo "Cela dure jusqu'à « igor-tunnel reprise », la mise en veille ou le prochain redémarrage."
        # Le mot de passe administrateur (ou l'empreinte) est demandé par polkit.
        systemctl start ${unitePause} || { echo "Rien n'a changé : le coupe-circuit est toujours fermé." >&2; exit 1; }
        if [ -e ${etatPause} ]; then
          ${pkgs.libnotify}/bin/notify-send -a Igor -u critical "Hors tunnel" "Le coupe-circuit est en pause : tout le portable sort à découvert. Pour reprendre : igor-tunnel reprise" 2>/dev/null || true
          echo "Coupe-circuit en pause. Pour reprendre : igor-tunnel reprise"
        else
          echo "La pause n'a pas pris : le coupe-circuit est toujours fermé." >&2; exit 1
        fi ;;
      reprise)
        if [ ! -e ${etatPause} ] && ! systemctl is-active --quiet ${unitePause}; then echo "Le coupe-circuit n'est pas en pause."; exit 0; fi
        systemctl stop ${unitePause} || { echo "Rien n'a changé : le coupe-circuit est toujours en pause." >&2; exit 1; }
        if [ -e ${etatPause} ]; then echo "La reprise n'a pas pris : le coupe-circuit est toujours en pause." >&2; exit 1; fi
        if systemctl is-active --quiet ${unite}; then
          echo "Coupe-circuit refermé, tunnel relancé. Si la maison ne répond pas encore, il n'y a pas de réseau : c'est voulu."
        else
          echo "Coupe-circuit refermé, mais le tunnel n'est PAS monté : il n'y a plus de réseau tant qu'il ne monte pas." >&2
          echo "(« systemctl status ${unite} » ; « igor-tunnel pause » pour ressortir à découvert.)" >&2
          exit 3
        fi ;;
      relance)
        if [ -e ${etatPause} ]; then echo "Le coupe-circuit est en pause : igor-tunnel reprise le referme et relance le tunnel." >&2; exit 1; fi
        # Le mot de passe administrateur (ou l'empreinte) est demandé par polkit.
        systemctl start ${uniteRelance} || { echo "Le tunnel n'a pas pu être relancé ; le coupe-circuit est toujours fermé." >&2; exit 1; }
        echo "Tunnel relancé, coupe-circuit fermé. Le cadenas de la barre passe au vert quand la maison répond." ;;
      etat)
        if [ -e ${etatPause} ]; then
          echo "HORS TUNNEL : le coupe-circuit est en pause, tout le portable sort à découvert. Pour reprendre : igor-tunnel reprise"
        elif systemctl is-active --quiet ${unite}; then
          echo "Coupe-circuit fermé, tunnel monté : rien ne sort hors du tunnel."
        else
          echo "Coupe-circuit fermé, tunnel descendu : il n'y a pas de réseau."
        fi ;;
      *) usage ;;
    esac
  '';

  portail = pkgs.writeShellScriptBin "igor-portail" ''
    case "''${1:-}" in
      fin)
        exec systemctl stop igor-portail.service ;;
      "")
        if [ -e ${etatPause} ]; then
          echo "Le coupe-circuit est déjà en pause (igor-tunnel etat) : le portable sort hors tunnel, le portail s'ouvre tel quel."
          exit 0
        fi
        echo "Pendant 2 minutes, le tunnel est descendu et le coupe-circuit laisse passer le DNS et le web,"
        echo "pour ouvrir la page d'accueil du Wi-Fi. Tout le portable est alors à découvert sur ces ports."
        echo "Ensuite tout se referme seul et le tunnel remonte. Pour refermer avant : igor-portail fin"
        # Le mot de passe administrateur (ou l'empreinte) est demandé par polkit.
        exec systemctl start --no-block igor-portail.service ;;
      *)
        echo "Usage : igor-portail        ouvre pour 2 minutes" >&2
        echo "        igor-portail fin    referme tout de suite" >&2
        exit 2 ;;
    esac
  '';
in
{
  config = lib.mkIf cfg.enable (lib.mkMerge [
    {
      assertions = [
        {
          assertion = !(lib.hasPrefix "/nix/store" cfg.fichier);
          message = "igor.tunnel.fichier ne doit pas être dans /nix/store : ce dossier est lisible de tous.";
        }
      ];

      # --- Le tunnel, monté au démarrage ---
      networking.wg-quick.interfaces.${nom} = {
        configFile = cfg.fichier;
        autostart = true;
      };

      systemd.services."wg-quick-${nom}" = {
        # Monter le tunnel n'a pas besoin que le réseau soit déjà là (WireGuard attend son heure) : on
        # n'attend donc pas « réseau en ligne », qui échoue sur un portable démarré sans Wi-Fi.
        requires = lib.mkForce [ ];
        after = lib.mkForce [ "network.target" "nftables.service" ];
        # Sans le fichier, on ne s'acharne pas ; avec, on réessaie tant que le tunnel n'est pas monté.
        # Et jamais pendant « igor-tunnel pause » : une mise à jour du système relance tout ce que veut le démarrage, donc
        # ce tunnel, que vous aviez coupé, et l'écran le disait toujours « Désactivé ». La reprise efface ce fichier avant.
        unitConfig.ConditionPathExists = [ cfg.fichier "!${etatPause}" ];
        unitConfig.StartLimitIntervalSec = 0;
        serviceConfig.Restart = "on-failure";
        serviceConfig.RestartSec = 20;
      };
    }

    # Sans le coupe-circuit, pas de réseau : si « nftables.service » échoue, NetworkManager ne démarre pas
    # (et s'arrête avec lui). Mieux vaut un portable sans réseau qu'un portable à découvert sans le savoir.
    (lib.mkIf (cfg.coupeCircuit && config.networking.networkmanager.enable) {
      systemd.services.NetworkManager = {
        requires = [ "nftables.service" ];
        after = [ "nftables.service" ];
      };
    })

    (lib.mkIf (cfg.coupeCircuit && cfg.pointAccesEpingle) {
      # Le point d'accès est relevé quand le tunnel monte, oublié quand il descend, et relevé de nouveau quand
      # les règles sont rechargées (une reconstruction du système les remet à neuf, listes vides).
      systemd.services."wg-quick-${nom}".serviceConfig = {
        ExecStartPost = [ "${pointAcces}/bin/igor-point-acces" ];
        ExecStopPost = [ "${pointAcces}/bin/igor-point-acces vider" ];
      };
      environment.systemPackages = [ pointAcces ];
      igor.tunnel.commandes = { inherit pointAcces remplir; };
      systemd.services.nftables.serviceConfig = {
        ExecStartPost = lib.mkAfter [ "${pointAcces}/bin/igor-point-acces" ];
        ExecReload = lib.mkAfter [ "${pointAcces}/bin/igor-point-acces" ];
      };
    })

    {

      # Le filtre « chemin de retour » strict du pare-feu jette les réponses qui reviennent par le tunnel.
      networking.firewall.checkReversePath = "loose";
    }

    (lib.mkIf cfg.coupeCircuit {
      # --- Le coupe-circuit : une table nftables à part, chargée au démarrage avant le réseau ---
      networking.nftables.enable = true;
      networking.nftables.tables.${table} = {
        family = "inet";
        content = regles;
      };

      # --- igor-portail : desserrer deux minutes pour la page d'accueil d'un Wi-Fi ; igor-tunnel : la pause ---
      environment.systemPackages = [ portail tunnel ];
      igor.tunnel.commandes = { inherit suspendre reprendre relancer tunnel portail; };
      systemd.services.igor-tunnel-relance = {
        description = "Redémarre le tunnel de la maison, coupe-circuit fermé";
        path = [ pkgs.coreutils config.systemd.package ];
        after = [ "nftables.service" ];
        serviceConfig = {
          Type = "oneshot";
          ExecStart = "${relancer}";
          TimeoutStartSec = 60;
        };
      };
      systemd.services.igor-tunnel-pause = {
        description = "Pause du coupe-circuit (panne de la maison) : tout sort à découvert jusqu'à la reprise";
        path = [ pkgs.coreutils config.systemd.package ];
        # Jamais au démarrage : cette unité n'est voulue par rien, et son état vit dans /run.
        # La pause ne survit pas à une mise en veille : on s'endort chez soi, on se réveille ailleurs, et tout
        # sortirait à découvert sur un réseau inconnu. Entrer en veille arrête l'unité (donc referme, puis relance
        # le tunnel) AVANT de s'endormir. Au réveil, si la maison ne répond toujours pas : « igor-tunnel pause ».
        # (Non essayé : pas de systemd ici. Si cela ne prenait pas, la pause durerait comme avant.)
        conflicts = [ "sleep.target" ];
        before = [ "sleep.target" ];
        serviceConfig = {
          Type = "oneshot";
          RemainAfterExit = true;
          RuntimeDirectory = "igor-tunnel";
          RuntimeDirectoryMode = "0755";
          ExecStart = "${suspendre}";
          ExecStopPost = "${reprendre}";
          TimeoutStopSec = 40;
        };
      };
      # Les règles rechargées (une reconstruction du système qui les change) repartent d'une liste « pause » vide :
      # la pause s'arrête avec elles, pour que l'état affiché dise vrai. Une reconstruction qui ne change pas les
      # règles ne les recharge pas : la pause continue, et l'état affiché le dit.
      systemd.services.nftables.serviceConfig = {
        ExecStartPost = lib.mkAfter [ "${config.systemd.package}/bin/systemctl stop --no-block ${unitePause}" ];
        ExecReload = lib.mkAfter [ "${config.systemd.package}/bin/systemctl stop --no-block ${unitePause}" ];
      };
      systemd.services.igor-portail = {
        description = "Ouvre le coupe-circuit deux minutes (portail d'un Wi-Fi), puis le referme";
        path = [ pkgs.coreutils config.systemd.package ];
        serviceConfig = {
          Type = "simple";
          ExecStart = "${ouvrir}";
          ExecStopPost = "${fermer}";
          # Filet de sécurité : jamais plus de trois minutes, quoi qu'il arrive.
          RuntimeMaxSec = 180;
          TimeoutStopSec = 40;
        };
      };
    })
  ]);
}

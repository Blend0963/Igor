# L'état du tunnel, visible en permanence : le cadenas de la barre et deux notifications locales.
# La commande est dans igor-tunnel-etat.sh (essayée avec de faux outils par tests/test_tunnel_etat.py).
#
# DEUX MORCEAUX :
#   1. le relevé (« igor-tunnel-etat », unité du système) : toutes les 5 secondes, il demande à WireGuard l'heure
#      de la dernière poignée de main du tunnel « maison » et écrit /run/igor-tunnel-etat/etat (« monte » ou
#      « essai »). Lire cette heure demande un droit du système (CAP_NET_ADMIN) : c'est le SEUL qu'a l'unité, sous
#      un compte à elle, système en lecture seule. Elle ne monte, ne coupe ni ne règle rien.
#   2. l'avis (« igor-tunnel-avis », unité de votre session) : lit ce fichier et envoie « Tunnel de la maison
#      connecté » (première connexion, puis chaque retour) et « Tunnel déconnecté » (après 30 secondes
#      d'essai, une fois par épisode), avec deux boutons : « Réessayer » lance « igor-tunnel relance », « Portail
#      Wi-Fi » lance « igor-portail ». Ce sont les commandes de tunnel.nix, sans argument libre : votre compte demande
#      une unité fixe du système, polkit ouvre la fenêtre d'administrateur. Aucun droit de plus ; jamais la pause.
# La surcouche lit le même fichier pour le cadenas de la barre : elle n'appelle jamais « wg ».
#
# NON ESSAYÉ ICI : l'unité sous systemd (le droit CAP_NET_ADMIN donné à un compte sans privilège suffit-il à
# « wg show » ? Sinon le cadenas reste sur « Connexion… » : dites-le), la fenêtre d'administrateur ouverte depuis
# l'unité de session, et tout cela avec un vrai tunnel.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.tunnel;
  script = builtins.path { path = ./igor-tunnel-etat.sh; name = "igor-tunnel-etat.sh"; };
  envelopper = nom: outils: argument: pkgs.writeShellScriptBin nom ''
    unset BASH_ENV ENV IGOR_TUNNEL_TOURS
    export IGOR_TUNNEL_NOM=maison
    export IGOR_TUNNEL_ETAT=/run/igor-tunnel-etat/etat
    export IGOR_TUNNEL_PAUSE=/run/igor-tunnel/pause
    export IGOR_TUNNEL_PAS=5
    export PATH=${lib.makeBinPath ([ pkgs.coreutils pkgs.gnugrep pkgs.gnused pkgs.gawk ] ++ outils)}
    exec ${pkgs.bash}/bin/bash ${script} ${argument}
  '';
  releve = envelopper "igor-tunnel-etat" [ pkgs.wireguard-tools ] "--releve";
  # Les deux boutons n'existent qu'avec le coupe-circuit : sans lui, ces commandes ne sont pas là, et l'avis n'en a pas.
  boutons = lib.optionals cfg.coupeCircuit [ cfg.commandes.tunnel cfg.commandes.portail config.systemd.package ];
  avis = envelopper "igor-tunnel-avis" ([ pkgs.libnotify ] ++ boutons) "--avis";
  attendre = pkgs.writeShellScriptBin "igor-attendre-notifications" ''
    for _ in $(${pkgs.coreutils}/bin/seq 40); do
      case "$(${config.systemd.package}/bin/busctl --user call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus NameHasOwner s org.freedesktop.Notifications 2>/dev/null)" in
        *true*) exit 0 ;;
      esac
      ${pkgs.coreutils}/bin/sleep 0.5
    done
    exit 0
  '';
in
{
  config = lib.mkIf (cfg.enable && config.igor.bureau.enable) {
    users.groups.igor-tunnel-etat = { };
    users.users.igor-tunnel-etat = {
      isSystemUser = true;
      group = "igor-tunnel-etat";
      description = "Le relevé de l'état du tunnel (lecture seule)";
    };
    systemd.services.igor-tunnel-etat = {
      description = "Relève l'état du tunnel de la maison (ne monte ni ne coupe rien)";
      wantedBy = [ "multi-user.target" ];
      serviceConfig = {
        Type = "simple";
        ExecStart = "${releve}/bin/igor-tunnel-etat";
        Restart = "always";
        RestartSec = 10;
        User = "igor-tunnel-etat";
        Group = "igor-tunnel-etat";
        RuntimeDirectory = "igor-tunnel-etat";
        RuntimeDirectoryMode = "0755";
        UMask = "0022";
        # Le seul droit : interroger WireGuard (netlink). Aucun réseau vers l'extérieur.
        AmbientCapabilities = [ "CAP_NET_ADMIN" ];
        CapabilityBoundingSet = [ "CAP_NET_ADMIN" ];
        RestrictAddressFamilies = [ "AF_NETLINK" "AF_UNIX" ];
        IPAddressDeny = "any";
        NoNewPrivileges = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
        PrivateDevices = true;
        ProtectKernelTunables = true;
        ProtectKernelModules = true;
        ProtectKernelLogs = true;
        ProtectControlGroups = true;
        ProtectHostname = true;
        ProtectClock = true;
        LockPersonality = true;
        MemoryDenyWriteExecute = true;
        RestrictRealtime = true;
        RestrictSUIDSGID = true;
        RestrictNamespaces = true;
        SystemCallArchitectures = "native";
        SystemCallFilter = [ "@system-service" ];
      };
    };

    systemd.user.services.igor-tunnel-avis = {
      description = "Igor : dit quand le tunnel de la maison se connecte, ou n'y arrive pas";
      unitConfig.ConditionUser = config.igor.bureau.utilisateur;
      wantedBy = [ "graphical-session.target" ];
      partOf = [ "graphical-session.target" ];
      after = [ "graphical-session.target" ];
      serviceConfig = {
        Type = "simple";
        # Les notifications d'abord : la surcouche prend leur service quelques instants après l'ouverture de la session.
        # Vingt secondes au plus, puis on commence quand même (l'avis ne dépend pas d'elles pour surveiller).
        ExecStartPre = "${attendre}/bin/igor-attendre-notifications";
        ExecStart = "${avis}/bin/igor-tunnel-avis";
        Restart = "on-failure";
        RestartSec = 10;
        NoNewPrivileges = true;
      };
    };
  };
}

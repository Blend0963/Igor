# Le service d'Igor : une unité de la session de l'utilisateur (jamais root), enfermée autant que possible.
#
# Il n'écrit que dans deux dossiers : ~/.config/igor (la clé de l'appareil, l'appairage, les réglages) et
# $XDG_RUNTIME_DIR/igor (le fichier d'état et la prise locale). Tout le reste est en lecture seule pour lui.
# Il doit quand même pouvoir appeler loginctl, notify-send, iw et pactl : d'où ce qui reste ouvert, noté ligne à ligne.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  paquet = pkgs.callPackage ./paquet.nix { };

  # Les réglages venus du fichier NixOS, au format que lit le service (bureau.toml).
  marque = "# Écrit par le module NixOS d'Igor : modifiez igor.bureau dans votre configuration, pas ce fichier.";
  reglages = pkgs.writeText "bureau.toml" (
    ''
      ${marque}
      wifi_maison = ${builtins.toJSON cfg.wifiMaison}
      processus_verrou = ["hyprlock"]
    ''
    + lib.optionalString (cfg.piece != null) ''
      piece = ${builtins.toJSON cfg.piece}
    ''
  );

  # Avant chaque démarrage : crée ~/.config/igor (700) et y pose bureau.toml. Un fichier que vous avez écrit
  # vous-même (sans la première ligne ci-dessus) n'est jamais touché : il garde la main.
  preparer = pkgs.writeShellScript "igor-bureau-preparer" ''
    set -eu
    umask 077
    dossier="$HOME/.config/igor"
    mkdir -p "$dossier"
    fichier="$dossier/bureau.toml"
    if [ ! -e "$fichier" ] || [ "$(head -n 1 "$fichier")" = ${lib.escapeShellArg marque} ]; then
      cp --remove-destination ${reglages} "$fichier.nouveau"
      chmod 600 "$fichier.nouveau"
      mv -f "$fichier.nouveau" "$fichier"
    fi
  '';

  durci = {
    # --- le système de fichiers ---
    ProtectSystem = "strict"; # tout le système en lecture seule…
    ProtectHome = "read-only"; # … le dossier personnel aussi…
    ReadWritePaths = [ "%h/.config/igor" ]; # … sauf le dossier d'Igor (et $XDG_RUNTIME_DIR/igor, plus bas)
    PrivateTmp = true;
    # --- le noyau ---
    ProtectKernelTunables = true;
    ProtectKernelModules = true;
    ProtectKernelLogs = true;
    ProtectControlGroups = true;
    ProtectHostname = true;
    LockPersonality = true;
    RestrictRealtime = true;
    RestrictSUIDSGID = true;
    RestrictNamespaces = true;
    SystemCallArchitectures = "native";
    SystemCallFilter = [ "@system-service" "~@privileged" ];
    CapabilityBoundingSet = "";
    # --- le réseau : le site d'Igor (IPv4, IPv6), les prises locales (D-Bus, PipeWire), le Wi-Fi (netlink, pour iw) ---
    RestrictAddressFamilies = [ "AF_UNIX" "AF_INET" "AF_INET6" "AF_NETLINK" ];
    # Laissés ouverts exprès : /proc (voir si une caméra sert, si hyprlock tourne), /sys (la batterie), /dev.
    # /nix/var/nix/profiles (la version du système en service) reste lisible : « ProtectSystem = strict » met le
    # système en lecture seule, il ne le cache pas, et le service ne fait qu'y lire le nom de quelques liens.
    # Pas de « MemoryDenyWriteExecute » : la bibliothèque de chiffrement de Python peut en avoir besoin.
  };
in
{
  config = lib.mkIf cfg.enable {
    # Les commandes « igor » et « igor-bureau » pour tout le monde.
    environment.systemPackages = [ paquet ];

    # Le dossier d'Igor doit exister avant le démarrage du service (l'enfermement refuse un dossier absent) :
    # cette petite unité, non enfermée, le crée et pose les réglages. Elle repasse à chaque démarrage.
    systemd.user.services.igor-bureau-preparer = {
      description = "Igor sur le PC : dossier et réglages";
      unitConfig.ConditionUser = cfg.utilisateur;
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${preparer}";
        NoNewPrivileges = true;
      };
    };

    systemd.user.services.igor-bureau = {
      description = "Igor sur le PC (état du bureau, ordres, prise locale)";
      # Seulement dans la session du compte choisi, pas dans celle des autres comptes.
      unitConfig.ConditionUser = cfg.utilisateur;
      unitConfig.StartLimitIntervalSec = 0;
      wantedBy = [ "default.target" ];
      requires = [ "igor-bureau-preparer.service" ];
      after = [ "igor-bureau-preparer.service" ];
      serviceConfig = {
        Type = "simple";
        ExecStart = "${paquet}/bin/igor-bureau service";
        Restart = "always";
        RestartSec = 10;
        # Le service n'a besoin d'aucun privilège et n'en gagne aucun.
        NoNewPrivileges = true;
        UMask = "0077";
        Nice = 5;
        # $XDG_RUNTIME_DIR/igor, créé en 700 au démarrage et effacé à l'arrêt.
        RuntimeDirectory = "igor";
        RuntimeDirectoryMode = "0700";
      } // lib.optionalAttrs cfg.durcissement durci;
    };
  };
}

# Les cloisons se mettent à jour SEULES, chaque jour : la machine jetable (QEMU, son noyau, Mullvad Browser) et le
# navigateur isolé. Le reste du portable garde sa mise à jour confirmée à la main (maj.nix) : ici, ce qui se renouvelle
# ne tourne que DANS une cloison (« interieurs », cloisons.nix), et un navigateur en retard d'une faille est le vrai
# danger. Ce qui enferme (les commandes, cage, bubblewrap, slirp4netns, le pare-feu) ne change qu'avec le système.
#
# Comment : une unité du système, sous le compte « igor-cloisons », sans droit d'administrateur, construit les mêmes
# intérieurs avec le dernier « nixos-unstable » et pose un lien dans /var/lib/igor-cloisons (igor-cloisons-maj.sh). Les
# cloisons prennent ce lien s'il a été fait POUR le système en service, sinon la version du système. Une fenêtre déjà
# ouverte garde sa version : fermez-la et rouvrez-la.
#
# Pas ici : Whonix (son propre système ; igor-whonix rappelle ses mises à jour) et les machines de Boxes (c'est le
# système que vous y avez installé qui se met à jour).
{ config, lib, pkgs, ... }:

let
  p = config.igor.portable;
  dossier = p.cloisons.dossierMaj;

  # Dit à l'ouverture d'une cloison, au bout d'une semaine sans succès, avec la cause. Rien n'est empêché.
  avertir = ''
    ( verifie="$(${pkgs.coreutils}/bin/head -c 12 ${dossier}/verifie 2> /dev/null)" || verifie=""
      # Jamais réussi : on compte depuis l'installation.
      [ -n "$verifie" ] || verifie="$(${pkgs.coreutils}/bin/stat -c %Y ${dossier}/installe 2> /dev/null)" || verifie=""
      case "$verifie" in ""|*[!0-9]*) exit 0 ;; esac
      jours=$(( ($(${pkgs.coreutils}/bin/date +%s) - 10#$verifie) / 86400 ))
      [ "$jours" -ge 7 ] || exit 0
      case "$(${pkgs.coreutils}/bin/head -c 20 ${dossier}/cause 2> /dev/null)" in
        place) quoi="Il manque de la place sur le disque." ;;
        construction) quoi="La nouvelle version ne se prépare pas : « systemctl status igor-cloisons-maj » dit pourquoi." ;;
        recul) quoi="La version proposée est plus vieille que la vôtre : elle est refusée." ;;
        *) quoi="Laissez le portable sur secteur, avec le tunnel." ;;
      esac
      ${pkgs.coreutils}/bin/timeout 2 ${pkgs.libnotify}/bin/notify-send -a Igor -u critical "Cloisons pas à jour depuis $jours jours" "$quoi" 2> /dev/null
    ) || true
  '';

  suivies = lib.optional p.machineJetable.enable { nom = "jetable"; paquet = p.cloisons.interieurs.jetable; }
    ++ lib.optional p.navigateurIsole.enable { nom = "navigateur"; paquet = p.cloisons.interieurs.navigateur; };
  # La date du NixOS du système (« 26.11.20261220.abcdef0 »), ou rien.
  dateSysteme = let m = builtins.match "[0-9.]+(pre)?[.]([0-9]{8})[.].*" lib.version; in if m == null then "" else builtins.elemAt m 1;

  commande = pkgs.writeShellScript "igor-cloisons-maj" ''
    unset BASH_ENV ENV
    export CLOISONS_ETAT=${dossier} CLOISONS_DOSSIER=/etc/nixos CLOISONS_MACHINE=portable CLOISONS_PAUSE=/run/igor-tunnel/pause
    export CLOISONS_INTERIEURS=${lib.escapeShellArg (lib.concatMapStringsSep " " (c: "${c.nom}=${c.paquet}") suivies)}
    export CLOISONS_MAGASIN=/nix/store CLOISONS_PLACE=15 CLOISONS_PAS=1 CLOISONS_DATE=${lib.escapeShellArg dateSysteme}
    export HOME=/var/cache/igor-cloisons XDG_CACHE_HOME=/var/cache/igor-cloisons
    export PATH=${lib.makeBinPath [ pkgs.coreutils pkgs.gawk pkgs.gnugrep pkgs.gnused pkgs.gitMinimal config.nix.package ]}
    exec ${pkgs.bash}/bin/bash ${builtins.path { path = ./igor-cloisons-maj.sh; name = "igor-cloisons-maj.sh"; }}
  '';
in
{
  options.igor.portable.cloisons = {
    majAutomatique = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = "Renouveler seules, chaque jour, la machine jetable et le navigateur isolé (le reste du portable attend toujours votre accord).";
    };
    dossierMaj = lib.mkOption {
      internal = true;
      readOnly = true;
      type = lib.types.str;
      default = "/var/lib/igor-cloisons";
      description = "Où sont posés les liens vers les versions renouvelées.";
    };
    avertirMaj = lib.mkOption {
      internal = true;
      type = lib.types.lines;
      default = "";
      description = "Ce que les commandes des cloisons lancent à l'ouverture : l'avis d'une mise à jour en retard.";
    };
  };

  config = lib.mkIf (p.cloisons.majAutomatique && suivies != [ ]) {
    igor.portable.cloisons.avertirMaj = avertir;
    systemd.tmpfiles.rules = [ "d ${dossier} 0755 igor-cloisons igor-cloisons -" "f ${dossier}/installe 0644 igor-cloisons igor-cloisons -" ];
    # Les versions remplacées prennent vite des gigaoctets. Ce ménage n'efface que ce que plus rien n'utilise : les
    # versions du système que vous gardez pour revenir en arrière restent.
    nix.gc = { automatic = lib.mkDefault true; dates = lib.mkDefault "weekly"; };
    users.groups.igor-cloisons = { };
    users.users.igor-cloisons = { isSystemUser = true; group = "igor-cloisons"; description = "La mise à jour des cloisons d'Igor"; };
    systemd.services.igor-cloisons-maj = {
      description = "Renouvelle la machine jetable et le navigateur isolé (rien d'autre)";
      # Sur secteur, et jamais à découvert pendant la pause du coupe-circuit.
      unitConfig = { ConditionPathExists = [ "/etc/nixos/flake.lock" "!/run/igor-tunnel/pause" ]; ConditionACPower = true; };
      restartIfChanged = false;
      serviceConfig = {
        Type = "oneshot";
        User = "igor-cloisons";
        Group = "igor-cloisons";
        StateDirectory = "igor-cloisons";
        StateDirectoryMode = "0755";
        CacheDirectory = "igor-cloisons";
        CacheDirectoryMode = "0700";
        UMask = "0022";
        ExecStart = commande;
        # Les sources de NixOS téléchargées pour l'occasion ne s'accumulent pas.
        ExecStopPost = "${pkgs.findutils}/bin/find /var/cache/igor-cloisons -mindepth 1 -delete";
        TimeoutStartSec = 3 * 3600;
        Nice = 15;
        IOSchedulingClass = "idle";
        CPUWeight = 20;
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
        RestrictRealtime = true;
        RestrictSUIDSGID = true;
        RestrictNamespaces = true;
        RestrictAddressFamilies = [ "AF_UNIX" "AF_INET" "AF_INET6" ];
        SystemCallArchitectures = "native";
        CapabilityBoundingSet = "";
      };
    };
    systemd.timers.igor-cloisons-maj = {
      description = "Le renouvellement quotidien des cloisons";
      wantedBy = [ "timers.target" ];
      # Toutes les trois heures : sans nouvelle version, il s'arrête après une seule question au dépôt.
      timerConfig = { OnBootSec = "10min"; OnCalendar = "*-*-* 01/3:40:00"; Persistent = true; RandomizedDelaySec = "15min"; };
    };
  };
}

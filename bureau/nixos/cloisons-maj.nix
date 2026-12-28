# Les cloisons se mettent à jour SEULES, chaque jour : la machine jetable (son noyau, QEMU, Mullvad Browser) et le
# navigateur isolé. Le reste du portable garde sa mise à jour confirmée à la main (maj.nix) : ici, ce qui se renouvelle
# ne tourne que dans une cloison, et un navigateur en retard d'une faille est le vrai danger.
#
# Comment : une unité du système, sous le compte « igor-cloisons », sans droit d'administrateur, construit les mêmes
# commandes avec le dernier « nixos-unstable » et pose un lien dans /var/lib/igor-cloisons (igor-cloisons-maj.sh). Les
# commandes installées sont de petits aiguillages : elles prennent ce lien s'il a été fait POUR le système en service,
# sinon la version du système. Une fenêtre déjà ouverte garde sa version : fermez-la et rouvrez-la.
#
# Pas ici : Whonix (son propre système ; igor-whonix rappelle ses mises à jour) et les machines de Boxes (c'est le
# système que vous y avez installé qui se met à jour).
{ config, lib, pkgs, ... }:

let
  p = config.igor.portable;
  dossier = "/var/lib/igor-cloisons";
  brutes = p.cloisons.commandes;

  # L'aiguillage : le lien n'est suivi que s'il porte le nom exact de la commande du système et mène au magasin Nix.
  aiguiller = brute: programme: pkgs.writeShellScriptBin programme ''
    verifie="$(${pkgs.coreutils}/bin/head -c 12 ${dossier}/verifie 2> /dev/null)" || verifie=""
    case "$verifie" in ""|*[!0-9]*) ;; *)
      jours=$(( ($(${pkgs.coreutils}/bin/date +%s) - 10#$verifie) / 86400 ))
      if [ "$jours" -ge 7 ]; then
        ${pkgs.coreutils}/bin/timeout 2 ${pkgs.libnotify}/bin/notify-send -a Igor -u critical "Cloisons pas à jour depuis $jours jours" \
          "Le navigateur et la machine jetable n'ont pas pu se renouveler. Branchez le portable au secteur, avec le tunnel." 2> /dev/null || true
      fi ;;
    esac
    lien=${dossier}/${baseNameOf (builtins.unsafeDiscardStringContext "${brute}")}
    if [ -L "$lien" ]; then
      cible="$(${pkgs.coreutils}/bin/readlink "$lien")" || cible=""
      if printf '%s\n' "$cible" | LC_ALL=C ${pkgs.gnugrep}/bin/grep -Eqx '/nix/store/[0-9a-z]{32}-${programme}' && [ -x "$cible/bin/${programme}" ]; then
        exec "$cible/bin/${programme}" "$@"
      fi
    fi
    exec ${brute}/bin/${programme} "$@"
  '';

  suivies = lib.optional p.machineJetable.enable { nom = "jetable"; paquet = brutes.jetable; }
    ++ lib.optional p.navigateurIsole.enable { nom = "navigateur"; paquet = brutes.navigateur; };

  commande = pkgs.writeShellScript "igor-cloisons-maj" ''
    unset BASH_ENV ENV
    export CLOISONS_ETAT=${dossier} CLOISONS_DOSSIER=/etc/nixos CLOISONS_MACHINE=portable CLOISONS_PAUSE=/run/igor-tunnel/pause
    export CLOISONS_COMMANDES=${lib.escapeShellArg (lib.concatMapStringsSep " " (c: "${c.nom}=${c.paquet}") suivies)}
    export HOME=/var/cache/igor-cloisons XDG_CACHE_HOME=/var/cache/igor-cloisons
    export PATH=${lib.makeBinPath [ pkgs.coreutils pkgs.gnugrep pkgs.gnused pkgs.gitMinimal config.nix.package ]}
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
    installees = lib.mkOption {
      internal = true;
      type = lib.types.attrsOf lib.types.package;
      default = { };
      description = "Les commandes telles qu'installées : l'aiguillage vers la version la plus récente, ou la commande du système.";
    };
  };

  config = lib.mkMerge [
    {
      igor.portable.cloisons.installees =
        if p.cloisons.majAutomatique
        then { jetable = aiguiller brutes.jetable "igor-jetable"; navigateur = aiguiller brutes.navigateur "igor-navigateur-banque"; }
        else { inherit (brutes) jetable navigateur; };
    }
    (lib.mkIf (p.cloisons.majAutomatique && suivies != [ ]) {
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
    })
  ];
}

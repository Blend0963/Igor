# La mise à jour assistée : le système ne se met pas à jour tout seul (les cloisons, si : cloisons-maj.nix), mais le portable dit quand il y a du nouveau, et une
# commande (« igor-maj », ou le bouton « Installer » du volet, qui ouvre un terminal) montre ce qui change avant
# de l'installer. La commande elle-même est dans igor-maj.sh (essayée à blanc par tests/test_maj.py).
#
# TROIS MORCEAUX, chacun avec le moins de droits possible :
#   1. le relevé (« igor-maj-verification », unité du système sous un compte à elle, « igor-maj », jamais root) :
#      il compare les révisions de /etc/nixos/flake.lock à celles des branches suivies (« git ls-remote », rien
#      n'est téléchargé, rien n'est écrit dans /etc/nixos) et note le résultat dans /var/lib/igor-maj/etat.json,
#      que tout le monde peut lire et que lui seul peut écrire. Une fois par jour au plus ; par le tunnel, comme
#      tout ce qui sort du portable ; jamais pendant « igor-tunnel pause ». Hors ligne ou erreur : il se tait.
#      LIMITE : l'adresse d'une entrée « git » vient de votre flake.nix (écrit par root) et peut désigner n'importe
#      quel hôte en https, y compris du réseau local ; les redirections ne sont pas suivies.
#   2. l'avis (« igor-maj-avis », unité de votre session) : lit ce fichier et envoie la notification locale.
#   3. la commande « igor-maj », lancée par vous dans un terminal : elle prépare tout sans droit d'administrateur,
#      demande confirmation, puis passe par « sudo » (le mot de passe est demandé par le système, jamais par Igor).
#
# CE QUE NI LE SITE NI LE SERVICE D'IGOR NE PEUVENT FAIRE : lancer « igor-maj ». Le service ne fait que LIRE le
# fichier du relevé (igor_bureau/etat.py) ; la surcouche ne lance que « igor-maj-terminal » et « igor-maj-verifier » (refaire
# le relevé), sans argument.
# LIMITE, franchement : un programme de votre session peut ouvrir ce terminal comme vous ; il ne peut pas répondre
# à « sudo » à votre place. Lisez ce qui est affiché avant de taper votre mot de passe.
#
# NON ESSAYÉ ICI (pas de systemd, pas de NixOS installé) : les minuteurs, le déclenchement quand flake.lock change,
# l'enfermement de l'unité du relevé, la fenêtre du terminal, et une vraie mise à jour. La configuration est
# évaluée par Nix ; la commande est essayée avec de fausses commandes nix, nixos-rebuild, sudo et git.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  dossierEtat = "igor-maj"; # /var/lib/igor-maj
  releve = "/var/lib/${dossierEtat}/etat.json";
  script = builtins.path { path = ./igor-maj.sh; name = "igor-maj.sh"; };

  # Tout ce que la commande appelle par son nom, et rien d'autre (« sudo » : celui du système, /run/wrappers/bin).
  chemin = lib.makeBinPath [
    pkgs.coreutils
    pkgs.gnugrep
    pkgs.gnused
    pkgs.gawk
    pkgs.diffutils # cmp : ce qui s'installe est-il ce qui a été montré
    pkgs.jq # lire flake.lock et le relevé
    pkgs.gitMinimal # git ls-remote : la révision d'une branche, sans rien télécharger
    pkgs.nvd # nvd diff : ce qui change entre deux systèmes
    pkgs.libnotify # notify-send : la notification locale
    config.nix.package
    config.system.build.nixos-rebuild
    config.systemd.package # systemd-run : nixos-rebuild met la nouvelle version en service par lui
  ];

  # Les chemins sont fixés ici : une variable IGOR_MAJ_* posée dans la session n'y change rien.
  # (Les variables GIT_* de la session sont retirées par la commande elle-même, avant tout appel à git.)
  envelopper = nom: ecrit: arguments: pkgs.writeShellScriptBin nom ''
    unset BASH_ENV ENV
    ${if ecrit then "export IGOR_MAJ_ETAT=${releve}" else "unset IGOR_MAJ_ETAT"}
    export IGOR_MAJ_DOSSIER=/etc/nixos
    export IGOR_MAJ_MACHINE=portable
    export IGOR_MAJ_RELEVE=${releve}
    export IGOR_MAJ_PAUSE=/run/igor-tunnel/pause
    export IGOR_MAJ_PROFIL=/nix/var/nix/profiles/system
    export IGOR_MAJ_COURANT=/run/current-system
    export IGOR_MAJ_DEMARRE=/run/booted-system
    export PATH=${chemin}:/run/wrappers/bin
    exec ${pkgs.bash}/bin/bash ${script} ${arguments}
  '';

  # igor-maj [--verifier] : la commande de l'utilisateur. Elle n'écrit jamais le relevé.
  commande = envelopper "igor-maj" false ''"$@"'';
  # Lancées par systemd, à arguments fixes.
  verification = envelopper "igor-maj-verification" true "--verifier";
  verificationDemandee = envelopper "igor-maj-verification-demandee" true "--verifier --maintenant";
  avis = envelopper "igor-maj-avis" false "--avis";

  # Ce que le bouton « Installer » du volet ouvre : un terminal, la commande, et une pause pour lire la fin.
  fenetre = pkgs.writeShellScript "igor-maj-fenetre" ''
    ${commande}/bin/igor-maj
    echo
    read -r -p "Appuyez sur Entrée pour fermer cette fenêtre. " _
  '';
  terminal = pkgs.writeShellScriptBin "igor-maj-terminal" ''
    exec ${pkgs.foot}/bin/foot --app-id=igor-maj --title="Mise à jour" ${fenetre}
  '';

  # Ce que le bouton « Vérifier » du volet lance : le système refait le relevé, et l'on attend sa fin. Rien ne s'installe.
  # 0 : le relevé est frais ; 3 : il n'a pas pu se faire (hors ligne, pause du coupe-circuit, droit refusé).
  uniteDemandee = "igor-maj-verification-demandee.service";
  verifier = pkgs.writeShellScriptBin "igor-maj-verifier" ''
    avant="$(${pkgs.coreutils}/bin/date +%s)"
    ${config.systemd.package}/bin/systemctl --no-ask-password start ${uniteDemandee} 2> /dev/null || exit 3
    ${pkgs.jq}/bin/jq -e --argjson avant "$avant" '(.verifie // 0) >= $avant' ${releve} > /dev/null 2>&1 || exit 3
  '';

  enferme = {
    NoNewPrivileges = true;
    ProtectSystem = "strict"; # tout en lecture seule, sauf son dossier d'état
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
    RestrictAddressFamilies = [ "AF_UNIX" "AF_INET" "AF_INET6" ];
    SystemCallArchitectures = "native";
    SystemCallFilter = [ "@system-service" "~@privileged" ];
    CapabilityBoundingSet = "";
  };
in
{
  options.igor.bureau.miseAJour = {
    enable = lib.mkEnableOption ''
      la mise à jour assistée : un relevé quotidien (sans rien installer), une notification quand des mises à
      jour existent, la commande « igor-maj » et les boutons « Vérifier » et « Installer » du volet. Rien n'est automatique'';
    terminal = lib.mkOption {
      internal = true;
      type = lib.types.nullOr lib.types.package;
      default = null;
      description = "Les deux commandes que la surcouche lance pour « Vérifier » et « Installer » (posées par ce fichier).";
    };
  };

  config = lib.mkIf (cfg.enable && cfg.miseAJour.enable) {
    environment.systemPackages = [ commande terminal ];
    igor.bureau.miseAJour.terminal = pkgs.symlinkJoin { name = "igor-maj-volet"; paths = [ terminal verifier ]; };

    # --- 1. le relevé : un compte à lui, qui ne peut écrire que son fichier ---
    users.groups.igor-maj = { };
    users.users.igor-maj = {
      isSystemUser = true;
      group = "igor-maj";
      description = "Le relevé des mises à jour (lecture seule)";
    };
    systemd.services.igor-maj-verification = {
      description = "Regarde si des mises à jour existent (ne change rien, n'installe rien)";
      # Rien à relever sans verrou ; et jamais à découvert, pendant la pause du coupe-circuit.
      unitConfig.ConditionPathExists = [ "/etc/nixos/flake.lock" "!/run/igor-tunnel/pause" ];
      serviceConfig = {
        Type = "oneshot";
        User = "igor-maj";
        Group = "igor-maj";
        StateDirectory = dossierEtat;
        StateDirectoryMode = "0755";
        UMask = "0022";
        ExecStart = "${verification}/bin/igor-maj-verification";
        # 3 : le relevé n'a pas pu se faire (hors ligne). Ce n'est pas une panne : il se tait et réessaiera.
        SuccessExitStatus = [ 3 ];
        TimeoutStartSec = 600;
        Nice = 10;
      } // enferme;
    };
    # Le même relevé, demandé par le bouton « Vérifier » : même compte, même enfermement, sans la limite d'une fois par jour.
    # Pas de réessai ni d'échec affiché ici : la commande regarde si le relevé est frais.
    systemd.services.igor-maj-verification-demandee = {
      description = "Regarde maintenant si des mises à jour existent (ne change rien, n'installe rien)";
      unitConfig = {
        inherit (config.systemd.services.igor-maj-verification.unitConfig) ConditionPathExists;
        # Vingt demandes par heure au plus.
        StartLimitIntervalSec = 3600;
        StartLimitBurst = 20;
      };
      serviceConfig = config.systemd.services.igor-maj-verification.serviceConfig // {
        ExecStart = "${verificationDemandee}/bin/igor-maj-verification-demandee";
        TimeoutStartSec = 120;
      };
    };
    # Votre compte, depuis la session ouverte à l'écran, lance cette unité-là, et rien d'autre. Un programme de votre
    # session le peut donc aussi : il ne ferait que refaire le relevé (aucun argument, rien n'est installé).
    security.polkit.extraConfig = ''
      polkit.addRule(function(action, subject) {
        if (action.id == "org.freedesktop.systemd1.manage-units"
            && subject.user == ${builtins.toJSON cfg.utilisateur} && subject.local && subject.active
            && action.lookup("unit") == "${uniteDemandee}" && action.lookup("verb") == "start") {
          return polkit.Result.YES;
        }
      });
    '';
    # Le minuteur passe toutes les trois heures, mais la commande ne redemande rien au réseau tant que le dernier
    # relevé réussi a moins de vingt heures : une vérification par jour au plus, rattrapée si le portable était
    # éteint ou hors ligne.
    systemd.timers.igor-maj-verification = {
      description = "Relevé quotidien des mises à jour";
      wantedBy = [ "timers.target" ];
      timerConfig = {
        OnCalendar = "*-*-* 00/3:20:00";
        Persistent = true;
        RandomizedDelaySec = "10min";
      };
    };
    # Le verrou vient de changer (une mise à jour faite) : le relevé est refait, pour que l'état affiché dise vrai.
    systemd.paths.igor-maj-verification = {
      description = "Refait le relevé quand flake.lock change";
      wantedBy = [ "paths.target" ];
      pathConfig.PathChanged = "/etc/nixos/flake.lock";
    };

    # --- 2. l'avis : la notification locale, dans votre session ---
    systemd.user.services.igor-maj-avis = {
      description = "Igor : dit si des mises à jour sont disponibles";
      unitConfig.ConditionUser = cfg.utilisateur;
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${avis}/bin/igor-maj-avis";
        NoNewPrivileges = true;
      };
    };
    # À chaque nouveau relevé, et quelques fois par jour ; la commande ne notifie qu'une fois par jour au plus.
    systemd.user.paths.igor-maj-avis = {
      unitConfig.ConditionUser = cfg.utilisateur;
      wantedBy = [ "paths.target" ];
      pathConfig.PathChanged = releve;
    };
    systemd.user.timers.igor-maj-avis = {
      unitConfig.ConditionUser = cfg.utilisateur;
      wantedBy = [ "timers.target" ];
      timerConfig = {
        OnStartupSec = "15min";
        OnCalendar = "*-*-* 00/6:35:00";
      };
    };
  };
}

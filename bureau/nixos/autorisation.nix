# L'encart « empreinte ou mot de passe » : la fenêtre que polkit ouvre avant une action d'administrateur, à l'allure d'Igor
# (surcouche/autorisation.qml, par le module polkit de Quickshell). Il montre et transmet, il ne vérifie rien : c'est
# toujours le système (polkit, PAM, fprintd) qui décide.
# - Un programme à part : la surcouche peut tomber sans l'emporter, et il n'a ni prise, ni geste, ni lien avec Igor.
# - S'il échoue (un plantage, un refus de polkit), l'agent de Hyprland le remplace aussitôt, jusqu'à la prochaine session.
# - Aucune image de sa mémoire n'est jamais écrite : un mot de passe pourrait s'y trouver.
{ config, options, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  qml = import ./surcouche-qml.nix { inherit lib; inherit (cfg) surcouche; };
  tunnel = config.igor.tunnel.enable or false;
  usbguard = config.igor.portable.usbguard or { enable = false; };
in
{
  options.igor.bureau.agent = lib.mkOption {
    internal = true;
    readOnly = true;
    type = lib.types.str;
    default = if qml == null then "hyprpolkitagent.service" else "igor-autorisation.service";
    description = "L'unité qui demande l'empreinte ou le mot de passe (Hyprland la démarre).";
  };

  config = lib.mkIf cfg.enable {
    # L'agent de Hyprland : son unité est fournie par le paquet. Le secours, ou le seul s'il n'y a pas de surcouche.
    systemd.packages = [ pkgs.hyprpolkitagent ];
    systemd.user.services.igor-autorisation = lib.mkIf (qml != null) {
      description = "L'encart « empreinte ou mot de passe » d'Igor (agent polkit)";
      partOf = [ "graphical-session.target" ];
      after = [ "graphical-session.target" ];
      unitConfig = {
        ConditionUser = cfg.utilisateur;
        ConditionEnvironment = "WAYLAND_DISPLAY";
        OnFailure = [ "hyprpolkitagent.service" ];
      };
      environment = {
        QS_DISABLE_CRASH_HANDLER = "1";
        QS_DISABLE_FILE_WATCHER = "1";
      }
      // lib.optionalAttrs tunnel { IGOR_TUNNEL = "1"; }
      // lib.optionalAttrs (usbguard.enable && usbguard.autoriserALEcran) { IGOR_USBGUARD = "/run/current-system/sw/bin/usbguard"; };
      serviceConfig = {
        ExecStart = "${lib.getExe pkgs.quickshell} --path ${qml}/autorisation.qml";
        Slice = "session.slice";
        LimitCORE = 0;
        UnsetEnvironment = [ "IGOR_DEMO" ]; # la fausse demande du banc n'existe pas ici
        TimeoutStopSec = 5;
        # Ni « Restart » (un échec passe la main au secours), ni « NoNewPrivileges » (l'aide de polkit, qui vérifie le mot
        # de passe, doit pouvoir prendre ses droits).
      };
    };
  };
}

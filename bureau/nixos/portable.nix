# Le portable (pensé pour un Framework 13, AMD 7040) : empreinte, micrologiciel, énergie, veille.
# Les réglages propres au matériel (processeur, graphisme, son) viennent de « nixos-hardware »,
# branché par le flake ; ici, seulement ce qu'Igor attend d'un portable.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.portable;
in
{
  config = lib.mkIf cfg.enable {
    # --- L'empreinte (le lecteur est dans le bouton d'allumage) ---
    # Enregistrer un doigt : « fprintd-enroll » (voir INSTALLER.md). Tant qu'aucun doigt n'est enregistré,
    # tout se passe au mot de passe.
    services.fprintd.enable = cfg.empreinte;
    security.pam.services = {
      # « sudo » : toujours le mot de passe. Un sudo lancé en arrière-plan par un programme pourrait sinon capter
      # le doigt que l'on pose pour déverrouiller l'écran.
      sudo.fprintAuth = false;
      # Une demande d'administrateur à l'écran (l'encart d'Igor, agent polkit, que l'on voit) : le doigt, sinon le mot de passe.
      polkit-1.fprintAuth = cfg.empreinte;
      # hyprlock lit l'empreinte lui-même, en parallèle du clavier (voir verrou.nix). Par PAM, il faudrait
      # attendre l'échec du doigt avant de pouvoir taper le mot de passe.
      hyprlock.fprintAuth = false;
      # L'ouverture de session (greetd passe par « login ») : toujours le mot de passe.
      login.fprintAuth = false;
      greetd.fprintAuth = false;
    };

    # --- Le micrologiciel (BIOS, lecteur d'empreinte) : « fwupdmgr refresh », puis « fwupdmgr update » ---
    services.fwupd.enable = true;

    # --- L'énergie : les trois profils (économie, équilibré, performance) et l'état de la batterie ---
    services.power-profiles-daemon.enable = true;
    services.upower.enable = true;

    # --- La veille ---
    # Capot fermé : veille (l'écran est verrouillé juste avant par hypridle). Sur un écran externe, capot
    # fermé : rien. Appui court sur le bouton d'allumage : veille, pas extinction (on y pose le doigt).
    services.logind.settings.Login = {
      HandleLidSwitch = "suspend";
      HandleLidSwitchExternalPower = "suspend";
      HandleLidSwitchDocked = "ignore";
      HandlePowerKey = "suspend";
    };

    # --- La limite de charge ---
    # NixOS n'a pas d'option sûre pour cela sur le Framework. Le réglage le plus fiable est celui du BIOS
    # (F2 au démarrage, « Battery Charge Limit ») : il tient même système éteint.
    # Si « igor.portable.limiteCharge » est donné, on redemande la limite au contrôleur du portable à chaque
    # démarrage, avec l'outil de Framework. Non essayé sur une vraie machine ; un échec n'empêche rien.
    systemd.services.igor-limite-charge = lib.mkIf (cfg.limiteCharge != null) {
      description = "Limite de charge de la batterie (Framework)";
      wantedBy = [ "multi-user.target" ];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${lib.getExe pkgs.framework-tool} --charge-limit ${toString cfg.limiteCharge}";
      };
    };
  };
}

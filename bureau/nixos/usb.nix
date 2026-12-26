# USBGuard : un appareil USB branché après le démarrage ne fait rien tant qu'il n'est pas autorisé.
#
# Ce que ce fichier promet, et rien de plus :
# - ce qui est déjà branché quand le portable démarre reste accepté (`presentDevicePolicy = "keep"` : le démon
#   laisse les appareils présents dans l'état où le noyau les a mis, c'est-à-dire acceptés au démarrage). On ne
#   peut donc pas s'enfermer dehors avec un clavier branché avant d'allumer ;
# - ce qui est branché ensuite suit les règles locales, et ce qu'aucune règle ne nomme est BLOQUÉ ;
# - les règles sont un fichier DE CETTE MACHINE (`/var/lib/usbguard/rules.conf`), jamais dans un dépôt : elles
#   décrivent vos appareils (marque, numéro de série). Au tout premier démarrage, si ce fichier est vide, il est
#   écrit avec ce qui est branché à ce moment-là (appareils internes compris : lecteur d'empreinte, caméra,
#   Bluetooth, qui se « rebranchent » tout seuls au réveil) ; ensuite il n'est plus jamais touché ;
# - écran verrouillé : rien de nouveau n'est accepté, puisque rien n'est accepté sans vous. (Un appareil déjà
#   nommé dans vos règles, lui, est accepté à tout moment : c'est ce qui permet de rebrancher votre clavier.)
#
# Igor : la surcouche montre « Appareil USB bloqué » avec « Autoriser cette fois ». Pour cela, et seulement pour
# cela, votre compte reçoit le droit de lister, d'écouter et d'autoriser les appareils (pas celui de lire ni de
# changer les règles). Le service d'Igor et le site n'en savent rien et n'y peuvent rien.
#
# LIMITES : USBGuard n'authentifie pas un appareil (une marque et un numéro de série s'imitent) ; il ne protège
# pas de ce qui est branché avant le démarrage ; un programme de votre session peut, comme vous, autoriser un
# appareil bloqué. Non essayé sur une vraie machine (voir INSTALLER.md).
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.portable.usbguard;
  bureau = config.igor.bureau;
  dossier = "/var/lib/usbguard";
  regles = "${dossier}/rules.conf";
  auBureau = bureau.enable && cfg.autoriserALEcran;
  # Les droits de votre compte auprès du démon : les appareils seulement (lister, écouter, autoriser ou bloquer).
  droits = pkgs.writeText "igor-usbguard-droits" "Devices=modify,list,listen\n";

  preparer = pkgs.writeShellScript "igor-usb-preparer" ''
    set -u
    umask 077
    mkdir -p ${dossier}/IPCAccessControl.d
    ${lib.optionalString cfg.premieresRegles ''
      # Les premières règles : seulement si le fichier est absent ou vide. Tout ce qui est branché maintenant.
      if [ ! -s ${regles} ]; then
        neuf="$(mktemp ${dossier}/regles.XXXXXX)"
        if ${cfg.paquet}/bin/usbguard generate-policy > "$neuf" 2>/dev/null && [ -s "$neuf" ]; then
          mv -f "$neuf" ${regles}
          echo "USBGuard : premières règles écrites, $(wc -l < ${regles}) appareil(s) présent(s) accepté(s) pour toujours."
        else
          rm -f "$neuf"
          echo "USBGuard : pas de premières règles (aucun appareil vu). Voir INSTALLER.md pour les écrire à la main."
        fi
      fi
    ''}
    ${if auBureau then ''
      install -m 0600 -o root -g root ${droits} ${dossier}/IPCAccessControl.d/${lib.escapeShellArg bureau.utilisateur}
    '' else lib.optionalString bureau.enable ''
      rm -f ${dossier}/IPCAccessControl.d/${lib.escapeShellArg bureau.utilisateur}
    ''}
    exit 0
  '';
in
{
  options.igor.portable.usbguard = {
    enable = lib.mkEnableOption "USBGuard : un appareil USB branché après le démarrage est bloqué tant qu'il n'est pas autorisé";

    premieresRegles = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Au premier démarrage (fichier de règles absent ou vide), écrit les règles avec ce qui est branché à ce
        moment-là. Sans cela, un appareil interne qui se rebranche au réveil (empreinte, caméra, Bluetooth) serait
        bloqué. `false` : vous écrivez le fichier vous-même (voir INSTALLER.md).
      '';
    };

    autoriserALEcran = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        La surcouche annonce un appareil bloqué et propose « Autoriser cette fois » ; votre compte reçoit pour
        cela le droit d'autoriser un appareil auprès de USBGuard. `false` : seul `sudo usbguard` autorise.
      '';
    };

    paquet = lib.mkOption {
      type = lib.types.package;
      default = pkgs.usbguard;
      defaultText = lib.literalExpression "pkgs.usbguard";
      internal = true;
      description = "Le paquet USBGuard.";
    };
  };

  config = lib.mkIf cfg.enable {
    services.usbguard = {
      enable = true;
      package = cfg.paquet;
      rules = null; # les règles sont le fichier local, jamais dans la configuration (donc jamais dans /nix/store)
      ruleFile = regles;
      implicitPolicyTarget = "block"; # ce qu'aucune règle ne nomme
      presentDevicePolicy = "keep"; # ce qui est branché au démarrage reste accepté
      presentControllerPolicy = "keep";
      insertedDevicePolicy = "apply-policy"; # ce qui est branché ensuite suit les règles
      IPCAllowedUsers = [ "root" ]; # votre compte n'a que les droits du fichier ci-dessus, pas tous
      IPCAllowedGroups = [ ];
      dbus.enable = false;
    };

    # Avant le démon : les premières règles et les droits de votre compte. Un échec ici n'empêche rien.
    systemd.services.igor-usb-preparer = {
      description = "USBGuard : premières règles locales et droits du compte";
      wantedBy = [ "usbguard.service" ];
      before = [ "usbguard.service" ];
      path = [ pkgs.coreutils ];
      serviceConfig = {
        Type = "oneshot";
        RemainAfterExit = true;
        ExecStart = preparer;
      };
    };

    assertions = [{
      assertion = !(lib.any (p: lib.hasPrefix "usbcore.authorized_default=" p && p != "usbcore.authorized_default=1") config.boot.kernelParams);
      message = "igor.portable.usbguard : « usbcore.authorized_default » bloquerait aussi ce qui est branché au démarrage (clavier compris). Retirez ce paramètre du noyau.";
    }];
  };
}

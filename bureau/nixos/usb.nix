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
# Igor : la surcouche montre « Appareil USB bloqué » avec « Autoriser cette fois ». Pour cela, votre compte reçoit
# le strict nécessaire auprès du démon : LISTER et ÉCOUTER les appareils. Il ne reçoit PAS le droit d'autoriser
# (dans USBGuard, ce droit vaut aussi pour « autoriser pour toujours », donc pour écrire une règle) : le bouton
# lance `pkexec usbguard allow-device <numéro>`, et polkit demande le mot de passe d'administrateur ou le doigt.
# Ni un programme de votre session, ni le service d'Igor (même compte), ni le site ne peuvent donc autoriser un
# appareil en silence.
#
# LIMITES : USBGuard n'authentifie pas un appareil (une marque et un numéro de série s'imitent) ; il ne protège
# pas de ce qui est branché avant le démarrage ; tout programme de votre session peut LIRE la liste de vos
# appareils USB, et faire apparaître une demande de mot de passe (à vous de ne confirmer que ce que vous avez
# demandé : avec l'empreinte, un doigt posé au mauvais moment confirme). Non essayé sur une vraie machine
# (voir INSTALLER.md).
{ config, options, lib, pkgs, ... }:

let
  cfg = config.igor.portable.usbguard;
  bureau = config.igor.bureau;
  dossier = "/var/lib/usbguard";
  regles = "${dossier}/rules.conf";
  auBureau = bureau.enable && cfg.autoriserALEcran;
  # Les droits de votre compte auprès du démon : lister et écouter les appareils, rien d'autre (ni autoriser, ni
  # bloquer, ni lire ou changer les règles).
  droits = pkgs.writeText "igor-usbguard-droits" "Devices=list,listen\n";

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
        cela le droit de lister et d'écouter les appareils auprès de USBGuard, et le bouton demande le mot de
        passe d'administrateur (ou le doigt) par polkit. `false` : aucune annonce, seul `sudo usbguard` autorise.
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
    # Le bouton « Autoriser cette fois » passe par pkexec, que NixOS ne fournit plus d'office : sans cette ligne la
    # commande n'existe pas, et l'appareil reste bloqué. (Le test : l'option n'existe pas dans les anciens NixOS.)
    security.polkit = lib.optionalAttrs (options.security.polkit ? enablePkexecWrapper) { enablePkexecWrapper = lib.mkIf auBureau true; };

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

    # Les droits du compte sont lus par le démon à son démarrage : s'ils changent (ou si le bouton est retiré), le
    # démon redémarre à la reconstruction, sans attendre le prochain démarrage du portable.
    systemd.services.usbguard.restartTriggers = [ preparer ];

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

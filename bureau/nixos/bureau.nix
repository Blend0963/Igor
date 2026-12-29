# Le bureau : Hyprland et ses compagnons, l'ouverture de session, le son, le réseau, les polices, les outils.
# Rien ici n'est écrit par Igor : ce sont les briques du système, simplement allumées et réglées.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  outils = import ./outils.nix {
    inherit lib pkgs cfg;
    systemd = config.systemd.package;
    # Le rond « Tunnel » et la pastille « Hors tunnel » : la commande du tunnel, si le coupe-circuit est là.
    tunnel = config.igor.tunnel.commandes.tunnel or null;
    # Le témoin de Whonix dans la barre : un relevé en lecture seule, si Whonix est allumé.
    whonix = config.igor.portable.whonix.releve;
    # USBGuard : la surcouche n'annonce les appareils bloqués que si le portable l'a, et vous laisse autoriser.
    # Le bouton « Mettre à jour » du volet : la commande qui ouvre le terminal, si la mise à jour assistée est là.
    maj = config.igor.bureau.miseAJour.terminal;
    fenetre = config.igor.bureau.maison.commande;
    poste = if config.igor.poste.enable then config.igor.poste.commande else null;
    # Les machines (jetables, Tor, isolée, persistantes) dans le lanceur, si au moins une sorte est installée.
    machines = config.igor.portable.machines.commande;
    hyprland = config.programs.hyprland.package; # hyprctl, pour la page « Écrans »
    usbguard = if config.igor.portable.usbguard.enable && config.igor.portable.usbguard.autoriserALEcran then config.igor.portable.usbguard.paquet else null;
  };

  # Ce que l'accueil lance une fois le mot de passe accepté : Hyprland, avec la configuration d'Igor.
  # (« /etc/profile » d'abord : l'accueil ne passe pas par un terminal, et sans cela le PATH est incomplet.)
  session = pkgs.writeShellScript "igor-session" ''
    [ -r /etc/profile ] && . /etc/profile
    exec ${config.programs.hyprland.package}/bin/start-hyprland -- --config /etc/igor/hyprland.lua
  '';
in
{
  options.igor.bureau.outils = lib.mkOption {
    internal = true;
    type = lib.types.attrsOf lib.types.package;
    description = "Les petites commandes du bureau, partagées entre les fichiers du module.";
  };

  config = lib.mkIf cfg.enable {
    assertions = [
      {
        assertion = config.users.users.${cfg.utilisateur}.isNormalUser;
        message = "igor.bureau.utilisateur = \"${cfg.utilisateur}\" : ce compte n'existe pas (il doit être déclaré dans users.users, comme le fait l'installateur).";
      }
    ];

    igor.bureau.outils = outils;

    # --- Hyprland, son portail (partage d'écran, choix de fichiers) et l'agent du mot de passe ---
    programs.hyprland.enable = true;
    xdg.portal.enable = true;
    # La fenêtre « Ouvrir un fichier » des logiciels (Firefox, LibreOffice) : sans ce portail, il n'y en a pas de
    # correcte sous Hyprland.
    xdg.portal.extraPortals = [ pkgs.xdg-desktop-portal-gtk ];
    # Ce qu'un gestionnaire de fichiers attend d'un bureau : la corbeille, les clés USB et disques externes (montés
    # à la demande, d'un clic, jamais tout seuls), les dossiers du réseau.
    services.gvfs.enable = true;
    services.udisks2.enable = true;
    security.polkit.enable = true;

    # --- Le clavier hors du bureau : la phrase du disque et l'écran de connexion ---
    # La carte « fr » de la console est une vieille carte sans accents : la touche « é » y écrit « { ». Un mot de passe
    # avec un accent, choisi dans le bureau, y est donc refusé. « fr-latin9 » est la carte complète. Elle passe devant
    # le « fr » que l'installateur graphique écrit dans configuration.nix (un « mkForce » à vous passe devant elle).
    console = lib.mkIf (cfg.clavier.disposition == "fr" && cfg.clavier.variante == "") {
      keyMap = lib.mkOverride 90 "fr-latin9";
      earlySetup = lib.mkDefault true;
    };

    # --- L'ouverture de session : greetd, avec l'accueil tuigreet (sobre, en mode texte) ---
    services.greetd = {
      enable = true;
      useTextGreeter = true;
      settings.default_session.command =
        "${lib.getExe pkgs.tuigreet} --time --remember --asterisks --greeting Igor --cmd ${session}";
    };

    # --- Le son : PipeWire (et pactl pour le service d'Igor) ---
    services.pipewire = {
      enable = true;
      alsa.enable = true;
      pulse.enable = true;
      wireplumber.enable = true;
    };
    security.rtkit.enable = true;
    # Sur beaucoup de portables, le micro intégré ne marche qu'avec le micrologiciel du son (sof-firmware, dans cet ensemble).
    hardware.enableRedistributableFirmware = lib.mkDefault true;

    # --- Le réseau et le Bluetooth ---
    networking.networkmanager.enable = true;
    hardware.bluetooth.enable = true;
    hardware.bluetooth.powerOnBoot = lib.mkDefault true;
    # Le compte du bureau règle le Wi-Fi sans mot de passe administrateur.
    users.users.${cfg.utilisateur}.extraGroups = [ "networkmanager" "video" ];

    # --- Ce que la surcouche lit par D-Bus : la batterie et les profils d'énergie (igor.portable les allume aussi) ---
    services.upower.enable = lib.mkIf (cfg.surcouche != null) (lib.mkDefault true);
    services.power-profiles-daemon.enable = lib.mkIf (cfg.surcouche != null) (lib.mkDefault true);

    # --- La lumière de nuit : hyprsunset, en unité de la session. Elle ne démarre pas seule : c'est la tuile
    # « Lumière de nuit » de la surcouche qui la démarre et l'arrête (systemctl --user start|stop hyprsunset.service).
    # L'arrêter rend à l'écran ses couleurs. À la main : la même commande.
    systemd.user.services.hyprsunset = {
      description = "Lumière de nuit (hyprsunset)";
      unitConfig.ConditionUser = cfg.utilisateur;
      # Avec le bureau seulement : elle s'arrête avec lui.
      partOf = [ "hyprland-session.target" ];
      after = [ "hyprland-session.target" ];
      unitConfig.ConditionEnvironment = "WAYLAND_DISPLAY";
      serviceConfig = {
        ExecStart = "${lib.getExe pkgs.hyprsunset} --temperature ${toString cfg.nuit.temperature}";
        Restart = "on-failure";
        RestartSec = 2;
        NoNewPrivileges = true;
      };
    };

    # --- Les polices d'Igor (Barlow et Rubik : celles de la surcouche et de l'écran de verrouillage) ---
    fonts.packages = [ pkgs.barlow pkgs.rubik pkgs.noto-fonts pkgs.noto-fonts-color-emoji ];
    fonts.fontconfig.defaultFonts.sansSerif = lib.mkDefault [ "Rubik" "Noto Sans" ];

    # --- Les outils du bureau ---
    environment.systemPackages =
      (with pkgs; [
        grim slurp # capture d'écran
        wl-clipboard cliphist # presse-papiers et son historique
        brightnessctl # luminosité de l'écran et du clavier
        playerctl # lecture, suivant, précédent
        libnotify # notify-send
        quickshell # la surcouche (présent même sans elle, pour l'essayer à la main)
        fuzzel # lanceur de secours, tant que la surcouche n'est pas là
        # Jamais « mako » ici : son paquet se déclare au bus de session, qui le lancerait dès la première notification
        # partie avant la surcouche. Il garderait alors la place, avec son apparence à lui (un cadre bleu). Il reste le
        # secours d'une session sans surcouche, lancé par son chemin (outils.nix).
        networkmanagerapplet # nm-connection-editor, pour un réseau compliqué
      ])
      ++ [ cfg.terminal cfg.fichiers ]
      ++ lib.optional cfg.applications.distrobox pkgs.distrobox
      ++ lib.optional cfg.applications.flatpak pkgs.bazaar
      ++ lib.attrValues outils;

    # --- Les applications de base (le terminal et le gestionnaire de fichiers sont ci-dessus) ---
    programs.firefox.enable = lib.mkIf cfg.applications.firefox true;
    # Flatpak : Bazaar est son magasin (ci-dessus) ; Flathub s'ajoute par « sudo igor-suite applis ».
    services.flatpak.enable = lib.mkIf cfg.applications.flatpak true;
    # distrobox, avec podman sans privilège. Ses conteneurs partagent le réseau du portable : leur trafic est celui
    # d'un programme ordinaire, il passe donc par le coupe-circuit (essayé : essai-coupe-circuit.sh).
    virtualisation.podman.enable = lib.mkIf cfg.applications.distrobox true;

    # --- Les versions du système gardées au démarrage (voir « Revenir en arrière » dans INSTALLER.md) ---
    boot.loader.systemd-boot.configurationLimit = lib.mkDefault cfg.versionsGardees;
    boot.loader.grub.configurationLimit = lib.mkDefault cfg.versionsGardees;

    # Les applications Electron et Chromium en Wayland natif.
    environment.sessionVariables.NIXOS_OZONE_WL = "1";
    # Jamais ELECTRON_OZONE_PLATFORM_HINT ici : elle vaut aussi pour les logiciels de Flatpak, et ceux qui n'ont pas droit à
    # Wayland ne s'ouvraient plus du tout (0.119.1, retour du portable). Un logiciel flou vaut mieux qu'un logiciel absent.

    # Les « flakes » restent allumés (c'est par eux que cette configuration est construite).
    nix.settings.experimental-features = [ "nix-command" "flakes" ];

    # Pare-feu fermé en entrée : aucun port ouvert, le service d'Igor n'en ouvre aucun.
    networking.firewall.enable = true;
  };
}

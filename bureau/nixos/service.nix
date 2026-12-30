# Le service d'Igor : une unité de la session de l'utilisateur (jamais root), enfermée autant que possible.
#
# Du dossier personnel, il ne voit qu'un dossier : ~/.config/igor (la clé de l'appareil, l'appairage, les réglages).
# Le reste du dossier personnel n'existe pas pour lui (documents, clés SSH, profil du navigateur…) : la recherche de
# fichiers du lanceur est faite par la surcouche, pas par lui. Il écrit aussi dans $XDG_RUNTIME_DIR/igor (le fichier
# d'état, la prise locale, l'enregistrement de la voix), qui n'est pas dans le dossier personnel.
# Il doit quand même pouvoir appeler loginctl, notify-send, iw et pactl : d'où ce qui reste ouvert, noté ligne à ligne.
#
# CE N'EST PAS UN CONFINEMENT contre un service compromis : il garde le bus de la session (D-Bus), la prise de
# Hyprland et celle de PipeWire dans $XDG_RUNTIME_DIR, par lesquels un programme hostile peut faire beaucoup. Ces
# réglages réduisent ce qu'une erreur du service peut lire ou abîmer, rien de plus.
#
# LES PRISES DES CLOISONS LUI SONT CACHÉES : celles des machines Whonix (/run/igor-whonix : l'écran et le clavier de
# la passerelle Tor et des postes) et « $XDG_RUNTIME_DIR/igor-cloisons » (l'écran et le clavier du navigateur isolé
# et de la machine jetable, le tuyau du son). Le service n'a aucune raison de les ouvrir : il ne peut donc plus le
# faire par erreur, ni directement s'il est détourné. LIMITE, franchement : par le bus de la session, qu'il garde,
# un service détourné peut demander à systemd de lancer un programme HORS de cet enfermement, qui, lui, verrait ces
# prises ; et par la prise de Hyprland il voit déjà tout l'écran. Cela ferme le chemin direct, pas tous les chemins.
# À contrôler sur la machine :
#   systemd-analyze --user security igor-bureau
# ESSAYÉ dans une machine NixOS entière, sous un vrai systemd : nixos/essai-service.nix (démarrage, prises, ce qui reste caché).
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
    # Le dossier des prises des cloisons (navigateur isolé, machine jetable) : il doit exister AVANT le service,
    # qui ne le verra pas (InaccessiblePaths, plus bas). Un lien à sa place : on s'arrête, le service ne démarre pas.
    cloisons="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/igor-cloisons"
    if [ -L "$cloisons" ]; then echo "igor-bureau : « $cloisons » est un lien ; supprimez-le." >&2; exit 1; fi
    mkdir -p -m 700 "$cloisons"
    # De même pour les machines persistantes (libvirt, votre session) : par ses prises, on ouvre et l'on pilote une machine.
    libvirt="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/libvirt"
    if [ -L "$libvirt" ]; then echo "igor-bureau : « $libvirt » est un lien ; supprimez-le." >&2; exit 1; fi
    mkdir -p -m 700 "$libvirt"
    # Et le terminal des machines (nixos/poste.nix) : sa prise, son tmux et ses connexions, et la liste que vous avez faite.
    poste="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/igor-poste"
    # Et les dossiers des agents (GnuPG, GNOME, gcr) : créés d'avance, vides et à vous, ils sont cachés même si l'agent
    # n'arrive qu'après le service. Les agents les prennent tels quels.
    session="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    for d in "$poste" "$dossier/poste" "$session/gnupg" "$session/keyring" "$session/gcr"; do
      if [ -L "$d" ]; then echo "igor-bureau : « $d » est un lien ; supprimez-le." >&2; exit 1; fi
      mkdir -p -m 700 "$d"
    done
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
    ProtectHome = "tmpfs"; # … le dossier personnel est remplacé par un dossier vide…
    # … où seul le dossier d'Igor est remis. « ProtectHome » vide AUSSI /run/user : sans « %t » ici, le service ne
    # voit plus rien de la session (ni son propre dossier, ni D-Bus, ni PipeWire) et ne démarre même pas (226/NAMESPACE).
    BindPaths = [ "%h/.config/igor" "%t" ];
    PrivateTmp = true;
    # Les prises des cloisons (voir en haut) : celles du navigateur isolé et de la machine jetable, créées par la
    # préparation ci-dessus (sans tiret : si le dossier manque, le service ne démarre pas plutôt que de les voir) ;
    # celles des machines Whonix (avec tiret : le dossier n'existe que si Whonix est activé).
    # Celles du terminal des machines, sa liste, et les agents SSH : Igor aide à écrire une commande, il n'a ni clé, ni
    # accès aux machines (nixos/poste.nix). On cache un DOSSIER qui existe déjà : son contenu peut naître et renaître. La
    # prise de ssh-agent, elle, est un fichier posé à même « %t » : recréée, elle ne serait plus cachée (voir partOf, plus bas).
    # Ne remettre de « %t » que le nécessaire ne tiendrait pas : Wayland, Hyprland et PipeWire y posent leurs prises après
    # le démarrage du service, et les recréent.
    InaccessiblePaths = [ "%t/igor-cloisons" "%t/libvirt" "-/run/igor-whonix" "%t/igor-poste" "%h/.config/igor/poste"
                          "-%t/ssh-agent" "%t/gcr" "%t/keyring" "%t/gnupg" ];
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
      # Les agents SSH d'abord : un chemin absent au démarrage du service ne lui serait pas caché.
      after = [ "igor-bureau-preparer.service" "ssh-agent.service" "gcr-ssh-agent.socket" ];
      # L'agent redémarre : Igor aussi, pour que la nouvelle prise lui soit cachée. (L'arrêter à la main arrête donc Igor.)
      partOf = [ "ssh-agent.service" ];
      serviceConfig = {
        Type = "simple";
        ExecStart = "${paquet}/bin/igor-bureau service";
        Restart = "always";
        RestartSec = 10;
        # Le service n'a besoin d'aucun privilège et n'en gagne aucun.
        NoNewPrivileges = true;
        UMask = "0077";
        # Aucune image mémoire en cas de plantage : la dernière vue de la maison n'est gardée qu'en mémoire.
        LimitCORE = 0;
        Nice = 5;
        # mpv compris (la réserve d'un morceau : 48 Mo) : un emballement n'emporte pas le bureau.
        MemoryHigh = "256M";
        MemoryMax = "384M";
        # Le dossier de configuration est toujours ~/.config/igor, celui que l'unité d'avant a préparé et que
        # l'enfermement laisse voir, quel que soit le XDG_CONFIG_HOME de la session.
        # IGOR_QUESTION : le programme que le service lance pour confirmer, hors de la cloison de la fenêtre « Igor »,
        # la suppression d'un fil ou l'effacement de la mémoire (nixos/fenetre.nix). Absent : ces deux gestes sont
        # refusés depuis la fenêtre.
        Environment = [ "XDG_CONFIG_HOME=%h/.config" ]
          ++ lib.optional (cfg.pages.question != null) "IGOR_QUESTION=${cfg.pages.question}";
        # $XDG_RUNTIME_DIR/igor, créé en 700 au démarrage et effacé à l'arrêt.
        RuntimeDirectory = "igor";
        RuntimeDirectoryMode = "0700";
      } // lib.optionalAttrs cfg.durcissement durci;
    };
  };
}

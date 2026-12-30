# Les petites commandes du bureau. Chacune fait une seule chose et se lit en entier.
{ lib, pkgs, cfg, systemd, usbguard ? null, tunnel ? null, maj ? null, fenetre ? null, whonix ? null, machines ? null, hyprland ? null }:

let
  qml = import ./surcouche-qml.nix { inherit lib; inherit (cfg) surcouche; };

  # igor-capture zone | ecran : une capture, rangée dans ~/Images/Captures et copiée dans le presse-papiers.
  capture = pkgs.writeShellScriptBin "igor-capture" ''
    set -u
    dossier="''${XDG_PICTURES_DIR:-$HOME/Images}/Captures"
    mkdir -p "$dossier"
    fichier="$dossier/$(date +%Y-%m-%d-%H%M%S).png"
    if [ "''${1:-zone}" = ecran ]; then
      ${lib.getExe pkgs.grim} "$fichier" || exit 1
    else
      # Échap pendant le choix de la zone : on ne capture rien.
      zone="$(${lib.getExe pkgs.slurp})" || exit 0
      ${lib.getExe pkgs.grim} -g "$zone" "$fichier" || exit 1
    fi
    ${pkgs.wl-clipboard}/bin/wl-copy --type image/png < "$fichier"
    ${pkgs.libnotify}/bin/notify-send --app-name=Igor "Capture enregistrée" "$fichier"
  '';

  # Ce que la surcouche appelle par son nom (toujours par liste d'arguments fixe) : chacun est mis sur son PATH.
  # Le reste passe par D-Bus (PipeWire, UPower, profils d'énergie, NetworkManager, BlueZ), allumés par bureau.nix.
  appeles = [
    pkgs.quickshell
    pkgs.brightnessctl # luminosité de l'écran et du clavier
    pkgs.networkmanager # nmcli : savoir si le tunnel est monté (lecture seule)
    systemd # systemctl --user … hyprsunset.service, loginctl lock-session, systemctl suspend|reboot|poweroff
    pkgs.fd # le lanceur : chercher un fichier par son nom dans le dossier personnel (motif littéral, après « -- »)
    pkgs.xdg-utils # xdg-open : ouvrir le fichier choisi avec l'application par défaut
    capture # igor-capture zone | ecran : la ligne « Capture » des réglages rapides
    pkgs.bash # sh : seulement pour poser « umask 177 » devant pw-record (texte constant, voir services/Voix.qml)
    pkgs.pipewire # pw-record : la voix (touche tenue), mono 16 kHz, 30 s au plus, vers $XDG_RUNTIME_DIR/igor/voix.wav
    pkgs.cava # le spectre de la musique, seulement quand le son sort de ce PC et qu'on le voit (services/cava.conf)
    musique.bordure # igor-bordure RRGGBB | rendre : le bureau animé (couleur vérifiée, voir services/reel/Bordure.qml)
  ] ++ lib.optionals (tunnel != null) [
    tunnel # igor-tunnel pause | reprise : le rond « Tunnel » et la pastille « Hors tunnel » (le système demande le mot de passe)
  ] ++ lib.optionals (maj != null) [
    maj # igor-maj-terminal (« Installer » : un terminal sur « igor-maj ») et igor-maj-verifier (« Vérifier »), sans argument
  ] ++ lib.optionals (fenetre != null) [
    fenetre # igor-fenetre maison [--piece N] : la fenêtre « Maison » (liste d'arguments fixe, voir services/ouvrir.js)
  ] ++ lib.optionals (machines != null) [
    machines # igor-machines liste | ouvrir ID : le lanceur (identifiant vérifié, voir services/machines.js)
  ] ++ lib.optionals (hyprland != null) [
    ecrans # igor-ecrans liste | regler | garder : la page « Écrans » (liste d'arguments vérifiée, voir services/ecrans.js)
  ] ++ lib.optionals (usbguard != null) [
    usbguard # usbguard watch | list-devices --blocked ; « pkexec <chemin>/usbguard allow-device <numéro> » : la surcouche
    # reçoit le chemin ABSOLU d'usbguard par IGOR_USBGUARD (le chemin court du système : au-delà de 80 caractères, pkexec cache le milieu de la commande à l'encart ; pkexec remet un PATH « sûr » sans le profil Nix ; un simple
    # « usbguard » y serait introuvable). pkexec est celui du système (/run/wrappers/bin), déjà sur le chemin ; voir services/Usb.qml.
    pkgs.procps # pgrep : l'écran est-il verrouillé, au moment d'autoriser un appareil USB
  ];
  ecrans = pkgs.writeShellScriptBin "igor-ecrans" ''
    export PATH=${lib.makeBinPath (lib.optional (hyprland != null) hyprland)}:"$PATH"
    exec ${pkgs.python3}/bin/python3 -I ${builtins.path { path = ./machines/igor-ecrans.py; name = "igor-ecrans.py"; }} "$@"
  '';
  musique = import ./musique.nix { inherit lib pkgs hyprland; };
  wpctl = "${pkgs.wireplumber}/bin/wpctl";
  lumiere = lib.getExe pkgs.brightnessctl;
in
{
  # igor-surcouche            lance la surcouche Quickshell (au démarrage du bureau)
  # igor-surcouche <geste>    lui demande un geste, c'est-à-dire « quickshell ipc call igor <geste> » :
  #                           parler, volet, lanceur, machines, concentration, telephone, reglages, aide, ecran, fermer,
  #                           sonPlus, sonMoins, muet, lumierePlus, lumiereMoins,
  #                           gesteHaut, gesteBas (trois doigts sur le pavé tactile),
  #                           microAppui, microRelache (F12 : un appui ouvre le micro, un second envoie),
  #                           voixDebut, voixFin (la touche d'Igor enfoncée, puis relâchée),
  #                           finEveil (l'écran se verrouille : la veille reprend ses droits)
  # Un geste n'est jamais qu'un mot de cette liste : rien d'autre n'est transmis.
  # Sans surcouche, ou si elle ne répond pas : le son et la luminosité se règlent quand même (directement),
  # le lanceur et les notifications de secours prennent la place.
  surcouche = pkgs.writeShellScriptBin "igor-surcouche" ''
    dossier='${if qml == null then "" else qml}'
    geste="''${1:-lancer}"

    # Sans la surcouche : ce que la touche doit faire quand même.
    repli() {
      case "$geste" in
        sonPlus) exec ${wpctl} set-volume -l 1 @DEFAULT_AUDIO_SINK@ 5%+ ;;
        sonMoins) exec ${wpctl} set-volume @DEFAULT_AUDIO_SINK@ 5%- ;;
        muet) exec ${wpctl} set-mute @DEFAULT_AUDIO_SINK@ toggle ;;
        lumierePlus) exec ${lumiere} -e4 -n2 set 5%+ ;;
        lumiereMoins) exec ${lumiere} -e4 -n2 set 5%- ;;
        lanceur | machines | gesteHaut) exec ${lib.getExe pkgs.fuzzel} ;;
        fermer | gesteBas | voixFin | microRelache | finEveil) exit 0 ;;
        *) ${pkgs.libnotify}/bin/notify-send --app-name=Igor "Igor" "La surcouche du bureau ne répond pas." \
          || { command -v hyprctl >/dev/null && exec hyprctl notify 0 6000 0 "Igor : la surcouche du bureau ne répond pas."; } ;;
      esac
    }

    case "$geste" in
      lancer)
        if [ -n "$dossier" ] && [ -f "$dossier/shell.qml" ]; then
          export PATH='${lib.makeBinPath appeles}'":$PATH"
          export QS_CONFIG_PATH="$dossier"
          ${if usbguard != null then "export IGOR_USBGUARD='/run/current-system/sw/bin/usbguard'" else "unset IGOR_USBGUARD"}
          ${if tunnel != null then "export IGOR_TUNNEL=1" else "unset IGOR_TUNNEL"}
          ${if whonix != null then "export IGOR_WHONIX='${whonix}/bin/igor-whonix-etat'" else "unset IGOR_WHONIX"}
          ${if machines != null then "export IGOR_MACHINES_LA=1" else "unset IGOR_MACHINES_LA"}
          ${if hyprland != null then "export IGOR_ECRANS=1" else "unset IGOR_ECRANS"}
          ${if maj != null then "export IGOR_MAJ=1" else "unset IGOR_MAJ"}
          exec ${lib.getExe pkgs.quickshell}
        fi
        exec ${lib.getExe pkgs.mako} ;;
      parler|volet|lanceur|machines|concentration|telephone|reglages|aide|ecran|fermer|sonPlus|sonMoins|muet|lumierePlus|lumiereMoins|voixDebut|voixFin|microAppui|microRelache|gesteHaut|gesteBas|finEveil)
        if [ -n "$dossier" ] && [ -f "$dossier/shell.qml" ]; then
          QS_CONFIG_PATH="$dossier" ${lib.getExe pkgs.quickshell} ipc call igor "$geste" >/dev/null 2>&1 && exit 0
        fi
        repli ;;
      *)
        echo "igor-surcouche : geste inconnu « $geste »" >&2
        exit 2 ;;
    esac
  '';

  inherit capture;
  inherit (musique) bordure toucheMusique verrouMusique; # igor-bordure, igor-musique-touche, igor-musique-verrou (nixos/musique.nix)

  # igor-presse-papiers : choisir dans l'historique du presse-papiers.
  pressePapiers = pkgs.writeShellScriptBin "igor-presse-papiers" ''
    choix="$(${lib.getExe pkgs.cliphist} list | ${lib.getExe pkgs.fuzzel} --dmenu)" || exit 0
    [ -n "$choix" ] || exit 0
    printf '%s' "$choix" | ${lib.getExe pkgs.cliphist} decode | ${pkgs.wl-clipboard}/bin/wl-copy
  '';

  # igor-ligne-verrou : la phrase d'Igor pour l'écran verrouillé (champ « ligne » du fichier d'état).
  # Fichier absent, illisible ou trop vieux : rien ne s'affiche, et le verrouillage marche pareil.
  ligneVerrou = pkgs.writeShellScriptBin "igor-ligne-verrou" ''
    fichier="''${XDG_RUNTIME_DIR:-/nonexistent}/igor/etat.json"
    [ -r "$fichier" ] || exit 0
    # Plus de deux minutes sans mise à jour : le service ne tourne plus, on se tait.
    ${lib.getExe pkgs.jq} -r '
      if (.maj // 0) > ((now - 120) * 1000) and (.ligne | type) == "string"
      then .ligne[0:80] | gsub("[<>&]"; "") else empty end
    ' "$fichier" 2>/dev/null || true
  '';
}

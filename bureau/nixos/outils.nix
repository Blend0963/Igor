# Les petites commandes du bureau. Chacune fait une seule chose et se lit en entier.
{ lib, pkgs, cfg }:

let
  # Le dossier de la surcouche, copié tel quel dans le magasin Nix (ou rien du tout).
  surcouche = if cfg.surcouche == null then "" else "${cfg.surcouche}";
in
{
  # igor-surcouche            lance la surcouche Quickshell (au démarrage du bureau)
  # igor-surcouche <geste>    lui demande un geste : parler, volet, lanceur, concentration, telephone,
  #                           reglages, aide, ecran
  # Sans surcouche, le bureau reste utilisable : notifications et lanceur de secours.
  surcouche = pkgs.writeShellScriptBin "igor-surcouche" ''
    dossier='${surcouche}'
    geste="''${1:-lancer}"

    if [ -n "$dossier" ] && [ -f "$dossier/shell.qml" ]; then
      export QS_CONFIG_PATH="$dossier"
      if [ "$geste" = lancer ]; then
        exec ${lib.getExe pkgs.quickshell}
      fi
      exec ${lib.getExe pkgs.quickshell} ipc call igor "$geste"
    fi

    case "$geste" in
      lancer) exec ${lib.getExe pkgs.mako} ;;
      lanceur) exec ${lib.getExe pkgs.fuzzel} ;;
      *) exec ${pkgs.libnotify}/bin/notify-send --app-name=Igor "Igor" "La surcouche du bureau n'est pas encore installée." ;;
    esac
  '';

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

# « Prendre une photo » (fenêtre « Maison », onglet Sécurité) : ranger l'image de la caméra dans ~/Images/Caméra.
# Le service d'Igor ne voit pas vos dossiers (service.nix) : il pose l'image dans $XDG_RUNTIME_DIR/igor/photos, et cette
# petite unité, dans votre session et sans rien d'autre à faire, l'en sort. Elle ne prend que de vrais fichiers, au nom
# exact que le service écrit (une date), de 4 Mio au plus, et n'écrase jamais rien ; le reste est jeté.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  ranger = pkgs.writeShellScriptBin "igor-photo" ''
    set -u
    export PATH=${lib.makeBinPath [ pkgs.coreutils pkgs.libnotify ]}
    attente="''${XDG_RUNTIME_DIR:?}/igor/photos"
    dossier="''${XDG_PICTURES_DIR:-$HOME/Images}/Caméra"
    [ -d "$attente" ] && [ ! -L "$attente" ] || exit 0
    umask 077
    mkdir -p "$dossier" || exit 1
    rangee=
    shopt -s nullglob dotglob
    for f in "$attente"/*; do
      nom="''${f##*/}"
      if [[ "$nom" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}\.(jpg|png)$ ]] &&
        [ -f "$f" ] && [ ! -L "$f" ] && [ "$(stat -c %s -- "$f")" -le 4194304 ] && [ ! -e "$dossier/$nom" ]; then
        mv -nT -- "$f" "$dossier/$nom" || exit 1
        rangee="$dossier/$nom"
      else
        # Ce qui n'est pas une photo ne reste pas (l'unité repartirait sans fin). Seulement ce qui vient d'être
        # examiné : une photo posée pendant ce temps attend le passage suivant.
        rm -rf -- "$f"
      fi
    done
    [ -z "$rangee" ] || notify-send --app-name=Igor "Photo enregistrée" "$rangee" || true
  '';
in
{
  config = lib.mkIf (cfg.enable && cfg.maison.enable) {
    systemd.user.services.igor-photo = {
      description = "Igor : range une photo de la caméra dans ~/Images/Caméra";
      unitConfig.ConditionUser = cfg.utilisateur;
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${ranger}/bin/igor-photo";
        NoNewPrivileges = true;
      };
    };
    systemd.user.paths.igor-photo = {
      description = "Igor : une photo de la caméra attend";
      unitConfig.ConditionUser = cfg.utilisateur;
      wantedBy = [ "paths.target" ];
      pathConfig.DirectoryNotEmpty = "%t/igor/photos";
    };
  };
}

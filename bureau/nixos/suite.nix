# « igor-suite » : tout ce qui reste à faire après l'installation (igor-suite.sh), une étape à la fois.
# Une commande que vous lancez avec sudo, dans un terminal. Ni le service d'Igor ni le site ne la connaissent.
{ config, lib, pkgs, ... }:

let
  script = builtins.path { path = ./igor-suite.sh; name = "igor-suite.sh"; };
  # Les chemins sont fixés ici : une variable IGOR_SUITE_* posée par ailleurs n'y change rien.
  commande = pkgs.writeShellScriptBin "igor-suite" ''
    unset BASH_ENV ENV IGOR_SUITE_DOSSIER IGOR_SUITE_TUNNEL IGOR_SUITE_MEMOIRE IGOR_SUITE_AMORCE IGOR_SUITE_VCONSOLE
    export PATH=${lib.makeBinPath [
      pkgs.coreutils
      pkgs.gnugrep
      pkgs.gnused
      pkgs.getent
      pkgs.util-linux # runuser
      pkgs.cryptsetup
      config.nix.package
      config.system.build.nixos-rebuild
    ]}:/run/wrappers/bin:/run/current-system/sw/bin
    exec ${pkgs.bash}/bin/bash ${script} "$@"
  '';
in
{
  config = lib.mkIf config.igor.bureau.enable { environment.systemPackages = [ commande ]; };
}

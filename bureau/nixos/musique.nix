# Les deux commandes de la musique du bureau (croquis 239) : les touches multimédia, l'écran verrouillé.
# Chacune se lit en entier dans nixos/musique/ ; ici, on ne fait que leur donner les programmes qu'elles appellent.
{ lib, pkgs }:

let
  igor = pkgs.callPackage ./paquet.nix { };
  commande = nom: programmes: avant: pkgs.writeShellScriptBin nom ''
    export PATH=${lib.makeBinPath (programmes ++ [ pkgs.coreutils ])}
    ${avant}
    ${builtins.readFile (./musique + "/${nom}.sh")}
  '';
in
{
  toucheMusique = commande "igor-musique-touche" [ pkgs.playerctl pkgs.findutils igor ] "";
  verrouMusique = commande "igor-musique-verrou" [ pkgs.gnused pkgs.gawk pkgs.imagemagick ] ''
    export LC_ALL=C.UTF-8
    export IGOR_VERROU_PIECES=${builtins.path { path = ../surcouche/fond/verrou; name = "igor-verrou"; filter = chemin: _: !lib.hasSuffix ".cjs" chemin; }}
  '';
}

# À recopier tel quel dans /etc/nixos/flake.nix (voir INSTALLER.md). Rien à y changer.
# Il dit seulement : « ce portable = NixOS instable + Igor + mes deux fichiers ».
{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    igor.url = "github:Blend0963/Igor?dir=bureau";
    igor.inputs.nixpkgs.follows = "nixpkgs"; # Igor se construit avec le même NixOS que le reste
  };

  outputs = { igor, ... }: {
    # « portable » est le nom donné à cette machine dans les commandes (… --flake /etc/nixos#portable).
    nixosConfigurations.portable = igor.lib.machine {
      modules = [
        ./configuration.nix # écrit par l'installateur (disque, démarrage, votre compte, langue)
        ./igor.nix # votre fichier, copié de EXEMPLE-configuration.nix
      ];
      # materiel = null;   # à décommenter sur une autre machine qu'un Framework 13 (AMD 7040)
    };
  };
}

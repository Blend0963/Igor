{
  description = "Igor sur le PC : le service du bureau, et le portable sous NixOS (Hyprland, tunnel, empreinte)";

  inputs = {
    # Les paquets « instables » : c'est là que se trouvent Hyprland, hyprlock et Quickshell récents.
    # Cette entrée ne sert qu'aux vérifications faites depuis ce dépôt : sur le portable, c'est le nixpkgs
    # du flake de l'utilisateur qui la remplace (« follows », voir nixos/EXEMPLE-flake.nix).
    nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.xz";
    # Les réglages propres à chaque portable (ici : Framework 13, AMD 7040).
    nixos-hardware.url = "github:NixOS/nixos-hardware";
    nixos-hardware.inputs.nixpkgs.follows = "nixpkgs";
    # Le démarrage sécurisé avec vos propres clés (option « igor.portable.demarrage.demarrageSecurise », éteinte
    # par défaut : voir nixos/DEMARRAGE.md). Une version étiquetée, figée par flake.lock.
    lanzaboote.url = "git+https://github.com/nix-community/lanzaboote?ref=refs/tags/v1.2.0";
    lanzaboote.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs = { self, nixpkgs, nixos-hardware, lanzaboote }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      materielParDefaut = "framework-13-7040-amd";
    in
    {
      # Le service d'Igor et la commande « igor », avec leurs outils (notify-send, iw, pactl, loginctl).
      packages.${system} = rec {
        igor-bureau = pkgs.callPackage ./nixos/paquet.nix { };
        default = igor-bureau;
      };

      # Tout ce que le portable doit offrir : options « igor.bureau », « igor.tunnel », « igor.portable ».
      # (Le module de lanzaboote vient avec : il ne fait rien tant que le démarrage sécurisé n'est pas activé.)
      nixosModules.default = { imports = [ ./nixos lanzaboote.nixosModules.lanzaboote ]; };

      # Le raccourci dont se sert le petit flake de l'utilisateur (voir nixos/EXEMPLE-flake.nix) :
      # il assemble NixOS, le module d'Igor, les réglages du portable et les fichiers de l'utilisateur.
      # « materiel = null » pour une autre machine qu'un Framework 13 (AMD 7040).
      lib.machine = { modules, materiel ? materielParDefaut }:
        nixpkgs.lib.nixosSystem {
          inherit system;
          modules =
            [ self.nixosModules.default ]
            ++ nixpkgs.lib.optional (materiel != null) nixos-hardware.nixosModules.${materiel}
            ++ modules;
        };

      # Une machine fictive (disque et démarrage inventés) : elle ne sert qu'à vérifier que tout s'évalue,
      # avec le fichier d'exemple tel que l'utilisateur le recopiera.
      nixosConfigurations.exemple = self.lib.machine {
        modules = [ ./nixos/EXEMPLE-configuration.nix ./nixos/machine-fictive.nix ];
      };
    };
}

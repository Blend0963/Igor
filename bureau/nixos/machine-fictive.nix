# Une machine qui n'existe pas : un disque et un démarrage inventés, pour que « nixosConfigurations.exemple »
# s'évalue. Ne copiez pas ce fichier : sur le portable, ce rôle est tenu par le « hardware-configuration.nix »
# et le « configuration.nix » écrits par l'installateur de NixOS.
{ ... }:
{
  boot.loader.systemd-boot.enable = true;
  boot.loader.efi.canTouchEfiVariables = true;
  fileSystems."/" = { device = "/dev/disk/by-label/fictif"; fsType = "ext4"; };
  fileSystems."/boot" = { device = "/dev/disk/by-label/FICTIF"; fsType = "vfat"; };
  nixpkgs.hostPlatform = "x86_64-linux";
  networking.hostName = "exemple";
  users.users.moi = { isNormalUser = true; extraGroups = [ "wheel" ]; };
  system.stateVersion = "26.11";
}

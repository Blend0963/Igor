# Igor sur le portable : le seul fichier à écrire.
# Recopiez-le dans /etc/nixos/igor.nix, changez les valeurs en MAJUSCULES et les noms d'exemple, puis :
#   sudo nixos-rebuild switch --flake /etc/nixos#portable
# Aucun secret ici : ni clé, ni mot de passe, ni adresse du tunnel (tout cela est dans le fichier WireGuard).
{ ... }:
{
  igor.bureau = {
    enable = true;
    utilisateur = "moi"; # le nom de votre compte, celui donné à l'installateur
    piece = "Bureau"; # la pièce où est le portable quand il est à la maison
    wifiMaison = [ "NomDuWifi" "NomDuWifi-5G" ]; # les réseaux Wi-Fi de la maison
    clavier.disposition = "fr"; # « fr », « us », « ch », « be »…
    # animations = false;                 # pour couper les animations
  };

  # Le tunnel de la maison, toujours monté. Le fichier est déposé à la main (voir INSTALLER.md).
  igor.tunnel = {
    enable = true;
    fichier = "/etc/igor/maison.conf"; # jamais dans un dépôt
    coupeCircuit = true; # rien ne sort hors du tunnel
  };

  # Le portable : empreinte, micrologiciel, profils d'énergie, veille.
  igor.portable = {
    enable = true;
    empreinte = true;
    # limiteCharge = 80;                  # sinon, réglez-la dans le BIOS du Framework (le plus sûr)
    usbguard.enable = true; # un appareil USB branché après le démarrage est bloqué tant que vous ne l'autorisez pas
    navigateurIsole.enable = true; # « igor-navigateur-banque » : un navigateur enfermé, sans accès à vos fichiers
    machineJetable.enable = true; # « igor-jetable fichier » : une machine sans réseau où rien ne survit
    whonix.enable = true; # « igor-jetable-tor » : un poste Whonix jetable, par Tor (images à installer : WHONIX.md)
  };

  # Vos applications.
  # environment.systemPackages = with pkgs; [ firefox ];   # ajoutez « pkgs » entre les accolades de la 1re ligne
}

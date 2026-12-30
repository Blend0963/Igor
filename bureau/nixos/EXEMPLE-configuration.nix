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
    clavier.disposition = "fr"; # français AZERTY ; sinon « us », « ch », « be »…
    versionsGardees = 10; # les versions du système proposées au démarrage, pour revenir en arrière
    applications.firefox = true; # avec Nautilus (fichiers) et foot (terminal), toujours installés
    applications.flatpak = true; # Flatpak et son magasin, Bazaar ; puis « sudo igor-suite applis » pour ajouter Flathub
    applications.distrobox = true; # distrobox et podman : d'autres distributions, dans des conteneurs (pas une cloison)
    miseAJour.enable = true; # dit quand des mises à jour existent ; rien ne s'installe sans vous (« igor-maj »)
    habillage.enable = true; # le terminal, les fichiers et Firefox aux couleurs d'Igor (rien de téléchargé)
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
    navigateurIsole.son = true; # son en sortie seulement (ni micro ni caméra) ; « false » : silence complet
    navigateurIsole.pressePapiers = true; # copier-coller par un geste, texte seulement ; « false » : aucun
    machineJetable.enable = true; # « igor-jetable fichier », « igor-jetable --lien https://… » : rien n'y survit
    machines.enable = true; # GNOME Boxes : des machines que l'on garde, avec le système de votre choix
    whonix.enable = true; # « igor-jetable-tor » : un poste Whonix jetable, par Tor (images à installer : WHONIX.md)
  };

  # Les terminaux des machines de la maison, dans la fenêtre « Homelab » (Super + Maj + Entrée) : ssh, vos clés, les
  # fichiers à côté, Igor aussi. Allumés d'office avec le bureau ; `enable = false;` les éteint.
  # Les machines s'ajoutent à l'écran, ou ici ; celles d'ici ne se modifient pas à l'écran. Aucun secret : la clé privée
  # reste dans ~/.ssh.
  igor.poste = {
    # machines = [
    #   { nom = "serveur-1"; titre = "Serveur 1"; adresse = "ADRESSE_OU_NOM"; utilisateur = "admin"; }
    #   { nom = "pare-feu"; adresse = "ADRESSE_OU_NOM"; utilisateur = "admin"; genre = "freebsd"; }   # OPNsense
    #   { nom = "vm-exemple"; adresse = "ADRESSE_OU_NOM"; utilisateur = "moi"; port = 2222; cle = "~/.ssh/id_ed25519"; web = { port = 8006; }; }
    # ];
  };

  # Le disque chiffré au démarrage : à la maison il s'ouvre seul (par câble), ailleurs par une clé FIDO2, et
  # toujours par son mot de passe. À n'activer qu'en suivant DEMARRAGE.md, mot de passe du disque en main.
  # igor.portable.demarrage = {
  #   enable = true;
  #   disque = "luks-XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX";   # le nom écrit par l'installateur (hardware-configuration.nix)
  #   cleFido.enable = true;                                  # une clé FIDO2 branchée sur le portable
  #   # La voie de la maison exige le démarrage sécurisé à vos clés et un mot de passe sur le BIOS (DEMARRAGE.md, étape 3) :
  #   demarrageSecurise.enable = true;                        # lanzaboote, après « sbctl create-keys »
  #   maison.enable = true;                                   # la puce du portable et le serveur Tang de la maison
  #   maison.adresse = "http://VOTRE_ADRESSE_TANG:PORT";      # en chiffres ; à écrire ici seulement, jamais dans un dépôt
  #   # maison.interface = "en*";                             # la prise réseau câblée (jamais le Wi-Fi)
  # };

  # Vos autres applications.
  # environment.systemPackages = with pkgs; [ libreoffice ];   # ajoutez « pkgs » entre les accolades de la 1re ligne
}

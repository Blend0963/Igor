# Igor sur NixOS : le point d'entrée du module.
#
# La règle de fond : Igor habille, il ne remplace pas ce qui protège. Le verrouillage (hyprlock), la veille
# (hypridle), le mot de passe administrateur (polkit), l'ouverture de session (greetd), le tunnel (WireGuard)
# et le coupe-circuit (nftables) sont ceux du système. Si le service d'Igor s'arrête, tout cela continue.
#
# Ce fichier ne fait que déclarer les options ; chaque morceau est dans son propre fichier.
{ lib, pkgs, ... }:

let
  inherit (lib) mkOption mkEnableOption types;
in
{
  imports = [
    ./bureau.nix # Hyprland, l'accueil, le son, le réseau, les polices, les outils
    ./hyprland.nix # la configuration de Hyprland (clavier, raccourcis, touches, gestes)
    ./autorisation.nix # l'encart « empreinte ou mot de passe » (agent polkit), et son secours
    ./verrou.nix # hyprlock et hypridle
    ./service.nix # le service d'Igor, dans la session
    ./portable.nix # empreinte, micrologiciel, énergie, veille, limite de charge
    ./tunnel.nix # le tunnel de la maison et son coupe-circuit
    ./usb.nix # USBGuard : les appareils USB branchés après le démarrage
    ./cloisons.nix # le navigateur isolé et la machine jetable
    ./cloisons-maj.nix # le renouvellement quotidien de ces deux-là, sans rien demander
    ./machines.nix # les machines d'un geste : le lanceur, le clic droit (fichiers, liens), les machines persistantes
    ./habillage.nix # les couleurs et les polices d'Igor pour le terminal, les fichiers et le navigateur
    ./whonix.nix # Whonix : la passerelle Tor et le poste jetable (images à installer soi-même)
    ./demarrage.nix # le disque chiffré au démarrage : la maison (puce et Tang), une clé FIDO2, le mot de passe
    ./tunnel-etat.nix # l'état du tunnel, visible en permanence : le relevé pour le cadenas de la barre, deux notifications
    ./maj.nix # la mise à jour assistée : le relevé quotidien, la notification, « igor-maj » (rien d'automatique)
    ./suite.nix # « igor-suite » : ce qui reste à faire après l'installation (mots de passe, disque, empreinte, tunnel…)
    ./poste.nix # le terminal des machines de la maison : igor-poste (ssh, tmux), à part du service d'Igor
    ./fenetre.nix # la fenêtre « Maison » : la commande igor-fenetre, son moteur web, sa cloison
    ./photos.nix # « Prendre une photo » de la caméra : la range dans ~/Images/Caméra
  ];

  options.igor = {
    bureau = {
      enable = mkEnableOption "le bureau d'Igor (Hyprland, verrouillage, service d'Igor)";

      utilisateur = mkOption {
        type = types.str;
        example = "moi";
        description = "Le nom de votre compte sur ce portable (celui créé par l'installateur).";
      };

      piece = mkOption {
        type = types.nullOr (types.strMatching ".{1,40}");
        default = null;
        example = "Bureau";
        description = "La pièce où se trouve le portable quand il est à la maison (40 caractères au plus).";
      };

      wifiMaison = mkOption {
        type = types.listOf (types.strMatching ".{1,32}");
        default = [ ];
        example = [ "NomDuWifi" "NomDuWifi-5G" ];
        description = ''
          Les noms des réseaux Wi-Fi de la maison. « À la maison » se décide par eux, pas par le tunnel.
          Liste vide : le portable n'est jamais dit « à la maison ». Ces noms ne quittent pas le portable.
        '';
      };

      clavier = {
        disposition = mkOption {
          type = types.str;
          default = "fr";
          example = "us";
          description = "La disposition du clavier (code XKB : « fr », « us », « ch », « be »…).";
        };
        variante = mkOption {
          type = types.str;
          default = "";
          example = "bepo";
          description = "La variante de la disposition (vide : la variante ordinaire).";
        };
      };

      terminal = mkOption {
        type = types.package;
        default = pkgs.foot;
        defaultText = lib.literalExpression "pkgs.foot";
        description = "Le terminal ouvert par Super + Entrée.";
      };

      fichiers = mkOption {
        type = types.package;
        default = pkgs.nautilus;
        defaultText = lib.literalExpression "pkgs.nautilus";
        description = "Le gestionnaire de fichiers ouvert par Super + E.";
      };

      surcouche = mkOption {
        type = types.nullOr types.path;
        # Le dossier bureau/surcouche/ de ce dépôt, dès qu'il contient un « shell.qml ».
        default = if builtins.pathExists ../surcouche/shell.qml then ../surcouche else null;
        defaultText = lib.literalMD "le dossier `bureau/surcouche/` du dépôt s'il contient `shell.qml`, sinon `null`";
        description = ''
          Le dossier de la surcouche Quickshell (barre, lanceur, volet, notifications).
          `null` : pas de surcouche ; un lanceur et des notifications de secours la remplacent.
        '';
      };

      applications = {
        firefox = mkOption {
          type = types.bool;
          default = true;
          description = "Installe Firefox, le navigateur de tous les jours (sans extension ni réglage ajouté par Igor, hors habillage).";
        };
        flatpak = mkOption {
          type = types.bool;
          default = false;
          description = ''
            Installe Flatpak et Bazaar, le magasin graphique qui va avec. La source des logiciels (Flathub) s'ajoute
            ensuite, une fois, par `sudo igor-suite applis`. Chaque logiciel déclare lui-même ce qu'il voit de vos
            fichiers : ce n'est une cloison que si ses droits sont étroits (Flatseal les montre et les réduit).
          '';
        };
        distrobox = mkOption {
          type = types.bool;
          default = false;
          description = ''
            Installe distrobox et podman (sans privilège) : d'autres distributions dans des conteneurs. Ce n'est PAS
            une cloison : un conteneur distrobox voit votre dossier personnel et partage le réseau du portable.
          '';
        };
      };

      versionsGardees = mkOption {
        type = types.ints.between 2 100;
        default = 10;
        description = ''
          Le nombre de versions du système proposées au démarrage (pour revenir en arrière). C'est la limite du
          chargeur de démarrage ; les versions plus anciennes restent sur le disque jusqu'au prochain ménage
          (`nix-collect-garbage`).
        '';
      };

      animations = mkOption {
        type = types.bool;
        default = true;
        description = "Les animations de Hyprland (fenêtres, bureaux, volets). `false` les coupe toutes.";
      };

      x11Net = mkOption {
        type = types.bool;
        default = true;
        description = ''
          Les logiciels X11 dessinent avec tous les points de l'écran, donc nets sur un écran agrandi. La plupart
          s'agrandissent d'eux-mêmes ; un vieux logiciel qui ne sait pas le faire s'affiche petit. Avec deux
          écrans d'échelles différentes, ils prennent la plus grande : ils paraissent plus gros sur l'autre. `false` : comme avant,
          tous à la bonne taille mais flous.
        '';
      };

      nuit.temperature = mkOption {
        type = types.ints.between 1000 6500;
        default = 4000;
        description = ''
          La couleur de l'écran quand la lumière de nuit est allumée, en kelvins (6500 : aucune correction ;
          plus bas : plus orangé).
        '';
      };

      durcissement = mkOption {
        type = types.bool;
        default = true;
        description = ''
          Enferme le service d'Igor (système en lecture seule, deux dossiers seulement en écriture).
          À mettre à `false` seulement si le service ne démarre pas sur votre machine, le temps de comprendre.
        '';
      };

      veille = {
        verrouillage = mkOption {
          type = types.ints.positive;
          default = 300;
          description = "Secondes sans activité avant le verrouillage de l'écran.";
        };
        suspension = mkOption {
          type = types.nullOr types.ints.positive;
          default = 900;
          description = "Secondes sans activité avant la mise en veille (`null` : jamais toute seule).";
        };
      };
    };

    tunnel = {
      enable = mkEnableOption "le tunnel WireGuard de la maison, monté au démarrage";

      fichier = mkOption {
        type = types.strMatching "/.+";
        default = "/etc/igor/maison.conf";
        description = ''
          Le chemin du fichier wg-quick que vous déposez vous-même (propriétaire root, droits 600).
          Il contient une clé : jamais dans un dépôt, jamais dans /nix/store.
          C'est une chaîne et non un chemin Nix, exprès : Nix ne le copie pas.
        '';
      };

      coupeCircuit = mkOption {
        type = types.bool;
        default = true;
        description = ''
          Rien ne sort du portable hors du tunnel (sauf WireGuard lui-même et l'obtention d'une adresse).
          Si le tunnel tombe, il n'y a plus de réseau plutôt qu'un réseau à découvert.
        '';
      };

      marque = mkOption {
        type = types.ints.between 1 2147483647;
        default = 51820;
        description = ''
          La marque de pare-feu (`FwMark`) que WireGuard pose sur ses propres paquets : c'est par elle que le
          coupe-circuit les reconnaît, sans que la configuration connaisse l'adresse du point d'accès. 51820 est celle que wg-quick
          choisit quand tout le trafic passe par le tunnel ; écrivez `FwMark = 51820` dans votre fichier pour
          en être sûr.
        '';
      };

      pointAccesEpingle = mkOption {
        type = types.bool;
        default = true;
        description = ''
          La marque ne suffit pas : un paquet marqué ne sort que vers le point d'accès du tunnel (adresse et
          port), relevé sur le tunnel à chaque montée. Un autre tunnel WireGuard portant la même marque ne
          sort donc pas ailleurs. Si l'adresse de la maison change souvent pendant que le tunnel est monté,
          `false` revient à la marque seule.
        '';
      };

      genreInterface = mkOption {
        internal = true;
        type = types.strMatching "[a-z0-9_]+";
        default = "wireguard";
        description = "Le genre d'interface (pour le noyau) du tunnel ; ne change que dans les essais, dont le noyau n'a pas WireGuard.";
      };
      commandes = mkOption {
        internal = true;
        type = types.attrsOf types.package;
        default = { };
        description = "Les petites commandes du tunnel (pour les essais).";
      };
      transitInterne = mkOption {
        internal = true;
        type = types.lines;
        default = "";
        description = ''
          Des lignes en tête de la chaîne « transit » du coupe-circuit, pour un réseau qui ne quitte pas le
          portable. Vide, sauf avec Whonix (whonix.nix), qui y met une ligne : son pont interne vers lui-même.
        '';
      };

      reseauLocal = mkOption {
        type = types.listOf types.str;
        default = [ ];
        example = [ "192.0.2.10" ];
        description = ''
          Adresses ou plages du réseau local à joindre hors du tunnel (une imprimante, par exemple).
          Vide par défaut : moins il y en a, mieux le coupe-circuit protège. IPv4 seulement.
        '';
      };

      portsPortail = mkOption {
        type = types.listOf types.port;
        default = [ 80 443 8080 8443 ];
        description = "Les ports TCP ouverts pendant les deux minutes de `igor-portail` (en plus du DNS).";
      };
    };

    portable = {
      enable = mkEnableOption "les réglages du portable (empreinte, micrologiciel, énergie, veille)";

      empreinte = mkOption {
        type = types.bool;
        default = true;
        description = ''
          Le lecteur d'empreinte déverrouille l'écran et confirme une demande d'administrateur faite à l'écran
          (polkit). `sudo` et l'ouverture de session demandent toujours le mot de passe.
        '';
      };

      limiteCharge = mkOption {
        type = types.nullOr (types.ints.between 40 100);
        default = null;
        example = 80;
        description = ''
          Limite de charge de la batterie, en pour cent, redemandée à chaque démarrage (Framework seulement).
          `null` : on n'y touche pas. Le réglage le plus sûr reste celui du BIOS du Framework.
        '';
      };
    };
  };
}

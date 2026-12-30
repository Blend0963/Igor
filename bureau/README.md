# Igor sur le PC

Le service qui fait du PC un appareil d'Igor, et la commande `igor` du terminal.

- **Il observe** la session (ouverte, verrouillée, en veille), la batterie, le micro et la caméra, le Wi-Fi, le disque, la version du système, et le dit à Igor (la version du système, elle, reste sur le PC).
- **Il reçoit** trois choses d'Igor, et rien d'autre : verrouiller l'écran, le début et la fin de la concentration, des notifications.
- **Il tient** un petit fichier d'état (pour la barre et l'écran verrouillé) et une prise locale (pour la commande `igor`).

Igor habille, il ne remplace pas ce qui protège : si ce service s'arrête, le bureau, le verrouillage et le VPN continuent. Il ne déverrouille jamais rien, n'exécute aucune commande venue du réseau, ne modifie pas la machine et n'ouvre aucun port.

> **Ce qui est essayé.** Tout le service est essayé ici par des essais automatiques, avec un faux site et des capteurs simulés. **La lecture des vrais capteurs, `notify-send` et `loginctl lock-session` n'ont pas pu être essayés sur une vraie machine** : voir « À vérifier sur la machine » plus bas. Le module NixOS et la surcouche du bureau sont évalués et essayés sur un banc, mais n'ont tourné sur aucun portable (voir `nixos/INSTALLER.md` et `surcouche/README.md`). Le site, lui, est écrit en parallèle : le premier vrai essai de bout en bout se fera sur le portable.

## Installer (NixOS)

Le portable visé est un Framework 13 (AMD 7040) sous NixOS, avec le bureau Hyprland. Tout est décrit par un module NixOS, et il n'y a qu'un petit fichier à écrire ([`nixos/EXEMPLE-configuration.nix`](nixos/EXEMPLE-configuration.nix)).

**Pour installer, suivez [`nixos/INSTALLER.md`](nixos/INSTALLER.md)** : il va pas à pas de l'installateur de NixOS jusqu'au bureau, à l'appairage avec Igor et au tunnel, et dit comment revenir en arrière. Le reste de cette page décrit ce qui est installé.

| Fichier | Rôle |
|---|---|
| `flake.nix`, `flake.lock` | le paquet `igor-bureau`, le module `nixosModules.default`, une machine fictive pour vérifier que tout s'évalue |
| `nixos/default.nix` | les options : `igor.bureau`, `igor.tunnel`, `igor.portable` |
| `nixos/bureau.nix` | Hyprland, l'accueil (greetd et tuigreet), PipeWire, NetworkManager, Bluetooth, polices, outils, la lumière de nuit (`hyprsunset.service`) |
| `nixos/hyprland.nix` | la configuration de Hyprland : clavier, raccourcis, touches du Framework, gestes, animations |
| `nixos/verrou.nix` | hyprlock (habillé sobrement, avec la ligne d'Igor) et hypridle |
| `nixos/service.nix` | le service d'Igor, unité de session enfermée |
| `nixos/portable.nix` | empreinte, micrologiciel, profils d'énergie, veille, limite de charge |
| `nixos/tunnel.nix` | le tunnel WireGuard, le coupe-circuit, `igor-portail` |
| `nixos/outils.nix` | les petites commandes : `igor-surcouche`, `igor-capture`, `igor-presse-papiers`, `igor-ligne-verrou` |
| `nixos/essai-coupe-circuit.sh` | l'essai des règles du coupe-circuit, dans un réseau isolé |
| `nixos/essai-surcouche.sh` | l'essai du branchement : Hyprland vérifie la configuration produite, la surcouche accepte chaque geste des raccourcis |
| `nixos/fenetre.nix`, `nixos/essai-fenetre.sh` | la fenêtre « Maison » : la commande `igor-fenetre`, sa cloison (bubblewrap), l'option `igor.bureau.maison.enable` ; l'essai du branchement et de la cloison construite |
| `fenetre/` | la fenêtre « Maison » (Super + M) : un hôte Qt WebEngine (`igor_fenetre/`), une page embarquée (`page/`), le gabarit de la cloison (`igor-fenetre.sh`), les essais (`test/`, `banc/`) : voir plus bas |
| `surcouche/` | la surcouche du bureau (barre, volet, réglages rapides, lanceur, notifications), en QML pour Quickshell : voir [`surcouche/README.md`](surcouche/README.md) |

Le module fournit les outils dont le service a besoin (`notify-send`, `iw`, `pactl`, `loginctl`) ; un outil qui manque n'arrête jamais le service, la valeur manque, c'est tout. Sous NixOS il n'y a pas de « mises à jour en attente » : le service dit à la place **la version du système en service** (son numéro, sa date) et **le nombre de versions gardées**, lus sans privilège ni commande dans `/nix/var/nix/profiles`.

Vérifier depuis le dépôt, sans rien construire du système :

```sh
cd bureau
nix flake check --no-build
nix eval .#nixosConfigurations.exemple.config.system.build.toplevel.drvPath
nix eval --raw '.#nixosConfigurations.exemple.config.environment.etc."igor/hyprland.lua".text'   # ce que lira Hyprland
nix shell nixpkgs#hyprland nixpkgs#sway -c bash nixos/essai-surcouche.sh                          # Hyprland la vérifie, la surcouche répond aux gestes
```

### La fenêtre « Maison » (`fenetre/`)

**Super + M** ouvre une fenêtre ordinaire qui montre la maquette de la maison, la même que celle du mur : une pastille par appareil (clic : allumer ou éteindre ; clic droit ou clic long : la fiche), les pièces (touches 1 à 9, Échap), les ambiances, l'alarme (armer d'un clic, désarmer avec le code tapé à chaque fois), et un mode « Placer » réservé à l'administrateur. Rien de la maison n'est dans ce dépôt : le plan, les pièces et les appareils arrivent du site d'Igor, par le service du PC.

Comment c'est tenu :

- **La page est embarquée** (`fenetre/page/`, copiée dans le magasin Nix). L'hôte la sert par un schéma interne, depuis une table fixe de fichiers ; toute autre demande du moteur web est bloquée ; politique de contenu stricte, pas d'`eval`, pas de navigation, pas de fenêtre fille, pas de téléchargement. Les données du site n'y entrent que comme des données (textes posés par `textContent`).
- **Le pont** (`igor_fenetre/pont.py`) ne relaie que les commandes de la maison, à arguments de forme fixe ; le service borne et nettoie le reste. Le code de l'alarme le traverse et n'est gardé nulle part.
- **La cloison** (`fenetre/igor-fenetre.sh`, bubblewrap) : ni réseau, ni dossier personnel, ni clés ; seulement le magasin, la prise réservée à la fenêtre (`$XDG_RUNTIME_DIR/igor/fenetre/prise`, qui n'accepte que les commandes de la maison et « session » : ni `parler`, ni les fils, ni la voix, ni le téléphone), l'affichage. **Le bac à sable de Chromium reste actif à l'intérieur** ; l'hôte refuse de démarrer si l'environnement veut le couper.
- **Sans tunnel** : la dernière vue, estompée, gardée en mémoire seulement ; aucun geste, un bouton « Réessayer ». **Écran verrouillé** : la fenêtre se vide.
- **Le quartier sous la position du téléphone** (`fenetre/page/pages/fond.js`), quand la carte Mapbox manque : des formes en mètres rendues par le site, peintes par la page. Le portable n'envoie aucune coordonnée et n'en reçoit aucune.
- `fenetre/page/maquette.js` est **fabriqué** (`node bureau/fenetre/assembler.mjs`) à partir du moteur du mur (`cards/src/wall/toile/toile-maquette.js`) : ne pas le modifier à la main ; `--check` dit s'il est à jour.

### La fenêtre « Igor » : les pages (`fenetre/page/pages/`)

**Super + G** ouvre une seconde fenêtre, un second processus du même programme (`igor-fenetre pages [--page NOM] [--fil UUID]`) : Fils (Igor Code compris, en texte seul), Mémoire, Agenda, Notes, Rappels, Bourse (portefeuille en lecture), Actualités, Téléphone (sa position sur un quartier peint par la page), Coûts, Réglages d'Igor (lecture). PC administrateur seulement.

- **Une table** (`fenetre/page/pages/pages.json`) dit tout : les pages de la colonne, les fichiers servis, et **les commandes que chaque document peut appeler**. Un module par page (`<page>.html`, `<page>.js`), le commun dans `commun.js` et `commun.css`.
- **Le pont** (`igor_fenetre/pont_pages.py`) a deux gardes : le document affiché, c'est-à-dire le dernier que l'hôte a lui-même servi au cadre principal (`Servi` ; jamais l'adresse de la page, que `history.replaceState` change, ni ce qu'elle dit d'elle-même), doit avoir droit à la commande ; les arguments ont une forme fixe. `fil_supprimer` et `memoire_effacer_confirmer` sont confirmés par le SERVICE : il lance lui-même sa question native (`igor_bureau/question.py` lance `igor_fenetre/question.py`, hors de la cloison), nomme le fil d'après le site, et n'accepte aucun accord venu de la prise. Le service (`igor_bureau/pages/`, un module par page) refait le tri par page sur sa propre prise (`$XDG_RUNTIME_DIR/igor/pages/prise`) et nettoie tout ce qui vient du site.
- **Rien n'est interprété** : les pages n'utilisent ni `innerHTML` ni `eval` ; le texte d'Igor et des notes est mis en forme par un petit lecteur (`riche.js`) qui ne fabrique que des nœuds de texte ; aucun lien, aucune image distante.
- **Limite dite** : la séparation par page protège d'une page détournée par des données ; un moteur web entièrement pris peut naviguer vers une autre page embarquée et en avoir les commandes : les onze pages lui sont ouvertes, `fil_message` compris (un tour d'Igor entier). Il reste enfermé (ni réseau, ni fichiers). Supprimer un fil, vider la mémoire, déverrouiller la porte et tout ce qui coupe une machine, le tunnel ou le pare-feu restent hors de sa portée : la question est posée par le service, dans sa propre fenêtre, et la page n'en reçoit ni le texte ni le jeton. Faire décider le changement de page par l'hôte (une colonne native) le réduirait ; ce n'est pas fait : c'est refaire la colonne hors du HTML.
- **Reporté** : « Ouvrir en grand » depuis le volet, les pièces jointes et la dictée dans les fils, la carte du téléphone, l'écriture des réglages, et les pages des lots suivants (voir la conception, dans le dépôt de travail).

```sh
NODE_PATH=$(npm root -g) node bureau/fenetre/test/pages.mjs       # les pages dans Chromium, faux pont, données inventées ; captures pages-*.png
nix shell nixpkgs#sway nixpkgs#grim nixpkgs#bubblewrap nixpkgs#nodejs nixpkgs#wtype nixpkgs#util-linux nixpkgs#procps -c bash bureau/fenetre/banc/banc-pages.sh   # le vrai hôte dans sa cloison, une page hostile, la confirmation native
```

### La fenêtre « Explorer » : la carte (`fenetre/page/explorer/`)

**Super + X** ouvre une troisième fenêtre, un troisième processus (`igor-fenetre explorer`, sans argument) : la carte de Mapbox en relief (croquis 222, version B). PC administrateur seulement.

- **La porte** (`igor_bureau/porte.py`) est tenue par le service, hors de la cloison : `CONNECT api.mapbox.com:443` ou `events.mapbox.com:443`, rien d'autre ; adresses publiques seulement, nom TLS vérifié, seize connexions au plus, toutes coupées au verrouillage. TLS n'est pas ouvert. Dans la cloison, `Mandataire` (`pont_explorer.py`) relie le moteur web à cette porte, sans rien choisir.
- **La prise** (`igor_bureau/explorer.py`) n'a que sept commandes, à formes fermées. `explorer_carte` rend le jeton **public** ; l'adresse du site, elle, reste à l'hôte (`Referer`).
- **`mapbox-gl`** est pris par Nix (version et empreinte figées, `nixos/fenetre.nix`), jamais versionné ici.
- `horaires.js` est **fabriqué** par `assembler.mjs` à partir de `cards/src/map/gps-horaires.js`.

```sh
IGOR_BANC_PYTHON=… IGOR_BANC_MESA=… IGOR_BANC_MAPBOX=… nix shell nixpkgs#bubblewrap -c bash bureau/fenetre/banc/banc-explorer.sh   # le vrai hôte, le vrai service, un faux Mapbox, une page hostile
```

Les essais, et ce qu'ils prouvent :

```sh
python3 -m pytest -q bureau/tests                                   # le service, le pont, le thème, la page sans rien d'interdit
NODE_PATH=$(npm root -g) node bureau/fenetre/test/salon.mjs        # ses onglets « Sécurité » et « Son » (caméra et musique inventées)
NODE_PATH=$(npm root -g) node bureau/fenetre/test/page.mjs         # la page dans Chromium, faux pont, maison inventée ; captures dans fenetre/banc/captures/
nix shell nixpkgs#sway nixpkgs#grim nixpkgs#bubblewrap nixpkgs#nodejs -c bash bureau/fenetre/banc/banc.sh   # le vrai hôte dans sa cloison (IGOR_BANC_PYTHON : un Python avec PySide6)
cd bureau && bash nixos/essai-fenetre.sh                           # le raccourci, la commande construite, une sonde dans la cloison construite
```

**Non essayé ici** : la maquette en 3D dans Qt WebEngine (le conteneur d'essai n'a ni carte graphique ni EGL : le banc de l'hôte tourne avec `--disable-gpu`, drapeau du banc seulement, et la fenêtre y montre ses tuiles ; la maquette est essayée dans Chromium par `page.mjs`), la carte graphique à travers la cloison, Hyprland en vrai, le site réel. **Le poids** : Qt WebEngine pèse environ 0,9 Go ; `igor.bureau.maison.enable = false;` l'évite.

### La surcouche (Quickshell)

Le dossier `bureau/surcouche/` est le bureau visible : la barre, le volet d'Igor, les réglages rapides, le lanceur, les notifications. Le module le copie dans le magasin Nix (sans son banc d'essai) et fournit la commande **`igor-surcouche`** :

- `igor-surcouche` (sans rien) lance Quickshell sur ce dossier ; Hyprland l'appelle au démarrage du bureau. Les outils que la surcouche appelle sont mis sur son chemin (`quickshell`, `brightnessctl`, `nmcli`, `systemctl`, `loginctl`) ; la batterie, les profils d'énergie, le réseau et le Bluetooth lui parviennent par les services du système, que le module allume ; les polices Barlow et Rubik sont installées.
- `igor-surcouche <geste>` lui demande un geste, c'est-à-dire `quickshell ipc call igor <geste>`. Les gestes : `parler`, `volet`, `lanceur`, `machines`, `concentration`, `telephone`, `reglages`, `aide`, `ecran`, `fermer`, pour les touches `sonPlus`, `sonMoins`, `muet`, `lumierePlus`, `lumiereMoins`, et pour la voix `microAppui` et `microRelache` (F12), `voixDebut` et `voixFin` (Super + I enfoncé, puis relâché). La commande n'accepte que ces mots.

Les raccourcis de Hyprland n'appellent que cette commande. **À la construction, le module vérifie que chaque geste demandé par un raccourci existe dans la surcouche** (il lit `surcouche/Commandes.qml`) : sinon la construction s'arrête avec un message. Les touches de son et de luminosité passent par la surcouche pour que son indicateur apparaisse ; **si elle ne répond pas, la commande règle le son ou l'écran elle-même** (`wpctl`, `brightnessctl`).

Le flou de Hyprland est demandé calque par calque, par leur nom : `igor-notifications` et `igor-indicateur` (le verre vivant), et `igor-panneaux` en secours (la surcouche dessine elle-même le verre de ses panneaux). `igor-barre` n'a pas de matière, donc pas de flou.

**La lumière de nuit** est le service de session `hyprsunset.service`, fourni par le module ; il ne démarre pas seul, c'est la tuile des réglages rapides qui le démarre et l'arrête. Sa couleur : `igor.bureau.nuit.temperature` (4000 par défaut).

Sans surcouche (`igor.bureau.surcouche = null;`), le bureau marche quand même : un lanceur et des notifications de secours prennent la place.

### Les terminaux des machines (`igor_poste/`, `fenetre/`)

**Super + Maj + Entrée** ouvre la fenêtre « Homelab » sur son terminal (`igor-fenetre homelab --terminal`) : un onglet par machine de la maison (et « Local »), les fichiers dessous, Igor à côté. La colonne des pages et le lanceur y mènent aussi. Le terminal est un vrai composant de Qt (QTermWidget, le moteur de Konsole : `fenetre/terminal/`), branché sur un vrai `tmux` et un vrai `ssh`. Il est posé au-dessus de la page, qui n'en voit et n'y écrit pas un octet.

Les terminaux sont allumés d'office avec le bureau ; `igor.poste.enable = false;` les éteint (la fenêtre reste, sans terminal).

```nix
igor.poste = {
  machines = [
    { nom = "serveur-1"; titre = "Serveur 1"; adresse = "serveur-1.exemple"; utilisateur = "admin"; }
    { nom = "pare-feu"; adresse = "pare-feu.exemple"; utilisateur = "admin"; genre = "freebsd"; }               # OPNsense
    { nom = "vm-exemple"; adresse = "vm.exemple"; utilisateur = "moi"; port = 2222; cle = "~/.ssh/id_ed25519"; web = { port = 8443; }; }
  ];
};
```

`nom` est celui de la page Homelab : minuscules sans accents, chiffres, tirets. `web` : le port de sa page web, ouverte dans votre navigateur (`https = false;` si elle n'est pas chiffrée). `igor` : l'identifiant de la machine chez Igor, s'il ne la reconnaît ni à son nom ni à son adresse. **Une machine s'ajoute aussi à l'écran** (« + », ou « Configuration ») : elle va dans `~/.config/igor/poste/machines.json` et se modifie ou se retire à l'écran. Celles de la configuration NixOS ne s'y modifient pas et l'emportent à nom égal.

**La clé SSH.** `ssh-keygen -t ed25519`, avec une phrase secrète ; un agent (`programs.ssh.startAgent = true;`) évite de la retaper. « Vérifier la connexion » essaie l'adresse, le port, l'empreinte, la clé et le suivi, et dit ce qui manque. À la première connexion, la fenêtre montre l'empreinte présentée par la machine : à comparer avec celle que donne, sur la machine elle-même, `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`, puis à accepter (ou bien `cleHote` dans la configuration). Si la machine n'admet pas encore votre clé, « Installer la clé » écrit `ssh-copy-id …` dans « Local » : vous le relisez et l'envoyez. **OPNsense** : la clé se colle dans son interface (Système, Accès, Utilisateurs), qui réécrit le fichier des clés admises.

**Suivre `cd`.** Avec bash, sans rien écrire sur la machine. zsh et csh (OPNsense) ne lisent leurs réglages que d'un fichier ; à ajouter soi-même, à la fin de `~/.zshrc` :

```sh
if [[ -n $IGOR_SUIVI ]]; then
  __igor_avant() { local r=$?; print -rn -- $'\e]133;D;'$r$';igor='$IGOR_SUIVI$'\a\e]1337;CurrentDir='${PWD//[[:cntrl:]]/?}$'\a\e]133;A;igor='$IGOR_SUIVI$'\a' }
  __igor_part() { print -rn -- $'\e]133;C;igor='$IGOR_SUIVI$';cmd='${1//[[:cntrl:]]/ }$'\a' }
  precmd_functions=(__igor_avant $precmd_functions); preexec_functions+=(__igor_part)
fi
```

ou de `~/.cshrc` :

```csh
if ($?prompt) then
  alias precmd 'printf "\033]133;D;$status;igor=libre\007\033]1337;CurrentDir=%s\007\033]133;A;igor=libre\007" "$cwd"'
  alias postcmd 'printf "\033]133;C;igor=libre\007"'
endif
```

Sans suivi : les fichiers partent du dossier personnel (« Dossier non suivi »), et ni « Écrire » ni les gestes du dossier ne marchent, faute de savoir si l'invite est libre ; la commande se copie.

**Ce qui est tenu séparé.** `igor-poste` est un service de votre session, sans lien avec le site ; sa prise (`igor-poste/fenetre/prise`) n'écoute que la fenêtre « Homelab » (même compte, même programme, même ligne de commande). Cette fenêtre est enfermée comme les autres : ni réseau, ni dossier personnel, ni clés, ni `tmux` ; c'est `igor-poste`, dehors, qui lance `ssh`. Ce qui change quelque chose (ouvrir, écrire, supprimer, enregistrer) demande en plus un vrai geste récent dans la fenêtre. Le service d'Igor ne voit ni cette prise, ni vos clés, ni les agents SSH, ni la liste des machines. Une sortie ne va à Igor que par « Joindre la sortie », montrée telle qu'elle partira, secrets reconnus masqués (un secret d'une forme inconnue ne l'est pas : relisez). « Écrire » pose la commande à l'invite ; c'est vous qui appuyez sur Entrée.

**Entrée et le collage.** Après que la fenêtre a écrit une commande, ou donné le clavier au terminal, Entrée attend 0,7 s (un clic dans le terminal la rend aussitôt) : une touche déjà en route n'envoie rien. Le terminal ne se montre pas et ne prend pas le clavier sous 400 × 120 pixels. Coller plusieurs lignes demande « Coller 3 lignes ? » quand le programme en vue les exécuterait une à une (tcsh, `cat`…) ; bash et zsh les reçoivent en un bloc, sans question.

**Un fichier confidentiel** (clé privée, `.env`, `secrets.yaml`…) n'a pas d'aperçu ; « Ouvrir » le montre dans le terminal, que la page ne voit pas. On le reconnaît à son vrai nom, ou à une clé privée dans son contenu : un secret rangé dans un fichier au nom ordinaire s'aperçoit comme le reste.

**Si le service d'Igor s'arrête**, les terminaux restent, tant qu'`igor-poste` voit l'écran déverrouillé (il cherche `hyprlock`). Sans l'un ni l'autre, la fenêtre se vide et le dit : « Service d'Igor arrêté ».

**Les limites, franchement.** Une page détournée peut profiter d'un clic donné pour autre chose : une ou deux lignes écrites à l'invite, jamais envoyées par elle, ou un onglet ouvert. C'est votre Entrée qui envoie : relisez la ligne. Ce que vous tapez vous-même n'est ni lu d'avance ni retenu : la question avant une commande risquée ne vaut que pour les boutons et les propositions d'Igor. « Local » est un terminal ordinaire, avec tous les droits de votre compte. Un programme hostile déjà lancé sous votre compte peut se servir de vos clés sans passer par ici, et se faire passer pour la fenêtre. Qui prendrait la main sur tout le programme de la fenêtre (pas seulement sur sa page) pourrait écrire dans vos terminaux. « Igor n'a aucun accès » tient contre une erreur ou une page piégée, pas contre un service `igor-bureau` entièrement détourné : il garde le bus de la session et la prise de Hyprland, par lesquels on peut lancer un programme. Une sortie dont le shell ne dit pas la commande (répétée, précédée d'une espace, csh) ne part à Igor qu'avec un accord de plus. Après un redémarrage du service, les terminaux restent, mais l'état de l'invite n'est su qu'à la ligne suivante.

**Essayé** avec un vrai `sshd` local et `tmux`, avec bash, zsh et tcsh (`tests/test_poste_reel.py`) ; et la vraie fenêtre dans sa vraie cloison, sur un écran sans matériel (`fenetre/banc/banc-homelab.sh` : frappe, collage, plein écran, volet, verrouillage, redémarrage du service, service d'Igor muet, page hostile). **Non essayé** : une vraie machine OPNsense, une adresse IPv6, un agent SSH, un Hyprland affiché (sa configuration est acceptée par `--verify-config`), le choix d'un fichier à envoyer dans sa fenêtre.

### Sur une autre distribution

Sans NixOS, à la main, **avec votre compte, jamais en root** : Python 3.11 ou plus et `cryptography`, puis `pip install --no-deps` de ce dossier dans un environnement virtuel, et l'unité `igor-bureau.service` de ce dossier dans `~/.config/systemd/user/`. Rien d'autre du bureau (verrouillage, tunnel) n'est alors installé.

## Appairer

1. Sur le site d'Igor, dans **Appareils**, créez un code pour un appareil au rôle **bureau**.
2. Sur le PC :

   ```sh
   igor-bureau appairer
   ```

   Le code vous est demandé au clavier, sans s'afficher : il ne paraît ainsi ni dans l'historique des commandes, ni dans la liste des processus. (On peut aussi l'écrire à la suite, `igor-bureau appairer LE-CODE` : il ne sert qu'une fois et dix minutes.) L'adresse du site vous est demandée aussi (ou `--site adresse.du.site`). Elle n'est écrite nulle part ailleurs que chez vous.
3. Le PC affiche une **empreinte**. Vérifiez qu'elle est la même dans Appareils, puis confirmez l'appareil.

La clé de l'appareil est créée sur le PC et n'en sort jamais. Elle est rangée dans `~/.config/igor/` (dossier lisible de vous seul), avec :

| Fichier | Contenu |
|---|---|
| `cle.pem` | la clé privée de l'appareil. **Ne la copiez nulle part.** |
| `appareil.json` | l'adresse du site et l'identifiant de l'appareil |
| `bureau.toml` | vos réglages (ci-dessous) |

## Régler

Sous NixOS, la pièce et les Wi-Fi de la maison se règlent dans votre fichier `igor.nix` (`igor.bureau.piece`, `igor.bureau.wifiMaison`) : le module écrit `~/.config/igor/bureau.toml` pour vous à chaque démarrage du service. Si vous écrivez ce fichier vous-même (sans sa première ligne « Écrit par le module NixOS »), c'est le vôtre qui compte.

Ailleurs, dans `~/.config/igor/bureau.toml` (créé à l'appairage, tout en commentaires) :

```toml
wifi_maison = ["NomDuWifi", "NomDuWifi-5G"]   # les réseaux Wi-Fi de la maison
piece = "bureau"                              # la pièce où est le PC à la maison
processus_verrou = ["hyprlock"]               # si logind ne dit pas seul que l'écran est verrouillé
```

« À la maison » se décide par le **Wi-Fi**, pas par le réseau : avec le VPN permanent, le PC est toujours « dans la maison » vu d'Igor. Sans `wifi_maison`, il n'est jamais dit à la maison. **Hors de la maison, le PC ne dit à Igor que sa présence et sa batterie** : ni la pièce, ni la visio, ni l'état de la machine. Le nom du Wi-Fi ne quitte jamais le PC.

## Lancer

Sous NixOS le service démarre seul avec votre session. Ailleurs : `systemctl --user enable --now igor-bureau`.

```sh
systemctl --user status igor-bureau
journalctl --user -u igor-bureau -f      # le journal : jamais de position, de texte ni de nom de réseau
```

## La commande `igor`

```sh
igor "quel temps fera-t-il demain ?"   # parler à Igor ; la réponse s'écrit au fil de l'eau
igor etat                              # le lien avec Igor, ce PC, le téléphone
igor telephone                         # joignable, batterie, sonnerie, dernière position
igor telephone position                # lui demander une position fraîche (25 s au plus)
igor sonner                            # le faire sonner, même en silencieux
igor silence                           # arrêter la sonnerie
igor attente                           # le faire sonner dès qu'il revient (24 h) ; « igor attente non » annule
igor concentration                     # Igor garde ses messages jusqu'à « igor concentration fin » (12 h au plus)
igor concentration 60                  # … pendant 1 h (ou 120 : 2 h)
igor concentration etat
```

La commande ne parle qu'au service, par la prise locale ; c'est le service qui parle au site, avec la clé de l'appareil.

## Pour la barre et l'écran verrouillé

Deux choses dans `$XDG_RUNTIME_DIR/igor/` (dossier en 700) ; elles disparaissent quand le service s'arrête.

**`etat.json`** (600, toujours écrit entier puis renommé, rafraîchi à chaque changement et au moins toutes les 30 s) :

```json
{"version": 1, "maj": 1700000000000, "site": "relie",
 "presence": "actif", "maison": true, "batterie": 80, "enCharge": false, "visio": false,
 "concentration": {"active": false, "jusqua": null},
 "telephone": {"joignable": true, "batterie": 64, "enCharge": false, "sonnerie": "vibreur", "vuA": 1700000000000, "sonne": false, "attente": false},
 "machine": {"disqueLibre": 50000000000, "disqueTotal": 200000000000,
             "generation": {"numero": 142, "date": 1700000000000}, "generations": 12},
 "horsTunnel": false,
 "miseAJour": {"verifie": 1700000000000, "depuis": null, "entrees": [], "nonSuivies": 0},
 "ligne": "Igor est là"}
```

`horsTunnel` dit si le coupe-circuit est en pause (`igor-tunnel pause`, portable NixOS) : le service le **lit** dans un fichier du système (`/run/igor-tunnel/pause`) ; il ne peut ni lancer ni arrêter la pause, et n'en dit rien au site.

`miseAJour` est le relevé quotidien des mises à jour (portable NixOS, `igor-maj`) : l'heure du dernier relevé, depuis quand du nouveau existe (`null` : à jour) et quelles entrées ont avancé, et combien n'ont pas pu être vérifiées (`nonSuivies`) ; `null` s'il n'y a pas de relevé. Si `/etc/nixos/flake.lock` (seulement lu) a changé depuis le relevé, celui-ci est rendu « pas encore vérifié ». Le service le **lit** dans un fichier du système (`/var/lib/igor-maj/etat.json`) ; il ne peut ni vérifier ni mettre à jour, et n'en dit rien au site.

- `site` : `relie`, `hors_ligne` ou `refuse`. `presence` : `actif`, `verrouille`, `veille` ou `null`. Les heures sont en millisecondes, les tailles en octets.
- Toute valeur inconnue vaut `null` ; `telephone` et `machine` peuvent être `null` en entier.
- `machine.generation` est la version du système en service sous NixOS (son numéro, et l'heure de sa mise en place, qui peut manquer) ; `machine.generations` est le nombre de versions gardées, celles où l'on peut revenir au démarrage. Ailleurs que sous NixOS, les deux valent `null`. L'ancien champ `machine.majs` (mises à jour en attente) n'est plus écrit : qui lit ce fichier doit accepter son absence. La surcouche lit ces deux champs ici ; elle ne lit pas `/nix/var` elle-même.
- `ligne` est une phrase toute faite pour l'écran verrouillé (le lien avec Igor et la concentration, rien d'autre).
- Rien de privé : ni position, ni nom de Wi-Fi, ni pièce, ni texte de notification. **La pièce et ses appareils n'y entrent pas** (choix fait avec la maison, lot « fichiers, maison, voix ») : la surcouche les demande à la prise (`piece`), toutes les 30 secondes pour la barre et à l'ouverture du volet. Le format du fichier ne change donc pas (version 1).
- Un `maj` vieux de plus de deux minutes veut dire que le service ne tourne plus.

**`prise`** (socket Unix, 600) : on envoie une ligne JSON, on reçoit des lignes JSON ; la dernière porte toujours `ok`, puis la connexion se ferme.

| Requête | Réponse |
|---|---|
| `{"commande":"etat"}` | `{"ok":true,"etat":{…comme etat.json…}}` |
| `{"commande":"parler","texte":"…"}` | des lignes `{"texte":"morceau"}`, puis `{"ok":true,"reponse":"…"}` ; `"voix":true` : question dite, Igor répond comme on parle |
| `{"commande":"parler_arreter"}` | `{"ok":true}` : la question en cours s'arrête aussi sur le site (`introuvable` : il n'y en a pas) |
| `{"commande":"dire","texte":"…"}` | `{"debut":true}` quand le son part, puis `{"ok":true,"issue":"dit\|coupe\|rien"}` quand il s'est tu |
| `{"commande":"taire"}` | `{"ok":true}` |
| `{"commande":"telephone"}` | `{"ok":true,"telephone":{…,"position":{"lat","lon","accuracy","at"}\|null}}` |
| `{"commande":"telephone","position":true}` | `{"ok":true,"position":{"etat":"fraiche\|ancienne\|hors_ligne","position":{…}\|null}}` |
| `{"commande":"sonner"}` | `{"ok":true,"etat":"sonne\|injoignable"}` |
| `{"commande":"silence"}` | `{"ok":true}` |
| `{"commande":"attente","active":true}` | `{"ok":true,"attente":true}` |
| `{"commande":"concentration"}` | `{"ok":true,"concentration":{"active":false,"jusqua":null}}` |
| `{"commande":"concentration","active":true,"duree":60}` | idem (`duree` : 60 ou 120 ; absente : jusqu'à l'arrêt, 12 h au plus) |
| `{"commande":"concentration","active":false}` | idem |
| `{"commande":"piece"}` | `{"ok":true,"piece":"…"\|null,"tuiles":[Tuile]}` (6 tuiles au plus ; aucune si la pièce réglée n'est pas reconnue) |
| `{"commande":"maison","q":"…"}` | `{"ok":true,"resultats":[Tuile]}` (8 au plus ; `q` : 1 à 60 caractères) |
| `{"commande":"maison_action","id":"…","action":"basculer"}` | `{"ok":true,"tuile":Tuile\|null}` (l'état attendu, pas un état relu) |
| `{"commande":"maison_action","id":"…","action":"regler","valeur":40}` | idem (`valeur` : 0 à 100 ; lampes et volets) |
| `{"commande":"voix"}` | `{"ok":true,"texte":"…"}` (`""` : rien compris, ou aucun son) |
| `{"commande":"voix","annuler":true}` | `{"ok":true,"texte":""}` : l'enregistrement est supprimé, rien ne part |
| `{"commande":"heure","quoi":"agenda","de":"2026-12-01","a":"2026-12-31"}` | `{"ok":true,"occurrences":[{"titre","debut","fin","journee","lieu","couleur"}]}` (le panneau de l'heure ; 100 jours au plus) |
| `{"commande":"heure","quoi":"rappels"}` | `{"ok":true,"rappels":[{"texte","quand"}]}` (les actifs, 20 au plus) |
| `{"commande":"heure","quoi":"meteo"}` | `{"ok":true,"jours":[{"date","min","max","code"}]}` (la maison, 4 jours) ; les trois : `verrouille` écran verrouillé, `pas_le_droit` pour un PC borné |
| `{"commande":"conversation"}` | `{"ok":true,"messages":[{"moi","texte","a","ou","coupe"}]}` : la conversation générale, 30 derniers messages, `ou` valant `mur`, `maison` ou `null` ; `verrouille` écran verrouillé, `pas_le_droit` pour un PC borné |

`Tuile` : `{"id","type","nom","piece","actif","valeur","texte","commandable"}` et rien d'autre. `type` vaut `lampe`, `volet`, `prise`, `son` ou `thermo` (liste fermée : une serrure, une alarme ou une caméra que le site rendrait est écartée) ; `id` est opaque (80 caractères au plus), il n'est ni lu ni montré, seulement renvoyé pour une action ; `nom` (60), `piece` (40) et `texte` (40) sont nettoyés et tiennent sur une ligne ; `valeur` va de 0 à 100 (des degrés pour `thermo`) ou vaut `null`. Tout autre champ rendu par le site est jeté.

**La voix.** `voix` ne lit qu'un fichier : `voix.wav` dans ce dossier, que la surcouche vient d'écrire (touche tenue). Aucun chemin ne vient de la requête ni du site. Le fichier doit être ordinaire (ni lien, ni tube, ni dossier), à l'utilisateur, à un seul nom, de 2 Mo au plus, et commencer comme un fichier WAV ; les tailles de son en-tête sont recalculées d'après sa longueur réelle avant l'envoi. Il est **toujours supprimé** : envoyé ou non, site joignable ou non. Écran verrouillé ou en veille, rien ne part (`pas_le_droit`). Une seule transcription à la fois (`occupe`). Le texte reconnu (500 caractères au plus, nettoyé) n'est ni gardé ni journalisé ; le service n'ouvre jamais le micro lui-même.

**La réponse dite.** `dire` (`parole.py`) retire du texte ce qui ne se dit pas (code, adresses, mise en forme), demande le son au site par la route du téléphone (`/site/app/igor/tts`, droit `talk`), par morceaux, et le joue avec `pw-play` par des arguments fixes. Le son reste en mémoire, jamais sur le disque. 1 800 caractères au plus ; le reste se lit. Écran verrouillé, en veille, état de la session inconnu, ou caméra ou micro en service : silence. Si celui qui a demandé raccroche avant le premier son, rien n'est joué. Erreur propre : `aucune_sortie_son`.

Erreur : `{"ok":false,"erreur":"…"}` avec `commande_inconnue`, `requete_invalide`, `aucun_telephone`, `hors_ligne`, `refuse`, `pas_le_droit`, `trop_de_demandes`, `igor_indisponible`, `occupe`, `aucun_enregistrement` ou `erreur`. Pour la maison et la voix, `pas_le_droit` veut dire que le rôle de ce PC n'a pas ce droit sur le site (lire ou commander cet appareil, parler) : le PC reste « relié ». Une requête fait 16 Ko au plus, un texte 2 000 caractères.

La position du téléphone n'est donnée que par la prise, à celui qui la demande ; elle n'est jamais écrite dans `etat.json` ni dans le journal.

## À vérifier sur la machine

Ces points n'ont pas pu être essayés ici. À regarder un par un sur le portable (`igor etat` et `cat $XDG_RUNTIME_DIR/igor/etat.json` aident) :

1. **Verrouillage vu** : verrouillez l'écran ; `presence` doit passer à `verrouille` en 5 secondes. Si elle reste à `actif`, logind n'est pas prévenu par l'écran de verrouillage : ajoutez `processus_verrou = ["hyprlock"]`.
2. **Verrouiller depuis Igor** : le service demande `loginctl lock-session` ; c'est le gardien de veille (hypridle, avec son `lock_cmd`) qui doit lancer l'écran de verrouillage. Sans lui, rien ne se verrouille.
3. **Visio** : ouvrez la caméra, puis un programme qui enregistre le son ; `visio` doit passer à `true`. Un indicateur de volume qui écoute le micro en permanence la laisserait toujours à `true`.
4. **Wi-Fi** : `iw dev` doit montrer une ligne `ssid …` sans mot de passe administrateur.
5. **Notifications** : une notification d'essai envoyée depuis le site doit s'afficher, sans balisage interprété.
6. **Version du système** : `igor etat` doit dire « version N du système » avec le même numéro que `readlink /nix/var/nix/profiles/system`, et le volet doit la montrer « en service ». Après un `nixos-rebuild switch`, le numéro change dans la minute.
7. **Batterie** : `batterie` et `enCharge` doivent suivre le chargeur.
8. **Sous NixOS, le service enfermé** : les points 1 à 6, 9 et 10 doivent marcher avec `igor.bureau.durcissement = true` (le réglage par défaut). Si l'un d'eux ne marche qu'avec `false`, notez lequel : c'est une ligne de `nixos/service.nix` à desserrer.
9. **La maison** : le volet doit montrer les appareils de la pièce réglée (`piece`), un appui doit basculer, la glissière régler une lampe et un volet ; le lanceur doit trouver un appareil d'une autre pièce. Sans le droit sur le site : la tuile répond « Cette machine n'a pas le droit de faire cela ».
10. **La voix** : appuyez sur F12, parlez, appuyez encore (ou tenez F12 ou Super + I, parlez, relâchez). Le témoin de micro doit rester visible pendant l'écoute ; la phrase comprise doit s'afficher dans le volet, puis la réponse, qu'Igor dit aussi à voix haute. `ls $XDG_RUNTIME_DIR/igor/` ne doit plus montrer `voix.wav` après coup. Écran verrouillé, la touche ne doit rien faire. Pendant l'écoute, `visio` peut passer à `true` (un programme enregistre le son) : c'est attendu.

## Essais

```sh
cd /chemin/vers/Igor && python3 -m pytest -q bureau/tests
```

# Installer Igor sur le portable (NixOS)

Pour un Framework 13 (AMD 7040), juste après l'installateur graphique de NixOS. Comptez une heure, dont beaucoup de téléchargement.

> **Ce qui est essayé, et ce qui ne l'est pas.** Toute la configuration a été *évaluée* par Nix (elle est cohérente, chaque option existe). La configuration de Hyprland a été vérifiée par Hyprland lui-même (`--verify-config`), les règles du coupe-circuit ont été chargées dans un vrai noyau, dans un réseau isolé, et la surcouche (barre, volet, réglages rapides) a tourné sur un banc sans écran, avec des données fictives. La cloison du navigateur isolé a été essayée avec une sonde à la place du navigateur, dans un bureau sans écran qui n'est pas Hyprland (la sonde y vérifie que l'écran reçu est celui du compositeur du navigateur, pas celui du bureau ; son serveur de son y joue dans le tuyau, lu par un faux lecteur ; le geste du presse-papiers y passe dans les deux sens). Le bac de la machine jetable a été essayé de même, avec une sonde puis avec le vrai QEMU sans machine invitée ; son pare-feu a été chargé dans un vrai noyau (sans IPv6 sur le banc : le refus de l'IPv6 n'y est pas essayé). **La machine jetable elle-même n'a pas été démarrée dans son bac** (il faut KVM) : ni son bureau, ni un lien ouvert dans son navigateur, ni son réseau vu de l'intérieur. L'habillage de Firefox a été vu dans le vrai Firefox, sur un bureau sans écran qui n'est pas Hyprland ; Nautilus et le terminal ne l'ont pas été. La pause du coupe-circuit a été essayée sur ses règles, pas avec systemd ni polkit. USBGuard n'a été qu'évalué (il n'y a pas d'USB sur le banc). **Rien n'a tourné sur un vrai portable** : ni l'écran, ni le flou, ni le verrouillage, ni l'empreinte, ni le tunnel, ni le son, ni la luminosité. Suivez la partie « À vérifier » à la fin, et lisez la partie « Revenir en arrière » **avant** de commencer.

Quelques mots de NixOS, pour s'y retrouver :

- Tout le système est décrit par des fichiers dans `/etc/nixos`. On ne « installe » pas un programme : on l'écrit dans ces fichiers, puis on **reconstruit** (`sudo nixos-rebuild switch …`).
- Chaque reconstruction crée une nouvelle **version du système** (NixOS dit « génération »). Les anciennes sont gardées : au démarrage, on peut choisir celle d'avant. C'est le filet de sécurité de toute cette installation.
- Les commandes ci-dessous se tapent dans un terminal, telles quelles. `sudo` demande votre mot de passe.

## 0. Avant de commencer

- Dans l'installateur de NixOS : choisissez **« Pas de bureau »** (No desktop), le **chiffrement du disque**, et notez le **nom de votre compte**.
- Ayez sous la main (sur une clé USB, par exemple) le **fichier WireGuard** de ce portable, fourni par votre routeur. Il contient une clé : il ne va dans aucun dépôt.
- Au premier démarrage, vous arrivez sur un écran noir avec du texte : c'est normal. Connectez-vous avec votre compte, puis mettez le Wi-Fi : `nmtui` (« Activer une connexion »).

## 1. Allumer les « flakes »

Ouvrez le fichier de l'installateur :

```sh
sudo nano /etc/nixos/configuration.nix
```

Ajoutez cette ligne avant la dernière accolade `}`, enregistrez (Ctrl+O, Entrée, Ctrl+X) :

```nix
  nix.settings.experimental-features = [ "nix-command" "flakes" ];
```

Puis appliquez :

```sh
sudo nixos-rebuild switch
```

## 2. Poser les deux fichiers d'Igor

> **Plus court : le script.** `installer-igor.sh` fait les étapes 1, 2 et 4 à votre place, avec le tunnel et les modules risqués éteints :
>
> ```sh
> curl -fsSL -o installer-igor.sh https://raw.githubusercontent.com/Blend0963/Igor/master/bureau/nixos/installer-igor.sh
> less installer-igor.sh      # lisez-le avant de le lancer
> sudo bash installer-igor.sh
> ```
>
> Il n'efface aucun disque, n'écrit aucun secret et ne redémarre pas. **Après le redémarrage, `sudo igor-suite` fait le reste avec vous** (voir juste après). La suite de ce guide décrit les mêmes étapes à la main.
>
> **Sur un portable déjà installé**, `sudo bash installer-igor.sh maj` corrige le clavier du démarrage (les accents), suit la version publiée d'Igor et la met en service. Si la construction échoue, tout revient comme avant.

### `sudo igor-suite` : tout ce qui vient après l'installation

La commande passe les étapes dans l'ordre. Chacune se saute (Entrée), et se relance seule : `sudo igor-suite disque`, par exemple. `sudo igor-suite etat` dit ce qui est fait.

| Étape | Ce qu'elle fait |
|---|---|
| `motdepasse` | le mot de passe du compte et celui de l'administrateur |
| `disque` | ajoute votre nouvelle phrase sur **chaque** volume chiffré et la vérifie ; **après un redémarrage ouvert avec elle**, propose de retirer l'ancienne |
| `empreinte` | enregistre un doigt et le vérifie |
| `tunnel` | copie votre fichier WireGuard à sa place, ajoute les deux lignes que le routeur n'écrit pas, le contrôle, allume le tunnel et son coupe-circuit |
| `appairer` | présente le portable à Igor, avec le code créé sur le site |
| `applis` | installe Flatpak et **Bazaar** (le magasin graphique), ajoute **Flathub** (la source des logiciels) et propose Flatseal (les droits de chaque logiciel) |
| `modules` | l'avis de mise à jour et USBGuard |
| `vm` | le navigateur isolé, la machine jetable et Whonix ; pour Whonix, **vérifie la signature** des images que vous avez téléchargées (vous tapez l'empreinte lue sur le site officiel), les décompresse et les range |
| `cle` | prépare le démarrage pour une clé FIDO2, puis l'inscrit après un redémarrage |
| `micrologiciel` | le BIOS et le lecteur d'empreinte |

**Choisissez une phrase du disque sans accent si vous pouvez** : les versions du système d'avant la 0.114.0, gardées au menu de démarrage comme secours, ne savent pas les écrire.

Les mots de passe et les phrases sont demandés par les outils du système : la commande ne les lit pas et ne les garde pas. Retirer l'ancienne phrase du disque est définitif : elle vérifie d'abord les deux phrases sur tous les volumes, et ne retire rien au moindre doute. Le démarrage sécurisé, le mot de passe du BIOS et l'ouverture du disque à la maison restent à la main (`DEMARRAGE.md`).

**Essayé** avec le vrai `cryptsetup` sur des disques de test et de fausses commandes pour le reste ; **pas sur un vrai portable**.

### À la main

```sh
cd /etc/nixos
sudo curl -L -o flake.nix https://raw.githubusercontent.com/Blend0963/Igor/master/bureau/nixos/EXEMPLE-flake.nix
sudo curl -L -o igor.nix  https://raw.githubusercontent.com/Blend0963/Igor/master/bureau/nixos/EXEMPLE-configuration.nix
sudo nano igor.nix
```

Dans `igor.nix`, changez : `utilisateur` (le nom de votre compte), `piece`, `wifiMaison` (les noms de vos réseaux Wi-Fi). Le reste est déjà réglé : clavier **français AZERTY** (`clavier.disposition = "fr"`), **10 versions du système** gardées au démarrage (`versionsGardees`), les applications de base et l'habillage. C'est le seul fichier que vous aurez à retoucher par la suite.

> Tant que ce travail n'est pas fusionné dans `master`, ces deux adresses n'existent pas encore : remplacez `master` par le nom de la branche, et dans `flake.nix` écrivez `igor.url = "github:Blend0963/Igor?dir=bureau&ref=NOM-DE-LA-BRANCHE";`.

## 3. Déposer le fichier WireGuard

Le tunnel relie le portable à la maison, où qu'il soit. Son fichier contient une clé secrète : **c'est vous qui le déposez, à la main, à un seul endroit du portable.** Il ne va dans aucun dépôt, ni dans `/etc/nixos`, ni dans un message. La configuration d'Igor ne contient que son chemin.

Branchez la clé USB qui le porte (et **débranchez-la avant l'étape 4** : au premier démarrage, USBGuard accepte pour toujours tout ce qui est branché à ce moment-là, voir l'étape 8), repérez son chemin (`lsblk` montre les disques ; un fichier copié dans votre dossier personnel fait aussi l'affaire), puis :

```sh
sudo install -d -m 755 /etc/igor      # 755, pas 700 : la configuration du bureau est aussi dans ce dossier
sudo install -m 600 /chemin/vers/votre-fichier.conf /etc/igor/maison.conf
sudo nano /etc/igor/maison.conf
```

Vérifiez cinq lignes (ajoutez celles qui manquent) :

| Ligne | Où | Pourquoi |
|---|---|---|
| `DNS = …` | `[Interface]` | le DNS de la maison, imposé tant que le tunnel est monté |
| `FwMark = 51820` | `[Interface]` | la marque par laquelle le coupe-circuit reconnaît WireGuard |
| `AllowedIPs = 0.0.0.0/0, ::/0` | `[Peer]` | tout passe par le tunnel |
| `Endpoint = 203.0.113.7:51820` (exemple) | `[Peer]` | **une adresse en chiffres** : c'est le cas attendu (et le vôtre). Un nom ne peut pas être résolu tant que le coupe-circuit est fermé : il faudrait `igor-portail` à chaque démarrage hors de la maison |

| `PersistentKeepalive = 25` | `[Peer]` | le tunnel donne de ses nouvelles toutes les 25 secondes : c'est ce qui permet au cadenas de la barre de dire vrai même quand rien ne circule |

Ne mettez jamais ce fichier dans `/etc/nixos` : ce dossier-là est recopié dans un endroit lisible de tous. Une fois le fichier en place, effacez la copie de la clé USB ou de votre dossier personnel.

Contrôlez qu'il n'est lisible que de l'administrateur (la ligne doit commencer par `-rw-------` et dire `root root`) :

```sh
sudo ls -l /etc/igor/maison.conf
```

**Sans ce fichier, ou s'il est faux, le portable n'aura plus de réseau du tout** après l'étape suivante : c'est le rôle du coupe-circuit. Voir « Revenir en arrière ».

**Le tunnel se monte seul à chaque démarrage, par défaut** : il n'y a rien à lancer, et rien ne sort du portable avant lui (un essai le vérifie dans la configuration : `essai-surcouche.sh`). Son état est toujours sous vos yeux :

- **le cadenas de la barre** : fermé et vert (« Maison ») quand le tunnel est monté et que la maison a répondu récemment ; ouvert et ambre (« Connexion… ») quand il essaie sans y arriver ; ouvert et rouge (« Hors tunnel ») pendant `igor-tunnel pause` ;
- **deux notifications** : « Tunnel connecté » à la première connexion après l'ouverture de la session et à chaque retour après une coupure ; « Tunnel déconnecté » (« Rien ne sort du portable en attendant. ») si rien ne vient au bout de 30 secondes environ, une seule fois par coupure. Elle porte deux boutons, et se retire d'elle-même quand la maison répond :
  - **Réessayer** redémarre le tunnel (la commande `igor-tunnel relance`) ; **le coupe-circuit reste fermé** pendant ce temps ;
  - **Portail Wi-Fi** lance `igor-portail` (étape 7), pour la page d'accueil d'un Wi-Fi d'hôtel ou de train.

  Les deux demandent votre mot de passe (ou le doigt) par la fenêtre du système. Si le tunnel ne répond toujours pas ensuite, la notification peut revenir. Elle ne propose jamais de suspendre le coupe-circuit : cela se demande par le rond « Tunnel » des réglages rapides, avec une confirmation, ou par la commande `igor-tunnel pause` (voir « La sortie de secours »).

Ce que le cadenas mesure : une petite unité du système (`igor-tunnel-etat`, sous un compte à elle, avec le seul droit d'interroger WireGuard) regarde toutes les 5 secondes l'heure de la dernière poignée de main avec la maison, et l'écrit dans `/run/igor-tunnel-etat/etat` ; la barre et les notifications ne font que lire ce fichier. « Monté » veut dire : la maison a répondu il y a moins de 200 secondes. **Rien de cela n'a été essayé avec un vrai tunnel** (de faux outils seulement) : si le cadenas reste sur « Connexion… » alors que tout marche, regardez `systemctl status igor-tunnel-etat` et `cat /run/igor-tunnel-etat/etat`, et dites-le.

**Pas de mot de passe de plus** (décision du propriétaire) : `igor-tunnel pause` et le démarrage de Whonix gardent l'authentification du système telle qu'elle est aujourd'hui, rien n'est ajouté. Pour la pause, c'est la fenêtre d'administrateur de polkit (mot de passe, ou le doigt) ; pour Whonix, `whonix.demarrerSansMotDePasse` reste à sa valeur par défaut (`true` : votre session ouverte suffit, voir [WHONIX.md](WHONIX.md)).

## 4. Construire

```sh
sudo nixos-rebuild switch --flake /etc/nixos#portable
sudo reboot
```

La première fois, c'est long. Si la commande s'arrête sur une erreur, rien n'a changé sur le portable : lisez les dernières lignes (elles disent quelle valeur de `igor.nix` ne va pas), corrigez, relancez.

Au redémarrage, l'accueil demande votre mot de passe, puis le bureau s'ouvre : la barre en haut, avec l'œil d'Igor à gauche.

| Touches | Effet |
|---|---|
| **Super** (la touche du logo), seule | le lanceur : applications, maison, machines, réglages, fichiers, conversations ; tapez pour tout rechercher |
| **Super + O** | les machines : jetables, Tor, navigateur isolé, et celles que vous gardez |
| **Super + Maj + T** | le navigateur Tor jetable, si Whonix est installé |
| **Super + Maj + C** | passer le texte copié du bureau au navigateur isolé ; depuis le navigateur isolé, l'inverse (si le navigateur isolé et son copier-coller sont allumés) |
| **Super + Entrée** | un terminal |
| **Super + Maj + Entrée** | la fenêtre « Homelab », sur les terminaux de vos machines |
| **Super + P** (F9) | les écrans : place, résolution, taille, recopie |
| **Super + V** | le volet d'Igor |
| **Super + R** | les réglages rapides (Wi-Fi, Bluetooth, son, luminosité, lumière de nuit, énergie) |
| **Super + ?** ou **Super + F1** | toutes les touches |
| **Super + L** | verrouiller |
| **Super + Q** | fermer la fenêtre |
| **Super + F** | plein écran |
| **Super + Maj + F** | sortir la fenêtre de la grille (elle devient **flottante**, au-dessus des autres), ou l'y remettre |
| **Super + clic gauche**, glissé | déplacer une fenêtre à la souris |
| **Super + clic droit**, glissé | la redimensionner à la souris |
| tirer **le bord** d'une fenêtre, sans touche | la redimensionner (la prise dépasse un peu autour du bord ; le pointeur change de forme) |

**Dans la barre, en haut à droite** : le **cadenas** du tunnel (fermé et vert, « Maison » : le tunnel est monté et la maison a répondu il y a moins de quelques minutes ; ouvert et ambre, « Connexion… » : il essaie sans y arriver, et rien ne sort du portable ; ouvert et rouge, « Hors tunnel » : la pause du coupe-circuit), et la **pile** de la batterie, dont le remplissage suit le niveau (un éclair quand elle charge, ambre sous 20 %, rouge sous 10 %).

**Les écrans** : un écran branché prolonge le bureau à droite, tout seul. Pour le reste, **Super + P** (ou le rond « Écran » de Super + R) : prolonger ou recopier le portable, le placer à gauche, à droite, dessus ou dessous, choisir sa résolution et la taille de ce qu'il affiche. Chaque écran garde ses choix et les retrouve quand on le rebranche ; il peut y en avoir autant que le portable en accepte, un par ligne à partir de trois (deux écrans du même côté se suivent dans l'ordre où Hyprland les trouve). Une résolution, une taille ou une recopie est **essayée 15 secondes** : sans « Garder », l'affichage d'avant revient tout seul, même si l'écran est noir. *Non essayé sur un vrai écran.* En cas d'ennui : effacez `~/.config/hypr/igor-ecrans.lua` et le dossier `~/.config/igor-ecrans`, puis rouvrez la session. Vos propres lignes de `~/.config/hypr/perso.lua` passent après et l'emportent.

**Le son** : dans Super + R, la ligne au casque ouvre la liste des sorties (haut-parleurs, casque, écran HDMI) et des micros ; un appui choisit.

Si la barre n'apparaît pas, le bureau marche quand même (terminal, verrouillage, fenêtres) : voir « Revenir en arrière ».

**Les applications de base** : Nautilus (les fichiers, par le lanceur), foot (le terminal, Super + Entrée), Firefox, et distrobox avec podman (`applications.distrobox = true;`). **distrobox n'est pas une cloison** : un conteneur distrobox voit votre dossier personnel (vos clés et celle d'Igor comprises) et partage le réseau du portable. Son trafic passe par le coupe-circuit comme celui de tout programme (essayé pour le chemin que prend le trafic d'un conteneur sans privilège ; pas avec un vrai conteneur).

**L'habillage** (`habillage.enable = true;`) met ces applications aux couleurs d'Igor : un même fond mat et l'ambre d'Igor pour ce qui est choisi ou à presser, dans le terminal, Nautilus et Firefox (sa barre, ses onglets, ses menus et ses propres pages, comme les réglages ou le nouvel onglet ; jamais les pages des sites). Ce ne sont que des couleurs, des polices et des feuilles de style du portable : rien n'est téléchargé, aucune extension ni aucun thème n'est installé, aucun réglage de sécurité n'est touché (le seul réglage de Firefox ajouté est celui qui lui fait lire sa feuille de style). Vos propres feuilles ne sont jamais remplacées. Pour Firefox, les feuilles sont posées dans votre profil à son premier lancement, et se voient au lancement suivant (`igor-habillage-firefox` les pose tout de suite). Firefox change parfois les noms de ses couleurs d'une version à l'autre : la sienne revient alors par endroits, sans rien casser. Le terminal garde une police à chasse fixe (Noto Sans Mono) : Barlow et Rubik n'en sont pas. Firefox a été vu sur un banc sans écran, pas Nautilus ni le terminal : si un détail gêne, `habillage.enable = false;`.

Par la suite, après chaque changement de `igor.nix` : la même commande `sudo nixos-rebuild switch --flake /etc/nixos#portable`. Pour mettre à jour NixOS et Igor : `cd /etc/nixos && sudo nix flake update`, puis la même commande. La commande `igor-maj` fait les deux en montrant d'abord ce qui change (voir « La mise à jour assistée », plus bas).

> **Ce que fait une mise à jour.** `nix flake update` prend le dernier état de la **branche principale du dépôt d'Igor** (et de NixOS), et `sudo nixos-rebuild switch` l'installe **avec les droits d'administrateur** : tout ce qui est entré dans cette branche tourne alors en root sur le portable. Ne mettez à jour qu'après avoir lu ce qui a changé (le journal des changements, ou `git log` du dépôt), jamais par habitude. Entre deux mises à jour, rien ne change : le fichier `flake.lock` fige la version exacte. Pour ne suivre qu'une version précise, remplacez dans `flake.nix` l'adresse du dépôt par la même suivie de `?ref=` et du nom d'une étiquette, ou de `?rev=` et d'un numéro de commit.

### La mise à jour assistée (`miseAJour.enable = true;`)

Rien ne se met à jour tout seul. Mais le portable vous dit quand il y a du nouveau, et une commande fait les deux étapes ci-dessus en vous montrant d'abord ce qui change.

- **Le relevé, une fois par jour au plus.** Une petite unité du système (`igor-maj-verification`, sous un compte à elle, sans droits d'administrateur) compare les révisions notées dans `/etc/nixos/flake.lock` à celles des branches suivies (NixOS, Igor). Elle ne télécharge rien, n'écrit rien dans `/etc/nixos`, et passe par le tunnel comme tout le reste ; pendant `igor-tunnel pause`, elle ne tourne pas. Hors ligne, ou si quelque chose ne répond pas : elle se tait. Le résultat est dans `/var/lib/igor-maj/etat.json` (lisible de tous, modifiable par elle seule). Une entrée figée (`?rev=`) n'est jamais annoncée ; une étiquette (`?ref=`) ne l'est que si elle est déplacée. Seules les entrées de votre `flake.nix` sont regardées, et le relevé ne sait suivre que des dépôts git en `https` : pour toute autre entrée (une archive, une autre forge), il dit « non vérifiée » et ne dit jamais « Système à jour ».
- **La notification** « Mises à jour disponibles », avec depuis combien de jours, une fois par jour au plus, et la ligne du volet (« Système ») : « À jour » avec l'heure du dernier relevé, ou « Mises à jour » avec ce qui a du nouveau et depuis combien de jours. « Vérification impossible » : hors ligne, droit refusé, ou plus de vingt demandes dans l'heure.
- **Le volet, groupe « Système »**, montre la version de NixOS et du noyau en marche. **« Vérifier »** refait le relevé tout de suite (vingt fois par heure au plus ; rien n'est installé). S'il y a du nouveau, le volet dit quoi (NixOS, Igor), et le bouton devient « Installer ».
- **La ligne « Serveur d'Igor »** est autre chose : la version du serveur, pas celle du portable. S'il y en a une plus récente, son bouton « Installer » demande confirmation dans une fenêtre d'Igor, puis la machine d'Igor se met à jour elle-même, comme depuis le téléphone (retour à la version précédente si la nouvelle ne démarre pas). Igor est hors ligne quelques minutes, une notification dit la fin. Il faut un PC administrateur, et le service `igor-maj` de la machine d'Igor. L'intégration de Home Assistant, elle, se met toujours à jour depuis Home Assistant.
- **Le bouton « Installer »** du volet ouvre un terminal sur la commande **`igor-maj`** (vous pouvez aussi la taper vous-même). Elle :
  1. montre les entrées du verrou qui avancent, puis **construit le nouveau système dans une copie**, sans droits d'administrateur, et montre ce qui change (`nvd diff`) entre le système en service et le nouveau ;
  2. demande **confirmation au clavier** (« o » ; tout autre réponse : rien n'est changé) ;
  3. lance alors les deux commandes de ce guide, `cd /etc/nixos && sudo -H nix flake update` (avec les révisions montrées, `--override-input …`) puis `sudo -H nixos-rebuild switch --flake /etc/nixos#portable` : c'est **`sudo`** qui demande votre mot de passe, jamais une fenêtre d'Igor (`-H` : root travaille avec son propre dossier personnel, pas avec les réglages de votre compte) ;
  4. vérifie que le système mis en service est bien celui qui vous a été montré, finit par « Version N en service », et dit si un redémarrage est conseillé (le noyau a changé). En sortant, elle rend l'autorisation de `sudo` (`sudo -k`) : la commande `sudo` suivante redemandera le mot de passe.

  **Si la construction échoue, rien n'est changé** : ni `/etc/nixos`, ni le système ; l'erreur de Nix est affichée telle quelle. Ce qui s'installe est la révision montrée : une fusion faite pendant la construction attendra la fois suivante. Pour une entrée que git ne sait pas suivre (une archive), si elle avance entre-temps, la commande remet `flake.lock` comme avant et recommence toute seule : elle vous montre le nouvel état et vous demande de nouveau confirmation, puis le mot de passe. Au bout de trois fois, elle s'arrête sans rien changer. `igor-maj --verifier` ne fait que regarder s'il y a du nouveau.
- **« API rate limit exceeded ».** GitHub limite les questions anonymes à soixante par heure et par adresse, et un VPN partage la sienne entre ses clients. `igor-maj` lit donc les branches avec `git`, qui n'a pas cette limite, et donne la révision à Nix. À la main, pour Igor seul : `sudo nix flake update igor --flake /etc/nixos --override-input igor "github:Blend0963/Igor/$(git ls-remote https://github.com/Blend0963/Igor refs/heads/master | cut -f1)?dir=bureau"`.
- **Ce que cela installe, rappel.** La mise à jour prend aussi **la dernière version du bureau d'Igor sur la branche principale de son dépôt** et l'installe **avec les droits d'administrateur**. La commande vous le redit avant de demander confirmation. Lisez ce qui change avant de taper votre mot de passe.
- **Pendant `igor-tunnel pause`**, rien n'est vérifié (ni le relevé, ni `igor-maj --verifier`, qui le dit ; le volet affiche « relevé suspendu (hors tunnel) »), et `igor-maj` avertit que la mise à jour sortirait à découvert et demande une confirmation de plus, y compris si la pause commence pendant la préparation.
- **Ni le site ni le service d'Igor ne peuvent lancer la mise à jour du portable** : il n'existe ni ordre ni commande pour cela, le service ne fait que lire le fichier du relevé, et la surcouche ne lance que deux commandes fixes, sans argument (refaire le relevé, ouvrir le terminal ; essais : `bureau/tests/test_maj.py`). La limite, franchement : un programme de votre session peut ouvrir ce terminal comme vous ; il ne peut pas répondre à `sudo` à votre place. La notification locale porte le nom « Igor · système », que les notifications demandées par le site (« Igor ») ne portent pas ; de toute façon, une notification ne lance rien.
- **Essayé, et pas essayé.** La commande est essayée à blanc, avec de fausses commandes `nix`, `nixos-rebuild`, `sudo` et `git` (affichage, refus, construction échouée, succès, pause du tunnel) ; le relevé a été essayé une fois contre de vrais dépôts. **Jamais sur un vrai NixOS** : ni les minuteurs, ni le relevé refait quand `flake.lock` change, ni la fenêtre du terminal, ni une vraie mise à jour. Si le relevé gêne ou se trompe : `miseAJour.enable = false;`, et les deux commandes à la main marchent toujours.

### La fenêtre « Maison » (`maison.enable`, allumée par défaut)

La maquette de la maison sur le PC (voir `bureau/README.md`). Elle ajoute un moteur web embarqué, Qt WebEngine : **environ 0,9 Go** de plus sur le disque.

**L'ouvrir** : **Super + M** (qui ramène la fenêtre si elle est déjà ouverte), « Maison » dans le lanceur, ou « Maison » dans le volet.

**Ce qu'on y fait** :

| Geste | Effet |
|---|---|
| clic sur une pastille | allumer, éteindre |
| clic droit | la fiche de l'appareil (luminosité, blanc, couleur) |
| glisser, molette | tourner, zoomer |
| `1` à `9`, Échap | une pièce, la maison entière |
| Ctrl + E | éteindre la pièce affichée (ou toute la maison), sans confirmation |
| `?` | l'aide |
| la ligne « Alarme » | armer (une confirmation) ; désarmer (le code de l'alarme, tapé à chaque fois, jamais gardé) |

La serrure se commande dans l'onglet « Sécurité » : verrouiller part d'un clic, déverrouiller demande une confirmation dans une fenêtre à part, posée par le service d'Igor. Un garage ou un portail posent une question avant d'agir. « Placer » (les pastilles et les meubles) demande un PC administrateur.

**Ce que la fenêtre ne peut pas faire.** Son moteur web est enfermé : pas de réseau, pas d'accès à votre dossier personnel. Du service d'Igor il ne reçoit qu'une prise à part, qui n'accepte que les commandes de la maison : ni vos fils, ni la voix, ni le téléphone. Hyprland lui refuse la capture d'écran et la position du pointeur (`igor.bureau.maison.permissions`, allumé par défaut). Deux limites, dites franchement : ce refus vise l'interprète Python du système, donc aussi tout autre programme Python qui voudrait capturer l'écran (pour l'éviter : `igor.bureau.maison.permissions = false;`) ; et le clavier virtuel ne peut pas être refusé à un seul programme dans cette version de Hyprland.

**Dépannage** :

- *Super + M ne fait rien* : `igor-fenetre maison` dans un terminal dit pourquoi (le service d'Igor arrêté : `systemctl --user status igor-bureau`).
- *La maquette ne se dessine pas* : la fenêtre montre alors les pièces en tuiles et le dit ; tout le reste marche.
- *« La maison est injoignable »* : le tunnel n'est pas monté (le cadenas de la barre) ; la fenêtre montre la dernière vue et ne commande rien.
- *La fenêtre est vide* : l'écran était verrouillé, ou la session n'a pas pu être lue ; elle se remplit au déverrouillage.
- *Une capture d'écran est refusée à un de vos programmes Python* : voir la limite ci-dessus.

**S'en passer** : `igor.bureau.maison.enable = false;` dans votre `configuration.nix` (les pastilles de la barre et le volet restent ; le lanceur et le volet ne proposent plus « Maison »).

**À vérifier sur le portable**, car cela n'a pas pu l'être sans lui : que la maquette se dessine (carte graphique à travers la cloison), que Super + M ramène bien devant une fenêtre déjà ouverte, que l'heure affichée est la vôtre, et qu'une capture d'écran marche toujours (`grim`) alors que la fenêtre, elle, n'en obtient pas.

### La fenêtre « Igor » : ses pages (`pages.enable`, allumée par défaut)

Les pages d'Igor que vous connaissez du téléphone et du site, dans une fenêtre du portable. Elle se sert du même moteur web que la fenêtre « Maison » (rien de plus sur le disque) et demande un **PC administrateur** (voir « Le rôle du PC ») : pour un PC borné, la fenêtre s'ouvre et dit qu'elle n'a pas le droit.

**L'ouvrir** : **Super + G** (qui ramène la fenêtre si elle est déjà ouverte), ou le début du nom d'une page dans le lanceur (« mém », « agenda », « notes »…).

**Les pages** :

| Page | Ce qu'on y fait |
|---|---|
| Fils | lire, écrire, renommer, épingler, supprimer ; Igor Code s'y lit et s'y continue, **en texte seulement** |
| Mémoire | lire, chercher, corriger, ajouter, oublier, rétablir ; « tout effacer » |
| Agenda | le jour, la semaine, le mois ; créer, modifier, supprimer un rendez-vous |
| Notes | lire, écrire (Ctrl + S), cocher, corbeille |
| Rappels | créer, modifier, mettre en pause, supprimer ; les tâches d'Igor s'y lisent |
| Bourse | les valeurs suivies, la courbe d'une valeur, chercher et suivre une valeur ; le portefeuille **en lecture** (ni achat ni vente) |
| Actualités | les titres, sans lien ni image |
| Retrouver mon téléphone | le faire sonner, sa batterie, sa position en chiffres (pas de carte) |
| Coûts | le mois, le seuil d'alerte |
| Réglages d'Igor | **lecture seule** : ce qui est réglé ou non, jamais une valeur de clé |

Dans la colonne, « Maison » et « Parler à Igor » rappellent seulement leurs touches (Super + M, Super + I) : la fenêtre ne peut rien lancer.

**Les touches** : Ctrl + K (aller à une page), Ctrl + 1 à 9, Alt + ← et →, F5 (relire).

**Ce que la fenêtre ne peut pas faire.** Comme la fenêtre « Maison », son moteur web est enfermé : pas de réseau, pas d'accès à votre dossier personnel, rien d'écrit sur le disque. Elle a sa propre prise vers le service d'Igor. Aucun lien ne s'ouvre, aucune image distante ne se charge. Aucune clé ne s'y saisit ni ne s'y affiche. Écran verrouillé, la fenêtre se vide ; elle se vide aussi si le service d'Igor ne répond plus pendant six secondes (elle revient d'elle-même, mais un texte en cours de frappe est alors perdu). Igor Code tourne chez Igor : il n'a jamais de terminal sur le portable.

**Le tri par page, et ce qu'il ne vaut pas.** Chaque page ne peut appeler que ses propres commandes : la fenêtre se fie au document qu'elle a elle-même servi (pas à l'adresse que la page affiche), et le service refait ce tri. Cela protège d'**une page fautive** : une erreur dans la page des actualités ne lui donne pas vos fils. Cela **ne protège pas d'un moteur web entièrement pris** (une faille du moteur, déclenchée par un texte venu d'internet : c'est rare, pas impossible). Celui-là peut passer d'une page à l'autre comme vous le faites par la colonne, et il a alors **les commandes des dix pages de cette fenêtre** : lire vos fils, vos notes, vos souvenirs, votre agenda, le portefeuille, la position du téléphone ; écrire des notes, des souvenirs, des rendez-vous, des rappels ; faire sonner le téléphone ; et **écrire à Igor dans un fil**, donc lui demander ce que vous pourriez lui demander (la maison par la parole, une recherche sur internet, Igor Code). Ce qui le borne : la cloison (ni réseau, ni fichiers, ni autre programme du portable), la prise réservée (rien d'autre du service : ni la fenêtre Maison, ni la voix), les confirmations ci-dessous, la serrure qui ne se commande jamais depuis un PC, et l'écran verrouillé qui ferme tout.

**Supprimer un fil** et **tout effacer la mémoire** : c'est le **service d'Igor** qui pose la question, dans une petite fenêtre à lui, **hors de la cloison** de la fenêtre « Igor ». Ni la page, ni la fenêtre, même entièrement prises, ne peuvent y répondre ; elles peuvent seulement la faire s'ouvrir (une à la fois, et pas avant cinq secondes après un refus). La question **nomme le fil** (son titre, lu par le service auprès d'Igor) ; pour la mémoire, il faut taper le mot EFFACER. Sans réponse en une minute, ou si l'écran se verrouille, elle se referme et rien n'est fait. Limite : un programme de votre session, hors de toute cloison, n'est pas arrêté par cela (il a déjà la clé du portable).

**Dépannage** :

- *Super + G ne fait rien* : `igor-fenetre pages` dans un terminal dit pourquoi.
- *« Ce PC n'a pas le droit »* : le rôle du portable n'est pas administrateur.
- *« La fenêtre de confirmation n'est pas installée »* : le service a démarré sans son programme de question ; `systemctl --user restart igor-bureau` après la mise à jour. *La question ne s'ouvre pas, « Annulé » aussitôt* : `systemctl --user show igor-bureau -p Environment` doit montrer `IGOR_QUESTION` ; signalez-le sinon (ce chemin n'a pas été essayé sous systemd).
- *« Igor est injoignable »* : le tunnel n'est pas monté ; rien n'est gardé d'une fois sur l'autre, la page se remplit au retour du tunnel (F5).

**S'en passer** : `igor.bureau.pages.enable = false;` (la fenêtre « Maison » reste). Sans la fenêtre « Maison » (`maison.enable = false`), il n'y a pas non plus de pages : c'est le même programme. Les autres pages de la colonne de « Maison » ne s'ouvrent alors pas.

**À vérifier sur le portable**, car cela n'a pas pu l'être sans lui : que Super + G ouvre et ramène la fenêtre, que les deux fenêtres (Maison et Igor) vivent côte à côte, que les dates et les heures des champs sont au format français, que la petite fenêtre de confirmation (lancée par le service, depuis son unité systemd enfermée) s'ouvre, flotte et passe bien devant, et chaque page devant votre vrai Igor.

### La fenêtre « Homelab » : le réseau, les machines, et leurs terminaux

**L'ouvrir** : **Super + Maj + Entrée** (sur ses terminaux), ou « Homelab » dans la colonne des pages et dans le lanceur. Une seule fenêtre, ramenée si elle est déjà ouverte, agrandie à l'ouverture. Les réglages des machines (`igor.poste`), la clé SSH et les limites : [le README](../README.md), « Les terminaux des machines ».

**Les touches**, dans un terminal : Ctrl + Maj + C et Ctrl + Maj + V (copier, coller), Ctrl + « + », « - » et 0 (la taille), Ctrl + Tab (l'onglet suivant), Ctrl + K (chercher), F11 (plein écran). Tout le reste va au terminal, Échap compris.

**Écran verrouillé**, la fenêtre se vide et les terminaux en sont détachés ; ce qui y tourne continue, et vous le retrouvez ensuite. Fermer la fenêtre n'arrête rien non plus.

**Dépannage** :

- *Super + Maj + Entrée ne fait rien* : `igor-fenetre homelab` dans un terminal dit pourquoi.
- *« Service du terminal arrêté »* : `systemctl --user status igor-poste`. *« Terminal désactivé »* alors qu'il vient d'être allumé : refermez et rouvrez la fenêtre.

**À vérifier sur le portable**, car cela n'a pas pu l'être sans lui : que la touche ouvre, agrandit et ramène la fenêtre sous Hyprland, la netteté du terminal à l'échelle de l'écran, une connexion à chacune de vos machines (OPNsense surtout), et le choix d'un fichier à envoyer.

### La fenêtre « Explorer » : la carte (`explorer.enable`, allumée par défaut)

La carte en relief de Mapbox, la même que sur le téléphone. Elle demande un **PC administrateur** et un **jeton public Mapbox** (`pk.…`) réglé dans Igor ; vous ne le saisissez jamais sur le portable.

**L'ouvrir** : **Super + X** (qui ramène la fenêtre si elle est déjà ouverte), ou « Explorer » dans le lanceur. **À la souris** : glisser déplace, la molette zoome, le bouton droit tourne et incline. **Au clavier** : Ctrl + K pour la recherche, Échap pour fermer.

**Ce qu'elle joint.** C'est la seule fenêtre d'Igor qui atteint Internet, et seulement `api.mapbox.com` et `events.mapbox.com`. Sa cloison n'a pas de réseau : elle passe par une porte tenue par le service d'Igor, qui ne mène qu'à ces deux adresses, écran ouvert. Tout le reste est refusé deux fois, dans la fenêtre et à la porte. Écran verrouillé, la fenêtre se vide et ses connexions sont coupées.

**Ce qu'il faut savoir.** Mapbox voit les zones regardées, l'adresse Internet du portable et celle de votre site d'Igor (envoyée comme « page d'origine », que la limite du jeton demande). Le programme de la carte est embarqué, à version et empreinte figées ; de petits décodeurs viennent de Mapbox et tournent dans le bac à sable du moteur web. Un moteur web entièrement pris pourrait encore écrire à Mapbox, à lui seul, et se servir des commandes de cette fenêtre : chercher un lieu, demander la position du téléphone, lui envoyer un trajet.

**Dépannage** :

- *« Clé de la carte absente »* : aucun jeton public (`pk.…`) n'est réglé dans Igor.
- *« Carte refusée par Mapbox »* : le jeton est limité à des adresses dont votre site d'Igor ne fait pas partie ; ajoutez-la dans votre compte Mapbox.
- *« Carte indisponible »* : la carte graphique n'est pas atteinte par le moteur web ; `igor-fenetre explorer` dans un terminal dit pourquoi.
- *La carte reste vide* : Internet manque, ou le coupe-circuit du tunnel le retient.

**S'en passer** : `igor.bureau.explorer.enable = false;`.

**À vérifier sur le portable** : que la carte se dessine et reste fluide, que votre jeton est accepté, que Super + X ouvre et ramène la fenêtre, et que la carte s'affiche selon l'état du tunnel.

## 5. Appairer le portable avec Igor

Appairer, c'est présenter ce portable à Igor, une fois. Le tunnel doit être monté (étape 4), puisque le site d'Igor est dans la maison.

1. Sur le site d'Igor (depuis le portable ou un autre appareil), dans **Appareils**, créez un code pour un appareil au rôle de ce PC (voir « Le rôle du PC » juste après). Le code ne sert qu'une fois, pendant dix minutes. Un appareil ne s'appaire **que depuis le site** : ni le portable ni Igor ne peuvent créer ce code.
2. Dans un terminal du portable (Super + Entrée) :

   ```sh
   igor-bureau appairer
   ```

   La commande demande **le code** (il ne s'affiche pas pendant que vous le tapez : c'est voulu), puis **l'adresse du site d'Igor**. Ni l'un ni l'autre ne s'écrit dans vos fichiers `/etc/nixos`.
3. Le portable affiche une **empreinte** (une suite de lettres et de chiffres). Comparez-la avec celle que montre le site dans Appareils : si elles sont identiques, confirmez l'appareil sur le site. Si elles diffèrent, ne confirmez pas.
4. Relancez le service, puis vérifiez :

   ```sh
   systemctl --user restart igor-bureau
   igor etat
   ```

   `igor etat` doit répondre « Igor est là », et le volet (Super + V) permet alors de lui écrire.
5. **La maison et la voix** demandent des droits au rôle de ce PC, à donner sur le site d'Igor (Appareils) : le droit de parler (`talk`) pour la voix, et pour chaque appareil de la maison le droit de le lire (`read`) ou de le commander (`call`). Sans eux, le volet répond « Cette machine n'a pas le droit de faire cela » et le reste marche. Les tuiles de la pièce n'apparaissent que si `piece`, dans `igor.nix`, est **exactement** le nom d'une zone de Home Assistant (majuscules et accents compris).
6. **Le micro** ne s'ouvre que par vous : un appui sur la touche d'Igor (F12) ou un clic sur le bouton micro l'ouvre, un second envoie ; F12 ou Super + I tenus, il envoie au relâchement. 30 secondes au plus, avec un témoin rouge dans la barre ; jamais écran verrouillé (si l'écran se verrouille pendant l'écoute, elle s'arrête dans la seconde et rien n'est envoyé), jamais sur un ordre d'Igor. L'enregistrement part au site d'Igor pour être transcrit, puis il est supprimé du portable. À une question dite, Igor répond aussi à voix haute (jamais écran verrouillé, ni caméra ou micro en service) ; à une question écrite, par écrit seulement. Les deux vont dans la conversation générale, celle du mur et du téléphone, si le rôle de ce PC est administrateur ; sinon, dans une conversation propre à ce PC.

La clé de ce portable est créée sur place, dans `~/.config/igor/`, et n'en sort jamais : ne la copiez nulle part. Pour recommencer l'appairage, supprimez l'appareil sur le site, puis refaites ces étapes.

### Le rôle du PC

Le rôle dit ce que ce PC a le droit de demander à Igor. Le site ne crée pas de rôle, il propose ceux du fichier `/opt/igor/data/roles.json` de la machine d'Igor (le fichier que désigne `SITE_ROLES_FILE`) : si le vôtre n'est pas dans la liste d'Appareils, ajoutez-le à ce fichier (gardez-en une copie), puis `docker restart igor`, avant l'appairage. Deux choix.

**Le PC administrateur** : il fait presque tout ce que fait le téléphone (vos fils de discussion, Igor Code compris, toute la maison, la voix, les pages d'administration).

```json
{ "name": "pc", "device": true, "bureau": true, "admin": true, "talk": true, "notify": true,
  "read": ["*"], "call": [{ "services": ["*"], "entities": ["*"], "bare": true }] }
```

Rien d'autre à ajouter : administrateur, ce PC a d'office le son, le désarmement (avec le code de l'alarme), la serrure, le homelab et tous les appareils. Seul `except`, s'il est écrit dans le rôle, retire encore quelque chose des pages et des boutons ; ce que vous demandez à Igor dans une conversation n'est pas borné par `except`, comme au téléphone administrateur.

Ce que cela donne : le volet écrit dans **les mêmes fils que le téléphone** (on commence sur l'un, on continue sur l'autre), la liste et la recherche de vos fils, les fils d'Igor Code, la maison entière dans le lanceur et le volet.

**Une clé de PC administrateur volée vaut celle du téléphone.** La clé est un fichier de votre dossier personnel (`~/.config/igor/`) : un PC volé et ouvert, ou un programme malveillant dans votre session (une extension, un paquet, une pièce jointe ouverte), peut s'en servir. Voici, sans rien omettre, ce qu'elle permet :

- **Toute la maison** : lire chaque appareil, serrures, alarme et caméras comprises, et les commander, **la serrure comprise** (votre décision du 29 décembre 2026). Une exception : l'alarme ne se désarme pas sans son code. La serrure se demande aussi à Igor dans une conversation : sa confirmation se donne alors dans le fil, comme au téléphone, et un moteur web entièrement pris pourrait l'écrire lui-même. Un garage, un portail, l'armement de l'alarme et les scripts restent commandables avec cette clé, comme au téléphone.
- **Le homelab** : démarrer, arrêter et redémarrer les machines, relancer le tunnel, changer les réglages du pare-feu que Home Assistant connaît, et lire le réseau et les requêtes DNS de la maison. La confirmation demandée pour ce qui coupe protège d'une erreur ou d'une page fautive, pas de celui qui tient la clé.
- **Parler à Igor comme vous**, avec les mêmes outils et la même mémoire : vos notes, votre agenda, ce qu'Igor sait de vous (il peut aussi lui faire retenir des choses), le carnet de la montre (lu : résumés, séances, tracés des sorties).
- **Votre téléphone, par Igor** : lire les SMS, les notifications et les contacts, **envoyer un SMS, passer un appel**, demander la position du téléphone. Igor demande une confirmation avant un envoi, mais elle se donne dans la même conversation : celui qui tient la clé la donne lui-même.
- **La voiture et le mur** : envoyer une destination à la voiture, afficher quelque chose sur le mur.
- **Tous vos fils de discussion** : les lire, les exporter, les supprimer ; et **Igor Code**, qui travaille sur le serveur d'Igor (jamais sur ce PC), dans le réseau de la maison.
- **Les pages d'administration** : les appareils (confirmer un appareil, en **révoquer** un, le téléphone compris, lever le verrou du désarmement), les **clés des services** (les remplacer), les réglages d'Igor, les **mises à jour**, le lien avec Home Assistant, la mémoire (la lire, l'exporter, retirer un fait, et **tout effacer** : celui qui tient la clé peut vider d'un coup tout ce qu'Igor sait de vous, en deux temps, sans autre confirmation que la sienne ; ce qui est effacé ne se retrouve pas).

Ce qui reste au téléphone, même pour un PC administrateur (vérifié par des essais du site) :

- le PC **n'envoie, ne modifie et n'efface rien dans le carnet de la montre** : il le lit seulement ;
- les **« tout effacer »** du carnet de la montre, des trajets et de la musique reconnue ne s'ouvrent pas depuis un PC. **Celui de la mémoire d'Igor, lui, est ouvert au PC administrateur**, comme au téléphone administrateur (votre choix) ; il reste fermé au PC borné, qui n'entre pas dans la page Mémoire ;
- le PC n'envoie ni position, ni trajet, et n'est jamais commandé comme un téléphone ;
- les ordres que le PC accepte **du** site restent les trois mêmes (verrouiller, concentration, notification) : jamais de déverrouillage, jamais de commande libre. Et le PC n'exécute rien de ce qu'un fil contient : le volet n'affiche que du texte.

**Révoquer ce PC** (perdu, volé, ou au moindre doute) : depuis le téléphone ou n'importe quel navigateur, ouvrez le site d'Igor, **Appareils**, la ligne de ce PC, et supprimez-le (ou révoquez-le). Sa clé ne vaut plus rien tout de suite, pour tout. Si le PC a pu servir entre-temps, regardez la liste des appareils (rien d'inconnu, rien de révoqué), et remplacez les clés des services. Vos autres protections : le disque chiffré, le verrouillage automatique.

**Le PC borné** : sans `"admin": true`, et avec `read` et `call` réduits aux appareils que vous nommez (une pièce, par exemple) ; jamais une serrure, une alarme ou une caméra (le site refuse un tel rôle). C'est le bon choix pour un portable qui voyage beaucoup ou qui est prêté.

- Le volet garde la pièce, le téléphone (le voir, le faire sonner, le retrouver : sa position se lit), la concentration, et **la question simple** : vous écrivez ou dites une question, Igor répond, avec les seuls appareils que le rôle permet, sans rien retenir.
- **Les fils de discussion lui sont fermés** : ni liste, ni lecture, ni export, ni suppression. Le volet le dit (« Sur ce PC, Igor répond aux questions simples »), et ne propose ni « Conversations » ni la recherche des fils. Ni notes, ni agenda, ni montre, ni Igor Code, ni page d'administration.
- Une clé de PC borné volée donne donc : ces appareils-là, la question simple, la position et la sonnerie de votre téléphone, la concentration. Rien de plus.

## 6. Activer l'empreinte

```sh
fwupdmgr refresh && fwupdmgr update     # d'abord le micrologiciel (le lecteur en a parfois besoin)
fprintd-enroll                          # posez le doigt plusieurs fois sur le bouton d'allumage
fprintd-verify                          # pour contrôler
```

Ensuite le doigt déverrouille l'écran et confirme une demande d'administrateur **faite à l'écran** (la fenêtre de l'agent). **Attention : le lecteur est aussi le bouton de veille.** N'importe quel programme de votre session peut faire apparaître une telle demande ; un doigt posé à ce moment-là (pour mettre en veille, par exemple) la confirme. Lisez la fenêtre avant de poser le doigt, et refermez celle que vous n'avez pas demandée ; `igor.portable.empreinte = false;` revient au mot de passe seul. `sudo` dans un terminal demande toujours le mot de passe : un programme de votre session pourrait sinon lancer `sudo` au moment où vous posez le doigt pour autre chose. L'ouverture de session au démarrage demande toujours le mot de passe elle aussi. Pour effacer : `fprintd-delete VOTRE-COMPTE`.

## 7. Le portail d'un Wi-Fi public (hôtel, train)

Le coupe-circuit empêche d'ouvrir la page d'accueil de ces réseaux. Une fois connecté au Wi-Fi :

```sh
igor-portail        # 2 minutes : le tunnel descend, le DNS et le web sortent à découvert
igor-portail fin    # pour refermer plus tôt
```

Pendant ces deux minutes, **tous** les programmes du portable peuvent sortir hors du tunnel par ces ports, pas seulement le navigateur : fermez ce qui n'a pas à parler. Tout se referme seul, et le tunnel remonte.

## 8. Les appareils USB (USBGuard)

Avec `usbguard.enable = true;` dans `igor.portable`, un appareil USB branché **après le démarrage** ne fait rien tant qu'il n'est pas autorisé : une clé trouvée ou un câble piégé qui se fait passer pour un clavier reste inerte.

- **Ce qui est branché quand le portable démarre est accepté.** Vous ne pouvez donc pas vous enfermer dehors : en cas de doute, redémarrez avec votre clavier branché.
- **Les règles sont un fichier de ce portable**, `/var/lib/usbguard/rules.conf`. Elles décrivent vos appareils (marque, numéro de série) : elles ne vont dans aucun dépôt ni dans `igor.nix`. Au **premier démarrage**, ce fichier est écrit tout seul avec ce qui est branché à ce moment-là (y compris les appareils internes : lecteur d'empreinte, caméra, Bluetooth). **Débranchez donc avant la première construction tout ce que vous ne voulez pas accepter pour toujours.** Ensuite, ce fichier n'est plus jamais modifié sans vous.
- **Écran verrouillé, rien de nouveau n'est accepté** : rien n'est jamais accepté sans un geste de vous, et ce geste est impossible écran verrouillé. Seuls les appareils déjà nommés dans vos règles sont acceptés à tout moment (c'est ce qui permet de rebrancher votre clavier habituel).

Quand un appareil est bloqué, une notification le dit : « Appareil USB bloqué », son nom, et ce qu'il prétend être (un « stockage » qui se présente aussi comme « clavier ou souris » est suspect). La notification dit **tout** ce que l'appareil prétend être, « clavier ou souris » en premier quand il l'annonce (un clavier peut taper à votre place). **Autoriser cette fois** demande votre **mot de passe d'administrateur (ou le doigt)**, puis l'accepte jusqu'à ce qu'il soit débranché ; **Ignorer** le laisse bloqué. Ce bouton est un geste local : ni le site ni Igor ne peuvent autoriser un appareil, et ils n'apprennent rien de ce que vous branchez. « Autoriser cette fois » passe par `pkexec`, un programme du système qui agit en administrateur après votre mot de passe ; il n'est installé qu'avec cette option.

**Qui peut autoriser un appareil ?** Votre compte n'en a pas le droit par lui-même : il peut seulement voir la liste des appareils. Autoriser demande toujours la confirmation d'administrateur (le bouton, ou `sudo` dans un terminal). Un programme de votre session ne peut donc pas autoriser un appareil en silence ; il peut en revanche **lire la liste de vos appareils USB**, et **faire apparaître une demande de mot de passe** : ne confirmez que celle que vous venez de provoquer.

```sh
usbguard list-devices                  # tous les appareils, avec leur numéro ; « block » : bloqué
sudo usbguard allow-device 12          # autoriser le numéro 12 cette fois (jusqu'au débranchement)
sudo usbguard allow-device -p 12       # l'autoriser pour toujours (une règle est ajoutée au fichier)
sudo usbguard list-rules               # vos règles, numérotées
sudo usbguard remove-rule 7            # retirer la règle 7
```

Pour refaire les règles à partir de ce qui est branché maintenant (après avoir débranché le superflu) :

```sh
sudo sh -c 'umask 077; usbguard generate-policy > /var/lib/usbguard/rules.conf'
sudo systemctl restart usbguard
```

**Si un clavier externe est bloqué** : le clavier du portable marche toujours (`sudo usbguard allow-device` dans un terminal). Sans clavier utilisable : redémarrez avec le clavier branché, il sera accepté. Si rien n'y fait, revenez à la version précédente au démarrage (« Revenir en arrière »), ou écrivez `usbguard.enable = false;`.

Ce que cela ne fait pas : USBGuard ne reconnaît pas un appareil avec certitude (une marque et un numéro de série s'imitent) ; il ne protège pas de ce qui est branché avant le démarrage ; et il ne vaut que ce que vaut votre confirmation (voir « Qui peut autoriser un appareil ? »). `igor.portable.usbguard.autoriserALEcran = false;` retire l'annonce et le bouton, et le droit de voir la liste : seul `sudo usbguard` sert alors (le changement vaut dès la reconstruction).

## 9. Les cloisons : le navigateur isolé et la machine jetable

Deux outils pour séparer ce qui est sensible ou douteux du reste. Ce sont des gestes à vous : ni Igor ni le site ne les lancent. **Ce n'est pas Qubes** : lisez ce que chacun ne protège pas.

**Le liseré de couleur.** Le bureau entoure les fenêtres isolées : **vert** pour le navigateur isolé, **rouge** pour la machine jetable, **ambre** pour Whonix, **blanc** pour les machines que vous gardez (Boxes). Ce qui tourne dans la fenêtre ne peut ni l'enlever ni changer sa couleur. Deux limites : en plein écran il n'y a plus de liseré, et un programme malveillant de votre session pourrait imiter une fenêtre isolée ; le liseré vous aide à vous repérer, ce n'est pas une preuve.

**Le navigateur isolé** (`navigateurIsole.enable = true;`) : dans le lanceur, « Navigateur isolé », ou `igor-navigateur-banque`. Un navigateur à part, pour la banque ou les impôts : son propre profil (aucune extension, aucun mot de passe, aucun historique partagé avec le navigateur de tous les jours), enfermé dans une cloison d'où il ne voit ni votre dossier personnel, ni vos clés SSH et GPG, ni la configuration et la prise d'Igor. **Il garde ses sessions** d'une fois sur l'autre (vous restez connecté à votre banque si elle le permet) : son profil est sur le disque. **Il s'ouvre dans sa propre fenêtre, avec son propre écran** : un petit compositeur (« cage ») tourne entre lui et votre bureau, et le navigateur ne parle qu'à lui. Il ne peut donc ni taper à votre place dans une autre fenêtre, ni capturer votre écran, ni lire votre presse-papiers. **Ses réglages de sécurité sont verrouillés** : HTTPS seulement, aucune extension, pas de « continuer quand même » devant une alerte de certificat, ni caméra, ni micro, ni position ; ni une page ni un clic par mégarde dans les préférences ne les change (ils se lisent dans `about:policies`). Ses fichiers sont dans `~/.local/share/igor/navigateur-isole/` : `profil/`, et `Téléchargements/`, le seul endroit où il peut déposer un fichier (et le seul où vous pouvez lui en donner un). Votre navigateur ordinaire ne change pas.

- Il protège : vos fichiers et vos clés d'une page ou d'une extension malveillante dans ce navigateur ; votre session bancaire de ce qui traîne dans le navigateur de tous les jours.
- Il protège aussi, même si le navigateur lui-même est pris par une page : votre écran, votre clavier et votre presse-papiers (il n'a que sa fenêtre), votre micro et votre caméra (il n'en a pas), et les logiciels X11 (il ne voit pas XWayland).
- Il ne protège pas : du reste du portable (un programme malveillant dans votre session lit son dossier comme vous, ses sessions ouvertes comprises) ; d'une faille du noyau, de la carte graphique ou de « cage » ; de ce qui écoute sur le portable lui-même (il a le même réseau que le reste, par le tunnel). Si un dossier de son profil a été remplacé par un lien, il refuse de démarrer et le dit.
- Les raccourcis du bureau (Super + …) restent ceux du bureau.
- Il a le clavier du bureau (`igor.bureau.clavier`) et dessine à l'échelle de l'écran où il s'ouvre. Déplacé sur un écran d'une autre échelle, il peut redevenir flou : rouvrez-le.

Deux ouvertures, chacune derrière une option (l'exemple les allume ; `false` les referme) :

- **Le son** (`navigateurIsole.son = true;`) : **en sortie seulement**. Le navigateur n'a toujours ni micro ni caméra, et ne reçoit pas le système de son du portable : il joue dans un tuyau à sens unique, qu'un petit lecteur du bureau lit. *Ce que cela rouvre* : un navigateur pris par une page peut faire du bruit (au volume du portable), et ce qu'il joue est lu par un programme de votre session (des échantillons bruts : il n'y a rien à décoder). Rien ne revient par ce tuyau. Un léger retard du son est possible (non mesuré).
- **Le copier-coller** (`navigateurIsole.pressePapiers = true;`) : **un geste, un sens à la fois, du texte seulement**. Rien n'est synchronisé. **Super + Maj + C** le fait au clavier : vers le navigateur isolé, ou depuis lui s'il est la fenêtre active (celle sous la souris). La notification dit le sens. Dans le lanceur : « Coller dans le navigateur isolé » (ou `igor-navigateur-presse-papiers vers`) copie une fois le texte du presse-papiers du bureau dans celui du navigateur ; « Copier depuis le navigateur isolé » (`… depuis`) fait l'inverse. 64 Kio au plus, ni image ni fichier, caractères de commande retirés. *Ce que cela rouvre* : ce que vous envoyez « vers » devient lisible du navigateur (n'y envoyez que ce que vous allez coller) ; ce que vous prenez « depuis » a été choisi par le navigateur, donc peut-être par une page : **relisez-le avant de le coller dans un terminal**. Il n'entre **pas** dans l'historique du presse-papiers du bureau (voir plus bas) : un IBAN ou un code copié de la banque ne reste pas sur le disque. Dans sa fenêtre, le geste peut faire clignoter l'écran un instant (non vu à l'écran ici).
- Non essayé sur un vrai bureau Hyprland (fenêtre, taille, clavier, son entendu) : essayé ici dans un bureau sans écran. S'il ne s'ouvre pas, lancez `igor-navigateur-banque` dans un terminal pour lire l'erreur.

**La machine jetable** (`machineJetable.enable = true;`) : `igor-jetable facture.pdf`, ou « Ouvrir dans une machine jetable » sur un fichier. Une petite machine virtuelle s'ouvre dans une fenêtre, avec **une copie** du fichier, en lecture seule ; à la fermeture, tout ce qui s'y est passé est perdu. Pas de réseau, pas de disque, aucun accès à votre dossier personnel, et rien n'en revient vers le portable (ni fichier, ni presse-papiers, ni son). `igor-jetable` seul ouvre une machine vide.

- **La machine est elle-même enfermée.** Le programme qui la fait tourner (QEMU, et ses petits serveurs de fichiers) ne tourne jamais en administrateur, et vit dans un bac comme celui du navigateur isolé : il ne voit ni votre dossier personnel, ni vos clés, ni la configuration et la prise d'Igor, ni l'écran du bureau (elle a son propre compositeur, comme le navigateur isolé) ; seulement les logiciels du portable (en lecture seule), la copie du fichier (en lecture seule) et un dossier de travail jetable. QEMU a en plus son propre filtre (`-sandbox`), et le moins d'appareils virtuels possible : ni port série, ni son, ni disque, ni partage en écriture, aucun appareil USB du portable (il reste un contrôleur USB virtuel pour le pointeur de la souris), pas de carte réseau tant que vous ne la demandez pas.
- Elle protège : le portable d'un fichier piégé (un PDF, une image, une archive) : ce qu'il déclenche reste dans la machine, sans réseau pour appeler dehors, et disparaît.
- Elle ne protège pas : d'une faille de la machine virtuelle (QEMU, KVM) **suivie** d'une sortie du bac (une faille du noyau, par exemple) : c'est rare, mais ce n'est pas impossible. Elle lit les logiciels du portable (le dossier `/nix/store`) : elle sait donc ce qui est installé.

**Ouvrir un lien douteux** : `igor-jetable --lien https://exemple.example/page`, ou dans le lanceur « Ouvrir un lien dans une machine jetable » (copiez d'abord le lien : il est pris dans le presse-papiers). La machine s'ouvre avec **Mullvad Browser** sur cette adresse (le navigateur du projet Tor, sans Tor : tous ses utilisateurs se ressemblent), **avec le réseau le temps de la visite** ; fermez le navigateur : la machine s'éteint et tout est perdu. `igor-jetable --reseau` ouvre ce même navigateur, sans lien.

- **L'adresse est vérifiée** avant tout : `http://` ou `https://` seulement, un nom de machine ordinaire, 2 048 caractères au plus, sans espace ni guillemet. Elle est écrite dans un fichier que la machine ne peut que lire, et revérifiée dedans ; elle n'est jamais donnée à un interpréteur de commandes.
- **Le réseau de la machine ne va que vers l'extérieur.** Elle ne peut joindre ni le portable, ni le réseau de la maison, ni les adresses du tunnel. *Ce qui est refusé, précisément* : les plages privées et réservées (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16`, `127.0.0.0/8`, `0.0.0.0/8`, `192.0.0.0/24`, `198.18.0.0/15`, la diffusion et le multicast) et **toute l'IPv6**. *Comment* : la machine vit dans un réseau à part, dont le pare-feu est chargé avant elle et hors de sa portée ; ses connexions sortent ensuite comme celles d'un programme ordinaire, donc par le coupe-circuit. *Comment c'est vérifié* : ces règles sont chargées dans un vrai noyau, chaque plage y est refusée et des adresses publiques y sortent ; depuis le bac, un service qui écoute sur le portable est injoignable (`bureau/nixos/essai-cloisons.sh`). Ce n'est pas vérifié depuis l'intérieur d'une vraie machine, ni pour l'IPv6 (le banc n'en a pas).
- Ce qui reste : les noms sont résolus par le DNS de la maison (la machine peut donc *demander* un nom interne ; son adresse, elle, est refusée) ; un service de la maison publié sur une adresse **publique** reste joignable, comme de partout. Si votre maison a des adresses publiques en interne, ajoutez-les : `machineJetable.plagesInterdites = [ "203.0.113.0/24" ];`.
- **Le site visité voit l'adresse de la maison.** Le trafic de la machine sort par le portable, donc par le tunnel de la maison quand il est monté : pour le site, la visite vient de chez vous (et votre routeur la voit passer). Il n'y a pas de moyen simple de l'éviter sans affaiblir le coupe-circuit : faire sortir la machine hors du tunnel serait justement la fuite qu'il empêche, et cela n'est pas proposé. La seule voie qui ne l'affaiblit pas serait un anonymiseur *dans* la machine (son trafic passe toujours par le tunnel, puis par lui) : ce n'est ni installé ni essayé ici.
- Un navigateur dans 2 Go de mémoire, sans disque : assez pour une page ordinaire. Pour un site lourd : `machineJetable.memoire = 4096;`.
- Rien de cela n'a tourné sur un vrai portable : si la machine ne s'ouvre pas, lancez la commande dans un terminal pour lire l'erreur.

**Ce que les deux cloisons peuvent lire malgré tout** : le dossier `/nix/store`, lisible de tous. Il ne contient aucun fichier personnel ni aucune clé, mais il contient la configuration du portable, donc ce que vous avez écrit dans `igor.nix` : le nom de votre compte, le nom de vos Wi-Fi de la maison, la pièce. N'écrivez jamais un secret dans un fichier `.nix`.

**Le presse-papiers garde un historique sur le disque** (`~/.cache/cliphist`) : un mot de passe copié y reste, lisible de tout programme de votre session. `cliphist wipe` le vide. (Ce que vous copiez dans le navigateur isolé n'y va pas : il a son propre presse-papiers. Ce que vous en ramenez par « Copier depuis le navigateur isolé » non plus : ce texte est marqué « sensible », et l'historique ne le garde pas. Essayé avec les vrais outils, dans un bureau sans écran ; un autre gestionnaire de presse-papiers que celui d'Igor peut ne pas respecter cette marque.)

**Le service d'Igor ne voit pas les prises des cloisons.** L'écran et le clavier du navigateur isolé et de la machine jetable vivent dans un dossier de la session (`igor-cloisons`) que le service d'Igor ne voit pas, pas plus que les prises des machines Whonix. Il ne peut donc pas les ouvrir, ni par erreur ni directement s'il était détourné. Ce n'est pas une garantie absolue : voir « Le service d'Igor n'est pas une prison », plus bas.

**Whonix : un navigateur Tor jetable** (`whonix.enable = true;`, puis `igor-jetable-tor`). C'est un outil à part, avec son propre guide, **[WHONIX.md](WHONIX.md)** : les images sont à télécharger et à vérifier vous-même. À savoir avant de l'ouvrir : **une seule Workstation jetable à la fois** ; **on n'y ouvre pas un lien directement** (pas de `--lien` : on le tape dans le Tor Browser) ; **le presse-papiers est fermé** entre le bureau et les machines Whonix, sauf option ; Tor passe par-dessus le tunnel de la maison, jamais à découvert.

**Le disque chiffré au démarrage** (clé FIDO2, déverrouillage à la maison) : un guide à part, **[DEMARRAGE.md](DEMARRAGE.md)**. Installez d'abord avec le mot de passe du disque seul ; la clé vient ensuite, la voie « maison » en dernier, et seulement avec le démarrage sécurisé.

### Les cloisons se tiennent à jour seules

Chaque jour, sans rien demander, le portable renouvelle **ce qui tourne dans la machine jetable** (son système, son navigateur, QEMU) et **dans le navigateur isolé**. Un navigateur en retard est la vraie porte d'entrée : il n'attend donc pas votre accord. Les murs des cloisons (ce qui les ouvre, les enferme et filtre leur réseau) restent ceux du système et attendent votre accord, comme le reste du portable (« La mise à jour assistée »).

- **Quand** : sur secteur. Une question au dépôt de NixOS toutes les trois heures ; un téléchargement (parfois plus d'un gigaoctet) seulement s'il y a une nouvelle version, s'il reste 15 Gio de libre, et jamais pendant « igor-tunnel pause ». Une fenêtre déjà ouverte garde sa version : fermez-la et rouvrez-la.
- **Ce qui protège** : un compte à part, sans droits d'administrateur, qui ne touche ni au système ni à `/etc/nixos` ; Nix vérifie la signature ou l'empreinte de tout ce qu'il télécharge ; jamais une version plus vieille ; si la nouvelle version ne se construit pas, l'ancienne reste, et l'autre cloison avance quand même.
- **Si cela n'a pas marché depuis une semaine**, une notification le dit à l'ouverture d'une de ces deux fenêtres, avec la cause.
- **La place** : chaque semaine, Nix efface les versions que plus rien n'utilise (`nix.gc.automatic`). Les versions du système gardées pour revenir en arrière ne sont pas touchées.
- **À savoir** : une version nouvelle arrive quand NixOS la publie, souvent quelques jours après l'éditeur. Tenir à jour réduit le risque, cela ne l'annule pas : c'est pour le reste du risque que la machine jetable est enfermée et effacée.
- **Ce qui ne se met PAS à jour seul** : **Whonix** (voir [WHONIX.md](WHONIX.md)) et **les machines que vous gardez** (Boxes) : c'est au système installé dedans de le faire. Activez-y ses mises à jour automatiques ; un vieux système oublié n'a rien à faire sur Internet.
- Pour voir : `systemctl status igor-cloisons-maj` ; pour le faire tout de suite : `sudo systemctl start igor-cloisons-maj`. Pour l'éteindre : `igor.portable.cloisons.majAutomatique = false;`.

- La première construction de la machine jetable télécharge environ 1,2 Go. Elle prend 2 Go de mémoire (`igor.portable.machineJetable.memoire`). Pour lire d'autres formats : `igor.portable.machineJetable.paquets = pkgs: [ pkgs.libreoffice ];`.

**Les machines d'un geste** : **Super + O** ouvre le panneau « Machines virtuelles ». Chaque carte montre ce que la machine atteint (Internet, la maison, vos fichiers ; barré : hors d'atteinte), si ses données sont conservées, et si elle est ouverte. En haut à droite, l'état de la mise à jour automatique de la machine jetable et du navigateur isolé. « machine », « vm », « tor », « banque » marchent aussi dans le lanceur. Dans **Fichiers**, clic droit sur un fichier : « Ouvrir dans une machine jetable ». Dans **Firefox**, clic droit sur un lien : « Ouvrir le lien dans une machine jetable » (le Firefox du portable, pas une version Flatpak). Si une machine refuse de s'ouvrir, une notification dit pourquoi.

**Les machines que l'on garde** (`machines.enable = true;`, ou `sudo igor-suite vm`) : dans Super + O, « Ouvrir Boxes » mène à GNOME Boxes, dont le bouton **+** télécharge un système de sa liste (Debian, Fedora, Ubuntu…) ; « Installer une image ISO » lui donne l'image que vous choisissez (Windows compris). Une fois créée, elle apparaît par son nom dans Super + O.

- *Pour la banque*, le plus simple reste le **navigateur isolé**. Si vous préférez une vraie machine : **Debian** (stable, bureau GNOME), avec Firefox et rien d'autre, tenue à jour, et jamais utilisée pour le reste.
- *Ce qu'elle protège* : votre portable de ce qui se passe dedans, et elle de vos autres navigateurs. *Ce qu'elle ne protège pas* : un programme malveillant déjà dans votre session peut lire son disque (`~/.local/share/gnome-boxes`), voire la piloter.
- **Elle n'est pas enfermée comme la machine jetable** : elle joint Internet par le tunnel, mais aussi la maison et les services du portable lui-même. N'y ouvrez pas ce qui est douteux : c'est le rôle de la machine jetable.
- Le presse-papiers est partagé avec le bureau quand le système invité a l'agent SPICE (Debian et Fedora l'installent souvent d'eux-mêmes) : Boxes n'a pas de cloison là-dessus.
- *Essayé ici* : création, démarrage UEFI et ouverture directe d'une machine vide, sans accélération. *Pas essayé* : l'installation d'un vrai système, Windows, l'accélération du portable.

## Revenir en arrière

NixOS garde les versions d'avant : les **10 dernières** sont proposées au démarrage (`versionsGardees` dans `igor.nix` ; c'est la limite du menu de démarrage, les plus anciennes restent sur le disque jusqu'à un ménage, `sudo nix-collect-garbage -d`). Rien de ce qui suit n'efface vos fichiers.

### Revenir à la version précédente, au démarrage

C'est la sortie de secours pour tout ce qui empêche d'utiliser le portable (écran noir, bureau qui ne s'ouvre pas, clavier mal réglé).

1. Redémarrez le portable (au besoin, tenez le bouton d'allumage dix secondes, puis rallumez).
2. Dès l'allumage, **tapotez la touche Espace** jusqu'à voir un menu : une liste de lignes « NixOS … Generation N », la plus récente en haut.
3. Avec les flèches, choisissez **la ligne juste en dessous** (la version d'avant), puis Entrée. Le portable démarre comme avant votre dernier changement.
4. Ce choix ne vaut que pour ce démarrage. Pour le garder, une fois la session ouverte :

   ```sh
   sudo nixos-rebuild switch --rollback
   ```

5. Corrigez ensuite `igor.nix` tranquillement, puis reconstruisez (étape 4).

Le volet d'Igor (« Cette machine ») et `igor etat` disent quelle version est en service et combien sont gardées. Pour voir la liste : `nixos-rebuild list-generations`.

### La sortie de secours du coupe-circuit

Le coupe-circuit ne laisse rien sortir hors du tunnel. Si le fichier WireGuard est faux ou absent, **il n'y a donc plus de réseau du tout** : c'est voulu, mais il faut savoir en sortir. Du moins fort au plus fort :

1. **Corriger le tunnel** : `sudo nano /etc/igor/maison.conf`, puis `igor-tunnel relance` (il redémarre, coupe-circuit fermé). Vérifiez : `sudo wg show` doit montrer une « latest handshake » récente.
2. **Un Wi-Fi à page d'accueil** (hôtel, train) : `igor-portail` ouvre le web deux minutes (voir étape 7).
3. **La maison est en panne pour un moment** (le tunnel ne monte plus, donc plus d'Internet) : mettez le coupe-circuit en pause, par le rond « Tunnel » des réglages rapides (il demande de confirmer, puis le mot de passe ou le doigt ; un nouvel appui reprend le tunnel), ou dans un terminal :

   ```sh
   igor-tunnel pause      # le tunnel descend, tout sort à découvert ; la fenêtre du système demande votre mot de passe
   igor-tunnel etat       # où l'on en est
   igor-tunnel reprise    # referme le coupe-circuit, puis relance le tunnel
   ```

   - Pendant la pause, **tout le portable sort à découvert**, sans la maison : le réseau où vous êtes voit votre trafic, les sites voient son adresse. **Le navigateur isolé et la machine jetable sortent eux aussi à découvert.** Ce que le portable *route* (un partage de connexion) reste refusé.
   - **Whonix, lui, ne sort pas du tout pendant une pause** : sa passerelle ne sort que par le tunnel, qui est descendu. C'est voulu (jamais de Tor à découvert) ; `igor-whonix etat` le dit. Le navigateur Tor jetable ne charge donc rien tant que la pause dure.
   - Une **pastille rouge « Hors tunnel »** reste dans la barre tant que la pause dure, et une notification le dit à l'entrée. Un appui sur la pastille propose « Reprendre le tunnel ? », un second le demande (avec la même fenêtre du système).
   - La pause dure jusqu'à `igor-tunnel reprise` ou jusqu'au **prochain redémarrage** : rien n'est écrit sur le disque, et au démarrage le coupe-circuit est toujours fermé. Il n'y a pas de durée maximale.
   - **Ni la mise en veille ni une mise à jour du système n'y mettent fin.** Un portable endormi en pause se réveille donc à découvert, y compris sur un autre réseau : regardez la barre (« Tunnel désactivé », en rouge) et reprenez le tunnel avant d'utiliser un Wi-Fi que vous ne connaissez pas.
   - `reprise` referme d'abord, puis relance le tunnel. Si le tunnel ne monte pas, le coupe-circuit **reste fermé** (plus de réseau) et la commande le dit ; `igor-tunnel pause` permet de ressortir.
   - **Qui peut la lancer** : vous, par la fenêtre d'administrateur du système, exactement comme `igor-portail` : votre mot de passe, ou le doigt si l'empreinte est activée (voir l'étape 6 : lisez la fenêtre avant de poser le doigt ; `igor.portable.empreinte = false;` revient au mot de passe seul). **Ni Igor ni le site ne peuvent la lancer** : le service d'Igor ne fait que lire si elle est en cours, pour la pastille. Un programme de votre session peut faire apparaître cette fenêtre : ne confirmez que la demande que vous venez de faire.
4. **Lever le coupe-circuit jusqu'au prochain redémarrage**, si `igor-tunnel` ne répond pas :

   ```sh
   sudo nft delete table inet igor_coupe_circuit
   ```

   Le réseau sort alors **à découvert**, sans le tunnel, et sans pastille dans la barre. Au redémarrage suivant (ou à la prochaine reconstruction), le coupe-circuit revient.
5. **S'en passer durablement** : dans `/etc/nixos/igor.nix`, écrivez `coupeCircuit = false;` dans `igor.tunnel`, puis reconstruisez (`sudo nixos-rebuild switch --flake /etc/nixos#portable`). Si la reconstruction réclame le réseau, faites d'abord le point 3.
6. **Si rien de cela ne marche** : revenez à la version précédente au démarrage (ci-dessus).

### Ce que le coupe-circuit laisse passer, exactement

- Les paquets de WireGuard, reconnus par leur marque **et** par leur destination : ils ne sortent que vers le point d'accès du tunnel de la maison (adresse et port), relevé sur le tunnel à chaque montée. Sans cela, n'importe quel autre tunnel WireGuard créé dans NetworkManager avec la même marque sortirait à découvert. Votre compte reste dans le groupe `networkmanager` (pour choisir un Wi-Fi) : l'en retirer ne fermerait pas ce trou, puisqu'une session ouverte peut créer ses propres connexions sans lui ; c'est donc la règle du pare-feu qui a été resserrée. Si l'adresse de la maison change pendant que le tunnel est monté, relancez-le (`sudo systemctl restart wg-quick-maison`, ou `sudo igor-point-acces`). `igor.tunnel.pointAccesEpingle = false;` revient à la marque seule.
- Rien de ce que le portable **route** ne sort hors du tunnel : un partage de connexion, une machine virtuelle ou un conteneur dont le trafic est routé par le portable ne sort que par le tunnel, sinon pas du tout. **Cela ne vaut pas pour une machine reliée « en pont »** à la carte du réseau local (son trafic ne passe pas devant ces règles et sortirait à découvert ; essayé) : rien dans Igor ne crée un tel pont, et en créer un demande les droits d'administrateur. Ne le faites pas sur ce portable. Les conteneurs sans privilège (podman, distrobox) et la machine jetable sortent par un relais qui est un programme ordinaire du portable : ils suivent donc la même règle que lui.
- Pendant `igor-tunnel pause` (voir plus haut), ce qui part du portable sort à découvert, jusqu'à la reprise ; ce qu'il route reste refusé, et Whonix ne sort pas du tout.
- Avec Whonix, une ligne de plus : ce qui entre et sort par le pont interne de Whonix, entre ses adresses internes (cela ne quitte pas le portable). Elle ne sert que si le module `br_netfilter` du noyau est chargé (Docker le charge).
- NetworkManager ne démarre qu'une fois le coupe-circuit chargé : si le pare-feu ne se charge pas, il n'y a pas de réseau plutôt qu'un réseau à découvert.

### Le service d'Igor n'est pas une prison

Le service d'Igor tourne sous votre compte, avec quelques barrières : il ne voit de votre dossier personnel que `~/.config/igor`, le système lui est en lecture seule, et les prises des cloisons (navigateur isolé, machine jetable, machines Whonix) lui sont cachées. **Ce n'est pas un confinement** : c'est un service de votre session, il parle à votre bureau, et une faille dans ce service reste une faille dans votre session.

**Igor peut-il être détourné en logiciel espion ?** Le code d'Igor ne regarde ni votre écran ni vos fenêtres, et le site ne peut lui demander que trois choses (verrouiller, concentration, notification). Mais si le service lui-même était pris (une faille, une mise à jour piégée), il resterait un programme de votre session : il garde la prise de Hyprland (par laquelle un programme peut voir l'écran et taper) et le bus de la session (par lequel il peut faire lancer un autre programme, hors de ses barrières). Les barrières ferment les chemins directs et limitent les erreurs ; elles ne font pas d'Igor un programme auquel on pourrait ne pas faire confiance. C'est pour cela que le navigateur isolé, la machine jetable et Whonix ne lui confient rien, et que les mises à jour d'Igor passent par vous. Pour voir ce que systemd en dit sur votre machine :

```sh
systemd-analyze --user security igor-bureau
```

### Le verrouillage avant la veille

Le portable attend que l'écran soit verrouillé avant de s'endormir, dix secondes au plus : si le verrouillage ne répond pas dans ce délai, la veille a lieu quand même (c'est un délai, pas une garantie). Un verrouillage demandé depuis le site n'est dit réussi que si l'écran s'est vraiment verrouillé ; sinon une notification le dit sur le portable, et le site continue de voir la session ouverte.

### Les autres pannes

- **La barre n'apparaît pas** : `igor-surcouche` dans un terminal la relance et dit ce qui ne va pas. Les touches de son et de luminosité marchent sans elle. Pour s'en passer : `igor.bureau.surcouche = null;` dans `igor.nix` (un lanceur et des notifications de secours prennent la place).
- **Un terminal sans bureau** : Ctrl + Alt + F2, connectez-vous ; Ctrl + Alt + F1 pour revenir.
- **Le service d'Igor ne démarre pas** : `journalctl --user -u igor-bureau -e`. Si c'est l'enfermement qui gêne, `igor.bureau.durcissement = false;` le temps de comprendre. Le bureau, le verrouillage et le tunnel n'en dépendent pas.
- **L'empreinte bloque** : le mot de passe marche toujours ; `igor.portable.empreinte = false;` la coupe.
- **Un appareil USB ne marche pas** : il est sans doute bloqué, voir l'étape 8.
- **Le tunnel ne remonte pas après un changement d'adresse de la maison** : le coupe-circuit ne laisse sortir WireGuard que vers l'adresse relevée à la montée du tunnel. `sudo systemctl restart wg-quick-maison` la relève à nouveau.

## À vérifier sur le portable, dans l'ordre

1. L'accueil s'affiche, le mot de passe ouvre Hyprland. S'il existe un fichier `igor-hyprland-erreurs.txt` dans `$XDG_RUNTIME_DIR`, un réglage a été refusé : notez-le.
2. Super + L verrouille ; le mot de passe déverrouille ; le capot fermé verrouille puis met en veille.
3. `sudo true` dans un terminal : le **mot de passe** est demandé (jamais le doigt) ; une application qui demande les droits d'administrateur fait apparaître la fenêtre de l'agent (mot de passe ou doigt).
4. Les touches du haut : son et luminosité (un indicateur doit apparaître en bas de l'écran, et le réglage doit vraiment changer), lecture, capture (F11), touche du Framework (F12). Tenez une touche de son appuyée : le réglage doit suivre sans retard gênant. Appuyez sur F12, parlez, appuyez encore : le témoin « Écoute en cours » doit rester entre les deux, la phrase comprise s'afficher, et Igor répondre par écrit et à voix haute. Tenue, F12 (ou Super + I) envoie au relâchement. Écran verrouillé, F12 ne doit rien faire.
5. La surcouche : la barre, le volet (Super + V), les réglages rapides (Super + R), le lanceur (Super seul : il doit trouver une application, un appareil de la maison, un fichier), les tuiles de la pièce dans le volet, une notification (`notify-send Essai`). Le verre des panneaux et des notifications ; la barre, elle, n'a ni fond ni flou. Les animations en passant d'une fenêtre à l'autre et d'un bureau à l'autre. La tuile « Lumière de nuit » doit réchauffer l'écran, puis le rendre normal.
6. Les bureaux 1 à 9 (Super + les touches du haut, sans Maj), Super + ? (sinon Super + F1), trois doigts. Super + Maj + F : la fenêtre sort de la grille et y revient ; flottante, elle se déplace (Super + clic gauche), se redimensionne (Super + clic droit, ou en tirant son bord sans touche) et garde son arrondi et son ombre. Aucune fenêtre n'a de contour ni n'est transparente ; celles qui n'ont pas la main sont un peu plus sombres, sauf une vidéo incrustée et les lecteurs de vidéo ou d'images. Sans contour, le bord se tire toujours : le pointeur doit changer de forme dans l'espace entre deux fenêtres. La pile de la barre suit la batterie ; le mot « IGOR » du volet est écrit comme au mur.
7. Le tunnel : au démarrage, sans rien lancer, le cadenas de la barre passe au vert (« Maison ») et la notification « Tunnel connecté » apparaît ; `cat /run/igor-tunnel-etat/etat` dit `etat=monte`. `sudo wg show` (une poignée de main récente), et `sudo nft list set inet igor_coupe_circuit acces4` (ou `acces6`) doit montrer l'adresse et le port de la maison. Coupez le tunnel (`sudo systemctl stop wg-quick-maison`) : plus rien ne doit sortir (`curl -m 5 https://example.org` échoue). Pendant la coupure, le cadenas doit passer à l'ambre (« Connexion… ») en quelques minutes au plus, puis la notification « Tunnel déconnecté » arriver une seule fois, avec ses deux boutons. « Réessayer » doit ouvrir la fenêtre du mot de passe, puis relancer le tunnel ; la notification se retire et « connecté » arrive. (Si le bouton ne fait rien : `journalctl --user -u igor-tunnel-avis -e`.) Changez de Wi-Fi, mettez en veille et réveillez : le tunnel doit remonter seul.
8. `igor-portail` sur un Wi-Fi à page d'accueil.
9. `systemctl --user status igor-bureau`, `igor etat`, puis les points de « À vérifier sur la machine » du `README.md`.
10. L'empreinte, puis la mise en veille et le réveil (plusieurs fois) : au réveil, l'écran doit être **déjà** verrouillé, sans qu'on voie le bureau. Écran verrouillé, la touche du micro ne doit rien faire.
11. La conversation générale : dites quelque chose à Igor au mur, puis demandez-lui dans le volet ce que vous venez de dire ; il doit s'en souvenir, et aucun fil ne doit apparaître. Les fils : dans le volet, « Conversations », puis « Nouvelle conversation » ; écrivez, retrouvez le fil sur le téléphone ; continuez-le depuis le téléphone, rouvrez-le dans le volet (« Conversations »). « Arrêter » pendant une longue réponse. Le lanceur doit trouver un fil par un mot de son titre.
12. USBGuard : `sudo usbguard list-rules` montre vos appareils ; branchez une clé inconnue : la notification apparaît, la clé ne se monte pas ; « Autoriser cette fois » la rend utilisable. **Mettez en veille et réveillez** : l'empreinte, la caméra, le Bluetooth et le clavier doivent toujours marcher (sinon : `usbguard list-devices`, et l'étape 8). Verrouillez, branchez la clé : elle reste bloquée.
13. Le navigateur isolé : `igor-navigateur-banque` ouvre un navigateur neuf ; dans sa fenêtre « Ouvrir un fichier », votre dossier personnel ne doit pas apparaître ; un téléchargement arrive dans `~/.local/share/igor/navigateur-isole/Téléchargements`. Fermez-le, rouvrez-le : une session ouverte sur un site doit l'être encore. Jouez une vidéo : le son doit sortir (et le site ne doit trouver ni micro ni caméra). Copiez un mot sur le bureau, « Coller dans le navigateur isolé », collez-le dans une page ; puis l'inverse.
    Dans le navigateur isolé, `about:policies` doit lister les réglages verrouillés, sans erreur ; après « Copier depuis le navigateur isolé », `cliphist list` ne doit pas montrer le texte. Navigateur isolé ouvert : `ls $XDG_RUNTIME_DIR/igor-cloisons` montre son dossier, et `systemctl --user status igor-bureau` est toujours « active » (s'il ne démarre plus : `journalctl --user -u igor-bureau -e`, et `igor.bureau.durcissement = false;` le temps de comprendre).
14. La machine jetable : `igor-jetable un-fichier.pdf` ouvre la machine avec le fichier ; dedans, pas de réseau ; refermez, rouvrez : rien n'est resté. `igor-jetable --lien https://example.org` ouvre la page dans Mullvad Browser, **nette** (agrandissez la fenêtre : elle le reste) ; fermer le navigateur éteint la machine ; dans la machine, l'adresse de votre routeur et celle du site d'Igor ne doivent **pas** répondre.
15. La pause du tunnel : `igor-tunnel pause` demande le mot de passe, la pastille rouge « Hors tunnel » apparaît, `curl -m 5 https://example.org` répond sans le tunnel ; `igor-tunnel reprise` referme (la pastille s'en va). Refaites une pause, redémarrez : au retour, pas de pastille, et rien ne sort hors du tunnel. Refaites une pause, **mettez en veille et réveillez** : la pastille doit être toujours là, et le tunnel toujours coupé (jamais essayé).
16. L'habillage : le terminal, Nautilus et Firefox (après son second lancement) portent les couleurs d'Igor ; le navigateur isolé aussi. Dans les réglages de Firefox, plus de violet : l'ambre partout.
17. Whonix, si vous l'activez : les essais sont dans [WHONIX.md](WHONIX.md).
18. La mise à jour assistée : `igor-maj --verifier` répond « À jour » ou nomme ce qui a avancé ; `systemctl status igor-maj-verification.timer` est actif, et `cat /var/lib/igor-maj/etat.json` montre le dernier relevé (après `sudo systemctl start igor-maj-verification`). Dans le volet, la ligne des mises à jour dit la même chose ; « Vérifier » refait le relevé, « Installer » ouvre un terminal. `sudo -H env | grep -E '^(HOME|GIT_)'` doit montrer le dossier de root et aucune variable `GIT_` ; `systemd-analyze security igor-maj-verification`. Répondez « n » une première fois : `/etc/nixos/flake.lock` ne doit pas avoir changé. Puis faites une vraie mise à jour, et comparez la fin (« Version N en service ») au volet. Puis les cloisons : `sudo systemctl start igor-cloisons-maj`, `journalctl -u igor-cloisons-maj` finit par « cloisons à jour », et `ls -l /var/lib/igor-cloisons` montre deux liens.

## Une autre machine qu'un Framework 13 (AMD 7040)

Dans `flake.nix`, décommentez `materiel = null;` (ou donnez le nom d'un autre modèle de `nixos-hardware`). `igor.portable.limiteCharge` ne vaut que pour un Framework.

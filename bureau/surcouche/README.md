# La surcouche du bureau d'Igor

La barre, le volet d'Igor, les réglages rapides, le lanceur, les notifications et la page des touches, écrits en QML pour [Quickshell](https://quickshell.org) (essayé avec la 0.3.2), sur Hyprland.

Elle **habille, elle ne protège rien** : l'écran de verrouillage reste celui du système (hyprlock, appelé par logind), et le mot de passe d'administrateur ne passe jamais par elle : l'encart qui le demande (`autorisation.qml`, plus bas) est un programme à part, et c'est le système (polkit, PAM, le lecteur d'empreintes) qui vérifie. Elle **n'exécute jamais un texte** venu d'Igor, d'une notification ou du réseau : tout ce qu'elle lance est une liste d'arguments fixe, et tout texte reçu est affiché en texte brut. **Sans le service d'Igor** (ni fichier d'état ni prise), tout le reste marche et les parties d'Igor s'effacent.

## Rangement

| Fichier ou dossier | Rôle |
|---|---|
| `shell.qml` | l'entrée : une barre et un calque de panneaux par écran, l'indicateur et les notifications sur le premier |
| `Theme.qml` | les jetons (couleurs, polices, mesures) et **la** durée des animations |
| `Commandes.qml` | les gestes reçus de l'extérieur (`quickshell ipc call igor <geste>`) |
| `composants/` | la matière (`Matiere`, peinte sans nuanceur), pictogrammes, pastille, tuile, glissière, interrupteur, bouton, ligne, carte, segments, champ, panneau |
| `services/` | des objets simples derrière lesquels se cachent les sources : `Igor` (fichier d'état et prise), `Fils` (les fils de discussion : le courant, la réponse qui arrive, la liste), `Usb` (appareil USB bloqué, règles pures dans `usb.js`), `Maison` (tuiles de la pièce, recherche, actions), `Fichiers` (recherche locale), `Voix` (le micro, sur un geste), `Audio`, `Energie`, `Reseau`, `Ecran`, `Session`, `Lecteur`, `Notifs`, `Applis`, `Systeme`, `Horloge`, `Journee` (le panneau de l'heure), `Bureau` (quel panneau est ouvert), `Demo` |
| `services/reel/` | les vraies sources (services natifs de Quickshell, commandes) : chargées seulement hors démonstration |
| `barre/` | la barre ; `EspacesHyprland.qml` est **le seul fichier qui parle à Hyprland** |
| `panneaux/` | le calque et ses panneaux (volet, réglages rapides, lanceur, touches), les notifications, l'indicateur |
| `banc/` | le banc d'essai et ses captures |

## Lancer

```sh
quickshell -p /chemin/vers/bureau/surcouche        # ou QS_CONFIG_PATH=… quickshell (c'est ce que fait « igor-surcouche »)
quickshell -p … ipc call igor volet                # les gestes : parler, volet, lanceur, concentration, telephone,
                                                   # reglages, aide, ecran, heure, fermer ; sonPlus, sonMoins, muet,
                                                   # lumierePlus, lumiereMoins (ceux-ci montrent l'indicateur) ;
                                                   # microAppui, microRelache (F12) ; voixDebut, voixFin (Super + I)
```

| Variable | Effet |
|---|---|
| `IGOR_DEMO=1` | mode démonstration : toutes les sources sont remplacées par les données fictives du croquis |
| `IGOR_OUVRIR=volet\|conversation\|volet-fil\|volet-fils\|lanceur-accueil\|lanceur-applis\|lanceur-maison\|machines\|lanceur-reglages\|lanceur-fichiers\|lanceur-conversations\|rapide\|indicateur\|lanceur\|notifs\|aide\|voix\|reglage\|volet-maj\|volet-maj-pause\|volet-parle\|notif-maj\|musique` | en démonstration seulement : ce qui est ouvert au lancement |
| `IGOR_SANS_ANIMATION=1` | aucune animation |

Les calques s'appellent `igor-barre`, `igor-panneaux`, `igor-notifications`, `igor-indicateur`, `igor-autorisation` : le module NixOS demande à Hyprland son flou pour chacun, par son nom (`nixos/hyprland.nix`). Un nouveau calque doit y être ajouté.

Polices attendues : **Barlow** et **Rubik**. Outils appelés, tous par liste d'arguments fixe ; chacun peut manquer, sa partie s'efface : `brightnessctl` (luminosité de l'écran et du clavier), `nmcli` (savoir si le tunnel est monté, lecture seule), `systemctl --user … hyprsunset.service` (lumière de nuit, si ce service existe), `loginctl lock-session`, `systemctl suspend|reboot|poweroff`, `fd` (chercher un fichier), `xdg-open` (l'ouvrir), `igor-capture zone|ecran` (la ligne « Capture » des réglages rapides), `igor-maj-verifier` (le bouton « Vérifier » : refaire le relevé) et `igor-maj-terminal` (le bouton « Installer » : un terminal sur la commande `igor-maj`, sans argument ; seulement si `IGOR_MAJ=1`), `pw-record` (la voix, lancé par `sh -c` avec un texte constant qui ne fait que poser `umask 177`). Sous NixOS, le module met ces outils sur le chemin de la surcouche (commande `igor-surcouche`) et fournit `hyprsunset.service`. Le reste passe par les services natifs de Quickshell : PipeWire, UPower et profils d'énergie, réseau (NetworkManager), Bluetooth, MPRIS, notifications, entrées de bureau, fenêtres (titre), Hyprland (espaces de travail).

## La maison, les fichiers, la voix

**L'heure.** Un clic sur l'heure de la barre ouvre le mois et la journée (`Heure.qml`, `Journee`, règles pures dans `heure.js`) : rendez-vous du jour choisi, rappels à venir, météo de quatre jours. Tout est lu par la prise (`heure`), une fois à l'ouverture puis à chaque mois regardé, et oublié quand l'écran se verrouille. Rien ne s'y écrit : « Rendez-vous » et « Ouvrir l'agenda » ouvrent la page Agenda. Au clavier : les flèches changent de jour, Page précédente et suivante de mois, Début revient à aujourd'hui.

**La maison.** Les tuiles « la pièce » du volet et les pastilles de la barre (lampe, température) viennent de la prise du service (`piece`), jamais du fichier d'état. Un appui sur une tuile bascule l'appareil ; pour une lampe ou un volet dont le site donne une valeur, la glissière vient sous la rangée (un appui maintenu ou un clic droit la montre sans rien basculer) et ne part qu'une fois le doigt posé. Après une action, la tuile montre l'état attendu, puis la pièce est redemandée. La pièce n'est demandée qu'à l'ouverture du volet et toutes les 30 secondes pour la barre, jamais plus d'une fois par 10 secondes. Le lanceur cherche dans toute la maison à partir de 2 caractères, 0,3 seconde après la dernière touche. Si le site refuse ou est absent, tuiles et section s'effacent. L'identifiant d'une tuile est opaque : il n'est jamais montré, seulement renvoyé.

**Les fichiers.** Section « Fichiers » du lanceur, à partir de 2 caractères, 0,25 seconde après la dernière touche : `fd --fixed-strings --ignore-case --max-results 8 --one-file-system --color never --print0 -- <texte> <dossier personnel>`. Le texte tapé est un seul argument, pris à la lettre, après `--` ; aucun interpréteur de commandes. `fd` ne descend pas dans les dossiers cachés et respecte les fichiers `.gitignore` et `.ignore` (un fichier ignoré par Git n'est pas proposé). La recherche précédente est arrêtée dès qu'une autre commence, et toute recherche est coupée après 4 secondes. Entrée ouvre par `xdg-open <chemin>`, le chemin en argument unique, et seulement un chemin que la recherche vient de rendre. Rien ne passe par le réseau ni par Igor.

**Parler à Igor.** Ce que l'on écrit sous l'œil et ce que l'on dit au micro va dans la **conversation générale** (commande `parler`) : celle de l'assistant vocal du téléphone et de la voix reconnue à la maison, avec leur mémoire, pour un PC administrateur. Aucun fil n'est créé. Un fil ne sert que si on l'ouvre soi-même dans « Conversations » (ou « Nouvelle conversation ») ; le volet refermé, on revient à la conversation générale. « Arrêter » arrête la réponse sur le site aussi. Une question dite reste liée à l'endroit où l'on a commencé à parler : s'il a changé, elle revient dans le champ au lieu de partir ailleurs.

**Ce qui s'est dit ailleurs.** À l'ouverture du volet, puis toutes les 20 secondes, la conversation générale est relue (commande `conversation`, 30 derniers messages ; règles pures dans `echanges.js`) : téléphone, autoradio, voix reconnue à la maison, et en plus les fils propres au mur et à l'oreille, marqués « Mur » et « Maison » (Igor ne les reprend pas dans la mémoire commune). Ce qui est dit en mode invité, ou par une voix qu'Igor ne reconnaît pas, n'y est jamais ; sans ces deux protections, les paroles d'un visiteur peuvent y figurer. Lecture seule, en mémoire seulement, oubliée au verrouillage ; un PC borné n'a que ce qui s'est dit ici.

**La réponse à voix haute.** Question dite au micro, réponse dite aussi (`dire`, le service la joue) ; question tapée, réponse muette. Quand le son part, l'œil s'anime et une onde bouge à côté de « Lecture de la réponse » ; « Arrêter », refermer le volet, écrire ou reparler le font taire, l'écran verrouillé aussi. L'onde est un dessin : elle ne mesure pas le son (mesurer ouvrirait une écoute de la sortie son).

**La voix.** Le bouton micro du champ, quand il est vide : un clic ouvre l'écoute, un second envoie, refermer abandonne. F12 fait la même chose de partout (`microAppui`, `microRelache`), et tenue, elle envoie au relâchement. Ou Super + I tenu (gestes `voixDebut` puis `voixFin`) : après 0,3 seconde, `pw-record --rate 16000 --channels 1 --format s16 --sample-count 480000 -- $XDG_RUNTIME_DIR/igor/voix.wav` (mono, 16 kHz, 16 bits, 30 secondes au plus : il s'arrête seul, et une minuterie l'arrête aussi), fichier créé en 600. Au relâchement il reçoit SIGINT, on attend sa fin (2 secondes au plus), puis la commande `voix` part à la prise ; le texte reconnu est posé dans le volet comme une question ordinaire. Un simple appui sur Super + I n'ouvre pas le micro : il ouvre le volet, pour écrire. Tant qu'Igor écoute, un témoin rouge « Igor écoute » est dans la barre, à côté de l'œil (un appui dessus arrête), et l'œil s'ouvre. Le micro ne s'ouvre que d'un geste local : rien de ce qui vient du site, d'Igor ou d'une notification n'appelle ce code. Il ne s'ouvre ni sans Igor relié, ni si le service dit l'écran verrouillé ; dans Hyprland, ces raccourcis ne valent pas écran verrouillé.

**L'encart « empreinte ou mot de passe ».** `autorisation.qml` est un second programme (`quickshell -p …/autorisation.qml`, unité `igor-autorisation.service`) : l'agent polkit de la session, à l'allure d'Igor. Il montre ce que le système demande, transmet le mot de passe à polkit et l'oublie ; il ne lance rien, n'écrit rien, n'a pas de prise. Le titre vient de l'action donnée par polkit, et le message du système reste toujours visible dessous. S'il s'arrête en échec, l'agent de Hyprland (`hyprpolkitagent`) prend sa place. Règles : `services/autorisation.js` ; essai sous un vrai polkit : `nixos/essai-autorisation.nix`.

**Le verre devant une page claire** fume davantage (`verre.frag`) : la lumière de derrière plafonne, la couleur reste, et le texte clair se lit. À voir au banc avec `IGOR_BANC_FOND=ffffff`.

**Le lanceur vide** montre six catégories (croquis 226) : Applications, Maison, Machines, Réglages, Fichiers, Conversations. Chacune a sa page et sa recherche ; un retour arrière dans un champ vide revient à l'accueil. Dès qu'un mot est tapé à l'accueil, la recherche porte sur tout, groupée. Super + O ouvre directement « Machines ». En choisissant un réglage, on ouvre sa page, rien ne change. Le nombre de lancements de chaque application est gardé dans `~/.local/state/igor-surcouche/applis.json`, sur ce portable seulement ; l'effacer remet à zéro. Règles : `services/menu.js` ; essai : `banc/mouvements.sh tout`.

**Le choix dans le lanceur** suit la ligne et non son rang : la maison et les fichiers arrivent après les applications, et leur arrivée ne déplace jamais ce qu'Entrée va faire. Rien de la maison n'est choisi sans les flèches ou la souris.

**La musique** (croquis 239). `services/Musique.qml` demande au service d'Igor ce qui joue dans la maison : toutes les 3 s quand la surface est ouverte, 6 s quand la musique joue, 15 à 30 s sinon, jamais écran verrouillé ; lien perdu, elle s'efface après 45 s. La pastille de la barre n'existe que s'il y a un titre (clic du milieu : pause). La surface s'ouvre depuis elle. Règles pures : `services/musique.js` (`tests/test_surcouche_musique.py`).
- **Le spectre** : quand le son sort de ce PC, `cava` écoute la sortie (`services/cava.conf`) ; sinon, un mouvement dessiné, sans mesure. Il ne tourne que si la musique joue ET que quelque chose le montre.
- **Le bureau animé** est éteint d'origine. Bouton du spectre dans la surface, ou le rond « Bureau animé » des réglages rapides ; le choix est gardé dans `~/.local/state/igor-surcouche/`. Il se dessine par-dessus le fond, sous les fenêtres, et s'arrête en profil Économie, sans animations, en pause et écran verrouillé. La fenêtre active prend la couleur de la pochette par `igor-bordure`, qui garde les réglages de Hyprland et les remet (`nixos/essai-musique.sh`).
- **L'écran verrouillé** : `nixos/musique/igor-musique-verrou.sh` lit ce que le service écrit pendant le verrouillage ; les trois boutons sont les touches multimédia (`igor-musique-touche`). La carte est fabriquée par `fond/verrou/fabriquer-musique.cjs`.

## Le banc d'essai

Un compositeur sans écran (sway), rendu logiciel, la surcouche en démonstration, une capture ; le journal de Quickshell doit rester sans avertissement.

```sh
nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim -c bash bureau/surcouche/banc/banc.sh tout     # ou : volet, volet-petit, rapide…
nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim nixpkgs#wtype nixpkgs#fd -c bash bureau/surcouche/banc/essai-reel.sh
```

Le second lance la surcouche **sans** démonstration devant un faux service d'Igor (`banc/fauxigor.py`) : lecture du fichier d'état, question tapée au clavier, réponse reçue en flux par la prise, concentration, « faire sonner » ; puis les tuiles de la pièce, la recherche « maison » du lanceur et Entrée qui bascule, la recherche de fichiers avec le vrai `fd` (un nom de fichier piégé doit arriver à un faux `xdg-open` en un seul argument, un texte tapé qui ressemble à une option ne doit rien exécuter), et la voix avec un faux `pw-record` qui écrit un fichier WAV fabriqué (simple appui sans micro, refus écran verrouillé, arguments exacts, arrêt par SIGINT, fichier en 600 puis supprimé, texte reconnu parti comme une question) ; puis les fils (la question part dans un vrai fil, créé une seule fois ; la réponse arrive en flux ; un fil trouvé par le lanceur s'ouvre et se continue), « trop de demandes » qui laisse le dernier résultat, un lanceur, un script et un programme dont seul le dossier s'ouvre, l'écran verrouillé à l'instant (la prise le sait avant le fichier d'état), et USBGuard avec un faux `usbguard` (notification d'un appareil au nom hostile, rien d'autorisé sans geste).

## Ce qui est essayé, ce qui ne l'est pas

`banc/mouvements.sh notifs|tunnel|points DOSSIER` montre les mouvements au ralenti, en suites d'images : de vraies notifications qui arrivent et repartent, un vrai clic sur le rond « Tunnel », un espace de travail qui naît (fictif : Hyprland n'est pas sur le banc).

**Essayé ici** (banc, rendu logiciel) : la musique en démonstration (`barre-musique*.png`, `musique.png`, `bureau-anime.png`, `rapide-musique.png`), l'écran verrouillé avec le vrai hyprlock dans sway (`verrou-musique.png`) ; tous les panneaux en démonstration (captures dans `banc/captures/`) ; la maison, les fichiers et l'enchaînement de la voix contre un faux service et de faux outils (`lanceur-maison-fichiers.png`, `reel-volet.png`, `reel-voix.png`, `reel-voix-question.png`) ; le volet sur un petit écran, où son contenu dépasse (`volet-petit` : un fondu du côté où il y a une suite et une barre fine à droite disent qu'il reste à lire ; `IGOR_DEMO_DEFILE=0.5` montre toute liste à mi-course) ; la commande `igor-surcouche` du module et chaque geste des raccourcis (`nixos/essai-surcouche.sh`) ; le chemin réel d'Igor contre un faux service ; l'effacement propre quand PipeWire, UPower, NetworkManager, BlueZ, `brightnessctl` et `nmcli` manquent ; le lanceur avec de vraies entrées de bureau ; les gestes ; la frappe au clavier.

**Pas essayé** (à voir sur le portable) :

- **le micro** : il n'y a ici ni micro ni PipeWire. L'enregistrement réel par `pw-record` (ses options, son arrêt propre par SIGINT, l'en-tête du fichier), la touche tenue puis relâchée dans Hyprland (en particulier Super relâché avant I : l'écoute s'arrêterait alors seule à 30 secondes, ou d'un appui sur le témoin) et la qualité de la transcription sont à voir sur le portable ;
- **la musique sur la machine** : le spectre mesuré avec le vrai PipeWire, la lueur de la fenêtre active sous Hyprland, les touches et les boutons de l'écran verrouillé, la consommation du bureau animé ;
- **les fils contre le vrai site** : le banc ne parle qu'à un faux service ; le flux réel (longues réponses, Igor Code, fil repris depuis le téléphone pendant qu'il répond), le rôle administrateur et ses refus sont à voir sur le portable ;
- **« Autoriser cette fois » et l'arrêt d'un fil** : le banc clique « Arrêter » dans la conversation générale seulement ; pour le reste, leur règle est essayée à part (la commande fixe et le numéro dans `bureau/tests`, l'arrêt d'un fil dans les essais du service), pas l'appui lui-même, ni le refus écran verrouillé ;
- **le doigt et le verrouillage** : verrouiller annule une demande d'autorisation ouverte. Une demande lancée par un programme pendant que l'écran est verrouillé, elle, n'est pas refusée : limite connue ;
- **USBGuard pour de bon** : le vrai démon, ses droits pour votre compte (`usbguard watch` et `list-devices` sans `sudo` ; `allow-device` par `pkexec`, avec la fenêtre de polkit et le mot de passe ou le doigt), la forme exacte de ses lignes, le réveil après la veille ; l'écran de verrouillage reconnu par `pgrep` ;
- la maison contre le vrai site (droits du rôle, pièce reconnue), la glissière au doigt (aucun pointeur sur le banc : seule la démonstration `reglage.png` la montre), `xdg-open` avec de vraies applications ;
- le flou derrière les panneaux, et Hyprland tout entier : les espaces de travail réels, l'écran qui a le clavier ;
- les vrais services : volume et sortie (PipeWire), batterie et profils d'énergie, Wi-Fi, Bluetooth, mode avion, MPRIS, les vraies notifications et leurs actions ;
- `brightnessctl`, la lumière de nuit, le tunnel vu par `nmcli`, la limite de charge lue dans `/sys`, la version du système lue par le service ;
- les touches de son et de luminosité passées par la surcouche (une commande par appui : à juger touche tenue) ;
- verrouiller, veille, redémarrer, éteindre ;
- le rendu sur un écran à forte densité et avec une carte graphique.

## Ce qui s'écarte du croquis, et pourquoi

- **La pièce** : les tuiles sont celles que le site rend (leur nom entier, sur deux lignes s'il est long), six au plus ; le thermomètre est dans la barre, pas dans la rangée. La glissière n'est pas sur le croquis : elle ne vient qu'après un appui sur une lampe ou un volet.
- **Le téléphone** dit « joignable » et « vu il y a… », pas la distance : la position ne sort que par la prise, à la demande. Pas de « envoyer le presse-papiers » (aucune commande n'existe).
- **La version du système** en service et le nombre de versions gardées sont montrés, sans la liste ni bouton « Revenir » : revenir en arrière se fait au démarrage ; la surcouche ne lance rien qui demande les droits de l'administrateur. Ces deux valeurs viennent du fichier d'état du service d'Igor (`machine.generation`, `machine.generations`) : la surcouche ne lit pas `/nix/var` elle-même, et sans le service la ligne s'efface.
- **Le tunnel** se coupe et se reprend depuis son rond : le couper demande une confirmation (« Tout sortira à découvert. »), et le système réclame le mot de passe ou le doigt dans les deux sens (`igor-tunnel pause`, `igor-tunnel reprise`). Sans coupe-circuit, ce n'est qu'un témoin. **L'écran externe** en est un aussi (sa page viendra).
- **Whonix** : la petite arche de la barre dit où en est la passerelle ; un appui montre le détail. Le témoin ne fait que lire (`igor-whonix-etat`) ; les boutons du détail (ouvrir, allumer, éteindre) passent par `igor-machines`. Ouvrir une machine se fait dans le lanceur (Super + O), par `igor-machines` et un identifiant vérifié.
- **Le micrologiciel** n'est pas montré : interroger `fwupd` est lent et demande le réseau. **Caméra et micro** : ce que le service d'Igor en voit (en service ou au repos), pas la position des interrupteurs matériels.
- **Le lanceur** : les applications d'abord, puis la maison, les fichiers, Igor (le croquis met la maison en tête et la choisit d'office). C'est voulu : la maison arrive un instant après la frappe, et Entrée ne doit pas basculer un appareil apparu sous le doigt. Pas de date de modification des fichiers.
- **Le bouton rond du champ** est un micro quand le champ est vide (appui maintenu), une flèche d'envoi dès qu'il y a du texte. La réponse d'Igor n'est pas lue à voix haute.
- **L'indicateur de luminosité** ne suit que les changements faits par la surcouche (gestes `lumierePlus`, `lumiereMoins`, glissière) : le noyau ne prévient pas quand un autre programme règle l'écran. Celui du volume suit tout.
- Les notifications sont gardées dans le volet jusqu'à « Tout effacer » ; pendant la concentration, seules les urgentes surgissent.

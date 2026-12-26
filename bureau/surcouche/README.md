# La surcouche du bureau d'Igor

La barre, le volet d'Igor, les réglages rapides, le lanceur, les notifications et la page des touches, écrits en QML pour [Quickshell](https://quickshell.org) (essayé avec la 0.3.2), sur Hyprland.

Elle **habille, elle ne protège rien** : l'écran de verrouillage reste celui du système (hyprlock, appelé par logind), un mot de passe n'est jamais demandé ici (c'est l'agent polkit). Elle **n'exécute jamais un texte** venu d'Igor, d'une notification ou du réseau : tout ce qu'elle lance est une liste d'arguments fixe, et tout texte reçu est affiché en texte brut. **Sans le service d'Igor** (ni fichier d'état ni prise), tout le reste marche et les parties d'Igor s'effacent.

## Rangement

| Fichier ou dossier | Rôle |
|---|---|
| `shell.qml` | l'entrée : une barre et un calque de panneaux par écran, l'indicateur et les notifications sur le premier |
| `Theme.qml` | les jetons (couleurs, polices, mesures) et **la** durée des animations |
| `Commandes.qml` | les gestes reçus de l'extérieur (`quickshell ipc call igor <geste>`) |
| `composants/` | la matière (`Matiere`, peinte sans nuanceur), pictogrammes, pastille, tuile, glissière, interrupteur, bouton, ligne, carte, segments, champ, panneau |
| `services/` | des objets simples derrière lesquels se cachent les sources : `Igor` (fichier d'état et prise), `Audio`, `Energie`, `Reseau`, `Ecran`, `Session`, `Lecteur`, `Notifs`, `Applis`, `Systeme`, `Horloge`, `Bureau` (quel panneau est ouvert), `Demo` |
| `services/reel/` | les vraies sources (services natifs de Quickshell, commandes) : chargées seulement hors démonstration |
| `barre/` | la barre ; `EspacesHyprland.qml` est **le seul fichier qui parle à Hyprland** |
| `panneaux/` | le calque et ses panneaux (volet, réglages rapides, lanceur, touches), les notifications, l'indicateur |
| `banc/` | le banc d'essai et ses captures |

## Lancer

```sh
quickshell -p /chemin/vers/bureau/surcouche        # ou QS_CONFIG_PATH=… quickshell (c'est ce que fait « igor-surcouche »)
quickshell -p … ipc call igor volet                # les gestes : parler, volet, lanceur, concentration, telephone,
                                                   # reglages, aide, ecran, fermer ; sonPlus, sonMoins, muet,
                                                   # lumierePlus, lumiereMoins (ceux-ci montrent l'indicateur)
```

| Variable | Effet |
|---|---|
| `IGOR_DEMO=1` | mode démonstration : toutes les sources sont remplacées par les données fictives du croquis |
| `IGOR_OUVRIR=volet\|conversation\|rapide\|indicateur\|lanceur\|notifs\|aide` | en démonstration seulement : ce qui est ouvert au lancement |
| `IGOR_SANS_ANIMATION=1` | aucune animation |

Les calques s'appellent `igor-barre`, `igor-panneaux`, `igor-notifications`, `igor-indicateur` : le module NixOS demande à Hyprland son flou pour chacun, par son nom (`nixos/hyprland.nix`). Un nouveau calque doit y être ajouté.

Polices attendues : **Barlow** et **Rubik**. Outils appelés, tous par liste d'arguments fixe ; chacun peut manquer, sa partie s'efface : `brightnessctl` (luminosité de l'écran et du clavier), `nmcli` (savoir si le tunnel est monté, lecture seule), `systemctl --user … hyprsunset.service` (lumière de nuit, si ce service existe), `loginctl lock-session`, `systemctl suspend|reboot|poweroff`. Sous NixOS, le module met ces outils sur le chemin de la surcouche (commande `igor-surcouche`) et fournit `hyprsunset.service`. Le reste passe par les services natifs de Quickshell : PipeWire, UPower et profils d'énergie, réseau (NetworkManager), Bluetooth, MPRIS, notifications, entrées de bureau, fenêtres (titre), Hyprland (espaces de travail).

## Le banc d'essai

Un compositeur sans écran (sway), rendu logiciel, la surcouche en démonstration, une capture ; le journal de Quickshell doit rester sans avertissement.

```sh
nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim -c bash bureau/surcouche/banc/banc.sh tout     # ou : volet, volet-petit, rapide…
nix shell nixpkgs#quickshell nixpkgs#sway nixpkgs#grim nixpkgs#wtype -c bash bureau/surcouche/banc/essai-reel.sh
```

Le second lance la surcouche **sans** démonstration devant un faux service d'Igor (`banc/fauxigor.py`) : lecture du fichier d'état, question tapée au clavier, réponse reçue en flux par la prise, concentration, « faire sonner ».

## Ce qui est essayé, ce qui ne l'est pas

**Essayé ici** (banc, rendu logiciel) : tous les panneaux en démonstration (captures dans `banc/captures/`) ; le volet sur un petit écran, où son contenu dépasse (`volet-petit` : un fondu en bas et une barre fine à droite disent qu'il reste à lire) ; la commande `igor-surcouche` du module et chaque geste des raccourcis (`nixos/essai-surcouche.sh`) ; le chemin réel d'Igor contre un faux service ; l'effacement propre quand PipeWire, UPower, NetworkManager, BlueZ, `brightnessctl` et `nmcli` manquent ; le lanceur avec de vraies entrées de bureau ; les gestes ; la frappe au clavier.

**Pas essayé** (à voir sur le portable) :

- le flou derrière les panneaux, et Hyprland tout entier : les espaces de travail réels, l'écran qui a le clavier ;
- les vrais services : volume et sortie (PipeWire), batterie et profils d'énergie, Wi-Fi, Bluetooth, mode avion, MPRIS, les vraies notifications et leurs actions ;
- `brightnessctl`, la lumière de nuit, le tunnel vu par `nmcli`, la limite de charge lue dans `/sys`, la version du système lue par le service ;
- les touches de son et de luminosité passées par la surcouche (une commande par appui : à juger touche tenue) ;
- verrouiller, veille, redémarrer, éteindre ;
- le rendu sur un écran à forte densité et avec une carte graphique.

## Ce qui s'écarte du croquis, et pourquoi

- **La pièce** (lampe, son, volet, température) n'apparaît qu'en démonstration : le fichier d'état du service ne la contient pas encore.
- **Le téléphone** dit « joignable » et « vu il y a… », pas la distance : la position ne sort que par la prise, à la demande. Pas de « envoyer le presse-papiers » (aucune commande n'existe).
- **La version du système** en service et le nombre de versions gardées sont montrés, sans la liste ni bouton « Revenir » : revenir en arrière se fait au démarrage ; la surcouche ne lance rien qui demande les droits de l'administrateur. Ces deux valeurs viennent du fichier d'état du service d'Igor (`machine.generation`, `machine.generations`) : la surcouche ne lit pas `/nix/var` elle-même, et sans le service la ligne s'efface.
- **Le tunnel** est un témoin, pas un interrupteur. **L'écran externe** aussi (sa page viendra).
- **Le micrologiciel** n'est pas montré : interroger `fwupd` est lent et demande le réseau. **Caméra et micro** : ce que le service d'Igor en voit (en service ou au repos), pas la position des interrupteurs matériels.
- **Le lanceur** cherche les applications et propose de demander à Igor ; pas de résultats « maison » ni « fichiers » (pas de source simple et sûre aujourd'hui).
- **Le bouton rond du champ** envoie le texte : la voix n'est pas branchée ici.
- **L'indicateur de luminosité** ne suit que les changements faits par la surcouche (gestes `lumierePlus`, `lumiereMoins`, glissière) : le noyau ne prévient pas quand un autre programme règle l'écran. Celui du volume suit tout.
- Les notifications sont gardées dans le volet jusqu'à « Tout effacer » ; pendant la concentration, seules les urgentes surgissent.

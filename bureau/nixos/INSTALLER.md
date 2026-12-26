# Installer Igor sur le portable (NixOS)

Pour un Framework 13 (AMD 7040), juste après l'installateur graphique de NixOS. Comptez une heure, dont beaucoup de téléchargement.

> **Ce qui est essayé, et ce qui ne l'est pas.** Toute la configuration a été *évaluée* par Nix (elle est cohérente, chaque option existe). La configuration de Hyprland a été vérifiée par Hyprland lui-même (`--verify-config`), les règles du coupe-circuit ont été chargées dans un vrai noyau, dans un réseau isolé, et la surcouche (barre, volet, réglages rapides) a tourné sur un banc sans écran, avec des données fictives. **Rien n'a tourné sur un vrai portable** : ni l'écran, ni le flou, ni le verrouillage, ni l'empreinte, ni le tunnel, ni le son, ni la luminosité. Suivez la partie « À vérifier » à la fin, et lisez la partie « Revenir en arrière » **avant** de commencer.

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

```sh
cd /etc/nixos
sudo curl -L -o flake.nix https://raw.githubusercontent.com/Blend0963/Igor/master/bureau/nixos/EXEMPLE-flake.nix
sudo curl -L -o igor.nix  https://raw.githubusercontent.com/Blend0963/Igor/master/bureau/nixos/EXEMPLE-configuration.nix
sudo nano igor.nix
```

Dans `igor.nix`, changez : `utilisateur` (le nom de votre compte), `piece`, `wifiMaison` (les noms de vos réseaux Wi-Fi), `clavier.disposition`. C'est le seul fichier que vous aurez à retoucher par la suite.

> Tant que ce travail n'est pas fusionné dans `master`, ces deux adresses n'existent pas encore : remplacez `master` par le nom de la branche, et dans `flake.nix` écrivez `igor.url = "github:Blend0963/Igor?dir=bureau&ref=NOM-DE-LA-BRANCHE";`.

## 3. Déposer le fichier WireGuard

Le tunnel relie le portable à la maison, où qu'il soit. Son fichier contient une clé secrète : **c'est vous qui le déposez, à la main, à un seul endroit du portable.** Il ne va dans aucun dépôt, ni dans `/etc/nixos`, ni dans un message. La configuration d'Igor ne contient que son chemin.

Branchez la clé USB qui le porte, repérez son chemin (`lsblk` montre les disques ; un fichier copié dans votre dossier personnel fait aussi l'affaire), puis :

```sh
sudo install -d -m 700 /etc/igor
sudo install -m 600 /chemin/vers/votre-fichier.conf /etc/igor/maison.conf
sudo nano /etc/igor/maison.conf
```

Vérifiez quatre lignes (ajoutez celles qui manquent) :

| Ligne | Où | Pourquoi |
|---|---|---|
| `DNS = …` | `[Interface]` | le DNS de la maison, imposé tant que le tunnel est monté |
| `FwMark = 51820` | `[Interface]` | la marque par laquelle le coupe-circuit reconnaît WireGuard |
| `AllowedIPs = 0.0.0.0/0, ::/0` | `[Peer]` | tout passe par le tunnel |
| `Endpoint = 203.0.113.7:51820` (exemple) | `[Peer]` | de préférence **une adresse en chiffres** : un nom ne peut pas être résolu tant que le coupe-circuit est fermé |

Ne mettez jamais ce fichier dans `/etc/nixos` : ce dossier-là est recopié dans un endroit lisible de tous. Une fois le fichier en place, effacez la copie de la clé USB ou de votre dossier personnel.

Contrôlez qu'il n'est lisible que de l'administrateur (la ligne doit commencer par `-rw-------` et dire `root root`) :

```sh
sudo ls -l /etc/igor/maison.conf
```

**Sans ce fichier, ou s'il est faux, le portable n'aura plus de réseau du tout** après l'étape suivante : c'est le rôle du coupe-circuit. Voir « Revenir en arrière ».

## 4. Construire

```sh
sudo nixos-rebuild switch --flake /etc/nixos#portable
sudo reboot
```

La première fois, c'est long. Si la commande s'arrête sur une erreur, rien n'a changé sur le portable : lisez les dernières lignes (elles disent quelle valeur de `igor.nix` ne va pas), corrigez, relancez.

Au redémarrage, l'accueil demande votre mot de passe, puis le bureau s'ouvre : la barre en haut, avec l'œil d'Igor à gauche.

| Touches | Effet |
|---|---|
| **Super** (la touche du logo), seule | le lanceur d'applications |
| **Super + Entrée** | un terminal |
| **Super + V** | le volet d'Igor |
| **Super + R** | les réglages rapides (Wi-Fi, Bluetooth, son, luminosité, lumière de nuit, énergie) |
| **Super + ?** ou **Super + F1** | toutes les touches |
| **Super + L** | verrouiller |
| **Super + Q** | fermer la fenêtre |

Si la barre n'apparaît pas, le bureau marche quand même (terminal, verrouillage, fenêtres) : voir « Revenir en arrière ».

Par la suite, après chaque changement de `igor.nix` : la même commande `sudo nixos-rebuild switch --flake /etc/nixos#portable`. Pour mettre à jour NixOS et Igor : `cd /etc/nixos && sudo nix flake update`, puis la même commande.

## 5. Appairer le portable avec Igor

Appairer, c'est présenter ce portable à Igor, une fois. Le tunnel doit être monté (étape 4), puisque le site d'Igor est dans la maison.

1. Sur le site d'Igor (depuis le portable ou un autre appareil), dans **Appareils**, créez un code pour un appareil au rôle **bureau**. Le code ne sert qu'une fois, pendant dix minutes.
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
6. **Le micro** ne s'ouvre que lorsque vous tenez la touche d'Igor (F12) ou Super + I, 30 secondes au plus, avec un témoin rouge dans la barre ; jamais écran verrouillé, jamais sur un ordre d'Igor. L'enregistrement part au site d'Igor pour être transcrit, puis il est supprimé du portable.

La clé de ce portable est créée sur place, dans `~/.config/igor/`, et n'en sort jamais : ne la copiez nulle part. Pour recommencer l'appairage, supprimez l'appareil sur le site, puis refaites ces étapes.

## 6. Activer l'empreinte

```sh
fwupdmgr refresh && fwupdmgr update     # d'abord le micrologiciel (le lecteur en a parfois besoin)
fprintd-enroll                          # posez le doigt plusieurs fois sur le bouton d'allumage
fprintd-verify                          # pour contrôler
```

Ensuite le doigt déverrouille l'écran et confirme `sudo` et les demandes d'administrateur. L'ouverture de session au démarrage demande toujours le mot de passe. Pour effacer : `fprintd-delete VOTRE-COMPTE`.

## 7. Le portail d'un Wi-Fi public (hôtel, train)

Le coupe-circuit empêche d'ouvrir la page d'accueil de ces réseaux. Une fois connecté au Wi-Fi :

```sh
igor-portail        # 2 minutes : le tunnel descend, le DNS et le web sortent à découvert
igor-portail fin    # pour refermer plus tôt
```

Pendant ces deux minutes, **tous** les programmes du portable peuvent sortir hors du tunnel par ces ports, pas seulement le navigateur : fermez ce qui n'a pas à parler. Tout se referme seul, et le tunnel remonte.

## Revenir en arrière

NixOS garde les versions d'avant. Rien de ce qui suit n'efface vos fichiers.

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

1. **Corriger le tunnel** : `sudo nano /etc/igor/maison.conf`, puis `sudo systemctl restart wg-quick-maison`. Vérifiez : `sudo wg show` doit montrer une « latest handshake » récente.
2. **Un Wi-Fi à page d'accueil** (hôtel, train) : `igor-portail` ouvre le web deux minutes (voir étape 7).
3. **Lever le coupe-circuit jusqu'au prochain redémarrage** :

   ```sh
   sudo nft delete table inet igor_coupe_circuit
   ```

   Le réseau sort alors **à découvert**, sans le tunnel. Au redémarrage suivant (ou à la prochaine reconstruction), le coupe-circuit revient.
4. **S'en passer durablement** : dans `/etc/nixos/igor.nix`, écrivez `coupeCircuit = false;` dans `igor.tunnel`, puis reconstruisez (`sudo nixos-rebuild switch --flake /etc/nixos#portable`). Si la reconstruction réclame le réseau, faites d'abord le point 3.
5. **Si rien de cela ne marche** : revenez à la version précédente au démarrage (ci-dessus).

### Les autres pannes

- **La barre n'apparaît pas** : `igor-surcouche` dans un terminal la relance et dit ce qui ne va pas. Les touches de son et de luminosité marchent sans elle. Pour s'en passer : `igor.bureau.surcouche = null;` dans `igor.nix` (un lanceur et des notifications de secours prennent la place).
- **Un terminal sans bureau** : Ctrl + Alt + F2, connectez-vous ; Ctrl + Alt + F1 pour revenir.
- **Le service d'Igor ne démarre pas** : `journalctl --user -u igor-bureau -e`. Si c'est l'enfermement qui gêne, `igor.bureau.durcissement = false;` le temps de comprendre. Le bureau, le verrouillage et le tunnel n'en dépendent pas.
- **L'empreinte bloque** : le mot de passe marche toujours ; `igor.portable.empreinte = false;` la coupe.

## À vérifier sur le portable, dans l'ordre

1. L'accueil s'affiche, le mot de passe ouvre Hyprland. S'il existe un fichier `igor-hyprland-erreurs.txt` dans `$XDG_RUNTIME_DIR`, un réglage a été refusé : notez-le.
2. Super + L verrouille ; le mot de passe déverrouille ; le capot fermé verrouille puis met en veille.
3. `sudo true` dans un terminal : la demande apparaît ; une application qui demande les droits d'administrateur fait apparaître la fenêtre de l'agent.
4. Les touches du haut : son et luminosité (un indicateur doit apparaître en bas de l'écran, et le réglage doit vraiment changer), lecture, capture (F11), touche du Framework (F12). Tenez une touche de son appuyée : le réglage doit suivre sans retard gênant. Tenez F12 (ou Super + I) et parlez : le témoin « Igor écoute » doit rester tant que la touche est tenue, et la phrase comprise s'afficher au relâchement ; un simple appui doit ouvrir le volet. Écran verrouillé, F12 ne doit rien faire.
5. La surcouche : la barre, le volet (Super + V), les réglages rapides (Super + R), le lanceur (Super seul : il doit trouver une application, un appareil de la maison, un fichier), les tuiles de la pièce dans le volet, une notification (`notify-send Essai`). Le flou derrière les panneaux ; les animations en passant d'une fenêtre à l'autre et d'un bureau à l'autre. La tuile « Lumière de nuit » doit réchauffer l'écran, puis le rendre normal.
6. Les bureaux 1 à 9 (Super + les touches du haut, sans Maj), Super + ? (sinon Super + F1), trois doigts.
7. Le tunnel : `sudo wg show` (une poignée de main récente). Coupez le tunnel (`sudo systemctl stop wg-quick-maison`) : plus rien ne doit sortir (`curl -m 5 https://example.org` échoue). Relancez-le.
8. `igor-portail` sur un Wi-Fi à page d'accueil.
9. `systemctl --user status igor-bureau`, `igor etat`, puis les points de « À vérifier sur la machine » du `README.md`.
10. L'empreinte, puis la mise en veille et le réveil (plusieurs fois).

## Une autre machine qu'un Framework 13 (AMD 7040)

Dans `flake.nix`, décommentez `materiel = null;` (ou donnez le nom d'un autre modèle de `nixos-hardware`). `igor.portable.limiteCharge` ne vaut que pour un Framework.

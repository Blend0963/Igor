# Installer Igor sur le portable (NixOS)

Pour un Framework 13 (AMD 7040), juste après l'installateur graphique de NixOS. Comptez une heure, dont beaucoup de téléchargement.

> **Ce qui est essayé, et ce qui ne l'est pas.** Toute la configuration a été *évaluée* par Nix (elle est cohérente, chaque option existe). La configuration de Hyprland a été vérifiée par Hyprland lui-même (`--verify-config`), les règles du coupe-circuit ont été chargées dans un vrai noyau, dans un réseau isolé. **Rien n'a tourné sur un vrai portable** : ni l'écran, ni le verrouillage, ni l'empreinte, ni le tunnel. Suivez la partie « À vérifier » à la fin, et gardez en tête la partie « Revenir en arrière ».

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

Ne mettez jamais ce fichier dans `/etc/nixos` : ce dossier-là est recopié dans un endroit lisible de tous.

**Sans ce fichier, ou s'il est faux, le portable n'aura plus de réseau du tout** après l'étape suivante : c'est le rôle du coupe-circuit. Voir « Revenir en arrière ».

## 4. Construire

```sh
sudo nixos-rebuild switch --flake /etc/nixos#portable
sudo reboot
```

La première fois, c'est long. Au redémarrage, l'accueil demande votre mot de passe, puis le bureau s'ouvre. Tant que la surcouche d'Igor n'est pas livrée, le bureau est nu : **Super + Entrée** ouvre un terminal, **Super** seul ouvre un lanceur de secours, **Super + L** verrouille, **Super + Q** ferme la fenêtre.

Par la suite, après chaque changement de `igor.nix` : la même commande `sudo nixos-rebuild switch --flake /etc/nixos#portable`. Pour mettre à jour NixOS et Igor : `cd /etc/nixos && sudo nix flake update`, puis la même commande.

## 5. Appairer le portable avec Igor

1. Sur le site d'Igor, dans **Appareils**, créez un code pour un appareil au rôle **bureau**.
2. Dans un terminal du portable : `igor-bureau appairer LE-CODE` (l'adresse du site vous est demandée).
3. Comparez l'empreinte affichée avec celle du site, confirmez l'appareil, puis : `systemctl --user restart igor-bureau`.
4. `igor etat` doit répondre.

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

- **Le bureau ne s'ouvre pas, ou l'écran reste noir** : redémarrez ; au tout début, maintenez **Espace** pour afficher le menu, et choisissez la ligne d'avant (« Generation … »). Une fois revenu : `sudo nixos-rebuild switch --rollback` pour la garder.
- **Un terminal sans bureau** : Ctrl + Alt + F2, connectez-vous ; Ctrl + Alt + F1 pour revenir.
- **Plus de réseau à cause du coupe-circuit** (fichier WireGuard faux ou absent) : corrigez `/etc/igor/maison.conf`, puis `sudo systemctl restart wg-quick-maison`. Pour lever le coupe-circuit jusqu'au prochain redémarrage : `sudo nft delete table inet igor_coupe_circuit`. Pour s'en passer durablement : `coupeCircuit = false;` dans `igor.nix`.
- **Le service d'Igor ne démarre pas** : `journalctl --user -u igor-bureau -e`. Si c'est l'enfermement qui gêne, `igor.bureau.durcissement = false;` le temps de comprendre. Le bureau, le verrouillage et le tunnel n'en dépendent pas.
- **L'empreinte bloque** : le mot de passe marche toujours ; `igor.portable.empreinte = false;` la coupe.

## À vérifier sur le portable, dans l'ordre

1. L'accueil s'affiche, le mot de passe ouvre Hyprland. S'il existe un fichier `igor-hyprland-erreurs.txt` dans `$XDG_RUNTIME_DIR`, un réglage a été refusé : notez-le.
2. Super + L verrouille ; le mot de passe déverrouille ; le capot fermé verrouille puis met en veille.
3. `sudo true` dans un terminal : la demande apparaît ; une application qui demande les droits d'administrateur fait apparaître la fenêtre de l'agent.
4. Les touches du haut : son, luminosité, lecture, capture (F11), touche du Framework (F12).
5. Les bureaux 1 à 9 (Super + les touches du haut, sans Maj), Super + ? (sinon Super + F1), trois doigts.
6. Le tunnel : `sudo wg show` (une poignée de main récente). Coupez le tunnel (`sudo systemctl stop wg-quick-maison`) : plus rien ne doit sortir (`curl -m 5 https://example.org` échoue). Relancez-le.
7. `igor-portail` sur un Wi-Fi à page d'accueil.
8. `systemctl --user status igor-bureau`, `igor etat`, puis les points de « À vérifier sur la machine » du `README.md`.
9. L'empreinte, puis la mise en veille et le réveil (plusieurs fois).

## Une autre machine qu'un Framework 13 (AMD 7040)

Dans `flake.nix`, décommentez `materiel = null;` (ou donnez le nom d'un autre modèle de `nixos-hardware`). `igor.portable.limiteCharge` ne vaut que pour un Framework.

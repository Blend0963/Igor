# Igor sur le PC

Le service qui fait du PC un appareil d'Igor, et la commande `igor` du terminal.

- **Il observe** la session (ouverte, verrouillée, en veille), la batterie, le micro et la caméra, le Wi-Fi, le disque, et le dit à Igor.
- **Il reçoit** trois choses d'Igor, et rien d'autre : verrouiller l'écran, le début et la fin de la concentration, des notifications.
- **Il tient** un petit fichier d'état (pour la barre et l'écran verrouillé) et une prise locale (pour la commande `igor`).

Igor habille, il ne remplace pas ce qui protège : si ce service s'arrête, le bureau, le verrouillage et le VPN continuent. Il ne déverrouille jamais rien, n'exécute aucune commande venue du réseau, ne modifie pas la machine et n'ouvre aucun port.

> **Ce qui est essayé.** Tout le service est essayé ici par des essais automatiques, avec un faux site et des capteurs simulés. **La lecture des vrais capteurs, `notify-send` et `loginctl lock-session` n'ont pas pu être essayés sur une vraie machine** : voir « À vérifier sur la machine » plus bas. Le module NixOS, lui, est évalué mais n'a tourné sur aucun portable (voir `nixos/INSTALLER.md`). Le site, lui, est écrit en parallèle : le premier vrai essai de bout en bout se fera sur le portable.

## Installer (NixOS)

Le portable visé est un Framework 13 (AMD 7040) sous NixOS, avec le bureau Hyprland. Tout est décrit par un module NixOS : le pas à pas est dans [`nixos/INSTALLER.md`](nixos/INSTALLER.md), et il n'y a qu'un petit fichier à écrire ([`nixos/EXEMPLE-configuration.nix`](nixos/EXEMPLE-configuration.nix)).

| Fichier | Rôle |
|---|---|
| `flake.nix`, `flake.lock` | le paquet `igor-bureau`, le module `nixosModules.default`, une machine fictive pour vérifier que tout s'évalue |
| `nixos/default.nix` | les options : `igor.bureau`, `igor.tunnel`, `igor.portable` |
| `nixos/bureau.nix` | Hyprland, l'accueil (greetd et tuigreet), PipeWire, NetworkManager, Bluetooth, polices, outils |
| `nixos/hyprland.nix` | la configuration de Hyprland : clavier, raccourcis, touches du Framework, gestes, animations |
| `nixos/verrou.nix` | hyprlock (habillé sobrement, avec la ligne d'Igor) et hypridle |
| `nixos/service.nix` | le service d'Igor, unité de session enfermée |
| `nixos/portable.nix` | empreinte, micrologiciel, profils d'énergie, veille, limite de charge |
| `nixos/tunnel.nix` | le tunnel WireGuard, le coupe-circuit, `igor-portail` |
| `nixos/outils.nix` | les petites commandes : `igor-surcouche`, `igor-capture`, `igor-presse-papiers`, `igor-ligne-verrou` |
| `nixos/essai-coupe-circuit.sh` | l'essai des règles du coupe-circuit, dans un réseau isolé |

Le module fournit les outils dont le service a besoin (`notify-send`, `iw`, `pactl`, `loginctl`) ; un outil qui manque n'arrête jamais le service, la valeur manque, c'est tout. **Le nombre de mises à jour en attente manque sous NixOS** : le service le demande à `checkupdates`, qui n'existe que sous Arch ; l'équivalent pour NixOS (la version du système en service, sa date, les versions gardées) reste à écrire.

Vérifier depuis le dépôt, sans rien construire du système :

```sh
cd bureau
nix flake check --no-build
nix eval .#nixosConfigurations.exemple.config.system.build.toplevel.drvPath
nix eval --raw '.#nixosConfigurations.exemple.config.environment.etc."igor/hyprland.lua".text'   # ce que lira Hyprland
```

### La surcouche (Quickshell)

Le dossier `bureau/surcouche/` peut être vide ou absent : le bureau marche sans (un lanceur et des notifications de secours prennent la place). Dès qu'il contient un `shell.qml`, le module le lance au démarrage du bureau (`igor-surcouche`), et les raccourcis d'Igor lui parlent par `quickshell ipc call igor <geste>`, avec les gestes `parler`, `volet`, `lanceur`, `concentration`, `telephone`, `reglages`, `aide`, `ecran`. Pour que le flou de Hyprland passe derrière elle, ses calques doivent porter un nom qui commence par `igor-`.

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
instantanes = "/.snapshots"                   # le dossier des instantanés, s'il vous est lisible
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
 "machine": {"disqueLibre": 50000000000, "disqueTotal": 200000000000, "majs": 3, "instantane": 1700000000000},
 "ligne": "Igor est là"}
```

- `site` : `relie`, `hors_ligne` ou `refuse`. `presence` : `actif`, `verrouille`, `veille` ou `null`. Les heures sont en millisecondes, les tailles en octets.
- Toute valeur inconnue vaut `null` ; `telephone` et `machine` peuvent être `null` en entier.
- `ligne` est une phrase toute faite pour l'écran verrouillé (le lien avec Igor et la concentration, rien d'autre).
- Rien de privé : ni position, ni nom de Wi-Fi, ni pièce, ni texte de notification.
- Un `maj` vieux de plus de deux minutes veut dire que le service ne tourne plus.

**`prise`** (socket Unix, 600) : on envoie une ligne JSON, on reçoit des lignes JSON ; la dernière porte toujours `ok`, puis la connexion se ferme.

| Requête | Réponse |
|---|---|
| `{"commande":"etat"}` | `{"ok":true,"etat":{…comme etat.json…}}` |
| `{"commande":"parler","texte":"…"}` | des lignes `{"texte":"morceau"}`, puis `{"ok":true,"reponse":"…"}` |
| `{"commande":"telephone"}` | `{"ok":true,"telephone":{…,"position":{"lat","lon","accuracy","at"}\|null}}` |
| `{"commande":"telephone","position":true}` | `{"ok":true,"position":{"etat":"fraiche\|ancienne\|hors_ligne","position":{…}\|null}}` |
| `{"commande":"sonner"}` | `{"ok":true,"etat":"sonne\|injoignable"}` |
| `{"commande":"silence"}` | `{"ok":true}` |
| `{"commande":"attente","active":true}` | `{"ok":true,"attente":true}` |
| `{"commande":"concentration"}` | `{"ok":true,"concentration":{"active":false,"jusqua":null}}` |
| `{"commande":"concentration","active":true,"duree":60}` | idem (`duree` : 60 ou 120 ; absente : jusqu'à l'arrêt, 12 h au plus) |
| `{"commande":"concentration","active":false}` | idem |

Erreur : `{"ok":false,"erreur":"…"}` avec `commande_inconnue`, `requete_invalide`, `aucun_telephone`, `hors_ligne`, `refuse`, `pas_le_droit`, `trop_de_demandes`, `igor_indisponible`, `occupe` ou `erreur`. Une requête fait 16 Ko au plus, un texte 2 000 caractères.

La position du téléphone n'est donnée que par la prise, à celui qui la demande ; elle n'est jamais écrite dans `etat.json` ni dans le journal.

## À vérifier sur la machine

Ces points n'ont pas pu être essayés ici. À regarder un par un sur le portable (`igor etat` et `cat $XDG_RUNTIME_DIR/igor/etat.json` aident) :

1. **Verrouillage vu** : verrouillez l'écran ; `presence` doit passer à `verrouille` en 5 secondes. Si elle reste à `actif`, logind n'est pas prévenu par l'écran de verrouillage : ajoutez `processus_verrou = ["hyprlock"]`.
2. **Verrouiller depuis Igor** : le service demande `loginctl lock-session` ; c'est le gardien de veille (hypridle, avec son `lock_cmd`) qui doit lancer l'écran de verrouillage. Sans lui, rien ne se verrouille.
3. **Visio** : ouvrez la caméra, puis un programme qui enregistre le son ; `visio` doit passer à `true`. Un indicateur de volume qui écoute le micro en permanence la laisserait toujours à `true`.
4. **Wi-Fi** : `iw dev` doit montrer une ligne `ssid …` sans mot de passe administrateur.
5. **Notifications** : une notification d'essai envoyée depuis le site doit s'afficher, sans balisage interprété.
6. **Instantanés** : le dossier doit vous être lisible, sinon la date manque.
7. **Batterie** : `batterie` et `enCharge` doivent suivre le chargeur.
8. **Sous NixOS, le service enfermé** : les points 1 à 5 doivent marcher avec `igor.bureau.durcissement = true` (le réglage par défaut). Si l'un d'eux ne marche qu'avec `false`, notez lequel : c'est une ligne de `nixos/service.nix` à desserrer.

## Essais

```sh
cd /chemin/vers/Igor && python3 -m pytest -q bureau/tests
```

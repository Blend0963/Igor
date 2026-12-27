# Le disque chiffré au démarrage : la maison, une clé FIDO2, le mot de passe

Le disque du portable est chiffré (LUKS). Ce module ajoute deux façons de l'ouvrir au démarrage, **sans jamais retirer le mot de passe** :

| Ordre | Voie | Quand | Ce qu'il faut |
|---|---|---|---|
| 1 | **La maison** | portable branché **par câble** au réseau de la maison | la puce du portable (TPM) **et** le serveur Tang de la maison : les deux, sinon rien |
| 2 | **La clé FIDO2** | partout ailleurs | la clé branchée sur le portable, son code, un toucher |
| 3 | **Le mot de passe** | toujours | le mot de passe du disque, celui d'aujourd'hui |

Au démarrage, le portable cherche la maison quelques secondes (cinq sans câble, douze au plus avec un câble). Si elle ne répond pas, il demande la clé FIDO2 ; si la clé n'est pas branchée dans les trente secondes, il demande le mot de passe. Une fois le disque ouvert, **l'ouverture de session demande toujours votre mot de passe de compte** : aucune de ces voies n'ouvre la session.

> **Ce qui est essayé, et ce qui ne l'est pas.** La configuration est évaluée par Nix avec chaque voie. Le véritable initrd a été construit et déballé ; enfermés dedans, les programmes de Clevis ont retrouvé la clé d'un fichier LUKS de test auprès d'un serveur Tang local, seul puis avec une puce simulée ; ils ont échoué, comme prévu, serveur éteint, registre de la puce changé, ou puce remplacée (`essai-demarrage.sh`). **Aucune machine n'a démarré avec ce module, ni vraie ni émulée** : ne sont essayés ni l'ordre des étapes dans un vrai démarrage, ni le réseau de l'initrd (pilote de la prise, obtention d'une adresse, retrait des adresses avant le système), ni une vraie puce, ni une clé FIDO2, ni le démarrage sécurisé. Le passage de la voie 1 à la voie 2 repose sur la lecture du code de systemd (version 262), pas sur un essai. Suivez la marche ci-dessous **dans l'ordre, mot de passe du disque en main** : tant que vous le connaissez, rien de ce qui suit ne peut vous enfermer dehors.

## Ce que chaque voie protège, et ne protège pas

**Le portable volé, éteint, hors de la maison.** Protégé. La maison ne répond pas ; le voleur n'a ni la clé FIDO2 ni son code, ni le mot de passe. Le disque sorti et lu sur une autre machine ne s'ouvre pas davantage : la part de la puce est restée dans le portable.

**Le portable volé avec la clé FIDO2.** Il manque le code de la clé. Une clé FIDO2 se bloque après quelques codes faux de suite (huit, en général). Choisissez un vrai code, pas `1234`. Dès que possible, retirez cette clé du disque (voir « Une clé perdue »).

**La clé FIDO2 perdue, seule.** Elle ne sert à rien sans le portable. Vous démarrez avec la clé de secours, ou le mot de passe, puis vous retirez la clé perdue.

**Le disque seul, ou le réseau de la maison seul.** Protégé, c'est le sens du « les deux » : quelqu'un qui a une copie du disque et un accès au réseau de la maison obtient la part de Tang (Tang répond à qui demande), mais pas celle de la puce.

**Un cambrioleur qui démarre le portable sur le câble de la maison, pendant que la preuve de présence est là.** Le disque **s'ouvre** : c'est exactement ce que la voie de la maison fait. Il arrive devant l'ouverture de session, qui demande votre mot de passe. Ce qui reste entre lui et vos fichiers :

- le mot de passe de votre compte ;
- la ligne de démarrage, que ce module rend non modifiable (sans cela, quelques touches au menu de démarrage donnent une console d'administrateur sur le disque ouvert) ;
- **et rien d'autre, tant que le démarrage sécurisé avec vos propres clés n'est pas en place.** Sans lui, il peut démarrer un autre système sur une clé USB, ou modifier la partie non chiffrée du disque (`/boot`), et demander à la puce et à Tang la clé du disque : la puce ne voit pas la différence, parce que le registre 7 ne décrit alors que « démarrage sécurisé : éteint ». Avec le démarrage sécurisé, vos clés, et un mot de passe sur le BIOS, un autre système change le registre 7 et la puce refuse (voir « Le démarrage sécurisé »).
- Même alors, un attaquant outillé qui tient un portable allumé au disque ouvert a d'autres moyens (lecture de la mémoire, appareil branché avant l'allumage, faille de l'écran d'ouverture de session). La voie de la maison est un confort qui suppose que **la preuve de présence n'est là que quand vous y êtes**. Si vous quittez la maison en la laissant, le portable resté à la maison n'est protégé que par ce qui précède.

**Quelqu'un qui écoute le réseau de la maison au démarrage.** Il voit le portable demander une adresse, puis parler **en clair** au serveur Tang. Ce qui passe ne lui sert à rien : le portable envoie une valeur masquée par un nombre tiré au hasard à chaque fois, Tang répond par un calcul sur cette valeur ; ni la clé du disque ni la part de Tang ne circulent. Il apprend qu'un portable utilise Tang à cette adresse.

**Un autre réseau câblé (hôtel, bureau).** Le portable y demande une adresse (sans donner son nom), puis tente de joindre l'adresse de votre serveur Tang pendant douze secondes au plus. Ce réseau apprend donc cette adresse interne, et rien d'autre. Si une machine de ce réseau répond à cette adresse, elle reçoit la même demande masquée, inutilisable. Aucun nom n'est demandé à un DNS : c'est pour cela que l'adresse s'écrit en chiffres.

**Le Wi-Fi.** Jamais dans l'initrd : il faudrait y écrire le mot de passe du Wi-Fi en clair, sur la partie non chiffrée du disque. À la maison sans câble, c'est la clé FIDO2 ou le mot de passe.

**Le tunnel et le coupe-circuit.** L'initrd tourne avant eux : ils ne sont pas touchés, et rien de ce démarrage ne passe par le tunnel. Pendant ces quelques secondes, le portable parle donc au réseau local hors du tunnel : la demande d'adresse et l'échange avec Tang, rien d'autre (pas d'IPv6, pas de DNS, pas d'heure, pas d'annonce). Les adresses et les routes obtenues sont retirées avant que le système prenne la main (`KeepConfiguration=no`, vérifié dans la configuration produite, pas sur une machine), et le coupe-circuit se charge ensuite comme d'habitude.

**Ce que l'initrd contient.** Aucun secret : ni fichier de clé, ni mot de passe. Les trois voies sont des emplacements dans l'en-tête du disque. L'adresse du serveur Tang, elle, est lisible dans l'initrd et dans `/nix/store`.

## Avant de commencer

- Ayez le **mot de passe du disque** en tête et écrit quelque part hors du portable. Il reste le seul filet.
- Lisez « Revenir en arrière » dans `INSTALLER.md` : démarrer sur la version précédente du système marche toujours (le menu reste, seule la modification de la ligne de démarrage est fermée).
- Le disque doit être en **LUKS2** : `sudo cryptsetup luksDump /dev/VOTRE_PARTITION | head -3` doit dire `Version: 2`. (`lsblk -f` montre la partition, de type `crypto_LUKS`, et sous elle le nom du volume.) En LUKS1, arrêtez-vous là : la conversion est une autre opération, à faire avec une sauvegarde.
- Si l'installateur a créé une partition d'échange chiffrée, il y a deux volumes : mettez le second dans `autresDisques`, sinon il demandera encore le mot de passe.

## 1. Activer le module

Dans `/etc/nixos/igor.nix` (les lignes sont en commentaire dans le fichier d'exemple) :

```nix
  igor.portable.demarrage = {
    enable = true;
    disque = "luks-XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX";  # le nom vu dans hardware-configuration.nix
    cleFido.enable = true;
    maison.enable = true;
    maison.adresse = "http://VOTRE_ADRESSE_TANG:PORT";     # en chiffres
  };
```

Pour que le portable **allumé** joigne le serveur Tang par le câble malgré le coupe-circuit (il en a besoin pour inscrire et pour essayer la voie, pas pour démarrer), ajoutez l'adresse seule, sans `http://` ni port, à `igor.tunnel.reseauLocal`. Vous pourrez la retirer ensuite. (Ce passage par `reseauLocal` est raisonné, pas essayé sur un portable.)

```sh
sudo nixos-rebuild switch --flake /etc/nixos#portable
sudo reboot
```

À ce stade rien n'est inscrit : le démarrage demande le mot de passe comme avant (après quelques secondes à chercher la maison). **Si ce redémarrage se passe mal**, revenez à la version précédente au menu de démarrage.

```sh
sudo igor-demarrage etat
```

montre, pour chaque volume, les emplacements de clé (`Keyslots`) et ce qui y est attaché (`Tokens`). Pour l'instant : un emplacement, le mot de passe. **Notez son numéro** (0, en général) : c'est celui qu'il ne faut jamais effacer.

## 2. Inscrire la clé FIDO2, puis la clé de secours

Vérifiez d'abord que la clé sait faire ce qu'il faut (`hmac-secret`) et qu'elle a un code :

```sh
fido2-token -L                                  # la liste : /dev/hidrawN: … 
fido2-token -I /dev/hidrawN | grep -E '^(extension strings|options):'
```

La ligne `extension strings` doit contenir `hmac-secret` ; la ligne `options` doit contenir `clientPin` (et non `noclientPin`, qui veut dire « pas encore de code »). Sans `hmac-secret`, cette clé ne peut pas ouvrir un disque. Sans code : `fido2-token -S /dev/hidrawN` en pose un. (Une clé branchée après le démarrage est bloquée par USBGuard tant que vous ne l'autorisez pas : « Autoriser cette fois ».)

```sh
sudo igor-demarrage cle
```

C'est `systemd-cryptenroll --fido2-device=auto --fido2-with-client-pin=yes --fido2-with-user-presence=yes` sur chaque volume : il demande le mot de passe du disque, le code de la clé, un toucher. La même clé peut servir à d'autres systèmes : rien n'est partagé entre eux.

Relancez `sudo igor-demarrage etat` et **notez le numéro du nouvel emplacement** avec le nom de la clé (« clé principale : 1 »). Puis débranchez-la, branchez **la seconde clé**, et recommencez : `sudo igor-demarrage cle`, `etat`, notez (« clé de secours : 2 »). Rangez la clé de secours ailleurs que le portable. Sans ces notes, on ne sait plus dire quel emplacement appartient à quelle clé.

**Essayez** : redémarrez sans câble réseau. Le portable dit de brancher la clé ; branchez-la, tapez son code (avec la même disposition de clavier que pour le mot de passe du disque à cet endroit du démarrage), touchez-la. Recommencez avec la clé de secours. Puis une fois sans clé : au bout de trente secondes, le mot de passe est demandé, et il marche.

## 3. Inscrire la maison

À la maison, portable branché par câble, preuve de présence en place :

```sh
sudo igor-demarrage maison
```

C'est `clevis luks bind … sss` avec un seuil de 2 : la puce du portable, liée au registre 7, et le serveur Tang. Il demande le mot de passe du disque, puis affiche l'**empreinte des clés du serveur Tang** et demande si vous lui faites confiance. **Comparez-la** avec celle que le serveur affiche lui-même (`tang-show-keys`, sur le serveur) avant de répondre `y` : c'est le seul moment où un faux serveur pourrait se glisser.

```sh
sudo igor-demarrage essayer   # doit dire « s'ouvre par la maison », sans rien ouvrir
sudo igor-demarrage etat      # notez le numéro de l'emplacement « sss »
```

**Essayez les trois cas**, en redémarrant à chaque fois :

1. câble branché, preuve de présence en place : le disque s'ouvre seul, vous arrivez à l'ouverture de session ;
2. câble branché, preuve de présence retirée : après douze secondes au plus, la clé FIDO2 est demandée ;
3. câble débranché : après cinq secondes, la clé FIDO2 est demandée.

Si le cas 1 ne marche pas alors que `essayer` réussit, le plus probable est la prise réseau. Si le message est « pas de câble réseau », elle s'annonce trop tard : augmentez `igor.portable.demarrage.maison.attenteCable` (cinq secondes par défaut, jamais mesuré sur un vrai portable). Sinon son pilote n'est pas dans l'initrd. Câble branché, `ls -l /sys/class/net/*/device/driver` donne son nom ; ajoutez-le à `igor.portable.demarrage.maison.pilotes`. Le journal du démarrage dit ce que le service a vu : `journalctl -b -u 'igor-demarrage-maison*'`.

## Une clé perdue

Démarrez avec l'autre clé ou le mot de passe, puis effacez l'emplacement de la clé perdue (le numéro noté à l'étape 2) :

```sh
sudo igor-demarrage etat
sudo systemd-cryptenroll --wipe-slot=NUMERO /dev/VOTRE_PARTITION
```

**Relisez le numéro avant de valider** : cette commande efface l'emplacement qu'on lui donne, y compris celui du mot de passe. Si vous n'avez pas noté les numéros, branchez la clé qui vous reste et réinscrivez-la en effaçant toutes les autres clés FIDO2 d'un coup :

```sh
sudo systemd-cryptenroll --wipe-slot=fido2 --fido2-device=auto --fido2-with-client-pin=yes --fido2-with-user-presence=yes /dev/VOTRE_PARTITION
```

Inscrivez ensuite une nouvelle clé de secours (étape 2), et vérifiez par un redémarrage.

## Après une mise à jour du micrologiciel

Une mise à jour du BIOS, des clés du démarrage sécurisé ou de sa liste de révocation (`fwupdmgr update` en apporte) peut changer le registre 7. La puce refuse alors sa part : à la maison, le portable dit « le serveur de la maison répond, mais … ne s'ouvre pas par cette voie » et demande la clé FIDO2. **Rien n'est perdu.** Refaites l'inscription :

```sh
sudo igor-demarrage etat                                    # le numéro de l'emplacement « sss »
sudo clevis luks unbind -d /dev/VOTRE_PARTITION -s NUMERO   # relisez le numéro
sudo igor-demarrage maison
sudo igor-demarrage essayer
```

Une reconstruction de NixOS ou un nouveau noyau ne changent pas le registre 7 : c'est pour cela qu'il a été choisi. Les registres 0, 2, 4, 9, 11 et 12 décrivent le micrologiciel, le chargeur, le noyau et sa ligne de démarrage : y lier la voie la ferait tomber à chaque mise à jour du système.

## Le démarrage sécurisé (à part, recommandé pour la voie de la maison)

Le registre 7 dit « quelles clés ont validé ce qui a démarré ». Il ne vaut que si le démarrage sécurisé est allumé **avec vos propres clés** : alors seul un système signé par vous démarre avec ce registre-là, et la puce refuse sa part à tout autre. Sur NixOS, cela se fait avec **lanzaboote**, qui n'est pas dans ce dépôt et que ce module n'installe pas. Dans les grandes lignes (suivez la documentation de lanzaboote, étape par étape ; **non essayé ici**) :

1. créer vos clés sur le portable (`sbctl create-keys`) ; elles restent sur le disque chiffré ;
2. ajouter lanzaboote à `/etc/nixos/flake.nix` et son module à la liste `modules`, puis dans `igor.nix` : `boot.loader.systemd-boot.enable = lib.mkForce false;` et `boot.lanzaboote = { enable = true; pkiBundle = "/var/lib/sbctl"; };`
3. reconstruire, vérifier que tout est signé (`sbctl verify`), puis dans le BIOS passer en « Setup Mode », inscrire vos clés (`sbctl enroll-keys --microsoft`) et allumer le démarrage sécurisé ;
4. **poser un mot de passe sur le BIOS**, sans quoi le démarrage sécurisé s'éteint en trois touches ;
5. refaire l'inscription de la maison (le registre 7 vient de changer : voir la partie précédente) ;
6. écrire `igor.portable.demarrage.maison.exigerDemarrageSecurise = true;` : le système refusera alors de se construire si lanzaboote est retiré de la configuration.

Avec lanzaboote, la ligne de démarrage fait partie de l'image signée. Tant que tout cela n'est pas fait, relisez « Un cambrioleur… » plus haut : la voie de la maison reste un confort, pas une protection contre quelqu'un qui a le portable **et** la maison.

## Ce que le serveur Tang de la maison doit garantir

Le serveur Tang n'est pas dans ce dépôt. Côté portable, « Tang répond » veut dire « je suis à la maison et la preuve de présence est là » : c'est donc au serveur de tenir cette promesse.

- **Il ne répond que quand la preuve de présence est là**, et s'arrête dès qu'elle disparaît. Tang ne sait pas qui lui parle et ne tient pas de registre par client : toute machine qui le joint obtient sa part.
- **Il n'est joignable que du réseau local câblé.** Jamais par le tunnel, jamais depuis Internet, pas depuis un réseau d'invités : s'il répondait par le tunnel, le portable (ou une copie de son disque avec sa puce) serait « à la maison » partout. Le pare-feu doit le garantir, pas seulement l'adresse d'écoute.
- **Ses clés se sauvegardent**, comme un secret : si elles sont perdues, la voie de la maison est morte pour tous les portables (il reste la clé FIDO2 et le mot de passe, puis une nouvelle inscription). Si elles sont volées, la voie de la maison ne repose plus que sur la puce du portable : changez-les.
- **Changer ses clés** (`tangd-rotate-keys`) : les anciennes sont gardées de côté et servent encore aux portables déjà inscrits. Refaites l'inscription sur chaque portable (comme après une mise à jour du micrologiciel), en comparant la nouvelle empreinte, puis supprimez les anciennes clés du serveur.
- **Son adresse ne change pas** : elle est écrite dans l'en-tête du disque au moment de l'inscription, et dans `igor.nix`. Si elle change, corrigez `igor.nix` et refaites l'inscription.
- Il parle en `http`, c'est le protocole de Tang : voir « Quelqu'un qui écoute » plus haut.

## Désactiver

`igor.portable.demarrage.enable = false;` puis reconstruire : le démarrage redevient celui d'avant, au mot de passe. Les inscriptions restent dans l'en-tête du disque sans servir ; pour les retirer, `systemd-cryptenroll --wipe-slot=NUMERO` (clés) et `clevis luks unbind` (maison), en relisant chaque numéro.

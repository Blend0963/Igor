# Le disque chiffré au démarrage : la maison, une clé FIDO2, le mot de passe

> # À lire avant tout
>
> **La voie de la maison ouvre le disque à quiconque tient le portable pendant que le serveur Tang de la maison répond.** Elle ne protège que si la preuve de présence n'est là que quand vous y êtes, et si personne d'autre que vous ne peut joindre ce serveur.
>
> **Pas de voie de la maison sans démarrage sécurisé (Secure Boot) à vos propres clés ET mot de passe sur le BIOS.** Sans eux, cinq minutes seul avec le portable, n'importe où, suffisent à prendre la part de la puce pour toujours, ou à piéger le démarrage pour qu'il livre la clé du disque à votre retour à la maison. Le module refuse donc de l'activer sans démarrage sécurisé, et la commande d'inscription vérifie qu'il est réellement allumé.
>
> **Portable volé, ou perdu de vue : retirez la preuve de présence et supprimez la clé du serveur Tang** (voir « Le portable volé »).
>
> **N'effacez jamais un emplacement du disque par son numéro.** Ce guide ne le demande nulle part.

Le disque du portable est chiffré (LUKS). Ce module ajoute deux façons de l'ouvrir au démarrage, **sans jamais retirer le mot de passe** :

| Ordre | Voie | Quand | Ce qu'il faut |
|---|---|---|---|
| 1 | **La maison** | portable branché **par câble** au réseau de la maison | la puce du portable (TPM) **et** le serveur Tang de la maison : les deux, sinon rien |
| 2 | **La clé FIDO2** | partout ailleurs | la clé branchée sur le portable, son code, un toucher |
| 3 | **Le mot de passe** | toujours | le mot de passe du disque, celui d'aujourd'hui |

Au démarrage, le portable cherche la maison quelques secondes (cinq sans câble, douze au plus avec un câble). Qu'elle ait répondu ou non, il **ferme ensuite la porte derrière lui** : il écrit dans un registre de la puce (le 15), ce qui rend la part de la puce inutilisable jusqu'au prochain démarrage, et il coupe le réseau. Alors seulement il demande la clé FIDO2 ; si elle n'est pas branchée dans les trente secondes, le mot de passe. Une fois le disque ouvert, **l'ouverture de session demande toujours votre mot de passe de compte** : aucune de ces voies n'ouvre la session.

La clé FIDO2 et le mot de passe peuvent s'utiliser seuls, sans la voie de la maison et sans démarrage sécurisé.

> **Ce qui est essayé, et ce qui ne l'est pas.** La configuration est évaluée par Nix avec chaque voie. Le véritable initrd a été construit et déballé ; enfermés dedans, les programmes de Clevis ont retrouvé la clé d'un fichier LUKS de test auprès d'un serveur Tang local et d'une puce simulée, inscrits par la commande `igor-demarrage maison` elle-même. Ils ont échoué, comme prévu : serveur éteint, registre 7 différent, puce remplacée, et **dès que le service qui ferme la porte a tourné** (`essai-demarrage.sh`). **Aucune machine n'a démarré avec ce module, ni vraie ni émulée** : ne sont essayés ni l'ordre des étapes dans un vrai démarrage (en particulier, que la porte se ferme bien avant la demande de clé), ni le réseau de l'initrd (pilote de la prise, adresse, coupure), ni une vraie puce, ni une clé FIDO2, ni le démarrage sécurisé (lanzaboote est évalué, pas construit). Le passage de la voie 1 à la voie 2 repose sur la lecture du code de systemd (version 262). Suivez la marche ci-dessous **dans l'ordre, mot de passe du disque en main** : tant que vous le connaissez, rien de ce qui suit ne peut vous enfermer dehors.

## Ce que chaque voie protège, et ne protège pas

Tout ce qui suit suppose, pour la voie de la maison, le démarrage sécurisé à vos clés et un mot de passe sur le BIOS. Le dernier paragraphe dit ce qui reste sans eux.

**Le mot de passe du disque compte plus que tout le reste.** Sur un disque volé, on peut l'essayer sans fin, hors du portable. Qu'il soit long.

**Le portable volé, éteint, hors de la maison.** Le voleur n'a ni la clé FIDO2 ni son code, ni le mot de passe. Le disque sorti et lu ailleurs ne s'ouvre pas : la part de la puce est restée dans le portable, et la puce ne la donne qu'au système signé par vous, au tout début de son démarrage. **Mais la voie de la maison de ce portable reste valable tant que la clé du serveur Tang existe** : s'il revient à portée de votre réseau, ou si quelqu'un lui relaie le serveur, le disque s'ouvre. Voir « Le portable volé ».

**Le portable volé avec la clé FIDO2.** Il manque le code de la clé. Une clé FIDO2 se bloque après quelques codes faux de suite (huit, en général). Choisissez un vrai code, pas `1234`. Retirez cette clé du disque dès que possible, si le portable vous revient (voir « Une clé perdue »).

**La clé FIDO2 perdue, seule.** Elle ne sert à rien sans le portable. Vous démarrez avec la clé de secours, ou le mot de passe, puis vous la retirez.

**Une copie du disque et un accès au réseau de la maison, sans le portable.** Protégé : Tang répond à qui demande, mais la part de la puce manque.

**Un cambrioleur qui démarre le portable sur le câble de la maison, pendant que la preuve de présence est là.** Le disque **s'ouvre** : c'est exactement ce que fait la voie de la maison. Il arrive devant l'ouverture de session. Ce qui reste entre lui et vos fichiers :

- le mot de passe de votre compte ;
- le démarrage sécurisé et le mot de passe du BIOS : il ne peut ni démarrer un autre système, ni remplacer l'initrd, ni modifier la ligne de démarrage (les variantes faciles) ;
- la porte fermée : s'il remplace le disque par un faux, dont il connaît le mot de passe, pour que votre initrd signé passe la main à son système, la part de la puce n'est déjà plus disponible (essayé avec une puce simulée ; l'ordre réel des étapes au démarrage n'est pas essayé) ;
- et c'est tout. Un attaquant outillé qui tient un portable allumé, disque ouvert, a d'autres moyens : lecture de la mémoire, appareil branché avant l'allumage, faille de l'écran d'ouverture de session. **La voie de la maison est un confort.** Si vous quittez la maison en y laissant la preuve de présence, le portable resté là n'est protégé que par ce qui précède.

**Une fois le système lancé**, plus rien ne peut reprendre la clé du disque par la voie de la maison, pas même un programme administrateur (essayé avec une puce simulée). C'est voulu, et c'est pour cela que cette voie ne se vérifie que par un redémarrage.

**Le portable rendu, ou retrouvé, après avoir quitté vos mains.** Avec le démarrage sécurisé et le mot de passe du BIOS, ce qui démarre est vérifié : un initrd remplacé ne démarre pas (d'après la documentation de lanzaboote, non essayé ici). Regardez tout de même, avant de le brancher au câble de la maison, que le démarrage sécurisé est toujours allumé (`bootctl status`, ligne « Secure Boot ») et que le BIOS demande toujours son mot de passe. Dans le doute : mot de passe du disque, loin du câble de la maison, puis « Après une mise à jour du micrologiciel » pour refaire l'inscription.

**Quelqu'un qui écoute le réseau de la maison au démarrage.** Il voit le portable demander une adresse, puis parler **en clair** au serveur Tang. Ce qui passe ne lui sert à rien : le portable envoie une valeur masquée par un nombre tiré au hasard à chaque fois, Tang répond par un calcul sur cette valeur ; ni la clé du disque ni la part de Tang ne circulent.

**Tout appareil du réseau de la maison** peut interroger Tang comme le portable, ou le relayer vers l'extérieur. Ce qui prouve « la maison », ce n'est pas le câble, c'est la clé de Tang. Un appareil compromis n'obtient que la part de Tang ; il lui manque celle de la puce.

**Un autre réseau câblé (hôtel, bureau).** Le portable y demande une adresse, puis tente de joindre l'adresse de votre serveur Tang pendant douze secondes au plus. Ce réseau voit : l'adresse matérielle de la prise réseau, cette adresse interne, et, si une machine y répond à cette adresse, l'identifiant de la clé de votre serveur Tang (une valeur stable, qui reconnaît ce portable d'un réseau à l'autre) avec une demande masquée inutilisable. Il ne peut pas faire ouvrir le disque : il lui faudrait la clé privée de Tang. Un faux serveur ne peut que retarder le démarrage de douze secondes. Aucun nom n'est demandé à un DNS : c'est pour cela que l'adresse s'écrit en chiffres.

**Le Wi-Fi.** Jamais dans l'initrd : il faudrait y écrire le mot de passe du Wi-Fi en clair, sur la partie non chiffrée du disque. À la maison sans câble, c'est la clé FIDO2 ou le mot de passe.

**Le tunnel et le coupe-circuit.** L'initrd tourne avant eux : ils ne sont pas touchés, et rien de ce démarrage ne passe par le tunnel. Le portable parle donc au réseau local hors du tunnel : la demande d'adresse et l'échange avec Tang, rien d'autre (pas d'IPv6, pas de DNS, pas d'heure, pas d'annonce). Ce réseau est coupé dès que la maison a répondu ou que le délai est passé, avant la demande de clé ou de mot de passe ; ce qui en resterait est retiré avant que le système prenne la main (`KeepConfiguration=no`), et le coupe-circuit se charge ensuite comme d'habitude. Cette coupure et ce retrait sont lus dans la configuration produite, **pas essayés sur une machine** : au premier vrai démarrage, regardez `ip addr` dès la session ouverte, câble branché.

**Ce que l'initrd contient.** Aucun secret : ni fichier de clé, ni mot de passe. Les trois voies sont des emplacements dans l'en-tête du disque. L'adresse du serveur Tang, elle, est lisible dans l'initrd et dans `/nix/store`.

**Sans démarrage sécurisé** (si vous écrivez `maison.exigerDemarrageSecurise = false`, ce que ce guide déconseille) : le registre 7 ne dit plus que « démarrage sécurisé éteint », quel que soit le système démarré. Quiconque a le portable cinq minutes démarre une clé USB, copie l'en-tête du disque et fait sortir la part de la puce, une fois pour toutes ; il ne lui manque plus qu'un échange avec Tang, depuis n'importe quel appareil qui le joint, sans le portable. Ou bien il remplace l'initrd (la partition `/boot` n'est ni chiffrée ni vérifiée), et c'est votre propre démarrage à la maison qui lui livre la clé, sans aucun geste de votre part. Les lignes « protégé » ci-dessus ne valent alors plus.

## Avant de commencer

- Ayez le **mot de passe du disque** en tête et écrit quelque part hors du portable. Il reste le seul filet.
- Lisez « Revenir en arrière » dans `INSTALLER.md` : démarrer sur la version précédente du système marche toujours (le menu reste, seule la modification de la ligne de démarrage est fermée).
- Le disque doit être en **LUKS2** : `sudo cryptsetup luksDump /dev/VOTRE_PARTITION | head -3` doit dire `Version: 2`. (`lsblk -f` montre la partition, de type `crypto_LUKS`, et sous elle le nom du volume.) En LUKS1, arrêtez-vous là : la conversion est une autre opération, à faire avec une sauvegarde.
- Si l'installateur a créé une partition d'échange chiffrée, il y a deux volumes : mettez le second dans `autresDisques`, sinon il demandera encore le mot de passe.

## 1. Activer le module, avec la clé FIDO2 seulement

Dans `/etc/nixos/igor.nix` (les lignes sont en commentaire dans le fichier d'exemple) :

```nix
  igor.portable.demarrage = {
    enable = true;
    disque = "luks-XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX";  # le nom vu dans hardware-configuration.nix
    cleFido.enable = true;
  };
```

```sh
sudo nixos-rebuild switch --flake /etc/nixos#portable
sudo reboot
```

Rien n'est encore inscrit : le démarrage demande le mot de passe comme avant. **Si ce redémarrage se passe mal**, revenez à la version précédente au menu de démarrage.

```sh
sudo igor-demarrage etat
```

montre, pour chaque volume, les emplacements de clé (`Keyslots`) et ce qui y est attaché (`Tokens`). Pour l'instant : un emplacement, le mot de passe.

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

Débranchez-la, branchez **la seconde clé**, et recommencez : `sudo igor-demarrage cle`. Rangez la clé de secours ailleurs que le portable. Puis :

```sh
sudo igor-demarrage mot-de-passe   # le mot de passe du disque ouvre toujours
```

**Essayez** : redémarrez. Le portable dit de brancher la clé ; branchez-la, tapez son code (avec la même disposition de clavier que pour le mot de passe du disque à cet endroit du démarrage), touchez-la. Recommencez avec la clé de secours. Puis une fois sans clé : au bout de trente secondes, le mot de passe est demandé, et il marche.

Vous pouvez vous arrêter ici. La suite n'est que pour la voie de la maison.

## 3. Le démarrage sécurisé (obligatoire pour la voie de la maison)

Le registre 7 de la puce dit « quelles clés ont validé ce qui a démarré ». Il ne vaut que si le démarrage sécurisé est allumé **avec vos propres clés** : alors seul un système signé par vous démarre avec ce registre-là. Sur NixOS, cela se fait avec **lanzaboote**, que le flake d'Igor apporte (version figée), derrière une option éteinte par défaut. **Rien de cette partie n'a été essayé ici** (lanzaboote est seulement évalué) : suivez aussi sa propre documentation, et gardez le mot de passe du disque sous la main.

1. Créez vos clés. Elles restent sur le disque chiffré, dans `/var/lib/sbctl` :

   ```sh
   sudo nix run nixpkgs#sbctl -- create-keys
   ```

2. Dans `igor.nix`, puis reconstruisez :

   ```nix
     igor.portable.demarrage.demarrageSecurise.enable = true;
   ```

   ```sh
   sudo nixos-rebuild switch --flake /etc/nixos#portable
   sudo sbctl verify        # les fichiers de démarrage doivent être signés
   ```

   lanzaboote remplace systemd-boot ; le menu des versions reste le même. La première construction compile lanzaboote : c'est long.

3. Redémarrez dans le BIOS (F2 à l'allumage) : mettez le démarrage sécurisé en mode d'installation des clés (« Setup Mode », sur un Framework : effacer les clés du démarrage sécurisé). Démarrez, puis :

   ```sh
   sudo sbctl enroll-keys --microsoft
   sudo reboot
   ```

   `--microsoft` garde aussi les clés de Microsoft : certains composants du portable en ont besoin pour s'allumer. Au redémarrage, vérifiez dans le BIOS que le démarrage sécurisé est allumé.

4. **Posez un mot de passe sur le BIOS.** Sans lui, le démarrage sécurisé s'éteint en trois touches.

5. Vérifiez : `bootctl status` doit dire `Secure Boot: enabled (user)`.

Si le portable ne démarre plus : éteignez le démarrage sécurisé dans le BIOS, démarrez (mot de passe du disque), et reprenez.

## 4. Inscrire la maison

Ajoutez dans `igor.nix` :

```nix
  igor.portable.demarrage.maison.enable = true;
  igor.portable.demarrage.maison.adresse = "http://VOTRE_ADRESSE_TANG:PORT";   # en chiffres, une adresse du réseau local
```

Sans l'étape 3 dans la configuration, la reconstruction est refusée. Pour que le portable **allumé** joigne le serveur Tang par le câble malgré le coupe-circuit (il en a besoin pour inscrire, pas pour démarrer), ajoutez l'adresse seule, sans `http://` ni port, à `igor.tunnel.reseauLocal` ; vous la retirerez ensuite. (Ce passage par `reseauLocal` est raisonné, pas essayé sur un portable.) Reconstruisez et redémarrez.

À la maison, portable branché par câble, preuve de présence en place :

```sh
sudo igor-demarrage maison
```

La commande **refuse si le démarrage sécurisé n'est pas allumé** sur le portable. Sinon c'est `clevis luks bind … sss` avec un seuil de 2 : la puce du portable, liée au registre 7 tel qu'il est à cet instant et au registre 15 vierge, et le serveur Tang. Elle demande le mot de passe du disque, puis affiche l'**empreinte des clés du serveur Tang** et demande si vous lui faites confiance. **Comparez-la** avec celle que le serveur affiche lui-même (`tang-show-keys`, sur le serveur) avant de répondre `y` : c'est le seul moment où un faux serveur pourrait se glisser.

```sh
sudo igor-demarrage essayer        # Tang répond, la voie est inscrite ; rien de plus ne se vérifie sans redémarrer
sudo igor-demarrage mot-de-passe   # le mot de passe du disque ouvre toujours
```

**Essayez les trois cas**, en redémarrant à chaque fois :

1. câble branché, preuve de présence en place : le disque s'ouvre seul, vous arrivez à l'ouverture de session ;
2. câble branché, preuve de présence retirée : après douze secondes au plus, la clé FIDO2 est demandée ;
3. câble débranché : après cinq secondes, la clé FIDO2 est demandée.

Le journal du démarrage dit ce que les services ont vu : `journalctl -b -u 'igor-demarrage-*'`. Il doit contenir « la voie de la maison est fermée jusqu'au prochain démarrage » ; s'il dit que le registre 15 n'a pas pu être écrit, désactivez la voie de la maison et signalez-le. Si le cas 1 échoue avec « pas de câble réseau », la prise s'annonce trop tard : augmentez `igor.portable.demarrage.maison.attenteCable` (cinq secondes par défaut, jamais mesuré sur un vrai portable). Si c'est « ne répond pas », son pilote n'est peut-être pas dans l'initrd : câble branché, `ls -l /sys/class/net/*/device/driver` donne son nom, à ajouter à `igor.portable.demarrage.maison.pilotes`.

**Quand tout marche, retirez les anciennes versions du système** : celles d'avant ce module sont signées elles aussi, mais ne ferment pas la porte.

```sh
sudo nix-collect-garbage -d
sudo nixos-rebuild switch --flake /etc/nixos#portable
```

Le menu de démarrage ne propose alors plus que la version courante : vous perdez le retour aux versions d'avant, pas à celles qui suivront.

## Une clé FIDO2 perdue

Démarrez avec l'autre clé ou le mot de passe. Branchez **la clé qui vous reste**, et réinscrivez-la en effaçant toutes les autres clés FIDO2 d'un coup :

```sh
sudo systemd-cryptenroll --wipe-slot=fido2 --fido2-device=auto --fido2-with-client-pin=yes --fido2-with-user-presence=yes /dev/VOTRE_PARTITION
sudo igor-demarrage mot-de-passe
```

`--wipe-slot=fido2` ne touche qu'aux clés FIDO2 : ni au mot de passe, ni à la voie de la maison. **N'utilisez jamais `--wipe-slot=` suivi d'un numéro** : cette forme efface n'importe quel emplacement sans rien demander, mot de passe compris. Inscrivez ensuite une nouvelle clé de secours (étape 2), et vérifiez par un redémarrage.

## Le portable volé

L'inscription de la maison est sur le disque volé : vous ne pouvez plus la retirer. Elle reste valable tant que la clé du serveur Tang existe.

1. **Retirez la preuve de présence** tout de suite : Tang ne répond plus à personne.
2. **Supprimez la clé du serveur Tang**, et créez-en une nouvelle. La changer ne suffit pas : `tangd-rotate-keys` garde l'ancienne de côté, et elle sert encore. Il faut effacer les fichiers de l'ancienne clé, y compris dans vos sauvegardes si elles sont à portée.
3. Refaites l'inscription des autres portables (`sudo igor-demarrage retirer-maison`, puis `sudo igor-demarrage maison`).
4. Si la clé FIDO2 est partie avec le portable, retirez-la de vos autres systèmes aussi.

## Après une mise à jour du micrologiciel

Une mise à jour du BIOS, des clés du démarrage sécurisé ou de sa liste de révocation (`fwupdmgr update` en apporte) peut changer le registre 7. La puce refuse alors sa part : à la maison, le portable dit « le serveur de la maison répond, mais … ne s'ouvre pas par cette voie » et demande la clé FIDO2. **Rien n'est perdu.** Refaites l'inscription, à la maison :

```sh
sudo igor-demarrage retirer-maison   # ne retire que la voie de la maison
sudo igor-demarrage maison
sudo igor-demarrage mot-de-passe
```

Puis vérifiez par un redémarrage. Une reconstruction de NixOS ou un nouveau noyau ne changent pas le registre 7 : c'est pour cela qu'il a été choisi. Les registres 0, 2, 4, 9, 11 et 12 décrivent le micrologiciel, le chargeur, le noyau et sa ligne de démarrage : y lier la voie la ferait tomber à chaque mise à jour du système.

## Ce que le serveur Tang de la maison doit garantir

Le serveur Tang n'est pas dans ce dépôt. Côté portable, « Tang répond » veut dire « je suis à la maison et la preuve de présence est là » : c'est donc au serveur de tenir cette promesse.

- **Il ne répond que quand la preuve de présence est là**, et s'arrête dès qu'elle disparaît. Tang ne sait pas qui lui parle et ne tient pas de registre par client : toute machine qui le joint obtient sa part.
- **Il n'est joignable que du réseau local câblé, et du moins d'appareils possible.** Jamais par le tunnel, jamais depuis Internet, pas depuis un réseau d'invités ni celui des objets connectés : s'il répondait par le tunnel, le portable serait « à la maison » partout ; et tout appareil qui le joint peut le relayer. Le pare-feu doit le garantir, pas seulement l'adresse d'écoute.
- **Ses clés se sauvegardent**, comme un secret : si elles sont perdues, la voie de la maison est morte pour tous les portables (il reste la clé FIDO2 et le mot de passe, puis une nouvelle inscription). Si elles sont volées, la voie de la maison ne repose plus que sur la puce du portable : changez-les.
- **Changer ses clés** (`tangd-rotate-keys`) : les anciennes sont gardées de côté et servent encore aux portables déjà inscrits. Refaites l'inscription sur chaque portable (comme après une mise à jour du micrologiciel), en comparant la nouvelle empreinte, puis **supprimez** les anciennes clés du serveur. Tant qu'une ancienne clé existe, tout disque inscrit avec elle reste ouvrable : après un vol, c'est la suppression qui compte (voir « Le portable volé »).
- **Son adresse ne change pas** : elle est écrite dans l'en-tête du disque au moment de l'inscription, et dans `igor.nix`. Si elle change, corrigez `igor.nix` et refaites l'inscription.
- Il parle en `http`, c'est le protocole de Tang : voir « Quelqu'un qui écoute » plus haut.

## Désactiver

`igor.portable.demarrage.maison.enable = false;` (ou `enable = false;` pour tout le module), puis reconstruire : le démarrage redevient celui d'avant. Les inscriptions restent dans l'en-tête du disque sans servir ; pour les retirer : `sudo igor-demarrage retirer-maison` (la maison) et `sudo systemd-cryptenroll --wipe-slot=fido2 /dev/VOTRE_PARTITION` (toutes les clés FIDO2), puis `sudo igor-demarrage mot-de-passe`.

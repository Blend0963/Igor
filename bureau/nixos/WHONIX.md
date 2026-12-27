# Whonix sur le portable : le navigateur Tor jetable

Ce guide accompagne `whonix.nix`. Il sert à avoir, sur le portable, l'équivalent des « disposables » Whonix de Qubes :

- la **vraie Whonix-Gateway** (l'image KVM officielle), qui fait passer tout ce qu'elle reçoit par Tor ;
- de **vraies Whonix-Workstation jetables**, avec Tor Browser : chacune naît d'un modèle qui n'est que lu, n'écrit qu'en mémoire, ne peut joindre que la passerelle, et disparaît quand vous fermez sa fenêtre.

**État, franchement.** Rien de ceci n'a démarré sur un vrai portable : là où ce module a été écrit, il n'y avait ni KVM ni image de Whonix, et le site de Whonix n'était pas joignable. Ce qui a été essayé et ce qui ne l'a pas été est dit [plus bas](#ce-qui-est-essayé-ce-qui-ne-lest-pas). Tout ce qui est marqué **« à vérifier sur le site officiel »** est écrit de mémoire : lisez-le sur le site avant de vous y fier.

## Ce que cela protège, ce que cela ne protège pas

**Ce que cela protège.**

- Le site que vous visitez dans le poste jetable voit une sortie de Tor, pas l'adresse de la maison.
- Le poste jetable ne peut joindre **que la passerelle** : ni le portable, ni le réseau de la maison, ni Internet directement, ni un autre poste. Si la passerelle est arrêtée, il n'a aucun réseau.
- La passerelle ne sort **que par le tunnel de la maison**, et dans le tunnel, que vers des adresses publiques (jamais vers le réseau de la maison, jamais vers le portable). Tunnel coupé : rien ne sort, Tor non plus. Le coupe-circuit n'est pas modifié.
- Rien de ce que fait le poste ne reste : pas de disque à lui, seulement une surcouche en mémoire, perdue à l'arrêt. Aucun dossier partagé, pas de presse-papiers ni de son (sauf si vous les demandez), jamais de transfert de fichiers.
- Chaque machine est un QEMU lancé sous un compte sans droits qui lui est propre, dans un bac : il ne voit ni votre dossier personnel, ni vos clés, ni la prise et les réglages d'Igor.
- Igor n'y touche pas : ni son service ni le site ne lancent ces machines, et aucun ordre à distance n'y mène.

**Ce que cela ne protège pas.**

- **Tor passe par-dessus le tunnel de la maison.** Le premier relais Tor (le « garde ») voit l'adresse de la maison, comme il verrait celle de n'importe quel abonné. Votre fournisseur d'accès voit que la maison parle à Tor.
- **Ce n'est pas Qubes.** Toutes les machines partagent le noyau du portable (KVM). Une faille de KVM ou du noyau sort de tout. Une faille de QEMU donne un compte sans droits, enfermé, mais sur le portable lui-même. Qubes met un hyperviseur entre les deux ; ici non.
- **Votre session peut tout ce que vous pouvez.** Tout programme lancé dans votre session à l'écran peut démarrer un poste, et ouvrir la fenêtre d'une machine en marche (la voir, y taper). Un programme malveillant dans votre session n'est donc pas tenu à l'écart.
- **La mémoire peut être écrite sur le disque** si le portable a un espace d'échange (« swap ») : la surcouche du poste et sa mémoire peuvent s'y retrouver. À vérifier sur votre portable (`swapon --show`) : pas d'espace d'échange, ou chiffré.
- **Le modèle n'est pas jetable** : ce que vous y installez pendant une mise à jour reste dans tous les postes suivants.
- **Ce que vous faites dans le poste vous regarde** : se connecter à un compte à votre nom par Tor vous identifie auprès de ce site.
- **Un seul poste à la fois, par défaut** : tous naissent du même modèle, avec la même adresse fixe, et deux machines à la même adresse se gênent.

## Ce qu'il faut

- Un processeur avec la virtualisation activée (`ls /dev/kvm` doit répondre).
- **De la mémoire** : 1280 Mio pour la passerelle, 2048 Mio pour un poste (valeurs conseillées **à vérifier sur le site officiel**), plus ce que le poste écrit, jusqu'à 4 Gio, en mémoire aussi. Comptez 8 Gio libres pour être à l'aise ; 16 Gio de mémoire sur le portable.
- De la place sur le disque : les deux images, quelques Gio chacune une fois rangées (elles grossissent avec les mises à jour).
- Le tunnel de la maison et son coupe-circuit (`igor.tunnel.enable`, `igor.tunnel.coupeCircuit`) : le module refuse de se construire sans eux.

## 1. Activer

Dans votre `igor.nix` (c'est déjà dans l'exemple) :

```nix
igor.portable.whonix.enable = true;
# igor.portable.whonix.pressePapiers = true;   # le copier-coller avec les machines Whonix (fermé par défaut)
# igor.portable.whonix.son = true;             # le son, en sortie seulement (coupé par défaut)
# igor.portable.whonix.memoirePoste = 4096;
```

Puis `sudo nixos-rebuild switch --flake /etc/nixos#portable`, et **fermez puis rouvrez votre session** (votre compte entre dans le groupe qui a le droit d'ouvrir la fenêtre des machines).

Tant que les images ne sont pas installées, rien ne démarre : les commandes vous le disent.

## 2. Télécharger et vérifier les images (c'est vous qui le faites)

Les images ne sont ni dans ce dépôt ni fabriquées par Nix. Ce dépôt ne contient **ni adresse de fichier ni empreinte de clé**, exprès : une empreinte recopiée ici ne vaudrait rien. Lisez-les sur le site.

1. Allez sur le **site officiel de Whonix** (whonix.org), à la page de la version **KVM**. Téléchargez l'archive et sa signature. *À vérifier sur le site officiel* : le nom exact du fichier (de mémoire, une archive `Whonix-…​.Intel_AMD64.qcow2.libvirt.xz` et sa signature `.asc`), et l'adresse.
2. **Vérifiez la signature.** Récupérez la clé de signature indiquée sur la page de vérification du site (*à vérifier sur le site officiel* : laquelle ; de mémoire, la version KVM est signée par une clé propre à son mainteneur, différente de celle des autres versions). Puis, par exemple :

   ```sh
   gpg --import la-cle-telechargee.asc
   gpg --fingerprint                       # comparez l'empreinte, caractère par caractère, avec celle du site
   gpg --verify-options show-notations --verify Whonix-….libvirt.xz.asc Whonix-….libvirt.xz
   ```

   Il faut lire « Good signature » (« Bonne signature ») **et** que l'empreinte affichée soit celle du site. Contrôlez l'empreinte par un second chemin si vous le pouvez (une autre connexion, une autre machine). Le site explique aussi comment lire la date et le nom de fichier inscrits dans la signature : faites-le, cela écarte une ancienne version resservie.
3. **Décompressez** l'archive dans un dossier vide :

   ```sh
   mkdir ~/whonix && cd ~/whonix && tar -xvf ~/Téléchargements/Whonix-….libvirt.xz
   ```

   Vous devez y trouver deux images `.qcow2`, une « Gateway » et une « Workstation » (*à vérifier sur le site officiel* : leurs noms, et s'il y a désormais une seule image pour les deux rôles), avec des fichiers `.xml` pour libvirt. Les `.xml` ne servent pas ici : ce module n'utilise pas libvirt.

## 3. Installer les images

```sh
sudo igor-whonix-installer passerelle ~/whonix/Whonix-Gateway-….qcow2
sudo igor-whonix-installer poste      ~/whonix/Whonix-Workstation-….qcow2
igor-whonix etat
```

La commande copie l'image dans `/var/lib/igor/whonix/`, lui donne ses droits, et refuse une image qui s'appuierait sur un autre fichier du portable. Elle **ne vérifie pas la signature** : c'est l'étape 2, et c'est vous. Vous pouvez ensuite effacer `~/whonix`.

Les droits, une fois rangé : le dossier est à root ; l'image de la passerelle n'est lisible et inscriptible que par le compte de la passerelle ; le modèle du poste est **lu** par le compte des postes jetables, et n'est inscriptible que par un troisième compte, celui de la mise à jour.

## 4. Premier démarrage

```sh
igor-whonix demarrer      # la passerelle
igor-whonix ecran         # sa fenêtre : laissez-la finir son premier démarrage, et faites sa mise à jour (étape 6)
```

Puis le **modèle** du poste, une première fois, pour le mettre à jour et vérifier que Tor Browser y est (étape 6) : `igor-whonix modele`.

## 5. Tous les jours

- **Lanceur : « Navigateur Tor jetable »**, ou `igor-jetable-tor`. La passerelle démarre si elle ne tourne pas (Tor met une à deux minutes à se connecter la première fois), un poste neuf démarre, sa fenêtre s'ouvre. Lancez-y Tor Browser.
- **Fermer la fenêtre détruit le poste.** Éteindre le poste de l'intérieur aussi.
- `igor-whonix etat` dit ce qui tourne ; `igor-whonix arreter` détruit les postes et éteint la passerelle (proprement : son disque est gardé, avec l'état de Tor et ses gardes). La passerelle n'est jamais jetable et ne démarre jamais toute seule au démarrage du portable.
- Aucune de ces commandes ne demande de mot de passe depuis votre session à l'écran ; ailleurs (une connexion à distance, un service), c'est le mot de passe d'administrateur.

**Un lien ne se passe pas par la commande** (`--lien` n'existe pas). Pour le faire proprement, il faudrait un petit programme dans le poste qui le reçoive ; il n'y en a pas, et l'on n'en ajoute pas à l'image officielle. Tapez le lien dans Tor Browser, ou activez `pressePapiers` et collez-le (en sachant ce que cela ouvre : le poste peut alors lire ce que vous copiez sur le bureau).

**Plusieurs postes à la fois** (`igor.portable.whonix.postes`, jusqu'à 4) : possible seulement si chaque poste a une adresse différente, ce que l'image officielle ne fait pas d'elle-même (de mémoire, adresse fixe : *à vérifier sur le site officiel*, qui explique aussi comment en changer). Les postes sont de toute façon isolés entre eux.

## 6. Mettre à jour

À faire régulièrement : c'est la mise à jour qui tient Tor et Tor Browser à l'abri des failles connues.

- **La passerelle** : `igor-whonix demarrer`, `igor-whonix ecran`, puis dans son terminal la commande de mise à jour de Whonix (*à vérifier sur le site officiel* ; de mémoire `upgrade-nonroot`, ou `sudo apt update && sudo apt full-upgrade`).
- **Le modèle du poste** : `igor-whonix modele`. La commande demande le **mot de passe d'administrateur**, refuse s'il reste un poste jetable ouvert, et ouvre le modèle **en écriture** (le titre de la fenêtre le dit). N'y faites que la mise à jour du système et celle de Tor Browser (*à vérifier sur le site officiel* ; de mémoire `update-torbrowser`), puis **éteignez-le** depuis son menu, ou fermez la fenêtre (il s'éteint proprement). N'y naviguez pas : ce qui s'y passe reste.
- **Une nouvelle version majeure de Whonix** : téléchargez, vérifiez, puis `sudo igor-whonix-installer poste <fichier> --remplacer` (sans regret : le modèle ne contient rien à vous) et `sudo igor-whonix-installer passerelle <fichier> --remplacer` (la passerelle y perd son état : Tor repart avec de nouveaux gardes).

## Les essais à faire sur le vrai portable

Dans l'ordre. Si l'un échoue, arrêtez-vous et notez ce que disent `igor-whonix etat` et `journalctl -u igor-whonix-passerelle -u igor-whonix-poste-1 -u igor-whonix-reseau`.

1. **Ça démarre.** `igor-whonix demarrer`, `igor-whonix ecran` : la passerelle s'affiche, clavier et pointeur répondent, et son contrôle (*à vérifier sur le site officiel* ; de mémoire `systemcheck`) dit que Tor est connecté. Ses deux cartes réseau sont dans l'ordre attendu (l'externe d'abord).
2. **Le poste sort par Tor.** `igor-jetable-tor`, Tor Browser, `check.torproject.org` : la page dit que vous utilisez Tor, et l'adresse affichée n'est pas celle de la maison.
3. **Poste sans passerelle = aucun réseau.** Poste ouvert, `igor-whonix etat` puis `sudo systemctl stop igor-whonix-passerelle` : dans le poste, plus aucune page ne charge. Relancez la passerelle : cela revient.
4. **Le poste ne joint que la passerelle.** Dans un terminal du poste : `ping` de l'adresse du portable dans le tunnel, d'une adresse de la maison, d'une adresse publique d'Internet : rien ne répond. Sur le portable : `sudo nft list table bridge igor_whonix` montre les compteurs de refus qui montent.
5. **Rien ne survit.** Dans un poste, téléchargez un fichier et ajoutez un marque-page ; fermez la fenêtre ; relancez : ni l'un ni l'autre. Et `ls /run/igor-whonix/` ne montre plus le poste.
6. **Le coupe-circuit.** Poste ouvert, `sudo systemctl stop wg-quick-maison` : plus rien ne charge dans le poste, et sur le portable non plus. `sudo systemctl start wg-quick-maison` : cela revient (Tor peut mettre une minute). Pendant `igor-portail`, la passerelle reste fermée : `sudo nft list table inet igor_whonix` montre ses refus.
7. **Le bac.** Poste ouvert :

   ```sh
   p=$(systemctl show -p MainPID --value igor-whonix-poste-1)
   sudo grep -E '^(Uid|Seccomp|CapEff)' /proc/$p/status   # un compte sans droits, Seccomp 2, CapEff 0
   sudo nsenter -t $p -m ls /home /root /run/user /etc/igor   # vides ou refusés
   sudo ls -l /proc/$p/fd                                 # le modèle en lecture, la surcouche, /dev/kvm, /dev/net/tun, rien à vous
   systemd-analyze security igor-whonix-poste-1
   ```
8. **Le modèle n'est pas touché par un poste.** `sudo sha256sum /var/lib/igor/whonix/poste.qcow2` avant et après une séance de poste jetable : la même somme.
9. **Les droits.** Depuis une connexion qui n'est pas votre session à l'écran (un `ssh` local, si vous en avez), `systemctl start igor-whonix-passerelle` demande le mot de passe d'administrateur. Depuis votre session, `systemctl start igor-whonix-modele` le demande aussi.
10. **Le son et le presse-papiers** sont absents ; activez l'option, reconstruisez, vérifiez qu'ils viennent, puis décidez.

### « br_netfilter »

Si `igor-whonix etat` dit que `br_netfilter` est branché (Docker le charge, par exemple), les trames du réseau interne passent aussi devant le coupe-circuit, qui les refuse : rien ne fuit, mais le poste ne joint plus la passerelle, et le réseau interne refuse de se monter. Ce module ne débranche pas ce réglage de lui-même (il vaut pour tout le portable). Si cela vous arrive, dites-le : la correction propre est une ligne de plus dans le coupe-circuit, à décider ensemble.

## Ce qui est essayé, ce qui ne l'est pas

`essai-whonix.sh` (en root, dans un réseau isolé ; il ne touche pas le réseau de la machine) :

- **Essayé dans un vrai noyau, avec de fausses interfaces** : les règles nftables. Poste vers passerelle accepté ; poste vers le portable, vers le dehors (par le tunnel comme à découvert), vers un autre poste : refusés ; le compte de la passerelle ne sort que par « maison » et que vers une adresse publique ; les comptes des postes ne sortent pas ; portail ouvert, rien ne change pour Whonix ; tunnel coupé ou usurpé, rien ne sort. Chaque refus a son témoin (sans les tables de Whonix, le même paquet passe). Les règles du coupe-circuit sont les mêmes, au caractère près, avec et sans Whonix.
- **Essayé avec le vrai QEMU du module, en émulation et avec un disque vide** : QEMU accepte chaque ligne de commande, se branche sur sa carte sous son compte sans droits (et pas sur celle d'un autre), ouvre sa prise d'affichage, et son filtre d'appels système est actif. Le vrai script monte le pont sans adresse, postes isolés.
- **Essayé pour de vrai** : `igor-whonix-installer` (image saine rangée avec les bons droits ; image appuyée sur un autre fichier, fichier d'un autre format, lien : refusés).
- **Relu, pas exécuté** : les lignes de commande (absence d'USB, de partage de dossier, de port série, de son, de presse-papiers ; une seule carte, sur le réseau interne, pour un poste) et les réglages des bacs systemd. Il n'y avait pas de systemd pour les faire tourner.
- **Vérifié nulle part** : un démarrage avec KVM ; une image de Whonix (son démarrage, l'ordre de ses cartes, son adresse, ce qu'elle attend du réseau externe, son clavier et son pointeur avec ces périphériques-là) ; Tor ; la fenêtre SPICE ; polkit ; l'extinction propre ; la surcouche en mémoire sous systemd ; l'effet d'un espace d'échange.

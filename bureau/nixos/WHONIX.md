# Whonix sur le portable : le navigateur Tor jetable

Ce guide accompagne `whonix.nix` ; le guide général du portable est [INSTALLER.md](INSTALLER.md). Il sert à avoir, sur le portable, l'équivalent des « disposables » Whonix de Qubes :

- la **vraie Whonix-Gateway** (l'image KVM officielle), qui fait passer tout ce qu'elle reçoit par Tor ;
- de **vraies Whonix-Workstation jetables**, avec Tor Browser : chacune naît d'un modèle qui n'est que lu, n'écrit qu'en mémoire, ne peut joindre que la passerelle, et disparaît quand vous fermez sa fenêtre.

**Trois choses à savoir d'abord.**

- **Une seule Workstation jetable à la fois.** Toutes naissent du même modèle, avec la même adresse : en lancer une seconde est refusé tant que la première est ouverte.
- **On n'ouvre pas un lien directement dans le poste.** `igor-jetable-tor` ne prend aucun argument (pas de `--lien`, contrairement à `igor-jetable`) : le lien se tape dans le Tor Browser du poste.
- **Le presse-papiers est fermé** entre le bureau et les machines Whonix, dans les deux sens, comme le son et tout transfert de fichiers. Une option peut l'ouvrir ; elle dit ce que cela coûte.

**État, franchement.** Rien de ceci n'a démarré sur un vrai portable : là où ce module a été écrit, il n'y avait ni KVM ni image de Whonix, et le site de Whonix n'était pas joignable. Ce qui a été essayé et ce qui ne l'a pas été est dit [plus bas](#ce-qui-est-essayé-ce-qui-ne-lest-pas). Tout ce qui est marqué **« à vérifier sur le site officiel »** est écrit de mémoire : lisez-le sur le site avant de vous y fier.

## Ressembler à tout le monde

Whonix protège aussi par la ressemblance : ses utilisateurs doivent être indiscernables. Le matériel virtuel est donc celui des **définitions officielles de Whonix pour KVM** (dépôt `Whonix/libvirt-dist`), copié à l'identique : un cœur, 2 Go, mêmes horloges, mêmes cartes aux mêmes places. Seul le réseau est relié autrement, du côté du portable (voir plus bas). `essai-whonix.sh` le compare à chaque fois avec `whonix-officiel.json`.

Ce qui reste différent, et qui le voit :

- **Le réseau interne** (un pont au lieu d'un échange UDP) et **la sortie de la passerelle** (réseau « utilisateur » de QEMU au lieu de `passt`) : l'intérieur des machines voit une carte réseau ordinaire. Un programme malveillant dans la *passerelle* pourrait remarquer l'adresse que lui donne QEMU ; un site, non.
- **Tor passe par la maison** : c'est l'adresse de la maison que voit le premier relais. Les sites ne voient que la sortie de Tor.
- **Le port série** ne mène nulle part, et **la carte son** est muette.
- **L'écran** garde sa taille de départ, au lieu de prendre celle de votre fenêtre. Ne passez pas Tor Browser en plein écran, et n'y ajoutez ni extension ni réglage.
- **La veille** : Whonix déconseille de suspendre ses machines. La passerelle redémarre après toute veille d'une minute ou plus, sauf si sa fenêtre est ouverte (pour ne pas couper une mise à jour) : l'arche est alors ambre, et la passerelle redémarre seule deux minutes après la fermeture ; un navigateur resté ouvert est signalé : fermez-le et rouvrez-en un.
- **Le processeur** reste celui de votre portable, comme dans la définition officielle : un programme malveillant *dans* la machine le verrait, un site non.
- **Vos habitudes** (comptes, heures, façon d'écrire) : aucune machine ne les cache.

## Ce que cela protège, ce que cela ne protège pas

**Ce que cela protège.**

- Le site que vous visitez dans le poste jetable voit une sortie de Tor, pas l'adresse de la maison.
- Le poste jetable ne peut joindre **que la passerelle** : ni le portable, ni le réseau de la maison, ni Internet directement, ni un autre poste. Si la passerelle est arrêtée, il n'a aucun réseau.
- La passerelle ne sort **que par le tunnel de la maison**, et dans le tunnel, que vers des adresses publiques (jamais vers le réseau de la maison, jamais vers le portable). Tunnel coupé : rien ne sort, Tor non plus. Le coupe-circuit n'est pas modifié.
- Rien de ce que fait le poste ne reste : pas de disque à lui, seulement une surcouche en mémoire, perdue à l'arrêt. Aucun dossier partagé, pas de presse-papiers ni de son (sauf si vous les demandez), jamais de transfert de fichiers.
- Chaque machine est un QEMU lancé sous un compte sans droits qui lui est propre, dans un bac : il ne voit ni votre dossier personnel, ni vos clés, ni la prise et les réglages d'Igor.
- **Une machine ne peut pas ouvrir l'écran d'une autre.** La fenêtre d'une machine, c'est son écran *et son clavier*. Chaque machine a son propre compte et son propre groupe pour cette prise : si une page prenait le contrôle du programme qui fait tourner le poste jetable, elle n'aurait ni le clavier de la passerelle (donc pas les réglages de Tor), ni celui du modèle, ni la carte réseau d'une autre machine. Seul votre compte ouvre ces fenêtres.
- Igor n'y touche pas : ni son service ni le site ne lancent ces machines, aucun ordre à distance n'y mène, et le service d'Igor ne voit pas les prises d'affichage (elles lui sont cachées). Voir la limite ci-dessous.

**Ce que cela ne protège pas.**

- **Tor passe par-dessus le tunnel de la maison.** Le premier relais Tor (le « garde ») voit l'adresse de la maison, comme il verrait celle de n'importe quel abonné. Votre fournisseur d'accès voit que la maison parle à Tor.
- **Ce n'est pas Qubes.** Toutes les machines partagent le noyau du portable (KVM). Une faille de KVM ou du noyau sort de tout. Une faille de QEMU donne un compte sans droits, enfermé, mais sur le portable lui-même. Qubes met un hyperviseur entre les deux ; ici non.
- **Votre session peut tout ce que vous pouvez.** Tout programme lancé sous votre compte peut ouvrir la fenêtre d'une machine en marche (la voir, y taper), et **démarrer ou arrêter la passerelle et les postes sans mot de passe**. Un programme malveillant dans votre session n'est donc pas tenu à l'écart.
- **Cela vaut aussi pour le service d'Igor, s'il était détourné.** Le système qui accorde ces droits (polkit) ne sait pas distinguer un service de votre session de vous-même : pour lui, c'est la même session, ouverte à l'écran (lu dans sa documentation ; non essayé). Les prises d'affichage sont cachées au service d'Igor, ce qui ferme le chemin direct ; mais un service détourné peut faire lancer un autre programme sous votre compte, qui, lui, les verrait. Ce que cela permettrait au pire : démarrer la passerelle (donc **faire partir du Tor depuis l'adresse de la maison**, ce que voit le fournisseur de votre VPN de sortie s'il y en a un, ou votre fournisseur d'accès), arrêter vos machines, regarder un poste ouvert. Si vous préférez fermer le démarrage : `igor.portable.whonix.demarrerSansMotDePasse = false;` ; chaque démarrage et chaque arrêt demandent alors le mot de passe d'administrateur.
- **Un poste peut survivre à sa fenêtre** si la commande est tuée net ou la session perdue : il continue de tourner, sans écran. `igor-whonix etat` le montre, `igor-whonix arreter` le détruit ; un redémarrage aussi.
- **La petite arche de la barre est un bon signe, pas une preuve.** Verte : la passerelle tourne, elle est branchée sur le pont interne, le tunnel est monté et elle tient au moins une connexion vers le dehors (seul Tor sort d'elle). Ambre : elle tourne sans y arriver. Pâle : éteinte. Un appui montre le détail. Le portable regarde de dehors, sans entrer dans la passerelle : pour être sûr, ouvrez la page de vérification de Tor dans le navigateur jetable. *Non essayé avec une vraie passerelle.*
- **Pendant une pause du coupe-circuit (`igor-tunnel pause`), Whonix ne sort pas du tout** : la passerelle ne sort que par le tunnel, qui est alors descendu. C'est voulu : jamais de Tor à découvert sur le réseau où vous êtes. `igor-whonix etat` le dit.
- **La mémoire peut être écrite sur le disque** si le portable a un espace d'échange (« swap ») : la surcouche du poste et sa mémoire peuvent s'y retrouver. À vérifier sur votre portable (`swapon --show`) : pas d'espace d'échange, ou chiffré.
- **Le modèle n'est pas jetable** : ce que vous y installez pendant une mise à jour reste dans tous les postes suivants.
- **Ce que vous faites dans le poste vous regarde** : se connecter à un compte à votre nom par Tor vous identifie auprès de ce site.
- **Un seul poste à la fois** : tous naissent du même modèle, avec la même adresse fixe, et deux machines à la même adresse se gênent. Un second lancement est refusé.
- **Le poste jetable et le modèle en écriture ne tournent jamais ensemble** : les commandes refusent ; et si l'un était démarré à la main (`systemctl start`) pendant que l'autre tourne, le système arrête l'autre.

## Ce qu'il faut

- Un processeur avec la virtualisation activée (`ls /dev/kvm` doit répondre).
- **De la mémoire** : 2 Go pour la passerelle et 2 Go pour un poste (les valeurs de Whonix), plus ce que le poste écrit, jusqu'à 4 Gio, en mémoire aussi. Comptez 8 Gio libres pour être à l'aise ; 16 Gio de mémoire sur le portable.
- De la place sur le disque : les deux images, quelques Gio chacune une fois rangées (elles grossissent avec les mises à jour).
- Le tunnel de la maison et son coupe-circuit (`igor.tunnel.enable`, `igor.tunnel.coupeCircuit`) : le module refuse de se construire sans eux.

## 1. Activer

Dans votre `igor.nix` (c'est déjà dans l'exemple) :

```nix
igor.portable.whonix.enable = true;
# igor.portable.whonix.pressePapiers = true;   # le copier-coller avec les machines Whonix (fermé par défaut)
# igor.portable.whonix.son = true;             # le son, en sortie seulement (coupé par défaut)
# (la mémoire et les cœurs se règlent aussi, mais y toucher vous distingue des autres utilisateurs de Whonix)
# igor.portable.whonix.demarrerSansMotDePasse = false;   # le mot de passe d'administrateur à chaque démarrage et arrêt
```

Puis `sudo nixos-rebuild switch --flake /etc/nixos#portable`, et **fermez puis rouvrez votre session** (votre compte entre dans les groupes qui ont le droit d'ouvrir la fenêtre des machines : un par machine).

Tant que les images ne sont pas installées, rien ne démarre : les commandes vous le disent.

## 2. Télécharger et vérifier les images (c'est vous qui le faites)

> **Plus court :** téléchargez l'archive, sa signature et la clé (point 1 et 2 ci-dessous), puis `sudo igor-suite vm`. La commande vous demande l'empreinte lue sur le site, vérifie la signature, décompresse et range les deux images. Elle ne télécharge rien et ne connaît aucune empreinte.

Les images ne sont ni dans ce dépôt ni fabriquées par Nix. Ce dépôt ne contient **ni adresse de fichier ni empreinte de clé**, exprès : une empreinte recopiée ici ne vaudrait rien. Lisez-les sur le site.

1. Allez sur le **site officiel de Whonix** (whonix.org), à la page de la version **KVM**. Prenez la version **LXQt** (avec un bureau), pas la version CLI : le poste jetable ouvre Tor Browser dans une fenêtre, il lui faut un bureau graphique. Téléchargez l'archive et sa signature. *À vérifier sur le site officiel* : le nom exact du fichier (de mémoire, une archive `Whonix-…​.Intel_AMD64.qcow2.libvirt.xz` et sa signature `.asc`), et l'adresse.
2. **Vérifiez la signature.** Récupérez la clé de signature (`derivative.asc`) à la page **« Project Signing Key »** du site : c'est là qu'est écrite l'empreinte de 40 caractères, après « Key fingerprint = » (les espaces ne comptent pas). Depuis que la clé propre à la version KVM a été retirée, c'est la clé principale du projet qui signe aussi les images KVM (*à vérifier sur le site officiel*). Si gpg dit la clé expirée, c'est une ancienne copie : reprenez-la sur le site. Puis, par exemple :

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

Les droits, une fois rangé : le dossier est à root ; l'image de la passerelle n'est lisible et inscriptible que par le compte de la passerelle ; le modèle du poste est **lu** par les comptes des postes jetables (un compte par poste), et n'est inscriptible que par un autre compte, celui de la mise à jour.

## 4. Premier démarrage

```sh
igor-whonix demarrer      # la passerelle
igor-whonix ecran         # sa fenêtre : laissez-la finir son premier démarrage, et faites sa mise à jour (étape 6)
```

Puis le **modèle** du poste, une première fois, pour le mettre à jour et vérifier que Tor Browser y est (étape 6) : `igor-whonix modele`.

## 5. Tous les jours

- **Lanceur : « Navigateur Tor jetable »**, ou `igor-jetable-tor`. La passerelle démarre si elle ne tourne pas (Tor met une à deux minutes à se connecter la première fois), un poste neuf démarre, sa fenêtre s'ouvre. Lancez-y Tor Browser.
- **Fermer la fenêtre détruit le poste.** Éteindre le poste de l'intérieur aussi.
- `igor-whonix etat` dit ce qui tourne ; `igor-whonix arreter` détruit les postes et éteint la passerelle (proprement : son disque est gardé, avec l'état de Tor et ses gardes).
- **Super + Maj + T** ouvre le même navigateur. Dans **Super + O**, et en appuyant sur l'arche de la barre, on allume et on éteint aussi la passerelle.
- **La passerelle s'allume avec le portable** (elle n'est jamais jetable). Elle occupe environ 2 Go de mémoire, et du Tor sort de la maison tant que le portable est allumé. Pour qu'elle attende le premier navigateur Tor : `igor.portable.whonix.demarrageAuto = false;`. Si vous l'éteignez, elle le reste jusqu'au prochain démarrage du portable, ou au prochain navigateur Tor.
- **Fermer la fenêtre de la passerelle** (Super + Q) n'éteint rien : elle continue sans fenêtre.

**L'heure et Tor, tout seuls.** Après une veille, l'horloge d'une machine virtuelle est en retard, et Tor refuse alors de se relier. Au réveil, puis toutes les deux minutes, le portable regarde :

- si l'heure a décroché d'une minute ou plus (une veille), la passerelle est redémarrée proprement et reprend l'heure du portable (on ne règle pas l'heure de l'intérieur : elle est close, exprès) ;
- si la maison répond mais que Tor n'a réussi aucune liaison depuis son allumage, au bout de cinq minutes, elle est redémarrée aussi, deux fois au plus.

Jamais pendant que sa fenêtre ou celle du modèle est ouverte, ni dans les deux minutes qui suivent. **Pendant une mise à jour, gardez la fenêtre ouverte** et ne mettez pas le portable en veille. Un poste jetable resté ouvert pendant la veille garde, lui, une heure fausse : fermez-le et rouvrez-en un.

**L'arche de la barre** : verte, Tor est relié ; ambre avec « Tor démarre… », « Tor se recale… », « Tor s'éteint… » ou « Tor attend » ; ambre sans mots, le tunnel est coupé ; blanche, elle tourne et Tor se repose faute d'usage ; rouge, « Tor bloqué » ; pâle, éteinte.

- Aucune de ces commandes ne demande de mot de passe depuis votre session à l'écran ; depuis une connexion à distance, c'est le mot de passe d'administrateur. (Un service de votre session, lui, n'est pas distingué de vous : voir « Ce que cela ne protège pas ». Avec `demarrerSansMotDePasse = false`, le mot de passe est demandé partout.)

**Un lien ne se passe pas par la commande** (`--lien` n'existe pas). Pour le faire proprement, il faudrait un petit programme dans le poste qui le reçoive ; il n'y en a pas, et l'on n'en ajoute pas à l'image officielle. Tapez le lien dans Tor Browser, ou activez `pressePapiers` et collez-le (en sachant ce que cela ouvre : le poste peut alors lire ce que vous copiez sur le bureau).

**Une seule Workstation jetable à la fois** : c'est le réglage par défaut, et celui à garder. L'option `igor.portable.whonix.postes` (jusqu'à 4) existe, mais elle ne sert que si chaque poste a une adresse différente, ce que l'image officielle ne fait pas d'elle-même (de mémoire, adresse fixe : *à vérifier sur le site officiel*, qui explique aussi comment en changer). Les postes seraient de toute façon isolés entre eux, chacun avec son compte.

## 6. Mettre à jour

À faire régulièrement : c'est la mise à jour qui tient Tor et Tor Browser à l'abri des failles connues.

**Rien ne s'installe tout seul** : Whonix prévient (son contrôle, `systemcheck`, passe de lui-même après l'ouverture), mais c'est vous qui installez. Pour vérifier d'une commande, dans un terminal de la passerelle ou du modèle : `systemcheck`. Dans un poste jetable, une mise à jour serait perdue à la fermeture : c'est le **modèle** qu'il faut mettre à jour. Sur les versions récentes, installer peut demander de redémarrer la machine en session de maintenance (« SYSMAINT », au menu de démarrage) : *à vérifier sur le site officiel*.

**Savoir s'il y a des mises à jour.** Dans un terminal de la machine : `updatecheck`. « No updates available » : rien à faire. « Software updates available », avec un nombre de paquets : il y en a. « Software updates check failure » : la vérification n'a pas abouti, on ne sait pas. Whonix le lance aussi seul, deux minutes après l'ouverture de la session puis toutes les six heures, et l'affiche une centaine de secondes **dans l'écran de la machine** ; le portable ne peut pas le voir. Si la commande manque (version plus ancienne) : `systemcheck`, ligne « Debian Package Update Check ».

**Les installer.** Redémarrer la machine, choisir « PERSISTENT Mode | SYSMAINT Session | system maintenance tasks », puis « Install Updates » dans le panneau d'entretien (ou « Open Terminal » et `upgrade-nonroot`). Redémarrer ensuite en session normale. (Relu dans le code officiel de `systemcheck`, décembre 2026 ; pas essayé ici sur une vraie image.)

**D'un clic.** L'arche de la barre, dans les réglages rapides : « Vérifier les mises à jour » ouvre la passerelle ou le modèle du client, « Redémarrer » relance la passerelle.

**Le rappel.** À chaque ouverture du navigateur Tor jetable, une notification rappelle de vérifier les mises à jour, avec un bouton pour la passerelle ; pour le navigateur, fermez-le, puis « Vérifier les mises à jour » dans le détail de Whonix (barre). Ce que vous installez dans le modèle vaut pour toutes les fenêtres jetables suivantes. Cela ne veut pas dire qu'une mise à jour attend : seul `updatecheck`, dans la machine, le sait. `igor-whonix maj passerelle` et `igor-whonix maj poste` ouvrent la bonne fenêtre et disent quoi faire.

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
9. **Les droits.** Depuis une connexion qui n'est pas votre session à l'écran (un `ssh` local, si vous en avez), `systemctl start igor-whonix-passerelle` demande le mot de passe d'administrateur. Depuis votre session, `systemctl start igor-whonix-modele` le demande aussi. **À regarder, jamais essayé** : `systemd-run --user --wait systemctl start igor-whonix-passerelle` (un service de votre session) : on s'attend à ce qu'il passe sans mot de passe ; c'est la limite écrite plus haut.
10. **Chaque machine a sa prise.** Passerelle et poste ouverts : `ls -ln /run/igor-whonix/*/ecran.sock` montre un propriétaire et un groupe différents pour chacune, et `sudo -u igor-whonix-poste-1 test -r /run/igor-whonix/passerelle/ecran.sock; echo $?` répond 1. Et le service d'Igor ne les voit pas : `sudo nsenter -t $(systemctl --user show -p MainPID --value igor-bureau) -m ls /run/igor-whonix` est refusé ou vide.
11. **La pause.** Poste ouvert, `igor-tunnel pause` : le reste du portable retrouve Internet, le poste ne charge plus rien, `igor-whonix etat` dit « PAUSE ». `igor-tunnel reprise` : cela revient.
12. **Le modèle et le poste.** Poste ouvert, `igor-whonix modele` refuse.
13. **Le son et le presse-papiers** sont absents ; activez l'option, reconstruisez, vérifiez qu'ils viennent, puis décidez.

### « br_netfilter »

Si `igor-whonix etat` dit que `br_netfilter` est branché (Docker le charge, par exemple), les trames du réseau interne repassent devant le pare-feu des paquets, donc devant le coupe-circuit. C'est prévu : une ligne, en tête de la chaîne « transit » du coupe-circuit et de celle de Whonix, laisse passer ce qui entre **et** sort par le pont interne, entre adresses du réseau interne. Elle n'ouvre rien vers le dehors (un tel paquet ne quitte pas le portable ; le pont n'a ni adresse ni carte matérielle), et elle n'existe pas quand Whonix n'est pas activé.

- *Essayé dans un vrai noyau* : avec `br_netfilter`, poste et passerelle se joignent ; poste vers poste, vers le portable, vers le dehors (par le tunnel comme à découvert) restent refusés ; sans la ligne, le poste ne joint plus la passerelle.
- *Non essayé* : le filtre « chemin de retour » du pare-feu de NixOS voit lui aussi ces trames. Tunnel descendu, il peut les jeter : le poste perdrait alors la passerelle. Cela ferme, cela n'ouvre pas. Si cela vous arrive, notez ce que dit `sudo nft list ruleset | grep -B2 -A6 rpfilter`.
- Ce module ne débranche pas `br_netfilter` de lui-même (il vaut pour tout le portable).

## Ce qui est essayé, ce qui ne l'est pas

`essai-whonix.sh` (en root, dans un réseau isolé ; il ne touche pas le réseau de la machine) :

- **Essayé dans un vrai noyau, avec de fausses interfaces** : les règles nftables. Poste vers passerelle accepté ; poste vers le portable, vers le dehors (par le tunnel comme à découvert), vers un autre poste : refusés ; le tout rejoué avec `br_netfilter`, mêmes résultats ; le compte de la passerelle ne sort que par « maison » et que vers une adresse publique (les plages privées et réservées sont refusées, la même liste que pour la machine jetable) ; les comptes des postes ne sortent pas ; portail ouvert, rien ne change pour Whonix ; tunnel coupé ou usurpé, rien ne sort ; pendant une pause du coupe-circuit, le reste du portable sort et Whonix ne sort pas. Chaque refus a son témoin (sans les tables de Whonix, le même paquet passe). Avec Whonix, le coupe-circuit ne gagne qu'une ligne (voir « br_netfilter »).
- **Essayé avec le vrai QEMU du module, en émulation et avec un disque vide** : QEMU accepte chaque ligne de commande, se branche sur sa carte sous son compte sans droits (et pas sur celle d'une autre machine), et son filtre d'appels système est actif. Sa prise d'affichage, créée avec les droits que systemd lui donnerait, s'ouvre à un compte qui a vos groupes ; le compte d'une autre machine et un compte quelconque sont refusés. Le vrai script monte le pont sans adresse, postes isolés.
- **Essayé pour de vrai** : `igor-whonix-installer` (image saine rangée avec les bons droits ; image appuyée sur un autre fichier, fichier d'un autre format, lien : refusés).
- **Relu, pas exécuté** : les lignes de commande (le matériel officiel et rien d'autre ; aucun appareil USB, aucun partage de dossier, un port série relié à rien, un son muet, pas de presse-papiers ; une seule carte, sur le réseau interne, pour un poste), les réglages des bacs systemd, l'interdiction de faire tourner ensemble un poste et le modèle, la règle polkit, et ce qui cache les prises au service d'Igor. Il n'y avait pas de systemd pour les faire tourner.
- **Vérifié nulle part** : un démarrage avec KVM ; une image de Whonix (son démarrage, l'ordre de ses cartes, son adresse, ce qu'elle attend du réseau externe, son clavier et son pointeur avec ces périphériques-là) ; Tor ; la fenêtre SPICE (et ce que devient une première fenêtre quand une seconde s'ouvre) ; polkit, en particulier ce qu'il accorde à un service de votre session ; l'extinction propre ; la surcouche en mémoire sous systemd ; l'effet d'un espace d'échange.

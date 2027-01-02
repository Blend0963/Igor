## 0.142.0 — La grande relecture de sécurité

Rien à régler. Dix relectures indépendantes de tout Igor (le cœur, l'intégration, les cartes, le PC, l'oreille, la carte) ; aucune porte ouverte sans appairage n'a été trouvée. Ce qui a été corrigé :

- **Une scène ne peut plus ouvrir la porte à votre place** : Igor pouvait, par une « scène » composée sur le moment, déverrouiller une serrure ou désarmer l'alarme sans la confirmation prévue. Ces appels passent maintenant par la même confirmation que la serrure elle-même, et sont refusés aux tâches planifiées.
- **Une confirmation est un vrai « oui »** : pour une serrure, une alarme, une commande ou une automatisation qui en contient, Igor n'agit que si votre message suivant dit oui. Une page lue entre-temps ne peut plus confirmer à votre place.
- **Igor n'écrit plus d'automatisation déclenchée par un webhook** (une adresse que n'importe qui pourrait appeler). Vous pouvez toujours en créer une vous-même dans Home Assistant.
- **Les commandes sur la machine de code** ne sont offertes que dans un fil en mode Code, jamais à la voix ni à une tâche.
- **Après la lecture d'un SMS ou d'une note**, la liste de ce qu'Igor ne fait plus dans le même tour est élargie (commandes, envois, scènes).
- **Les boutons ⚡ d'une réponse** ne désarment plus depuis un appareil (le code reste obligatoire) et ne jouent que de la musique de votre bibliothèque.
- **Une page, un flux ou un document piégé ne bloque plus Igor** : leur lecture pouvait l'occuper plusieurs minutes ; elle prend maintenant moins d'une seconde.
- **La carte** : le nom ou le lien d'un lieu venu d'OpenStreetMap ou de Wikidata ne peut plus glisser de code dans la fiche ; seuls de vrais liens web s'ouvrent. Le lien d'une notification ouvre OpenStreetMap, plus Google Maps.
- **Dans Home Assistant** : le journal de la voix respecte le verrou de la maison, comme la dictée de la carte ; la position d'un téléphone ne peut plus être écrite sur une entité qui n'est pas la sienne ; les flux d'actualités ne lisent plus une adresse de votre réseau ; la réparation des doublons de la voiture est réservée aux administrateurs.
- **Les fils de discussion sur le mur** : clé présente, ils sont bornés à ce que le mur peut lire et commander. Igor Code, la santé et les notes ne s'y ouvrent plus ; ils restent sur le site, le téléphone et le PC.
- **Les notes** ne s'ouvrent plus que depuis votre appareil personnel (téléphone ou PC administrateur), plus depuis un autoradio ou une tablette qui parle.
- **Une scène déjà enregistrée qui contient une serrure ou l'alarme** demande aussi votre « oui » quand c'est Igor qui la lance.
- **Les valeurs secrètes d'une automatisation** (code, jeton) ne sont plus montrées à l'IA quand Igor la relit ; il refuse alors de la réécrire plutôt que d'effacer la vraie valeur.
- **La borne de la clé** : ses messages portent maintenant l'heure, et un message retenu puis rejoué plus tard est refusé. À compléter par la mise à jour du programme de la borne ; tant qu'elle n'est pas faite, rien ne change. Ensuite, l'horloge de la borne doit rester à l'heure (deux minutes d'écart au plus), sinon la clé est lue comme absente.
- **Une bibliothèque de chiffrement mise à jour** (cryptography 51) dans l'image, l'oreille et le PC : l'ancienne avait des failles publiées.

Ce qui reste à décider avec vous est dans le rapport de relecture du dépôt de travail.

## 0.141.1 — Plus de lieux le long du trajet

À compléter par la mise à jour de l'application sur l'autoradio.

- **« Trajet » et « Stations » redessinés à l'autoradio** : Igor donne jusqu'à 60 lieux de votre route (20 avant), et dit aussi quand une station sera fermée à votre passage.

## 0.141.0 — Les alertes et les aires le long du trajet

À compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Ce qui est signalé devant vous** : accident, objet sur la chaussée, véhicule arrêté, voie ou route fermée, travaux, sur les 50 prochains kilomètres de votre route, dans votre sens. Ce qui est en face ou à côté est écarté.
- **Le retard et l'autre route** : quand un incident coûte cinq minutes ou plus, l'autoradio propose « Contourner » si une autre route fait gagner du temps.
- **Les aires de votre côté de l'autoroute**, avec le prix du gazole, les restaurants, le café et les toilettes, d'après OpenStreetMap et les prix publics.
- **D'où cela vient** : TomTom, sinon HERE, relus toutes les deux minutes pendant un guidage en voiture. Un objet n'apparaît que s'il a été signalé : restez attentif à la route.

## 0.140.0 — L'actualité financière dans la Bourse

À compléter par la mise à jour de l'application sur le téléphone.

- **Ce qui fait bouger** : quelques phrases d'Igor sur les marchés et sur vos valeurs, d'après les articles du jour, avec leurs sources, et un mot par valeur.
- **Une valeur** : les nouvelles qui marquent la courbe sont numérotées, et Igor explique la période, jusqu'à un mois. Au-delà, il n'affirme rien.
- **Un titre** : l'essentiel de l'article, une notion expliquée, et celles de vos valeurs dont il parle.
- **Des nouvelles pour les actions de Paris** : Yahoo n'en a pas. Elles viennent maintenant des pages publiques de Boursorama (Reuters, AFP, Zonebourse). Si ce site change, les titres peuvent s'arrêter.
- **Ce que l'IA reçoit** : des articles publics, le nom de vos valeurs et leur variation du jour. Jamais vos parts, vos montants ni vos prix d'achat. Igor ne conseille ni d'acheter ni de vendre, et dit quand aucun article n'explique un mouvement.

## 0.139.0 — La voiture dans chaque trajet, sa santé, le dossier pour le garage

À compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Chaque trajet dit ce que la voiture a mesuré** : température d'eau, batterie au démarrage et en charge, turbo, ralenti, et les courbes seconde par seconde. Igor garde ces relevés deux ans, sans position ; effacer un trajet efface le sien.
- **La santé de la voiture** : les mêmes mesures comparées d'un trajet à l'autre. Seule une vraie dérive est signalée ; avant dix trajets, rien n'est affirmé.
- **Un code défaut est daté**, avec les mesures du moment quand il apparaît en roulant.
- **« Igor, la voiture vibre en accélérant »** : le moment est noté, avec ses mesures, pour le garagiste.
- **La consommation est corrigée partout** : la correction apprise de vos pleins ne servait que dans Home Assistant. Elle vaut maintenant pour les trajets, les dépenses, le résumé et l'autoradio. Elle demande `correction_conso` dans `voiture.json`, au bloc `carnet`.
- **Étalonner sans attendre un plein** : la moyenne lue sur la voiture à la fin d'un trajet suffit, jusqu'à ce qu'un plein donne mieux.
- **Correction** : un trajet repris après une pause ne reste plus en double dans la liste, avec ses péages comptés deux fois ; il retrouve ses litres et sa note de conduite. Un trajet effacé ne revient plus quand l'autoradio redémarre.

## 0.138.0 — Péages et carburant comptés dans chaque trajet

À compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Chaque trajet a son prix** : les péages passés, un par un, et le carburant au prix de votre dernier plein. Rien à saisir ni à exporter.
- **Avec ou sans guidage** : Igor demande à HERE les péages de la route réellement prise. Si HERE propose un autre chemin que le vôtre, aucun prix n'est affiché plutôt qu'un faux.
- **Vie privée** : pour connaître ces prix, le chemin roulé sur voie rapide part à HERE, sans le premier kilomètre ni l'arrivée. Aucun nom ni appareil n'y est joint.
- **Le montant payé remplace l'estimation** quand l'application de votre badge l'annonce par une notification sur le téléphone. Une annonce tardive retrouve son péage, sans le compter deux fois. Effacer un trajet efface aussi ses péages.
- **Les dépenses par mois**, péages et carburant, sont prêtes pour la page « Dépenses de route » du téléphone.

## 0.137.0 — Le plein proposé à la station

À compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Le plein se note presque seul** : après un arrêt dans une station, le téléphone et l'autoradio proposent le plein avec la station, le prix, le compteur et les litres estimés d'après la consommation depuis le dernier plein. Aucun plein n'est noté sans votre validation.
- **Le montant payé suit** : saisi sur le téléphone, il est proposé par l'autoradio au redémarrage. Igor le retient trois heures, en mémoire seulement.
- L'estimation des litres demande deux réglages de plus dans `voiture.json`, au bloc `carnet` : `litres_depuis_plein` et `correction_conso`. Sans eux, les litres se saisissent avec − et +.

## 0.136.1

La 0.136.0 n'avait pas pu être publiée : un essai échouait chez GitHub. Cette version apporte tout ce qu'elle annonçait, avec ces corrections.

- **Podcasts** : les épisodes d'un podcast suivi s'affichent, même quand Music Assistant ne le retrouve pas chez Deezer. Igor les lit alors dans la liste publique de Deezer.
- **Lecteurs** : une musique en pause reste affichée et se reprend. Music Assistant libère l'enceinte après trente secondes de pause, et Igor disait alors « Aucune musique ».
- **Recherche** : un podcast qui porte le nom d'un artiste ne prend plus la place de l'artiste comme meilleur résultat.
- **Mise à jour du portable** : elle ne dépend plus du quota de GitHub, vite épuisé derrière un VPN. Quand GitHub ne répond pas, elle le dit, au lieu d'annoncer que tout est déjà à jour.

## 0.136.0 — Musique : trois points, playlists, podcasts, « Écouter ensemble »

Le cœur d'Igor et le bureau du PC changent ; à compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **« Écouter ensemble » fonctionne** : le téléphone, l'autoradio et le PC jouent le même morceau au même moment. Music Assistant envoyait au groupe un son que ces appareils ne savaient pas lire ; Igor le convertit et les met d'accord.
- **Trois points à la place du signe infini**, sur chaque titre : Écouter après, Lancer un mix, Ajouter à une playlist, Voir l'artiste, et Ajouter aux favoris pour le morceau en cours.
- **Des playlists tenues par Igor** : en créer une, y ajouter ou en retirer un titre, la supprimer. Elles sont en tête des playlists, sur tous les appareils. Elles n'apparaissent pas dans l'application Deezer, et vos playlists Deezer ne se modifient pas depuis Igor.
- **Podcasts** : la liste n'est plus vide. Elle montre les podcasts suivis, puis les plus écoutés en ce moment, et la recherche en trouve d'autres. La liste publique vient de Deezer, qui ne reçoit aucune information sur vous.
- **Le cœur est plein** quand le titre est dans les favoris. Retirer un titre des favoris se fait encore dans Deezer.
- **PC, Wi-Fi** : un nom de réseau très long ne fait plus dépasser le bouton de suppression du cadre.

## 0.135.1 — Des onglets qui glissent partout, une seule fenêtre à la fois

- **PC, changement de page** : la page demandée dans la colonne remplace toujours celle qu'on regardait. Certaines pages (Maison, Explorer, Homelab) ouvraient une deuxième fenêtre par-dessus la première. L'ancienne reste ouverte seulement si un texte ou une modification n'est pas enregistré, si un transfert de fichier est en cours ou si une conversation avec Igor est commencée dans Homelab. Les raccourcis du clavier ouvrent toujours leur propre fenêtre.
- **PC, onglets** : le choix glisse d'un onglet à l'autre dans toutes les pages : Homelab et ses Machines, le terminal, Conversations, Actualités, Bourse, Musique, Sécurité et l'Explorer.
- **Mur** : la même animation pour les périodes de la Bourse, l'échelle et la vue de l'Explorer, et « Placer ».
- Les animations réduites du système sont respectées : le choix change alors d'un coup.

## 0.135.0 — Musique : recherche groupée, page d'artiste, vignettes, épisodes de podcasts

Le cœur d'Igor et le bureau du PC changent ; à compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Une seule recherche, groupée**, quel que soit l'onglet : le meilleur résultat en haut, puis les titres, les artistes, les albums, les playlists, les radios et les podcasts.
- **La page d'un artiste** : ses cinq meilleurs titres, ses albums, ses singles, ses apparitions, sa présentation et les artistes proches. Les listes viennent de Deezer, qui ne reçoit que le numéro de l'artiste ; la présentation vient de Wikipédia, qui ne reçoit que son nom.
- **Mix** : à partir d'un titre, des titres proches à la suite, sans fin. Le mix commence par le titre choisi ; s'il joue déjà, il n'est pas coupé. Les titres proches viennent de votre service de musique, par Music Assistant.
- **« Écouter après »** : un bouton sur chaque titre et chaque épisode, pour le placer juste après le morceau en cours.
- **À savoir** : les apparitions sont tirées des titres les plus écoutés de l'artiste, la liste n'est donc pas complète. Sans certitude sur la bonne page de Wikipédia, la présentation n'apparaît pas.
- **Les vignettes des albums, des playlists et des titres s'affichent.** Igor refusait ses propres images aux appareils, à cause de majuscules dans leur numéro ; seule la pochette du morceau en cours passait.
- **Une longue playlist ne donne plus d'erreur.** Igor la laisse se préparer et l'écran attend ; au-delà de deux cents titres, la suite s'affiche à la demande.
- **Les podcasts s'ouvrent sur leurs épisodes**, avec la date et la durée. La liste vient de Deezer ; seul le numéro du podcast lui est demandé. Un podcast d'une autre source se joue en entier.
- **PC, écran verrouillé** : la musique est là dès que l'écran se verrouille.
- **PC, barres d'animation** : elles restent dans la page Musique et dans la barre du haut, à côté du titre ; elles disparaissent partout ailleurs. Le réglage « Bureau animé » et la bordure des fenêtres à la couleur de la pochette partent avec elles.

## 0.134.0 — La musique partout : téléphone, autoradio, maison et PC

Le cœur d'Igor et le bureau du PC changent ; à compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Une seule file, quatre enceintes.** Le téléphone et le PC deviennent des enceintes de Music Assistant, comme l'autoradio. La musique passe de l'un à l'autre, à la même seconde.
- **En voiture, Igor propose « Continuer ici »** quand la musique joue ailleurs. Il peut aussi le faire seul, ou se taire : c'est un réglage.
- **Sur le PC** : la musique dans la barre, une surface avec les enceintes et la suite, une page Musique complète, les touches multimédia et l'écran de verrouillage. Le bureau reste discret ; l'animation s'allume si vous la voulez.
- **Les paroles**, synchronisées quand elles existent. Igor les demande à LRCLIB, un service public, avec le titre, l'artiste, l'album et la durée. Le réglage « Musique : paroles des titres » l'éteint.
- **La suite de la file se réordonne**, la musique s'arrête à l'heure choisie ou à la fin du titre, et Igor prépare des sélections d'après vos écoutes.
- **Le son se règle sur l'appareil** : autoradio, téléphone et PC jouent à plein volume.
- **À savoir** : le fondu entre les titres se choisit dans Music Assistant. « Écouter ensemble » avec un appareil hors de la maison peut prendre du retard.
- **Le titre qui suit celui en cours** est souvent déjà chargé par l'enceinte : Music Assistant peut le laisser en tête, même si vous le déplacez ou le retirez.
- **PC verrouillé** : le titre se lit, et trois boutons commandent la musique d'Igor, là où elle joue.
- **Ce qui est essayé, et ce qui ne l'est pas** : le passage, la file, les paroles et l'arrêt, face à un Music Assistant simulé ; le lecteur du PC avec un son muet. Pas encore : vos vrais appareils, ni le son du PC dans son service protégé.

## 0.133.0 — Musique dans la voiture : pochettes, podcasts et stations favorites

Seul le cœur d'Igor change ; à compléter par la mise à jour de l'application sur le téléphone et l'autoradio.

- **Les pochettes des recherches** : Igor retrouve l'adresse publique d'une image que Music Assistant enrobe dans la sienne, prend une image de secours quand la première manque, et redemande au bout de deux secondes et demie une image perdue par une coupure (deux minutes auparavant). Si une pochette manque encore, le journal dit de quel site elle venait et pourquoi.
- **Les podcasts** se trouvent dans la recherche et dans la bibliothèque. Un podcast s'écoute en entier ; ses épisodes ne se choisissent pas encore un à un, l'intégration de Home Assistant ne les donnant pas.
- **Des stations de radio favorites**, gardées par Igor : cent au plus, trouvées sur Radio Browser ou sur Deezer. Les deux sources doivent être ajoutées dans Music Assistant.
- **L'autoradio joue à plein volume** et le son se règle au volant. Le curseur de l'enceinte « Autoradio » n'a donc plus d'effet ailleurs, sauf à zéro ; l'autoradio montre alors « Rétablir le son ».
- **« Téléphone non connecté » affiché à tort** : l'autoradio apprend maintenant que votre téléphone est dans la voiture même si « Télécommande de l'autoradio » est éteint. Il ne reçoit alors ni appel, ni musique, ni message, et seul l'autoradio de la même personne le sait.
- **Ce qui est essayé, et ce qui ne l'est pas** : la recherche, les images, les stations et la présence, face à un Music Assistant et un téléphone simulés. Pas encore : vos vrais appareils. La cause exacte des pochettes absentes chez vous n'est pas prouvée.

## 0.132.0 — Mettre à jour le serveur d'Igor depuis le PC

Seul le bureau du PC change : mettez le PC à jour, puis fermez et rouvrez votre session.

- **Une ligne « Serveur d'Igor » dans le volet**, groupe « Système » : la version en service et, s'il y en a une plus récente, un bouton « Installer ».
- **Une confirmation d'abord**, dans une fenêtre d'Igor. Le serveur se met ensuite à jour lui-même, comme depuis le téléphone, sans SSH. S'il ne redémarre pas bien, il revient à la version précédente.
- **La suite se lit dans le volet**, et une notification dit si la mise à jour a réussi ou échoué. Igor est hors ligne quelques minutes pendant ce temps.
- **Ce que ce bouton ne fait pas** : l'intégration se met à jour depuis Home Assistant, et le PC par sa propre ligne « Mises à jour ».
- **Ce qui est essayé, et ce qui ne l'est pas** : le volet, le bouton, le suivi et la notification, sur un bureau d'essai face à un faux serveur. Pas encore : votre PC et votre vrai serveur.

## 0.131.0 — Homelab du PC : le terminal s'ouvre, dans la page

Le cœur d'Igor, l'intégration Home Assistant et le bureau du PC : mettez les trois à jour, puis fermez et rouvrez votre session.

- **Le bouton Terminal ne faisait rien** : le service des terminaux était éteint d'office, et rien ne le disait. Il est maintenant actif avec le bureau. S'il ne peut pas s'ouvrir, la page dit pourquoi et quoi faire.
- **Homelab a sa fenêtre**, comme Explorer. Le terminal est dans la page, avec les fichiers du dossier en dessous et l'état de la machine à droite. Il se divise, passe en plein écran (F11), et s'ouvre en volet depuis la fiche d'une machine sans quitter ce que vous regardiez. Fermer la fenêtre n'arrête pas vos terminaux.
- **Toute la page est redessinée** : Réseau avec ses liens et ses débits, serveurs, stockage, dernière sauvegarde, processeur sur une heure, conteneurs, DNS, règles. Les blocs 3D restent accessibles par un petit bouton.
- **Une page Configuration** (l'engrenage) : vos machines, leur adresse, leur compte et leur clé. Celles qu'Igor connaît déjà se proposent, il reste à vérifier le compte. « Vérifier la connexion » dit à quelle étape cela bloque : adresse, port, empreinte ou clé.
- **Igor n'a toujours aucun accès à vos machines** : il propose une commande, elle ne part que lorsque vous appuyez sur Entrée.
- **Des garde-fous** : une clé privée ou un fichier de secrets ne s'affiche pas en aperçu ; un collage de plusieurs lignes demande confirmation si le programme risque de les exécuter une à une ; une empreinte de machine qui a changé bloque la connexion. Limite : un secret rangé dans un fichier au nom ordinaire peut encore s'afficher.
- **Ce qui change** : l'espace « Terminal » du bureau disparaît. Super + Maj + Entrée ouvre Homelab sur le terminal. Pour vous passer du terminal : `igor.poste.enable = false;`.
- **À activer dans Home Assistant pour tout voir** : pour chaque machine Proxmox, « Réseau descendant » et « Réseau montant » ; pour chaque stockage, l'espace total et l'espace utilisé ; « Last backup », « Backup status » et « Backup duration » ; pour OPNsense, le délai des sorties et les interrupteurs des services à relancer ; pour le trafic du mois, le greffon vnStat. Ce qui manque est masqué ou laissé vide, la page marche sans.
- **Ce que Home Assistant ne donne pas** : le partage du stockage entre machines et sauvegardes (il est montré volume par volume) et le détail des requêtes DNS par heure. La mise à jour d'OPNsense se lance depuis OPNsense.
- **Ce qui est essayé, et ce qui ne l'est pas** : les pages face à une maison inventée ; la vraie fenêtre et son terminal, avec une vraie connexion SSH, sur un bureau d'essai. Pas encore : vos vraies machines, votre Hyprland et votre carte graphique, OPNsense par SSH, une clé protégée par une phrase secrète.

## 0.130.0 — Musique : ouvrir une playlist, et ce que vous avez écouté

Cette version prépare la nouvelle page Musique de l'autoradio et du téléphone, qui vient avec la prochaine version de l'application. Mettez Igor à jour d'abord : sans lui, la page marche, mais une playlist se lance sans montrer ses titres et « Écoutés récemment » n'apparaît pas.

- **Une playlist, un album ou un artiste s'ouvre** : Igor donne la liste des titres, à écouter un par un, dans l'ordre ou en aléatoire.
- **« Écoutés récemment »** : les derniers titres joués, dans l'ordre où Music Assistant les a notés.
- **Ce qui est essayé, et ce qui ne l'est pas** : les réponses d'un Music Assistant imité. Pas encore : le vôtre, avec vos playlists.

## 0.129.0 — Homelab : tout voir, agir, et un terminal pour vos machines

Le cœur d'Igor, l'intégration Home Assistant, le mur et le bureau du portable : mettez tout à jour. L'écran du téléphone vient avec la prochaine version de l'application.

- **La même page Homelab sur le PC, le mur et le téléphone**, dessinée en blocs 3D : chaque sorte de machine a sa forme. Le réseau se lit d'Internet jusqu'aux machines, avec le débit, les échanges et ce qui est à surveiller.
- **Machines et conteneurs** : vos serveurs, leurs stockages, leur dernière sauvegarde, vos conteneurs rangés par pile, avec ceux qui redémarrent sans cesse ou manquent de mémoire.
- **« Tout mettre à jour »** pour les conteneurs : Igor demande d'abord un instantané de la machine qui les porte. Il ne le dit créé que s'il a pu le vérifier ; s'il échoue, rien n'est installé.
- **DNS** : suspendre AdGuard quelques minutes, autoriser ou bloquer un domaine. La pause est tenue par AdGuard lui-même : elle s'arrête à l'heure, même si Igor est éteint.
- **Règles** : qui peut joindre qui, réseau par réseau. Au moindre doute, la case dit « Inconnu » plutôt que de se tromper.
- **Une machine ajoutée se voit** : une nouvelle machine virtuelle, un nouveau conteneur ou un appareil inconnu est signalé jusqu'à ce que vous l'enregistriez.
- **Un terminal sur le PC** (Super + Maj + Entrée, ou depuis une machine de la page Homelab) : un onglet par machine, les fichiers du dossier où vous êtes en dessous, qui suivent vos déplacements, et des gestes selon le dossier.
- **Igor aide à côté du terminal, sans aucun accès à vos machines** : il propose une commande, vous l'envoyez vous-même. Il ne voit que la sortie que vous joignez, montrée telle qu'elle part, mots de passe et clés reconnus masqués. Un secret d'une forme inconnue peut échapper au masque : relisez.
- **Musique : les pochettes arrivent vite, sur tous les appareils.** Igor les demandait à chaque fois en grand format et n'en gardait que quarante, dix minutes. Il les prend maintenant à la bonne taille, les prépare avant que l'écran les demande et les garde, même après un redémarrage.
- **Ce que vous pouvez faire est réservé** au PC administrateur et au téléphone du propriétaire d'Igor. Le mur montre, il ne commande pas les mises à jour, le DNS ni les réseaux. Ce qui coupe demande toujours une confirmation.
- **À faire une fois, dans Home Assistant** : activer les capteurs de stockage, de sauvegarde et le bouton d'instantané de Proxmox (droit `VM.Snapshot`) ; pour OPNsense, une règle par réseau à couper et les capteurs de débit ; les capteurs de Portainer. Sans eux, la page marche et masque ce qui manque.
- **À savoir** : le tableau des règles demande OPNsense 26.1 ou plus récent. Avant, OPNsense ne donne pas toutes ses règles et tout reste « Inconnu ».
- **À faire une fois, sur le PC** : `igor.poste.enable = true;` et vos machines, dans la configuration NixOS ou par « + » à l'écran ; vos clés SSH restent sur le PC. Tout est dans `bureau/README.md`.
- **Ce qui est essayé, et ce qui ne l'est pas** : les pages face à une maison inventée ; le terminal avec une vraie connexion SSH, en local. Pas encore : vos vrais Proxmox, Portainer, AdGuard et OPNsense, le terminal dans votre Hyprland, ni une clé protégée par une phrase secrète.

## 0.128.0 — La voiture devient une enceinte de Music Assistant

Le cœur d'Igor. L'écran « Musique » de l'autoradio et son tunnel viennent avec la prochaine version de l'application.

- **« Autoradio » apparaît parmi les enceintes de Music Assistant** quand la voiture est allumée, et en disparaît trois minutes après l'arrêt. La musique se lance de l'autoradio, ou de Music Assistant à la maison.
- **Tout passe par le site d'Igor** : l'autoradio n'a besoin ni d'Internet, ni de l'application Deezer, ni d'un accès à Music Assistant. Une coupure de réseau ne perd rien : la musique reprend où elle en était.
- **En MP3** : environ 140 Mo par heure au plus sur le forfait de la voiture.
- **L'autoradio ne commande que lui-même**, jamais une enceinte de la maison, même groupée avec lui. Et « Bonne nuit », la voix d'Igor ou un appel à la maison ne touchent pas à la musique de la voiture.
- **À faire une fois** : dans Music Assistant, activer le fournisseur « Squeezelite » (déjà le cas si une enceinte de la maison s'en sert) ; dans le fichier des rôles, ajouter `enceinte: true` au rôle de l'autoradio. Si Music Assistant n'est pas sur la machine de Home Assistant : Réglages d'Igor → « Musique : adresse de Music Assistant ».
- **Ce qui est essayé, et ce qui ne l'est pas** : l'enceinte, face à la vraie bibliothèque que Music Assistant emploie pour ces lecteurs (lecture, enchaînement, pause, volume, arrêt). Pas encore : un vrai Music Assistant, ni la vraie voiture.

## 0.127.0 — L'interphone : Igor sait ouvrir la porte

Le cœur d'Igor, et une section « Interphone » dans les Réglages d'Igor. Le bouton de l'autoradio vient avec la prochaine version de l'application.

- **Igor peut ouvrir la porte de l'interphone**, sans passer par Home Assistant, par le service en ligne du fabricant. Il faut donc Internet, et la machine d'Igor doit pouvoir sortir vers ce service.
- **Il ne ferme pas** : l'interphone ne sait donner qu'une impulsion, la gâche se reverrouille seule. Igor ne connaît pas non plus l'état de la porte.
- **Réglages d'Igor → Interphone** : déposer le fichier de l'appairage, chercher les platines, choisir la platine et la sortie, nommer le bouton, voir la date de fin du certificat, essayer, effacer. Réservé au propriétaire d'Igor, au navigateur ; la section n'apparaît pas sur le mur.
- **Sur l'autoradio**, ce portail prend la place du bouton « en attente » (celui du boîtier de la voiture reste à côté, inchangé). Il se touche, puis demande une confirmation : il passe par Internet et marche donc d'où que soit la voiture.
- **Qui peut ouvrir** : vous au navigateur, votre téléphone et votre PC administrateurs, et un appareil dont le rôle porte `interphone: true` dans le fichier des rôles (à ajouter au rôle de l'autoradio, appairé par vous). Jamais le mur, jamais un PC ordinaire, jamais par la voix ni dans une discussion.
- **L'identité de l'appairage** (le fichier rendu par l'appairage fait sur place) se dépose une fois ; elle reste sur la machine d'Igor et n'est jamais relue ni affichée. Une identité ne sert qu'à un programme à la fois : une fois déposée, ne l'utilisez plus ailleurs.
- **Son certificat a une date de fin.** Passé cette date, il faut refaire l'appairage sur place : la bibliothèque ne sait pas le renouveler.
- Une ouverture à la fois, trois secondes d'écart au moins (quinze de plus si l'interphone n'a pas répondu : l'impulsion est peut-être partie), et chaque ouverture est notée dans le journal avec son auteur.
- **Réseau** : la machine d'Igor sort vers le service sur les ports 443 et 8883. Si le pare-feu bloque le second, « Chercher les platines » marche, mais pas l'ouverture.
- **À savoir** : la bibliothèque qui parle à l'interphone n'est pas officielle. Si le fabricant change son service, l'ouverture peut cesser de marcher.
- **Ce qui est essayé, et ce qui ne l'est pas** : le programme et les droits, face à un interphone inventé ; la bibliothèque réelle jusqu'au refus du réseau. Pas encore : une vraie ouverture depuis la machine d'Igor, ni la fabrication de l'image.

## 0.126.2 — Le portable : plus de boutons coupés net

- **Les réglages rapides** (Wi-Fi, Bluetooth…) : sur un écran où le volet ne tient pas en entier, une barre invisible coupait les boutons en haut et en bas. Le contenu va maintenant jusqu'au bord du verre et s'y efface en douceur, seulement du côté où il y a une suite.
- **La même correction partout sur le portable** : le volet d'Igor, les conversations, le lanceur, les machines virtuelles, les listes du Wi-Fi, du Bluetooth et des écrans, l'agenda et les rappels. Dans les fenêtres : les messages, les notes, les actualités, la colonne des pages et la rangée des pièces.
- **Le panneau de l'heure** ne dépasse plus d'un écran bas quand le mois compte six semaines.

## 0.126.1 — Le portable : la page Homelab dit quand le cœur d'Igor est en retard

- **« Élément introuvable » en ouvrant Homelab** : c'est ce qui s'affichait quand le portable était à jour, mais pas encore le cœur d'Igor. La page dit maintenant que le cœur est à mettre à jour, et se remplit d'elle-même une fois que c'est fait.

## 0.126.0 — Le portable : la page Homelab, et le PC administrateur a tout

Le cœur d'Igor et le bureau du portable : mettez les deux à jour.

- **Une page Homelab dans la colonne**, en trois onglets. **Machines** : serveurs, machines virtuelles, conteneurs, équipements et appareils, avec leur charge, leur adresse, leur VLAN et ce qui est à surveiller. **Réseau** : l'état d'OPNsense, le tunnel, les VLAN, les échanges, les connexions refusées et les règles. **DNS** : la part bloquée, les appareils qui demandent le plus, et les dernières requêtes, avec une recherche.
- **Elle agit aussi** : démarrer, arrêter ou redémarrer une machine, relancer le tunnel, allumer ou éteindre un réglage du pare-feu, renommer une machine ou changer son VLAN. Si des commandes sont désactivées dans Home Assistant, un bouton les active.
- **Ce qui coupe demande une confirmation**, dans une fenêtre à part. Démarrer part d'un clic.
- **Le PC administrateur a tous les droits d'office** : le son, le désarmement, la serrure et tous les appareils. Plus rien à ajouter dans le fichier des rôles. Seul `except`, s'il est écrit dans le rôle, retire encore quelque chose des pages et des boutons, pas de vos conversations avec Igor.
- **La serrure se commande depuis le PC**, dans l'onglet Sécurité. Verrouiller part d'un clic, déverrouiller demande une confirmation. Vous pouvez aussi le demander à Igor.
- **Ce qui ne change pas** : l'alarme ne se désarme jamais sans son code.
- **À savoir** : la page montre ce que Home Assistant et OPNsense donnent à Igor. Une machine sans commande dans Home Assistant s'affiche, mais ne se commande pas.
- **Ce qui est essayé, et ce qui ne l'est pas** : tout, face à une maison et à un réseau inventés. Pas encore : vos vraies machines, votre pare-feu, votre tunnel et votre serrure.

## 0.125.0 — La page Maison du portable : la sécurité et le son

Le cœur d'Igor et le bureau du portable : mettez les deux à jour.

- **Un onglet Sécurité complet** : la caméra en grand, qui se renouvelle environ une fois par seconde, sa position, « Prendre une photo » (rangée dans Images/Caméra) et « Masquer la caméra ». À côté, l'alarme, les détecteurs, la porte et ce qui s'est passé aujourd'hui. Quand l'alarme sonne, sa carte devient rouge.
- **L'alarme s'arme d'un clic.** La désarmer demande toujours son code, comme au téléphone.
- **Si votre alarme n'est qu'un interrupteur** (réglage « ce qui dit si elle est armée »), l'éteindre, c'est désarmer. Vos appareils ne peuvent plus le faire sans le code, ni directement, ni par un groupe, ni par une scène. Au mur, clé présente, et dans une conversation, Igor demande une confirmation. Un script ou une automatisation que vous avez écrits gardent leur effet.
- **Une ambiance qui touche à l'alarme** ne se lance pas depuis le PC tant que l'alarme est armée.
- **Un nouvel onglet Son** : la musique en cours avec sa pochette, la recherche, vos playlists, albums et radios de Music Assistant. Les volumes de la musique, de la télé et d'Igor sont séparés, sans volume général. Les enceintes se groupent, et le Bluetooth se connecte d'ici. Igor ne fait jouer que des éléments de Music Assistant, jamais une adresse Internet donnée à la place.
- **La caméra reste discrète** : son image n'est demandée que lorsque l'onglet est affiché, et jamais écran verrouillé. Masquée, ni le PC ni les applications n'en montrent d'image. L'afficher de nouveau demande une confirmation. « Direct » disparaît dès que l'image a plus de trois secondes.
- **Plus de quartier dessiné sous le plan 3D de la maison** : il n'apportait rien. Les cartes d'Explorer et de la page Téléphone ne changent pas.
- **À faire une fois** : dans les Réglages d'Igor, choisissez l'alarme, la caméra et les détecteurs. Pour le son et pour désarmer, le rôle du PC doit avoir les droits `son` et `disarm`.
- **Ce qui est essayé, et ce qui ne l'est pas** : les deux onglets face à une maison inventée. Pas encore : votre vraie caméra, votre vraie alarme, Music Assistant et vos enceintes.

## 0.124.0 — Le portable : la même carte que le téléphone, et des conversations complètes

Le cœur d'Igor et le bureau du portable : mettez les deux à jour.

- **La même carte partout** : Explorer et la page Téléphone du PC prennent la carte Mapbox du téléphone, avec les couleurs d'Igor. Dans Explorer, elle ne change plus de lumière selon l'heure.
- **Vos lieux sont dessus** : votre maison, votre voiture là où elle est garée, votre travail et vos lieux gardés. Les douze familles de lieux du téléphone y sont aussi, avec leurs icônes et leurs couleurs. L'écran est plus grand, il en montre donc davantage. Dans la recherche vide, vos lieux sont proposés d'abord.
- **Explorer est dans la colonne des pages** et parmi les applications d'Igor.
- **Conversations** : joignez des photos et des documents, dictez un message, et faites lire une réponse à voix haute.
- **F12** : l'enregistrement passe par un autre chemin du site. L'ancien refusait les fichiers de plus de 16 Ko, donc presque tous vos messages.
- **Machines virtuelles** : « Nouvelle machine » est en tête, avec deux choix : depuis une image ISO (votre fichier), ou depuis le catalogue (Fedora, Debian, Ubuntu…, téléchargés par Boxes).
- **Le défilement garde son élan** à deux doigts, vers le haut comme vers le bas, dans tous les menus et toutes les pages d'Igor.
- **Un message qui échoue ne perd plus rien** : son texte et ses fichiers reviennent, prêts à être renvoyés.
- **Un tableur piégé** ne peut plus faire tomber Igor.
- **À savoir** : la page Téléphone joint maintenant Mapbox pour sa carte. Mapbox voit donc la zone affichée, comme avec le téléphone, et cette sortie se referme dès que la carte n'est plus montrée. Explorer s'ouvre maintenant sur votre maison : Mapbox voit cette zone. Sans jeton public ou sans Internet, le quartier dessiné par Igor reste affiché.
- **Ce qui est essayé, et ce qui ne l'est pas** : les vraies fenêtres, enfermées, face à un faux Mapbox et à un pavé simulé. Pas encore : le vrai Mapbox, le vrai site pour F12 et la dictée, la carte graphique et le pavé du portable.

## 0.123.0 — Explorer sur le PC

Le cœur d'Igor et le bureau du portable : mettez les deux à jour.

- **Une fenêtre « Explorer »** (Super + X, ou « Explorer » dans le lanceur) : la carte en relief de Mapbox, comme sur le téléphone. Tout flotte sur la carte : la recherche, les lieux (À voir, Transports, Manger, Stations, Parcs), la fiche d'un lieu avec ses horaires, le fond satellite, et l'échelle du quartier à la Terre entière.
- **« Y aller »** compare la marche, les transports, le vélo et la voiture, depuis votre téléphone. **« Envoyer au téléphone »** y ouvre le trajet. Pas de guidage sur le PC, qui n'a pas de GPS. À pied, la durée et le tracé sont là, pas encore la liste des rues.
- **Votre position** est celle du téléphone, demandée quand vous l'appelez, jamais gardée sur le PC.
- **C'est la seule fenêtre d'Igor qui joint Internet**, et seulement deux adresses de Mapbox. Mapbox voit les zones regardées et l'adresse Internet du PC, comme avec le téléphone. Elle reçoit le jeton public de Mapbox, jamais une autre clé. Écran verrouillé, elle se vide et ses connexions sont coupées.
- **Il faut** un PC administrateur, et un jeton public de Mapbox réglé dans Igor. S'il est limité à certaines adresses, celle de votre site d'Igor doit en faire partie.
- **Ce qui est essayé, et ce qui ne l'est pas** : la vraie fenêtre, enfermée, face à un faux Mapbox et à une page hostile. Pas encore : le vrai Mapbox, la carte graphique du portable et la fluidité, le raccourci sur le vrai portable.

## 0.122.0 — Le portable : réponses mises en page, fonds de carte et machines à jour

Le cœur d'Igor, igor-geo (la carte) et le bureau du portable : mettez les trois à jour.

- **Les réponses d'Igor sont mises en page**, dans les conversations comme dans le volet : titres, listes, tableaux et graphes (courbe, barres, parts). Un bouton montre les valeurs d'un graphe.
- **Igor compose ses réponses sur le portable, comme au mur** : des blocs, des questions avec leurs réponses à toucher, des boutons. Survolez un bouton pour lire ce qu'il fera. Un geste sensible (serrure, alarme, portail) ne part jamais d'ici.
- **Un fond de carte aux couleurs d'Igor** : votre quartier sous le plan de la page Maison, et les rues autour de votre téléphone dans la page Téléphone. Le portable n'envoie aucune position : c'est Igor qui choisit le lieu. Si votre carte de secours ne couvre pas la zone, igor-geo lit les morceaux qui manquent chez Protomaps, qui voit alors la zone (à un kilomètre près), jamais l'adresse. Sans carte, les pages restent comme avant.
- **La page Maison avec une seule pièce** : plus de rangée « Toutes », le plan remonte et la liste n'est plus coupée.
- **Des animations** quand vous changez d'onglet et quand vous touchez une lampe, un volet ou une ambiance.
- **Trois doigts sur le pavé tactile** : vers le haut, le lanceur ; vers le bas, ce qui est ouvert se referme, sinon les réglages rapides. À gauche et à droite, rien ne change.
- **Un panneau « Machines virtuelles »** (Super + O) : une carte par machine, avec ce qu'elle atteint (Internet, la maison, vos fichiers), si ses données sont conservées et si elle est ouverte. On y choisit un fichier à ouvrir dans une machine jetable, ou une image ISO à installer. En haut, l'état des mises à jour automatiques.
- **Un lien ouvert dans une machine jetable passe par Mullvad Browser**, et la machine s'affiche avec tous les points de l'écran : le texte n'est plus flou.
- **La machine jetable et le navigateur isolé se mettent à jour seuls**, chaque jour, sur secteur. Ce qui les enferme attend votre accord, comme le reste du portable. Whonix et les machines que vous gardez se mettent à jour par leur propre système.
- **Le volet d'Igor revient seul à son accueil** : au bout de deux minutes sans un geste dans une conversation ou dans la liste, ou une minute après l'avoir refermé. Jamais pendant qu'Igor répond, écoute ou parle, ni volet ouvert avec un message commencé. La conversation n'est pas perdue : elle reste à un clic.
- **NixOS et son noyau, dans le volet** (groupe « Système ») : leurs versions, un bouton « Vérifier » qui cherche les mises à jour tout de suite, et « Installer » quand il y en a, avec ce qui change (NixOS, Igor). Rien ne s'installe sans votre accord ni votre mot de passe.
- **F12** : un enregistrement refusé dit maintenant pourquoi, et la raison va au journal d'Igor.
- **Les notifications d'Igor retrouvent leur apparence** à l'ouverture de la session, et « Coûts » a son logo dans le lanceur.

## 0.121.0 — Relancer le tunnel d'internet depuis l'onglet Réseau

Le cœur d'Igor et l'intégration (les cartes) : mettez les deux à jour.

- **Un bouton pour relancer le tunnel d'internet**, sur la carte du routeur (onglet Réseau) et au mur (Machines, puis Réseau, onglets Éléments et Internet). Il apparaît seul dès qu'un script de Home Assistant nommé `script.relancer_tunnel` existe (`relancer_vpn` et `relancer_wireguard` marchent aussi). Il demande confirmation, montre que la relance est en cours, et dit quand a eu lieu la dernière, automatique comprise.
- **Proxmox par l'intégration de HACS** (`proxmoxve_custom`) est reconnu : le processeur et la mémoire des machines s'affichent au mur et sur la carte Proxmox.

## 0.120.1 — Bourse : la valeur des fonds non cotés

Le cœur d'Igor et le bureau du portable : mettez les deux à jour. Rien à changer dans vos valeurs suivies.

- **La valeur d'un fonds suivi par son code ISIN tient mieux.** Boursorama n'est plus demandé plusieurs fois en même temps ; si la première lecture échoue, Igor réessaie au bout d'une minute, plus au bout de dix ; et la dernière valeur connue, avec sa date, survit à un redémarrage.
- Si Yahoo Finance connaît un code sans en donner le cours, la valeur est lue sur Boursorama.
- **La page Bourse du portable** montre le jour de la valeur d'un fonds (« au 30/09/2026 ») et son nom dans le portefeuille. Un cours qui manque se dit « Cours indisponible », plus « Aucune valeur ». « Ne plus suivre » marche aussi pour un fonds.
- Si Boursorama répond sans valeur lisible, le journal d'Igor le dit.

## 0.120.0 — Le bureau du portable, refait en relief

Le bureau du portable, et le cœur d'Igor, pour son bouton « Arrêter » et la conversation générale : mettez les deux à jour. Le verre reste ; les boutons, les curseurs et les champs prennent un relief doux, partout, écran verrouillé compris.

- **La page Maison est plus claire.** Le plan est au centre, vos pièces en haut, les commandes de la pièce choisie à droite, les ambiances, l'alarme et la porte en bas. Des filtres montrent les lumières, les volets, le chauffage ou la sécurité.
- **Toutes les pages ont la même disposition** : Téléphone, Conversations, Agenda, Notes, Rappels, Bourse, Actualités, Mémoire, Coûts et Réglages. La colonne de gauche passe de l'une à l'autre, Maison comprise. Les dates et les heures se tapent à la française (29/12/2026, 8h30).
- **Le lanceur s'ouvre sur des catégories** : Applications, Maison, Machines, Réglages, Fichiers récents, Conversations. Tapez pour chercher partout.
- **L'heure ouvre un panneau** : le calendrier, les rendez-vous, la météo et les rappels.
- **Des mots plus simples, partout** : « conversations », « Ne pas déranger », « Rester actif », « Désactivé ». Les longues explications ont disparu.
- **L'écran verrouillé** reprend le même relief. Un bouton y met le portable en veille ; pour redémarrer ou éteindre, ouvrez d'abord la session.
- **Sur un petit écran**, les réglages rapides défilent au lieu d'être coupés, et les fenêtres d'Igor s'adaptent.
- **Sans le blocage d'internet hors tunnel** (`coupeCircuit = false`), le message d'un tunnel coupé dit bien qu'internet peut passer hors du tunnel.
- **La demande d'empreinte ou de mot de passe** a l'allure du reste. Elle dit ce qui va se passer (« Couper le tunnel », « Autoriser l'appareil USB ») et montre toujours le message du système. Si elle tombe en panne, l'ancienne fenêtre prend le relais.
- **F12 ouvre le micro.** Un appui pour parler, un second pour envoyer ; ou gardez la touche enfoncée et relâchez. C'est le bouton micro, sans passer par l'œil.
- **Igor répond à voix haute quand vous lui parlez**, en plus de l'écrit. Son œil s'anime et une onde bouge pendant qu'il parle ; « Arrêter » (qui arrête aussi une réponse en cours d'écriture) ou refermer la fenêtre le fait taire. Si vous écrivez, il répond par écrit seulement. Il se tait écran verrouillé et pendant une visioconférence.
- **Parler ou écrire sous l'œil ne crée plus de conversation.** Vous êtes dans la conversation générale d'Igor, celle de l'assistant vocal du téléphone et de votre voix reconnue à la maison, avec la même mémoire (le portable doit avoir le rôle administrateur). Une conversation à part ne commence que si vous l'ouvrez dans « Conversations ».
- **Batterie dans la barre** : le chiffre est toujours noir ; la partie vide est plus claire pour qu'il s'y lise.
- **La conversation générale montre aussi ce qui s'est dit ailleurs** : au téléphone, en voiture, au mur et à la voix dans la maison, dans l'ordre des heures. « Mur » et « Maison » marquent ce qui vient de là quand Igor ne sait pas que c'est vous : il le montre, sans s'en servir pour la suite. Ce qui est dit en mode invité, ou par une voix qu'Igor ne reconnaît pas, n'y est jamais ; sans ces deux protections, les paroles d'un visiteur peuvent y figurer. Tout disparaît du portable quand l'écran se verrouille.
- **Les fenêtres en verre restent lisibles devant une page blanche.** Le verre fume davantage quand ce qui est derrière est clair ; il garde sa couleur et sa transparence.
- **Le navigateur isolé est net, et en AZERTY.** Il prend le clavier du bureau et la finesse de l'écran où il s'ouvre (déplacé sur un écran d'une autre échelle, rouvrez-le).
- **Copier-coller avec le navigateur isolé : Super + Maj + C.** Copiez sur le bureau, faites Super + Maj + C, puis Ctrl + V dans le navigateur isolé. Dans l'autre sens, copiez dans le navigateur isolé et refaites Super + Maj + C sans changer de fenêtre (c'est celle sous la souris qui compte). Du texte seulement ; `navigateurIsole.pressePapiers` doit être allumé.
- **Ce qui est isolé porte un liseré de couleur** : vert pour le navigateur isolé, rouge pour la machine jetable, ambre pour Whonix, blanc pour vos machines (Boxes). En plein écran, il disparaît.
- **Les applications X11 sont nettes.** La plupart se mettent d'elles-mêmes à la bonne taille ; une vieille application peut s'afficher petite. Avec un second écran moins agrandi, elles y paraissent plus grosses. Pour revenir en arrière : `igor.bureau.x11Net = false;`. Fermez puis rouvrez la session après la mise à jour.
- **Le tunnel coupé reste coupé** jusqu'à ce que vous le repreniez, ou jusqu'au redémarrage : ni une mise à jour ni une mise en veille ne le remontent plus. La barre continue de l'afficher en rouge.
- La page Téléphone donne la position en texte ; il n'y a pas encore de carte.

## 0.119.2 — Les applications se rouvrent, et le micro marche d'un clic

Le bureau du portable seulement.

- **Les applications qui ne démarraient plus depuis la 0.119.1 se rouvrent.** Le réglage censé les rendre nettes en est la cause probable : il est retiré (fermez puis rouvrez la session après la mise à jour). Elles peuvent être floues, comme avant.
- **Le micro marche d'un simple clic** : un clic pour parler, un second pour envoyer. Il fallait garder le bouton enfoncé, et rien ne le disait. Refermer la fenêtre d'Igor, ou oublier le micro ouvert plus de 30 secondes, abandonne l'écoute : rien ne part. S'il n'y a pas de micro, Igor le dit.
- **Le micro intégré** reçoit le micrologiciel dont beaucoup de portables ont besoin.
- **Le bouton « Le volet » s'appelle « Retour ».**
- **Les messages de mise à jour de Whonix sont plus clairs** : ils disent où cliquer (« Vérifier les mises à jour »), puis les étapes, dans l'ordre. Ce que vous installez pour le navigateur Tor vaut pour toutes les fenêtres jetables suivantes.
- **Éteindre et redémarrer la passerelle Whonix marche.** Depuis le lanceur ou l'arche, une notification répondait « Access denied ».
- **« Je l'ai » se voit aussitôt sur l'ordinateur.** La barre continuait d'afficher « Il sonne » jusqu'à la fin des deux minutes. Le téléphone prévient maintenant Igor dès que vous touchez « Je l'ai », et la barre suit en quelques secondes (il faut aussi la prochaine version de l'application du téléphone).

## 0.119.1 — Igor répond enfin sur le portable

Le bureau du portable. Le cœur d'Igor ne change que pour lui transmettre les détecteurs de fumée, de gaz et d'eau : mettez les deux à jour.

- **« Igor ne répond pas sur ce PC » est réparé.** Le service d'Igor ne démarrait jamais sur le portable, même appairé : sa protection lui cachait un dossier dont il a besoin. L'appairage déjà fait reste bon.
- **Les signes de la barre parlent, puis se taisent.** Quand quelque chose change, quelques mots sortent de l'icône, le temps de les lire, puis elle les ravale : il ne reste que sa couleur. Le pointeur dessus les fait revenir. Une question, ou le micro ouvert, reste affiché.
- **Igor parle dans la barre.** Une phrase sort de son œil, reste six secondes, puis il la ravale : un rendez-vous dans vingt puis cinq minutes, la batterie du portable ou du téléphone, une réponse prête, une lampe restée allumée quand vous partez, des mises à jour en attente, le disque presque plein. Blanc : pour information ; vert : bonne nouvelle ; ambre : à faire bientôt ; rouge : un danger, et rien d'autre (l'alarme de la maison sonne ; fumée, gaz, monoxyde de carbone ou fuite d'eau détectés), affiché tant qu'il dure ou que vous n'avez pas cliqué. S'il y en a plusieurs, le plus grave est nommé. Pendant ce temps, le nom de la fenêtre s'efface, puis revient. Un clic ouvre le bon panneau. Il se tait écran verrouillé, en plein écran, quand la caméra ou le micro servent, et pendant la concentration (sauf batterie presque vide) ; un danger passe toujours, sauf écran verrouillé, et devient une notification en plein écran.
- **Toutes les applications et tous les réglages au même endroit.** La touche Super (ou les quatre carrés, près de l'œil) ouvre le lanceur agrandi : un onglet Applications, avec les plus utilisées en haut, et un onglet Réglages (Wi-Fi, écrans, son, énergie, mises à jour…). Tapez pour chercher dans les deux ; Tab change d'onglet, les flèches se déplacent. Choisir un réglage ouvre sa page, sans rien changer.
- **La fenêtre d'Igor s'ouvre à gauche, sous son œil.** Les réglages rapides restent à droite.
- **L'arche de Whonix ne dit plus « à mettre à jour ».** À la place, une notification à chaque ouverture du navigateur Tor rappelle de vérifier, avec la commande à taper : `updatecheck`.
- **Tout se fait depuis l'arche** : un clic montre le détail, avec « Vérifier » pour la passerelle et pour le client, « Éteindre » et « Redémarrer ».
- **Plus de message « Heure à recaler ».** Après une veille, la passerelle se remet à l'heure en redémarrant seule. Si sa fenêtre est ouverte, elle attend sa fermeture, puis deux minutes (une demi-heure avant). Gardez-la donc ouverte pendant une mise à jour.
- **Plus de bouton vide sur les notifications.** Certains programmes prévoient une action quand on clique leur notification : elle s'affichait comme un bouton sans nom. Un clic sur la notification la lance désormais. Et la notification d'un appareil USB bloqué s'en va bien quand vous le débranchez.
- **Moins de fenêtres floues.** Les logiciels de type Electron venus du magasin s'affichent directement à la finesse de l'écran, s'ils y sont autorisés. Un logiciel encore flou : dans Flatseal, cochez « Wayland » pour lui, puis rouvrez-le.

## 0.119.0 — Tor est prêt dès l'allumage du portable

Le bureau du portable seulement.

- **La passerelle Tor s'allume avec le portable.** On peut toujours l'éteindre ; l'option `demarrageAuto = false` revient à l'ancien fonctionnement.
- **Super + Maj + T ouvre le navigateur Tor jetable.** Super + O, et l'arche de la barre, permettent aussi d'allumer et d'éteindre la passerelle.
- **Elle se remet à l'heure et se reconnecte toute seule** après une veille, en redémarrant proprement. Jamais pendant que sa fenêtre est ouverte, ni dans la demi-heure qui suit : gardez-la ouverte pendant une mise à jour.
- **L'arche de la barre dit ce qui se passe** : « Tor démarre… », « Tor se recale… », « Tor attend », « Tor s'éteint… », « Tor bloqué » en rouge. Verte quand tout va bien, pâle quand elle est éteinte.
- **« Autoriser cette fois » autorise enfin l'appareil USB** : il manquait au système la commande qui demande votre mot de passe ou votre doigt. Et si l'autorisation n'aboutit pas, la notification revient et dit pourquoi, au lieu de disparaître.
- **Fermer la fenêtre de la passerelle (Super + Q) ne pose plus de question** : cela ne ferme que la fenêtre, la passerelle continue.
- **Whonix vous rappelle ses mises à jour, sans que vous ayez à ouvrir sa fenêtre.** Une notification et la barre le disent dès qu'une semaine a passé depuis la dernière. « Mettre à jour » ouvre la bonne machine et rappelle quoi taper ; à la fin, « C'est fait » remet le compteur à zéro. C'est un rappel de calendrier : le portable ne peut pas voir, du dehors, si une mise à jour existe vraiment.
- **Capture d'écran dans les réglages rapides**, en haut à droite : « Une zone » ou « Tout l'écran ». Les touches Impr et Maj + Impr marchent toujours.
- **Tor ne reste plus bloqué à 5 %.** Une règle de sécurité trop stricte refusait les paquets de la passerelle une fois chiffrés par le tunnel : Tor voyait « Connection refused », même tunnel monté.
- **Le câble réseau a son signe et son bouton.** Branché, une prise remplace le Wi-Fi dans la barre ; dans les réglages rapides, le rond « Câble » le coupe et le remet.
- **Un rond « Éveil » empêche la mise en veille**, dans les réglages rapides : l'écran ne s'éteint plus et ne se verrouille plus tout seul. Une tasse reste dans la barre pour ne pas l'oublier ; un appui dessus l'éteint. Super + L et la fermeture du capot marchent toujours ; verrouiller l'éteint aussi.
- **Le haut-parleur de la barre suit le volume** : barré quand le son est coupé, sans arc à zéro, un arc jusqu'à la moitié, deux au-delà.
- **Les machines Whonix ressemblent maintenant à celles de tout le monde.** Leur matériel virtuel est celui des définitions officielles de Whonix ; seule la façon de les relier au réseau diffère, du côté du portable. Avant, il s'en écartait (cœurs, mémoire, horloges, son), et leurs adresses matérielles étaient les mêmes sur tous les portables d'Igor. Après l'installation, éteignez puis rallumez la passerelle une fois.
- **Après une mise en veille**, la passerelle redémarre dès une minute d'écart, et un navigateur Tor resté ouvert est signalé : son heure est fausse, il faut le rouvrir.
- **Une alerte de sécurité refermée** dans un outil de développement d'Igor (`vite`). Il ne sert pas à Igor en marche.

## 0.118.0 — Les machines virtuelles, les écrans et le son d'un geste

Le bureau du portable seulement.

- **Toutes les machines au même endroit** : Super + O, ou « machine », « vm », « tor », « banque » dans le lanceur. La machine jetable, avec ou sans Internet, le navigateur Tor, le navigateur isolé, et les machines que vous gardez. Si l'une refuse de s'ouvrir, une notification dit pourquoi.
- **Clic droit, « Ouvrir dans une machine jetable »** : sur un fichier dans Fichiers, et sur un lien dans Firefox.
- **Des machines que l'on garde, avec le système de votre choix** : « Créer une machine » ouvre GNOME Boxes ; une fois créée, la machine est dans le lanceur, par son nom. À allumer par `sudo igor-suite vm`.
- **Une page « Écrans »** (Super + P, F9, ou le rond « Écran ») : prolonger ou recopier, placer l'écran à gauche, à droite, dessus ou dessous, choisir sa résolution et la taille de l'affichage. Chaque écran retrouve ses réglages quand on le rebranche. Une résolution qui ne convient pas s'annule toute seule au bout de 15 secondes.
- **Une page « Son »** (la ligne au casque de Super + R) : choisir la sortie, écran HDMI compris, et maintenant aussi le micro.

## 0.117.0 — Le bureau du portable bouge en douceur, et ses fenêtres se voient

Le bureau du portable seulement.

- **Les fenêtres se détachent du fond d'écran**, terminaux compris, même quand elles n'ont pas la main : le fond d'écran est plus sombre, les fenêtres un peu plus claires, et celles que vous n'utilisez pas sont moins assombries. Toujours sans contour.
- **La pile est plus petite** : elle a maintenant la taille des autres signes de la barre.
- **Les notifications entrent par le bord droit et ressortent par là**, puis les autres remontent. La première et la dernière aussi, qui apparaissaient et disparaissaient d'un coup.
- **Les boutons répondent en douceur** : la question « Couper le tunnel ? » monte à la place de la ligne du bas, puis s'efface ; les pictogrammes et les couleurs se fondent au lieu de sauter ; les signes de la barre s'ouvrent et se referment ; dans les volets, ce qui apparaît pousse le reste. « Oui » ne se presse qu'une fois la question en place : un double clic sur « Éteindre » n'éteint plus rien par mégarde.
- **Le cadenas, le Wi-Fi, le son et la pile ne font plus qu'un seul bouton** : ils ouvrent le même volet, ils s'éclairent donc d'un bloc au passage de la souris. La molette et le clic du milieu sur le son marchent toujours. L'arche de Whonix (qui montre son détail) et « Hors tunnel » (qui propose de reprendre) restent à part, à gauche du groupe.
- **Les points des bureaux, en haut à gauche, ne clignotent plus** quand vous allez sur un bureau qui n'existait pas encore.

## 0.116.2 — La mise à jour du portable va jusqu'au bout

Le bureau du portable seulement.

- **`igor-maj` met enfin la nouvelle version en service.** Il la construisait et la rangeait, puis s'arrêtait sur « No such file or directory: 'systemd-run' » : un outil du système lui manquait.

## 0.116.1 — La mise à jour du portable recommence toute seule

Le bureau du portable seulement.

- **`igor-maj` ne s'arrête plus en chemin** quand une nouvelle version arrive pendant qu'elle prépare la mise à jour (une fusion faite au même moment, par exemple). Elle remet tout comme avant, montre le nouvel état et vous demande de nouveau de confirmer. Rien ne s'installe sans que vous l'ayez vu.

## 0.116.0 — Le tunnel se coupe d'un appui, et Whonix se voit dans la barre

Le bureau du portable seulement. Rien ne change pour la maison, le téléphone ni le mur.

- **Couper et reprendre le tunnel** : le rond « Tunnel » des réglages rapides, à côté du Wi-Fi et du Bluetooth, n'est plus un simple témoin. Un appui propose de couper le tunnel, en rappelant que tout sortira à découvert ; un autre, plus tard, le reprend. Le mot de passe ou le doigt est demandé dans les deux cas.
- **La passerelle Whonix dans la barre** : une petite arche, à côté du cadenas. Verte quand Tor est relié à travers le tunnel, ambre quand la passerelle tourne sans y arriver, pâle quand elle est éteinte. Un appui montre le détail : la passerelle, le pont interne, le tunnel, Tor et les navigateurs jetables ouverts. Elle n'apparaît que si Whonix est installé.

## 0.115.0 — Le bureau du portable : verre clair et fond en relief

La nouvelle apparence du bureau d'Igor sur le portable (croquis 223). Rien ne change pour la maison, le téléphone ni le mur.

- **Un fond en relief** : des collines gris très sombre, la même image pour tous, remplacent l'ancien fond en bosses grises.
- **La barre, allégée** : plus de bandeau sous la barre ; l'œil, le titre, les espaces, l'heure au centre, et à droite le Wi-Fi, le son et la pile. La pile et ses pictogrammes sont redessinés plus nets (fini le petit éclair à côté).
- **Le verre liquide** : les panneaux (réglages, heure, lanceur, volet, notifications) sont posés comme des plaques de verre clair sur le fond — un fond flouté et un bord poli, à la place de l'ancien relief gris. Sur un portable sans carte graphique, un simple fond mat sombre prend le relais, sans casse.
- **Des fenêtres mates et sans contour**, accordées au bureau.
- **Les réglages rapides** : huit ronds (Wi-Fi, Bluetooth, tunnel, concentration, lampe, nuit, écran, avion), les glissières lumière/son/clavier, le son, le lecteur, l'énergie, et le pied de session (verrouiller, veille, redémarrer, éteindre). La lampe a quitté la barre pour les réglages : un appui l'allume, son nom ouvre la pièce.
- **Les notifications à boutons** : chaque notification peut porter ses actions (Ouvrir, Réessayer, Autoriser, Ignorer…).
- **Le bouton « Autoriser cette fois » des appareils USB** : il ne faisait rien et il fallait passer par le terminal. La demande de mot de passe (ou de doigt) s'ouvre maintenant comme prévu.
- **L'appairage du portable ne plante plus** : le paquet du service oubliait tout un dossier (les pages agenda, rappels, notes…), ce qui faisait échouer « Présenter ce portable à Igor » avec une erreur. Le paquet est complet, et une vérification à la construction empêchera que ça revienne.
- **L'accent ambre** marque ce qui est allumé ; le reste reste gris et calme.
- **L'écran de verrouillage, refait** : le même fond en relief, un champ mat sans contour qui ne se montre qu'à la réponse (ambre pendant la vérification, rouge à l'échec). Et surtout, un message sobre et en français quand l'empreinte ou le mot de passe n'est pas reconnu — « Non reconnu, réessayez » — au lieu de l'ancien « Ce n'est pas ça ». Aucun texte anglais ne peut plus apparaître.

## 0.114.0 — Le bureau du portable, après son premier vrai démarrage

Les premiers retours du bureau d'Igor sur un vrai portable. Rien ne change pour la maison ni pour le téléphone.

- **Le son se règle** : la glissière du son restait à 0 et les touches du clavier ne faisaient rien. La surcouche ne recevait pas le volume de PipeWire ; c'est réparé, et un essai avec un vrai PipeWire le garde.
- **Les ombres sans rayures** : les ombres des tuiles et des panneaux montraient des traits fins. Elles sont repeintes autrement, en dégradé continu.
- **Après l'installation, une seule commande** : `sudo igor-suite` passe avec vous les mots de passe, la phrase du disque (ajouter la nouvelle, retirer l'ancienne une fois la nouvelle essayée au démarrage), l'empreinte, le tunnel, l'appairage, les logiciels, les modules, les machines virtuelles (jetable et Whonix, images vérifiées par leur signature), la clé FIDO2 et le micrologiciel. Chaque étape se saute ou se relance seule.
- **Un magasin de logiciels** : Bazaar, avec Flatpak et la source Flathub. On cherche, on clique, c'est installé ; Flatseal montre et réduit les droits de chaque logiciel.
- **Mettre à jour un portable déjà installé** : `sudo bash installer-igor.sh maj` corrige le clavier, fait suivre la version publiée d'Igor (les premiers portables suivaient une branche de travail et n'auraient rien reçu) et remet tout comme avant si la construction échoue.
- **Les accents à la connexion et au démarrage** : la phrase du disque et l'écran de connexion utilisaient une vieille carte de clavier où la touche « é » écrit « { ». Un mot de passe avec un accent, choisi dans le bureau, y était refusé. Ils utilisent maintenant la carte française complète.
- **L'œil d'Igor est centré** : sa pupille pouvait partir d'un demi-pixel de côté dans l'anneau.
- **Le pointeur** : la flèche noire classique, la même dans tous les logiciels.
- **Plus de croix dans les barres de titre** : les boutons « fermer » et « agrandir » des fenêtres sont retirés. Une fenêtre se ferme avec Super + Q.
- **Les pictogrammes des logiciels** : Nautilus affichait un carré flou à la place de ses pictogrammes ; le jeu de pictogrammes manquait, il est installé.
- **Ce qui manquait à un bureau** : la corbeille, les clés USB et disques externes dans le gestionnaire de fichiers (montés d'un clic, jamais tout seuls), et la fenêtre « Ouvrir un fichier » des logiciels.
- **Des effets plus soignés** : un flou plus large et plus fin derrière la barre et les panneaux (avec un grain léger qui évite les paliers), y compris derrière les menus des logiciels, et une ombre large et douce sous les fenêtres.
- **Wi-Fi et Bluetooth, sans quitter le panneau** : une flèche au bout de chaque tuile ouvre la liste. Choisir un réseau, taper son mot de passe, couper, oublier ; relier un casque ou une souris, voir sa batterie.
- **Un clic sur l'heure** ouvre le mois et la journée : les rendez-vous du jour choisi, les prochains rappels, la météo de quatre jours. Les flèches ou la molette changent de mois. « Rendez-vous » et « Ouvrir l'agenda » ouvrent la page Agenda ; rien ne s'écrit depuis ce panneau, et tout y est oublié quand l'écran se verrouille. Il faut un PC administrateur, présenté à Igor ; sinon le calendrier reste, sans les rendez-vous.
- **Le verre fumé** : les panneaux, les menus et les fenêtres posées par-dessus les autres laissent voir un fond flouté et assombri, avec un bord poli. Un reflet suit le pointeur sur les tuiles. Les vidéos et les images restent opaques.
- **Des mouvements à ressort** : fenêtres, bureaux, panneaux et tuiles.
- **La batterie redessinée** : un trait fin comme les autres pictogrammes, verte avec un petit éclair pendant la charge.
- **Ce que les listes ne font pas** : un appareil Bluetooth qui réclame un code s'appaire avec `bluetoothctl`, un Wi-Fi d'entreprise avec `nmtui`. Un réseau caché n'apparaît pas.
- **Ce qui est essayé** : le son avec un vrai PipeWire et une sortie factice ; le panneau de l'heure à la souris et au clavier, face à un faux service ; les listes Wi-Fi et Bluetooth face à un faux NetworkManager et un faux BlueZ (le mot de passe lui parvient et n'apparaît pas dans le journal de la surcouche) ; les ombres et l'œil sur le banc sans écran ; la configuration par Hyprland lui-même ; la phrase du disque avec le vrai `cryptsetup` sur des disques de test. la signature des images de Whonix avec une clé et une archive de test. **Pas essayé sur le portable** : `igor-suite` et `maj` en vrai, Flathub, les machines virtuelles, la vraie archive de Whonix ; une vraie connexion Wi-Fi ou Bluetooth depuis les listes, le verre, les ressorts, le flou, l'ombre des fenêtres, le pointeur, les barres de titre et les pictogrammes ne se voient que sur un vrai écran.
- **Pour l'avoir sur le portable** : téléchargez à nouveau `installer-igor.sh` (guide `bureau/nixos/INSTALLER.md`), lancez `sudo bash installer-igor.sh maj`, fermez et rouvrez la session, puis `sudo igor-suite`.

## 0.113.0 — Les pages d'Igor en fenêtre, sur le portable

- **Un script d'installation pour le portable** (`bureau/nixos/installer-igor.sh`) : après l'installateur graphique de NixOS, il pose les fichiers d'Igor, vérifie ce que l'installateur a fait (disque chiffré, pas de bureau concurrent), pose vos réglages et construit le bureau, tout ce qui est risqué éteint. `… tunnel` allume ensuite le tunnel après avoir vérifié la forme du fichier WireGuard, sans jamais l'afficher. Il n'efface aucun disque, n'écrit aucun secret et ne redémarre pas. Essayé sur un banc (dossier à la place de `/etc/nixos`, configuration évaluée), jamais sur un vrai portable.
- **Une fenêtre « Igor » sur le PC** (Super + G) : les pages que vous connaissez du téléphone, dans une vraie fenêtre, avec une colonne à gauche pour passer de l'une à l'autre. Il faut un PC administrateur.
- **Fils** : lire, écrire (la réponse s'écrit sous vos yeux, avec « Arrêter »), chercher, renommer, épingler, supprimer. Igor Code s'y lit et s'y continue, en texte seulement : il travaille chez Igor, jamais sur le portable.
- **Mémoire** : lire, chercher, corriger, ajouter, oublier et rétablir un souvenir.
- **Agenda** : le jour, la semaine ou le mois ; créer, modifier, supprimer un rendez-vous.
- **Notes** : lire, écrire (Ctrl + S enregistre), cocher une case, la corbeille.
- **Rappels** : créer, modifier, mettre en pause, supprimer. Les tâches qu'Igor s'est données et les rappels « quand… » s'y lisent et se mettent en pause, mais ne se modifient pas d'ici.
- **Aussi, plus simplement** : la Bourse (les valeurs suivies et leur courbe, chercher et suivre une valeur, le portefeuille en lecture), les Actualités (les titres, sans lien ni image), Retrouver mon téléphone (le faire sonner, sa batterie, sa position en chiffres, sans carte), les Coûts (le mois, le seuil d'alerte), les Réglages d'Igor (en lecture : ce qui est réglé ou non).
- **Pour l'ouvrir** : Super + G, ou le début du nom d'une page dans le lanceur (« mém », « agenda »…). Dans la fenêtre : Ctrl + K pour aller à une page, Ctrl + 1 à 9, F5 pour relire.
- **Ce qui est protégé** : la fenêtre n'a ni réseau, ni accès à vos fichiers, et n'écrit rien sur le disque. Aucun lien ne s'ouvre, aucune clé ne se saisit ni ne s'affiche. Écran verrouillé, ou service d'Igor muet, la fenêtre se vide. La serrure ne se commande toujours pas depuis le PC. Un PC borné ne lit plus la Bourse (le téléphone ne change pas).
- **Supprimer un fil, tout effacer la mémoire** : la question est posée par le service d'Igor, dans une petite fenêtre à part, hors de la cloison de la fenêtre « Igor » : ni une page ni la fenêtre, même prises, ne peuvent y répondre. Elle nomme le fil à supprimer ; pour la mémoire, il faut taper EFFACER.
- **Ce que le tri par page vaut, sans détour** : chaque page ne peut demander que ce qui la concerne, et cela protège d'une page fautive. Cela ne protège pas d'un moteur web entièrement pris par une faille : il aurait les commandes des dix pages, y compris lire vos fils et vos notes et écrire à Igor dans un fil. Il resterait enfermé (ni réseau, ni fichiers), sans les deux confirmations ci-dessus, sans la serrure, et sans rien écran verrouillé.
- **Reporté à plus tard** : ouvrir un fil « en grand » depuis le volet ; les pièces jointes et la dictée dans les fils ; la carte du téléphone ; modifier les réglages d'Igor ou le portefeuille de Bourse depuis le PC ; les autres pages d'Igor (Explorer et Igor Sport attendent la carte). « Maison » et « Parler à Igor » ne sont dans la colonne que pour rappeler leurs touches (Super + M, Super + I).
- **Pour s'en passer** : `igor.bureau.pages.enable = false;`. Rien de plus sur le disque : c'est le moteur de la fenêtre « Maison ».
- **Ce qui est essayé, et ce qui ne l'est pas** : tout a été essayé sur des bancs (des données inventées, le vrai moteur web dans sa cloison sur un compositeur sans écran, une page hostile qui tente de sortir de son rôle) et les routes du site ont été essayées avec un PC administrateur et un PC borné. **Rien n'a encore tourné sur un vrai portable ni devant votre vrai Igor** : Super + G sous Hyprland, les deux fenêtres côte à côte, le format français des champs de date et d'heure, la fenêtre de confirmation lancée par le service (essayée sur un banc, jamais depuis son unité systemd ni sous Hyprland). Le guide (`bureau/nixos/INSTALLER.md`) dit quoi vérifier.

## 0.112.0 — La fenêtre « Maison » du portable

- **La maquette de la maison sur le PC** (Super + M) : la même maquette que le mur, couchée en paysage, avec une pastille par appareil. Un clic allume ou éteint, le clic droit ouvre la fiche (luminosité, blanc, couleur). Une touche de 1 à 9 choisit une pièce : la maquette s'en approche et ses appareils s'affichent à droite ; Échap revient à la maison entière. En bas : « Tout éteindre » (Ctrl + E, sans confirmation), les ambiances, le volet. « ? » rappelle la souris et le clavier.
- **Pour l'ouvrir** : Super + M (qui ramène la fenêtre si elle est déjà ouverte), « Maison » dans le lanceur, « Toute la maison » dans le volet, ou le clic du milieu ou droit sur la pastille lampe de la barre. Le clic simple sur cette pastille allume ou éteint maintenant la lampe de la pièce.
- **L'alarme, avec le code** : armer demande une confirmation ; désarmer demande le code de l'alarme, tapé à chaque fois, jamais gardé, vérifié par le site. Trois codes faux bloquent ce PC. Il faut que le rôle du PC en ait le droit.
- **Depuis le portable, la serrure se lit mais ne se commande pas** : ni par la fenêtre, ni par le volet, ni en le demandant à Igor depuis le PC, même administrateur. Le téléphone ne change pas.
- **Les actions lourdes** (un garage, un portail) posent une question avant d'agir dans la fenêtre ; le volet et le lanceur, eux, les refusent en le disant.
- **Sans tunnel** : la fenêtre montre la dernière vue, estompée, avec son heure, et ne commande rien. Cette dernière vue n'est gardée qu'en mémoire, jamais sur le disque. Écran verrouillé, la fenêtre se vide.
- **« Placer »** (PC administrateur) : glisser les pastilles et les meubles là où ils sont vraiment ; le mur prend les mêmes places.
- **Sans plan déposé**, la fenêtre marche quand même : les pièces en tuiles.
- **Ce que cela coûte** : un moteur web embarqué, environ 0,9 Go de plus sur le disque du portable. Il est enfermé : pas de réseau, pas d'accès à vos fichiers, et il ne peut joindre du service d'Igor que les commandes de la maison (ni vos fils, ni la voix, ni le téléphone). Pour s'en passer : `igor.bureau.maison.enable = false;`.
- **Ce qui est essayé, et ce qui ne l'est pas** : tout a été essayé sur des bancs (une maison inventée, un faux Home Assistant, un compositeur sans écran, le vrai moteur web dans sa cloison) et le service du PC a été essayé devant les vraies routes du site. **Rien n'a encore tourné sur un vrai portable** : le dessin de la maquette par la carte graphique à travers la cloison, Super + M qui ramène la fenêtre, et le refus de capture d'écran posé dans Hyprland restent à vérifier chez vous (le guide dit comment).

## 0.111.0 — Igor sur NixOS : le bureau du portable

- **Un seul fichier à ajouter à votre configuration** : sur un portable sous NixOS, `igor.nix` (le nom de votre compte, la pièce, vos Wi-Fi) suffit à décrire tout le bureau d'Igor. Le pas à pas, écrit pour qui débute sur NixOS, est dans `bureau/nixos/INSTALLER.md`.
- **La barre** : l'œil d'Igor, vos bureaux, l'heure, la maison, la musique, le téléphone, la batterie.
- **Le volet d'Igor** (Super + V) : lui écrire et lire sa réponse au fil de l'eau, le téléphone (le faire sonner), la batterie et le disque, la version du système en service, les notifications gardées. Quand tout ne tient pas à l'écran, un fondu en bas et une barre fine montrent qu'il reste à lire.
- **Les réglages rapides** (Super + R) : Wi-Fi, Bluetooth, mode avion, son, luminosité de l'écran et du clavier, lumière de nuit, profils d'énergie, verrouiller, veille, éteindre.
- **Le lanceur** (la touche Super seule) : vos applications, les appareils de la maison (Entrée allume ou éteint), vos fichiers (par leur nom), vos fils de discussion, ou une question posée à Igor. Un lanceur, un script ou un programme trouvé parmi vos fichiers ne se lance jamais d'ici : c'est son dossier qui s'ouvre.
- **La maison dans le volet** : les appareils de la pièce du portable, à allumer, éteindre ou régler d'un geste.
- **La voix** : tenez la touche d'Igor (F12) ou Super + I, parlez, relâchez. Un témoin rouge reste dans la barre tant que le micro est ouvert ; il ne s'ouvre jamais écran verrouillé, ni à la demande d'Igor, et si l'écran se verrouille pendant l'écoute, elle s'arrête aussitôt sans rien envoyer.
- **Les mêmes fils que sur le téléphone** (PC administrateur) : ce que vous écrivez dans le volet part dans un vrai fil de discussion. La réponse s'écrit sous vos yeux, avec ce qu'Igor est en train de faire, et un bouton « Arrêter ». « Nouveau fil » en ouvre un autre ; « Vos fils » les liste et les cherche ; on commence sur le portable et l'on continue sur le téléphone, ou l'inverse.
- **Le PC administrateur** : avec un rôle administrateur (à créer sur le site, le guide donne l'exemple), le portable fait presque tout ce que fait le téléphone, Igor Code compris. Sa clé vaut alors celle du téléphone : le guide en donne la liste complète (maison, SMS et appels par le téléphone, voiture, mur, appareils, clés des services, mises à jour) et dit comment révoquer le PC depuis le site. Restent au téléphone : le PC lit le carnet de la montre sans rien y écrire ni effacer, et les « tout effacer » de la montre, des trajets et de la musique ne s'ouvrent pas depuis un PC. « Tout effacer la mémoire », lui, est ouvert au PC administrateur comme au téléphone administrateur (votre choix) ; il reste fermé au PC borné. Le portable n'exécute rien de ce qu'un fil contient, et n'accepte toujours que trois ordres d'Igor : verrouiller, concentration, notification.
- **Le PC borné** (sans rôle administrateur) : les fils de discussion lui sont fermés, comme le dit le guide. Le volet le dit et garde la question simple : vous demandez, Igor répond, avec les seuls appareils que le rôle permet.
- **Les appareils USB** (USBGuard) : une clé ou un câble branché après le démarrage ne fait rien tant que vous ne l'avez pas autorisé. Une notification dit ce qui est bloqué et tout ce que l'appareil prétend être (« clavier » en premier), avec « Autoriser cette fois », qui demande votre mot de passe d'administrateur ou le doigt : aucun programme ne peut autoriser un appareil à votre place. Ce qui est branché au démarrage est accepté, pour ne jamais vous enfermer dehors ; écran verrouillé, rien de nouveau n'est accepté. Igor et le site n'en savent rien et n'y peuvent rien.
- **Le navigateur isolé** (`igor-navigateur-banque`) pour la banque : il ne voit ni vos fichiers, ni vos clés, ni le navigateur de tous les jours, et s'ouvre dans sa propre fenêtre, avec son propre écran : il ne peut ni taper à votre place, ni capturer l'écran, ni lire le presse-papiers. Il garde ses sessions d'une fois sur l'autre. Ses réglages de sécurité sont verrouillés (HTTPS seulement, aucune extension, pas de « continuer quand même » devant une alerte de certificat) : ni une page ni un clic par mégarde ne les change. Deux ouvertures que vous pouvez refermer : **le son, en sortie seulement** (toujours ni micro ni caméra), et **le copier-coller par un geste** (« Coller dans le navigateur isolé », « Copier depuis le navigateur isolé » : du texte, une fois, dans un sens ; ce que vous copiez depuis lui, un IBAN par exemple, ne reste pas dans l'historique du presse-papiers). Le guide dit ce que chacune rouvre.
- **La machine jetable** (`igor-jetable fichier`) pour ouvrir un fichier douteux sans réseau, dans une machine où rien ne survit. La machine est elle-même enfermée : le programme qui la fait tourner ne voit ni votre dossier personnel, ni vos clés, ni Igor, ni l'écran du bureau.
- **Ouvrir un lien douteux dans une machine jetable** : `igor-jetable --lien https://…`, ou « Ouvrir un lien dans une machine jetable » dans le lanceur (le lien copié est pris dans le presse-papiers). La machine a le réseau le temps de la visite, vers l'extérieur seulement : ni le portable, ni le réseau de la maison. Le site visité voit l'adresse de la maison (le trafic sort par le tunnel) : le guide le dit. Ce n'est pas Qubes, et le guide dit ce que chaque cloison ne protège pas.
- **Whonix : un navigateur Tor jetable** (`igor-jetable-tor`, ou « Navigateur Tor jetable » dans le lanceur) : la vraie passerelle Whonix fait passer par Tor une vraie Whonix-Workstation, neuve à chaque fois, qui ne peut joindre que cette passerelle et disparaît quand vous fermez sa fenêtre. Tor passe par-dessus le tunnel de la maison, jamais à découvert. **Les images sont à télécharger et à vérifier vous-même** : le guide `bureau/nixos/WHONIX.md` donne le pas à pas. À savoir : **une seule Workstation jetable à la fois** ; **on n'y ouvre pas un lien directement** (on le tape dans le Tor Browser) ; **le presse-papiers est fermé** entre le bureau et ces machines, comme le son et tout transfert de fichiers. Chaque machine tourne sous son propre compte sans droits, et aucune ne peut ouvrir l'écran ni le clavier d'une autre. Vous démarrez et arrêtez ces machines sans mot de passe (un réglage le redemande à chaque fois, si vous préférez). Ce n'est pas Qubes, et **rien de cela n'a encore démarré sur un vrai portable** : le guide dit ce qui est essayé, ce qui ne l'est pas, et les essais à faire.
- **Les applications de base** : Nautilus, le terminal foot, Firefox, et distrobox (avec podman) pour d'autres distributions. Dix versions du système sont gardées au démarrage ; le clavier est en français AZERTY.
- **L'habillage** : le terminal, les fichiers et Firefox aux couleurs et aux polices d'Igor. Rien n'est téléchargé, aucune extension n'est installée, aucun réglage de sécurité n'est touché ; `habillage.enable = false` l'enlève. Il n'a pas encore été vu sur un vrai écran.
- **Une panne de la maison qui dure** : `igor-tunnel pause` suspend le coupe-circuit (le portable sort alors à découvert, navigateur isolé et machine jetable compris ; Whonix, lui, ne sort plus du tout : jamais de Tor à découvert), `igor-tunnel reprise` le remet. Le mot de passe est demandé, une pastille rouge « Hors tunnel » reste dans la barre. La pause s'arrête aussi à la mise en veille (pas encore essayé sur un vrai portable) et au redémarrage, où le coupe-circuit est toujours fermé. Ni Igor ni le site ne peuvent le suspendre.
- **Le disque chiffré au démarrage** (éteint par défaut, guide `bureau/nixos/DEMARRAGE.md`) : en plus du mot de passe du disque, toujours gardé, on peut inscrire une clé FIDO2 (avec son code) et, pour la maison, un déverrouillage automatique par câble qui demande à la fois la puce du portable et la réponse d'un service de la maison. Cette voie « maison » exige le démarrage sécurisé à vos propres clés (option fournie) et se refuse sans lui. Rien de cela n'a été essayé sur un vrai démarrage : à faire pas à pas, mot de passe de secours en main.
- **Les notifications** : elles surgissent en haut de l'écran, puis attendent dans le volet. Pendant la concentration, seules les urgentes surgissent.
- **Les animations** : douces et courtes, à l'ouverture d'une fenêtre, en passant d'une fenêtre à l'autre, d'un bureau à l'autre (trois doigts), et pour chaque panneau. `animations = false` les coupe.
- **Les touches du portable** : son et luminosité font apparaître un indicateur ; elles marchent aussi sans la surcouche.
- **Le tunnel permanent et son coupe-circuit** : le tunnel WireGuard de la maison monte au démarrage, et rien ne sort du portable en dehors de lui. Son fichier, c'est vous qui le déposez à la main : il ne va dans aucun dépôt. `igor-portail` ouvre deux minutes pour la page d'accueil d'un Wi-Fi public, et le guide dit comment lever le coupe-circuit s'il vous enferme.
- **Le verrouillage reste celui du système** : l'écran de verrouillage, la veille, l'empreinte et le mot de passe administrateur sont ceux de NixOS. Igor n'y ajoute qu'une ligne de texte ; s'il s'arrête, tout cela continue.
- **Revenir en arrière** : chaque changement crée une version du système, et l'on peut redémarrer sur la précédente. `igor etat` et le volet disent laquelle est en service et combien sont gardées (cela remplace « mises à jour en attente », qui n'a pas de sens sous NixOS).
- **La pile dans la barre** : une vraie icône de batterie à côté du pourcentage, dont le remplissage suit le niveau ; un éclair quand elle charge, ambre sous 20 %, rouge sous 10 %.
- **« IGOR » écrit comme au mur et dans la voiture** : à côté de l'œil, le nom est en Barlow, en capitales espacées, gris doux, comme la signature du mur et de l'autoradio.
- **Les fenêtres flottantes** : Super + Maj + F sort une fenêtre de la grille (ou l'y remet). Elle se déplace à la souris (Super + clic gauche), se redimensionne (Super + clic droit, ou en tirant simplement son bord), reste au-dessus des autres et garde bordure, arrondi et ombre.
- **Le tunnel toujours sous les yeux** : un cadenas dans la barre, fermé et vert quand la maison répond, ouvert et ambre (« Connexion… ») quand le tunnel essaie sans y arriver, ouvert et rouge pendant la pause. Une notification dit quand il se connecte (au démarrage, et à chaque retour) et, une seule fois, quand il n'y arrive pas au bout de 30 secondes. Le tunnel se monte toujours seul au démarrage. Essayé avec de faux outils, pas avec un vrai tunnel.
- **La mise à jour assistée** (`miseAJour.enable = true`) : rien ne se met à jour tout seul, mais le portable regarde une fois par jour s'il y a du nouveau (sans rien télécharger ni installer, par le tunnel) et vous le dit : une notification « Des mises à jour sont disponibles depuis N jours », et une ligne dans le volet. Le bouton « Mettre à jour » ouvre un terminal sur la commande `igor-maj` : elle montre ce qui avance et ce qui change dans le système, demande confirmation au clavier, puis le système demande votre mot de passe (jamais une fenêtre d'Igor) et elle finit par « Version N en service », en disant si un redémarrage est conseillé. Si la construction échoue, rien n'est changé. Ni le site ni le service d'Igor ne peuvent la lancer. Rappel : une mise à jour installe aussi la dernière version du bureau d'Igor, avec les droits d'administrateur. Essayée à blanc seulement (fausses commandes), jamais sur un vrai NixOS.
- **Ce qui a été durci après une relecture de sécurité** : `sudo` demande toujours le mot de passe (le doigt ne confirme plus que les demandes faites à l'écran) ; rien ne traverse le portable hors du tunnel, et WireGuard ne sort que vers la maison ; le réseau n'est allumé qu'une fois le coupe-circuit en place ; le portable attend d'être verrouillé avant de s'endormir ; la touche du micro ne fait rien écran verrouillé ; un verrouillage demandé à distance n'est dit réussi que s'il a vraiment eu lieu ; le texte d'une notification ne peut plus se faire passer pour de la mise en forme. Le service d'Igor ne voit plus les prises du navigateur isolé, de la machine jetable ni des machines Whonix (leur écran et leur clavier). Le guide dit aussi ce que fait réellement une mise à jour, ce que l'enfermement du service ne garantit pas (« Igor peut-il être détourné en logiciel espion ? »), et qu'une machine virtuelle reliée « en pont » au réseau local échapperait au coupe-circuit : rien dans Igor n'en crée, n'en créez pas.
- **Ce qui est essayé** : la configuration est évaluée par NixOS, vérifiée par Hyprland, la surcouche tourne sur un banc sans écran avec des données fictives, le coupe-circuit et les règles de Whonix dans un réseau isolé (avec de fausses interfaces), les cloisons avec de vrais outils dans un bureau sans écran, le service par ses essais automatiques.
- **Ce qui reste à vérifier sur la vraie machine** : rien n'a encore tourné sur un portable. À regarder en premier : l'ouverture du bureau, le flou et les animations, les touches de son et de luminosité, la lumière de nuit, le verrouillage et l'empreinte, la veille, le tunnel et son coupe-circuit, l'appairage. La liste complète est à la fin du guide d'installation.

## 0.110.0 — Igor sur le PC, et retrouver le téléphone

- **Le PC devient un appareil d'Igor** : un nouveau rôle « bureau » pour un ordinateur. Un petit service (dossier `bureau/`) dit à Igor si vous êtes devant, la batterie, l'état du disque, et vous donne la commande `igor` dans le terminal : `igor "allume le bureau"`, `igor telephone`, `igor sonner`.
- **Retrouver le téléphone** : depuis le PC, voir où il est, demander une position fraîche, le faire sonner et l'arrêter. S'il est injoignable, « sonner dès qu'il revient » attend jusqu'à 24 heures. La sonnerie longue, même en silencieux, arrive avec la prochaine version de l'application.
- **Concentration** : pendant une heure, deux, ou jusqu'à l'arrêt (douze heures au plus), Igor garde pour après les messages ordinaires (colis, messages, conseils). Les alertes passent toujours tout de suite, et votre téléphone est prévenu quand elle s'active.
- **Igor connaît la machine, sans y toucher** : il peut lire son état et verrouiller l'écran à votre demande. Il ne peut ni la déverrouiller, ni y lancer une commande, ni y installer quoi que ce soit.
- **Pas encore là** : la lampe de la pièce qui suit votre présence, le silence d'Igor pendant une visio et l'alerte de batterie faible. Le bureau complet du portable (barre, volet, verrouillage) viendra dans une version suivante.
- **Ce qui est essayé** : le site et le service par leurs essais automatiques, avec des capteurs simulés. Rien n'a encore tourné sur un vrai portable.

## 0.109.0 — Igor Sport : créer un parcours

- **Un parcours à la demande** : dans la prochaine version de l'application, donnez une distance, une montée et un terrain (goudron, chemins, sentiers) ; Igor dessine jusqu'à trois boucles qui partent d'où vous êtes et y reviennent.
- **Chez vous seulement** : le calcul se fait sur votre propre machine, avec les cartes libres d'OpenStreetMap. Votre position ne part vers aucun service extérieur.
- **Ce qui se sait et ce qui se devine** : quand OpenStreetMap ne dit pas le revêtement, Igor le déduit du genre de chemin, et affiche la part vraiment connue.
- **À installer une fois** : ces boucles demandent le calculateur BRouter à côté d'igor-geo (réglage `BROUTER_LOCAL`). Sans lui, tout le reste marche comme avant.

## 0.108.0 — « Placer » depuis le téléphone

- **Déplacer vos lampes, vos appareils et vos meubles depuis le téléphone** : la prochaine version de l'application a l'écran « Placer » du mur (page Maison, en haut à droite). Ce que vous enregistrez arrive sur la maquette du mur dans la minute, sans rien relancer.
- **Réservé à votre téléphone** : seul celui du propriétaire d'Igor peut modifier le plan ; les murs, la cuisine et la salle de bain ne bougent pas. Si le plan a changé au mur entre-temps, le téléphone le dit au lieu de l'écraser.

## 0.107.1 — Le relief pour Igor Sport, et les fonds dans la Bourse

- **La montagne d'Igor Sport** : le téléphone appairé peut lire le vrai relief (altitudes publiques) pour dessiner le bloc de montagne de la prochaine version de l'application. Il ne donne qu'un numéro de carreau : ni votre tracé, ni votre séance, ni votre position.
- **La Bourse trouve vos fonds par leur code** : tapez le code ISIN (« FR… ») d'un fonds que Yahoo Finance n'a pas, et sa valeur s'affiche avec le jour où elle a été arrêtée. Elle est relue une fois par jour au plus sur la page publique de Boursorama ; si le site ne répond pas, la dernière valeur connue reste. Le fonds s'ajoute à vos valeurs suivies et compte dans votre portefeuille.
- **Mes valeurs, au mur** : une ligne du portefeuille gardée par son symbole n'apparaît plus une deuxième fois comme « suivie ».

## 0.107.0 — Le mur autour de la maquette de la maison

- **Votre maison au milieu du mur** : une maquette en relief, avec vos vraies lampes, à leur vraie couleur. Le doigt la fait tourner ; toucher une pastille allume ou éteint, la garder appuyée règle l'intensité et la couleur.
- **La même maquette partout** : sur l'accueil, dans la Maison (avec une tuile par appareil dessous), la nuit quand la maison est éteinte, et dans la réponse d'Igor, qui montre alors ce qui a vraiment changé.
- **« Placer »** (Maison, en haut à droite) : faites glisser une lampe, un appareil ou un meuble là où il est vraiment, puis « Terminé ». Réservé au propriétaire, jamais en mode invité.
- **Rien n'est perdu** : la phrase d'Igor, la météo heure par heure, l'épinglé, la musique, les nouvelles et la Maison pièce par pièce sont dessous, en faisant défiler. La cloche, le micro et le téléphone ne viennent dans la barre que lorsqu'ils ont quelque chose à dire ; sinon ils sont tout en bas de l'accueil, avec « Éteindre l'écran ».
- **Six pages autour d'un objet** : Son et Réveil gardent la maquette au centre, le Minuteur a son cadran, la Musique sa pochette, la Météo la course du soleil, la Bourse la courbe. Le doigt agit sur l'objet ; tout ce que ces écrans savaient faire est dessous, en défilant.
- **Le son** : une glissière pour la musique, la télé et la voix d'Igor, le casque, « Tout couper ». Un volume ne change qu'au moment où vous lâchez la glissière, jamais en ouvrant la page.
- **Le réveil** : glissez l'heure, le jour monte dans la pièce. Vos autres réveils sont là aussi, et ce que le réveil fait autour de l'heure quand Home Assistant le dit.
- **La musique** : glissez l'avancement pour vous placer dans le morceau.
- **La météo** : glissez le soleil pour lire une heure, aujourd'hui puis demain matin.
- **La bourse** : votre portefeuille en grand, avec les parts, le prix de revient et la plus-value de chaque ligne, et l'heure du dernier cours. Le mur le lit seulement ; il se modifie sur le téléphone ou le site.
- **La page Sport du mur** : votre dernière séance s'affiche sur son vrai relief, en maquette que l'on tourne au doigt. Votre parcours ne quitte pas la maison : seuls des numéros de carreaux de carte sont demandés au dehors.
- **L'Explorer en bloc de ville** : le quartier devient une maquette en relief que l'on tourne et que l'on rapproche au doigt, avec les transports, les parkings et les sorties posés dessus ; en s'éloignant, elle laisse la place à la ville, au pays, puis à la Terre. La carte à plat reste à un toucher.
- **Les Machines** (l'ancien Homelab) : le serveur, ses machines et le réseau en maquette, avec ce qui travaille beaucoup et ce qui est à voir. Toucher une machine ouvre sa fiche.
- **Neuf pages qui se lisent d'un coup d'œil** : Agenda, Notes, Rappels, Conversations, Mémoire, Santé, Coûts, Journaux et Réglages. L'essentiel est en grand, la suite dessous ; un bouton en bas de chaque page (« Toutes les notes », « Tout l'agenda »…) ouvre la page complète, où tout ce que vous saviez faire est resté.
- **Des gestes sans quitter la page** : cocher une course dans la note, dire « C'est fait » ou « Plus tard » à un rappel, reprendre une conversation, oublier une chose apprise (Igor demande alors confirmation).
- **« Pages » et « Récents »** suivent le même dessin : vos pages gardées en vignettes, et la dernière composition d'Igor en grand ; touchez-en une autre pour la mettre à sa place.
- **Notifications et Téléphone en pages entières** : la dernière notification en grand, avec son image si elle en a une, puis les autres jour par jour ; pour le téléphone, le clavier, « Appeler », vos contacts et vos appels récents sur une seule page. Un appel qui arrive reste affiché par-dessus tout.
- **« Tout »** : tous les écrans du mur, dans un ordre plus logique ; Son, Réveil, Minuteur et Téléphone y sont aussi.
- **Une lumière continue** : une longue réponse d'Igor s'efface en passant sous l'en-tête au lieu de s'écrire par-dessus, et la page « Mises à jour » défile avec son titre, sans bande qui coupe la lueur.
- **Récents** : l'appui long pour épingler ou retirer l'épingle est là, sur chaque ligne et sur la grande carte. Une notification dit aussi d'où elle vient.
- **La maquette sur le téléphone** : le site donne maintenant le plan à l'application, en lecture seule, avec la nouvelle version Android. L'autoradio ne le reçoit pas.
- **À savoir** : le plan de la maison est un fichier privé, à déposer une fois sur la machine d'Igor. Sans lui, le mur le dit et tout le reste marche.

## 0.106.0 — Une voix qui finit ses phrases, et un mur qui répond à ce qu'on touche

- **La voix ne s'arrête plus entre deux phrases** : quand la télé ou la musique jouait, Igor attendait le silence avant chaque phrase, parfois une minute. Il enchaîne maintenant dès que la phrase suivante est prête.
- **La voix ne perd plus de phrase** : une phrase longue, une liste sans point ou une synthèse ratée pouvaient n'être jamais dites. Les longues phrases sont découpées, et une synthèse ratée est essayée une seconde fois.
- **La lueur du haut du mur prend la couleur de vos lampes** : celle de la lampe allumée, ou leur mélange quand il y en a plusieurs de couleurs différentes.
- **Vos transports favoris en tête des « Prochains passages »** : ceux que vous avez choisis sur le téléphone, l'arrêt le plus proche de la maison d'abord, puis les autres départs. Il faut la nouvelle version de l'application, qui les envoie à Igor ; votre position, elle, reste dans le téléphone.
- **Ce qui s'enfonce est ce que vous touchez** : un passage seul, et non toute la carte ; le réveil en entier, et non plus seulement la ligne de l'heure.
- **« Ne répond plus » seulement pour une vraie panne** : le mur et la Veille de la maison attendent maintenant six heures sans aucune réponse (au lieu d'une demi-heure sur le mur et d'une heure pour la Veille). Si l'appareil revient, même un instant, le compte repart de zéro. Le mur ne dit rien non plus quand une autre partie du même appareil répond encore.
- **À savoir** : pour la voix, l'oreille d'Igor (sur la machine du son) est à mettre à jour aussi.

## 0.105.1 — Le bon nombre de pistes dans chaque station

- **Les nombres de pistes sont justes** : les petits morceaux sans nom (liaisons, variantes) comptaient chacun pour une piste, si bien que les grands domaines en affichaient trois ou quatre fois trop. Seules les pistes qui ont un nom sont comptées, sauf dans les stations où presque aucune n'en a.
- **Plus de station en double** : quand la même station est dessinée deux fois dans OpenStreetMap, une seule épingle reste.
- **Les Sorties cherchent dans tout ce qui est autour** : igor-geo n'envoyait que les quarante parcours les plus proches, si bien que les longues randonnées manquaient. Il peut maintenant les envoyer tous ; l'application les trie par longueur, par montée et par type.
- **À savoir** : igor-geo refait la liste des stations au premier affichage du ski ; l'ancienne sert en attendant.

## 0.105.0 — Igor Sport connaît le balisage de chaque parcours et les stations de ski

- **Chaque parcours dit son type** : GR, GR de Pays, PR ou la couleur de son balisage pour une randonnée ; ski de fond (avec la couleur de la piste) ou ski de rando ; VTT ou véloroute. L'application s'en sert pour dessiner le tracé à la bonne couleur et montrer la marque du balisage dans la fiche. Quand OpenStreetMap ne le dit pas, rien n'est inventé : le tracé garde la couleur du sport.
- **Les stations de ski** : igor-geo dresse la liste des stations (une par domaine nommé dans OpenStreetMap), avec leur nombre de pistes, et donne le domaine d'une seule : ses pistes, leurs couleurs et ses remontées. L'application n'affiche plus que la station que vous avez choisie. La liste se prépare au premier affichage (quelques minutes), puis elle est gardée soixante jours. OpenStreetMap ne sait pas si une piste est ouverte : ce n'est pas affiché. Une station que personne n'a dessinée dans OpenStreetMap n'apparaît pas.
- **À savoir** : la fiche d'un parcours le dit dès la mise à jour d'igor-geo ; la carte, après la reconstruction de la nuit suivante.

## 0.104.0 — Le mur en verre et relief, et des lueurs qui disent la maison

- **Tout le mur change de matière** : l'accueil, la barre, la Maison, « Tout », le Homelab, la Musique, la Météo, la Bourse, le Téléphone, l'Explorer, la conversation avec Igor, le clavier, les fenêtres et les onglets passent au « verre et relief ». Ce qui est éteint est une plaque en relief ; ce qui est allumé devient un verre teinté de sa couleur (ambre pour une lampe, sarcelle pour un ventilateur, violet pour ce qui joue) ; les champs et les jauges sont en creux ; ce qui flotte par-dessus un écran est un verre dense, toujours lisible. Aucune fonction ne disparaît.
- **L'accueil est redessiné comme le croquis** : la grande heure, la date, la phrase d'Igor en petit dessous ; la météo avec la température en grand, le vent et la probabilité de pluie heure par heure ; les prochains passages et la journée côte à côte (la durée d'un rendez-vous, la couleur de son calendrier, le premier rendez-vous de demain) ; le réveil avec son anneau, ses jours et un interrupteur ; l'épinglé en une ligne ; les six raccourcis toujours visibles. Les pictogrammes de l'accueil et de la barre sont tous au trait. La maison en chiffres, les actualités et le bouton Musique sont juste dessous, en faisant défiler. Les cartes « En ce moment » s'ajoutent en haut sans cacher l'agenda ni l'épinglé.
- **Le réveil, les minuteurs, le son, les notifications et la musique suivent le croquis** : le réveil se règle dans sa carte (l'heure avec + et −, les jours, l'interrupteur) ; chaque minuteur a son anneau et « + 1 min » ; le son de la maison tient en deux réglages et « Muet » ; une notification touchée se déplie avec ses boutons ; le morceau en cours montre où il en est.
- **La Maison comme le croquis** : les pièces en pastilles, un résumé en une phrase, « Lumières » ou « Télé et son », puis des tuiles qui disent l'essentiel (l'intensité et la teinte d'une lampe, la vitesse du ventilateur, l'ouverture du volet). L'appui long ouvre les réglages : intensité, blanc, neuf couleurs, effets.
- **Igor en bas de l'écran** : écoute, réflexion, réponse (avec un grand Stop), discussion et silence ont chacun leur forme, comme au croquis ; de même la réponse plein écran et le mode invité.
- **La barre du bas et la zone d'Igor sont en verre** : ce qui passe derrière se devine, flouté, comme au croquis. Quand vous appelez Igor, la barre s'étire en gardant ce verre : teinté de rouge quand il écoute, neutre quand il réfléchit ou répond, vert en discussion. Si l'ordinateur du mur est trop lent pour ce flou, elles redeviennent presque opaques d'elles-mêmes.
- **« Demander à Igor » ouvre le micro** : un toucher, et Igor vous écoute comme si vous l'aviez appelé, sans dire son nom ni attendre de réponse de sa part. Le bouton s'étire en verre sur toute la barre ; « Igor écoute » s'affiche dès que l'oreille le confirme (d'ordinaire en moins d'une seconde), et vous avez une dizaine de secondes pour commencer à parler. Si Igor parlait, il se tait. L'appui long ouvre toujours une discussion.
- **Le clavier, seulement si vous le demandez** : le petit bouton clavier, à côté de la croix, ouvre la grande page de conversation avec un champ en bas et le clavier en verre foncé. La réponse s'affiche sur la page, puis le champ revient pour la suite. La croix rend la barre. Si l'oreille n'est pas joignable, le champ s'ouvre de lui-même et le dit.
- **Les panneaux qui s'ouvrent par-dessus sont en verre fumé et flouté** : le son, les notifications, le téléphone (sa page et le bandeau d'appel) et les réglages d'un appareil laissent deviner les couleurs de l'écran derrière eux. Si l'ordinateur du mur est trop lent pour le flou, ils redeviennent opaques tout seuls.
- **À faire de votre côté pour ce bouton** : mettre à jour l'oreille (VM Hub) en même temps qu'Igor. Avec une oreille d'avant, le bouton affiche « Pas de réponse » au bout de six secondes ; le clavier et l'appel par son nom marchent.
- **Le rond de la barre glisse** d'un pictogramme à l'autre quand vous changez d'écran, au lieu de sauter.
- **La Météo sans paysage dessiné** : l'onglet s'ouvre sur la même carte que l'accueil (la température en grand, le ciel, le vent), avec le ressenti et les températures du jour. Tout le reste de l'onglet ne change pas.
- **Les autres écrans parlent la même langue** : grands titres fins, mêmes marges, pictogrammes au trait partout (« Tout », Météo, Bourse, Homelab, Musique, Bureau, Pages, Téléphone, Récents, fenêtres).
- **Des boutons qui s'enfoncent vraiment** : sous le doigt, le relief devient un creux, puis remonte avec un léger rebond. Si le doigt glisse pour faire défiler, le bouton ressort. Les pages arrivent par la droite, et l'écran d'avant revient par la gauche quand on ferme ; les feuilles montent du bas, une tuile qui s'allume devient du verre. Le mur ne vibre pas (il ne le peut pas), et les animations se réduisent à de simples fondus si l'appareil demande moins de mouvement.
- **Le gris n'est plus bleuté** : le fond du mur, ses plaques et ses creux passent au gris neutre que vous avez choisi (croquis 182). Les textes secondaires sont un peu plus clairs, pour rester lisibles sur ce gris. Les couleurs des lampes, des alertes, du ciel et des cartes ne changent pas. Les anciens écrans du mur et ceux de l'autoradio du site prennent le même gris sans bleu, à la même clarté : rien n'y bouge.
- **Le rouge est gardé pour Igor et pour le danger** : les boutons d'action principaux (« Chercher », « = » de la calculatrice, « Itinéraire »…) sont en ambre.
- **Les lueurs du fond disent la maison** : les trois halos fixes du fond disparaissent. À la place, une lueur ambre en haut quand des lampes sont allumées (un peu, moyen, beaucoup : 1 lampe, 2 à 4, 5 et plus) ; une lueur en bas pour ce qui tourne (violette si de la musique ou une vidéo joue, sinon sarcelle si un ventilateur tourne) ; du rouge en haut et en bas tant qu'une alerte dure (alarme déclenchée, fumée, fuite d'eau). Tout éteint et silencieux : le fond est nu. Chaque lueur apparaît, change et s'en va en fondu (2 secondes ; une alerte arrive en un peu plus d'une demi-seconde), y compris à l'allumage du mur. Si le mur ne reçoit plus la maison, les lueurs s'éteignent plutôt que de mentir, et reviennent à la reconnexion. Elles se voient sur l'accueil et les écrans qui glissent à côté (Maison…), et derrière la réponse d'Igor, pas sur les pages plein écran (un onglet), ni sur le verrou et l'écran éteint, qui restent noirs.
- **Une carte n'emporte plus la réponse d'Igor** : « Ouvre-moi une carte » ouvre toujours l'Explorer, dès que la réponse est complète. Mais quand Igor répond avec un texte et une carte, les deux restent à l'écran.
- **Pendant un appel, l'onglet ouvert reste utilisable** : le bandeau d'appel recouvrait le titre et le bouton « Fermer » de l'onglet (et la croix de « Tout »). L'écran descend maintenant sous le bandeau le temps de l'appel.
- **Les pièces d'Igor dans un fil du site ne changent pas** : la calculatrice, le minuteur, le tableau et le texte ne prennent le relief que sur le mur.
- **Ce qui n'a pas pu être essayé ici** : tout a été vérifié sur un banc d'essai, avec une maison simulée. La fluidité des fondus sur l'ordinateur du mur, et l'arrivée réelle des détecteurs de fumée et de fuite jusqu'au mur (il faut qu'il ait le droit de les lire), restent à voir sur le vrai mur.

## 0.103.0 — L'œil du mur suit la vraie voix

- **La pupille s'ouvre quand vous parlez** : pendant « Igor écoute » (et en discussion), l'œil du mur réagit dès que l'oreille entend une voix, et se referme quand elle n'entend plus rien. Ce n'est pas une onde imitée : le mur n'a pas de micro, c'est l'oreille qui lui dit, par oui ou par non, qu'une voix est là. Rien du son ne quitte l'oreille.
- **« Igor répond » dure le temps de sa voix** : la zone passe à « Igor répond » au moment où sa voix sort vraiment des enceintes, et se ferme quand elle s'arrête. Avant, le mur devinait la durée d'après la longueur de la phrase : il fermait parfois trop tôt, parfois trop tard.
- **À faire de votre côté** : mettre à jour l'oreille (VM Hub) en même temps qu'Igor. Avec une oreille d'avant, rien ne casse : le mur garde l'ancien comportement.

## 0.102.1 — Le mur en écoute, vos retours

- **La croix de la zone d'écoute marche** : quand vous touchiez ×, la zone « Igor écoute » revenait aussitôt. L'oreille arrêtait bien d'écouter, mais elle le redisait au mur comme une nouvelle écoute. C'est corrigé des deux côtés (l'oreille et le cœur) : × ferme la zone pour de bon, et une phrase déjà partie ne la rouvre pas.
- **Plus de barre de points** : le mur n'entend pas votre voix en direct, il ne faisait qu'imiter une onde et afficher « … ». Pendant l'écoute, la zone est maintenant basse et nette : l'œil, « Igor écoute », la voix reconnue s'il y en a une, et ×. Même chose en discussion : « On discute », « Finir » et la barre du temps qui reste, sans fausse onde. La phrase entendue s'affiche toujours pendant qu'Igor réfléchit.
- **Le mur invité** : les prévisions des prochaines heures passent sous la température, comme sur l'accueil normal, au lieu d'être serrées à droite.

## 0.102.0 — La maison qui écoute

- **Arrêter Igor d'un geste ou d'un mot** : sur le mur, la zone d'écoute (le bouton « Demander à Igor » qui s'étire sur tout le bas) a un bouton Stop ; Igor se tait aussitôt et la réponse disparaît (« Arrêté », ou « Annulé » s'il n'avait pas encore répondu). À la voix, « stop », « tais-toi » ou « merci » (pendant qu'il parle) font de même.
- **Le mur, plus doux** : tout ce qui s'ouvre par-dessus (volume, notifications, confirmations) floute le mur derrière, et la barre du bas s'efface pendant qu'Igor vous écoute. La météo prend ses nouveaux pictogrammes « Doux » et la grande fenêtre « la baie » sur l'accueil.
- **La sourdine** : le bouton micro du mur ferme l'oreille d'Igor (un toucher : jusqu'à ce que vous le réveilliez ; un appui long : 1 heure ou jusqu'à demain 7 h). « Désactive-toi » à la voix fait pareil. Quand vous retirez vos clés, Igor se met en sourdine au bout de 5 minutes, et se réveille à leur retour (seulement si c'est la clé qui l'avait endormi). Un bandeau en haut du mur le rappelle, avec « Réveiller Igor ».
- **Le mode invité** : la pastille en haut à droite (« Mode maison ») s'active d'un toucher en « Mode invité », en ambre. Le mur ne montre alors que les lumières, les volets, la température, la musique et les ambiances ; Igor attend son nom et ne parle de rien de personnel. On l'active du mur ou du téléphone, mais on ne le désactive que du téléphone (avec l'empreinte).
- **La fenêtre d'un appareil se referme toute seule** : la fenêtre qui monte du bas pour un appareil (la source du projecteur, les réglages d'une lumière ou de l'enceinte) se ferme d'elle-même après 20 secondes sans y toucher, et le mur retrouve ses boutons.
- **« Toutes les lumières »** compte maintenant les lumières de la maison au moment de l'ordre, sans les écrans ni les voyants (réglage `lumieres_exclues` pour en retirer d'autres).
- **Qui parle (à essayer, arrêté par défaut)** : Igor peut reconnaître votre voix à la maison. Le mur affiche alors « Voix de [votre prénom] » ou « Voix inconnue » ; une voix inconnue a sa propre conversation, sans votre mémoire. Deux réglages, `reconnaissance_voix` et `ordres_sans_nom` (des ordres sans dire « Igor », seulement à votre voix), à allumer après une semaine d'observation. Il faut d'abord apprendre votre voix à l'oreille (`apprendre-voix`).
- **Une mémoire commune** : ce que vous dites ou écrivez à Igor depuis le téléphone, l'autoradio, ou à la maison quand votre voix est reconnue, va dans une seule mémoire. Un fil de discussion où « Mémoire partagée » est cochée connaît en plus vos 3 derniers échanges des 2 dernières heures. Au premier démarrage, les souvenirs du téléphone et de l'autoradio y sont recopiés (rien n'est effacé, rien de ce que l'oreille a entendu n'est repris).
- **L'alarme sur votre téléphone, avec photos** : dès que l'alarme se déclenche, une notification urgente part sur votre téléphone, puis 3 clichés de la caméra (au déclenchement, 5 s et 10 s après), gardés 24 heures. Choisissez l'alarme et la caméra dans « Réglages d'Igor ». Il faut la nouvelle version de l'application.

## 0.101.1 — Les courses d'Igor Sport arrivent enfin

- **La carte Igor Sport ne trouvait aucune course, ni aucun parcours de rando ou de vélo** : la question posée à OpenStreetMap demandait le nom de chaque parcours, mais pas les chemins qui le composent ; sans eux, Igor ne savait pas où il passait et n'en gardait aucun. Elle les demande maintenant. Essai sur l'Overpass de la maison : autour de Paris, 487 parcours retenus au lieu de 0 ; en Touraine, 262 au lieu de 0.
- **Les départs se fabriquent la nuit (3 h 30)** : une fois cette version installée, la carte se remplit à la fabrication suivante (environ une heure pour la France, sur l'Overpass de la maison). Les pistes de ski et la page « Sorties » (kayak, rando…) profitent de la même correction, tout de suite.

## 0.101.0 — Le mode discussion, sans mots-clés

- **Discuter avec Igor sans répéter son nom, naturellement** : plus de phrase magique (« on discute », « merci, c'est tout »). Dites-le comme vous voulez (« discutons un peu », « tu peux rester à l'écoute ? », « c'est bon, laisse-moi ») : Igor comprend de lui-même qu'il faut ouvrir ou fermer la discussion. Une seule règle fixe : après 2 minutes sans vous entendre, la discussion se ferme.
- **Il comprend quand vous lui répondez** : dans les 15 secondes qui suivent une réponse d'Igor, une phrase qui y répond (« et demain ? », « non, plutôt la cuisine ») lui est adressée même sans son nom ; une conversation entre vous dans la pièce ne l'est pas. Il faut le juge de l'oreille (mode « smart »).
- **Depuis le mur** : restez appuyé sur « Demander à Igor » (un anneau blanc se remplit) pour ouvrir la discussion ; Igor dit « Je vous écoute, on discute ». Pendant la discussion, le bouton devient vert, « On discute · Finir la discussion », avec une fine barre qui se vide pendant les 2 minutes de silence ; un toucher la ferme (« Très bien »). À la fin, le mur affiche « Discussion terminée » quelques secondes. Le bouton suit l'état réel de l'oreille ; sans oreille, l'appui long fait comme un toucher.
- **Il faut l'oreille appairée au cœur d'Igor** (le chemin direct), et sa nouvelle version. Par Home Assistant seul, et avec le modèle local, la discussion ne s'ouvre ni ne se ferme encore à la voix : seulement depuis le mur, ou au silence.

## 0.100.2 — Le métro, le RER, le tram et les gares reviennent sur la carte

- **Explorer ne montrait que les arrêts de bus** : les stations de métro, de RER, de tram et les gares n'arrivaient jamais, et les lignes ferrées ne se dessinaient pas. La cause : la question posée à OpenStreetMap pour ces lignes ne demandait pas leurs arrêts ni leur tracé (seulement leur nom), alors que celle des bus les demandait. Elle les demande maintenant ; place de l'Étoile, vous retrouvez Charles de Gaulle – Étoile (métro 1, 2, 6 et RER A) à côté des bus.
- **Les carrés déjà gardés sont relus tout seuls** la première fois que la carte les montre : en attendant, les arrêts de la carte de fond restent visibles (il faut la nouvelle version de l'application). Un carré très chargé (Paris, petite couronne) peut prendre quelques minutes sur les serveurs publics.

## 0.100.1 — Igor a une personnalité, et sait ce qu'il est

- **Un vrai majordome, moins robotique** : à la voix (le modèle local entraîné), Igor est courtois, flegmatique, avec un humour pince-sans-rire, volontiers sur sa propre nature de machine ; sobre et attentionné si vous êtes fatigué ou pressé. Il vous vouvoie toujours, sans « Monsieur » ni « Madame ». Un ordre bien fait reste silencieux, comme avant.
- **Il sait ce qu'il est** : il n'a pas de corps et ne vous propose plus un thé, un verre d'eau ou un parapluie ; il ne s'invente ni week-end, ni amis, ni bouilloire. À la place, il propose ce que la maison sait faire (« Voulez-vous une lumière plus douce ? »).
- **Pas d'action annoncée sans être faite** : s'il dit « je baisse les lumières », c'est qu'il le fait ; sinon il pose la question. Une réponse qui promettrait un geste impossible ou une action non faite n'est pas dite : Igor reformule une fois. « Je m'occupe du reste » est retiré.
- **Des blagues variées** : chaque demande de blague reçoit un thème tiré au hasard (la cuisine, la montagne, les fromages…), au lieu de la même blague à chaque fois.
- **Un modèle pour les fils et un pour Igor Code** : deux nouveaux réglages dans « Réglages d'Igor » › Modèles, « Modèle des fils » et « Modèle d'Igor Code », choisissent le modèle d'un fil qui n'en a pas choisi (par exemple `mistral-5-flash`, rapide et peu cher). Vides : le modèle principal, comme avant. Pris en compte sans redémarrer ; le choix fait dans un fil passe toujours avant.

## 0.100.0 — Igor en voiture : le long du trajet, et la voix qui guide pour de vrai

- **« Trouve-moi une station sur la route », « un McDo sur le trajet », « une boulangerie ouverte quand on passera »** : pendant un guidage du téléphone, Igor cherche maintenant sur la route que vous suivez vraiment, sur les 150 prochains kilomètres. Pour chaque lieu, il sait à combien de kilomètres il est, le détour, s'il est sur l'autoroute (dans quelle aire), s'il sera ouvert à votre heure de passage (ou à quelle heure il ferme ou ouvre), et le prix du carburant. Vous pouvez nommer une enseigne. « Emmène-moi s'y » l'ajoute comme étape.
- **« Sur le trajet » à l'autoradio** : un nouvel écran de l'autoradio montre les stations, bornes, aires et pauses (boulangeries, cafés, restos, toilettes) des 150 prochains kilomètres de la route du téléphone, ouverts à votre passage. Un appui sur « + » l'ajoute comme étape. Il faut la nouvelle version de l'application.
- **La voix d'Igor guide le téléphone** : à l'autoradio ou au téléphone, « emmène-moi à … », « ajoute une étape à … », « arrête le guidage » et « on arrive quand ? » passent maintenant par le guidage du téléphone quand il est dans la voiture. Sans téléphone dans la voiture, rien ne change. Il faut la nouvelle version de l'application.
- **La recherche passe d'abord par l'Overpass de la maison**, puis par les serveurs publics, puis par TomTom en dernier recours seulement : moins d'appels payants, et la route ne part plus d'abord vers un service public. La route du téléphone n'est gardée qu'en mémoire, jamais écrite, et oubliée à la fin du guidage.
- **L'état de l'Overpass de la maison** : dans « Réglages d'Igor » (et sur le mur), une carte en lecture seule dit si l'Overpass de la maison répond et en combien de temps, de quand datent ses données, quels pays il porte, la place prise sur son disque (avec celle à garder pour le reconstruire), si une construction est en cours, et la part des recherches qu'il a servies ces 7 derniers jours. L'application le montre aussi dans les réglages de la carte. Les pays, le disque et la construction viennent du fichier `overpass-etat.json`, déposé dans le dossier d'`igor-geo` par une petite tâche de la machine d'Igor (toutes les 15 minutes) : aucun montage à ajouter.

## 0.99.4 — Les passages des transports en direct

- **Les heures des prochains passages d'Île-de-France sont maintenant celles du moment** : Igor les lit dans le suivi en temps réel d'Île-de-France Mobilités (les mêmes que les écrans des quais), et plus dans les horaires prévus. Fini le « dans 5 min » pour un train déjà passé. Ailleurs, et si le suivi en direct ne répond pas, Igor reprend les horaires d'avant. Il faut la clé PRIM dans les réglages de la carte.
- **Les minutes se recomptent sur l'écran** : chaque passage porte son heure, l'application refait le compte toutes les 5 secondes et retire les passages partis ; les passages sont relus toutes les 20 secondes. Il faut la nouvelle version de l'application.

## 0.99.3 — Le son de la télé à la voix de la maison

- **« Baisse le son de la télé de 10 % », « coupe le son », « monte la télé », « à combien est la télé ? »** marchent maintenant à la voix de la maison. Igor répondait que l'entité de la télé n'existait pas : la partie d'Igor qui agit dans la maison ne connaissait pas le réglage du son (celui de la machine du son) et cherchait la télé dans Home Assistant. Il faut que le son de la maison soit réglé dans les réglages d'Igor, comme pour le mur.

## 0.99.2 — Explorer cherche d'abord à la maison

- **Les recherches de lieux d'Explorer passent d'abord par l'Overpass de la maison** (« pharmacie », « boulangerie »… dans la zone regardée), ainsi que les sentiers et les lignes de transport dessinés sur la carte. Plus rapide, sans limite de demandes, et votre position ne part plus vers un serveur public. Si l'Overpass de la maison ne répond pas, les serveurs publics prennent le relais comme avant. Il faut le réglage `OVERPASS_LOCAL` dans la configuration de la carte.

## 0.99.1 — Le Bluetooth du mur ne perd plus l'adaptateur des casques

- **Fin du message « Adaptateur des casques à régler sur la machine du son »** qui revenait pendant une recherche ou après un clic sur un appareil : dès qu'un appareil Bluetooth du voisinage était détecté, la machine du son n'arrivait plus à lire la liste des adaptateurs (un outil du système refusait certaines données annoncées par ces appareils). Elle la relit maintenant autrement, et l'appli Bluetooth du mur reste utilisable. Il faut mettre à jour la machine du son.
- **L'Overpass de la maison s'écrit simplement** : `OVERPASS_LOCAL=http://overpass/api/interpreter` (le nom du conteneur) est maintenant accepté dans la configuration de la carte.

## 0.99.0 — La carte Igor Sport façon jeu : tous les départs de France

- **Tous les départs de course, de randonnée, de vélo, de ski et de kayak de France** sur la carte Igor Sport : une pastille colorée par discipline à chaque départ, regroupées de loin en bulles qui disent combien il y en a de chaque couleur, et le tracé qui apparaît en zoomant. Vos propres séances y sont aussi, et les courses que vous avez déjà faites passent en or. Il faut la nouvelle version de l'application.
- **Les départs viennent de l'Overpass de la maison** (réglage `OVERPASS_LOCAL` dans la configuration de la carte) : la carte est fabriquée chaque nuit à la maison et ne dépend plus d'un serveur public. Tant qu'elle n'a pas été fabriquée, la carte le dit (« Les départs arrivent cette nuit ») au lieu d'une erreur.
- **Fin de l'erreur « La carte a répondu 500 »** dans Sorties et Igor Sport : quand un serveur Overpass répond une page d'erreur au lieu de données, Igor passe au suivant au lieu de tomber en erreur.

## 0.98.5 — Les entrées de péage fermé, la fin du trajet sur le téléphone

- **Les entrées de péage fermé sur la barre du trajet** : sur une autoroute à ticket, l'entrée où vous prenez le ticket apparaît maintenant sur la barre de l'autoradio (sans prix : il est payé à la sortie), en plus des gares où l'on paie. Il faut la nouvelle version de l'application.
- **« Fin de trajet » sur le téléphone** : une fois le moteur coupé (le Bluetooth de la voiture perdu), la notification « Trajet en cours » propose « Fin de trajet » : le trajet est fermé tout de suite, le guidage s'arrête et l'application ouvre la fiche du trajet (distance, durée, péages, tracé). « Plein fait » n'est plus dans les notifications : il se fait depuis l'autoradio. Il faut la nouvelle version de l'application.
- **L'itinéraire revient si le trajet n'est pas fini** : un guidage en voiture (avec ses étapes) est gardé sur le téléphone jusqu'à la fin du trajet. En remontant dans la voiture sans guidage (application fermée par Android, nuit d'étape…), il revient tout seul, recalculé d'où vous êtes, avec le compte à rebours habituel. Il est oublié à l'arrivée, si vous arrêtez le guidage, avec « Fin de trajet » ou « Terminer », ou après 12 heures. Il faut la nouvelle version de l'application.
- **Le téléphone dans la voiture : la carte seule** : dès que le téléphone est relié à la voiture, avec ou sans itinéraire, il ne montre plus que la carte, la flèche du véhicule sur la route et le tracé du guidage s'il y en a un, au fond choisi sur l'autoradio. Plus de pastille « Trajet en cours », plus de bandeau vitesse, durée et distance, plus de boutons, plus de trait rouge derrière la flèche (le trajet s'enregistre toujours). Il faut la nouvelle version de l'application.
- **L'autoradio ne bascule plus entre « trajet en cours » et « pas de trajet »** : Explorer et Igor Sport envoyaient chacun leur guidage à l'autoradio (l'un avec trajet, l'autre sans), et « Arrêter » sur l'autoradio pouvait partir vers Igor Sport. Seul Explorer parle maintenant à l'autoradio. Il faut la nouvelle version de l'application.
- **Le widget « Igor vivant » ne tombe plus en erreur** : avec beaucoup de valeurs dans le portefeuille, la bande de la Bourse dessinait une image par valeur et dépassait la mémoire permise aux widgets (« Igor ne peut pas s'afficher »). Elle n'en prépare plus que 5 à la fois, qui défilent comme avant. Il faut la nouvelle version de l'application.

## 0.98.4 — Les étapes du trajet dans le bon ordre, la météo de la voiture à jour

- **Plusieurs étapes, la plus proche d'abord** : quand vous ajoutez des étapes à un trajet, Igor les range lui-même pour faire le moins de chemin depuis votre position jusqu'à la destination, même si la plus proche a été ajoutée en dernier.
- **Les replacer depuis l'autoradio** : le bouton des étapes ouvre la liste ; ▲ et ▼ changent l'ordre, ✕ retire une étape, « Remettre l'ordre automatique » rend la main à Igor. Un ordre choisi à la main est gardé (une nouvelle étape va alors à la fin). Il faut la nouvelle version de l'application.
- **La météo en haut de l'autoradio suit la voiture** : elle est redemandée toutes les 10 minutes en roulant, ou dès 2 km parcourus (avant : toutes les 30 minutes, ou après 3 km et 10 minutes), et le site la garde 2 minutes au lieu de 5.

## 0.98.3 — Le casier compte tout votre matériel, et les sets

- **Le casier d'Igor Sport compte tout ce que vous portez** : une sortie compte maintenant pour les chaussures **et** le sac, les bâtons, la montre… (un objet par place, le plus récent de ce sport), au lieu d'un seul objet. Vous pouvez faire des **sets** (« Trail long » : chaussures, sac 12 L, bâtons ; « Bivouac » : tente, matelas, duvet, réchaud), 10 au plus, dont un par défaut pour un sport ; dans la fiche d'une séance, changer de set ou cocher les objets un par un ; dans Sorties, « Je prends ce set » pour la sortie du jour. Un objet **déjà utilisé** peut partir de ses km, séances et heures d'avant Igor, et un objet **retiré** reste dans l'historique. Il faut la nouvelle version de l'application.
- **La base de marques d'Igor** : les marques proposées dans le casier viennent d'une liste tenue par Igor (chaussures, sac, tente, matelas, réchaud, frontale, filtre, bâtons, vélo, ski, kayak…), au lieu d'une recherche libre dans Wikidata. Le logo ne vient que de cette liste et n'est pris que si son nom correspond ; sinon le nom est écrit dans le style d'Igor.

## 0.98.2 — Les API d'Igor, d'un coup d'œil

- **« Les API d'Igor »** : depuis l'application (Réglages, téléphone du propriétaire), une page montre chaque service dont Igor se sert (Mistral, Mapbox, TomTom, HERE, Home Assistant…), s'il est réglé, ce qu'il allume (« Prix de chaque péage », « Trafic »…) et, sur demande, le résultat d'un essai gratuit : « OK », « clé refusée (401) », « injoignable »… Une clé qui ne marche plus éteint ses fonctions sur la page. Aucune clé n'est jamais montrée. Il faut la nouvelle version de l'application.
- **La carte du trajet dans la notification du téléphone** : à la fin d'un trajet en voiture, la notification « Trajet terminé ? » ou « Trajet enregistré » montre le tracé sur une carte sombre, dessinée par igor-geo avec Mapbox (votre clé Mapbox reste sur le serveur). Sans clé Mapbox, le téléphone dessine le tracé seul, sur fond uni. Il faut la nouvelle version de l'application.
- **Igor Sport : « Igor n'a pas pu chercher les départs » réparé** : la recherche des départs autour de vous lit les sentiers d'OpenStreetMap, ce qui prend parfois plus de 20 secondes ; le site abandonnait avant et rien n'était gardé, donc chaque essai échouait pareil. Le site attend maintenant jusqu'à 60 secondes, la recherche finit et se garde même si l'attente est coupée, et l'application redemande seule (« Igor cherche encore les départs… »), puis dit la vraie raison si cela ne marche toujours pas.

## 0.98.1 — Un objectif de sommets pour la saison, le casier qui reconnaît votre matériel

- **Igor Sport** : vous pouvez vous fixer un nombre de sommets à atteindre dans l'année. La carte Sport de l'application l'affiche (« 23 / 50 sommets ») avec une barre de progression. Il se règle dans l'application, page Sommets.
- **Le casier reconnaît votre matériel** : en tapant une marque, l'application propose les marques connues de Wikidata, avec leur logo. En lisant le code-barres d'un produit, elle cherche son nom et sa marque chez Open Products Facts, puis UPCitemdb (gratuit, sans clé, 100 recherches par jour). Rien n'est enregistré sans votre accord, et vous pouvez toujours corriger ou tout saisir à la main. Il faut la nouvelle version de l'application.
- **Le territoire gagné par une séance** : la fiche d'une séance dit combien de nouveaux bouts de sentier elle vous a fait découvrir autour de la maison (ceux que vous parcouriez pour la première fois).
- **Les pistes de ski descendues** : vos séances de ski et de snowboard sont rapprochées des pistes d'OpenStreetMap. La collection d'Igor Sport les liste dans leur couleur, avec la date de la première descente et le nombre de fois. Les remontées ne comptent pas.

## 0.98.0 — Igor Sport, les Sorties, le portefeuille de la Bourse, le carnet de la voiture

- **Igor Sport** : vos séances de la montre deviennent un jeu. Le **casier** range votre matériel par place (tête, pieds, vélo, skis…), avec sa marque (le logo vient de Wikidata), son usure et un palier (rare à 100 km ou 100 h, épique à 500, légendaire à 1 000). La **collection des sommets** compte ceux que vous avez atteints (à moins de 60 m), la **carte du territoire** montre les sentiers parcourus autour de la maison (20 km), et le **fantôme** vous fait courir contre votre meilleur passage sur un tracé. Il faut l'application Igor à jour.
- **Les pistes de ski** s'affichent dans la couleur de leur difficulté, avec les remontées ; **les sommets, cols et refuges** portent leur nom et leur altitude.
- **Sorties** : par lieu et par sport (randonnée, vélo, ski de randonnée, de fond, alpin, bivouac…), d'après OpenStreetMap, l'IGN, refuges.info et Geotrek ; le prix et les règles du bivouac sont cherchés sur le web quand ils manquent.
- **Le mot d'Igor sur la montre** : le matin, après une séance et chaque semaine, à partir des seules mesures que la montre a vraiment prises. Le **bilan de l'année** et des **défis** s'ajoutent à la partie Sport.
- **Règle de la santé** : rien de tout cela ne part vers Home Assistant, le mur ni la mémoire à long terme d'Igor.
- **Bourse** : le portefeuille se compte en parts × prix unitaire ; il n'est visible que par son propriétaire.
- **Voiture** : le carnet des trajets réunit ceux du téléphone et de l'autoradio ; le plein se saisit au téléphone ; le prix de chaque gare de péage s'affiche pendant le trajet ; Igor ne fait plus de second résumé quand le téléphone a déjà dit le trajet.

## 0.97.3 — L'écran du mur ne s'éteint plus quand vous êtes là

- **Deux cas seulement éteignent l'écran du mur et de la tablette** : volets fermés, lumières éteintes et vidéoprojecteur éteint depuis 2 minutes ; ou la clé retirée depuis 5 minutes (économie d'énergie). Volets ouverts avec la clé en place, l'écran reste allumé.
- **Une clé illisible n'éteint plus l'écran** : avant, si Igor ne pouvait pas lire la clé (Home Assistant injoignable un instant), il la croyait retirée et éteignait l'écran au bout de 5 minutes, même volets ouverts. Seule une clé vraiment retirée compte maintenant.
- Si le fichier de la règle ne déclare pas les volets, les lumières ou le vidéoprojecteur, la règle « maison éteinte » n'éteint plus rien plutôt que de deviner.
- **L'heure d'arrivée à l'étape est juste** : le service d'itinéraire donne maintenant la durée de chaque tronçon (d'une étape à la suivante). L'application Igor s'en sert pour l'heure affichée à côté de l'étape, au lieu d'une estimation sur tout le trajet. Il faut la nouvelle version de l'application.
- **L'autoradio distingue « sur le socle » de « relié en Bluetooth seulement »** : le téléphone dit à Igor s'il charge sur le socle ; l'autoradio affiche « hors du socle » quand vous l'avez pris en main, même encore relié. Il faut l'application Igor à jour.
- **« Rouvrir la carte du téléphone » depuis l'autoradio** : si la carte d'Explorer a été fermée pendant un guidage, un bouton de l'autoradio la rouvre sur le téléphone, du même propriétaire seulement, comme les autres gestes du trajet. Il faut l'application Igor à jour (et l'autorisation « afficher par-dessus les autres applications » sur le téléphone).
- **Le journal dit clairement quand Igor n'a aucune voix** : au démarrage, « TTS: disabled » rappelle de régler « La synthèse vocale : adresse » (Piper de la maison) ou la synthèse vocale en secours.

## 0.97.2 — L'écran déporté en « Igor noir », choisi sur l'autoradio

- **La carte de l'écran déporté peut redevenir tout noire** : dans les réglages de l'autoradio (Cet écran → Le guidage), « Carte de l'écran déporté » propose « Selon l'heure » (comme aujourd'hui) ou « Igor noir », le thème d'origine d'Igor, de jour comme de nuit. Cela ne touche que le téléphone posé sur son socle quand l'autoradio l'écoute ; Explorer garde ses couleurs. Igor relaie ce choix de l'autoradio au téléphone du même propriétaire, comme les autres gestes du trajet. Il faut l'application Igor à jour, sur l'autoradio et sur le téléphone.

## 0.97.1 — Les arrêts d'Explorer : toutes les lignes, le bon côté de la route ; l'œil d'Igor quand vous lui parlez ; le ciel heure par heure et les actualités pour le téléphone

- **Un arrêt de bus ou de tram montre les passages de son côté de la route** : Igor lit le poteau touché, et non plus tout l'arrêt (les deux sens mélangés).
- **Plus de métro voisin sur un arrêt de bus** : seuls les passages du mode de l'arrêt touché sont gardés, et ce tri se fait avant de compter les passages (avant, le métro voisin pouvait prendre toutes les places).
- **Toutes les lignes de l'arrêt** : les deux prochains passages de chaque ligne et direction, et les lignes qui ne passent pas dans les deux heures sont listées à part (« Sans passage dans les deux heures »). Il faut l'application Igor à jour.
- **Quand vous parlez à Igor, son œil prend l'écran du mur** (au lieu de la petite pastille « Igor écoute… ») : l'œil du haut à gauche quitte sa place et grandit au milieu, l'écran se floute derrière lui.
  - « Igor écoute » : il vous regarde et cligne ;
  - « Igor réfléchit » : il passe à l'ambre, lève les yeux, et votre phrase s'écrit en grand ;
  - la page de réponse se découvre, l'œil se pose au-dessus de la réponse d'Igor et bat au rythme de sa voix pendant qu'il parle, avec les pièces qui arrivent dessous ;
  - « c'est fait » : il passe au vert, puis reprend sa place en haut à gauche. « Tais-toi » ou un échec le renvoient aussitôt à sa place.
  - Le mur ne sait pas encore quand la voix d'Igor s'arrête : la durée est estimée d'après la longueur de sa phrase, et le battement imite une voix.
- **Le widget du téléphone montre le ciel de chaque heure** (soleil, nuages, pluie, orage, lune la nuit) dans sa frise météo : Igor envoie maintenant le ciel et le jour ou la nuit de chaque heure. Il faut l'application Igor à jour.
- **Un onglet « Actualités » dans l'application** : Igor lui donne les titres des sources réglées dans « Actualités » (par défaut l'AFP, France Info et L'Équipe), avec leur lien, que le téléphone ouvre dans le navigateur. Mêmes droits que la météo et la bourse. Il faut l'application Igor à jour.

## 0.97.0 — La voix d'Igor dans la maison, Mistral seulement en secours ; réglages rangés

- **La voix d'Igor vient du Piper de la maison** (la voix entraînée « fr_FR-igor-medium » sur la machine IA) : nouveau réglage « La synthèse vocale : adresse » (Réglages d'Igor, rubrique Modèles), par exemple `http://<machine IA>:8185`. Réglée, toute la voix (oreille, mur, téléphone, autoradio) passe par elle. La voix se choisit à « La synthèse vocale : voix de Piper » (vide : la voix d'Igor).
- **Mistral ne parle plus qu'en secours** : si Piper ne répond pas (machine IA éteinte, panne, plus de 15 s), la voix de Mistral prend le relais pour cette phrase, et le journal le dit (`[tts] piper local en échec (…) : Mistral en secours`). Comme pour la transcription, qui passe déjà par le Whisper de la maison, Mistral seulement en secours.
- **Le journal dit pourquoi un tour parlé passe par Mistral** : la ligne `[temps]` gagne `raison=` : `delai` (le modèle local n'a pas dit un mot en 8 s), `injoignable` (machine IA éteinte ou hors réseau), `erreur`, `demande_lourde` (une demande qui a besoin d'un outil que le modèle local n'a pas : automatisations, voiture, historique, trajets et horaires…), `bascule` (le modèle entraîné a rendu la main). Pour savoir exactement quand l'API sert : `docker logs igor | grep raison=`.
- **Musique du mur** :
  - le curseur « Volume » sous les commandes règle maintenant le volume de la musique elle-même (le lecteur). Avant, le bouton « Volume » ouvrait les barres du son de la maison, qui ne touchent pas la musique ;
  - nouveaux boutons aléatoire et boucle (toute la file, puis ce titre), allumés quand ils sont actifs ;
  - « Salon » n'apparaît plus deux fois : quand deux lecteurs portent le même nom, le vrai lecteur du salon (« VM son ») est gardé ;
  - les pochettes que Music Assistant donne à une adresse de la maison (http) passent maintenant par Home Assistant au lieu d'être refusées. À vérifier sur le mur : c'est la cause la plus probable des pochettes absentes, pas la seule possible.
- **La clé de présence verrouille aussi la voix** : dès que la clé est retirée de son socle, Igor n'écoute plus ni ne répond à la voix de la maison (oreille, satellites, Assist écrit) : rien n'est envoyé au modèle, la transcription est refusée, l'Assist écrit répond « La maison est verrouillée. ». Une panne de lecture de la clé compte comme une clé retirée. Le mode invité du téléphone et le mode de secours sont proposés dans le croquis 139, à valider.
- **Mode discussion** : « Igor, mode discussion » (ou « on discute »), ou un appui long sur le micro de la tablette : chaque phrase est pour Igor, sans dire son nom, jusqu'à « merci », « c'est tout », « au revoir » ou 2 minutes de silence. Sur l'oreille de la maison seulement (à installer sur la machine du son).
- **L'appli Bluetooth du mur** (toile « Son ») : « Rechercher » montre les casques et enceintes à proximité, vous choisissez celui à « Appairer » ; les appareils connus se connectent, se déconnectent ou s'oublient (deux appuis), avec leur batterie quand le casque la donne ; « Son dans le casque » ou « Son sur les enceintes ». **Le son reste en qualité musique** : un casque qui bascule en « mode téléphone » (son mono étouffé) y est remis tout seul, et un bouton « Repasser en qualité musique » est là au cas où ; la qualité et le codec s'affichent (« Musique · AAC »). Seul l'adaptateur des casques est utilisé, jamais celui du téléphone. Les claviers et souris restent refusés. À installer sur la machine du son ; rien n'a été essayé sur le vrai matériel.
- **Le résumé du trajet** : 5 minutes après la fin d'un trajet (plus tard si la voiture repart, pour ne pas couper un « Reprendre le trajet »), votre téléphone reçoit « Trajet terminé : 12,4 km en 18 min · environ 0,9 L de gazole (7,4 L/100) ».
- **Page « Journaux »** (site, téléphone et mur, propriétaire seulement) : les 100 dernières lignes du journal d'Igor par catégorie (voix, voiture, mur, son…), à lire ou à télécharger. Les jetons et les clés y sont masqués.
- **Réglages rangés** : la rubrique Voix ne parle plus que du secours (« Transcription en secours », « Synthèse vocale en secours », « Voix du secours »). Quatre réglages de l'ancien modèle local des ordres, arrêté depuis le passage à un seul modèle, sont retirés : « Modèle des réponses parlées », « Modèle local : après un ordre », « Modèle local entraîné sur la maison », « Modèle local : garder ses demandes ». Leurs anciennes valeurs sont oubliées sans erreur.

## 0.96.1 — « Tais-toi » du premier coup, Igor connaît la maison, trajets et horaires lus

- **Couper la parole à Igor marche du premier coup** : pendant qu'Igor parle, « arrête » tout seul le fait taire aussi, et un « tais-toi » mal compris par la transcription (« t'es toi », « tait toi », « chute ») est reconnu. Avant, Igor prenait ces phrases pour une conversation qui ne lui était pas adressée et reprenait là où il en était. En dehors de ses réponses, rien ne change : « arrête la musique » ou « stop le volet » restent des ordres.
- **Le journal de l'oreille écrit la phrase entendue** quand Igor se tait ou reçoit une nouvelle demande (« heard … »), pour comprendre une coupure ratée. À installer sur la machine du son (mise à jour de l'oreille).
- **Igor connaît l'adresse de la maison** : un trajet, une distance ou des horaires partent maintenant de chez vous, sauf si vous nommez un autre départ. Avant, « combien de temps jusqu'à Orléans ? » partait de Paris. L'adresse vient du nouveau réglage « Adresse de la maison » (Réglages d'Igor, rubrique Maison) ; vide, Igor prend la rue et la ville de l'épingle de la maison, trouvées une fois par jour par la carte. **Elle est donnée aux deux modèles, donc aussi à Mistral en ligne.**
- **« Combien de temps pour aller à… », « c'est à quelle distance ? »** : Igor calcule le vrai trajet (en voiture avec le trafic et la distance, en transports, à pied, à vélo) au lieu de deviner. Nouvel outil `trajet`, permis aussi au téléphone, à l'autoradio et à l'oreille.
- **« La ligne J, c'est dans combien de temps ? »** : Igor lit les prochains départs à l'arrêt le plus proche de la maison qui dessert la ligne, dans le sens que vous dites, sinon dans les deux (« ligne J vers Paris Saint-Lazare : dans 6 et 21 min »). Nouvel outil `horaires` ; il utilise la même source que les passages du mur, il faut donc que le mur soit installé.
- **Ces questions passent par Mistral en ligne** tant que le modèle local n'est pas entraîné sur `trajet` et `horaires` (prochain entraînement de Ministral).
- **Les scènes marchent depuis le téléphone, l'autoradio et l'oreille** : une scène est lancée si l'appareil pourrait régler lui-même chacune des choses qu'elle règle, dans tous les sens (allumer et éteindre, ouvrir et fermer), avec les droits de son rôle. Une scène qui touche une serrure, l'alarme, un script, un lecteur ou un appareil hors de son rôle reste refusée ; une scène qui touche le portail, le garage ou une machine demande toujours la confirmation ⚡ sur le mur (refusée ailleurs).
- **Mur : les Récents ne s'ouvrent plus quand on fait défiler l'accueil.** Le glisser vers le haut qui les ouvrait est retiré ; ils ont maintenant leur raccourci « Récents » dans la rangée du bas de l'accueil, à côté d'Explorer.
- **Igor ne se coupe plus en entendant son propre « arrête »** : la reconnaissance tolérante de « tais-toi » ne s'applique pas à l'écho de sa voix. Et le journal de l'oreille n'écrit plus les phrases de la pièce qui ne lui sont pas adressées (seulement leur longueur).

## 0.96.0 — Un seul modèle pour la voix, prêt pour Ministral

- **Un seul modèle local suffit** : avec « La parole : modèle entraîné » allumé et « Modèle local : adresse » vide, c'est le modèle de la parole qui mène tout le tour parlé, outils compris. Le second modèle (« les mains ») peut être arrêté sur la machine de l'IA, ce qui libère sa mémoire graphique pour un modèle plus gros.
- **Prêt pour Ministral 3 14B (Mistral)** : la consigne, la date et les souvenirs sont maintenant donnés dans le message de la demande, sous une seule consigne, et l'historique alterne strictement vous puis Igor. C'est la forme qu'exigent les modèles de Mistral ; Qwen l'accepte aussi.
- **Le jeu d'entraînement et le script RunPod pour Ministral** : le script vérifie, avant de dépenser des heures de carte graphique, que seul le tour d'Igor est appris (jamais une balise), fait passer un examen au modèle brut puis au modèle entraîné, et ne fabrique aucun fichier si l'examen final est raté (bon outil et vraie phrase dans 90 % des cas au moins). L'ancien script pour Qwen est retiré.
- **Plus de boucle sur un même outil** : si la voix entraînée appelle deux fois exactement le même outil (la météo cinq fois pour « qui es-tu »), Mistral en ligne reprend la demande tout de suite.
- **Igor ne prononce plus jamais une balise** (« </tool_call> », « [TOOL_CALLS] ») : une réponse qui n'est faite que de balises compte comme vide.
- **Igor parle plus tôt par la route directe de l'oreille** : la réponse arrive pendant qu'elle s'écrit, et la première phrase est dite dès qu'elle est complète, sans attendre la suite. La voix de la phrase suivante est déjà préparée pendant que la précédente se dit, ce qui supprime le blanc entre les phrases. Si la liaison se coupe avant le premier mot, Home Assistant reprend la demande ; après, rien n'est redemandé (un ordre n'est jamais fait deux fois). À installer aussi sur la machine du son (mise à jour de l'oreille).
- **« Tais-toi », et Igor se tait vraiment** : « tais-toi », « chut », « stop », « silence », « ça suffit », « laisse tomber » (avec ou sans « Igor », « s'il te plaît ») ne reçoivent plus aucune réponse, pas même « Bien sûr. », et aucun modèle n'est appelé. Une phrase qui demande autre chose (« stop le volet », « arrête la musique ») marche comme avant. Dans un fil écrit, rien ne change. **Sur le mur** (par la route directe de l'oreille), « tais-toi » n'ouvre plus de page : la réponse d'Igor affichée se ferme et le mur revient à l'accueil ; un écran que vous regardiez de vous-même ne bouge pas.
- **Vous pouvez couper la parole à Igor** (nouvel interrupteur « Couper la parole à Igor » dans Réglages d'Igor, rubrique Voix, éteint par défaut ; oreille de la maison par la route directe). Pendant qu'il parle, dès que vous parlez, il se met en pause et vous écoute. « Tais-toi » (ou « écoute, tais-toi », « stop », « chut ») le fait taire pour de bon et le mur ferme sa réponse ; une nouvelle demande remplace sa réponse, sans redire son nom ; une phrase qui ne lui est pas adressée, ou un bruit, le laisse reprendre là où il en était. Il faut que l'annulation d'écho de la carte son retire sa voix : si l'oreille s'entend elle-même deux fois de suite, elle ne coupe plus jusqu'à la réponse suivante. « Écoute, tais-toi » est aussi reconnu partout ailleurs.
- Le modèle Qwen entraîné actuellement en place reçoit cette nouvelle forme ; il était déjà défaillant pour les réponses sans outil. Le remplacer par le Ministral entraîné.

## 0.95.0 — Vos valeurs de bourse, au mur et sur le téléphone

- **Choisissez vos valeurs de bourse sans connaître leur symbole** : dans l'onglet Bourse du mur, « Mes valeurs » montre la liste suivie. Tapez un nom (« air liquide », « apple », « or ») : Igor propose les valeurs trouvées avec leur place (Paris, New York…) et leur type (action, indice, matière première…). « + » ajoute, « ✕ » retire, et l'on change l'ordre en faisant glisser la poignée « ≡ ». Les plus suivies (CAC 40, S&P 500, Nasdaq, MSCI World, DAX, or, pétrole, bitcoin…) s'ajoutent d'une touche. Huit valeurs au plus. Seul le mur du propriétaire d'Igor peut changer la liste.
- **Une seule liste partout** : ces valeurs sont aussi celles de l'application et celles qui défilent dans le widget du téléphone, dans le même ordre (le réglage « Bourse : valeurs suivies » reste là, c'est la même liste).
- **Sept périodes pour les courbes** : 24 h, 3 jours, 1 semaine, 1 mois, 6 mois, 1 an et 5 ans, sur le mur et dans l'application. À la voix aussi : « montre le CAC 40 sur 5 ans ».
- **Des bougies qui ont un sens** : ce sont les vrais cours de Yahoo (ouverture, plus haut, plus bas, clôture) de chaque intervalle, et le mur écrit ce que vaut une bougie : 5 min sur 24 h, 15 min sur 3 jours, 30 min sur une semaine, 1 jour sur 1 et 6 mois, 1 semaine sur 1 et 5 ans.
- **Le MSCI World** est connu d'Igor (« world », « MSCI ») : il est suivi par le fonds indiciel d'iShares qui le reproduit, en dollars.
- **Pour l'application** (version à venir) : l'écran Bourse, ses actualités et la recherche ont leurs adresses dans le cœur d'Igor.
- **Une notification de mise à jour ouvre le panneau des mises à jour** quand on la touche (avec la nouvelle version de l'application), au lieu de rouvrir la dernière page vue.

## 0.94.2 — La Bourse répond, le mur glisse au doigt

- **La Bourse répond de nouveau** : Igor demandait les cours à Yahoo Finance en annonçant n'accepter que des pages web, et Yahoo refusait. L'onglet « Bourse » du mur et les questions à Igor sur la bourse marchent de nouveau. Si Yahoo tombe en panne, Igor le note maintenant dans son journal, avec la raison (au plus une ligne par minute).
- **Le mur glisse au doigt** : glisser à gauche, à droite ou vers le haut changeait d'écran à la souris mais pas au doigt, parce que le navigateur abandonnait le geste dès qu'il croyait à un défilement. Le glisser à un doigt amène maintenant l'Explorer, la Maison et les Récents, même un peu de travers.
- **Un ordre bien fait ne se commente plus** (avec la voix entraînée) : « allume le salon », « mets la scène tamisée », « lance un minuteur » : c'est fait, l'encart s'affiche, et Igor se tait. Il parle quand vous posez une question (météo, agenda, recherche…) ou quand quelque chose ne va pas (déjà allumé, introuvable, en panne). Sur le mur, un ordre réussi montre son encart au lieu de « Igor n'a rien répondu ».
- **Si la voix locale bute, Mistral prend le relais tout de suite** : un appareil introuvable ou un outil en échec, et le modèle en ligne reprend la demande là où elle en était, avant que la voix locale n'ait rien dit. Quand tout va bien, tout reste local.
- **Un nouveau jeu d'entraînement pour la voix** : vos vrais appareils (lumières, scènes, volets, ventilateur, aspirateur, vidéoprojecteur, enceinte) avec beaucoup de façons de les demander, un tiers de paroles sans outil (saluer, remercier, se présenter, bavarder, répondre à ce qu'Igor sait), la recherche sur internet, et les silences après un ordre réussi. Le script d'entraînement n'apprend plus les anciennes réponses de l'historique, qui faisaient dire « C'est fait » sans rien faire. À réentraîner pour en profiter.
- **Le réveil ne prend plus tout l'écran du mur** : quand il sonne, c'est simplement la carte du réveil de l'Accueil qui dit « Réveil en cours », avec « Répéter » et « Arrêter ». « Arrêter » met aussi en pause la musique qui joue (les lecteurs que le mur peut commander).
- **Igor ne lit plus jamais de code technique** : quand un modèle local écrit ses commandes ou sa réflexion en texte (« <tool_call> … », « <think> … ») au lieu de les faire, ce texte n'est plus ni dit ni affiché.

## 0.94.1 — Le mur ne boucle plus sur « Le mur se reconnecte »

- **Fini la boucle « Le mur se reconnecte »** : quand le mur perdait sa session, la page repartait sur un lien d'ouverture déjà servi, refusé à chaque essai, et seul Alt+F4 le débloquait. Maintenant l'écran reste affiché avec un petit bandeau « Reconnexion… » en haut ; l'agent du mur relance le navigateur avec un lien neuf, ou la page repart seule quand la session revient.
- **Le mur ne se croit plus déconnecté pour rien** : au renouvellement de sa session (toutes les 5 minutes), l'ancienne valait zéro tout de suite, et une demande partie juste avant était refusée. L'ancienne vaut maintenant encore une minute.
- **Le panneau Volume du mur est plus simple** : plus de barre « Maison » (le volume général se règle une fois, le maximum sur vos enceintes). Restent une barre « Télé » et une barre « Musique », toujours visibles, grisées quand leur source ne joue pas, et une barre « Igor » pour la voix d'Igor seule (après la mise à jour de l'oreille sur la machine du son). Plus aucun volume général qui baisserait tout le reste.
- **À la voix, même règle** : « baisse le son » règle la télé, « parle moins fort » règle la voix d'Igor ; Igor ne touche plus jamais au volume général. « Coupe le son » coupe toujours tout.
- **Les écrans du mur descendent jusqu'en bas** : « Tout », les onglets, le travail et le homelab ne laissent plus voir le bas fondu de l'accueil autour de la barre.

## 0.94.0 — Le mur en Chromium, les mises à jour depuis le mur, la Bourse

- **La fenêtre internet du mur est une vraie fenêtre arrondie** : une page ouverte depuis le mur s'ouvre dans Chromium, au-dessus de la toile, avec une petite pastille pour la fermer. Le « lire ici » disparaît. Quand la clé quitte son réceptacle, les pages ouvertes se ferment seules.
- **La météo du mur s'anime** (nuages, pluie, soleil) et s'arrête quand l'écran est caché ou quand le système demande moins de mouvements. Les écrans du mur apparaissent en fondu.
- **Les mises à jour depuis le mur** : « Tout » a une ligne « Mises à jour » avec leur nombre. On y voit et installe celles de Home Assistant et de ses modules, d'Igor et des conteneurs (par Portainer, si vous l'avez réglé dans les Réglages d'Igor). Une notification vous prévient d'une nouvelle mise à jour et ouvre cet écran.
- **La page « Reconnexion » du mur est sombre**, comme le reste, au lieu d'un écran blanc.
- **Le mur dit quel moteur a répondu** (le modèle local ou Mistral), et les notifications avec une photo la montrent.
- **L'oreille ne réagit plus à son nom dit seul** : il faut qu'il soit dans une phrase. Cela évite les faux départs quand un bruit ressemble à « Igor ». (Réglage `name_alone`, éteint par défaut.)
- **L'oreille ne prend plus le milieu de sa propre phrase pour votre réponse** : quand Igor pose une question et que le micro se rouvre alors qu'il parle encore, un morceau de ce qu'il vient de dire (4 mots ou plus) est reconnu comme sa voix et ignoré. Une réponse courte reprise de sa question (« le salon ») reste bien une réponse.
- **Le volume plus intelligent** : Igor lit d'abord où en est le son, puis dit d'où il part et où il arrive (« Télé : de 30 % à 40 %. »). Sans quantité (« monte le son de la télé »), il demande de combien, en disant le niveau actuel ; « oui » veut dire 10 %. Le jeu d'entraînement de la voix locale l'apprend aussi.
- **La Bourse sur le mur** (nouvel onglet « Bourse », croquis 137) : vos valeurs suivies avec leur petite courbe du jour, et la valeur choisie en grand, en courbe ou en bougies, sur un jour, une semaine, un mois ou un an. On peut le demander à la voix : « montre-moi la bourse », « montre le CAC 40 sur un mois en bougies ». Réglages d'Igor › Sources : « Bourse : valeurs suivies » (8 au plus) et « Bourse : graphique par défaut ». Des cours indicatifs de Yahoo Finance, parfois différés, jamais un conseil. Le widget du téléphone viendra avec l'application.

## 0.93.2 — Appel en haut-parleur depuis la tablette ; bouton Éteindre du mur à droite

- **Quand vous demandez à Igor d'appeler quelqu'un (ou de décrocher) depuis la tablette ou un autre appareil que le téléphone, l'appel passe maintenant en haut-parleur** sur le téléphone, comme depuis le mur. Demandé depuis le téléphone lui-même, l'appel reste en mode combiné.
- **Mur : le bouton rouge qui éteint l'écran est maintenant tout à droite des boutons de la barre**, juste à gauche de « Demander à Igor », à l'écart des autres.

## 0.93.1 — Mur : plus de bande vide au-dessus de la barre

- **Le contenu des écrans du mur n'est plus coupé net au-dessus de la barre du bas** : l'Accueil, la Maison et la liste des récents descendent maintenant jusqu'en bas de l'écran, et ce qui défile s'efface en douceur juste au-dessus de la barre, au lieu de s'arrêter sur une bande vide. La fin de chaque page reste lisible au-dessus de la barre.

## 0.93.0 — Préparer l'entraînement de la voix locale

- **Un jeu d'entraînement pour la voix locale, sans aucune donnée personnelle** : 3 000 exemples (et 300 pour l'évaluation) de demandes orales et de ce qu'Igor doit faire, avec les vrais noms des outils qu'il utilise (lumières, volets, chauffage, agenda, notes et listes, rappels, téléphone, actualités, Bourse, météo, son…). La maison, les noms et les rendez-vous sont inventés : le modèle apprend à chercher un appareil, jamais à retenir le vôtre. Chaque appel d'outil est vérifié contre les vrais outils d'Igor. Avec lui, un script d'entraînement prêt pour Google Colab, qui produit le fichier à poser sur la machine IA.
- **Nouveau réglage « La parole : modèle entraîné »** (Réglages d'Igor › Modèles, éteint par défaut) : à allumer seulement une fois le modèle entraîné installé. La voix locale reçoit alors une consigne beaucoup plus courte et des outils raccourcis (environ deux fois moins à lire), exactement comme à l'entraînement, ce qui devrait aussi la rendre plus rapide. Si elle passe la main à Mistral, celui-ci retrouve tout. Éteint, rien ne change.

## 0.92.7 — La voix locale lit les actualités au lieu de les inventer

- **Plus d'actualités inventées** : quand vous demandez les actus, les infos du jour, les gros titres, la Bourse (CAC 40, Nasdaq, bitcoin…) ou de chercher sur internet, la voix locale est obligée de lire la source d'Igor avant de répondre ; elle ne peut plus répondre de mémoire. Si la source ne rend rien, elle dit qu'elle n'a pas pu lire. Le journal le note (`[parole] lecture obligée : actualites`).

## 0.92.6 — Mesurer la consigne de la voix locale

- **Le journal dit maintenant ce que lit la voix locale** : à chaque question, une ligne `[parole] consigne ≈ … jetons` donne la taille de chaque partie (consignes d'Igor, personnalité, maison, lumières, outils, historique, contexte), et une ligne `[parole] lu … jetons en … s` dit ce que le modèle a vraiment relu et écrit, et en combien de temps. Rien ne change dans les réponses : c'est pour décider quoi raccourcir afin qu'Igor réponde plus vite.

## 0.92.5 — Le local d'abord, Mistral seulement quand il le faut

- **La transcription passe par votre Whisper** : nouveau réglage dans Réglages d'Igor › Modèles › « La transcription : adresse » (par exemple `http://<machine IA>:8178`). Une fois réglé, tout ce que vous dites (téléphone, autoradio, mur, Home Assistant) est transcrit par le Whisper de la maison. Mistral ne sert plus qu'en secours si Whisper ne répond pas (le journal le dit) ; la dictée en direct chez Mistral est laissée de côté, le téléphone envoie l'enregistrement entier.
- **Les demandes que la parole locale ne sait pas faire vont directement à Mistral** : automatisations, trajets et guidage de la voiture (« emmène-moi… », une station-service, un parking…), historique et consommation (« cette nuit », « cette semaine »…), oubli d'un souvenir, « préviens-moi quand… ». Tout le reste reste en local. La réponse dit qu'elle vient d'en ligne, et pourquoi.

## 0.92.4 — La voix locale plus rapide

- **Des réponses plus rapides en voix locale** : la parole locale reçoit une consigne bien plus courte. Elle garde les outils du quotidien (lire et commander les appareils, la recherche, les actualités, la bourse, les rappels, le téléphone) et seulement les 6 derniers messages de la conversation. Chaque question lui demande donc moins de lecture.
- **Ce qui ne se fait plus à la voix locale** : les automatisations, le guidage de la voiture (aller quelque part, ajouter une étape, chercher autour), l'historique et les statistiques des capteurs, l'oubli d'un souvenir et les alertes « préviens-moi quand ». Igor vous le dit en une phrase : demandez-le dans un fil écrit. Si la parole locale ne répond pas et que Mistral prend le relais, il a de nouveau tout.

## 0.92.3 — L'assistant vocal répond toujours

- **Correction** : quand la parole locale mettait plus de 8 secondes à commencer, l'assistant vocal du téléphone s'arrêtait sans rien dire (avec « Igor local » affiché). Désormais, Mistral répond à sa place dans ce cas, comme prévu, et la parole se prépare en arrière-plan pour la question suivante.

## 0.92.2 — La parole locale reste prête

- **La parole reste prête** : toutes les 10 minutes, Igor lui fait relire les trois dernières demandes (téléphone, mur, autoradio…). Si elle les a encore en mémoire, cela ne prend qu'un instant et la carte graphique ne travaille presque pas ; si elle les a perdues (redémarrage de la machine IA, autre demande à leur place), elle les relit avant votre prochaine question.
- Le journal du cœur dit `[parole] réchauffée en N s` quand une vraie lecture a été faite.

## 0.92.1 — La parole locale ne fait plus attendre

- **Plus d'attente d'une minute à la première question** : la toute première fois, la parole locale doit lire toute sa consigne (environ une minute). Si elle n'a pas dit son premier mot au bout de 8 secondes, Mistral répond à sa place, comme en mode dégradé, et la parole continue de lire la consigne en arrière-plan. Les questions suivantes partent en local et répondent en quelques secondes.

## 0.92.0 — La voix d'Igor passe dans la maison

- **Ce qui est dit à voix haute peut être répondu par la parole locale** (igor-parole, sur votre machine IA) : réglez son adresse dans Réglages d'Igor › Modèles › « La parole : adresse » (par exemple `http://<machine IA>:8182`, même clé que le modèle local). Tant que l'adresse est vide, rien ne change.
- **Qui répond à la voix** : le téléphone (y compris le raccourci de l'assistant Android), l'autoradio, l'oreille du mur et la voix de la maison passent par la parole locale quand le rôle « La voix » est sur `local` (c'est le défaut). Elle garde les outils permis aux appareils, dont les actualités, la bourse, la lecture d'un article et la recherche sur internet. Avec le modèle local de la maison, c'est elle qui dit la phrase après un ordre et répond aux questions générales, à la place du service en ligne.
- **Les fils écrits ne changent pas** (Mistral Large). Nouveau : un fil peut choisir le modèle **« Igor local »** dans la liste des modèles, quand la parole est réglée.
- **Si la parole locale ne répond pas en 8 secondes**, le service en ligne répond à sa place ; la réponse le signale aux applications (champ `repli`), sans phrase de plus.
- **Igor vouvoie et ne joue pas les majordomes** : la consigne de la parole interdit « Monsieur », « Madame » et tout ton de serviteur.
- **Nouveaux réglages** (Modèles) : tout en local / sur mesure / tout en ligne, puis un choix par rôle (la voix, les fils écrits, la recherche ; Igor Code reste en ligne), l'adresse de la parole et celle du pilote de la machine IA. La page « Modèles d'IA » qui les présente arrive dans la même version (ci-dessous).
- **Mesure du temps** : chaque réponse à un appareil dit qui a répondu (`modele` : local ou en ligne) et combien de temps le cœur a mis (`ms`) ; le journal du cœur note une ligne `[temps] voix modele=… ms=…` à chaque tour dit, pour comparer avant et après le passage en local.
- **Réponse phrase par phrase** : quand la réponse est dite, le flux du cœur envoie aussi chaque phrase dès qu'elle est complète, pour que la voix puisse commencer à parler pendant que la suite s'écrit. Les applications n'en profitent pas encore (prochaine étape).
- **La page « Modèles d'IA »** dans Réglages d'Igor, sur le site et dans l'onglet Réglages du mur : en haut, Tout local / Sur mesure / Tout en ligne ; dessous, pour chaque rôle (Voix, Fils écrits, Code, Recherche), Local ou En ligne (le code reste en ligne pour l'instant) ; puis les briques de la machine des modèles (vm-ia), chacune avec son état (en marche, répond, temps de réponse, mémoire de la carte) et un bouton Activer / Désactiver. Si vm-ia ne répond pas, la page le dit. Seul le propriétaire d'Igor peut changer ces réglages. **À régler** : Réglages d'Igor › Modèles › « Pilote de la machine des modèles : adresse » (adresse privée de vm-ia, port 8190) ; la clé est celle du modèle local, déjà saisie. Les applications ont la même route (écran à venir).
- **Options de l'intégration Home Assistant** : la clé Tavily disparaît du formulaire et sa valeur enregistrée est effacée à la mise à jour (Tavily n'est plus utilisé). Les autres options restent pour l'instant : « Partir à l'heure », les Souvenirs et la carte ouverte dans Home Assistant s'en servent encore.
- **Testé** : les essais automatiques du cœur (choix local ou en ligne selon les réglages, parole avec un faux serveur, repli sur le service en ligne, fil « Igor local », découpage en phrases, champs `modele` et `ms` de la route des appareils).
- **Pas testé** : avec la vraie machine IA et le vrai Qwen3 (vitesse réelle, qualité des réponses, tenue du vouvoiement, délai de 8 secondes réellement respecté par le serveur), ni sur le vrai téléphone, le mur ou l'autoradio.

## 0.91.0 — Igor lit les infos, la bourse, et cherche sur internet chez vous

- **« Quelles sont les infos ? »** : Igor a maintenant un outil d'actualités. Il lit des flux que **vous** choisissez (Réglages d'Igor › Sources › « Actualités : flux », une ligne « thème|adresse » par flux, 10 au plus) : par défaut les **dépêches de l'AFP** (relevées sur la page « fil d'actualités » de Mediapart), **France Info** et **L'Équipe** pour le sport. Relevés au plus toutes les 15 minutes ; un flux en panne rend sa dernière lecture. Igor résume les titres à voix haute et peut lire un article précis, mais seulement parmi ceux qu'une source vient de lui rendre (il ne lit jamais une adresse inventée ou collée).
- **La bourse, sans clé** : « le CAC a fait quoi ? », « le prix du Brent », « le cours de LVMH ». Igor donne le cours, la variation du jour contre la clôture précédente et dit si le marché est ouvert : indices (CAC 40, SBF 120, Euro Stoxx 50, DAX, FTSE 100, S&P 500, Nasdaq, Dow Jones, Nikkei), pétrole (Brent, WTI), or, argent, gaz naturel, cuivre, euro-dollar, bitcoin, et toute société par son nom ou son symbole (MC.PA, AIR.PA, AAPL). Cours indicatifs, jamais un conseil.
- **Recherche sur internet en local** : si vous réglez l'adresse de **SearXNG** (Réglages d'Igor › Sources › « Recherche sur internet »), « recherche sur internet… » passe par lui d'abord : cinq résultats, puis lecture des deux premières pages pour répondre avec plus qu'un extrait. Seuls les mots cherchés sortent, par SearXNG. Si SearXNG ne répond pas, Igor se rabat sur la recherche de Mistral (si une clé est saisie) et le dit ; sinon il le dit simplement. Sans SearXNG réglé, rien ne change.
- **Le mur : un encart « Actualités »** sur l'accueil, sous « La maison en chiffres » : trois onglets (AFP, France Info, Sport), six titres chacun avec leur heure, relus toutes les 10 minutes. Le mur ne montre que des titres : aucun lien ne s'y ouvre. Le téléphone, l'autoradio et le mur peuvent aussi demander les infos et la bourse à Igor, comme la recherche sur internet.
- **Le mur, retouches** :
  - Le réveil du mur n'est plus un énorme panneau flottant : c'est un encart de l'accueil comme les autres ; touchez son en-tête pour déplier le réglage (heure, jours, activation).
  - Maison éteinte : l'ordre d'extinction des écrans est renouvelé toutes les 10 minutes tant que la maison dort (réglage `relance_min`), pour qu'une tablette qui ne l'avait pas reçu s'éteigne enfin. (La tablette doit aussi avoir accordé l'administration de l'appareil à Igor ; une vraie veille dans l'application viendra ensuite.)
  - « Igor, rallume l'écran du mur » (et « rallume l'écran », « coupe le mur », « allume / éteins la tablette ») sont compris.
  - Allumer une lumière rallume l'écran du mur, même si vous l'aviez éteint à la main.
- **Testé** : les essais automatiques du cœur (analyse RSS et Atom, dépêches de l'AFP sur un extrait de page fabriqué, cours avec des réponses Yahoo fabriquées, recherche avec un faux SearXNG, repli sur Mistral, refus de lire une adresse non rendue, validation des réglages, route du mur et sa clé) et un banc de la page du mur (1080 × 1920 : onglets, relecture au bout de 10 minutes, panne puis « Réessayer », titre balisé gardé en texte).
- **Pas testé** : les vrais flux (France Info, L'Équipe), la vraie page de Mediapart (qui peut changer de forme ou refuser une lecture automatique), le vrai Yahoo Finance (cours parfois différés, accès non garanti) et un vrai SearXNG (son format JSON doit être activé dans ses réglages) ; l'encart sur le vrai écran du mur. Le modèle local n'atteint pas encore ces outils par lui-même : seule la route « `>web` » (modèle en ligne) en profite, par la recherche.
## 0.90.6 — Le téléphone sur le mur

- **La cloche du mur montre aussi les notifications de votre téléphone** (WhatsApp, SMS…), dans une section « Téléphone » : l'application, l'expéditeur, le texte et l'heure, avec le nombre de non lus. Seulement quand la clé est posée, et seulement celles du téléphone du propriétaire du mur. Le site ne les garde qu'en mémoire (ni disque, ni journal, ni Home Assistant, ni Igor).
- **Téléphone au mur** : icône « Téléphone » dans la barre, avec Composer (clavier), Contacts (recherche) et Récents ; l'appel part du téléphone, en haut-parleur. Bandeau d'appel en haut du mur : qui appelle, Décrocher / Refuser ; pendant l'appel, la durée et Raccrocher. Dans la cloche, « Répondre » et « Marquer lu » sur les messages du téléphone (30 au plus).
- **Appel entrant, clé posée** : Igor baisse ce qui joue et dit dans les enceintes « Appel de … Je décroche ? ». Répondez « oui », « non » ou « laisse sonner » (compris sans l'IA). Pendant l'appel, Igor se tait et n'agit pas sur ce qu'il entend ; à la fin, le son revient. Il faut la nouvelle version de l'application du téléphone (haut-parleur, état d'appel envoyé à la maison).
- **Corrigé à la relecture** : « Réponse envoyée » ne disparaît plus quand le panneau se redessine, et le clavier du mur ne cache plus « Envoyer » ni « Marquer lu » (le panneau monte au-dessus de lui). Pendant un appel, l'alarme, la fumée et les fuites d'eau sont toujours annoncées dans les enceintes (seules les annonces ordinaires sont retenues).
- **Testé** : essais du cœur (4152 passent) et bancs du mur, tout au vert. **Rien n'est essayé sur le vrai mur ni le vrai téléphone.**

## 0.90.5 — La barre du mur en icônes

- **La barre du bas du mur est plus sobre** : Accueil, Maison et Tout deviennent des boutons ronds à icône seule, comme Son et Notifications. Seul « Demander à Igor » garde son texte (le gros bouton rouge, inchangé) ; le bouton d'extinction garde son rond rouge. Le nom de chaque bouton reste annoncé aux outils d'accessibilité et s'affiche en bulle au survol.
- Première pierre de « la maison en kit mains-libres » (le bouton Téléphone, les appels dans les enceintes) : la suite viendra dans les prochaines versions.
- **Pas encore vu sur le vrai mur** : vérifié par la construction des cartes et les essais automatiques.

## 0.90.4 — La voix d'Igor sans Home Assistant (oreille directe)

- **L'oreille parle directement au cœur d'Igor** (réglage `[igor] route = "direct"` dans `ear/config.toml`, voir `ear/README.md`, « La voix directe »). L'oreille envoie le texte déjà transcrit par Whisper, et non plus le son, par une route signée d'appareil ; Igor répond, l'oreille demande sa voix et la joue sur la machine du son. Home Assistant ne sert plus à la voix. Par défaut (`route = "home_assistant"`) rien ne change : vous basculez quand vous voulez, et vous revenez en arrière en remettant la ligne. Si le direct échoue pour une phrase (site injoignable, erreur du cœur), cette phrase passe par Home Assistant et le journal le dit.
- **Un nouveau rôle d'appareil, `oreille`** : il parle à Igor et fait passer le mur en écoute, rien de plus. Il n'est ni administrateur ni mur, et sa voix ne fait jamais d'action lourde (scène, script, serrure, alarme, portail) : comme au mur, elle est refusée.
- **Le mur montre la conversation vocale** : quand l'oreille entend « Igor », le mur passe en animation « Igor écoute… » ; puis il ouvre la page d'une demande écrite, avec la phrase entendue, « Igor regarde… », les pièces au fil de la réponse, puis la réponse. Une seule fois : la double réponse corrigée en 0.90.3 ne revient pas.
- **La nuit, l'oreille rallume le mur, et vous pouvez rallumer la tablette** : quand la maison est éteinte et que l'oreille entend une demande pour Igor, le mur se rallume (pas la tablette) ; « Igor, allume la tablette » (ou « éteins la tablette ») la commande à la voix, depuis le téléphone ou un fil. Un écran ainsi rallumé se rééteint seul après 2 minutes sans activité tant que la maison reste éteinte (chaque nouvelle phrase repousse le délai) ; si la maison se réveille entre-temps, il reste allumé.
- **Pas encore testé sur le vrai matériel** : le chemin est essayé avec un faux serveur, des essais du cœur et un banc de la page du mur ; l'appairage, la voix jouée sur la machine du son et le temps de réponse restent à vérifier chez vous.

## 0.90.3 — Retouches du mur

- **Réponses d'Igor** : le texte de la réponse n'apparaît plus qu'une seule fois. Il se doublait (petit en haut, grand dessous) quand le site republiait le même plan sous une autre forme après la réponse ; le mur reconnaît maintenant le même tour à ses pièces et à sa phrase, pour tous les types de pièces.
- **Sport** : la rangée Allure, Pouls, Altitude, Vitesse, Pente n'est plus entourée d'une bande grise ; les pastilles flottent. Sur la carte, « Relief 3D » est un seul bouton, de la même forme que les autres : chaque toucher change le relief (sans relief, ×1, ×1,5, ×2, ×3, puis sans relief) et le libellé dit où l'on en est. Le sélecteur « ×1 ⌄ » a disparu.
- **Explorer** : la rangée des catégories (Transports, Boulangeries, Pharmacies…) au-dessus du dock va d'un bord à l'autre de l'écran, sans barre de défilement ; au repos la première est alignée sur la marge de la page, et en défilant les pastilles passent sous le bord de l'écran au lieu d'être coupées par une boîte.
- **Accueil, la phrase d'Igor** : elle s'affiche toujours en entier, sans points de suspension (le cœur la coupait à 90 caractères ; il en garde maintenant jusqu'à 200, et la phrase rétrécit un peu quand elle est longue). Le widget du téléphone reçoit la même phrase, plus longue.
- **Homelab, Monde** : les terres de la carte du monde se voient nettement (terres gris chaud clair sur le fond sombre, frontières plus claires) ; les arcs et les points restent lisibles.
- **Maison, scènes** : toucher une tuile de scène la lance vraiment tout de suite, sans « Lancer ? Confirmer / Annuler » (la confirmation s'affichait encore parce que le mur passait par une autre porte que celle corrigée en 0.90.2). Les scènes lancées par Igor, par une pièce de réponse ou par une application demandent toujours confirmation ; les serrures et l'alarme aussi.
- **Accueil, le réveil** : le réveil réglé dans Home Assistant (intégration Alarm Clocks) apparaît sur l'Accueil du mur avec sa prochaine sonnerie (« demain à 06:30 ») ou « Éteint ». Un toucher ouvre le réglage : l'heure (heures et minutes par pas de 5), les jours, l'activation. Quand il sonne, un écran géant passe devant tout, même Accueil caché, avec « Répéter » et « Arrêter », sans confirmation ; en répétition, la carte le dit. Il est retrouvé comme sur le téléphone (l'appareil qui a une heure de réveil) ; sans réveil, rien ne s'affiche. Le mur ne réveille pas encore l'écran en veille, et le rôle du mur doit permettre `time.set_value`, `switch.turn_on/off` et `button.press` sur ces entités pour que les boutons soient actifs.
## 0.90.2 — Les onglets du propriétaire aux couleurs du mur

- **Agenda, Notes, Rappels, Fils, Mémoire, Santé, Sport, Coûts, Réglages** : les pages gardent leur contenu, mais prennent le thème du mur. Le fond dégradé du mur passe derrière la page (plus de fond gris), les cases sont aux couleurs du mur avec leur fine bordure, et le choix en cours est cerné de clair. Une seule colonne, des boutons d'au moins 56 px, rien qui déborde.
- **Rappels** : le bouton « Nouveau rappel » est rouge, pleine largeur ; les filtres passent à la ligne ; chaque rappel est une grande carte avec son menu à droite.
- **Sport** : la liste des séances est une colonne de grandes cartes. Toucher une séance ouvre sa fiche en plein écran (chiffres, FIT, GPX, Renommer, suppression, carte sur plus de la moitié de la hauteur) ; « Retour » ramène à la liste. Le panneau ne se superpose plus à la liste, et « Records » ne chevauche plus les séances.
- **Sport, tracé sur la carte** : le tracé reste vif sur le fond Mapbox Standard (il était presque noir, seul le satellite le montrait bien), avec un fin liseré clair dessous. Cela vaut aussi pour le site.
- **Accueil** : « Tout éteindre » a la même hauteur que Minuteur, Rappel et les autres raccourcis, et le rectangle de teinte différente derrière la rangée a disparu (le dégradé est continu).
- **Maison, scènes** : un seul toucher lance la scène, sans seconde confirmation (les serrures et l'alarme gardent la leur) ; plusieurs touchers de suite ne la lancent qu'une fois.
- **Maison, ligne sous le nom** : plus de date brute ni d'« éteint » sans sens : aucune ligne pour les scènes, les ambiances et les boutons, et une date, quand on la demande, est écrite en clair (« il y a 2 h »).
- **Maison, à votre main** : un bouton « Modifier » dans l'en-tête. Sur chaque tuile : masquer, renommer (avec le clavier du mur), afficher ou non la ligne d'état ; en bas de chaque section, « Ajouter » remet à l'écran ce qui est masqué. Les Ambiances sont vides tant que vous n'y avez rien ajouté, les prises sans pièce sont masquées au départ, les scènes sont toutes montrées. Vos choix sont gardés une fois pour toute la maison, et seul le propriétaire d'Igor (clé présente) peut les changer.
- **Maison, fenêtre d'options** (appui long) : elle descend jusqu'au bas de l'écran, la barre passe par-dessus ; plus de date brute en sous-titre ni de « Lancer » en double.
- **Volume** : quand de la musique joue, le bouton « Volume » de la fenêtre du volume devient « Ouvrir la musique ».
- **Réveil automatique** : les écrans du mur et de la tablette se rallument seuls dès qu'une lumière se rallume, qu'un volet se rouvre ou que le vidéoprojecteur s'allume.
- **Musique, chargement** : une tuile ou une playlist touchée montre un anneau qui tourne jusqu'à la réponse de la musique ; au-delà de 8 secondes, un message dit que ça prend du temps. Sans animation si votre appareil demande de réduire les mouvements.
- **Musique, pochettes** : un titre qui n'a pas d'image à lui montre celle de son album (les playlists gardaient la leur, les titres restaient sans pochette).
- **Fluidité** : l'attente d'une réponse pulse au lieu de faire défiler un dégradé, les ombres des fenêtres déplacées et du clavier flottant sont plus légères, et le mur ne relit plus tous les états de la maison avant d'avoir fini la lecture précédente (ni quand la page est cachée).
- **Musique** : « C'est parti. » et « Ajouté à la file. » ne s'affichent plus dans les pièces de la bibliothèque ; seuls les échecs restent écrits. Minuteur et Rappel n'affichaient déjà aucun texte de succès.
- **Maison, lampes en couleur** : une lampe allumée prend sa couleur réelle (rose, bleu, blanc chaud…) sur sa tuile ; l'intensité de la teinte suit la luminosité. Éteinte ou sans couleur connue, elle reste comme avant.
- **Volume** : les curseurs sont horizontaux, une ligne par source (nom à gauche, barre au milieu, pourcentage à droite), faciles à tirer au doigt.
- **Tableaux et actualités** : la barre d'un tableau part de la gauche de la valeur et le maximum ressort en rouge ; une parenthèse laissée ouverte par la coupe d'une phrase est retirée.
- **Réponse d'Igor avec un itinéraire** : la petite carte n'a plus que ses deux boutons, « Ouvrir l'Explorer » et « Envoyer au téléphone », sur une seule rangée (« Épingler », « Plein écran » et le second « Envoyer au téléphone » sont retirés). Le fond de carte de cette petite carte reste le plan de secours (sans jeton Mapbox ici) : noté, non modifié.
- **Bouton ⏻ du dock** : le voile noir couvre tout l'écran, dock compris ; le toucher qui rallume ne déclenche pas le bouton dessous.
- **Dock** : « Maison » a une ampoule, « Tout » une grille de neuf tuiles (« Accueil » ne change pas), aussi dans le titre de la page Maison.
- **Fenêtre d'options (appui long)** : son titre est le nom de la tuile touchée, avec le nom que vous lui avez donné.
- **Réponses d'Igor** : le texte n'est plus redit en grand quand la pièce composée le reprend ; un lien Markdown coupé s'écrit avec le nom de la source, sans adresse ; un titre n'est plus coupé au milieu d'un mot ; le contenu défile en entier au-dessus du dock (rien de fixe) ; « Plein écran » disparaît partout, « Épingler » reste ; les cartes n'ont plus de rangée de boutons en plus des leurs.
- **Tableaux composés** : une barre proportionnelle derrière les valeurs, la plus grande en évidence, et une ligne « Total » (kWh) ou « Moyenne » (W) quand l'unité de la colonne le dit.
- **Boutons** : un toucher réussi n'affiche plus « Fait. » ni autre texte de succès (plus de décalage de la mise en page) ; seuls les échecs parlent.
- **Défilement** : plus aucune barre de défilement visible (toile, pièces, pages des onglets) ; les rangées de pastilles de Maison défilent d'un bord à l'autre de l'écran, sans boîte qui les coupe ; les écrans Bureau, Pages et Musique défilent d'un bloc avec leur titre. Dans les pages des onglets (Agenda, Notes…), le titre défile aussi avec la page.
- **Carte dans une réponse d'Igor** : plus d'aplat hachuré ni de gros point rouge (la pièce ne montait pas de fond de carte : c'était un simple aperçu) ; une vignette aux couleurs d'Igor, « Ouvrir l'Explorer » et « Envoyer au téléphone » seulement, et quand vous demandez une carte, l'Explorer s'ouvre vraiment.
- **Textes de succès** : aussi retirés à l'envoi au téléphone, à l'ouverture sur l'ordinateur et dans Musique (« Ajouté à la file », « C'est parti »).
- **Le programme du mur** peut maintenant se mettre à jour seul chaque nuit depuis la version publiée, un Firefox figé est relancé seul, et l'écran s'éteint vraiment avec ⏻ une fois l'installateur relancé.
- **Explorer** : les stations-service avec leurs prix disparaissent au même zoom que les autres lieux.

## 0.90.1 — Retouches du mur

- **« Éteindre l'écran »** met le mur au noir tout de suite, avec le même voile que « maison éteinte » ; un toucher le rallume. L'extinction réelle est toujours demandée à l'ordinateur du mur, et s'il ne répond pas, le noir reste sans message d'erreur.
- **Explorer** : la carte descend jusqu'au bas de l'écran (plus de bande grise), la barre flotte par-dessus. Les alertes d'un arrêt ne sont plus collées entre elles. « Au téléphone » dit désormais pourquoi un envoi n'est pas passé.
- **Musique** : la pause et les autres commandes répondent tout de suite (le site ne relit plus toute la maison trois fois par geste), plus de « … » pendant un geste, un seul message d'erreur sous le titre, le lecteur s'appelle « Salon ». L'encart « ce qui joue » de l'accueil tient sur une rangée : pochette (ou note de musique), titre, artiste, barre de progression, lecture/pause.
- **Volume** : le bouton de la barre ouvre une petite fenêtre avec une barre à tirer par source (Maison, Télé, et le lecteur qui joue) ; le volume part à la fin du geste. Les boutons − et + disparaissent.
- **Homelab** : noms de machines nettoyés, « refusé ×8 » devient « 8 blocages ».
- **Diagnostic de la carte Explorer** : deux lignes de plus, « WebGL 2 : oui/non » et le moteur de rendu, pour savoir si l'écran du mur peut dessiner les monuments 3D de Mapbox.
- **Accueil et notifications** : « Tout éteindre » et les raccourcis du bas respirent ; « Toucher encore pour tout effacer » est centré dans son bouton.
- **Maison** : plus de rubrique « Ailleurs / Autre ». Seuls les appareils de la maison apparaissent (lumières, prises, ventilateurs, volets, climat, médias, serrures, aspirateurs, humidificateurs), rangés par pièce, et ce qui n'a pas de pièce va dans des groupes clairs (Prises, Médias, Climat, Volets…). Les capteurs, les entités de diagnostic ou de configuration et les boutons techniques n'y sont plus. Les **scènes** de Home Assistant sont en tête de la section Lumières (un toucher les active) et les **ambiances** (scripts et boutons, comme un « mode cinéma ») ont leur section « Ambiances ».
- **Explorer, « Au téléphone »** : le mur n'ayant souvent pas de personne à lui, l'envoi ne trouvait aucun téléphone et rien ne partait ; il passe maintenant par le propriétaire d'Igor.

## 0.90.0 — Le mur complet : la page d'administration d'Igor, au doigt

- **Clé dans son réceptacle, le mur a tout ce qu'a votre téléphone** : Santé, Sport, Météo détaillée, Agenda, Notes, Fils, Mémoire, Rappels, Coûts et Réglages d'Igor (les secrets restent en écriture seule, comme sur le site). Clé retirée, rien de tout cela ne s'ouvre. Les gestes lourds demandent toujours un second toucher. Limite assumée : clé en place, quelqu'un devant le mur voit ce que vous voyez.
- **Les Fils au mur, à la voix aussi** : dans l'onglet Fils, vous continuez les conversations commencées au téléphone ou sur le site, en dictant (le micro est celui du mur) et avec les boutons ⚡ des pièces d'Igor. Réglages, Mémoire, Coûts et Fils ne s'ouvrent plus qu'au mur de la personne qui est propriétaire d'Igor ; l'appairage de Home Assistant et le redémarrage du cœur ne se font plus depuis le mur.
- **Le mur prend l'allure du croquis 134** : fond bleu nuit en dégradé, cartes sombres, en-têtes de sections en petites capitales, pictogrammes pleins dans la grille « Tout », passages avec la pastille carrée de la ligne et les minutes à droite. **La barre du bas** : Accueil, Maison, Tout, Son et ⏻ à gauche, « Demander à Igor » (rouge, avec l'œil) tout à droite. **Le compteur du jour quitte la barre** : il est désormais écrit en une phrase dans Réglages › Le mur (« Demandes à l'IA aujourd'hui : 7 sur 200 autorisées, coût estimé ≈ 1,4 centime »), et la case qui le montrait sur le mur disparaît. **En haut de l'accueil**, « IGOR · Vous êtes là » ; les raccourcis de l'accueil ont leurs pictogrammes ; un point vert sur « Son » dit que quelque chose joue.
- **« Tout »** : un nouveau bouton de la barre ouvre l'écran des 15 onglets du téléphone avec leurs pictogrammes (Maison, Homelab, Explorer, Musique, Météo, Agenda, Notes, Rappels, Fils, Mémoire, Santé, Sport, Coûts, Réglages, Pages). Chacun s'ouvre en grande fenêtre, avec le clavier du mur. La barre ne déborde plus.
- **Un pictogramme pour chaque temps** sur la météo de l'accueil, ses heures et la météo détaillée : soleil, lune la nuit, éclaircies, nuages, brouillard, bruine, pluie, averses, orage, neige, grêle, vent, phénomène exceptionnel (les conditions de Home Assistant comme les codes du service météo).
- **La météo détaillée**, reprise de l'application : pluie dans les deux heures, les 12 prochaines heures, les jours, l'air, les pollens, la vigilance, les UV et le vent. Toucher la météo de l'accueil l'ouvre.
- **La Maison refaite** : les pièces en pilules en haut (la première s'ouvre d'office, plus d'écran à trois grandes cartes), le résumé de la pièce, puis ses appareils en tuiles avec leur état (« allumé · 60 % »), en couleur quand ils sont allumés ou ouverts. Toucher une lumière ou une prise l'allume ou l'éteint ; toucher un volet, une serrure ou une télé montre ses boutons.
- **La Maison avec toutes les options** : un appui long sur un appareil (ou son bouton « Réglages › » / « Source › ») ouvre sa feuille : intensité, blanc chaud ou froid, couleurs, effets, vitesse du ventilateur, position des volets, volume et source, aspirateur, consigne du thermostat. **Les boutons suivent ce que sait l'appareil** : une console sans contrôle n'affiche que ce qui joue, un vidéoprojecteur qui ne sait que changer de source n'a que « Éteindre » et « Source ».
- **Le Homelab complet** : Machines, Réseau, DNS, Monde et Bavards, avec les mêmes cartes que le site (fini « Aucun conteneur trouvé »). Le schéma réseau en plein écran l'est vraiment, avec les liaisons, les VLAN, la recherche et la fiche.
- **L'Explorer du mur** :
  - les arrêts sont de simples repères, sans grosses bulles ;
  - la carte descend jusqu'à la barre ;
  - « Itinéraire » calcule les quatre modes (voiture avec le trafic, transports, à pied, vélo) et montre le tracé du mode touché ;
  - la fiche d'un lieu a l'avis d'Igor, et celle d'une station les prix des carburants ;
  - « Au téléphone » envoie le trajet à votre téléphone, qui ouvre Explorer sur ce lieu avec le mode choisi, prêt à partir (plus de lien OpenStreetMap).
  - un appui long n'importe où sur la carte, comme dans l'application, ouvre la petite fiche de ce point : son adresse quand igor-geo sait la trouver (clé TomTom), sinon ses coordonnées, avec « Itinéraire jusqu'ici » (les quatre modes) et « Envoyer au téléphone ». Glisser, pincer et toucher un repère marchent comme avant.
- **Les prochains passages** : les pastilles prennent la couleur officielle de chaque ligne et la couleur de son texte, telles que les donne le service des transports ; sans couleur, celle du mode (métro, RER, tram, bus, train), et le texte passe en blanc ou en noir s'il ne se lirait pas. Toucher une ligne ouvre la fiche de l'arrêt avec cette ligne et ses départs ; une alerte se touche pour se lire en entier, accents compris. Quand les passages ne répondent pas, l'accueil passe par le même chemin que la fiche d'arrêt.
- **De vrais tableaux** : les réponses d'Igor au mur affichent les tableaux, le gras et les listes, au lieu de caractères bruts.
- **« La maison en chiffres »** sur l'accueil, sous la météo : la consommation électrique du moment (le capteur de puissance du compteur) et sa courbe sur 24 h, l'énergie et le coût d'aujourd'hui, de la semaine et du mois quand Home Assistant les donne, et la température et l'humidité de chaque pièce qui en a un capteur (aucun aujourd'hui : la ligne apparaîtra seule quand vous en ajouterez). Un toucher agrandit la courbe.
- **La phrase d'Igor** en haut de l'accueil (celle du widget du téléphone), renouvelée toutes les 10 minutes. La toucher ouvre la conversation sur elle.
- **Tout ce qui a un sens se touche** : l'heure et la date ouvrent l'agenda, la carte de ce qui joue ouvre la Musique, une carte « En ce moment » ouvre ce qui la concerne.
- **Plus de rangées coupées au bord de l'écran** : les boutons et les pastilles passent à la ligne (raccourcis de l'accueil, bibliothèque de la musique, modes d'Explorer, filtres des pages).
- **Une page web qui ne se lit pas ici** (Google, une application) s'ouvre d'elle-même dans le navigateur de l'ordinateur du mur.
- **Le bouton ⏻ dit quand l'écran ne répond pas** (« L'écran n'a pas répondu »), au lieu de se taire.
- **Commander le mur depuis votre téléphone, un fil ou la voix** : « ouvre une calculatrice sur le mur », « affiche la météo sur le mur », « éteins l'écran du mur ». Seulement pour vous, et seulement si vous êtes à la maison **et** que la clé du mur est dans son réceptacle ; sinon Igor vous dit pourquoi. Les phrases simples marchent sans l'IA. Au téléphone, Igor connaît aussi ce que vous venez de lui dire à voix haute à la maison.
- **Les notifications sur le mur** : une cloche dans la barre, avec le nombre de non lues ; elle se balance doucement quand une nouvelle arrive. Son panneau range celles de la maison (Home Assistant), d'Igor et des autres, avec le gras et les listes ; chacune s'efface, ou toutes en deux touchers. Un rappel n'apparaît qu'une fois, même quand il arrive aussi par Home Assistant. Clé retirée, rien ne s'affiche. Les adresses internes et les longues suites de caractères sont masquées.
- **Une calculatrice** sur le mur.
- **La musique « pas réglée »** : Igor trouve seul Music Assistant dans Home Assistant ; le réglage « Musique : identifiant de Music Assistant » ne sert plus qu'à en choisir un autre.
- **« Vous jouez à … »** : pour une console ou un jeu, la phrase d'Igor (et celle du widget) ne dit plus « Vous lisez ».
- **Le mur se relance tout seul s'il reste bloqué sur Reconnexion** : quand la page du mur ne parle plus au site depuis plus d'une minute (l'écran « Reconnexion… » qui ne bougeait plus, et qu'il fallait débloquer par Alt+F4), l'agent du mur ferme le navigateur et le kiosque le rouvre avec un lien neuf. Une relance au plus toutes les 2 minutes, puis 5, puis toutes les 10 minutes si cela ne suffit pas ; chaque relance est notée avec sa cause dans le journal de l'agent. Si c'est le site qui ne répond pas, rien ne change : le kiosque montre déjà sa page « Reconnexion… » et réessaie seul.
- **À faire après la mise à jour** :
  - relancer `maj-tout.sh` : la porte du mur doit laisser passer les pages des onglets (`/site/app/mur/onglets/…`) ;
  - régler « Mur : présence du propriétaire » (`mur_presence`) dans les Réglages d'Igor (votre `person.` par exemple). Sans lui, seule la présence vérifiée de la maison compte, qui repose souvent sur la même clé ;
  - installer la nouvelle application du téléphone pour recevoir les trajets « Au téléphone ».
  - mettre à jour l'agent du mur sur l'ordinateur du mur (son paquet `igor_mur`) et redémarrer ses deux services (l'agent et le service d'écran) : sans cela, pas de relance automatique.
- **Limites connues** : dans Fils au mur, la dictée et les boutons des pièces d'un fil ne marchent pas (écrire et lire, oui). L'appairage de Home Assistant (Réglages, administrateur seulement) reste refusé au mur. Mémoire, Coûts et Réglages ne s'ouvrent que si le propriétaire du mur est le propriétaire d'Igor. L'accusé du bouton ⏻ dit que le mur a reçu l'ordre, pas que l'écran s'est vraiment éteint.
- *Essayé* : avec les essais du serveur (Home Assistant, Music Assistant, igor-geo, transports et Mistral simulés, près de 4 000 essais), d'igor-geo et de l'agent du mur, et des cartes sur le banc d'essai (captures 1080 × 1920 : « Tout », onglets, météo, feuilles d'options, Homelab, Explorer, tableaux, accueil, calculatrice). *Pas encore essayé* : sur le vrai mur (toucher, appui long, zoom des pages, clavier), contre le vrai Home Assistant, le vrai Music Assistant, le vrai igor-geo et les vrais transporteurs, l'extinction réelle de l'écran, l'arrivée d'un trajet sur le vrai téléphone, et le choix de l'outil par le vrai modèle en ligne.
- **Plus d'écran Nuit, plus d'horaire** : le mur ne passe plus à l'écran Nuit de 22 h à 6 h. Seule la règle « maison éteinte » (toutes les lumières et le vidéoprojecteur éteints, les volets fermés, 2 minutes) éteint l'écran. Un toucher rallume le mur normal ; il ne se rééteint qu'après 2 minutes sans toucher, si la maison est toujours éteinte.
- **Les stations des trajets en transports** : sur la carte du mur, un point à chaque station du parcours avec son nom ; dans le détail, chaque tronçon dit la ligne, la direction, « de … à … » et le nombre d'arrêts, et se déplie au toucher pour lister toutes les stations intermédiaires avec leur heure ; une correspondance est signalée avec son attente. Seules les stations données par le service sont montrées.
- **Clavier du mur plus juste** : quand le doigt tombe entre deux touches, la lettre la plus probable après le début du mot est choisie ; à l'espace ou à la ponctuation, un mot mal tapé est corrigé par le plus proche dans une liste de mots français (jamais un mot connu, un nombre ni un mot en majuscules ; un retour arrière juste après annule la correction) ; trois suggestions au-dessus du clavier, la correction d'abord. La liste de mots est servie à part par le serveur et gardée en cache.
- **Une petite vignette pour un lieu** : toucher un lieu, ou un appui long sur la carte, ouvre une petite vignette (nom, catégorie, distance, avis d'Igor, prix d'une station, Itinéraire, Au téléphone, Wikipédia, Site web, Plus) au lieu de la grande fiche, qui s'ouvre avec « Plus ». Le carré jaune devant le nom est remplacé par le pictogramme du lieu. « Wikipédia » ouvre l'article dans une fenêtre du mur ; « Site web » l'ouvre sur l'ordinateur du mur.
- **Filtre des lieux sur l'Explorer** : un bouton « Lieux » (tout masquer, tout afficher, puis chaque famille comme sur la carte du téléphone), choix gardé sur le mur. Les résultats de recherche sont de petites épingles sans chiffre, avec le pictogramme de la catégorie.
- **La carte garde son inclinaison** : un geste à deux doigts ne remet plus la carte à plat d'elle-même ni ne la déplace de façon bizarre ; l'inclinaison choisie reste jusqu'au bouton 2D/3D.
- **Retour automatique à l'accueil après 5 minutes sans toucher** (au lieu de 2), écrans, onglets et fenêtres rangés comme avec « Accueil » ; pas pendant une réponse attendue, un minuteur ni une saisie au clavier.

## 0.89.0 — Le mur autonome : Igor vous montre, vous répond à voix haute, et le mur se range au doigt

- **« En ce moment », en haut de l'accueil** : jusqu'à trois choses qui comptent maintenant (on sonne, une alerte, une machine qui vient de finir, ce qui joue, un minuteur), chacune avec ses boutons, et « et N autres » pour voir le reste. Une sonnette ignorée ne cache pas la suivante.
- **Igor propose** : au plus une idée à la fois (l'heure de partir, une porte restée ouverte, le chauffage, une machine du home lab, un appareil muet depuis 30 min), avec « Oui », « Non », « Plus tard ». « Oui » agit tout de suite, sans passer par l'IA ; une action lourde demande toujours un toucher de confirmation. Deux « Non » en 7 jours font taire un sujet (sauf la sécurité) ; dans « Réglages d'Igor › Le mur », vous coupez un sujet, le réactivez, et choisissez d'afficher le compteur du jour. Rien la nuit.
- **Des fenêtres au doigt** : ce qu'Igor montre arrive dans des fenêtres que vous prenez, agrandissez, rapetissez, posez dans un coin ou sur un bord (elles s'aimantent), ou jetez à la corbeille. Une fenêtre jetée reste 24 h dans les Récents ; les Récents gardent 30 jours.
- **La réponse dite, l'image seule** : quand vous parlez à Igor devant le mur, il répond sur les enceintes et le mur ne recopie pas la phrase ; il montre seulement l'image utile, par exemple une petite fenêtre Explorer avec la carte en haut et le détail en bas.
- **Les trajets** : « comment aller à la gare de l'Est », « itinéraire de chez moi jusqu'à… » (écrit ou dit, même avec le modèle local) ouvrent le trajet en transports : la marche en pointillés, chaque ligne de sa couleur, les minutes, « Ouvrir l'Explorer » et « Envoyer au téléphone ». Sans transports disponibles, Igor propose la marche (moins de 2 km) ou la voiture, et le dit.
- **Les passages réglés en le demandant** : « mets-moi tous les prochains arrêts de la ligne J » choisit l'arrêt proche qui dessert la J, le garde pour le mur, et Igor vous le dit. Le mur montre « Réglé · Annuler ». La carte des passages ne dit plus « aucun arrêt près de la maison » : sans départ, elle cite la ligne réglée.
- **La conversation plein écran** : « Demander à Igor » ouvre la conversation sur tout le mur, et vous voyez la réponse se construire ; la croix (ou 2 minutes sans geste) la replie.
- **Une barre plus simple** : Accueil, Maison, éteindre l'écran, Demander à Igor. La rangée « ‹ Maison · Récents · Explorer › » et la bascule Maison/Travail quittent l'accueil (le glisser reste ; le Bureau s'ouvre en le demandant à Igor).
- **La Maison simplifiée**, et dans **Réseau et home lab** : une phrase de résumé, des tuiles par machine, et trois demandes prêtes (« Les machines », « Le schéma réseau », « Ce qui consomme »). Igor sait dessiner le **schéma du réseau par VLAN**, une **mosaïque** de machines, une **chronologie** (ce qui s'est passé sur un appareil) et une **fiche** d'appareil avec ses actions (jamais d'adresse IP ni MAC à l'écran).
- Une alerte de fumée, de gaz ou d'eau mise à "Plus tard" revient après 10 minutes ; les propositions de sécurité ne se taisent pas d'elles-mêmes.
- **Cette version demande `maj-tout.sh`** : il pose sur le serveur d'Igor deux nouveaux fichiers de l'atelier, le réseau par VLAN et les moments (sonnettes, alertes, machines dont la fin compte).
- **Limites connues** : une phrase venue de Home Assistant ne dit pas quel appareil a parlé : l'assistant d'un téléphone, ou le micro sans mot d'activation, peut donc régler les passages du mur (il faut une vraie demande, comme « mets-moi la ligne J »). Les réglages et les « Non » sont communs à tous les murs (la maison n'en a qu'un). Une ligne n'est trouvée que si elle a un départ dans les 2 prochaines heures. Un toucher sur la pastille d'un trajet venu d'une fenêtre le recalcule en transports depuis la maison.
- *Essayé* : avec les essais du serveur (Home Assistant, igor-geo, transports et Mistral simulés, 3800 essais) et des cartes sur le banc d'essai (captures 1080 × 1920 : accueil, fenêtres, conversation, réponse dite, Maison, mosaïque et fiche). *Pas encore essayé* : sur le vrai mur (toucher, pincement, aimantation, lisibilité), contre le vrai igor-geo et les vrais transports, le tracé du trajet sur un vrai fond de carte dans la fenêtre, et les vraies sonnettes de la maison (la liste est encore vide).

## 0.88.1 — Le mur réparé après le premier essai, et l'écran qui s'éteint d'un geste

- **Les boutons du mur marchent et disent ce qu'ils font** : plus de bouton blanc sans texte ; « Accueil » ramène à l'accueil depuis n'importe quel écran ; une carte sans rien à montrer n'apparaît plus.
- **« Demander à Igor » répond** : la question part, Igor répond, et en cas de panne le mur dit pourquoi (Igor injoignable, trop long, refusé) avec « Réessayer », au lieu de ne rien faire.
- **L'Explorer du mur réparé** : la carte part toujours de la maison (le VPN ne la déplace plus), le fond de carte se change, les boutons ne se chevauchent plus, la recherche reste sous la barre de l'Explorer, et la croix d'une fiche ne fait plus disparaître le trajet.
- **La musique se cherche à la main** : un écran Musique (recherche, bibliothèque, enceintes) en plus de la voix ; le mini-lecteur du bouton Son marche.
- **Maison › Réseau et home lab allégé** : une tuile par machine, au lieu d'une longue liste d'entités.
- **Les passages** : quand aucun arrêt n'est épinglé, le mur cherche l'arrêt le plus proche autrement avant de dire qu'il n'en trouve pas (le réglage « la ligne J » en le demandant arrive avec la prochaine version).
- **Éteindre l'écran d'un geste** : un bouton rond dans la barre du mur, et un petit bouton en bas à droite de la tablette. Un toucher le rallume.
- **Quand la maison est éteinte** (lumières, vidéoprojecteur, volets fermés), un toucher rallume l'écran du mur ou de la tablette **30 secondes**, puis il se rendort seul.
- **Cette version demande la mise à jour du mur** (le service de l'écran, sur la machine du mur) et la nouvelle application de la tablette, en plus du déploiement habituel.
- *Essayé* : avec les essais du serveur, du service de l'écran (GNOME simulé), de l'application et des cartes sur le banc d'essai (captures 1080 × 1920). *Pas encore essayé* : sur le vrai mur et la vraie tablette (le toucher qui rallume, la mise en veille de GNOME), avec le vrai Music Assistant.

## 0.88.0 — Le mur complet, la musique dans Igor, et des réponses qui composent partout

- **Le mur a de vrais écrans** (croquis 126) : l'accueil au milieu (l'heure, la météo de la maison heure par heure, les prochains passages de l'arrêt le plus proche, l'agenda du jour, une pièce épinglée ; en bas « Tout éteindre », le minuteur, un rappel). Glissez : vers la gauche l'**Explorer**, vers la droite **Maison**, vers le haut les **Récents**. Une rangée « ‹ Maison · ●●● · Récents · Explorer › » reste toujours au doigt, « Accueil » ramène toujours au milieu, et le mur y revient seul après 2 minutes.
- **Maison** : toutes vos commandes, par pièce ou par type (lumières, volets, télé et son), et un onglet **Réseau et home lab**. **Clé présente, le mur peut tout** (pare-feu, réseau, home lab, alarme et serrures compris) ; clé retirée, il est verrouillé. Le serveur revérifie la clé à chaque toucher, et les actions lourdes (redémarrer une machine, couper une interface, alarme, serrures, portail, garage) demandent un toucher de confirmation.
- **L'Explorer sur le mur** (croquis 127) : la carte de la maison au doigt, sans GPS ; la recherche en bas, les fiches d'arrêt avec les prochains passages, les fiches de lieu (horaires, temps depuis la maison), l'itinéraire en transports et « Envoyer au téléphone » pour se faire guider.
- **Igor compose avec des boutons** (croquis 128) : la météo est **toujours celle de la maison** par défaut (fini « le Pressoir »), une météo indisponible le dit et propose « Réessayer », et « la carte » ouvre la vraie carte au lieu d'un dessin. Quand il hésite, Igor demande « Laquelle ? » avec de grands boutons ; après sa réponse, 2 à 4 boutons de suite au-dessus de la barre ; « éteins tout le salon » montre ce qui a été fait appareil par appareil, avec « Réessayer » et « Tout rallumer ».
- **Un nouveau clavier** (croquis 129) : flottant, à déplacer par sa poignée, à agrandir par son coin, trois mots proposés (ceux de la maison d'abord), vos phrases fréquentes quand le champ est vide, les accents par appui long. Deux touchers sur la poignée le remettent en bas.
- **Le mur, outil de travail** (croquis 131) : la bascule Maison/Travail de l'accueil ouvre le **Bureau** (prochaine réunion, agenda du jour, liste « Travail », séance de concentration à fin muette, notes de réunion, ce qui vient de l'ordinateur). « Igor, je travaille » / « j'ai fini » à la voix. Ne pas déranger garde les annonces pour la pause ; l'alarme, la fumée, les fuites d'eau et la sonnette passent toujours. Une page **Pont** sur le site pour échanger textes et fichiers entre l'ordinateur et le mur.
- **Les pages sur le mur** (croquis 130) : une adresse ou « cherche-moi… », lue en mode lecture par le site avec son bandeau en bas (Lire, Résumer, Au téléphone, Sur l'ordinateur) ; vos pages d'administration s'ouvrent dans le vrai navigateur du mur.
- **La musique dans Igor** (croquis 132) : Music Assistant joue (avec votre Deezer), Igor est la seule interface. « Mets du jazz », « mets mon Flow », « pause », « suivant », « c'est quoi ce morceau ? », « bonne nuit » (fondu puis arrêt). Une pièce Musique (grande pochette quand elle est seule), la bibliothèque, la recherche, les enceintes, un mini-lecteur dans le bouton Son du mur. La musique baisse quand vous parlez à Igor et quand il répond. Un morceau reconnu se joue à la maison, s'ajoute aux favoris ou à la file. L'historique d'écoute reste sur le serveur d'Igor.
- **Des réponses qui composent partout** : le site (fils de discussion), le mur, et bientôt le téléphone et la tablette affichent les mêmes « pièces » sous les réponses d'Igor, à l'écrit comme à la voix : météo, graphiques, questionnaires à boutons, formulaires, appareils, musique, agenda, listes. Mistral choisit quoi montrer ; le serveur remplit les valeurs et revérifie chaque bouton.
- **Cette version demande `maj-site.sh`** (le nouveau rôle du mur : clé présente = tout) puis le déploiement habituel.
- *Essayé* : avec les essais du serveur (Home Assistant, Music Assistant, igor-geo et Mistral simulés) et des cartes sur le banc d'essai (captures 1080 × 1920). *Pas encore essayé* : sur le vrai mur (le fond de carte, le pincement, le vrai navigateur, la lisibilité), avec le vrai Music Assistant et Deezer, la vraie recherche web de Mistral, et la baisse de la musique pendant la voix.

## 0.87.0 — Le son de la maison réglable depuis Igor, partout ; la tablette verrouillée sans la clé

- **Le volume de toute la maison** (les enceintes, ou le casque Bluetooth quand il est branché) se règle maintenant depuis Igor : sur le site, sur le mur et en parlant à Igor ; l'application (téléphone, tablette) s'en sert avec sa prochaine version. Avant, seul le volume de la télé suivait Home Assistant ; le volume général ne se réglait que sur la machine du son.
  - **La carte « Son du salon » du site** montre le volume de la maison, un bouton Muet, le volume de la télé quand elle est allumée, et le Bluetooth (allumer, appairer, déconnecter). Si le site ne propose pas encore le son à votre rôle, elle garde l'ancien fonctionnement par Home Assistant.
  - **Le mur** a un bouton « Son » dans sa barre du bas, toujours au doigt : le volume de la maison avec − et +, Muet, et la télé. Il disparaît quand le mur est verrouillé.
  - **À la voix et par écrit** : « Igor, baisse le son », « mets la télé à 20 », « coupe le son » : Igor règle et vous répond en une phrase courte (« Son de la maison à 30 %. Télé à 20 %. »). Seulement pour qui a le droit `son` (le propriétaire et la voix de la maison l'ont toujours), jamais depuis une tâche planifiée.
  - **Qui peut** : un rôle doit avoir le nouveau droit `son` (le propriétaire d'Igor l'a toujours sur le site) ; un rôle « verrouillé » (celui d'un appareil sans sa clé) ne peut pas l'avoir. 60 réglages par minute au plus par appareil ou par personne.
- **Réglages d'Igor** : une nouvelle famille « Son de la maison », avec l'adresse de la machine du son (seulement une adresse du réseau local : `http://` vers une adresse privée, `https://` vers une adresse privée ou un nom local comme `son.lan` ; le jeton ne peut donc jamais partir vers un serveur public) et son jeton, posés par le déploiement. Le jeton ne quitte jamais le serveur.
- **La tablette verrouillée quand la clé est retirée** : le site dit maintenant à l'application si le rôle de l'appareil vient de la clé retirée, et quel était son rôle d'appairage. L'application de la tablette pourra ainsi afficher « Maison verrouillée · remettez la clé » au lieu de ses tuiles.
- **Cette version demande `maj-tout.sh`** : elle a besoin du jeton posé sur la machine du son et dans les secrets d'Igor. L'écran « Mises à jour » de l'application dit « intervention » tant que le service de mise à jour de la machine n'a pas été remis à niveau.
- *Essayé* : avec les essais du serveur (machine du son simulée), de la carte du son et de la toile du mur sur le banc d'essai. *Pas encore essayé* contre la vraie machine du son (son API est faite à part), ni sur le vrai mur, la vraie tablette ou le téléphone. Quand la voix de la maison passe par le modèle local, ce réglage ne lui est pas encore proposé (il l'est au modèle en ligne : fils, téléphone, Assist sans modèle local).

## 0.86.0 — Le mur vivant : la toile d'Igor, sans mot de passe

- **Le mur s'appaire comme un téléphone** : un code depuis la page Appareils, rôle `mur`, et c'est tout. Plus de compte ni de mot de passe du portail sur le mur. Le petit programme du mur (`ear/igor_mur`) garde sa clé, demande au site un lien d'ouverture valable une minute, et le navigateur du mur ouvre une session de 15 minutes, renouvelée seule.
- **La toile (croquis 89)** : le mur n'est plus une page fixe. Quand vous parlez à Igor par la voix de la maison, ou quand vous touchez « Demander » sur le mur, Igor compose à l'écran les morceaux utiles : la carte d'une pièce, une caméra, une courbe, un chiffre, une phrase. Trois morceaux au plus ; ils s'effacent seuls, et le tableau habituel revient.
  - Les demandes simples (« montre-moi le salon », « la caméra du portail ») sont reconnues sans appeler l'IA.
  - Les autres passent par Mistral, plafonnées à 200 compositions par jour.
- **Pensé pour le doigt, en portrait** : un bouton « Accueil » toujours visible, une croix sur chaque morceau, un glissé vers le bas pour fermer, des cibles d'au moins 64 px. Un clavier AZERTY d'Igor s'ouvre dans la page, puisque le mur n'en a pas.
- **La clé d'Igor** : sans `binary_sensor.igor_cle` exactement à `on`, le mur se verrouille. Il garde son tableau, mais rien de privé, aucune commande et aucune demande à Igor. Une clé absente, inconnue, ou Home Assistant injoignable : verrouillé aussi.
- **« Maison éteinte »** : quand tout est éteint et fermé depuis 2 minutes, l'écran du mur et celui de la tablette s'éteignent. La première lumière qui s'allume les rallume. Pas d'horaire fixe : c'est votre maison qui décide. Les entités sont dans `maison-eteinte.json`, à côté des données du site.
- **Sécurité** : le mur ne peut pas parler à Igor autrement que par sa toile. Ni conversation libre, ni notes, agenda, santé, réglages ou éditeur.
- *Essayé* : avec les essais du serveur, du programme du mur (site simulé) et des cartes sur le banc d'essai. *Pas encore essayé* sur le vrai mur, ni avec GNOME et sa mise en veille, ni avec les vraies entités de la maison.

## 0.85.1 — Les flèches de guidage du site, les mêmes que dans l'application

- **Le péage** : une simple flèche tout droit avec une pastille « € » au coin, la même que celle du numéro de rond-point. La barre rouge et blanche disparaît.
- **Les ronds-points** : l'anneau est plus petit et poussé à l'opposé de la sortie, les autres branches sont de petits traits gris, et la flèche de sortie est entière, de la même taille que celle des virages. Le numéro de la sortie se met au coin libre (en haut à gauche quand on sort à droite).
- **Une sortie presque en face de l'entrée** (ou un demi-tour) s'en écarte, pour que la tête de la flèche ne recouvre plus l'entrée.
- **La sortie et l'insertion** : la version simple, deux bords gris fins, sans pointillé.
- Ce sont les dessins de l'application Android (croquis 125) : le site, le téléphone et l'autoradio montrent les mêmes flèches.
- *Essayé avec les essais des flèches et une capture du catalogue dans un vrai navigateur* ; *pas encore regardé sur la vraie carte en navigation*.
- **Corrections après relecture** (sans changement de version) :
  - **Recherche d'un genre de lieu dans la zone** (0.84.0) : quand une grande ville en compte trop d'un coup (plus de 2 000 restaurants, par exemple), la recherche se resserre d'elle-même sur le centre de l'écran. Vous avez alors vraiment les plus proches, et pas 60 lieux pris au hasard dans la zone. Si le temps manque pour se resserrer, la réponse le dit, pour que l'application vous propose de zoomer.
  - **Une zone démesurée**, par exemple une bande qui fait le tour du monde, est elle aussi ramenée autour du centre.
  - **Une requête moins exigeante** pour les serveurs OpenStreetMap, qui ne risque plus d'échouer faute de mémoire en ville.
  - **Les transports en commun** : une option mal décrite par HERE est écartée seule, au lieu de faire échouer toute la recherche. Même chose pour un lieu mal décrit par TomTom.
  - *Essayé avec des réponses simulées* ; *pas encore contre le vrai Overpass*.

## 0.85.0 — Les trajets en transports en commun ligne par ligne, pour Igor Explorer

- **Chaque étape du trajet a désormais son propre tracé** : igor-geo ne colle plus tout le trajet en un seul trait. L'application Igor Explorer pourra dessiner chaque ligne à part, **dans sa couleur officielle** (métro 7 rose, RER A rouge, RER E violet…), et la marche à part (en pointillés, par exemple).
- **Les stations traversées sont connues** : pour chaque ligne, le nom et la position de chaque arrêt intermédiaire, avec son heure de passage quand HERE la donne. C'est ce qu'il faut pour afficher les stations sur la carte et pour annoncer en route « descendez à Gare de l'Est dans 2 arrêts ».
- **Où monter et où descendre** : la station de départ et d'arrivée de chaque ligne, avec le quai ou la voie quand HERE les connaît, la direction, le nom court de la ligne (« 7 », « A »), le retard annoncé s'il y en a un.
- **La couleur de la ligne** : celle que donne HERE ; sinon, en Île-de-France, la couleur officielle d'Île-de-France Mobilités (la même table que le calque des lignes) ; sinon une couleur neutre selon le genre (métro, tram, train, bus). Avec la couleur du texte qui se lit dessus.
- **Jusqu'à 5 itinéraires au choix**, chacun avec son heure de départ et d'arrivée, sa durée de porte à porte, son nombre de correspondances et ses minutes de marche. Toujours une seule requête HERE par recherche, comptée dans le plafond quotidien.
- **Le calque des lignes trouve plus de stations** : les lignes de métro ou de train qu'OpenStreetMap décrit seulement par leurs quais (sans « arrêt ») ont désormais leurs stations sur la carte. Les zones déjà gardées sont redemandées une fois, au fil de la navigation.
- **Rien ne change pour ce qui marche déjà** : la carte du site et l'application actuelle lisent les mêmes champs qu'avant ; les nouveaux s'ajoutent à côté. L'application doit encore apprendre à les dessiner.
- *Essayé avec une réponse HERE simulée* (marche, métro 7, correspondance, RER E, marche, et un bus) ; *pas encore contre le vrai service HERE* (les noms exacts de ses lignes et de ses quais sont à vérifier) *ni dans l'application*.

## 0.84.0 — Igor Explorer trouve toutes les pharmacies (ou les boulangeries…) de la zone que vous regardez

- **Une nouvelle recherche « genre de lieu dans la zone »** pour l'application Igor Explorer : quand vous cherchez « pharmacie », igor-geo trouve toutes les pharmacies de la partie de la carte affichée à l'écran, n'importe où dans le monde, avec leur **nom complet** (plus de noms coupés à 18 caractères), et, quand OpenStreetMap les connaît, leurs **horaires, adresse, téléphone et site**. Les plus proches du centre de l'écran viennent d'abord, 60 par défaut et 200 au plus.
- **Sans clé** : les lieux viennent d'OpenStreetMap (Overpass, les mêmes serveurs que les sentiers). Si Overpass ne répond pas et que la clé TomTom est réglée, TomTom prend le relais pour les genres qu'il connaît ; la clé reste sur le serveur.
- **Une zone très large** (plus de 60 km de diagonale, quand la carte est très dézoomée) est ramenée à 60 km autour du centre de l'écran, et la réponse le dit, pour que l'application puisse vous proposer de zoomer.
- **Rapide quand on y revient** : une même zone est gardée 10 minutes ; une recherche ne dure jamais plus d'une vingtaine de secondes.
- **La bibliothèque de lieux dit quand elle est vide** : elle n'est plus fabriquée par défaut, et répondait « rien ici » au lieu de « je ne sais pas ». Elle le dit désormais (`library: "empty"`), pour que l'application passe tout de suite à la nouvelle recherche.
- *Essayé avec des réponses simulées* (Overpass et TomTom) ; *pas encore contre le vrai Overpass ni dans l'application*, qui doit apprendre à demander cette recherche.

## 0.83.0 — Retour à deux thèmes de carte : Lagune, Ardoise et la police de la carte sont retirés

- **Lagune et Ardoise disparaissent** du panneau de la carte du site, avec la rangée « Police de la carte » : le thème de la carte redevient Igor ou Mapbox. Si vous aviez choisi Lagune ou Ardoise, la carte repart sur le thème Mapbox.
- **Côté serveur**, igor-geo ne fabrique plus ces styles et ne garde plus leurs polices (environ 2 Mo de moins dans l'image).
- *Essayé sur le banc* (vrai moteur de carte) ; *pas encore sur la vraie maison*.

## 0.82.0 — Deux nouveaux thèmes de carte, Lagune et Ardoise, et la police de la carte au choix

- **Lagune** (thème lagon, jour et nuit) : des eaux turquoise, des terres claires le jour, une nuit violette. **Ardoise** : aux couleurs d'Igor, ardoise et bleu lagon, avec des axes ambrés et une nuit noire. Vous les choisissez dans le panneau de la carte du site, avec « Thème de la carte », à côté d'Igor et de Mapbox.
- **Dessinés par Igor** : les deux thèmes partent des données de Mapbox, mais c'est Igor qui dessine la carte, avec ses propres polices (les noms d'eau sont en italique avec empattements).
- **Une « Police de la carte » au choix**, sous le thème : Oswald (par défaut) ou Barlow Condensed.
- **L'éclairage, pour ces thèmes** : Auto, Jour ou Nuit. Si vous aviez gardé l'aube ou le crépuscule avec le thème Mapbox, Jour et Nuit les remplacent d'un toucher.
- **Si le style ne se charge pas** (site d'Igor ou service de cartes injoignable, réponse refusée), la carte repart avec le thème Igor pour cette fois et vous dit pourquoi ; votre choix de thème n'est pas changé.
- **Pour l'instant sur la carte du site seulement** (pas dans la carte de Home Assistant). L'application Android les aura avec sa prochaine version.
- *Essayé sur le banc* (vrai moteur de carte, tuiles d'essai OpenStreetMap) ; *pas encore avec les vraies tuiles Mapbox ni sur l'autoradio*.

## 0.81.1 — Igor vous vouvoie partout ; la météo du widget dit « maintenant » et « à venir » séparément

- **Le vouvoiement, partout** : jusqu'ici, seul le fil de discussion avait la règle. L'assistant vocal du téléphone, l'autoradio, Assist (voix et texte), la voix d'Igor quand le modèle local a fait le travail, la phrase d'Igor sur la carte, la phrase d'un lieu, la phrase du widget, l'écran au repos et les alertes de la veille de la maison ont désormais tous la même règle : Igor vous vouvoie toujours, même si vous le tutoyez, et même si un souvenir ou un message plus ancien dit « tu ». (Le téléphone avait répondu « je n'ai pas accès à ta PlayStation ».)
- **La météo du widget, plus claire** : Igor ne mélange plus ce qu'il fait maintenant et ce qui arrive. Au lieu de « 5 °C sous un ciel clair avec 85 % de risque de pluie aujourd'hui », il dit par exemple « 5°, ciel clair ; pluie probable vers 3 h ». L'heure de la pluie est lue dans la prévision heure par heure (la première heure des 12 prochaines où la pluie est probable à 50 % ou plus), à l'heure de la maison ; le soir, sans pluie d'ici là, il annonce « pluie probable demain » si la journée de demain est pluvieuse. Rien n'est dit quand la pluie n'est pas probable, ni « pluie probable » quand il pleut déjà. La phrase toute faite (sans modèle) suit la même forme.
- *Essayé sur le banc* (consignes assemblées vérifiées, météo et modèle simulés, données inventées) ; *pas encore avec le vrai modèle ni sur la vraie maison* : le vouvoiement dépend du modèle qui suit la consigne.

## 0.81.0 — La clé Mistral des appareils, pour le mode dégradé ; le widget vivant regarde de lui-même

- **Une clé à saisir une seule fois** : dans « Réglages d'Igor », un nouveau secret « Mistral des appareils (mode dégradé) ». Le site la garde avec ses autres clés et la donne à votre téléphone et à votre autoradio, qui s'en serviront pour continuer à parler à Igor par Mistral quand le site est injoignable. Elle peut aussi être saisie depuis les réglages de l'application du téléphone, qui l'envoie au site. Comme les autres clés, elle n'est jamais réaffichée : la page dit seulement si elle est réglée. Elle prend effet tout de suite, sans redémarrage.
- **Jamais la tablette ni le mur** : seuls le téléphone d'Igor et l'autoradio la reçoivent. Changer ou effacer la clé sur le site la change ou l'efface sur ces appareils : ceux qui sont connectés sont prévenus aussitôt, les autres à leur prochaine connexion.
- **Laissée vide, rien n'est donné.** La clé Mistral principale du site ne part vers un appareil que si vous activez le nouvel interrupteur « Donner aussi la clé Mistral du site aux appareils » (famille « Mode dégradé des appareils », éteint par défaut), et seulement quand la clé des appareils est vide. En cas de vol d'un appareil, il faudra alors révoquer la clé principale du site ; une clé dédiée aux appareils évite cela. Conseillé : une clé Mistral à part, avec un plafond de dépense, révocable sans toucher à celle du site.
- La clé doit faire de 16 à 128 caractères, sans espace. Le journal note qui l'a lue ou changée, jamais la clé.
- **Une clé changée sur le site n'est pas écrasée par un ancien envoi** : si le téléphone avait préparé un changement de clé hors ligne, et qu'entre-temps une autre clé a été posée depuis le site, le changement en attente est refusé au lieu de remplacer la clé plus récente ; le téléphone le sait et peut vous le dire.
- **L'historique reste complet** : quand le site était injoignable, ce que vous avez demandé au téléphone ou à l'autoradio (et ce que Mistral a répondu) est versé, au retour du site, dans la conversation de cet appareil, chaque échange à son heure et chaque réponse marquée « Mode dégradé » et précédée de « (Mode dégradé, sans la maison) », pour qu'Igor, en relisant la conversation, ne la prenne pas pour l'une de ses réponses. Rien de ces échanges ne va à la mémoire d'Igor, à Home Assistant ni aux données d'entraînement du modèle local, et le journal ne garde que leur nombre. Un échange envoyé deux fois n'est rangé qu'une fois ; un échange daté de plus de 30 jours, ou du futur, est ignoré. Seuls le téléphone d'Igor et l'autoradio peuvent verser les leurs, chacun dans sa propre conversation.
- *Essayé sur le banc* (faux appareils signés, clés et échanges inventés) ; *pas encore avec la vraie application*, qui ne lit pas encore cette clé : le mode dégradé lui-même arrive avec une prochaine application Android.

**Le widget vivant, deuxième version**

- **Igor regarde de lui-même, sans réglage** : le réglage « Widget d'Igor » disparaît (s'il était rempli, il est simplement oublié). Igor regarde tout ce que vous lui avez exposé dans Assist et dit ce qui compte : une émission ou une série en cours (avec son avancement), un détecteur de fumée, de fuite ou de gaz, une pile faible, une porte, une fenêtre ou un portail ouverts depuis longtemps, le lave-linge ou le lave-vaisselle qui vient de finir. Il ignore les entités orphelines (« restaurées » par Home Assistant), les lecteurs en veille ou indisponibles, et tout ce qui touche à la santé.
- **Igor apprend ce qui est normal chez vous** : pour chaque capteur chiffré (température, puissance, processeur…), il retient la valeur habituelle sur une semaine environ et ne signale rien pendant les 24 premières heures. Un écart nettement inhabituel est dit ; un écart très fort devient une alerte. Une machine (processeur, disque, serveur) au-dessus de 85 °C est une alerte d'emblée. Ce savoir reste sur la machine d'Igor, dans un petit fichier.
- **La phrase se renouvelle** : même quand rien ne change, Igor la redit autrement toutes les 20 minutes environ, de 7 h à 23 h, toujours dans la limite de 80 phrases par jour. La nuit, il ne la change que si la situation change.
- **En dessous de la phrase** : la météo de l'heure (température heure par heure, pluie, vent et vigilance) **là où se trouve votre téléphone** (une position arrondie à environ 1 km, seulement si vous l'autorisez dans l'application ; sinon celle de la maison), et jusqu'à quatre cases qui apparaissent et disparaissent : rendez-vous (l'heure seulement, jamais son titre ; pas de case si un widget Agenda est posé), média en cours, capteur qui sort de l'ordinaire (avec sa petite courbe), maison (« Tout fermé » ou les ouvertures), appareil terminé, piles, messages reçus, batterie du téléphone. Ce qui compte le plus prend deux cases.
- **Le résumé du téléphone** : l'application peut envoyer au site un simple résumé (batterie, en charge, casque, le nombre de messages et le prénom de l'expéditeur, jamais leur texte). Il ne sert qu'à ce téléphone, il est oublié au bout de 2 heures, il ne va jamais à Home Assistant, à un autre appareil ni à la mémoire d'Igor, et le modèle qui écrit la phrase n'en reçoit au plus que « 3 messages de Léa ».
- **Rien du téléphone d'un autre** : la batterie, le lecteur ou la distance au domicile d'un téléphone, d'une tablette ou d'une montre exposés dans Assist ne sont jamais regardés ; votre widget ne montre que la maison et ce que votre propre téléphone envoie. Une phrase qui parlait de vos messages disparaît avec le résumé, même la nuit.
- **Moins d'appels au modèle** : quand la musique change de morceau, Igor garde la phrase toute faite et ne réécrit la sienne qu'au plus toutes les 20 minutes.
- *Essayé sur le banc* (Home Assistant, service météo et modèle simulés, données inventées) ; *pas encore sur la vraie maison ni avec la vraie application*.
- **À installer avec** la prochaine application Android (le nouveau widget et l'envoi du résumé) ; une application d'avant continue d'afficher la phrase.

**La montre**

- **Les séances importées de Gadgetbridge ne sont plus refusées pour un seul point faux** : un point de mesure mal daté, une puissance ou une cadence impossibles, un tour de trop ou un tour mal formé sont simplement oubliés, et le reste de la séance est gardé. De même pour un jour : un point hors de sa journée ou une mesure impossible n'empêche plus de garder les autres. Seule une séance sans identifiant valable, sans début ou avec une durée absurde est encore refusée.
- *Essayé sur le banc* (séances fabriquées avec un point à −2 s et 1 002 tours) ; *pas encore avec un vrai fichier de Gadgetbridge*.

**Les musiques reconnues**

- **Chaque musique reconnue est gardée** : quand « C'est quoi cette chanson ? » trouve le morceau, depuis votre téléphone, votre autoradio ou la voix de la maison, Igor le range dans votre liste « Reconnues » : titre, artiste, album, durée, le lien Deezer quand il existe, l'heure, et l'endroit (téléphone, voiture ou maison). Seules les musiques trouvées ; jamais l'enregistrement, votre position ni ce que vous aviez dit. La voix de la maison répond comme avant, sans phrase en plus ; ce qu'elle reconnaît va dans la liste du propriétaire d'Igor.
- **Pas de doublon** : la même chanson redemandée dans les 10 minutes ne fait qu'une ligne, marquée « ×2 ».
- **Gardé 2 ans, 2 000 morceaux au plus** par personne (les plus anciens partent d'eux-mêmes). Vous pouvez en supprimer un ou tout effacer. Votre liste n'est qu'à vous : ni Home Assistant (sauf le morceau que vous demandez de jouer), ni le mur, ni la tablette, ni la mémoire d'Igor ne la voient, et le journal ne dit jamais un titre ni un artiste.
- **Igor s'en souvient pour vous** : dans vos conversations du site et depuis votre téléphone, demandez « c'était quoi la chanson de ce matin ? » ; il lit votre liste (aujourd'hui, hier, la semaine, le mois ou une recherche), sans rien y changer et sans en faire un souvenir ; dans la même réponse, il n'envoie plus rien et ne cherche plus sur le web, comme après la lecture d'une note. Pas à la voix de la maison ni dans une tâche planifiée. La liste se lit depuis le site, votre téléphone ou votre autoradio, jamais depuis un mur ou une tablette.
- **Rejouer un morceau reconnu sur une enceinte de la maison** : depuis votre téléphone ou votre autoradio, « Jouer sur l'Enceinte du salon » lance le morceau par Music Assistant, sur une enceinte que montrent les vues de l'appareil (jamais une autre, ni une entité protégée). C'est le site qui demande le morceau, d'après ce qu'il a rangé (artiste et titre) : seul ce que vous choisissez de jouer part alors vers Home Assistant ; le journal dit l'enceinte, jamais le titre.
- **L'autoradio** peut montrer « Enregistrée dans Reconnues » sous la réponse, et votre téléphone rafraîchit sa liste dès qu'un morceau y entre.
- *Essayé sur le banc* (faux appareils signés, réponses d'ACRCloud inventées) ; *pas encore avec le vrai service ni avec la vraie application* : l'onglet Musique et sa carte « Reconnues » arrivent avec une prochaine application Android. Pas de page du site pour l'instant.

## 0.80.0 — La météo complète (Maison, Ici, vos lieux) et le widget vivant d'Igor

- **La météo complète** : pour la maison, là où vous êtes (« Ici ») et des lieux que vous enregistrez vous-même (12 au plus, cherchés par leur nom). Maintenant, la pluie des deux prochaines heures par quart d'heure, 24 heures, 10 jours, la qualité de l'air, les pollens et la vigilance. Quand vous êtes tout près de la maison (environ 1 km, compté sur des positions arrondies), l'application le sait et n'affiche qu'une page. Vos lieux enregistrés sont à vous seul, partagés entre l'écran Météo et les widgets ; seule une position arrondie (à 1 km près) part vers le service météo, et le site ne la rend jamais.
- **La vigilance** : pour la maison, Igor la lit dans l'intégration Météo-France de Home Assistant, sans clé. Pour les autres lieux, il faut une clé de l'API publique de Météo-France, **facultative**, à saisir dans les réglages de la carte (« Météo-France ») ; sans elle, pas de vigilance hors de la maison.
- **Le widget vivant** : Igor dit en une phrase ce qui se passe (le serveur qui chauffe, une émission, une porte restée ouverte, la vigilance, votre prochain rendez-vous, sinon la météo du jour), et l'envoie à votre téléphone dès que ça change. La phrase est écrite par Igor seulement quand la situation en tête change (80 par jour au plus, puis une phrase toute faite) ; une situation reste affichée au moins 2 minutes. Le titre d'un rendez-vous n'est jamais envoyé au modèle, seulement son heure. Rien n'est gardé.
- **Nouveau réglage « Widget d'Igor »** (Réglages d'Igor) : une ligne par entité que le widget doit surveiller, avec une condition, une importance et un sujet facultatifs (le format et deux exemples sont dans l'aide du réglage). Seules les entités exposées à Assist sont lues, quand la liste d'exposition de Home Assistant est réglée. Les phrases toutes faites ne donnent jamais le titre d'un rendez-vous, seulement son heure. La veille de la maison, la vigilance, l'agenda et la météo du jour s'ajoutent d'eux-mêmes.
- *Essayé sur le banc* (service météo, Home Assistant et modèle simulés, données inventées) ; *pas encore contre le vrai service météo ni sur un vrai téléphone*.
- **À installer avec** la nouvelle version d'igor-geo (la météo complète et la recherche de lieux) et la prochaine application Android (l'écran Météo et les widgets).

## 0.79.1 — Carte Sport : deux fonds ; titres des notes et des fils choisis par Igor

- **La carte Sport n'a plus que deux fonds** : Mapbox et Satellite. Le fond Topo est retiré ; si vous l'aviez choisi, la carte s'ouvre sur le fond Mapbox.
- **Le titre des notes** (page Notes) : le titre devient facultatif. À la création, laissez-le vide : Igor en choisit un court si la note lui est ouverte (le modèle de la maison pour une note « seulement le modèle local »), sinon c'est sa première ligne ; plus de « Nouvelle note » écrit dans le texte. En modification, un champ « Titre » au-dessus du texte : rempli, c'est votre titre ; vidé, le titre redevient automatique. Une note fermée à Igor n'est jamais lue pour cela, et la fermer efface le titre qu'il avait choisi.
- **Le nom des fils, choisi par Igor** : sans nom donné, Igor nommait un fil sur son seul premier message (un « bonjour » donnait un mauvais nom, et un essai raté laissait les premiers mots pour toujours). Il réessaie maintenant au message suivant s'il n'a rien trouvé, et revoit une fois son nom au troisième message. Pour lui rendre la main sur un fil que vous aviez nommé, effacez le nom dans « Renommer » : il en choisit un tout de suite. Un nom que vous donnez n'est jamais remplacé.

## 0.79.0 — La montre complète : plus aucun fichier perdu, l'état de la montre, la forme et la VFC, la carte Sport et ses photos, « Rentrer »

- **Plus aucun fichier de la montre perdu** : chaque fichier que la montre donne et qu'Igor ne sait pas encore lire en entier (mesures de forme, VFC…) est gardé tel quel dans votre carnet, 2 ans, compressé. Le nombre de fichiers gardés s'affiche dans la page Santé.
- **La montre elle-même, dans la page Santé** : un bloc « Montre » avec la batterie (et « en charge »), la recharge solaire du jour (intensité moyenne et minutes de batterie gagnées), la dernière synchronisation et la version du micrologiciel.
- **Votre journée en plus complet** : distance, montée et descente, minutes d'intensité, température de la montre, et ce qui était déjà reçu sans être montré : la respiration et les calories du jour. Les morceaux d'une même journée, qui arrivent en plusieurs fichiers, se complètent sans rien perdre.
- **La forme, selon la montre** : VO2max, charge d'entraînement, temps de récupération, et la VFC de la nuit (moyenne et statut).
- **Chaque séance dit tout ce qu'elle a mesuré** (page Sport) : Training Effect aérobie et anaérobie, VO2max et récupération, puissance (moyenne, maximum et courbe), longueurs en piscine, étapes d'un multisport (natation, vélo, course…), recharge solaire pendant la séance, dénivelé négatif et température du capteur.
- **Igor le sait aussi, pour vous seul** : demandez-lui votre VO2max, votre VFC, votre distance du jour, la batterie de votre montre ou l'effet d'entraînement d'une séance, dans votre fil ou sur votre téléphone. Comme la santé, la batterie et le solaire de la montre ne vont jamais à Home Assistant, au mur, à la tablette, à l'autoradio ni à la mémoire d'Igor.
- Les envois d'une application d'avant restent acceptés comme avant.
- **La carte Sport** (page Sport) : relief en 3D, tracé coloré selon la mesure (allure, pouls, altitude, vitesse, puissance, pente ; par défaut selon le sport, votre choix retenu par sport), profil relié à la carte, bornes kilométriques, portions (chaque kilomètre, les montées), et « Tous mes passages » en carte de chaleur. Sans jeton Mapbox, le tracé reste lisible sur un fond uni.
- **Les photos de vos sorties** : celles que vous choisissez sur le téléphone sont placées sur la carte, à leur position ou à l'heure de la prise. Le site retire toute métadonnée des photos, en garde 50 par sortie, et les efface avec la sortie. On peut en retirer une. Comme la santé, elles ne vont nulle part ailleurs.
- **« Rentrer »** : demandez à Igor de rentrer, dans votre fil ou sur votre téléphone ; votre téléphone envoie l'itinéraire vers la maison à votre montre, à pied ou à vélo, avec le cap et la distance.
- *Essayé sur le banc* (données inventées, faux appareils) ; *pas encore vu dans un navigateur, ni avec une vraie montre* : le premier essai sur la vraie montre se fait avec l'écran « Diagnostic de la montre » de la prochaine application.
- **À installer avec** la prochaine application Android, qui envoie ces nouvelles mesures, les fichiers bruts et l'état de la montre.

## 0.78.0 — L'agenda en quatre vues, Igor qui prévient de vos rendez-vous, la page Notes, des rappels qui ouvrent une note

- **L'agenda du site en quatre vues** : Jour, Semaine, Mois (une grille avec des pastilles ; toucher un jour ouvre sa journée) et Liste. La page retient la dernière vue choisie. Le filtre par calendrier reste à gauche.
- **Igor vous prévient de vos rendez-vous** : à l'heure de l'alerte d'un événement (« 15 min avant »), Igor envoie une notification à vos téléphones et, si vous roulez, à l'autoradio (« Rendez-vous dans 15 min », le titre et le lieu). Chaque date d'une série compte, une seule fois. Après une panne, Igor rattrape 10 minutes au plus, jamais un rendez-vous déjà commencé. Toucher la notification ouvre l'événement. Au plus 5 alertes à la fois : au-delà, une seule notification « Et 3 autres rendez-vous ». Si votre téléphone vous prévient déjà (DAVx5), éteignez « Alertes par Igor » à gauche de la page Agenda (allumé par défaut, chacun le sien).
- **La page Notes du site** : vos notes et listes à gauche (recherche, épinglées, listes, communes, étiquettes, corbeille), la note à droite. On y coche au clic, on ajoute à une liste en une phrase (« deux litres de lait et du pain »), on vide le panier, on modifie le texte, on règle ce qu'Igor peut en faire, on revient à une version précédente.
- **Des rappels attachés à une note** : « Me le rappeler » depuis une note (dans 1 h, ce soir, demain matin, une date), le choix d'une note sur la page Rappels, ou à la voix dans votre fil ou sur votre téléphone (« rappelle-moi les courses dans 2 h »). Toucher la notification ouvre la note. Pour une liste, la notification dit seulement le nombre d'articles (« Courses : 7 articles »), jamais lesquels ; une note « modèle local seulement » dit « Note privée » ; une note sans titre (sans ligne « # … ») dit seulement « Note ». La voix et le mur de la maison ne disent jamais rien de la note (sauf le nombre d'articles d'une liste commune). « Me le rappeler » propose « Note privée » ou « Votre note » plutôt que le titre d'une note privée ou fermée à Igor. Igor ne peut attacher qu'une note que vous lui avez ouverte. Une note supprimée entre-temps : le rappel sonne quand même, sans lien.
- **Vos activités de la montre, chacune avec son nom et son pictogramme** : course, randonnée, tactique, jumpmaster, squash, jeux, bateau, expédition, triathlon… (75 types, pictogrammes dessinés pour Igor). Seize séances de votre historique arrivaient en « Activité » sans nom : elles sont maintenant reconnues, et une séance à plusieurs parties (naviguer puis courir) compte en entier. L'« aperçu santé » va dans la page Santé, plus dans vos sports, vos records ni votre charge.
- **« Détecté par la montre »** : les marches et courses que la montre remarque seule (10 min ou plus) apparaissent à part, discrètement, sans se mêler aux séances que vous lancez vous-même. Igor les distingue aussi quand vous lui demandez vos activités.
- *Essayé sur le banc* (faux appareils, captures des pages) ; *pas encore sur un vrai téléphone* : ouvrir la note ou l'événement en touchant la notification demande la prochaine application Android.
- **À installer avec** la prochaine application Android, qui ouvrira la note ou le rendez-vous quand on touche la notification ; les applications d'avant montrent la notification comme aujourd'hui.

## 0.77.0 — Le micro en direct : le texte s'écrit pendant que vous parlez

- **Dicter dans l'application, en direct** : le site relaie maintenant votre voix à la transcription en temps réel de Mistral. Le texte s'écrit pendant que vous parlez, dans le fil, les notes, l'assistant du téléphone et l'autoradio. La clé reste sur le site ; rien n'est gardé, ni l'audio ni le texte, et le journal ne dit que des durées.
- **Rien ne se perd** : si le direct n'est pas disponible (Whisper au lieu de Mistral, panne, limite), l'application envoie l'enregistrement entier comme avant, et le texte arrive à la fin.
- Une dictée dure 3 minutes au plus ; 20 dictées par heure et par appareil.
- *Non essayé contre le vrai service de Mistral* : le protocole a été lu dans ses outils officiels et essayé sur un faux service.
- **À installer avec** la prochaine application Android (le micro qui ne se coupe plus tout seul, l'onde de la voix et le texte en direct).

## 0.76.0 — Notes, agenda, la clé de la maison, des thèmes par usage plus nets, l'assistant vocal qui suit votre consigne

- **Les notes d'Igor** : des notes en Markdown avec cases à cocher, et la liste de courses comme une note de sorte « liste » (commune à la maison : chacun la lit, la coche et la complète). Igor sait chercher, lire, créer une note, y ajouter une ligne, ajouter ou cocher un article (« deux litres de lait et du pain » devient deux articles, sans doublon). Chaque note dit ce qu'Igor peut en faire : **fermée par défaut** (Igor ne la voit pas du tout), lecture ou ajout ; une note « modèle local seulement » n'est jamais lue par le modèle en ligne. Igor ne supprime ni ne réécrit jamais une note. Rien du texte d'une note n'est appris dans la mémoire ni écrit dans un journal. Les modifications faites hors ligne sur le téléphone se fusionnent ; en cas de vrai conflit, une copie « (conflit) » est gardée : rien ne se perd. Corbeille de 30 jours et 20 versions par note. Dans l'application : l'onglet Notes. *Pas encore* : la page Notes du site, la carte du mur, l'autoradio et « Igor, prends une note » par la voix de la maison.
- **L'agenda d'Igor** : vos calendriers (un calendrier « Maison » d'office), une page Agenda sur le site (semaine, liste, calendriers) et l'onglet Agenda de l'application. Igor lit et cherche vos rendez-vous, en ajoute un tout de suite (annulable dans la même conversation), et demande confirmation avant de déplacer, modifier ou supprimer. Jamais depuis une tâche programmée ni un appareil limité ; un tour qui lit l'agenda n'en tire aucun souvenir.
- **Synchronisation avec Nextcloud** (facultative) : dans « Réglages d'Igor », famille Agenda, l'adresse de votre Nextcloud (https), l'utilisateur, et le mot de passe d'application en secret (il ne part que vers cette adresse). Dans les deux sens, toutes les quelques minutes ; hors ligne rien n'est perdu ; en cas de conflit Nextcloud gagne et la version d'Igor est gardée 30 jours. *Essayé sur un faux Nextcloud seulement, pas encore sur le vôtre.*
- **Le fuseau de la maison** se règle (famille Agenda) ; il sert aussi aux rappels.
- **La clé de la maison dit « chez lui »** : quand la clé est vérifiée sur sa base, Igor vous sait à la maison, avant le Wi-Fi et la position du téléphone. Clé retirée : rien ne change. Base indisponible ou illisible : Igor ne conclut rien, et la veille ne signale plus « personne à la maison, lumières allumées » dans ce cas. « Partir à l'heure » part de la maison quand la clé est en place. Sans clé réglée, rien ne change.
- **Des thèmes de carte par usage, chacun sa palette** (croquis 94), tirée de celle d'Igor : Conduite (sol presque noir, routes claires, itinéraire bleu éclairci et épais), Ville (bâtiments et rues lisibles), Randonnée (fond peu saturé : sentiers, eau, forêts et courbes ressortent) et Transports (tout estompé, voies ferrées en violet d'Igor). Noms toujours lisibles de nuit comme de jour. Les copies d'un thème que vous avez déjà faites gardent leurs anciennes couleurs.
- **L'assistant vocal du téléphone et l'autoradio suivent votre consigne** : la consigne commune et celle de la voix (ou des fils, à l'écrit) s'appliquent désormais aussi aux demandes de l'application ; Igor y répondait avec son identité intégrée.
- **À installer ensemble** : cette version du site et d'igor-geo, puis la prochaine application Android (onglets Notes et Agenda).

## 0.75.0 — Explorer : des flèches nettes, des sentiers qui marchent, des thèmes par usage

- **Des flèches de guidage nettes** (croquis 85, variante A) : chaque flèche est une seule forme pleine, avec une tête nettement plus grande ; plus de trait gris qui passe sous la tête ; la voie « à droite » a un vrai bras et ne ressemble plus à un « 1 ». Le numéro de sortie d'un rond-point est dans une pastille au coin, jamais sous la flèche. Les voies sont plus grandes (40 × 48). Les mêmes flèches que dans l'application.
- **Les sentiers balisés, d'une nouvelle source** : la carte de Waymarked Trails (données OpenStreetMap, monde entier, mise à jour chaque jour), avec les écussons de balisage, s'affiche avec le calque Sentiers du zoom 8 au zoom 17. La fiche d'un sentier au toucher reste celle d'Igor, et sa couleur est maintenant celle de son balisage quand OpenStreetMap la donne seulement dans le symbole (cas fréquent des GR et PR). *Non essayé* : le serveur de Waymarked Trails n'était pas joignable depuis l'atelier ; les tuiles partent de votre navigateur ou de votre téléphone vers Waymarked Trails, qui voit donc la zone regardée.
- **Des thèmes par usage, dans les couleurs d'Igor** : Conduite, Ville, Randonnée (relief, courbes de niveau, sentiers) et Transports, proposés en premier. « Contraste de nuit » devient Conduite et « Relief » devient Randonnée.
- **Supprimer les cartes créées** : chaque thème que vous avez créé a un bouton Supprimer (avec confirmation) ; ceux d'Igor ne se suppriment pas.
- **L'éditeur de cartes est retiré** (il ne marchait pas) : la carte « Éditeur de thème » du site devient la liste de vos thèmes (choisir se fait sur chaque appareil, supprimer ici). Les tableaux de bord qui l'utilisaient continuent de s'afficher.
- **À installer ensemble** : cette version du site et la prochaine application Android (les thèmes par usage ont un champ nouveau qu'une application plus ancienne refuserait).

## 0.74.1 — La montre : choisir sa nuit, nommer ses séances, voir le tracé dans Explorer

- **Renommer une séance et la ranger dans une catégorie.** Sur la page Sport du site (bouton « Renommer ») comme dans l'application du téléphone, vous donnez un nom à une séance (« Tour du lac », 60 caractères au plus) et vous la rangez dans une catégorie : Course, Vélo, Randonnée, Marche, Natation, Musculation ou Autre. Par défaut, la catégorie est celle du sport enregistré par la montre ; un nom laissé vide redonne le nom du sport. Le site garde le nom et la catégorie dans votre carnet, et les deux pages les montrent ; dans l'application, la liste des séances se filtre par catégorie.
- **Tous les chiffres d'une séance** dans l'application : départ, arrivée, durée, distance, allure et vitesse moyennes, montée, descente, pouls moyen et maximum, cadence, calories, tours. Une mesure que la montre n'a pas prise n'apparaît pas.
- **Choisir la nuit** dans l'onglet Sommeil de l'application (‹ ›, ou une des sept barres), et **la toucher pour son détail** : les phases au doigt (l'heure et la phase sous le doigt), l'heure du coucher, de l'endormissement et du lever, les réveils, la part de chaque phase, le pouls, l'oxygène et la respiration de la nuit. Toucher la nuit de l'onglet « Aujourd'hui » ouvre le sommeil.
- **Le tracé de la dernière sortie** s'affiche en grand en haut de l'onglet Sport de l'application. En le touchant (ou avec « Voir dans Explorer » sur une séance), Igor Explorer s'ouvre sur le tracé, coloré selon l'effort (vos zones de pouls ; sans pouls, selon l'allure), en vue 3D avec le relief allumé le temps de la séance (votre réglage du relief n'est pas changé). Le retour ou ✕ referme la séance.
- **Ce qui n'est pas encore là** : Explorer n'a pas encore de thème « randonnée » (il viendra avec la demande sur les thèmes d'Explorer) ; la séance s'ouvre donc sur votre thème habituel.
- **À installer** : cette version du site, puis la prochaine application Android. Rien à régler.

## 0.74.0 — La montre, deuxième morceau : météo, téléphone, musique, guidage, maison et retour sur le mur

- **La météo sur la montre.** L'application Igor du téléphone demande au site la météo de l'endroit où vous êtes (position arrondie au kilomètre près ; sans position, celle de la maison) et la donne à la montre : le temps qu'il fait, les 24 prochaines heures et les 7 prochains jours, avec le nom de la ville quand Igor le connaît (sinon « Ici »). La montre ne joint jamais Internet elle-même ; igor-geo demande la prévision à Open-Meteo (gratuit, sans compte) et la garde 10 minutes. Si le site ou igor-geo ne répond pas, la montre garde simplement la dernière météo reçue.
- **Trouver le téléphone** depuis la montre : le téléphone sonne fort, même en silencieux, jusqu'à ce que vous l'arrêtiez (sur le téléphone, sur la montre, ou au bout de 2 minutes).
- **La musique** : ce qui joue sur le téléphone s'affiche sur la montre, qui commande la lecture, la pause, le morceau suivant ou précédent et le volume.
- **Les flèches du guidage** d'Igor Explorer arrivent sur la montre, une par manœuvre, et disparaissent à l'arrivée.
- **La maison au poignet** (éteinte par défaut) : une notification « La maison » sur la montre avec jusqu'à six gestes choisis dans les options de l'application (« Salon : allumer »…). Jamais l'alarme, une serrure, un script ni une scène ; un portail, un garage ou une porte peut seulement se fermer depuis la montre ; un interrupteur dont le nom évoque une gâche, un portail, un verrou ou une sirène n'y va jamais. Pour tout cela, la montre vous renvoie au téléphone.
- **Le retour à la maison sur le mur** (éteint par défaut) : quand vous rentrez d'une sortie (finie il y a moins de deux heures, à moins de 300 m de la maison), la tablette du mur montre son tracé pendant 5 minutes. Le tracé seul : aucun chiffre, ni pouls, ni durée, ni distance, ni sport. Une case sur la page Santé du site (« Réglages ») et dans les options de la montre de l'application l'allume ; seules les tablettes le reçoivent, jamais un autre téléphone ni l'autoradio.
- **Le pouls à 255 n'existe plus.** Quand la montre est retirée du poignet, elle envoie 255, qui veut dire « pas de mesure » ; il était pris pour un pouls et faussait le direct, les moyennes, les maximums et les courbes. Il est maintenant écarté partout, y compris dans ce qui était déjà gardé dans votre carnet.
- **Assistance et détection d'incident de la montre** : elles ne marchent pas sans Garmin Connect ; les options de la montre le disent désormais.
- **Ce qui n'est pas fait** : l'aide au GPS de la montre (AGPS), faute de source publique de ces fichiers sans compte Garmin — la montre trouve sa position seule, un peu plus lentement ; et le réveil doux, qui demanderait le pouls toute la nuit en direct (la batterie de la montre en souffrirait) : il sera reconsidéré après les essais sur la vraie montre.
- **À installer** : cette version du site et d'igor-geo, puis la prochaine application Android. igor-geo doit toujours joindre `api.open-meteo.com` en HTTPS (comme pour la météo de la voiture) ; rien de nouveau à régler.

## 0.73.2 — Les onglets Santé et Sport

- **Sur le site**, Santé et Sport sont deux onglets du menu, juste après le premier (la 0.73.1 les avait réunis en un seul, au bout du menu).
- **Dans l'application Igor du téléphone**, Santé et Sport deviennent deux onglets du tableau, en deuxième et troisième place : on les touche ou on passe de l'un à l'autre en glissant le doigt, comme les onglets de la maison. Une séance s'ouvre dans l'onglet Sport, le retour la referme. Ils n'apparaissent jamais sur la tablette, le mur ni l'autoradio.
- **L'installation, l'appairage et les réglages de la montre** sont dans les options de l'application (« ⋯ ») : « La montre (Igor Connect) ».

## 0.73.1 — Un seul onglet « Santé »

- **Le menu du site a un seul onglet « Santé »** au lieu de deux (Santé et Sport). Le sport se trouve dans cet onglet : en haut de la page, choisissez « Santé » ou « Sport ».
- **Dans l'application Igor du téléphone**, un onglet « Santé » s'ajoute au bout des onglets de la maison. Il ouvre la santé, le sport et les réglages de la montre ; le retour ramène à l'onglet quitté. Il n'apparaît jamais sur la tablette, le mur ni l'autoradio. La ligne « Santé et sport (la montre) » quitte les réglages de l'application.

## 0.73.0 — La montre dans Igor : les pages Santé et Sport

- **Votre montre dans Igor, sans Garmin Connect.** La prochaine application Igor du téléphone se connecte elle-même à la montre (Garmin Instinct 2) et envoie au site d'Igor vos journées (pouls, pas, stress, énergie du corps, oxygène), vos nuits et vos séances de sport. Ce site les garde dans **un carnet à vous** : chaque personne a le sien, que personne d'autre ne voit.
- **La page « Santé »** (dans le menu du site) : aujourd'hui (cœur au repos, pas, énergie, stress, oxygène, nuit dernière, et les courbes de la journée), le sommeil (les phases de chaque nuit, les 7 dernières nuits) et la semaine (pas par jour, cœur au repos, sommeil, charge d'entraînement, objectifs). Les **réglages de la montre** s'y trouvent : seuils d'alerte du cœur, pouls maximum des zones, objectif de pas par jour et de kilomètres par semaine, et **« Tout effacer »**.
- **La page « Sport »** : vos séances, la semaine et vos records ; pour chaque séance, le tracé sur la carte d'Igor (le fond Mapbox des réglages de la carte), coloré selon l'effort, l'allure, la pente, l'altitude ou la cadence ; les chiffres ; les courbes d'allure, de pouls, d'altitude et de cadence avec un curseur commun qui fait bouger le point sur la carte ; le temps par zone, les tours, la météo de la sortie et les **portions** que vous refaites souvent, avec votre meilleur passage. Export **FIT** et **GPX**, et effacement d'une séance.
- **Demandez à Igor** : « j'ai bien dormi ? », « je progresse en course ? ». Igor lit votre carnet **seulement** depuis votre téléphone ou depuis vos fils du site ; jamais pour l'assistant vocal de Home Assistant, l'oreille de la maison, le mur, la tablette, l'autoradio ni une tâche planifiée. Ce qu'il y lit n'entre jamais dans sa mémoire. Les chiffres d'une question partent au modèle en ligne (Mistral) le temps de la réponse.
- **Votre vie privée** : rien de ce carnet ne va à Home Assistant, aux écrans de la maison ni dans les journaux d'Igor. Pour la météo d'une sortie, igor-geo demande à Open-Meteo le temps qu'il faisait à une position arrondie (au kilomètre près), sans rien dire d'autre. Les journées et les nuits sont gardées deux ans ; les séances, jusqu'à ce que vous les effaciez.
- **Des garde-fous sur le carnet** : dès qu'Igor a lu votre carnet dans une réponse, il ne peut plus, dans cette même réponse, envoyer une notification, faire parler une enceinte, chercher sur le web ni programmer une tâche (comme après une lecture du téléphone) ; ces réponses ne servent jamais à entraîner le modèle local. Chaque carnet est limité à 2 Go : plein, il n'accepte plus de nouvelles données (l'application les garde et réessaie), mais se lit et s'efface toujours. La carte de la page Sport n'envoie plus ses mesures de performance à Mapbox.
- **À installer** : cette version du site et d'igor-geo d'abord, puis la prochaine application Android (c'est elle qui parle à la montre). Rien à régler de plus : le carnet est créé tout seul dans le dossier des données du site, et la carte de la page Sport utilise le jeton Mapbox déjà saisi pour Igor Explorer (sans lui, le tracé est dessiné sans fond de carte).

## 0.72.1 — Les sources du vidéoprojecteur, depuis tous les appareils ; « Ouvrir dans Deezer »

- **Choisir les sources affichées d'un lecteur sans passer par le site.** Dans l'application (téléphone, tablette du mur, autoradio), un appui long sur la tuile d'un lecteur qui a des sources (le vidéoprojecteur, la télévision) montre une nouvelle ligne **« Sources affichées › »** : toutes les sources de l'appareil, chacune avec un interrupteur. Gardez par exemple HDMI 1 et HDMI 2, masquez le reste.
- **Le réglage vaut pour tous les écrans** : il est gardé sur la tuile, sur le site, et chaque tuile de ce lecteur, sur les tableaux de l'appareil qui le règle, le suit. Une source masquée disparaît des gros boutons partout. Une source au moins reste affichée, vingt au plus.
- **Qui peut le faire** : un appareil qui commande déjà ce lecteur (la tablette pour les lecteurs de ses vues, un téléphone administrateur), et seulement pour un lecteur posé sur une tuile de ses tableaux. Le changement s'annule depuis l'éditeur du site, comme les autres.
- Les noms des sources se donnent toujours sur le site, sur la tuile ; ils sont gardés quand vous masquez ou réaffichez une source.
- **« Ouvrir dans Deezer »** après « C'est quoi cette chanson ? » : si vous avez coché Deezer dans votre projet ACRCloud (« third party IDs »), Igor renvoie avec la réponse le numéro du morceau chez Deezer, et l'application (autoradio, téléphone) affiche un bouton qui ouvre le morceau dans Deezer. Sans Deezer coché, ou pour un morceau absent de Deezer, rien ne change.
- **« C'est quoi cette chanson ? », dit comme vous voulez.** Sur le téléphone et l'autoradio, les phrases habituelles lancent toujours la reconnaissance tout de suite ; pour toute autre façon de le demander (« écoute cette musique », « tu sais ce que c'est, ce son ? »), Igor comprend qu'il faut écouter, répond « J'écoute. » et l'appareil reconnaît le morceau. Igor n'écoute rien lui-même et n'invente jamais un titre. Par prudence, Igor ne fait écouter que si c'est la première chose qu'il fait dans sa réponse : un texte lu ailleurs (une page web, un message) ne peut pas faire ouvrir le micro. Cela ne concerne que l'application : la voix de la maison (EAR) garde sa liste de phrases.
- **Le mode de nettoyage de l'aspirateur** (balayage, serpillère, les deux) se choisit dans sa fiche (appui long sur sa tuile), sur le téléphone, la tablette et le site. Igor le trouve tout seul : c'est le sélecteur qui porte le nom de l'aspirateur suivi de `_cleaning_mode` (intégration Dreame). La tablette y a droit dès que l'aspirateur est sur une de ses vues (et seulement à ce sélecteur-là : un appareil ne change jamais un autre sélecteur, comme le mode d'un chauffage) ; pour le téléphone administrateur et le site, son rôle doit lire ce sélecteur et permettre `select.select_option` dessus.
- **À déployer avant la prochaine version de l'application Android**, qui utilise ces nouvelles possibilités du site. Il faut que le compte d'écriture des tableaux soit réglé (le même que pour l'éditeur du site).

## 0.72.0 — Les flèches et les voies d'Igor

- **Une seule famille de flèches, dessinée par Igor**, sur le téléphone (Igor Explorer), l'autoradio et l'application : tourner, légèrement, franchement, demi-tour, sortie, bretelle d'insertion, fourche, péage, ferry, départ, étape numérotée, arrivée à gauche ou à droite. Les anciennes icônes génériques disparaissent.
- **Le rond-point dit sa sortie** : la flèche part à l'angle réel de la sortie, avec son numéro dans l'îlot.
- **Les voies redeviennent visibles** sur le bandeau du téléphone (elles ne s'affichaient plus depuis la 0.60.1) : une case par voie, toutes ses flèches, celle à suivre en cyan ; jusqu'à 12 voies sans rien couper (au-delà de la place, les voies conseillées et un compteur « ‹ 3 » pour les autres). La vue de carrefour de l'autoradio montre les mêmes voies.
- **Le téléphone passe au cyan**, comme l'autoradio ; l'ambre reste au calcul de l'itinéraire et à la route déviée.
- Les textes des panneaux de la vue de carrefour sont maintenant protégés comme le reste (un nom de ville étrange s'affiche tel quel).
- **À déployer avant ou avec la prochaine version de l'application Android** : elle envoie ces nouvelles flèches au site, qui les accepte à partir de cette version (les anciennes restent acceptées).

## 0.71.0 — « C'est quoi cette chanson ? »

- **Igor reconnaît la musique qui passe.** Demandez « Igor, c'est quoi cette chanson ? » (ou « qui chante ? », « c'est quoi ce morceau ? », « shazam ») : Igor écoute une dizaine de secondes et vous répond « C'est <titre>, de <artiste>. ». Si un lecteur de la maison qui joue connaît déjà le titre et l'artiste, il répond tout de suite, sans écouter.
- **À régler une fois.** La reconnaissance passe par le service ACRCloud (un compte à vous). Sur le site, « Réglages d'Igor » → **Reconnaissance musicale** : saisissez l'hôte de votre projet (de la forme `identify-<région>.acrcloud.com`), puis, plus bas avec les autres clés, la **clé** et le **secret** ACRCloud. Ils restent dans Igor : ils ne vont jamais au téléphone, à l'autoradio, au navigateur ni à Home Assistant. Le même écran règle le nombre de reconnaissances par jour pour toute la maison (50 par défaut ; chaque appareil en a 30 au plus).
- **À la maison (l'oreille EAR)** : c'est éteint par défaut. Pour l'allumer, ajoutez `[music]` puis `enabled = true` dans la configuration d'igor-ear (en mode « act »). L'extrait passe par Home Assistant jusqu'à Igor, sans nouvelle clé dans EAR.
- **Votre vie privée** : rien n'est écouté avant la question, rien n'est gardé, et le titre n'entre ni dans un fil, ni dans la mémoire, ni dans les journaux. À l'oral, Igor n'invente jamais un titre : s'il ne peut pas écouter, il vous le dit.
- Le téléphone et l'autoradio le feront à partir de la prochaine version de l'application Android.

## 0.70.3 — La voiture sans webhook

- **Plus besoin de l'identifiant secret du webhook de la voiture.** Sans lui, Igor remet les mesures de l'autoradio à Home Assistant par sa propre liaison, sous la forme de l'événement `igor_voiture`. Il faut seulement adapter le paquet `voiture` de Home Assistant (le déclencheur `webhook` devient un déclencheur d'événement). Si un webhook est encore réglé, il reste utilisé : rien ne change tant que vous ne l'enlevez pas.

## 0.70.2 — Des fils riches : tableaux, graphiques, sondages

- **De vrais graphiques dans les fils** : en plus des barres et des courbes, Igor dessine maintenant un **camembert** (avec les pourcentages), une **aire** (une courbe remplie) et des **barres empilées**. Passez la souris sur une barre, un point ou une part pour lire sa valeur.
- **Les sondages** : quand Igor a besoin de votre avis avant d'agir (un réglage, un plan, une préférence), il vous propose des choix à toucher : un seul, ou plusieurs avec « Envoyer », et « Autre… » pour écrire votre propre réponse. Votre choix part comme un message normal, gardé dans le fil ; ensuite le sondage se fige et montre ce que vous avez choisi.
- Tout cela seulement dans les fils écrits : jamais à la voix de la maison, à l'autoradio ni dans l'assistant vocal du téléphone. « Lire à voix haute » lit la question d'un sondage et ses choix, et saute les graphiques.
- L'application Android affiche la même chose à partir de sa prochaine version.

### La voiture sans webhook

- **Plus besoin de l'identifiant secret du webhook de la voiture.** Sans lui, Igor remet les mesures de l'autoradio à Home Assistant par sa propre liaison, sous la forme de l'événement `igor_voiture`. Il faut seulement adapter le paquet `voiture` de Home Assistant (le déclencheur `webhook` devient un déclencheur d'événement). Si un webhook est encore réglé, il reste utilisé : rien ne change tant que vous ne l'enlevez pas.

## 0.70.1 — À l'oral, Igor parle comme quelqu'un qui parle

- **L'assistant vocal du téléphone et l'autoradio répondent comme la voix de la maison** : des phrases courtes, sans tableau, sans titre, sans gras ni liste. Jusqu'ici, ils recevaient les réponses écrites d'un fil (avec tableaux et mise en forme). Les fils, eux, gardent toute leur mise en forme.
- La conversation de l'appareil reste la sienne : elle ne se mêle pas à vos autres conversations.

## 0.70.0 — Les thèmes de la carte : la vôtre, couche par couche

- **Vous donnez son allure à la carte.** Un nouvel éditeur de thème (sur le site, et sur le téléphone pour les retouches) : réglez chaque couche — l'eau, les routes, les bâtiments, les noms, le tracé et les repères d'Igor — en couleur, en taille et en police, en deux variantes **nuit** et **jour**, avec un aperçu en direct. Partez d'un des **six thèmes fournis** (Igor, Sobre, Contraste de nuit, Papier, Relief, Mapbox Standard) ou du vôtre.
- **Deux bases.** Un **style d'Igor** se règle entièrement, couche par couche (la carte de secours d'Igor peut en prendre les couleurs). Sur **Mapbox Standard**, on règle ses propriétés, avec le tracé et les repères d'Igor par-dessus, et « Copier en thème d'Igor » pour aller plus loin.
- **Le même thème partout** : téléphone, écran déporté et site. L'autoradio permet seulement de choisir (de grandes tuiles), sans Mapbox Standard. Vos thèmes restent à vous, gardés par Igor avec un historique de vos dernières versions.
- **Un garde-fou de lecture.** Igor vérifie qu'un thème reste lisible (le tracé, votre position, les noms, les radars) et **vous prévient** s'il devient difficile à lire en roulant — sans jamais changer votre carte à votre place. Un fichier de thème importé est vérifié strictement : aucune adresse, aucune clé, aucun script, rien que des couleurs, des tailles et des polices.

## 0.69.0 — Un seul Igor, sur sa propre machine : Home Assistant s'appaire par un code, et le site gagne les Fils, la Mémoire, les Rappels et les Coûts

Cette version change la façon dont Igor est installé. **Avant de mettre à jour, suivez la notice de bascule** : elle dit, pas à pas, comment déplacer Igor (sa mémoire, ses fils, ses réglages) sur sa propre machine, puis appairer Home Assistant.

- **Un seul Igor, sur sa propre machine.** Le cœur d'Igor (le modèle, la mémoire, les fils, les tâches) ne tourne plus dans l'add-on : il tourne sur sa propre machine, avec la même image. Sa mémoire est surveillée : si elle grossit trop (plus de 512 Mo), elle est relancée seule toutes les 4 heures au besoin, sans couper Igor. Il n'y a plus qu'une mémoire par personne : ce que vous dites à la maison, sur le site ou au téléphone va au même endroit.
- **L'add-on n'est plus qu'un lien.** Il installe l'intégration d'Igor dans Home Assistant et ne fait plus rien d'autre : plus de panneau dans la barre latérale, plus d'options à part le niveau du journal. Vos anciennes options ne servent plus : tout se règle maintenant sur le site.
- **Home Assistant s'appaire par un code.** Sur le site, « Réglages d'Igor » → Home Assistant → « Obtenir un code d'appairage » donne un code de 8 caractères, valable 10 minutes et une seule fois ; vous le tapez dans l'intégration (ajout ou « Reconfigurer »). Home Assistant reçoit son propre jeton, qui ne lui ouvre que ce dont il a besoin (parler à Igor, la voix, le journal) : ni la mémoire, ni les fils, ni les réglages. Si Igor ne le reconnaît plus, Home Assistant vous le signale dans ses réparations ; « Délier » sur le site le coupe aussitôt.
- **Les « Réglages d'Igor » au complet.** Le modèle, les clés, la voix, les consignes (dont une consigne pour les fils et une pour Igor Code), les personnes de Home Assistant, l'alerte des coûts : tout se règle sur cette page du site, ou depuis le téléphone pour un appareil administrateur. Les clés ne s'affichent jamais, on ne peut que les remplacer ou les effacer.
- **Quatre nouvelles pages sur le site, liées depuis l'accueil.** **Fils** : vos conversations, épinglées, renommées, suivies pendant qu'Igor écrit, avec Igor Code. **Mémoire** : ce qu'Igor sait de vous, d'où il le tient, à corriger ou à oublier. **Rappels** : ce qu'Igor doit vous dire et quand, à la maison, sur le téléphone ou dans la voiture. **Coûts** : ce que vous coûte Igor, en euros, par jour et par porte (site, téléphone, autoradio, maison), avec une alerte quand un plafond est dépassé et des tarifs que vous pouvez corriger.
- **Des images depuis l'application.** Une question posée depuis le téléphone peut maintenant porter des images, qu'Igor regarde avant de répondre.
- **Les coûts en euros, partout.** Le tableau des tarifs, la page Coûts et le compteur d'usage parlent tous en euros. Les tarifs par défaut sont des estimations : corrigez-les dans la page Coûts selon votre facture.
- **La recherche sur le web passe par Mistral.** Tavily est retiré, du cœur comme du serveur de la carte : la recherche se fait avec la clé Mistral, sans autre clé.
- **Vos messages lus dans la voiture.** Avec la nouvelle version de l'application, l'autoradio peut lire à voix haute les derniers messages reçus par votre téléphone (WhatsApp, SMS…) et y répondre à la voix, après votre « oui ». Le site d'Igor ne fait que les passer, en mémoire, à l'autoradio de leur propriétaire quand son téléphone est dans la voiture : jamais enregistrés, jamais dans le journal, jamais donnés à la mémoire d'Igor ni à Home Assistant. Le réglage est éteint au départ, sur le téléphone.
- **L'autoradio, toujours « en ligne » pour vos autres appareils.** Le site prévient vos téléphones quand votre autoradio est allumé ou éteint (sans rien d'autre), ce qui sert à la montée en voiture. Un autoradio qui ne donne plus signe de vie pendant 90 secondes est considéré comme éteint ; la nouvelle application envoie un signe de vie chaque minute.
- **Recaler le kilométrage depuis l'autoradio.** Dans le carnet de l'autoradio, à l'arrêt, « Recaler » corrige le kilométrage de la maison d'après le compteur de la voiture. Pour l'activer, indiquez dans `voiture.json` l'entité à régler (`"recaler_km": "input_number.…"`) ; le site n'appelle que `input_number.set_value` sur cette entité, dans ses bornes, et n'écrit ni la valeur ni le nom de l'entité dans son journal. Si le recalage n'est pas réglé, l'autoradio le dit et le met de côté sans jamais retenir vos trajets ; une maison injoignable ne consomme pas les 20 recalages permis par jour.
- **Plus sûr.** La Sandbox d'Igor Code n'a plus d'adresse par défaut (à régler) et vérifie la machine à laquelle elle se connecte avec son propre fichier d'hôtes connus. Les rappels d'une autre personne ne vont plus sur votre téléphone quand rien ne les a reçus, et « Maison » (la voix d'Igor et le mur) est réservé au propriétaire ; « Faire sonner maintenant » est limité à trois fois par minute. Igor Code est revérifié à chaque message (réservé au propriétaire), et chacun a au plus trois réponses en cours à la fois. Ce que Home Assistant envoie reste rangé chez la bonne personne : il ne peut plus lire la conversation d'une autre ; un utilisateur de Home Assistant absent de « Personnes de Home Assistant » parle avec la mémoire du propriétaire (c'est voulu, la page le dit). La porte d'appairage de Home Assistant est mieux protégée : une machine qui essaie trop est arrêtée seule, sans bloquer les autres, et un envoi trop gros est refusé sans être lu ; de même, la porte des applications refuse sans le lire ce qui n'est pas signé par un appareil confirmé. Sur sa propre machine, Igor n'accepte plus rien qui se présente comme le panneau de Home Assistant. L'intégration prévient, dans son formulaire et son journal, quand l'adresse d'Igor est en http:// (non chiffrée).
- **Essayé** : tous les essais écrits du cœur, de l'intégration et du serveur de la carte ; un Igor complet lancé sur un banc avec un faux Home Assistant et une fausse mémoire (appairage par code, jeton de Home Assistant borné, pages Fils, Mémoire, Rappels, Coûts et Réglages regardées en captures).
- **Pas essayé** : le vrai Home Assistant, la vraie mémoire, la vraie bascule d'une installation existante, l'application Android avec ces nouveautés.

## 0.68.0 — L'autoradio sur la route : un guidage plus complet, les recherches de la voiture, et Igor qui vous prévient en roulant

Cette version prépare le site d'Igor pour la prochaine version de l'application de l'autoradio (« Route guidée » et « Igor sur la route »).

- **Un guidage plus complet sur l'autoradio.** Le téléphone peut maintenant envoyer à l'autoradio, en plus du virage : le dessin des voies à l'approche d'un échangeur, le numéro de la sortie, les numéros et le nom des routes indiqués sur les panneaux, la direction à suivre, et une jonction déjà commencée (jusqu'à 200 m derrière vous, quand vous êtes dans le rond-point). Le choix des itinéraires propose jusqu'à **5 trajets** au lieu de 4, et dit lesquels ont un **péage**. Chaque phrase de guidage porte l'heure où elle a été dite, pour que l'autoradio ne dise jamais une consigne périmée. Rien ne change pour la vie privée : le guidage ne va toujours qu'à l'autoradio de la même personne, en mémoire seulement.
- **L'autoradio cherche lui-même** (la carte d'Igor, au niveau « carte » de son rôle, comme avant) : un lieu ou une adresse, les lieux autour, les stations et leurs prix, les radars, un itinéraire de secours quand le téléphone n'est pas là, la limite de vitesse et maintenant **le nom de la rue** où vous roulez (ou le numéro de la route), pour la plaque de rue de l'écran Route. Il donne lui-même sa position : le serveur de la carte ne lui dit jamais où est « la voiture » qu'il garde, ni ne le laisse changer le trajet enregistré. La rue vient de TomTom (il faut sa clé dans les réglages d'Igor, comme pour la limite de vitesse).
- **Igor vous prévient sur la route.** Ce qu'Igor envoie à votre téléphone (rappels, tâches, veille de la maison, et ce que vos automatisations envoient par l'API d'Igor) part aussi vers **votre** autoradio, sous une forme courte : un titre, un texte de 240 caractères au plus, une sorte (alarme, ouverture, colis, sonnette, message, maison, conseil, alerte), une urgence et une heure après laquelle le message ne vaut plus rien. C'est l'autoradio qui choisit le moment et la forme (voix ou écrit, selon vos réglages ; jamais pendant une manœuvre). **Un message d'un proche** n'arrive sur l'autoradio que sous la forme « Message de Zoé » : son texte n'y va jamais. Seul l'autoradio de la personne qui a confirmé le téléphone le reçoit ; le site garde les 20 derniers messages en mémoire (pas sur disque) pour un autoradio qui se rallume, au plus 10 par minute, et n'écrit ni titre ni texte dans son journal. Les notes du site lui-même (mises à jour, notification d'essai) ne vont pas à l'autoradio. **Pour vos automatisations** : `POST /api/devices/notify` accepte maintenant `sorte` (une des huit ci-dessus) et `de` (le prénom de l'auteur, pour un message d'un proche).
- **Pour vos automatisations, marquez `sorte: "message"` les messages de personnes.** Une notification envoyée par l'API d'Igor **sans `sorte`** n'arrive sur l'autoradio qu'avec son titre, sans son texte (on ne sait pas qui l'a écrite). Les notifications d'Igor lui-même (rappels, tâches, veille de la maison) gardent leur texte. Les alertes (alarme, et toute urgence « alerte ») ont leur propre réserve : une rafale de messages ordinaires ne les retient jamais.
- **La météo de l'autoradio ménage le quota HERE.** Quand HERE ne répond pas, Igor ne le redemande plus à chaque lecture : il prend Open-Meteo et ne retente HERE qu'au bout de 30 minutes. Si les deux échouent, il attend une minute avant de réessayer. La position envoyée à Open-Meteo est maintenant arrondie à environ 1 km.
- **Les textes du guidage** perdent aussi les caractères invisibles et ceux qui retournent le texte, comme les notifications. Un téléphone retiré de la page « Appareils » ne laisse plus derrière lui, en mémoire, ses déclencheurs (« dans la voiture »…) ni son dernier état.
- **Sécurité** : la bibliothèque de carte du banc d'essai (MapLibre) passe en 5.24.1, à la suite d'une alerte de sécurité ; elle ne sert qu'aux essais, rien de ce qui est livré ne change.
- **Essayé** : les essais écrits du site (les nouveaux champs du guidage et leurs bornes ; l'événement « igor » de la notification jusqu'au flux de l'autoradio, le propriétaire, le message d'un proche réduit à son prénom, la péremption, le débit, le journal ; l'API) ; ceux du serveur de la carte avec un réseau simulé (les recherches de l'autoradio au niveau « carte », la rue de la plaque) ; le banc des cartes avec MapLibre 5.24.1 (82 essais bons).
- **Pas essayé** : la vraie voiture et le vrai autoradio, l'application Android qui lira ces nouveautés (elle arrive avec sa prochaine version), le vrai TomTom pour le nom de la rue.

## 0.67.1 — L'autoradio, après le premier essai sur la route : la météo sans clé, « voiture en marche » pour le téléphone, et un journal qui explique

- **La météo de l'autoradio, même sans clé HERE.** Sans clé HERE dans les réglages d'Igor (ou si HERE ne répond pas, par exemple quand son quota du jour est atteint), le serveur de la carte demande maintenant la météo à **Open-Meteo**, un service gratuit et sans clé : la température, le temps qu'il fait et « pluie vers 15 h » s'affichent au même endroit (là où est la voiture, sinon sa dernière position connue, sinon la maison), rafraîchis au même rythme (toutes les 30 minutes quand elle roule, toutes les heures à l'arrêt). Avec une clé HERE, rien ne change. **À vérifier chez vous** : la machine d'Igor doit pouvoir joindre `api.open-meteo.com` en HTTPS (pare-feu). Seule la position de la voiture, arrondie à une dizaine de mètres, part chez Open-Meteo ; ni nom, ni clé.
- **Le téléphone sait quand la voiture est en marche.** Dès que l'autoradio lit un régime moteur (300 tr/min ou plus), le site prévient votre téléphone que votre voiture est en marche ; une minute après la dernière lecture du régime, il le prévient qu'elle ne l'est plus. Seuls les téléphones de la personne qui a confirmé l'autoradio le reçoivent, et le message ne dit rien d'autre (ni position, ni mesure) ; rien n'est enregistré. L'application Android s'en servira dans sa prochaine version.
- **« Téléphone dans la voiture » ne reste plus allumé pour toujours.** Si le téléphone ne donne plus aucune nouvelle pendant 10 minutes (ni son état, ni sa position, ni sa musique ou ses appels, ni un déclencheur), le site considère qu'il n'est plus dans la voiture : sa position ne déplace plus « la voiture » sur la carte et le guidage n'est plus relayé à l'autoradio. Le capteur « dans la voiture » de Home Assistant, lui, garde la dernière valeur envoyée par le téléphone.
- **Un journal qui explique les échecs de l'autoradio.** Quand le carnet ou la file de l'autoradio échoue (réglage manquant, Home Assistant qui ne répond pas, relais de la voiture absent) ou que la météo manque, le site l'écrit dans son journal avec l'appareil et la cause, au plus une ligne par minute et par cause (et le nombre de fois tues entre-temps) ; pour un relais qui échoue, il dit aussi pourquoi (« HTTP 404 », « injoignable », « délai dépassé »). `docker logs igor | grep '[voiture]'` suffit à comprendre. Le journal n'écrit toujours ni mesure, ni nom d'entité, ni l'identifiant du webhook.
- **Essayé** : les essais écrits du site (journal des pannes, voiture en marche jusqu'au flux du téléphone, péremption du « téléphone dans la voiture ») et du serveur de la carte (Open-Meteo avec un réseau simulé : codes météo, réponse trop grosse, redirection, panne, cache, repli quand HERE échoue).
- **Pas essayé** : le vrai Open-Meteo, la vraie voiture et le vrai autoradio, l'application Android qui lira « voiture en marche ».

## 0.67.0 — L'autoradio dans l'application, les mises à jour depuis le téléphone, et un Igor qui ne parle d'un lieu que s'il a quelque chose à dire

Cette version prépare le site d'Igor ; les écrans correspondants arrivent avec la prochaine version de l'application Android.

- **L'autoradio passe par l'application d'Igor.** L'application de la voiture pourra lire le véhicule elle-même (régime, vitesse, températures, défauts, trajets) et l'envoyer au site d'Igor, qui le relaie à Home Assistant **dans le même format qu'avant** : vos capteurs, votre carnet et vos automatisations de la voiture ne changent pas. Ce qui ne doit pas se perdre (un trajet terminé, des défauts lus, un effacement, un geste du carnet comme « plein fait » ou « vidange faite ») attend dans l'autoradio quand il n'a pas de réseau, part au retour du réseau, et n'est compté qu'une fois même s'il est envoyé deux fois. Le carnet d'entretien (kilométrage, échéances, carburant du mois, derniers pleins, dernier trajet) se lit depuis l'autoradio. Le bouton « effacer les défauts » de Home Assistant envoie l'ordre à l'autoradio, qui ne l'exécute que moteur arrêté.
- **L'autoradio affiche la météo là où est la voiture.** Avec le carnet, le site donne à l'autoradio la température, le temps qu'il fait et, s'il y a lieu, « pluie vers 15 h », à l'endroit où se trouve la voiture (sa position, sinon la fin de son dernier trajet, sinon la maison). Il faut la clé HERE dans les réglages d'Igor ; sans elle, ou si le serveur de la carte ne répond pas dans les 2 secondes, le carnet s'affiche quand même, sans météo. L'application peut aussi connaître le nom du véhicule et ses chiffres d'usine (puissance, couple et leurs régimes), si vous les donnez au déploiement. Essayé avec un serveur de la carte simulé, pas avec la vraie voiture.
- **Un effacement des défauts sans relecture n'invente plus « 0 défaut ».** Si l'autoradio efface les défauts mais n'a pas pu les relire ensuite, il le dit au site sans relevé, et le site n'envoie alors rien à Home Assistant : vos capteurs de défauts gardent leurs dernières valeurs connues au lieu d'afficher une liste vide.
- **Un geste fait avec une horloge fausse n'est plus perdu.** Un autoradio qui démarre sans réseau n'a parfois pas la bonne heure. Un geste du carnet fait à ce moment-là est maintenant daté à l'heure où le site le reçoit, au lieu d'être refusé. Un geste dont l'heure est sûre et qui a plus de 24 heures reste refusé, et l'application vous le dit.
- **L'autoradio affiche le guidage du téléphone.** Quand le téléphone est dans la voiture et calcule un itinéraire, il envoie au site d'Igor le prochain virage, ce qui reste à parcourir, ce qui vient sur la route (radars, stations, bouchons, péages, météo, étapes) et la phrase à dire ; le site le transmet aussitôt à l'autoradio, qui pourra l'afficher et le dire. Depuis l'autoradio, vous pourrez choisir une destination, ajouter une étape, choisir entre les itinéraires proposés et arrêter le guidage : c'est toujours le téléphone qui calcule. **Ce guidage ne va qu'à l'autoradio de la même personne que le téléphone** (celle qui a confirmé les deux appareils) : ni à une tablette, ni à l'autoradio de quelqu'un d'autre, ni à Home Assistant. Le site ne l'enregistre nulle part : il garde seulement la dernière information en mémoire pendant 20 secondes, le temps que l'autoradio se reconnecte, et n'écrit ni position, ni destination, ni phrase dans son journal. Si l'autoradio n'écoute pas, le téléphone le sait et guide lui-même. Tant que le téléphone est dans la voiture, sa position sert aussi à dire où est la voiture (météo de l'autoradio, voiture garée). Essayé sur le banc avec des appareils simulés, pas encore dans la vraie voiture.
- **Seul l'autoradio a ces routes** : un rôle d'appareil marqué « véhicule ». Le téléphone, la tablette et le mur sont refusés. Le site ne garde aucune mesure et n'écrit dans son journal ni mesure, ni défaut, ni trajet, ni position.
- **Les mises à jour depuis l'application** (téléphone administrateur que vous avez confirmé, et lui seul) :
  - **Igor** : l'écran dira la version en service, la version disponible et où en est une mise à jour en cours. Elle se lance en deux temps : « préparer » montre exactement ce qui sera installé (de quelle version à quelle version), puis vous confirmez dans les deux minutes. Igor redémarre ; si la nouvelle version ne se porte pas bien, la machine revient toute seule à la précédente et l'écran le dit. Au plus 3 lancements par heure et 10 par jour, 10 minutes entre deux.
  - **Home Assistant** : la liste des mises à jour disponibles (cœur, système, superviseur, modules, intégrations, appareils), leurs notes de version, et l'installation de celles que vous cochez, avec la même confirmation. La sauvegarde avant installation est proposée quand Home Assistant la propose. L'écran prévient quand une mise à jour redémarre Home Assistant.
  - **L'application** : l'écran dit quand une nouvelle version de l'application est publiée, avec le lien.
  - **Vous êtes prévenu** : une notification sur vos téléphones administrateurs quand une nouvelle version d'Igor ou de l'application sort (une fois par version) et quand Home Assistant a des mises à jour (regroupées) ; et à chaque lancement, une note dans Home Assistant et une notification aux autres téléphones administrateurs, avec le nom de l'appareil qui a lancé.
  - **Un seul chemin, avec confirmation.** Une mise à jour ne peut plus s'installer autrement : ni par une commande ordinaire de l'application ou du site, ni en le demandant à Igor depuis un appareil. Le site lui-même ne touche pas à la machine : il dépose une demande (un identifiant et un numéro de version vérifié), et c'est un petit service de la machine qui fait le travail.
  - **À faire une fois chez vous** : la mise à jour d'Igor depuis l'application demande ce petit service sur la machine d'Igor (il s'installe avec le script de mise à jour habituel) ; sans lui, l'écran s'ouvre quand même, dit « service absent », et la partie Home Assistant fonctionne. Pour la voiture, l'identifiant du relais vers Home Assistant se saisit pendant cette même mise à jour ; il n'est jamais affiché ni écrit dans un journal.
- **Le lieu touché sur la carte : une phrase utile, ou rien.** Quand vous touchez un lieu, la carte n'écrit plus de question à Igor : elle lui envoie ce qu'elle sait du lieu, et Igor regarde ce qu'il sait d'utile à ce moment-là : il ferme dans moins de 45 minutes ou il est fermé, les prochains départs devant une gare ou un arrêt, le prix du carburant devant une station, la pluie annoncée pour un lieu de plein air, le lieu est sur votre trajet en cours, un de vos goûts, votre liste de courses devant un commerce, un rendez-vous qui approche. **S'il n'a rien d'utile à dire, il ne dit rien** et aucune bulle n'apparaît (avant, il commentait chaque lieu). Sur l'autoradio, la phrase est courte. Sur un écran partagé (la tablette, le mur), Igor ne se sert ni de votre mémoire, ni de votre agenda, ni de votre liste de courses. Il ne dit jamais le titre d'un rendez-vous ni un article de la liste. La liste de courses et l'agenda ne servent que si vous les avez désignés au déploiement.
- **Wikipédia en français.** La fiche d'un lieu, d'un sentier et la feuille d'un lieu ouvrent l'article **en français** quand il existe, même si la carte ne connaissait que l'article dans une autre langue. S'il n'existe pas en français, le bouton dit « Wikipédia (en anglais) » (ou la langue trouvée). Les fiches gardent aussi l'accessibilité en fauteuil, « payant », la capacité et les prises des bornes de recharge quand la carte les connaît. Le serveur de la carte doit pouvoir joindre Wikipédia et Wikidata en HTTPS.
- **Retour à l'ancienne palette du thème « Igor ».** La palette « Atelier » annoncée en 0.66.1 ne rendait pas bien sur la vraie carte de Mapbox : elle est retirée. Le thème Igor reprend ses couleurs d'avant (le thème monochrome sombre de Mapbox), et la ligne « palette » du diagnostic disparaît. **Ce qui reste de la 0.66.1** : les épingles d'Igor dans les deux thèmes (« Igor » et « Mapbox »), aux mêmes zooms, avec les mêmes familles ; les étiquettes de lieux de Mapbox restent éteintes.
- **Sécurité** (après une relecture indépendante) : Igor refuse d'installer, d'ignorer ou d'automatiser une mise à jour de Home Assistant d'où que vienne la demande (application, site, tâche planifiée, voix) et renvoie à l'écran « Mises à jour » ; la destination du trajet en cours ne sert à la phrase d'un lieu que pour vous, jamais sur un écran partagé ; les annonces de mises à jour ne vont qu'aux téléphones que vous avez confirmés ; un trajet ou des défauts envoyés avec une horloge fausse sont datés à la réception ; les textes venus de la voiture ne peuvent plus contenir de caractères cachés.
- **Essayé** : les essais écrits du site, dont un essai d'ensemble avec un autoradio, un téléphone administrateur et une tablette devant toutes les nouvelles routes (chacun n'a que les siennes ; aucun identifiant secret ni nom d'entité dans une réponse ou un journal ; jeton faux, périmé, rejoué ou pris par un autre appareil refusé ; l'écran sans le service de la machine) ; le relais de la voiture avec un faux Home Assistant ; les mises à jour avec un faux dossier partagé et un faux Home Assistant ; le lieu touché avec un modèle et des sources simulés ; Wikipédia avec un réseau simulé ; le banc des cartes (vrai moteur Mapbox, données simulées) pour l'ancienne palette, les épingles dans les deux thèmes, le lieu touché et les boutons Wikipédia.
- **Pas essayé** : une vraie voiture et un vrai autoradio ; l'application elle-même (ses écrans arrivent avec sa prochaine version) ; une vraie mise à jour d'Igor sur votre machine, avec son redémarrage et son retour en arrière ; une vraie installation dans Home Assistant ; la vraie carte de Mapbox avec ses tuiles ; le vrai Wikipédia ; le vrai modèle pour la phrase d'un lieu.

## 0.66.1 — Igor Explorer : les lieux, la 2D/3D et les sentiers comme dans le projet d'origine

- **Les épingles d'Igor reviennent avec le thème « Igor ».** Depuis la 0.65, les lieux suivaient un ancien réglage (« Style de la carte ») que le nouveau panneau des calques ne montrait plus : avec le thème Igor, la carte gardait les étiquettes de Mapbox au lieu des épingles. Maintenant : **thème Igor**, les lieux en épingles d'Igor (les neuf familles, leurs couleurs et leurs formes, sur les lieux de Mapbox, dès le zoom 15 ; les points de vue dès le zoom 12, les sommets dès le zoom 11 ; les lieux de la voiture plus gros, et une fois et demie plus gros pendant un trajet en voiture), la police Barlow ; **thème Mapbox**, les mêmes épingles (voir plus bas), avec la police de Mapbox. Les familles se choisissent toujours dans « Lieux ». Le réglage « Style de la carte » des réglages de la carte 3D disparaît : c'est le thème, dans « Calques ».
- **Rien d'autre n'avait changé, et c'est vérifié** : les stations de transport en pastilles à insigne (bus dès le zoom 15), les lignes en couleur avec le calque « Transports en commun », le prix du gazole au-dessus des stations (de près) et le bouton « Stations ».
- **2D et 3D selon le zoom, avec un verrou.** Comme avant : en dézoomant la carte passe à plat, en zoomant elle repasse en 3D. Nouveau : si vous la remettez vous-même à plat (bouton « 3D vue », ou deux doigts), elle **reste en 2D**, même en zoomant, jusqu'à ce que vous dézoomiez jusqu'à la carte à plat puis rezoomiez. Le bouton « 3D vue » a toujours le dernier mot : il montre la vue du moment (2D ou 3D) et la change tout de suite, même de loin. Avant, la 2D choisie au bouton restait pour toujours. Sur l'autoradio (sans ce bouton), rien ne change.
- **Sentiers de randonnée** (« Calques » → « Sentiers de randonnée ») : tous les sentiers balisés d'OpenStreetMap (GR, GRP, PR et chemins locaux), en tracés, partout en France, demandés à la demande et gardés 60 jours. Deux changements : ils **disparaissent quand on dézoome** (sous le zoom 9,5), et un carré demandé juste après un redémarrage du serveur de la carte n'attend plus 4 minutes. Aucun réglage à faire ; le serveur de la carte doit seulement pouvoir joindre Overpass (les trois miroirs habituels) en HTTPS.
- **La voix sur le site.** Le bouton « Voix » propose « Essayer la voix ». Sur le site, la carte dit ses phrases avec la voix d'Igor (demandée au site, si votre rôle peut parler à Igor), sinon avec celle du navigateur. Si rien ne peut parler, l'écran dit pourquoi : rôle sans parole, voix d'Igor non réglée, son refusé par le navigateur, navigateur sans synthèse vocale ou sans voix installée.
- **Le thème « Igor » change de couleurs : la palette « Atelier »** (votre choix du 4 décembre). Toujours noire, mais lisible : les rues en gris clair et les grands axes plus clairs encore sur un bâti éteint, les voies rapides à l'ambre d'Igor, les parcs verts, l'eau bleue, les noms clairs. La carte ne passe plus par le réglage « monochrome » de Mapbox, qui donnait aux arbres la couleur des rues : ils reprennent leur vert. **À vérifier chez vous** : le vert exact des arbres et la couleur de la voie ferrée sont demandés à Mapbox, sans certitude que sa carte les accepte (si elle les ignore, les arbres gardent le vert de Mapbox et le rail sa couleur d'origine). Le diagnostic de la carte a une ligne « palette » qui dit quels réglages la carte a reconnus.
- **Les épingles d'Igor aussi avec le thème « Mapbox »** : mêmes épingles, mêmes zooms d'apparition et mêmes familles dans les deux thèmes ; les étiquettes de lieux de Mapbox ne sont plus affichées. Le thème ne change plus que les couleurs, l'éclairage et la police.
- **La voix d'Igor pour l'application** : l'application peut maintenant demander au site de dire une phrase avec la voix d'Igor (le guidage, « Essayer la voix »), avec le même droit que pour lui parler : un rôle qui parle, un appareil dont quelqu'un répond. Au plus 600 caractères par phrase, 60 phrases par minute et 1 500 par jour et par appareil. Le journal ne garde jamais le texte. Sans voix réglée sur le serveur, l'application est prévenue et peut prendre la voix du téléphone. L'écran de l'application viendra avec sa prochaine version.
- Essayé pour ces trois points : le banc d'essai (les couleurs demandées à la carte, une par une ; les épingles identiques dans les deux thèmes) et les essais écrits du site (droits du téléphone, de la tablette, de l'autoradio ; quota ; pas de voix réglée ; rien du texte dans le journal). **Pas essayé** : le rendu réel des couleurs sur la vraie carte de Mapbox (le banc n'a pas ses tuiles, et l'éclairage de nuit de Mapbox peut assombrir les teintes), la vraie synthèse vocale, l'application elle-même.
- Essayé : le banc d'essai (vrai moteur Mapbox, style vide, données simulées) pour les épingles selon le thème, les zooms d'apparition, les pastilles, le prix du carburant, le passage 2D/3D et son verrou, la voix et ses messages ; les sentiers de bout en bout avec le serveur de la carte lancé ici et Overpass simulé (bouton, attente, tracés GR, GRP, PR et locaux, disparition en dézoomant, carrés gardés) ; les essais écrits du serveur de la carte, de l'intégration et du site. Pas essayé : les vraies tuiles de Mapbox et le vrai Overpass (pas de réseau ici), le son lui-même (pas de sortie audio au banc), un vrai téléphone et l'autoradio.

## 0.66.0 — Les clés des services se saisissent dans « Réglages d'Igor »

- **Une nouvelle page « Réglages d'Igor »** sur le site (`/site/reglages`), avec une première rubrique, « Clés des services » : Mapbox (jeton public et jeton secret), TomTom, HERE, Foursquare, Tavily, PRIM, SNCF et Nextcloud (adresse, utilisateur, mot de passe d'application, dossier des photos), rangées en Carte, Lieux, Transports et Souvenirs. Pour chacune : « réglée » ou « pas réglée », « Remplacer » (champ masqué) et « Effacer » (avec confirmation). On y arrive depuis l'accueil du site et depuis la page « Appareils ».
- **Les clés ne se relisent jamais** : la page, l'application et le journal ne montrent que « réglée » ou non. Une clé changée sert tout de suite, sans redémarrer la carte. Plus besoin de passer par la mise à jour sur le serveur pour les saisir (le script de secours reste possible).
- **Qui peut les changer** : sur le site, le propriétaire (le même droit que la page « Appareils ») ; dans l'application, le téléphone administrateur seulement (l'écran viendra avec la prochaine version de l'application). Jamais la tablette, l'autoradio ni le mur.
- **Chaque changement est tracé** : le journal note « clé TomTom remplacée par … depuis le site » (ou « depuis le téléphone »), et Home Assistant reçoit la même notification, toujours sans la clé.
- Une valeur mal formée est refusée à l'enregistrement et l'ancienne est gardée : sur plusieurs lignes, avec un caractère invisible, de plus de 512 caractères, un jeton public Mapbox qui ne commence pas par « pk. », une adresse Nextcloud qui n'est pas en https.
- Essayé : les essais écrits d'igor-geo (fichier des clés réécrit sans toucher au reste, droits 600, relecture à chaud, valeurs refusées) et du site (droits : invité, tablette, autoradio, mur, téléphone administrateur ; aucune valeur dans les réponses ni le journal) ; igor-geo lancé ici derrière la porte du site, et la page ouverte dans un vrai navigateur (remplacer, refus d'un jeton public sans « pk. », effacer avec confirmation, invité refusé). **Pas essayé** : votre site derrière son portail, la vraie notification dans Home Assistant (simulée ici), l'écran de l'application (pas encore fait), une vraie clé utilisée par un service après changement.

## 0.65.1 — Igor Explorer sur le site : les lieux, les itinéraires et deux thèmes de carte

- **Les lieux s'affichent sur la carte du site, et les itinéraires se calculent.** La page du site appliquait une règle de sécurité faite pour le panneau d'Igor : elle bloquait le moteur de Mapbox, les lieux d'OpenFreeMap et le calcul d'itinéraire gratuit (OSRM). Les pages des tableaux ont maintenant leur propre règle, qui autorise exactement les services dont la carte a besoin, et rien d'autre.
- **Un itinéraire avec la seule clé publique Mapbox** (`pk.`) : sans clé TomTom ni HERE, la carte demande maintenant l'itinéraire à igor-geo, qui le calcule avec Mapbox (avec le trafic en voiture). Si votre clé publique est limitée à l'adresse du site, igor-geo la présente avec cette adresse, comme le fait le navigateur. Si Mapbox refuse la clé, la carte le dit au lieu d'un itinéraire muet. Sans aucune clé, le calcul gratuit OSRM prend le relais, comme avant.
- **Deux thèmes de carte** (Calques → Thème de la carte) : **Igor**, la carte Mapbox aux couleurs d'Igor, toujours en noir ; **Mapbox**, la carte avec ses couleurs d'origine et l'éclairage au choix : Auto (selon le soleil), Aube, Jour, Crépuscule ou Nuit. Les lieux sont affichés dans les deux, et un toucher sur un lieu ouvre sa fiche. Le choix est gardé dans le navigateur.
- **Le fond d'Igor n'est plus un thème** : il revient seulement si Mapbox manque (pas de clé, clé refusée). Si vous l'aviez choisi, la carte passe au thème Igor sur Mapbox ; votre éclairage gardé sert au thème Mapbox. TomTom reste proposé comme fond là où il l'était.
- **Mes trajets** : un rôle du site sans droit aux trajets voit maintenant « votre rôle n'y a pas accès » au lieu de « pas de réseau », et un trajet qu'il enregistre n'attend plus indéfiniment dans le navigateur. Les trajets enregistrés depuis le site sont marqués « site ».
- Essayé : le banc des cartes avec le vrai moteur Mapbox, sous la nouvelle règle de sécurité (et l'ancienne rejouée : Mapbox, les lieux et OSRM y sont bien bloqués), les deux thèmes et leurs captures, l'itinéraire sans clé de trafic ; igor-geo lancé ici avec la porte du site devant lui, et les vrais appels de la carte rejoués (itinéraire en voiture, à pied, en transports, trajets enregistrés puis relus). **Pas essayé** : les vrais services (Mapbox, OpenFreeMap, OSRM : le réseau extérieur est fermé ici, ils sont simulés), une vraie clé publique restreinte, votre site derrière son portail, le rendu réel des couleurs de Mapbox Standard (le banc n'a pas ses tuiles).

## 0.65.0 — Igor Explorer refait : il marche sur le site, prend la DA d'Igor, et l'application a le même en natif

- **Explorer marche enfin sur le site** : l'écran restait noir (la carte croyait Mapbox indisponible, puis TomTom et le fond d'Igor n'avaient rien à montrer). Sans aucune clé, la carte se dessine quand même sur un fond en ligne et dit ce qui manque. Il ne passe plus tout seul en plein écran : seulement avec le bouton « Plein écran ».
- **Fond de carte et éclairage au choix** (Calques) : Mapbox 3D, le fond d'Igor ou TomTom ; éclairage Auto (selon le soleil), Aube, Jour, Crépuscule ou Nuit. La carte Mapbox prend les couleurs d'Igor, de jour comme de nuit. Choix gardés dans le navigateur.
- **La direction artistique d'Igor** (croquis 59) : panneaux sombres, police Barlow, l'œil d'Igor dans « Où allez-vous ? » pour lui parler, point rouge à pied, flèche rouge en voiture, barre du bas Stations · Lieux · Calques · Trajets · Voix, boutons Nord, 3D et ma position.
- **Chercher** : Mes lieux (Maison, Travail, Favoris), douze catégories autour de vous (restaurants, cafés, carburant, recharge, parkings, pharmacies, courses, toilettes, hôtels, points de vue, transports, randos), puis vos résultats.
- **La fiche d'un lieu** : ouvert ou fermé et jusqu'à quand, note, prix, la phrase d'Igor, et Y aller · Appeler · Site · Garder · Partager.
- **Vos lieux gardés sont les mêmes sur le site et sur le téléphone** (rangés par igor-geo, à votre nom ; 200 au plus). Deux noms proches (« Zoé » et « Zoë ») ne partagent plus rien, et un mur ou un autoradio garde ses propres lieux au lieu de voir ceux (et la Maison, le Travail) de l'administrateur qui l'a confirmé. Un fichier de lieux abîmé est mis de côté au lieu d'être écrasé.
- **Le guidage** est rangé comme le croquis : le virage en grand en haut, la vitesse et la limite dessous, l'arrivée, la durée et la distance en bas, et la barre du trajet avec les radars, péages, stations, bouchons et la pluie.
- **Mes trajets** (téléphone et autoradio) et le **mode trajet** (gros chiffres, tracé rouge, « hors ligne » quand le réseau manque) ; la fiche d'une gare avec ses lignes et prochains passages.
- **Ce que la carte demande à Igor sur un lieu, une gare, une randonnée ou les lieux autour ne passe plus par une vraie conversation avec lui** : ces informations viennent du web (OpenStreetMap, Foursquare, recherche web) et n'importe qui peut y glisser une fausse consigne. Igor en dit maintenant quelques mots sans aucun outil (il ne peut rien allumer, rien chercher, rien envoyer), sans rien garder ni dans sa mémoire ni dans votre conversation, et au plus 30 fois par minute. Dans Home Assistant comme sur le site ; l'application Android utilisera la même porte.
- **À faire de votre côté** : le jeton public Mapbox (`pk.`) avec `cles-geo.sh` ; la clé TomTom si vous voulez ce fond ; le fond d'Igor ne se dessine que si ses tuiles sont téléchargées dans igor-geo.

## 0.64.0 — Igor agit sur votre téléphone, l'autoradio le pilote, et l'application dessine toutes ses cartes

- **Igor peut se servir de votre téléphone** (avec la prochaine version d'Igor pour Android) : chercher un contact et son numéro, appeler, répondre ou raccrocher, lire et envoyer un SMS, lire vos dernières notifications (« quelle est ma dernière notif WhatsApp ? ») et y répondre, lancer un minuteur ou régler un réveil, passer en vibreur ou en silencieux, lire et remplir votre agenda, piloter la musique, allumer la lampe, ouvrir une application, vous envoyer un lien ou un texte, et dire où est votre téléphone. Chaque capacité s'allume à part dans l'application ; Igor ne voit que celles que vous avez allumées. Home Assistant n'est plus sur ce chemin : l'IA parle à Home Assistant pour la maison, et à l'application pour le téléphone.
- **Un appel, un SMS et une réponse à une notification demandent toujours votre « oui »** : Igor montre exactement ce qu'il va faire, et n'agit qu'après un vrai « oui » (« oui », « vas-y », « d'accord »). Jamais depuis une tâche programmée. Le téléphone en garde une trace en notification, et limite les envois (10 par heure) et les appels (5 en 10 minutes) ; Igor ne passe pas d'appel d'urgence.
- **Seul vous** avez ces outils : depuis votre téléphone, ou depuis votre compte sur le site. Pour la voix de la maison, il faut déclarer vos utilisateurs de Home Assistant dans `PHONE_TOOLS_USERS` (fichier d'environnement d'Igor) ; sans cela, la voix ne touche pas au téléphone.
- **Ce qu'Igor lit sur le téléphone n'entre ni dans sa mémoire, ni dans ses journaux, ni dans les données d'entraînement.** Après une telle lecture, Igor ne peut plus, dans la même réponse, chercher sur le web, programmer une tâche, envoyer une notification ni toucher à la serrure ou à l'alarme (un SMS piégé ne peut pas le faire agir).
- **L'autoradio devient la télécommande du téléphone** : qui appelle, répondre, raccrocher, appeler un contact (en deux temps), derniers appels, musique. Seulement quand le téléphone est dans la voiture (déclencheur « voiture » de l'application). **Le son de l'appel reste sur le Bluetooth de l'autoradio** : une application ne peut pas relayer l'audio d'un appel.
- **Le téléphone prévient Igor** quand il monte en voiture, se branche, rejoint le Wi-Fi de la maison, arrive ou part : quatre capteurs `binary_sensor.igor_telephone_*` dans Home Assistant, pour vos automatisations. Ne vous en servez pas pour la sécurité (désarmer l'alarme…) : c'est le téléphone qui le dit.
- **Gérer les appareils depuis l'application** (téléphone administrateur, verrou de l'application redemandé à chaque geste) : liste, ajout d'une tablette ou d'un autoradio, confirmation, déverrouillage, révocation, essai. Les rôles administrateurs ne s'appairent que depuis la page Appareils du site, et chaque geste fait depuis l'application vous est signalé dans Home Assistant.
- **Toutes les cartes dans l'application** : le site donne maintenant aux applications les réponses des services de lecture (journal, actualités, notifications, DNS, réseau, wi-fi), l'historique, les statistiques, les images des caméras et le registre des entités, chacun selon les droits du rôle. Le compte Home Assistant du site doit être administrateur pour les cartes système, comme sur le site.
- **Sur le site, deux boutons en bas à gauche des pages** : « Carte » ouvre Igor Explorer (le tableau `igor-gps`, désormais dans les tableaux du propriétaire et du téléphone), « Appareils » ouvre la page d'appairage. Ils n'apparaissent que pour les rôles qui y ont droit.
- **Rôles** (`maj-site.sh`) : le téléphone a les mêmes tableaux que vous sur le site ; l'autoradio passe au niveau de carte « carte » (il n'affiche jamais de carte) et devient télécommande.
- Une relecture de sécurité indépendante a été faite sur le serveur et sur l'application ; ses constats sont corrigés.
- Essayé : toute la suite du serveur (1 562 essais, dont une centaine de nouveaux : réponses d'un autre appareil refusées, délais, tailles, droits de chaque rôle, confirmations, vie privée). **Pas encore essayé** : avec un vrai téléphone (permissions, vrais appels et SMS), le vrai autoradio, votre Home Assistant.

## 0.63.0 — igor-geo : la carte d'Igor ne passe plus par Home Assistant sur le site

- **Un nouveau service, igor-geo**, porte tout ce qu'Explorer demandait à Home Assistant : fonds de carte (Mapbox, TomTom, la carte de secours, les cartes hors ligne), lieux, sentiers, transports, souvenirs, itinéraires, trafic, HERE, la voiture et sa météo. Il tourne dans la même image qu'Igor, comme un conteneur à part, et garde lui-même les clés : elles ne vont jamais au navigateur.
- **Mapbox et sa 3D** : la carte reçoit seulement le jeton public `pk.` que vous aurez restreint aux adresses d'Igor (option `mapbox_public_token`), et seulement après la porte d'Igor. Le jeton secret reste dans igor-geo.
- **Le site est la seule porte vers igor-geo** : `/site/geo/` pour le navigateur (derrière le portail) et `/site/app/geo/` pour les applications signées. Chaque rôle reçoit un droit `geo` : `none` (par défaut, rien), `carte` (voir la carte) ou `tout` (avec les souvenirs, la voiture, les cartes hors ligne et les trajets). Un rôle `carte` ne sait rien de la voiture (ni sa position, ni sa destination, ni sa météo) et ne peut pas changer son guidage ; ses recherches payantes (HERE, Foursquare, TomTom…) sont plafonnées à 300 par heure, pour qu'un invité n'épuise pas les quotas de la maison.
- **Les trajets sont gardés** : le téléphone sur son socle et l'autoradio pourront y envoyer leur tracé (la prochaine version d'Igor pour Android). Un trajet du téléphone couvert par celui de l'autoradio n'apparaît qu'une fois.
- **Sur le site, Explorer garde la destination, le virage et la voix dans igor-geo** au lieu des `input_text` de Home Assistant. Dans les tableaux de Home Assistant, rien ne change.
- Restent dans Home Assistant : « Partir à l'heure », la carte des trajets de l'administrateur, le suivi en direct du téléphone, et les cartes du mur et du système.
- À faire chez vous : la mise à jour du site (`maj-site.sh`) crée le conteneur `igor-geo` et son secret, et un script vous demande les clés sans les afficher. Sans igor-geo, la carte du site répond « carte indisponible » ; le reste du site marche comme avant.
- Une relecture de sécurité indépendante a été faite ; ses constats sont corrigés (dont la position de la voiture, qu'un rôle `carte` pouvait déduire des distances d'une recherche).
- Essayé : 92 essais d'igor-geo avec de faux services extérieurs (aucun vrai réseau), 27 essais nouveaux pour la porte du site, toute la suite du serveur et de l'intégration. **Pas encore essayé** : le vrai igor-geo avec vos clés, Nginx, la carte dans un vrai navigateur sur le site.

## 0.62.82 — Les boutons de la tablette répondent tout de suite

- **Un toucher sur la tablette n'attend plus Home Assistant** : une fois par minute, une commande attendait que le site relise tous les tableaux de bord (jusqu'à plusieurs secondes). Le site répond maintenant avec la copie qu'il garde et la relit derrière. Après un enregistrement dans l'éditeur, il attend toujours la nouvelle version.
- Va avec la version suivante d'Igor pour Android, qui corrige de son côté le projecteur qui ne s'allumait ni ne s'éteignait et le ventilateur lent à répondre.
- Essayé : les essais du site, dont un nouveau qui rejoue chaque bouton d'un tableau de tablette (lumières, scène, enceinte, projecteur et ses réglages, ventilateur et ses réglages, volet, aspirateur) : tous passent. Pas encore essayé sur votre site ni sur la vraie tablette.

## 0.62.81 — Igor parle à l'application : notifications, ordres, et la position du téléphone pour l'autoradio

- **Les notifications d'Igor arrivent aussi dans l'application** (rappels, veille de la maison, notifications qu'il envoie lui-même), sur les appareils dont le rôle porte `"notify": true` dans le fichier des rôles. Le canal habituel ne change pas : si l'application ne répond pas, la notification habituelle part quand même.
- **Ce que l'application n'a pas reçu l'attend** : à la reconnexion, le site renvoie les notifications de moins de 24 heures et les ordres de moins de 2 minutes qu'elle n'a pas encore acquittés (200 au plus par appareil). Un appareil retiré perd sa file.
- **Des ordres vers les appareils** : allumer ou éteindre l'écran, régler la luminosité, revenir à l'accueil, faire sonner (pour retrouver le téléphone), ouvrir la conversation ou un tableau. Une liste fermée : rien d'autre n'est accepté.
- **La position du téléphone peut être relayée à l'autoradio** : un rôle avec `"sendPosition": true` envoie sa position (une toutes les 5 secondes au plus), et un rôle avec `"positions": ["telephone"]` la reçoit (jamais l'appareil qui l'envoie). Les deux sont éteints par défaut.
- **Pour vos automatisations**, l'API d'Igor (avec son jeton) a trois nouvelles adresses : `POST /api/devices/notify` (`to` : un rôle, un appareil ou `all` ; `title`, `text`), `POST /api/devices/order` (`to`, `kind`, `value`) et `GET /api/devices/positions`. Home Assistant n'est pas modifié.
- **Page « Appareils » du site** : chaque appareil actif montre sa batterie, son écran et l'âge de sa dernière position (jamais l'endroit), et un bouton **« Envoyer un essai »** lui envoie une notification d'essai.
- Le journal ne garde ni le texte des notifications ni les positions.
- Essayé : les essais du site et de l'API (41 nouveaux, dont les demandes piégées refusées : positions hors bornes, ordres inconnus, acquittement des messages d'un autre appareil, appareil retiré). Pas encore essayé avec la vraie application (elle arrive dans la prochaine version d'Igor pour Android), ni sur votre site ; le bouton de la page n'a pas d'essai dans le navigateur.
- **Plus de tuiles blanches** (thème « Igor Sobre ») : une tuile allumée prend sa couleur, comme sur le tableau d'avant. Une lampe prend la couleur de sa lumière, un lecteur le violet, un volet le vert, un interrupteur l'ambre, une scène le bleu (croquis 54, choix B).
- **L'œil d'Igor quitte le coin de l'écran** : il est au milieu d'une fine barre en bas de la page, qui ne recouvre plus les tuiles. Le tableau se raccourcit d'autant, y compris sur la tablette qui n'a pas d'autre barre.
- **Le nouveau logo partout** (l'anneau rouge et sa pupille, comme l'application) : l'onglet du navigateur, les icônes de l'écran d'accueil, la barre du haut, le panneau de conversation et les cartes. L'ancien logo, avec sa barre, est retiré.
- Essayé : le banc d'essai des cartes, une capture de la barre du bas avec les tuiles allumées, l'essai des tuiles selon la largeur. Pas encore vu sur votre site.

## 0.62.80 — Une carte « Son du salon » ; la radio depuis la tablette

- **Nouvelle carte « Son du salon »** (`custom:igor-sound-card`) : le curseur du volume de la télé, le bouton Bluetooth (allumé ou éteint), « Appairer » un casque, « Déconnecter », et l'appareil connecté. Elle se pose sur n'importe quel tableau, sans réglage (elle prend les cinq entrées de la 0.62.79). Le volume part quand vous lâchez le curseur, pas pendant que vous le glissez.
- **La tablette et le téléphone peuvent lancer les favoris de la carte musique** (FIP, France Inter, une liste Deezer…) : seulement ceux écrits dans une carte musique de leurs vues, sur le lecteur de cette carte, exactement tels qu'écrits. Une autre adresse, un autre lecteur ou un réglage de plus est refusé.
- Essayé : les essais du site (210), dont les demandes piégées refusées, et la carte au banc d'essai (13 vérifications, capture). Pas encore essayé sur votre site ni sur la vraie tablette.

## 0.62.79 — Le volume de la télé et le Bluetooth depuis tous les écrans ; les sources du projecteur à vos noms

- **Une nouvelle commande de l'oreille, `run.sh son`** (service `igor-sound`), pour la machine qui joue le son de la maison : le volume de la télé et le Bluetooth se règlent depuis n'importe quel écran, par cinq entrées de Home Assistant que toutes les cartes savent afficher : `input_number.volume_tele` (0 à 100), `input_boolean.bluetooth` (allumé ou éteint), les boutons `input_button.bluetooth_appairer` et `input_button.bluetooth_deconnecter`, et `input_text.bluetooth_appareil` qui montre l'appareil connecté (ou « aucun »).
- **La carte son ne bouge plus** : le volume de la télé est celui de la boucle qui l'amène aux enceintes. S'il est changé ailleurs (pavucontrol), l'entrée de Home Assistant suit.
- **« Appairer »** cherche pendant 2 minutes et prend le premier casque, écouteur ou haut-parleur qui se présente, l'approuve et le connecte. Tout appareil qui se dit aussi clavier ou souris (même déguisé en casque) est refusé, et retiré s'il se révèle tel après l'appairage. Conseillé : démarrer le Bluetooth de la machine du son sans la prise en charge des claviers et souris (voir le guide). **« Déconnecter »** déconnecte les appareils audio.
- Un compte Home Assistant non administrateur suffit. Les noms des entrées se changent dans `[sound]` de la configuration de l'oreille. Les autres commandes de l'oreille ne changent pas.
- Essayé : les essais de l'oreille (avec de faux pactl, bluetoothctl et Home Assistant), et le réglage du volume sur un vrai PipeWire 1.0 avec une boucle de test. Pas encore essayé sur votre machine du son ni avec un vrai casque Bluetooth.
- **La tablette des interrupteurs peut appuyer sur les boutons posés dans sa vue** (par exemple « Bluetooth appairer ») et régler le volume de la télé, comme pour les scènes : seulement ce que vous y avez mis, jamais un autre bouton de la maison.
- **Dans l'éditeur du site** (✎ Modifier), une tuile de lecteur (projecteur, télé, enceinte) a un bouton **« Sources affichées »** : vous gardez seulement les sources utiles et leur donnez votre nom, par exemple `HDMI 1=Shield; HDMI 2=PS5`. L'application du téléphone ne montrera alors que ces sources, sous ces noms. « - » remet toutes les sources.
- Essayé : les essais de l'éditeur (28), dont les noms piégés refusés. Le bouton de la page n'a pas d'essai dans le navigateur ; pas encore essayé sur votre site.

## 0.62.78 — L'écran du mur obéit, sans réglage à toucher

- **Les ordres de l'écran du mur marchent toujours**, que l'affichage de la voix soit allumé ou non dans les réglages d'Igor. Avant, sans cette option, l'écran n'obéissait pas, sans rien dire, et son état n'apparaissait pas dans Home Assistant.
- Essayé : les essais de l'intégration. Pas encore essayé sur votre Home Assistant.

## 0.62.77 — L'écran du mur obéit dès le premier ordre

- L'entité `sensor.igor_screen_ordre` existe dès le démarrage de Home Assistant (avant, elle n'apparaissait qu'au premier ordre, et ce premier ordre était ignoré par le mur). Rappel : la partie « écran » de l'intégration n'est active que si l'affichage de la voix est allumé dans les réglages d'Igor.
- Essayé : les essais de l'intégration et de l'oreille. Pas encore essayé sur votre Home Assistant.

## 0.62.76 — Les noms de vos appareils dans ce qu'Igor a fait ; des tuiles à la bonne taille sur tous les écrans

- **Les étiquettes de ce qu'Igor a fait** (« Salon · allumé ») portent toujours le nom que vous avez donné dans Home Assistant, jamais un identifiant technique (« light.… »). Quand Home Assistant ne dit rien de l'appareil après l'ordre, Igor va chercher son nom, et dit l'action en mots (« Volet · fermé », « film · lancé »).
- **Les tuiles s'adaptent à la largeur de l'écran** : sur un ordinateur, elles ne s'étirent plus en longues colonnes ; il y en a davantage par ligne (chacune entre 100 et 220 px de large, à peu près carrée). Sur un téléphone, 3 par ligne, comme avant. Le mur garde ses 6 tuiles par ligne.
- **L'écran du mur obéit sans compte administrateur** : Home Assistant ne laisse qu'un administrateur écouter les ordres `igor_screen` et écrire l'état de l'écran ; le compte du mur, volontairement, n'en est pas un. L'intégration recopie maintenant chaque ordre dans `sensor.igor_screen_ordre` (que tout compte peut surveiller) et offre `nives.screen_state` pour que l'écran publie son état. Vos automatisations ne changent pas. Il faut aussi mettre à jour l'oreille sur le mur.
- Essayé : les essais du serveur (1 373) et la carte de tuiles dans un vrai navigateur, à 390, 820, 1280 et 1440 px de large. Pas encore vu sur votre écran.

## 0.62.75 — Modifier vos tableaux depuis le site ; l'accueil selon l'écran

- **Un bouton « ✎ Modifier »** en bas à gauche des pages de `igor-pc` et `igor-admin` ouvre l'éditeur du tableau affiché : ses vues en onglets, ses colonnes et ses cartes. On monte, descend, change de colonne ou retire une carte ; on ajoute une tuile en cherchant parmi toutes les entités de Home Assistant ; on renomme une tuile, change son icône ; on ajoute une ligne, une carte, une vue. **« Annuler »** revient en arrière, **« Terminé »** ramène au tableau.
- **Le bac « À ranger »** (pastille orange) propose ce qui vient d'apparaître dans Home Assistant ; « Ajouter » le pose dans la vue suggérée, « Ignorer » le fait disparaître pour de bon.
- **L'accueil choisit selon l'écran** : `igor-pc` sur un ordinateur, `igor-admin` sur un téléphone. Le bouton « Version téléphone / Version ordinateur » passe de l'un à l'autre, et le navigateur s'en souvient.
- Les cartes réseau, Proxmox, actualités… se déplacent et se retirent ; leurs réglages se font toujours dans Home Assistant. Le glisser-déposer viendra plus tard (des boutons pour l'instant, utilisables au doigt).
- Essayé dans un vrai navigateur, contre un site simulé (24 contrôles). Pas encore essayé contre votre Home Assistant.

## 0.62.74 — L'éditeur des tableaux (côté serveur)

- **Le site sait modifier vos tableaux** `igor-pc` et `igor-admin` par petits gestes : ajouter une tuile, une ligne, une carte ou une vue, déplacer, renommer, changer une icône, retirer. Chaque modification est enregistrée dans Home Assistant et vue aussitôt par tous les écrans.
- **Rien n'est écrasé** : si le tableau a changé ailleurs entre-temps (depuis le téléphone, par exemple), la modification est refusée et l'écran recharge la version du moment. **« Annuler »** remet la version précédente (les 30 dernières sont gardées).
- **Le bac « À ranger »** propose ce qui est apparu dans Home Assistant depuis sa mise en service, avec la vue où le poser ; ce que vous ignorez ou posez n'y revient pas. Les milliers d'entités déjà là n'y entrent pas, ni les entités techniques.
- **Un compte Home Assistant à part, administrateur, sert seulement à enregistrer** (et à lire le registre des entités pour le bac) ; le site garde son compte de lecture non administrateur. Sans ce compte, l'éditeur reste éteint et rien ne change.
- Qui peut modifier : vous sur le site, et le téléphone administrateur ; ni la tablette, ni l'autoradio.
- **Les pages pour modifier** (sur le site et dans l'application) viennent ensuite ; cette version prépare le serveur.
- Testé par une quarantaine d'essais avec un Home Assistant simulé. Pas encore essayé avec le vrai Home Assistant (en particulier l'enregistrement et la lecture du registre avec le compte d'écriture).

## 0.62.73 — Le téléphone administrateur, la tablette des interrupteurs

- **Le téléphone peut devenir administrateur** : avec le droit `admin` sur son rôle, il lit et commande ce que vous commandez sur le site (sauf arrêter ou redémarrer Home Assistant, toujours refusé), et Igor lui répond sans restriction, comme à vous.
- **La tablette commande ce qu'elle montre** : son rôle désigne une ou des vues (`views`) ; elle lit et commande exactement les appareils de ces vues (ce qu'une carte affiche, pas ce qu'elle cite dans une condition ou une action), jamais une serrure ni l'alarme. Ajoutez une tuile à la vue, la tablette peut s'en servir. **Attention : une scène posée sur la vue fait tout ce qu'elle contient** ; n'y mettez pas une scène qui déverrouille ou désarme.
- **Aucun appareil ne désarme par la voie ordinaire**, téléphone administrateur compris : le désarmement passe seulement par son code, compté (trois essais).
- **Le flux en direct prévient l'application quand Home Assistant revient** (après une mise à jour) : elle relit tout, les changements faits pendant la coupure ne sont pas perdus.
- **L'application reçoit vos tableaux** (avec leurs icônes), **Igor lui répond avec des cartes** de ces tableaux, comme sur le site, **sa voix est transcrite par le site** (la même transcription que sur l'ordinateur), et **elle est prévenue en direct** de chaque changement d'état, au lieu de tout relire toutes les 30 secondes.
- Pour l'autoradio, rien ne change.
- Testé par une cinquantaine d'essais de plus, avec de vraies signatures et un Home Assistant simulé. Pas encore essayé avec l'application ni à travers le tunnel (le flux en direct, en particulier).

## 0.62.72 — Rien ne change pour vous

- Les essais de la porte des applications utilisaient des adresses Internet réelles comme exemples ; elles sont remplacées par des adresses réservées à la documentation, et la vérification du contenu public du dépôt repasse.

## 0.62.71 — Parler à Igor depuis un appareil appairé, sans lui ouvrir la maison

- **Une application appairée peut parler à Igor** (par écrit pour l'instant), si son rôle le permet (`"talk": true`). Igor lui répond en connaissant vos souvenirs, dans un fil à part qui ne se mêle pas à vos conversations.
- **Igor ne fait jamais plus pour un appareil que ce que l'appareil peut faire lui-même.** Dans ces tours, il n'a qu'une courte liste d'outils : lire et commander ce que le rôle de l'appareil liste (lampes, volets, musique…) et une recherche sur Internet. Pas d'itinéraire de la voiture pour l'instant, pas de rappel, de script, de scène, d'automatisation, de serrure, d'alarme, de configuration, de caméra, de fichier, de tâche différée ; il ne retient et n'oublie aucun souvenir. Un téléphone peut être volé déverrouillé : le reste se fait sur le site, derrière votre clé de sécurité, ou à la maison.
- **Un nouveau réglage, `DEVICE_PROTECTED_ENTITIES`** : ce qu'aucun appareil ne touche en passant par Igor, même si son rôle le liste. Il sert quand l'alarme est un simple interrupteur virtuel, ou pour un portail. Si la liste est mal écrite, les appareils ne peuvent pas parler à Igor et le journal le dit.
- **Un appareil pose au plus 12 questions par minute et 300 par jour.**
- **Dans tous les cas** (plus seulement pour les appareils) : quand Igor lit un fichier de configuration, les valeurs des clés finissant par `code` ou `pin` (`disarm_code`…) sont masquées.
- Rien d'autre ne change pour la voix à la maison, le site ni le fil.
- **Igor ne sait de la maison, dans ces tours, que ce que le rôle lit** : ni le plan des pièces, ni la liste des scripts ne lui sont donnés. Le fil d'un appareil ne peut pas être repris depuis le panneau.
- **Relu deux fois par un relecteur indépendant** : la première lecture a trouvé trois contournements d'une liste de refus, remplacée par cette liste d'autorisation ; la seconde n'a plus trouvé de chemin vers l'alarme, et ses remarques restantes sont corrigées. Chaque contournement trouvé est devenu un essai.
- Testé par une trentaine d'essais. Pas encore essayé avec un vrai modèle ni une vraie application.

## 0.62.70 — Le site : la porte des applications (fermée tant que vous ne l'ouvrez pas)

- **Rien ne change tant que deux réglages ne sont pas faits** : le nom public du site (`SITE_PUBLIC_HOST`) et, sur le serveur d'entrée, le passage de `/site/app/` sans la porte. Sans eux, cette partie n'existe pas.
- **Ce qu'une application appairée pourra faire** : s'appairer avec le code de la page « Appareils », lire ce que son rôle lit, commander les appareils courants de son rôle (lampes, prises, volets, chauffage, musique…), et **désarmer l'alarme avec son code numérique** si son rôle en a le droit.
- **Le code de l'alarme** : tapé à chaque fois, envoyé dans une demande signée, vérifié par Home Assistant seul ; le site ne le garde pas et ne l'écrit dans aucun journal. Trois codes faux bloquent ce téléphone jusqu'à ce que vous le rétablissiez sur la page « Appareils ». Chaque essai est tracé.
- **Ce qui est refusé, et essayé** : toute demande non signée, y compris avec les en-têtes de la porte écrits à la main ; un appareil pas encore confirmé ou retiré ; une demande modifiée, rejouée ou signée pour une autre adresse ; l'alarme, les serrures, les scripts et les services interdits par la voie ordinaire, même si le rôle les liste ; lancer un média depuis une adresse quelconque ou viser d'autres enceintes ; toute adresse tordue (« .. », « % ») qui viserait une autre partie du serveur.
- **Pas encore là** : parler à Igor depuis une application, et l'envoi des mesures de la voiture.
- **Vous êtes prévenu** dans Home Assistant quand l'alarme est désarmée depuis un téléphone, et quand un téléphone se bloque après trois codes faux. Si Home Assistant est lui-même fermé pour dix minutes après trop d'essais (les siens), le bon code n'est pas compté comme une erreur.
- **Relu par un relecteur indépendant avant publication** : aucun moyen trouvé d'entrer sans la clé d'un appareil ; cinq durcissements demandés, tous faits et essayés.
- Testé par 36 essais avec de vraies signatures, contre un Home Assistant simulé, et le réglage du serveur d'entrée sur un vrai Nginx de banc. Pas encore essayé avec une vraie application ni sur le serveur d'entrée réel.

## 0.62.69 — Le site : la page « Appareils » (derrière la porte)

- **Une nouvelle page du site, « Appareils »**, pour le rôle qui la reçoit (`"pages": ["appareils"]`), donc derrière la porte et votre clé de sécurité. Vous y ajoutez un téléphone ou un autoradio : un nom, un rôle, et la page affiche un code valable cinq minutes, à saisir dans l'application.
- **Vous confirmez vous-même chaque appareil** : il apparaît « en attente » avec une empreinte, à comparer à celle que l'application affiche. Tant que vous n'avez pas confirmé, il ne peut rien faire.
- **Vous retirez un appareil d'un bouton** (perdu, volé, vendu), et vous **rétablissez le code de l'alarme** d'un téléphone bloqué après trois codes faux.
- La page ne montre jamais de clé ; le code d'appairage n'est écrit dans aucun journal ; chaque geste est tracé avec votre nom.
- **Les applications n'existent pas encore**, et rien de ce qu'elles appelleront n'est en service : cette page se prépare à les recevoir.
- Testé par 6 essais de la page côté serveur et un passage dans un navigateur, avec des appareils simulés.

## 0.62.68 — Préparation : les appareils appairés (rien n'est encore en service)

- **Rien ne change pour vous dans cette version.** Elle pose la première brique des applications Android : le registre des appareils appairés et la vérification de leurs demandes signées. Ce code n'écoute pas le réseau et n'est branché à rien.
- **Le principe** : un téléphone ou un autoradio est appairé une fois (un code à usage unique, puis votre confirmation), et signe ensuite chaque demande avec une clé qui ne sort jamais de lui. Le site ne garde que sa clé publique : rien de ce qu'il stocke ne permet de se faire passer pour un appareil.
- **Ce qui est refusé, et essayé** : une demande rejouée, y compris après un redémarrage du site ; une horloge trop décalée ; une demande modifiée après signature ; un appareil retiré ou pas encore confirmé ; l'alarme, les serrures et tout ce qui peut lancer autre chose (script, scène, bouton) par la voie ordinaire ; un quatrième essai du code de l'alarme après trois codes faux, même lancés en même temps.
- Relu deux fois par un relecteur indépendant (la conception, puis le code) ; ses constats sont corrigés. Testé par 26 essais. **Rien n'est exposé : la route qu'appelleront les applications viendra en dernier.**

## 0.62.67 — Une nouvelle carte : le plan de la maison en volumes

- **`custom:igor-plan-card`** : le plan de la maison vu de trois quarts, une pièce par volume bas et translucide, numérotée et nommée.
- **Une pièce s'éclaire quand sa lumière est allumée.** Un toucher sur la pièce bascule sa lumière ; un appui long ouvre ses réglages (intensité, couleur).
- **Le volet** se dessine sur sa fenêtre et descend quand il se ferme.
- Une pièce sans rien de connecté est dessinée, plus discrète, et ne réagit pas au toucher.
- Le plan se décrit dans la carte : le contour de chaque pièce en points, sa lumière, sa hauteur si elle diffère. La page qui permettra de le modifier à la souris ou au doigt viendra ensuite.
- **Légère par construction** : un seul dessin immobile de quelques dizaines de formes ; seule la couleur d'une pièce change.
- Testé par un essai automatique de la carte (`node cards/test/plan.mjs`, 10 contrôles) et sur le banc. **Non testé sur le Raspberry Pi du mur ni avec les vraies lumières.**

## 0.62.66 — Le mur : une phrase écrite par Igor, et le compte à rebours de la clé

- **La phrase de la veille peut être écrite par Igor.** Toutes les quelques minutes, le petit modèle lit quelques lignes sur la maison (la météo et ses prévisions, ce qui est ouvert ou allumé, le moment de la journée) et écrit **une** phrase courte, publiée dans l'entité `sensor.igor_phrase`. La carte de veille l'affiche parmi ses phrases : `phrases: [{ entity: sensor.igor_phrase, text: "{}" }]`. Igor ne fait qu'écrire cette phrase : aucune action, aucun outil. Si le modèle ne répond pas, la dernière phrase reste.
- **À activer sur un seul Igor**, par le réglage `STANDBY_PHRASE_MINUTES` (par exemple 15) ; éteint par défaut. L'entité se choisit par `STANDBY_PHRASE_ENTITY`. Ces lignes sur la maison partent au modèle configuré (Mistral aujourd'hui), comme pour la veille de la maison.
- **Le compte à rebours** : une chose surveillée par la carte de veille peut afficher le temps qui reste, par exemple à la clé retirée : `countdown: 5` et `text: "Clé retirée : l'écran s'éteint dans {}."` donnent « … dans 4 min 12. », qui descend chaque seconde. La carte n'éteint rien elle-même : c'est Home Assistant qui éteint l'écran.
- Testé par les essais du serveur (8 nouveaux) et l'essai automatique de la carte (26 contrôles). **Non testé avec le vrai modèle ni sur le Raspberry Pi du mur.**

## 0.62.65 — Le mur : la nuit, et ce qui ne peut pas attendre

- **La nuit** (`night:` sur la carte de veille). Quand toutes les lumières que vous nommez sont éteintes, ou entre deux heures données, il ne reste que l'heure, très sombre ; le reste s'efface en quelques secondes, jamais d'un coup. **Si quelqu'un passe** (un capteur de présence, `presence:`) **ou touche l'écran**, la veille complète revient, puis s'éteint de nouveau au bout de trente secondes (`wake_seconds:`).
- **Ce qui ne peut pas attendre** (`alerts:`). La sonnette, l'alarme, une fuite : le cadre de l'écran s'allume en rouge, bat une fois, et l'alerte prend tout l'écran avec son titre, l'image d'une caméra si vous en donnez une, et vos boutons (« Ouvrir le portail »…). « Ignorer » la referme ; elle ne revient qu'à la prochaine fois.
- Sans ces deux réglages, la carte se comporte comme avant.
- Sur le site, un bouton d'alerte n'agit que si le rôle de l'écran a le droit de commander l'appareil. L'image de la caméra est une image fixe, rafraîchie quand Home Assistant la renouvelle, pas un flux vidéo.
- Avec cette version, sept des huit comportements retenus pour le mur sont codés ; il reste l'affichage sans voix, qui attend l'oreille et le modèle local.
- Testé par l'essai automatique de la carte (`node cards/test/veille.mjs`, 22 contrôles) et sur le banc. **Non testé sur le Raspberry Pi du mur, ni avec une vraie sonnette ou un vrai capteur de présence.**

## 0.62.64 — Le site : l'écran qui répond s'anime

- **Rien ne change pour l'add-on.**
- **Quand Igor écoute, on le voit** : des barres suivent votre voix sous son œil.
- **La question et la réponse s'écrivent mot à mot**, au lieu d'apparaître d'un bloc.
- **Les cartes se composent** : elles arrivent l'une après l'autre, et un filet en bas de l'écran montre le temps restant avant le retour à la page d'avant.
- **Une seconde demande réorganise l'écran** au lieu de tout effacer : les cartes restent, atténuées, pendant qu'Igor réfléchit ; celles qui servent encore glissent à leur nouvelle place, les autres partent, et la nouvelle est cernée un instant pour qu'on voie laquelle vient d'arriver.
- Les mouvements se coupent sur un appareil réglé pour réduire les animations.
- Ce sont les comportements 3 à 5 des huit retenus pour le mur ; restent l'affichage sans voix, l'alerte et la nuit.
- Testé par un essai automatique de la page dans un navigateur (`node scripts/essai-ecran-igor.mjs`, Igor simulé) et sur le banc du site avec les vraies cartes. **Non testé avec un vrai micro ni le vrai Mistral**, ni sur le Raspberry Pi du mur.

## 0.62.63 — Le mur en veille prend vie

- **La veille bouge, à peine.** L'ensemble dérive de quelques pixels par minute, pour ne pas marquer l'écran ; l'œil d'Igor respire doucement.
- **La phrase alterne.** « Tout va bien à la maison » laisse la place, tour à tour, aux phrases que vous donnez à la carte (`phrases:`), par exemple « Demain : 3° le matin. » ; chacune reste huit secondes (`phrase_seconds:`). Une phrase dont la donnée manque n'est pas affichée.
- **Un fait qui change se voit, sans clignoter.** Quand un chiffre change (un retard de train, la température), il roule une fois et un trait se tire sous sa ligne, puis s'efface.
- **Quand quelque chose ne va pas**, la phrase le dit et ne tourne plus : « La clé n'est pas sur son socle. » S'il y a plusieurs choses, « À regarder à la maison. » avec le détail dessous, comme avant.
- Les mouvements se coupent sur un appareil réglé pour réduire les animations.
- Ce sont les deux premiers des huit comportements retenus pour le mur ; l'écoute, les fenêtres qui se composent, l'affichage sans voix, l'alerte et la nuit viendront ensuite.
- Testé par un essai automatique de la carte dans un navigateur (`node cards/test/veille.mjs`) et sur le banc. **Non testé sur le Raspberry Pi du mur** : la fluidité y reste à constater.

## 0.62.62 — Le site : une mise à jour n'est plus masquée par un cache

- **Rien ne change pour l'add-on.**
- **Après une mise à jour du site, les écrans chargent tout de suite les nouvelles cartes.** Jusqu'ici, un écran pouvait garder l'ancien fichier de cartes et afficher « carte pas encore sur le site » pour une carte pourtant livrée ; il fallait vider le cache du navigateur à la main (vu sur le mur). La page demande maintenant ses fichiers avec le numéro de version dans leur adresse.
- Testé par les essais du serveur. **Non testé derrière le vrai portier** : à confirmer à la prochaine mise à jour du site.

## 0.62.61 — Le mur sur un Raspberry Pi

- **Rien ne change pour l'add-on ni pour l'écran actuel.**
- **Un script d'installation du mur pour Raspberry Pi** (`ear/screen/install-pi.sh`) : le Raspberry Pi ouvre la page du mur du site d'Igor en plein écran, et rien d'autre. Ni l'oreille, ni le son, ni la carte graphique n'y sont installés. On le relance pour mettre à jour ; les réglages sont gardés.
- **La bascule de l'écran vers le PC au clavier, la veille et le verrou par la clé** restent possibles sur le Raspberry Pi, si l'on saisit soi-même l'adresse et un jeton de Home Assistant dans ses réglages. Sans eux, il affiche seulement la page.
- **Le kiosque n'ajoute plus le thème de Home Assistant à l'adresse** quand la page n'est pas Home Assistant (`[screen] theme = ""`). Sans ce réglage, rien ne change.
- **L'écran ne reste plus noir après un changement de nom de la machine** : le kiosque retire le verrou que le navigateur avait laissé sous l'ancien nom.
- L'installation est passée sans échec sur un vrai Raspberry Pi 4, et la page s'est affichée. La correction du verrou a été faite à la main sur ce Raspberry Pi ; sa version automatique n'est essayée que hors du Raspberry Pi. La bascule vers le PC n'est pas encore essayée.

## 0.62.60 — Le site Igor : lui parler, l'écran qui répond, le mur en veille

- **Rien ne change pour l'add-on**, sauf une carte en plus (la veille).
- **Parler à Igor sur le site.** Un œil rouge, en bas à droite, ouvre l'écoute : vous parlez (ou vous écrivez), Igor répond à voix haute et sa phrase s'affiche. Ouvrir une page avec `?ecoute=1` lance l'écoute tout de suite (un bouton d'autoradio, un raccourci de téléphone).
- **L'écran qui répond.** Pendant qu'Igor répond, le modèle (Mistral) choisit jusqu'à quatre de **vos cartes existantes** qui aident à répondre, et le site les affiche : la météo si vous demandez le temps, la caméra, les trains… Igor ne dessine rien : il pioche dans les cartes des tableaux de bord que votre rôle peut ouvrir, donc jamais rien que vous ne pourriez déjà voir. L'écran revient tout seul au bout d'une minute.
- **Le mur en veille** : une nouvelle carte, `custom:igor-standby-card`. L'heure en très grand, une phrase sur la maison (« Tout va bien à la maison », et ce qu'il faut savoir sinon), quelques chiffres à lire d'un coup d'œil, les pièces éclairées.
- **L'appui long ouvre les réglages de l'appareil**, sur le site aussi : pour une lumière, l'intensité, la chaleur du blanc et la couleur ; pour un ventilateur, la vitesse et le mode ; pour un volet, la position ; pour une enceinte, le volume et la source ; pour l'aspirateur, le départ, la pause, le retour et la puissance.
- **Un rôle peut tout commander** (`"services": ["*"]`), pour le propriétaire : plus de « votre rôle ne permet pas » sur ce que vos tableaux de bord proposent. Restent refusés à tout le monde, depuis le site : l'arrêt et le redémarrage de Home Assistant, les commandes système, les purges et les sauvegardes. Cela se fait dans Home Assistant.
- **Qui a le droit de parler** : un rôle marqué `"talk": true`. Attention : quand il agit, Igor le fait avec ses propres droits dans la maison, pas avec les listes du rôle. À ne donner qu'à qui peut tout lui demander.
- **Pas encore** : l'affichage sans s'adresser à Igor (une question entendue dans la pièce), les boutons d'action proposés par Igor, les nouvelles cartes (recherche web, image, vidéo, minuteur), la carte Igor Explorer sur le site.
- Testé par les essais du serveur et sur le banc, avec un Igor et un Home Assistant simulés. **Non testé avec le vrai Mistral, ni avec un vrai micro.**

## 0.62.59 — « Igor Sobre » : plus lisible, et par défaut sur le site

- **Le site Igor s'habille maintenant en « Igor Sobre » par défaut.** Pour revenir à l'ancien aspect : `SITE_THEME='Igor Journal'`, ou `"theme": "Igor Journal"` dans un rôle. Dans Home Assistant, rien ne change tout seul : le thème se choisit dans Profil → Thème.
- **Avec « Igor Sobre »** : les textes sont un peu plus grands, les cartes plus espacées, et **une tuile allumée devient un bloc clair**, visible de loin.
- **L'autoradio garde son habillage actuel** pour l'instant : ses cartes n'ont pas encore été reprises, et ses deux tailles d'écran ne laissent aucune marge.
- Le thème d'origine n'est pas modifié.
- Testé sur le banc du site, dans les deux thèmes, avec un Home Assistant simulé. **Non testé dans un vrai Home Assistant.**

## 0.62.58 — Un second habillage : « Igor Sobre »

- **Rien ne change tant que vous ne le choisissez pas.** Le thème actuel reste tel quel.
- **Un nouveau thème, « Igor Sobre »** (et « Igor Sobre (tablette) ») : une police de texte ordinaire au lieu de celle de terminal, plus de capitales espacées ni de petits carrés rouges, des blocs pleins aux coins doux, un noir chaud. L'œil rouge d'Igor reste le seul accent vif. Dans Home Assistant : Profil → Thème.
- **Sur le site Igor**, le thème se choisit par rôle (`"theme": "Igor Sobre"` dans le fichier des rôles), ou pour tout le site (`SITE_THEME`).
- **C'est une première étape** : la police, les couleurs de fond, les coins et les titres des cartes du mur suivent le thème. Les tailles, la densité, les couleurs vives de certaines cartes, l'autoradio et la carte Igor Explorer ne sont pas encore repris.
- Testé sur le banc du site avec un Home Assistant simulé, dans les deux thèmes. **Non testé dans un vrai Home Assistant.**

## 0.62.57 — Le site Igor : les courbes, la météo, le journal, la caméra

- **Rien ne change pour l'add-on.** Cela concerne le site Igor.
- **Les cartes du mur reçoivent leurs données sur le site** : les courbes et historiques (énergie, température, débit, 24 h du serveur), les prévisions météo heure par heure et jour par jour, et ce que les cartes demandent à Igor (journal, dépêches, journal DNS, carte du réseau, Wi-Fi, schéma).
- **La caméra et les pochettes de musique s'affichent** : l'image est servie par le site lui-même, à qui a le droit de lire l'entité. La clé d'accès de la caméra ne quitte jamais Home Assistant.
- **Ce qui appartient à Home Assistant n'apparaît plus sur le site** : les boutons vers ses réglages, ses automatisations, son historique, son menu, son éditeur, et l'onglet qui ne contenait qu'eux. De même pour les boutons Son, Égaliseur, Bluetooth et Fermer du mur, qui pilotaient le son de l'ancienne machine de l'écran. Vos tableaux de bord ne sont pas modifiés : dans Home Assistant, ces boutons sont toujours là.
- **Toujours selon le rôle** : l'historique ou l'image d'une entité que le rôle ne lit pas sont refusés. Les données d'Igor (journal, réseau…) demandent que le rôle autorise les services `nives.*`.
- **Pas encore sur le site** : parler à Igor, la carte Igor Explorer, le détail d'un appareil, les notifications en direct, et les cartes d'origine de Home Assistant autres que la grille.
- Testé par les essais du serveur et sur le banc avec un Home Assistant simulé. **Non testé avec un vrai Home Assistant.**

## 0.62.56 — Le site Igor affiche le mur, le même que dans Home Assistant

- **Rien ne change pour l'add-on.** Cela concerne le site Igor, quand il est activé.
- **Le site montre vos tableaux de bord tels qu'ils sont.** Il ne redessine rien : il charge les mêmes cartes d'Igor que Home Assistant, avec la même configuration, le même thème et les mêmes icônes. Le mur, le téléphone, la banque, la tablette et l'autoradio s'y ouvrent à leur adresse habituelle (`/igor-wall/maison`, `/igor-voiture/route`…), onglets et boutons compris.
- **Les tableaux de bord sont lus dans Home Assistant** : tous ceux dont l'adresse commence par `igor-`. Une modification faite dans Home Assistant apparaît sur le site dans la minute. Un dossier de fichiers (`SITE_DASHBOARDS_DIR`) peut servir de secours.
- **Chaque rôle a ses tableaux de bord et sa page de démarrage** (`dashboards`, `home`). Un écran qui n'a droit qu'à la voiture arrive sur la voiture et ne peut ouvrir rien d'autre, même en tapant une autre adresse. Sur le site, personne n'est administrateur de Home Assistant.
- **Les commandes passent toujours par les listes du rôle.** Nouveau : une règle peut autoriser un service appelé sans entité (`"bare": true`), pour un script par exemple.
- **Pas encore sur le site** : ce que les cartes demandent au-delà des états et des commandes (historiques et courbes, prévisions météo, journal d'Igor, caméra, réseau, parler à Igor, la carte Igor Explorer), le détail d'un appareil, et les cartes d'origine de Home Assistant autres que la grille. Ces cartes s'affichent, vides ou avec un mot d'explication.
- Testé sur un banc dans un navigateur : les 34 pages des cinq tableaux de bord s'affichent sans erreur avec un Home Assistant simulé, et les droits sont vérifiés. **Non testé avec un vrai Home Assistant**, en particulier la lecture des tableaux de bord.

## 0.62.55 — Le site Igor : téléphone et bureau, et une liste propre

- **Rien ne change pour l'add-on.** Cela concerne le site Igor, quand il est activé.
- **Deux dispositions, choisies toutes seules** : sur un téléphone, de grandes tuiles sur deux colonnes et les pages en bas, sous le pouce ; sur un écran de bureau, les pages dans une colonne à gauche et la maison sur toute la largeur.
- **Ce qui ne répond pas est mis de côté.** Une entité indisponible n'encombre plus la liste : une ligne « + 3 indisponibles » la fait apparaître, grisée, quand on veut la voir.
- **Un rôle peut exclure des entités** (`except`), par exemple `light.browser_mod_*` : les écrans que d'autres intégrations déguisent en lumières. Ce qui est exclu est refusé, à la lecture comme à la commande. Les motifs acceptent maintenant un début d'identifiant suivi d'une étoile.
- **L'icône du site** : le logo d'Igor dans l'onglet du navigateur.
- Testé sur un banc dans un navigateur, en taille téléphone et en taille bureau, avec un Home Assistant simulé.

## 0.62.54 — Igor peut tourner hors de Home Assistant

- **Rien ne change pour l'add-on.** Cette version ajoute seulement, dans la même image, une seconde façon de démarrer : sans le superviseur de Home Assistant, sur une machine à part.
- **Pour s'en servir** : lancer l'image avec `/usr/local/bin/standalone.sh` comme point d'entrée, un dossier de données monté sur `/data`, l'adresse de Home Assistant (`HA_URL`), un jeton (`HA_TOKEN`) et les réglages du modèle. La mémoire démarre à côté du serveur, comme dans l'add-on ; si l'un des deux s'arrête, le conteneur s'arrête pour repartir entier.
- C'est ce qui permettra au site Igor, puis au cœur d'Igor, de vivre dans leur propre machine.
- Testé avec des programmes simulés (démarrage, réglages transmis, arrêt, mémoire en panne) ; pas encore lancé dans un vrai conteneur.

## 0.62.53 — Les fondations du site Igor

- **Rien ne change pour vous dans Home Assistant.** Cette version pose la première pierre du site Igor : une vitrine à part, où chaque personne et chaque écran n'a accès qu'à ce que son rôle permet. Elle reste éteinte tant qu'elle n'est pas configurée.
- **Une passerelle vers Home Assistant, fermée par défaut** : le site ne croit l'identité d'un visiteur que si elle vient du portail d'authentification placé devant lui (jamais du navigateur), lui trouve un rôle, et ne laisse lire et commander que ce que ce rôle liste. Tout le reste est refusé, et chaque commande comme chaque refus est noté avec le nom de la personne.
- **Une première page, « commandes »** : les lumières, volets et mesures du rôle, à l'identité d'Igor.
- **Pour l'activer** (serveur d'Igor hors de l'add-on) : un fichier de rôles (`SITE_ROLES_FILE`) et l'adresse du proxy (`SITE_TRUSTED_PROXIES`). Sans ces deux réglages, le site n'existe pas.
- Testé sur un banc (14 essais, et la page dans un navigateur avec un Home Assistant simulé) ; pas encore en service réel.
- Correction d'un essai interne qui échouait les mois accentués (décembre, février, août) et empêchait de construire une mise à jour.

## 0.62.52 — La clé de la maison, sans MQTT

- **Une « borne de clé » peut maintenant parler directement à Igor**, sans broker MQTT entre les deux. La borne est la petite machine qui lit la clé FIDO2 de la maison et la vérifie elle-même ; elle dit ensuite à Home Assistant ce qu'elle voit.
- **Un nouveau capteur, `binary_sensor.igor_cle`** :
  - `on` : la clé est dans son lecteur et vérifiée ;
  - `off` : elle a été retirée ;
  - `indisponible` : la borne ne dit plus rien depuis 90 secondes (éteinte, débranchée, réseau coupé). **Une panne ne déverrouille jamais.**
- **Des messages signés** : la borne et Igor partagent un secret (au moins 24 caractères), saisi dans Paramètres → Appareils et services → Igor → Configurer → « Key station secret ». Un message non signé, modifié en route ou rejoué est refusé. Le secret n'est jamais affiché ni envoyé.
- **À faire pour s'en servir** : saisir le secret dans les options d'Igor, le même que sur la borne, puis choisir `binary_sensor.igor_cle` comme « clé » dans ces mêmes options et dans vos automatisations d'alarme. Sans secret, rien ne change : le capteur n'existe pas et l'ancienne clé continue de fonctionner.
- **Un événement `igor_cle`** (`inserted`, `removed`, `refused`, `silent`) pour vos automatisations et notifications.
- Testé sur un banc (messages signés, rejeu, mauvais secret, silence, avec le noyau de Home Assistant 2026.2) ; pas encore essayé avec une vraie borne.

## 0.62.51 — La position par l'application Home Assistant

- **Dans l'application Home Assistant, la carte a enfin votre position.** L'application ne transmet pas la localisation aux pages qu'elle affiche, même avec l'autorisation « Toujours » : la carte recevait « position refusée ». Dans l'application, ou dès que la page se voit refuser la position, Igor passe donc par l'application elle-même :
  - à l'ouverture de la carte, le serveur d'Igor allume le mode « haute précision » de l'application (`command_high_accuracy_mode` : `force_on`, une position toutes les quelques secondes) et demande une position immédiate (`request_location_update`) ;
  - la carte suit alors le traceur de l'application (son `device_tracker`, trouvé avec votre compte Home Assistant) ;
  - la carte prévient le serveur chaque minute ; dès qu'elle est fermée, ou sans nouvelles pendant 3 minutes (application tuée), la haute précision est éteinte (`force_off`) pour ménager la batterie.
- **Le bouton « Ma position »** demande, dans ce mode, une position fraîche à l'application ; il est bleu dès qu'elle date de moins d'une minute.
- **Téléphone mal reconnu** : s'il y a plusieurs téléphones sur le compte, ou si le mauvais est choisi, `phone_notify: notify.mobile_app_votre_telephone` dans la carte le désigne. `app_location: false` désactive ce mode.
- **Diagnostic** : la ligne « application Home Assistant » donne le service utilisé, le traceur suivi et l'âge de sa position. La partie serveur apparaît sous « application ».

## 0.62.50 — Bouton « Ma position », et le GPS du téléphone qui démarre vraiment

- **Le GPS du téléphone démarrait parfois jamais** : la carte lisait d'abord l'entité de sa configuration (souvent GPS Logger) et s'arrêtait sur « Pas de position dans … » quand celle-ci n'avait pas de position (GPS Logger arrêté), avant même d'allumer le GPS du téléphone. Sur le téléphone, le GPS démarre maintenant en premier. Sans position du traceur, la carte s'ouvre sur votre position en direct, ou sur la maison en attendant.
- **Bouton « Ma position »** (à droite, sous la boussole et « Recentrer »), comme dans les cartes habituelles :
  - un toucher demande la position au téléphone, ce que certains navigateurs exigent : une demande refusée à l'ouverture, avant tout toucher, ne bloquait plus rien mais ne se refaisait pas non plus ;
  - la carte se centre alors sur vous et le suivi en direct repart ;
  - sa couleur donne l'état : bleu en direct, clignotant pendant la recherche, rouge si la position est refusée, avec le chemin pour l'autoriser (réglages Android → Applications → Home Assistant → Autorisations → Position), grisé si la localisation est éteinte.

## 0.62.49 — « Autour » stable et plein de lieux, bus badgés, maison et voiture bien en vue

- **« Autour de moi » ne saute plus.** La règle « l'inclinaison suit le zoom » se battait avec la caméra à la première personne, et chaque petit écart du GPS (quelques mètres) la déplaçait. Ces règles se mettent maintenant en pause dans « Autour », la caméra glisse doucement vers votre position (à l'arrêt, les écarts du GPS ne sont plus suivis), et les petits tremblements de la main sont ignorés.
- **Des lieux dans « Autour », cliquables** : ils viennent maintenant des données de Mapbox chargées autour de vous (la bibliothèque d'Igor n'est plus construite, et était souvent vide). Les icônes propres à la carte sont masquées pendant la vue : seules les étiquettes d'Igor, nettes et cliquables, restent.
- **L'élan** : lancée du doigt, la vue continue de tourner en ralentissant.
- **Plus de flou** : la carte passe en couleurs atténuées (thème « faded » de Mapbox) avec un vignettage sombre sur les bords. Rues et noms de rues restent lisibles, les étiquettes d'Igor ressortent.
- **Bus badgés** : chaque arrêt de bus porte, de près (zoom 15), un badge à la couleur et au numéro de ses lignes (« 38 85 », « 21 38+ »), tiré d'OpenStreetMap, comme les gares et stations. Les carrés gardés par la version précédente, qui n'avaient pas les bus, sont retéléchargés.
- **Maison et voiture bien en vue** : leurs repères sont plus grands, nommés (« Maison », « Voiture ») et passent au-dessus des autres lieux. Présence détectée à la maison : le point n'est plus laissé à l'ancienne position GPS. La maison est revérifiée toutes les 5 s, et le point reste masqué même quand la carte recrée son repère.
- **Igor sait où vous êtes** quand vous lui posez une question depuis la carte. La question part avec votre position : celle du GPS du téléphone en direct, sinon la maison quand vous y êtes, sinon le dernier point du traceur. Elle précise « je suis chez moi » à la maison, et ajoute les lieux Mapbox autour de vous (la bibliothèque d'Igor est souvent vide). Avant, Igor recevait l'heure et le mode de déplacement, mais pas la position.
- **Le micro marche dans l'application Home Assistant** : la carte enregistre votre voix elle-même et la fait écrire par la transcription d'Igor (celle de l'Assist), au lieu de la reconnaissance vocale du navigateur, absente de l'application. L'enregistrement s'arrête seul après 1,2 s de silence, ou d'un toucher sur le micro. Micro refusé : retour à la question écrite. Le diagnostic indique l'état du micro et le dernier résultat de la transcription.
- **La voiture connue par son GPS en direct** : la carte de l'autoradio (`controls: rail`, `local_gps: true`) envoie maintenant la position de son propre GPS à Home Assistant, dans `device_tracker.igor_voiture` (toutes les 5 s au plus, ou tous les 25 m). Le serveur d'Igor (« emmène-moi », voiture garée, Partir à l'heure) prend toujours la plus récente entre celle-ci et le traceur de la voiture (GPS Logger) : il n'attend plus GPS Logger.
- **Partir à l'heure part de chez vous** dès qu'un détecteur de présence voit quelqu'un, quand le téléphone n'a rien envoyé depuis 15 min.
- **Pas de compteur ni de limitation de vitesse hors de la voiture** (avec le point bleu) ; ils reviennent avec la flèche.

## 0.62.48 — Point bleu, « Autour » à la première personne, lignes de transport en couleur, diagnostic des services

- **Un point bleu hors de la voiture** : comme dans les cartes habituelles, un point avec un halo et un faisceau qui montre la direction (boussole du téléphone ou sens de la marche). La flèche revient en voiture : guidage en voiture, plus de 22 km/h, capteurs disant « en véhicule », autoradio ou écran déporté. `marker: point` ou `marker: fleche` impose l'un ou l'autre.
- **« Autour de moi » refait, à la première personne** : la caméra se place exactement à votre position, à hauteur d'yeux, et tourne sur place comme une tête qui pivote, au lieu de tourner autour d'un point. Le décor est flouté, seuls les lieux et leurs descriptions restent nets, posés sur les lieux eux-mêmes. Ce qui est hors du champ est signalé sur les bords, jusqu'à trois par côté (un toucher pour s'y tourner).
  - **Toujours signalées** : la maison et la voiture garée (encadrées en orange).
  - Commerces et distributeurs inclus, dans un rayon de 900 m, avec un nouveau filtre « Distributeurs » (distributeurs, banques, poste).
  - **La croix du haut fonctionne** (la couche des étiquettes la recouvrait), et un bouton « Carte » est ajouté en bas.
- **Lignes de transport aux couleurs officielles** (calque « Transports en commun ») : métro, RER, Transilien, trains et trams d'après OpenStreetMap (la ligne 4 en violet rose, le RER B en bleu…), avec le numéro de la ligne le long du tracé. Si OpenStreetMap n'a pas la couleur d'une ligne, celle d'Île-de-France Mobilités est utilisée. Les données sont téléchargées par carré de 20 km environ au premier affichage, puis gardées 30 jours.
- **Stations badgées à la couleur de leur ligne** : M pour le métro, la lettre du RER ou du Transilien, le numéro du tram (T3a). De près, la liste de toutes les lignes qui s'y arrêtent. Un toucher ouvre les prochains départs.
- **Le GPS du téléphone ne s'arrête plus tant que la carte est ouverte** :
  - il repart aussitôt quand Home Assistant détache puis rattache la carte (il attendait jusqu'ici un changement dans la maison) ;
  - une surveillance relance le suivi s'il n'a rien donné depuis 45 s, car certains téléphones l'abandonnent après des erreurs ;
  - l'écran reste allumé tant que la carte est à l'écran, comme une application de navigation. Si le navigateur refuse, Igor redemande au premier toucher ; `keep_awake: false` désactive le maintien.
  - Le diagnostic montre l'état du suivi, l'âge de la dernière position, les relances, la dernière erreur et le maintien de l'écran.
- **PRIM corrigé** : depuis 2024, l'adresse de l'API d'Île-de-France Mobilités ne contient plus le nom de la région (« fr-idf »). Igor l'utilisait encore, d'où « aucun arrêt ».
- **Diagnostic de la carte, services compris** (fenêtre Carte → « diagnostic de la carte ») :
  - quelles clés sont réglées (jamais leur valeur) ;
  - pour chaque service (Foursquare, Tavily, PRIM, SNCF, altitudes IGN, Nextcloud, Partir à l'heure, radars et stations, lignes de transport), son dernier résultat ou sa dernière erreur exacte, son heure et le nombre d'appels ;
  - la source de position, la maison, les capteurs du téléphone (activité, pas, boussole, gyroscope) et l'envoi de la position à Home Assistant.

- **Radars et stations-service sur les itinéraires proposés** : sur chaque trajet, les radars officiels (petits repères rouges) et les deux stations les moins chères à moins de 400 m de la route, avec le prix du gazole ; la moins chère de toutes est en vert. L'étiquette résume : « 5 radars · gazole dès 1,739 € ». Le serveur d'Igor les calcule sur tout le trajet (nouveau service `nives.route_along`), avec la liste officielle des radars et le flux des prix du ministère.

## 0.62.47 — Position en direct du téléphone, et ses capteurs de mouvement

- **Les capteurs du téléphone en plus du GPS** : dès qu'Igor Explorer est ouvert, ou l'écran déporté posé sur le socle de l'autoradio, l'accéléromètre, le gyroscope et la boussole du téléphone travaillent avec le GPS. Ils reconnaissent si vous êtes immobile, à pied (les pas sont comptés) ou en véhicule. Sur iPhone, l'autorisation est demandée au premier toucher.
  - **À l'arrêt**, le point reste fixe : les petits écarts du GPS (quelques mètres) ne sont plus suivis.
  - **À pied et lentement**, la flèche indique la direction de la boussole du téléphone, pas le cap approximatif du GPS. Sans GPS (gare, passage couvert), le point avance avec vos pas jusqu'à 30 s.
  - **Sur l'écran déporté**, le téléphone est fixé dans son support : les capteurs ne servent qu'à reconnaître l'arrêt et le roulage, jamais à orienter la flèche ni à compter des pas.
  - L'activité (`immobile`, `à pied`, `en véhicule`), les pas et le cap sont transmis à Home Assistant avec la position, dans les attributs de `device_tracker.igor_telephone`.
- **L'écran déporté** (`display_only`) suit lui aussi le GPS du téléphone en direct.
- **Le gyroscope en voiture** (écran déporté, téléphone sur son socle) : il sent les virages en direct, quel que soit le sens du téléphone dans son support. Le sens de rotation propre à chaque téléphone est appris sur les premiers virages vus aussi par le GPS.
  - **Plus de demi-tours fantômes** : un demi-tour annoncé par le GPS sans aucune rotation sentie en 20 s est refusé (reflet, pont, tunnel). Au bout de 10 positions qui le confirment, le GPS est cru quand même.
  - **Une flèche plus fluide** : elle tourne avec la voiture pendant le virage lui-même, et le GPS ne fait plus que la corriger.
  - **Sortie d'itinéraire repérée plus tôt** : un virage senti à un endroit où l'itinéraire ne tourne pas, avec déjà un écart à la route, relance le calcul aussitôt, sans attendre 5 s.
- **Les itinéraires proposés tracés sur la carte** : pendant le choix, fait sur le téléphone ou sur l'autoradio (`publish_routes`), chaque trajet est dessiné dans sa couleur et la carte se dézoome pour les montrer tous. Chacun porte une étiquette (durée, distance, coût, bouchons, nom) et des repères aux péages, aux zones à faibles émissions, aux ferries et à la mauvaise météo en route. Un toucher sur un trajet ou son étiquette le choisit. Sur le téléphone, la liste devient un tiroir en bas de l'écran ; sur l'écran déporté, la carte occupe tout l'écran.
- **Dès qu'Igor Explorer s'ouvre** (cartes `controls: dock`), la carte suit le GPS du téléphone lui-même, en direct. La position de GPS Logger, souvent vieille de quelques minutes, ne sert plus que tant que le téléphone ne répond pas. Le téléphone demande l'autorisation une seule fois. Le GPS s'arrête quand l'application passe en arrière-plan et repart à son retour. `local_gps: false` revient à GPS Logger seul.
- **Le téléphone donne sa position à Home Assistant** : l'entité `device_tracker.igor_telephone` (zone calculée : home, Travail…), mise à jour toutes les 15 s au plus ou tous les 25 m tant que la carte est ouverte. Les automatisations peuvent s'en servir, et « Partir à l'heure » part de là quand elle a moins de 15 min. Un autre nom avec `publish_position: device_tracker.x` ; `false` pour ne rien envoyer.

## 0.62.46 — La carte qui sait où vous êtes : « Autour de moi », maison, rendez-vous, voiture, souvenirs, rando

**Nouvelles clés, toutes facultatives** (Paramètres → Appareils et services → Igor → Configurer). Elles restent dans Home Assistant et ne sont jamais envoyées à la carte :
- **Foursquare** : la « Service key » de foursquare.com/developer. Sert à la note, au prix, à la photo, aux horaires et au site d'un lieu.
- **Tavily** (tavily.com) : ce qu'on dit d'un lieu sur le web, avec les sources.
- **PRIM** (prim.iledefrance-mobilites.fr → Mes jetons) : métro, RER, Transilien, tram et bus en temps réel.
- **SNCF** (numerique.sncf.com → API SNCF) : les trains en temps réel partout en France.
- **Nextcloud** (adresse, utilisateur, mot de passe d'application, dossier des photos) : pour les « Souvenirs ».
- **« Partir à l'heure »** (activé par défaut) et le service qui reçoit ses alertes : par exemple `notify.mobile_app_votre_telephone`, sinon une notification dans Home Assistant.

**À la maison**
- **La maison s'allume quand vous y êtes.** Un détecteur de présence actif (ceux de type présence ou occupation, ou la liste `home_presence` de la carte) suffit : la flèche laissée à la dernière position de GPS Logger disparaît, et la maison est mise en surbrillance. Un traceur récent (moins de 3 min) et loin (plus de 500 m) reste prioritaire : quelqu'un d'autre est peut-être à la maison.
- **Vos zones Home Assistant** (travail, famille…) sont dessinées sur la carte et nommées.

**La vignette d'un lieu**
- **Avec Foursquare** : photo en tête, note sur 10, prix, ouvert ou fermé, catégorie.
- **Avec Tavily** : « Sur le web », un court résumé et ses sources. Igor s'en sert aussi pour sa réponse.
- **Liens** : Site, Réserver (restaurants et hôtels), Avis, Instagram, Uber, Citymapper (déjà remplis avec la destination), Partager.
- **Gares et arrêts** : les prochains départs en temps réel. Chaque ligne a son badge à sa couleur (M4, RER A, bus 38…), avec la direction, les minutes, le retard et les perturbations, rafraîchis toutes les 30 s.
- **« Billet » pour une gare** : ouvre SNCF Connect, avec « De <gare> à » copié pour sa recherche. SNCF Connect n'accepte pas de lien pré-rempli.

**Partir à l'heure**
- Igor lit vos agendas Home Assistant (ceux de Nextcloud compris) sur les 8 h à venir. Pour chaque rendez-vous qui a un lieu, il calcule le trajet (en voiture avec le trafic, à pied si c'est tout près) et vous prévient 15 min avant de partir, puis au moment de partir.
- Sur la carte, un bandeau apparaît 90 min avant : « Dentiste à 15 h 00 · Partir dans 32 min », avec « Y aller ». `sensor.igor_prochain_depart` donne le prochain départ aux automatisations, et l'événement `igor_leave` est émis à chaque alerte.

**Arrivée et voiture**
- **Se garer près de l'arrivée** : à 1,2 km de la destination en voiture, les parkings proches sont proposés (ceux de HERE, sinon ceux de la bibliothèque d'Igor). Un toucher, et le guidage part vers le parking.
- **Où est ma voiture** : un repère montre la voiture garée, d'après la position de l'autoradio (option « position de la voiture »), aussi dans « Autour ». La vignette indique depuis quand elle est garée, et « Y aller » vous y guide à pied. Ce repère n'apparaît ni sur l'autoradio, ni quand la carte est celle de la voiture.

**Souvenirs**
- Un nouveau calque (Lieux → Calques → Souvenirs) place vos photos Nextcloud là où elles ont été prises : groupées en pastilles vues de loin, en miniatures de près. Un toucher ouvre la photo en grand, avec sa date, les autres photos prises au même endroit (on passe de l'une à l'autre en glissant) et « Y aller ».
- Igor range les photos en arrière-plan, toutes les 6 h. Il utilise la position que Nextcloud a déjà lue (Nextcloud 28 et plus), sinon le début de chaque photo (EXIF), 300 photos par tour au plus, pour ménager le Pi. Les photos restent dans votre Nextcloud.

**Randonnée**
- **Profil d'un sentier** (bouton « Profil » de sa vignette) : altitudes de l'IGN, montée et descente, distance, durée estimée (4 km/h plus 300 m de montée par heure). Il indique aussi l'heure limite de départ pour finir de jour, ou prévient que la nuit tombera avant la fin.
- **Calque « Carte IGN »** : le Plan IGN sous les noms de la carte (chemins, lieux-dits).
- **Lieux de rando** : refuges, cabanes, abris, sources et points d'eau reconnus. Un filtre « Rando » s'ajoute dans « Autour ».
- **Coucher du soleil** affiché dans « Autour » quand il reste moins de 2 h de jour.

**« Autour de moi » : la vue à hauteur d'homme**

- **Nouveau bouton « Autour » dans le dock d'Igor Explorer.** La caméra descend au niveau des yeux, la carte se floute, et seuls les lieux intéressants restent nets, chacun avec sa distance et ses minutes à pied. Ils sont placés selon leur direction : les plus proches en bas, les plus loin plus haut, les sommets sur l'horizon avec leur altitude.
- **Boussole en haut** (N, NE, E…, avec le cap en degrés).
- **Les capteurs du téléphone** (boussole, gyroscope) font tourner la vue quand vous vous tournez et suivent l'inclinaison du téléphone. Posé à plat un instant, le téléphone ramène la carte. Le doigt fait aussi tourner la vue : la boussole se met alors en pause, et le bouton « Boussole » la remet. Sur iPhone, l'autorisation est demandée au premier toucher. Sans boussole, le bouton disparaît et le doigt suffit.
- **Position en direct du téléphone** pendant cette vue (plutôt que celle de GPS Logger, plus ancienne) ; les lieux se rechargent tous les 150 m.
- **Filtres** : Tout, Manger, À voir, Transports, Commerces, Santé. Les lieux hors de vue sont signalés au bord de l'écran par une flèche (un toucher pour se tourner vers eux).
- **Un toucher sur un lieu** : la carte se dézoome sur vous et sur lui, le trajet se dessine (en pointillés à pied, en trait jusqu'à 20 km en voiture) avec sa durée, et la vignette du lieu s'ouvre (« Y aller » lance le guidage). Le trajet disparaît avec la vignette.

## 0.62.45 — Sentiers téléchargés à l'avance, inclinaison gardée, police et noms de rues

- **Police de la carte** (Mapbox) : réglage « Police de la carte » dans la fenêtre Carte → Lumière : « Mapbox (DIN Pro) » par défaut, « Igor (Barlow) » (étroite et nette, celle de la carte d'Igor), ou « Rubik ». Le style « Igor Signature » prend Barlow, sauf choix contraire.
- **Noms des rues de près seulement** : ils apparaissent en zoomant sur le quartier et disparaissent quand on dézoome (au lieu de couvrir toute la ville vue de loin). Réglage « Noms des rues » : « de près » (par défaut) ou « toujours ».
- **Les sentiers balisés s'affichent enfin.** La carte attendait qu'Overpass réponde pendant qu'elle les demandait (jusqu'à 200 s par carré, les carrés un par un) : souvent rien n'apparaissait. Igor télécharge maintenant les sentiers de toute la France en arrière-plan (environ 1 800 carrés, ceux autour de chez vous d'abord, une demande à la fois avec une pause), et les garde 60 jours ; la carte les lit aussitôt. Un carré pas encore téléchargé que vous regardez passe en tête de file et s'affiche dès qu'il est prêt.
- Un carré sans sentier (mer, ville) reste connu 30 jours au lieu de 3.
- **L'inclinaison réglée aux doigts reste** : redressée en vue du dessus (ou inclinée autrement) avec deux doigts, la carte garde cette inclinaison quand on zoome ou dézoome. Elle revient à l'inclinaison de conduite avec « Recentrer », ou en dézoomant jusqu'à la carte à plat puis en rezoomant.

## 0.62.44 — Moins de charge sur le Raspberry Pi

- **Carte de secours : téléchargement seulement sur demande.** Igor téléchargeait en permanence toute la France (plusieurs dizaines de Go, écrits morceau par morceau sur le disque du Pi). C'est désormais une option, désactivée par défaut : Paramètres → Appareils et services → Igor → Configurer → « Télécharger la carte de secours ». Les tuiles déjà téléchargées servent toujours ; décocher l'option arrête le téléchargement en cours.
- **Home Assistant n'est plus figé à l'ouverture d'une carte** : l'état de la carte hors ligne (demandé par chaque carte qui s'ouvre) comptait un à un tous les fichiers du dossier de tuiles, dans la boucle principale de Home Assistant. Il est lu à part, et le comptage gardé 10 minutes.

## 0.62.43 — Trajet et flèches par-dessus les bâtiments, arrêts toujours là, dock allégé

- **Trajet et flèches de manœuvre par-dessus les bâtiments 3D** de Mapbox, jamais assombris par leurs ombres. Les flèches étaient cachées derrière les bâtiments, et le trajet passait dans leur ombre. Réglage « Trajet à travers les bâtiments » : 100 % (par défaut) par-dessus ; moins : entre les bâtiments, vus au travers à ce point.
- **Arrêts et gares toujours affichés** (métro, RER et train, tram ; bus en zoomant), avec le type « Transports » ; le calque « Transports en commun » n'ajoute plus que le tracé des lignes. Les noms de transport de Mapbox laissent la place à ces arrêts (pas de doublon).
- **Dock d'Igor Explorer** : plus de bouton « Rando » (les sentiers sont un calque) ; vos tracés GPX s'ouvrent depuis « Lieux » → Calques → « Mes tracés GPX ». Le bouton « Stations » n'apparaît que pendant un trajet en voiture.
- **Stations-service** masquées (épingles et prix) quand le type « Voiture » est masqué.
- **Lieux de la voiture plus grands seulement pendant un trajet en voiture** (stations, parkings, bornes, garages, lavages, aires, radars) ; les autres lieux et le reste du temps : taille normale.
- **Vignette** : plus de bouton « Igor », sa réponse arrive toute seule (`auto_igor: false` le ramène).
- **Boussole « Nord »** : l'inclinaison reste telle quelle (vue du dessus gardée), au zoom avant comme au dézoom ; elle revient avec « Recentrer », ou en dézoomant jusqu'à la carte à plat puis en rezoomant.

## 0.62.42 — Igor répond tout seul, types de lieux, boussole, manœuvres au dernier moment, calques, formes des lieux

- **Igor répond dès qu'on touche un lieu** : la vignette demande son avis tout de suite (avec les horaires et l'adresse trouvés), sans passer par le bouton « Igor ». `auto_igor: false` dans la carte le coupe.
- **Igor Explorer · « Lieux »** ouvre le choix des **types de lieux** : Manger et boire, Commerces, Santé, Voiture, Transports, Tourisme et culture, Nature et loisirs, Hébergement, Services publics — chacun affiché ou masqué, « Tout afficher / Tout masquer », gardé sur le téléphone. Tous affichés : les lieux de Mapbox ; certains masqués : les mêmes lieux de Mapbox dans les épingles d'Igor, filtrés.
- **Igor Explorer · boussole « Nord »** : elle tourne avec la carte ; un toucher remet la carte au nord, un second la remet dans le sens de la route.
- **Écran déporté · « Recentrer »** : un bouton apparaît quand la carte est déplacée au doigt, et ramène la carte sur la voiture.
- **En roulant** (plus de 20 km/h, ou avec un itinéraire), les lieux dessinés par Igor (radars, stations, parkings, épingles) sont moitié plus grands ; ils reprennent leur taille à l'arrêt.
- **Manœuvres au dernier moment sur l'autoradio** : loin du virage, l'autoradio affiche « Continuez sur <la route> » avec la distance, sans direction ; la manœuvre (et la vue du carrefour : rond-point, voies, sortie) n'apparaît qu'environ 12 s avant : 150-200 m en ville, 250-300 m sur route, 400-600 m sur autoroute. Deux manœuvres à moins de 200 m l'une de l'autre s'affichent ensemble (« puis… »). La voix ne change pas (« Dans 800 mètres… », puis au virage). Réglage dans « Carte » → Route & noms → « Apparition des manœuvres sur l'autoradio » : au dernier moment, un peu plus tôt, ou dès connue (comme avant).
- **Calques** (Igor Explorer, en haut de la fenêtre « Lieux ») à activer d'un toucher, gardés sur le téléphone :
  - **Sentiers de randonnée** (GR, GRP, PR) — désactivés par défaut, aussi dans « Rando » ;
  - **Relief et altitudes** : le sol en 3D (Mapbox Terrain), l'ombrage des reliefs et les courbes de niveau avec leur altitude ;
  - **Transports en commun** : les lignes de métro (bleu), RER et train (gris), tram (violet), en pointillés dans les tunnels, et les gares, stations et arrêts (bus à partir d'un zoom proche) avec leur nom ; un toucher sur un arrêt ouvre sa vignette.
- **Une forme par type de lieu** pour les épingles d'Igor : goutte (manger), carré arrondi (commerces), rond (santé), hexagone (voiture), panneau (transports), losange (tourisme), montagne (nature), maison (hébergement), écusson (services publics).
- Le logo Mapbox est enfin réduit à son seul symbole (la classe de Mapbox 3 était mal nommée) ; le « i » ouvre toujours les mentions. Avec `hide_attribution: true` dans la carte (déjà le cas d'Igor Explorer et de l'écran déporté), ni logo ni mentions Mapbox — au choix et aux risques du propriétaire (les conditions de Mapbox les exigent).
- **Points de vue et sommets sur Mapbox** : les points de vue (jumelles) et les sommets (▲ nom · altitude) d'OpenStreetMap s'ajoutent aux lieux de Mapbox, comme dans Organic Maps ; ils suivent les types « Tourisme et culture » et « Nature et loisirs ». Un toucher ouvre la vignette d'Igor.

## 0.62.41 — Trajet visible à travers les bâtiments, lieux de conduite plus grands, autoradio sans retard

- **Trajet à travers les bâtiments** (Mapbox) : le trajet, les flèches de manœuvre, les itinéraires proposés et les sentiers restent visibles derrière les bâtiments 3D. Réglage dans « Carte » → Route & noms → « Trajet à travers les bâtiments » (0 : caché derrière, 100 : toujours visible ; 80 par défaut).
- **Lieux de conduite plus grands** : radars, stations, parkings, bornes de recharge, aires de repos, lavages et garages sont nettement plus grands ; les autres lieux d'Igor (commerces, santé…) un peu plus petits.
- **Noms de rues et numéros de routes** (autoroutes, nationales, départementales) toujours affichés sur Mapbox, aussi en style Igor Signature.
- **Autoradio qui prenait du retard** (vitesse, radars affichés 5 à 15 s en retard au bout d'un moment) : la barre du haut de chaque page gardait l'heure, la rotation de ses infos et sa vérification de connexion en marche après qu'on avait quitté la page, et une nouvelle série s'ajoutait à chaque retour. Mesuré sur le banc (autoradio simulé, processeur ralenti) en changeant d'onglet pendant 3 minutes : 46 minuteries actives et en hausse, contre 10 stables maintenant. La barre s'arrête quand sa page est quittée et repart au retour ; les cartes météo, réveil et horloge aussi.

## 0.62.40 — La vraie cause du globe vide : MapLibre et Mapbox dans la même page

- **Correctif : le fond Mapbox restait vide** sur Igor Explorer et l'écran déporté. Le diagnostic l'a montré : la source principale de Mapbox (« composite ») recevait 0 tuile, avec 81 erreurs « Cannot read properties of undefined (reading 'omit') ». Igor Explorer chargeait toujours MapLibre (le moteur de la carte TomTom) avant Mapbox. MapLibre étiquette pour de bon les types `Set` et `Error` du navigateur ; Mapbox, qui ne connaît pas ces étiquettes, échouait sur chaque tuile. La carte de test Mapbox, elle, ne chargeait jamais MapLibre.
- En mode Mapbox, Igor ne charge plus MapLibre. Il ne le charge que pour la carte TomTom ou la carte d'Igor (secours).
- Si une autre carte a déjà chargé MapLibre dans la page, Igor Explorer la recharge une fois tout seul ; si ça ne suffit pas, il demande de fermer et rouvrir l'application.

## 0.62.39 — Diagnostic de la carte : un bouton

- L'appui long sur « Carte » (0.62.38) ne répondait pas sur le téléphone : il est retiré. Le diagnostic s'ouvre maintenant par un bouton **« Diagnostic de la carte »**, en bas de la fenêtre « Carte » d'Igor Explorer (un toucher sur « Carte », puis ce bouton).

## 0.62.38 — Diagnostic de la carte Mapbox, trajet lisible, stations Mapbox

- **Diagnostic de la carte** (Igor Explorer) : un appui long (1,5 s) sur « Carte » ouvre un panneau qui dit ce que Mapbox charge vraiment sur cet écran : version, style, couches de Mapbox, chargement, caméra, sources et leurs tuiles reçues ou refusées, erreurs (sans la clé). Bouton **Copier**, et bouton **Carte Mapbox seule** : la carte de Mapbox nue à la même place, comme la carte de test, pour savoir si ce sont les ajouts d'Igor qui la cachent. `debug: true` l'ouvre tout seul.
- **Trajet lisible la nuit sur Mapbox** : l'éclairage de Mapbox assombrissait tout ce qu'Igor dessine (le trajet devenait presque noir). Le trajet, les sentiers, les repères et les noms d'Igor gardent maintenant leurs couleurs.
- **Stations-service** : sur le style Mapbox, ce sont les stations de Mapbox ; le prix du gazole (Ministère) est posé au-dessus de chacune. L'épingle d'Igor n'est plus dessinée par-dessus.
- **Fenêtre « Carte » lisible** : en 0.62.37 elle était transparente (ses couleurs n'étaient jamais posées). Elle a maintenant un fond, des boutons et des onglets aux couleurs de l'heure, avec la police d'Igor Explorer.

## 0.62.37 — La carte Mapbox s'affiche enfin dans Igor Explorer

- **Correctif : le globe Mapbox restait vide** sur Igor Explorer et l'écran déporté. Trouvé grâce aux journaux de Home Assistant (« this.gl is not a constructor ») : depuis 0.62.35, la création des repères (prix des stations, destination, étapes, itinéraires proposés, point touché) échouait. Comme les prix des stations sont redessinés à chaque image, la carte tombait en erreur en boucle. Corrigé et vérifié sur le vrai moteur Mapbox GL JS 3.36.
- **Une carte vide se dit** : si le style Mapbox des options d'Igor n'affiche rien (vide, non publié, introuvable), Mapbox Standard prend sa place, avec un message. Si Mapbox refuse la clé ou les tuiles, un bandeau le dit au lieu d'un écran vide.
- **Réglages de la carte sur Igor Explorer** : seulement ce qui compte encore sur Mapbox. Itinéraire (épaisseur, couleurs, repères, trafic, bouchons), caméra, performance, et « Style de la carte » (Mapbox ou Igor Signature). Disparaissent : les préréglages, le choix entre jour et nuit, les couleurs de carte de jour et de nuit, les bâtiments, le sol et la nature de TomTom. La fenêtre prend les couleurs de l'heure (aube, jour, crépuscule, nuit), comme le reste d'Igor Explorer. L'autoradio garde ses réglages.
- **Lumière toujours automatique sur Mapbox** : aube, jour, crépuscule ou nuit selon le soleil ; « Jour et nuit » n'y force plus rien.
- **Bouton « Lieux »** : affiche ou masque les lieux de la carte. La bibliothèque de lieux d'Igor n'est plus construite en arrière-plan (ce qui est déjà rassemblé sert encore aux vignettes).
- Carte des tuiles d'Igor : l'erreur « Cannot add property _ids » (toutes les 2 secondes, avec un réveil) est corrigée.

## 0.62.36 — Fond Mapbox vide sur Igor Explorer

- **Correctif : le fond de carte Mapbox restait vide** sur Igor Explorer et l'écran déporté (seuls le logo, la flèche et les boutons s'affichaient), alors que la carte de test Mapbox marchait. À la première nouvelle position, la carte remettait le style de TomTom à la place de celui de Mapbox, qui ne peut pas s'y charger. Sur Mapbox, le style n'est plus jamais remplacé.

## 0.62.35 — Mapbox partout (ses lieux, l'interface selon sa lumière), et la carte qui ne se chargeait plus

- **Correctif : le fond de carte ne se chargeait plus** après être passé d'une carte à l'autre (Igor Explorer, la carte de test Mapbox), jusqu'à fermer l'application. Deux causes : Igor Explorer remplaçait, pour toute la page, le moteur de carte (MapLibre) par celui de Mapbox, et les cartes quittées restaient vivantes en arrière-plan — un téléphone n'a que quelques « contextes 3D », ils s'épuisaient. Désormais chaque carte garde son propre moteur, et une carte quittée depuis 20 s libère sa 3D ; au retour sur la page, elle se redessine où elle était.
- **Mapbox est le fond de carte de tous les GPS** (Igor Explorer et l'écran déporté). Le choix « Fond de carte » disparaît : la carte TomTom puis la carte d'Igor ne servent plus que de secours automatiques (sans clé Mapbox, ou clé refusée).
- **Les lieux de Mapbox, dessinés par Igor** : ses commerces et services (bien placés), avec les épingles et la vignette d'Igor (Y aller, Wikipédia, Igor) ; les informations viennent d'abord de la bibliothèque des lieux d'Igor (même nom à moins de 120 m), sinon d'OpenStreetMap. Les stations-service restent celles du Ministère, avec leurs prix.
- **Itinéraires** : TomTom, puis HERE, puis **Mapbox Directions** en dernier secours (voiture avec trafic, à pied, à vélo ; péages, autoroutes et ferries évités comme demandé).
- **Trafic** : celui de TomTom par-dessus Mapbox (bouchons et routes fermées) ; si TomTom ne répond plus, le trafic de Mapbox prend le relais. Péages et radars inchangés.
- Le logo Mapbox est réduit à son symbole (les conditions de Mapbox interdisent de le retirer).
- **Les lieux et la police de Mapbox** par défaut : ses icônes de commerces et services, ses noms de rues, sa police. **Un toucher sur un lieu ouvre toujours la vignette d'Igor** (Y aller, Wikipédia, Igor).
- Réglages → Lumière → **Style de la carte** : **Mapbox** (par défaut) ou **Igor Signature** (les épingles d'Igor, la police Rubik, sans noms de rues). `map_look: igor` dans la carte fait de même.
- **L'interface suit la lumière de Mapbox** — aube, jour, crépuscule, nuit — sur Igor Explorer comme sur l'écran déporté : dock, barre de recherche, vignettes, choix des itinéraires, question « meilleur itinéraire », panneaux. Les couleurs de la carte elle-même restent celles de Mapbox.
- **La flèche ne s'aplatit plus** quand la vue est très inclinée : couchée sur la route jusqu'à 42°, elle reste ensuite à cet angle au lieu de devenir un trait.

## 0.62.34 — Mapbox tel quel (carte de test)

- **Nouvelle carte `custom:igor-mapbox-card`** (« Igor · Mapbox ») : Mapbox Standard exactement comme Mapbox la fait — ses couleurs, sa police, ses bâtiments, façades, monuments et **arbres en 3D**, ses noms de rues, commerces et transports — en plein écran, rien d'Igor par-dessus. Son panneau (⚙) :
  - **Lumière selon l'heure** : Auto (suit le soleil : aube et crépuscule à moins de 6° de l'horizon, nuit sous −6°, jour au-dessus), ou tenue sur Aube, Jour, Crépuscule, Nuit ;
  - **Thème** : Standard, Estompé, Monochrome ; **Carte** : Standard ou Standard Satellite (ou votre style des options d'Igor) ;
  - **Affichage** : objets 3D, bâtiments, façades, monuments, arbres, noms des villes, des rues, commerces, transports, chemins piétons ;
  - **Trafic en direct Mapbox** et **relief 3D** (Mapbox Terrain).
- Sa **recherche** (Mapbox Geocoding) et ses **itinéraires avec trafic** (Mapbox Directions, driving-traffic), son point GPS avec la direction, sa boussole. Les choix sont gardés sur l'écran.
- Igor Explorer sur fond Mapbox : arbres, monuments et bâtiments 3D demandés explicitement.

## 0.62.33 — Mapbox comme fond de carte

- **Mapbox Standard sur Igor Explorer** : bâtiments et monuments en 3D, lumière selon l'heure (aube, jour, crépuscule, nuit, suivant le soleil de Home Assistant, ou tenue par « Jour et nuit »), ses propres noms de lieux. Ses noms de rues et ses commerces sont masqués : ce sont ceux d'Igor (la bibliothèque des lieux, le toucher sur une rue). Guidage, lieux, vignettes, sentiers, GPX, dock et Igor par-dessus ; les tracés d'Igor se rangent dans la 3D (couche « middle »), les épingles au-dessus.
- Options d'Igor : **clé Mapbox** (jeton public `pk.…`, jamais réaffiché ; un tiret l'efface) et **style Mapbox** facultatif (un style à vous de Mapbox Studio, `mapbox://styles/…` ; vide : Mapbox Standard). Le jeton est donné aux seuls écrans connectés (`/api/nives/mapbox`).
- Réglages → Carte 3D → Lumière → **Fond de carte** : TomTom, Mapbox ou Igor (ou `basemap: mapbox` dans la carte). Sans clé, ou clé refusée : retour à la carte habituelle, avec un message.
- Mapbox GL JS 3.36 chargé depuis Mapbox ; le logo et la mention Mapbox restent visibles (sous la barre de recherche), comme Mapbox l'exige.

## 0.62.32 — La carte d'Igor : noms, couleurs, tous les bâtiments

- **Carte d'Igor (OpenStreetMap sur Home Assistant) jusqu'au zoom 15** : tous les bâtiments, et non plus seulement les grands. La carte déjà téléchargée est complétée d'elle-même (les tuiles en place servent pendant ce temps). Taille : plusieurs dizaines de Go pour la France.
- **Une police par sorte de nom** (sur la carte d'Igor, et sur la carte TomTom autant que ses couches le permettent) : régions en capitales fines très espacées ; villes et villages en capitales étroites et grasses (Barlow Condensed) ; quartiers et lieux-dits en petites capitales espacées ; mers, lacs, rivières en italique bleu ; forêts et parcs en italique vert. Les noms viennent avec le zoom (régions et grandes villes de loin, villages, puis quartiers, parcs et rivières).
- **Plus de noms de rues sur la carte** : seuls les numéros de route, dans leur panneau (A et N rouges, D jaunes). **Un toucher sur une rue donne son nom** (et son numéro) dans la bulle, qui reste dans l'écran ; à défaut, OpenStreetMap (Nominatim) le dit.
- **Couleurs de la carte d'Igor** : prés vert clair, champs olive, forêts vert soutenu, villes gris lavande, eau turquoise, plages sable, autoroutes blanches de loin et jaunes de près ; la même logique en indigo la nuit. Le jour, la carte TomTom prend le même vert pour le sol et les forêts.
- Réglages → Carte 3D → Lumière → **Fond de carte** : TomTom (la carte d'Igor s'il ne répond pas) ou Igor.
- Polices embarquées en plus : Rubik fine et italique, Barlow Condensed (OFL).

## 0.62.31 — Rubik, la police d'Igor Explorer

- **Les noms de la carte** (villes, rues, lieux) en **Rubik** : sur la carte TomTom (police personnalisée du SDK) et sur la carte de secours (MapLibre 6). Les écritures non latines restent dans la police de TomTom.
- **L'interface** d'Igor Explorer aussi : barre de recherche, guidage, vitesse, barre d'arrivée, dock, vignettes, bulles.
- La police est embarquée dans le module (`frontend/fonts`, licence OFL) : aucun téléchargement extérieur.

## 0.62.30 — Igor Explorer : coins, lieux, stations, bâtiments, autoroutes

- **Coins arrondis du téléphone** : la barre de recherche, le guidage, la barre d'arrivée, le dock et les boutons de côté s'écartent des bords (18 px plus les marges du système), coins plus ronds ; le message (« Itinéraire changé ») ne passe plus sur les boutons de droite.
- **Lieux** : seulement de près (zoom 15 et plus : plus de nuée d'épingles en dézoomant, la carte s'allège) ; **plus de nom sous les épingles** ; **plus de doublons** (le même nom dans la même famille à moins de 300 m : une seule épingle, la mieux classée) ; plus d'arrêts de bus ni de tram (des dizaines de « Gare de… » autour d'une gare, à côté de la vraie), ni de panneaux d'information.
- **Stations-service** : uniquement celles du ministère (là d'où viennent les prix, à leur adresse déclarée), en épingle Igor, **le prix posé au-dessus de l'épingle** ; les prix ne s'affichent qu'à partir du zoom 13,5, pour les 12 stations les plus proches du centre de l'écran, et partent avec elles.
- **Correctif** : les épingles d'Igor (stations et radars) étaient masquées avec les lieux de TomTom (leur couche portait le même mot « pois ») — c'est pourquoi certaines stations n'apparaissaient pas.
- **Bâtiments** : chacun d'une nuance de bleu-gris (le jour) ou d'indigo (la nuit), prise dans une petite palette, toits plus clairs, **sans ombre** ; même chose sur la carte de secours (selon la hauteur).
- **Autoroutes en jaune** (bord jaune plus soutenu), le jour comme la nuit, sur TomTom et sur la carte de secours.

## 0.62.29 — Igor Explorer : retouches

- **Bouton des réglages de la carte** : la fenêtre s'ouvre à chaque fois. Elle était accrochée à la page, et la carte en plein écran (le vrai plein écran du téléphone) ne montre qu'elle-même : la fenêtre s'ouvrait invisible, n'apparaissait qu'après un retour arrière, et un second appui la refermait (« une fois sur deux »). Elle s'ouvre maintenant dans la carte.
- **Vignette d'un lieu** : une croix pour la fermer.
- **La bulle d'un point de la carte** (« Nouvel itinéraire », « Ajouter une étape ») et la fiche d'un lieu prennent les couleurs de la carte (indigo la nuit, clair le jour).
- **Sentiers balisés en tracés vectoriels** (plus d'images) : les relations de randonnée d'OpenStreetMap, gardées par Home Assistant par carré de 40 × 26 km (60 jours, `sentiers.sqlite` à côté de la bibliothèque des lieux), dessinées par la carte : GR rouge sur blanc, GRP rouge sur jaune, PR jaune (ou la couleur que le sentier déclare), leur numéro le long du tracé. **Un toucher sur un sentier : sa fiche** — nom et réseau, longueur, de… à…, dénivelé, balisage en clair (« Rouge (barre) sur blanc »), qui l'entretient, son site ; Rejoindre (l'itinéraire jusqu'à son point le plus proche), Voir (le sentier en entier, surligné), Garder (dans Rando, comme un GPX), Wikipédia, Igor (la rando préparée).
- **Igor sur la carte passe toujours par le modèle en ligne** (Mistral…), jamais par le modèle local de la maison : nouvelle adresse `/api/nives/ask` (une question sans conversation gardée, le verrou de la maison respecté).

## 0.62.28 — Carte de secours : bâtiments en 3D

- Les bâtiments de la carte de secours se dressent en relief dès le zoom 14 (la hauteur d'OpenStreetMap, sinon ses étages × 3 m, sinon environ trois étages), dans les couleurs d'Igor, éclairés en lavande la nuit ; les réglages « Bâtiments en 3D » et « Opacité » s'y appliquent.
- Correctif : les teintes faites pour la carte TomTom ne s'appliquent plus à la carte de secours (ses bâtiments gardaient la couleur du jour la nuit).

## 0.62.27 — La carte de secours d'Igor (France, hors TomTom)

- **Une carte de secours sur Home Assistant** : la France métropolitaine et la Corse en tuiles vectorielles OpenStreetMap (le fond de Protomaps, zooms 0 à 14), extraites par Home Assistant de la carte publique quotidienne de Protomaps (seulement les tuiles de la France, lues par plages : la planète n'est jamais téléchargée), en arrière-plan, morceau par morceau (un carré de zoom 8 et tout ce qu'il contient), reprise après un redémarrage, renouvelée tous les 90 jours. Les tuiles identiques (mer, champs) ne sont gardées qu'une fois ; les polices des noms aussi sont gardées. Fichier : `/share/igor/carte.sqlite` (sinon `/config/nives_offline/`), quelques Go.
- **Bascule automatique** : quand TomTom ne répond plus (style refusé, erreurs répétées : clé, quota, panne), la carte repart toute seule sur la carte de secours, aux couleurs d'Igor (indigo la nuit, vives le jour, suivant le soleil), avec le guidage, les lieux de la bibliothèque, les vignettes ; un message le dit. Au prochain chargement de la page, TomTom est réessayé.
- Réglages → Carte 3D → Performance → **Carte de secours** : « si besoin » (défaut) ou « toujours ».
- Correctif : après un changement de style (jour/nuit), les lieux de la bibliothèque reviennent tout de suite.

## 0.62.26 — Igor sur la carte : demander, guider, préparer

- **Demander à Igor** : le micro de la barre « Où allez-vous ? » (la reconnaissance vocale du téléphone ; sinon la question écrite, bouton « Igor » du panneau de recherche). « Trouve-moi un resto ouvert », « un beau point de vue pas loin », « qu'est-ce que c'est, là, à droite ? »… Igor reçoit l'heure, le mode de déplacement, la vitesse, la rue, le trajet en cours et les lieux de sa bibliothèque autour (et le long de la route), chacun avec sa distance, son côté (devant, à droite…) et ses horaires ; il répond en quelques phrases, à voix haute, et désigne les lieux : entourés de cyan sur la carte, listés sous sa réponse (un toucher : leur vignette ; « Y aller »).
- **Le guide du trajet** : au départ d'un trajet de 45 min ou plus en voiture, Igor dit en deux phrases ce qui vaut le coup sur la route ; au-delà de 2 h, où faire une pause ; et vers 1 h 50 de conduite, il propose une pause précise dans les 25 km à venir (`igor_guide: false` pour s'en passer).
- **La rando préparée** : dans Rando, le bouton Igor d'un tracé GPX : difficulté, heure limite de départ pour rentrer avant la nuit (coucher du soleil de Home Assistant), points d'eau et toilettes, ce qu'il ne faut pas manquer, d'après la bibliothèque des lieux le long du tracé.
- Serveur : `/api/nives/places/near` (les lieux de la bibliothèque autour de points, les plus proches d'abord, avec leur fiche).

## 0.62.25 — Les lieux d'Igor seuls, partout, toujours tous

- **Plus aucun lieu de TomTom** : sur Igor Explorer comme sur l'écran déporté de la voiture, seuls les lieux de la bibliothèque d'Igor (OpenStreetMap), dans les épingles d'Igor. Les stations-service passent aussi en épingle (leurs prix restent au-dessus).
- **Toujours l'intégralité** : plus de choix « masqués » ni de familles à cocher (l'onglet Lieux des réglages disparaît). Les lieux apparaissent dès qu'ils sont à l'écran et s'en vont avec lui ; de près, absolument tous ; un peu plus loin, tous sauf les arrêts de bus, les épingles qui ne tiennent pas côte à côte laissant la place aux plus importantes.
- **Écran déporté** : un toucher sur un lieu ouvre la même vignette qu'Igor Explorer (horaires, adresse, téléphone, Y aller, Étape, Appeler, Wikipédia, Igor) ; « Y aller » donne la destination à l'autoradio, qui guide.
- Le bouton Lieux du dock indique où en est la bibliothèque.

## 0.62.24 — La bibliothèque des lieux d'Igor (toute la France)

- **Une base de lieux à Igor, sur Home Assistant** : tous les points d'intérêt d'OpenStreetMap de France métropolitaine et de Corse (restaurants, points de vue, monuments, commerces, santé, parkings, gares, arrêts de bus, toilettes, eau potable, hébergements…), avec leurs horaires, téléphone, site et lien Wikipédia. Elle se remplit seule en arrière-plan, carré de 0,25° par carré (environ 2 400), une demande à Overpass à la fois, avec pause ; un carré refusé (Overpass occupé) est réessayé plus tard ou coupé en quatre ; chaque carré est relu tous les 30 jours. Compter une à deux journées pour la première construction, puis environ 1 Go.
- Fichier : `/share/igor/lieux.sqlite` (le dossier partagé, que les sauvegardes partielles peuvent laisser de côté), sinon `/config/nives_offline/lieux.sqlite`.
- **La carte lit ses lieux chez vous** (`/api/nives/places`, réservé aux comptes connectés) : là où la base couvre l'écran, plus aucune dépendance à OpenFreeMap ni à Overpass ; les fiches viennent aussi de la base. Le téléphone garde une copie de chaque zone vue (une semaine, et sans limite quand le réseau manque). Pendant la construction, OpenFreeMap reste le relais des zones pas encore lues.
- Le bouton Lieux indique l'avancement de la bibliothèque.
- Seuls les lieux sont gardés : la carte TomTom ne peut pas être stockée (licence et quota).

## 0.62.23 — Igor Explorer : dock, épingles, vignettes, randonnée

- **Dock** (`controls: dock`, le tableau de bord du téléphone) : « Où allez-vous ? » en haut, boutons carrés étiquetés en bas (Stations, Voix, Itinéraire, Lieux, Rando, Réglages), boussole et recentrage à droite, le tout aux couleurs de la carte (indigo la nuit, clair le jour). L'autoradio garde son rail.
- **Lieux en épingles** de la couleur de leur famille, la pointe sur l'endroit exact ; les points de vue passent en premier.
- **Vignette Igor** au toucher d'un lieu : pictogramme, nom, type, distance et temps estimé, horaires, adresse, téléphone, site (OpenStreetMap), et les actions Y aller, Étape, Appeler, **Wikipédia** (le résumé dans la vignette, puis l'article) et **Igor** (l'avis de l'IA sur le lieu, l'heure et les horaires pris en compte). Elle se ferme seule après 15 s sans toucher.
- **Randonnée** (bouton Rando) : les **sentiers balisés** (GR, GRP, PR, chemins locaux de Waymarked Trails, aux couleurs de leur réseau et avec leur balisage) et l'**import de tracés GPX** (gardés sur le téléphone, en orange, avec distance et dénivelé ; voir le tracé, aller au départ, supprimer).
- Le bouton « Lieux » masque ou affiche les lieux d'un toucher.

## 0.62.22 — Igor Explorer : à pied, à vélo, en transports en commun

- La carte s'appelle désormais **Igor Explorer** (nom de la carte dans Home Assistant et du tableau de bord du téléphone ; `custom:igor-gps-card` reste le même, rien à changer dans les tableaux de bord).
- **Tous les modes de déplacement** : en haut du panneau de destination, Voiture, Transports, À pied, Vélo (gardé sur chaque écran). À pied et à vélo : TomTom (sinon HERE, sinon les serveurs d'OpenStreetMap). En transports en commun : HERE Public Transit (clé HERE des options d'Igor), départ maintenant, jusqu'à trois trajets proposés avec leurs lignes et l'heure du premier départ, puis « Prenez le bus 73 direction … à …, descendez à … ». Hors voiture : ni radars, ni limitations, ni péages, ni vitesse OBD, rien envoyé à l'autoradio, la flèche n'est plus collée aux routes.
- **Compteur d'images** (Réglages → Carte 3D → Performance) : affiche aussi le retard du téléphone, le temps de réponse de Home Assistant et le nombre de mises à jour qu'il envoie par seconde, pour trouver d'où vient une lenteur.

## 0.62.21 — Carte à explorer : lieux, inclinaison selon le zoom, couleurs du jour

- **Lieux d'OpenStreetMap, dessinés par Igor** : restaurants, points de vue, monuments, parkings, pharmacies, gares, plages… sur toute la carte, à partir des tuiles d'OpenFreeMap (gratuites, sans clé, servies par un CDN et gardées par le navigateur : aucune requête à Overpass pour les afficher). Une seule famille d'icônes (disque de couleur, pictogramme blanc) : les lieux de TomTom sont masqués pour ne pas mélanger deux dessins. Les icônes ne se chevauchent jamais (les plus importants d'abord), les noms apparaissent en zoomant. Un toucher : « Nouvel itinéraire », « Ajouter une étape », « Fiche » (horaires, téléphone, site, Wikipédia, demandés à OpenStreetMap pour ce seul lieu). Radars et stations (avec leurs prix) restent ceux d'Igor.
- Réglages → Carte 3D → nouvel onglet **Lieux** : Igor, TomTom ou aucun, et neuf familles à afficher ou masquer.
- **Inclinaison selon le zoom** (téléphone et autoradio) : en 3D de près, de plus en plus à plat en dézoomant, et la 3D revient en rezoomant, comme la carte d'un jeu. Pendant un pincement la caméra suit sans couper le geste. Réglage « Inclinaison selon le zoom » (Caméra).
- **Couleurs du jour plus vives** sur la carte TomTom : verts francs, eau turquoise, quartiers et bâtiments gris-bleu, rues blanches, grands axes crème. Réglage « Couleurs de la carte le jour » (Lumière) : vives ou TomTom.
- **Nuit indigo** par défaut : sol indigo profond, eau un ton plus clair, parcs vert sombre, routes gris lavande, bâtiments indigo, noms clairs, à tous les zooms. Réglage « Couleurs de la carte la nuit » (Lumière) : indigo, bleu nuit, TomTom ou celles du style.

## 0.62.20 — Ombres d'Igor retirées

- Retrait de la lumière, du dégradé et des ombres portées ajoutés par Igor en 0.62.18 : les bâtiments 3D de TomTom ont déjà les leurs, et les deux se superposaient.

## 0.62.19 — GPS du téléphone seul à l'écran

- Une vue dont la carte GPS a `edge_to_edge: true` masque aussi le bandeau de Home Assistant (comme `kiosk` et `display_only`) : avec le nouveau tableau de bord « Igor GPS » (la carte seule, sans mur Igor ni bouton « Parler à Igor »), tout l'écran est la carte et ses encarts.

## 0.62.18 — Ombres sur les bâtiments de la carte

- **Bâtiments du fond de carte** (sans la 3D d'Igor) : lumière rasante du sud-ouest qui éclaire chaque face selon son orientation, murs plus sombres vers le sol, et ombres portées au sol — l'empreinte de chaque bâtiment, sombre, décalée à l'opposé de la lumière, plus loin pour un bâtiment haut (trois hauteurs). Le réglage « Ombres portées » en règle la force (0 : aucune).

## 0.62.17 — Seuls les bâtiments TomTom

- **Retirés** : les bâtiments Cesium (et le champ « Jeton Cesium ion » des options, et `/api/nives/cesium/endpoint`), les monuments détaillés (Tour Eiffel construite par Igor, modèles glTF `landmarks:`), les monuments 3D TomTom et les monuments éclairés. Restent les bâtiments de TomTom et leurs réglages, et la couleur des bâtiments du fond de carte avec « Couleurs de la carte la nuit ».

## 0.62.16 — Couleurs TomTom mesurées, flèches au sol, GPS toujours en grand

- **Couleurs de la carte « TomTom »** : palette reprise d'une mesure côte à côte avec la navigation de nuit de TomTom — sol #233c4b, zones bâties #294353, rues #375461, grands axes #456168 — et **bâtiments #456168** (toits éclairés, murs plus sombres), y compris les bâtiments du fond de carte quand la 3D d'Igor est coupée : ils étaient presque noirs.
- **Flèches au sol** : la pointe revient ; la queue part de la couleur du tracé et devient blanche dans le virage.
- **GPS** : s'ouvre toujours en grand ; le bouton agrandir / réduire est retiré (une carte affichée en petit, `compact`, s'ouvre toujours au toucher).

## 0.62.15 — Message du radar

- **Vue radar** : « vitesse conforme » à la limite ou en dessous, « ralentissez de N km/h » au-dessus (plus de « tout va bien » ni de « levez le pied »).

## 0.62.14 — Couleur du radar selon la vitesse

- **Vue radar (autoradio)** : orange tant que la vitesse est à la limite ou en dessous, rouge au-dessus (cadre, fond, barre, message).

## 0.62.13 — Affiché jusqu'au passage, sans minuterie

- **Vue de jonction** : le téléphone garde la jonction atteinte jusqu'à ce que la voiture en soit sortie (un rond-point jusqu'à sa sortie, une sortie ou un virage un peu après) au lieu de passer à l'instruction suivante dès le point de l'instruction ; l'autoradio la garde sans minuterie tant que le téléphone ne dit rien de neuf, jusqu'au passage.
- **Radar** : une fois annoncé, il reste jusqu'à ce qu'il soit dépassé (en ralentissant sous 90 km/h, la portée passait de 1 km à 500 m et il disparaissait).
- Revenir sur l'onglet Route en cours de route montre ce qui doit l'être à ce moment (vérifié : changement d'onglet, 40 s sans nouvelles du téléphone).

## 0.62.12 — Les jonctions d'abord

- **Priorité au centre de l'autoradio** : la vue de jonction passe avant tout (avant le radar, qui reste sur la frise) ; l'écran moteur ne s'ouvre plus pendant un guidage.
- **Sans ligne de YAML** : la carte de conduite et la carte GPS du téléphone utilisent d'elles-mêmes `input_text.voiture_jonction` quand il existe (`junction:` / `publish_junction:` ne sont plus nécessaires).
- **Entité absente** : la frise le dit (« vue des jonctions : entité input_text.voiture_jonction absente ») au lieu de rester muette.

## 0.62.11 — Plein écran du téléphone, écran moteur sans fausse alerte

- **`edge_to_edge: true`** (carte GPS du téléphone) : la carte se fixe sur toute la page, au-dessus de la barre d'Igor, et au premier toucher passe en vrai plein écran (barre d'état et bande de l'encoche comprises).
- **Écran moteur (autoradio)** : l'accélération se mesure sur la quasi-totalité de la fenêtre de 3 s et sur au moins 3 relevés de vitesse ; deux relevés à quelques dixièmes de seconde d'écart (un saut de 2 km/h) passaient pour une forte accélération — l'écran moteur apparaissait en sortie de rond-point. Seuils relevés (1,8 m/s², charge 85 %).

## 0.62.10 — Flèche en dégradé, sans risque

- **Flèche de la voiture** : le dégradé revient. Chaque flèche dessinée a ses propres noms de dégradés (une autre copie sur la page ne peut plus les masquer), et une couleur pleine sous chaque face : jamais de face transparente.

## 0.62.9 — Départ dans le bon sens, jonction à jour, flèche pleine

- **Itinéraire au départ** : à l'arrêt, le téléphone donne maintenant à TomTom le sens de la voiture — celui qu'elle avait en se garant, gardé sur le téléphone (à 40 m près). Sans lui, TomTom partait de la chaussée la plus proche, celle d'en face sur une route à deux chaussées, et l'itinéraire commençait par un demi-tour.
- **Vue de jonction (autoradio)** : gardée seulement tant que le téléphone ne dit rien de neuf ; un nouvel itinéraire ou plus de jonction l'efface aussitôt (elle restait jusqu'à 25 s, avec l'ancien rond-point).
- **Flèche de la voiture** : couleurs pleines au lieu de dégradés ; là où le navigateur ne trouvait pas les dégradés, les faces devenaient transparentes et il ne restait que le liseré blanc.

## 0.62.8 — Vue de jonction : autoradio, ou GPS du téléphone seul

- La vue de jonction (sorties, ronds-points…) n'apparaît plus sur le téléphone posé en écran déporté de l'autoradio (`display_only`) : elle est alors sur l'autoradio seulement. Sur le téléphone, elle n'apparaît qu'en mode GPS à part entière.

## 0.62.7 — Panneau des radars de feu, cartes qui ne tombent plus en « Erreur de configuration »

- **Radar de feu rouge / de passage à niveau** (autoradio) : le vrai panneau de danger français — triangle « feux tricolores » (A17) ou « passage à niveau » (A8) — au lieu d'un rond de vitesse avec le mot « feu » ; le message dit quoi faire : « arrêtez-vous au rouge », « ne vous engagez pas si ça sonne ».
- **Cartes Igor** : une erreur pendant une mise à jour ne remplace plus la carte par « Erreur de configuration » ; la carte reste affichée, l'erreur va dans la console du navigateur (et `window.__igorFaults`), la mise à jour suivante la redessine.

## 0.62.6 — Un seul écran guide la voiture

- **Un seul guide** : chaque écran qui ouvrait la carte « Téléphone · Carte » (un deuxième onglet, l'appli et un navigateur, une tablette ou un ordinateur resté sur la page) écrivait le guidage de l'autoradio depuis SA position et SON itinéraire, chacun par-dessus l'autre — d'où des virages qui n'existent pas. Désormais l'écran qui guide signe son signe de vie (le téléphone, avec son GPS en direct, l'emporte sur un écran sans GPS) ; les autres n'écrivent rien (guidage, jonction, itinéraires, voix, signe de vie) tant qu'il est en vie, et le disent. Une page cachée n'écrit jamais.

## 0.62.5 — Réglages de la carte à la taille de l'autoradio

- **Fenêtre des réglages de la carte** (1024 × 600, 1280 × 720) : chaque ligne prend la hauteur de son contenu (les lignes étaient toutes forcées à la même hauteur sur un écran bas, et leurs choix débordaient sur les suivantes) ; les choix ne se replient plus en colonne : ceux qui en ont beaucoup passent sous le nom du réglage, sur toute la largeur. Vérifié sur tous les onglets, à 1024 × 600, 1280 × 720 et sur téléphone.

## 0.62.4 — Verrouillage de l'autoradio par son compte

- **Verrouillage sans téléphone** : quand les options d'Igor désignent le compte de l'autoradio (« écran de la voiture »), c'est ce compte, vérifié par Home Assistant à chaque demande (`/api/nives/screen`), qui fait de l'écran l'autoradio — plus un repère dans le navigateur. Vider le cache, `?igor_autoradio=0` ou l'appui long sur le cadenas (« Écran libre ») ne le déverrouillent plus : seul votre téléphone le fait. Sans compte désigné, l'ancien fonctionnement reste.

## 0.62.3 — Le téléphone guide, l'autoradio affiche

- **Guidage de l'autoradio** : tant que le téléphone envoie son guidage (`publish_turn`) ou son signe de vie, l'autoradio affiche exactement ce qu'il donne — position, virages, distances, tout vient du GPS du téléphone. L'autoradio ne reprend la main avec son propre GPS (mode dégradé) qu'après 45 s sans aucune nouvelle du téléphone (20 s avant, et sur le seul signe de vie).

## 0.62.2 — Couleurs de toute la carte, plaque de rue, musique

- **Couleurs de la carte la nuit** (« par défaut », « bleu nuit », « TomTom ») : passent maintenant par le thème officiel du kit TomTom, qui recolore toute la carte — sol, eau, bois, parcs, zones bâties, chaque classe de route et ses bords, les noms et leurs halos — et garde la teinte d'un changement de style à l'autre. « par défaut » remet les couleurs d'origine.
- **Plaque de rue** (autoradio) : le nom défile dans les marges de la plaque, sans jamais toucher son bord.
- **« reste »** : la distance, et les minutes en dessous — plus rien de coupé.
- **Musique** : un titre n'est affiché que s'il a vraiment changé récemment (pendant le trajet, ou dans les 6 dernières heures) ; une session seulement mise à jour pour une lecture, une pause ou la position garde le titre d'il y a des jours — dans ce cas « Musique en lecture / en pause · titre inconnu ».

## 0.62.1 — Autoradio : horloge décalée, vue de jonction stable, textes qui défilent

- **Horloge de l'autoradio** : la fraîcheur des messages du téléphone (guidage, radar, jonction, panneau de rue, limitation) se mesure maintenant à leur réception, sur l'horloge de l'autoradio, et non plus en comparant l'heure du téléphone à la sienne. Une horloge décalée faisait croire le téléphone muet : l'autoradio reprenait le guidage avec son propre GPS (en retard, « radars : liste officielle · sans stations ») et la vue de jonction ne s'affichait pas.
- **Vue de jonction** : une fois affichée, elle reste jusqu'au passage du carrefour (la sortie du rond-point), même si un message du téléphone tarde ; la distance continue avec la vitesse de la voiture.
- **Colonne guidage** : pendant la vue, « après le rond-point · … » (ou « après la sortie »), et seulement quand la vue est bien à l'écran.
- **Textes trop longs** (guidage, en-tête « devant vous ») : ils défilent au lieu d'être réduits ou coupés.

## 0.62.0 — Bâtiments Cesium et monuments détaillés

- **Source des bâtiments 3D** (Réglages de la carte → Bâtiments) : TomTom, ou **Cesium** — les bâtiments d'OpenStreetMap en 3D (Cesium OSM Buildings), dessinés par Igor, la nuit dans le bleu-gris de la teinte choisie ; ceux de TomTom sont masqués pendant ce temps.
  - Nouveau champ « Jeton Cesium ion » dans les options d'Igor. Le jeton reste dans Home Assistant : le téléphone ne reçoit que l'adresse du jeu de données et l'accès temporaire que Cesium donne pour lui seul (`/api/nives/cesium/endpoint`).
- **Monuments détaillés** : la Tour Eiffel construite par Igor (ses quatre piliers, ses arches, ses deux étages, sa flèche, son treillis), dorée la nuit — plus lumineuse au pied —, et vos propres modèles glTF (`landmarks:` sur la carte, par ex. dans /config/www), éclairés par en dessous la nuit.

## 0.61.3 — Teinte TomTom sur toute la carte, monuments éclairés, Monuments 3D retiré

- **Teinte de la nuit « TomTom » / « bleu nuit »** : toutes les couleurs du fond de carte (sol, parcs, eau, bâtiments, rues) sont maintenant tournées vers la teinte choisie, plus seulement quelques couches reconnues par leur nom ; le sol texturé de TomTom est redessiné avec ces couleurs.
- **Monuments éclairés la nuit** : plus de lueur au sol (elle donnait des taches blanches et des bâtiments « en verre ») ; les bâtiments marqués monuments prennent une couleur pierre éclairée.
- **Monuments 3D retiré** : sans l'accès privé de TomTom, aucun monument n'arrivait, ceux de la carte disparaissaient et la carte ralentissait.

## 0.61.2 — Lueur des monuments la nuit

- **Lueur des monuments** (Réglages de la carte → Bâtiments) : la nuit, les bâtiments que la carte marque comme monuments (Notre-Dame, cathédrales…) ont leurs murs éclaircis comme sous des projecteurs, et une lueur douce au sol tout autour. Tiré des bâtiments de la carte elle-même : rien à télécharger, fonctionne aussi bâtiments 3D coupés.

## 0.61.1 — Monuments 3D, teinte de nuit TomTom

- **Monuments 3D** (Réglages de la carte → Bâtiments) : les modèles détaillés des bâtiments connus de TomTom (Orbis 3D Landmarks), seuls, sans les autres bâtiments. TomTom les garde en accès restreint : la clé doit avoir l'accès « Orbis 3D Landmarks » ; sinon la carte le signale une fois.
- **Teinte de la nuit « TomTom »** : les couleurs relevées sur la navigation de nuit de TomTom — sol bleu-gris, rues un ton plus clair, eau bleu ardoise, murs des bâtiments 3D #425f69.

## 0.61.0 — Vue de jonction, flèche et flèches au sol façon TomTom, teinte et éclairage de nuit

- **Vue de jonction sur l'autoradio** (`junction:` sur igor-drive-card, `publish_junction:` sur la carte du téléphone) : à l'approche d'une sortie, d'une bifurcation, d'un échangeur, d'un rond-point ou d'un carrefour, toute la colonne du centre montre la route telle qu'on la voit, tracé cyan avec son halo, sans flèche. Elle disparaît dès que la voiture est dans le carrefour (à la sortie pour un rond-point).
  - 15 modèles (sorties, bifurcation, échangeur, insertion, fin de voie, péage, carrefours, rond-point, demi-tour, présélection), choisis et réglés par l'itinéraire TomTom (angle du virage, voies, n° de sortie, panneau).
  - **Forme réelle** : les routes qui se rejoignent au carrefour sont lues sur la carte du téléphone (nombre et angles) — un rond-point à 5 branches est dessiné avec ses 5 branches.
  - **Panneaux** : celui de la sortie (n°, routes, villes) et celui de la route qui continue (son numéro et la ville suivante, cherchée 4 km plus loin).
  - Pendant la vue, le guidage de gauche montre l'instruction suivante.
- **Téléphone** : la même vue s'ouvre en haut de la carte, seulement en guidage et carte qui suit la voiture, pour les sorties, bifurcations, ronds-points et présélections (`junction_inset: false` pour la couper).
- **Flèche de la voiture** façon TomTom : épaisse, bords arrondis, liseré blanc, épaisseur visible.
- **Flèches au sol** : le tronçon du virage devient blanc et se fond dans le tracé aux deux bouts, sans pointe.
- **Bulles des itinéraires de rechange** avec pictogrammes : chrono, €, feuille (sans ZFE).
- **Réglages de la carte** : « Éclairage des bâtiments la nuit » (fenêtres et façades éclairées) et « Teinte de la nuit » (gris ou bleu nuit).
- Serveur : la ville est rendue par `nives.car_limit` ; les instructions TomTom gardent l'angle du virage et le type de jonction.

## 0.60.1 — Cyan Igor sur l'autoradio, tracé et flèche façon TomTom sur le téléphone

- **Autoradio, une seule couleur** : la barre d'itinéraire, la flèche du guidage, le téléphone (« sur le socle ») et les messages (« lecture auto », liseré, boutons) prennent tous le cyan Igor.
- **Barre d'itinéraire** : cyan uni, sans reflet ni lueur ; au début, un point blanc cerclé « vous êtes ici » à la place de la flèche (il se détache du cyan). Les bouchons et les tirets qui défilent restent.
- **Carte du téléphone, comme la navigation TomTom** : nouvelle couleur de route « TomTom » (bleu clair, cœur plus lumineux, halo doux), par défaut dans tous les préréglages (une couleur déjà choisie dans les réglages est gardée) ; nouvelle flèche (face gauche blanche, face droite bleu clair, liseré clair).
- **Trajet déjà parcouru « pâle »** : la même couleur estompée, sans halo.
- **Guidage** : le panneau de ville vide n'apparaît plus quand la ville est inconnue.

## 0.60.0 — Voies et sorties, trajet effacé en direct, autoradio peaufiné

- **Voies et sorties** : à l'approche d'une sortie ou d'un échangeur (1,5 km avant, 800 m en ville), la page centrale de l'autoradio montre, comme pour les radars, le panneau (bleu autoroute, vert nationale, blanc sinon) avec le numéro de sortie, les numéros de route et les villes, et les voies en perspective, celles à prendre dans la couleur du tracé avec son halo. Le téléphone envoie ces données avec le guidage (`publish_turn`, champs ajoutés à la fin : compatible). Sur la carte, les voies sont dessinées au lieu des flèches texte.
- **Trajet déjà parcouru** : « effacé » efface la route sous la flèche en direct (plus par blocs) ; « pâle » garde la route derrière dans sa propre couleur estompée, halo compris ; « laissé » laisse la route telle quelle. Les couleurs des bouchons suivent la route raccourcie.
- **Halo** fondu sur toute sa largeur ; le fil blanc au centre devient un reflet léger.
- **Préchargement des tuiles** : avant un virage, les tuiles autour du virage et sur les 2 km suivants sont demandées à l'avance (`prefetch: false` pour couper).
- **Sens de circulation** : la flèche ne part plus à contresens dans un virage ; le demi-tour n'est retenu qu'après 6 s dans l'autre sens.
- **Plein écran** (`edge_to_edge: true`) : la carte du téléphone occupe tout l'écran, encoche comprise, en portrait comme en paysage. Les liens d'erreur de la carte ne s'affichent plus qu'en débogage.
- **Autoradio** :
  - vignette direction : les panneaux de rue et de ville vont jusqu'au bord ; un texte trop long passe en police plus petite, puis défile ;
  - moteur : les libellés gris « max » retirés (les repères rouges restent) ; le 0-100 dans une pastille sous le compte-tours ;
  - rapport engagé : il ne change qu'une fois stable (1,2 s, 2,5 s pour un saut de deux rapports), jamais pendant la chute ou la montée de régime d'un changement de vitesse ;
  - barre d'itinéraire : la flèche du GPS tout au début, la route avec ses couleurs et son halo ;
  - vignettes : sur une ligne, avec pictogrammes ; un texte long défile ;
  - télémétrie : la dernière minute est gardée entre les onglets.

## 0.59.3 — Itinéraires de rechange : seulement à la bifurcation, seulement s'ils valent la peine

- Un itinéraire de rechange n'est plus dessiné par-dessus le trajet : seulement sa partie à lui, de la bifurcation au point où il rejoint la route ; un itinéraire qui ne quitte jamais le trajet n'apparaît pas.
- Il n'apparaît que s'il vaut la peine : plus rapide (une minute au moins), moins cher (un euro au moins : sans péage, moins de gazole) ou sans la ZFE que le trajet traverse ; un itinéraire qui entre dans une ZFE que le trajet évite n'est jamais proposé. La bulle dit pourquoi : « −3 min », « −6 € · +4 min », « sans ZFE ».
- La comparaison se fait avec ce qu'il reste du trajet (les itinéraires de rechange partent de la voiture), plus avec sa durée totale. Les choix laissés de côté au départ suivent la même règle.

## 0.59.2 — La conversion Tasker reconnaît telegram_bot.send_message

- `nives.tasker_convert` reconnaît aussi la forme qu'écrit l'éditeur de Home Assistant : `telegram_bot.send_message` avec `entity_id: notify.ha_command` sous `data:` (et `parse_mode`, `metadata`) ; elle devient `script.tasker_envoyer` avec le même message. Les envois vers une autre conversation (photos d'intrusion…) ne sont pas touchés.

## 0.59.1 — La météo sans position, l'autoradio à jour

- `weather.igor_voiture` n'est plus « indisponible » quand la voiture ne donne pas sa position (GPSLogger arrêté) : sa dernière position connue, sinon la maison (attribut `position` : voiture, dernière position connue ou maison). Créée dès qu'une clé HERE est donnée.
- Autoradio : le choix des itinéraires montre aussi la météo de chaque trajet (« Pluie 14:42 · arr. 9 °C ») ; sa recherche de stations prend le nouveau style : logos, étiquettes de la pompe, trois tris (sur le trajet, plus proches, moins chères), le carburant choisi d'un toucher.

## 0.59.0 — Météo HERE, vignettes de la barre, stations refaites

- **`weather.igor_voiture`** : la météo là où est la voiture (HERE), avec ses prochaines heures et « prochainement » (« pluie vers 15 h ») ; demandée toutes les 30 minutes en roulant, toutes les heures à l'arrêt. Créée quand une clé HERE et la position de la voiture sont dans les options d'Igor. À mettre dans la barre (`weather:`) à la place de l'ancienne météo.
- **Météo du trajet** (`nives.route_weather`) : un point tous les 40 km environ, à l'heure où la voiture y passera ; ce qui gêne la conduite devient une zone (pluie, neige, verglas, brouillard, orage, vent fort), annoncée une fois 5 minutes avant. La météo à l'arrivée. Sur chaque choix d'itinéraire : son pire temps et la météo d'arrivée.
- **Barre de l'autoradio** : chaque point se touche et ouvre sa vignette au-dessus de lui — une seule à la fois, fermée seule après 6 s (un toucher la garde 6 s de plus) : station (tous ses carburants, prix, n/a ou rupture, adresse), radar (limite, votre vitesse), bouchon (longueur, retard), péage, météo (longueur, conseil), arrivée (heure, météo). Bandes météo sous la route (pluie en pointillé bleu, neige blanche, verglas, brouillard gris, orage violet, vent orange) ; la météo d'arrivée dans l'en-tête.
- **Étiquettes des carburants** : celles de la pompe (norme européenne) — carré B7 (gazole), ronds E5, E10, E85, losange LPG — à la place des pastilles.
- **Stations** : trois tris (sur le trajet, les plus proches, les moins chères), le carburant choisi, le prix en grand sur chaque ligne, la moins chère en vert, « Prix » ; sur un téléphone en portrait, les boutons sous la station.
- Plafond HERE par défaut : 300 demandes par jour.

## 0.58.2 — L'autoradio marque aussi le péage estimé

- Choix des itinéraires sur l'autoradio : un péage estimé (sans prix de HERE) est affiché « péage ≈ … » et « total ≈ … », comme sur la carte.

## 0.58.1 — Plus de « péage ? »

- Choix de l'itinéraire : quand HERE ne donne pas le prix (pas de clé, plafond du jour atteint, pas de réponse), le péage est **estimé** au lieu d'un point d'interrogation : la longueur des sections à péage × 0,10 €/km (la moyenne des autoroutes françaises pour une voiture), affiché « péage ≈ … » et le total « ≈ … ». Un itinéraire sans section à péage dit toujours « sans péage », sans rien demander.

## 0.58.0 — HERE : prix des péages, coût des itinéraires, secours de TomTom

- Options d'Igor : **clé HERE** (gardée dans Home Assistant, jamais réaffichée ; « - » l'efface) et **plafond de demandes HERE par jour** (150 par défaut, 0 : jamais), pour ne jamais dépasser la part gratuite sans le savoir.
- `nives.route` : le **prix des péages** de chaque itinéraire (HERE, l'itinéraire tenu sur les mêmes routes par des points de passage), seulement quand TomTom y voit une section à péage, gardé 30 minutes (les recalculs toutes les 3 minutes ne redemandent rien). Option `tolls: false`.
- **Secours** : sans réponse de TomTom (pas de clé, refus, silence), l'itinéraire vient de HERE (avec ses instructions en français et ses péages, sans les tronçons de bouchons), et les incidents de trafic aussi.
- Nouvelles actions : `nives.here_weather` (la météo maintenant et les prochaines heures en un point), `nives.here_parking` (les parkings autour d'un point), `nives.here_check` (chaque service HERE essayé une fois avec la clé : ce qui répond, et le compte du jour).
- Carte GPS, choix de l'itinéraire : sous chaque choix, **péage + gazole = total** (et l'écart avec le premier). Le gazole : longueur × `consumption` (L/100, sinon 6,5) × `fuel_price` (sinon la moyenne des stations autour). Un péage inconnu reste « péage ? ». L'autoradio (choix des itinéraires) affiche aussi le péage et le total.

## 0.57.1 — La recherche de stations répond de nouveau

- « Stations » ne trouvait plus rien : la liste dépendait d'abord d'OpenStreetMap et d'OSRM (serveurs gratuits souvent saturés) ; le flux du ministère ne servait qu'aux prix. Les deux sont maintenant demandés en même temps, et la liste officielle des stations du ministère suffit seule : sur le trajet d'abord quand on est guidé (dans l'ordre où elles viennent), puis les plus proches. Chaque ligne donne le prix du gazole.

## 0.57.0 — Relief en option, prix des stations à leur place

- **Relief** de retour dans Réglages → Carte 3D → Sol & nature, éteint par défaut : collines, vallées et leur ombrage, chargés seulement quand on l'allume. Coupé pendant le guidage (avec le relief, les bâtiments cachent la route) ; l'ombrage reste.
- **Prix des stations sur la carte TomTom** : une étiquette seulement là où TomTom dessine son pictogramme de station — dézoomé, plus de pictogramme, plus de prix (fini les prix sur toute l'Île-de-France) —, posée sur ce pictogramme, un peu plus haut, et une seule par pictogramme (la station la plus proche). Les étiquettes suivent la vue chaque seconde (zoom, déplacement). Sur une autre carte, pas de prix sous le zoom 13.

## 0.56.2 — Plus de relief

- Le relief du sol (collines et vallées en 3D) et l'ombrage des collines sont retirés : peu visibles sur la plupart des trajets, ils coûtaient des données à charger et du calcul à chaque image, et le relief faisait passer la route sous les bâtiments (MapLibre plaque alors les traits sur le sol). La coupure pendant le guidage de la 0.56.1 devient inutile ; les réglages « Relief » et « Ombrage des collines » disparaissent.

## 0.56.1 — La route entière visible à travers les bâtiments

- Avec le relief du sol allumé, MapLibre plaque tous les traits (la route, ses flèches, le trafic) sur le sol avant de dessiner les bâtiments : ceux-ci les cachaient, quel que soit l'ordre des couches, et seule la pointe des flèches (un symbole) passait devant. Pendant le guidage, le relief est désormais coupé (le sol devient plat, l'ombrage des collines reste) : la route, les flèches et le trafic passent par-dessus les bâtiments. Le relief revient à la fin du guidage.

## 0.56.0 — Réglages de la carte simplifiés, fenêtre réparée sur téléphone

- **Arbres de rue retirés** (OpenStreetMap) : trop lourds pour un téléphone. Restent les arbres des bois du SDK TomTom, éteints par défaut.
- **Trafic sur toute la carte** : « aucun » ou « traits TomTom » (« sur la chaussée » retiré ; un ancien réglage devient « traits TomTom »).
- **La route toujours par-dessus tout** — sol, bâtiments 3D, arbres —, avec les traits de trafic TomTom, les flèches et le chemin parcouru, mais **sous les noms de rues, les lieux, les panneaux et les étiquettes**. Le réglage « Place de la route » (au sol, en transparence, sous les noms, par-dessus tout) et son curseur de transparence sont retirés.
- **Épaisseur** : petite, moyenne ou large. « La chaussée » et « la route elle-même » sont retirées : le tracé vient de TomTom Orbis (0.55.0) et colle déjà à la carte. Un ancien réglage devient « moyenne ».
- **Fenêtre Carte 3D sur téléphone** : les lignes de réglages se chevauchaient (les choix d'une ligne débordaient sur les suivantes). La mise en page « téléphone » était écrasée par celle de l'autoradio, et la grille donnait à chaque ligne la même hauteur ; chaque ligne prend maintenant la hauteur de ses choix. Vérifié à 412 × 915 et 1024 × 600.

## 0.55.1 — Les arbres ne font plus tomber le téléphone

- Les arbres 3D (des milliers de formes) faisaient ramer la carte au point d'arrêter le téléphone (écran noir, autres applications fermées). Deux défauts : les **arbres des bois** (SDK TomTom) étaient créés allumés au démarrage, avant la lecture des réglages ; les **arbres de rue** (OpenStreetMap) étaient téléchargés et construits même réglés sur « non ».
- Désormais les deux ne sont créés que si les réglages les demandent (Réglages → Carte 3D → Sol & nature), et rien avant la lecture des réglages. Éteints, les arbres de rue sont retirés de la mémoire, pas seulement cachés. « Épuré » ne met plus les arbres des bois. Les deux réglages portent la mention « très lourd, déconseillé sur téléphone ».
- Mode fluide : les arbres partent en premier (avant les ombres).
- Sans réglages (`settings`), `sdk_trees: true` et `trees: true` les demandent ; par défaut : aucun.

## 0.55.0 — Le tracé de TomTom Orbis, la carte affichée

- `nives.route` : après la route classique de TomTom (instructions, voix, heure d'arrivée, bouchons, limitations, voies, péages), Igor redemande **le même chemin à TomTom Orbis** — la carte que l'on voit — en lui donnant la route classique comme points d'appui. Le **tracé dessiné** devient celui d'Orbis : il suit les routes de la carte (la bonne chaussée d'un boulevard, les bretelles, les ronds-points) comme sur Waze ou un vrai GPS TomTom. Les bouchons, limitations, voies, péages, tunnels, ferries et zones à faibles émissions de la route classique y sont reportés à leur place ; les virages et les flèches se placent sur le nouveau tracé ; tout le reste vient de la route classique.
- Si Orbis ne répond pas, ou propose un autre chemin (plus de 15 % de longueur d'écart, ou la route classique à plus de 60 m de son tracé), le tracé classique reste : rien ne change pour le guidage. Une demande de plus à TomTom à chaque calcul d'itinéraire (pas pour les itinéraires de rechange).
- Mode débug de la carte : « tracé : TomTom Orbis » ou « TomTom classique ». Option `orbis: false` de `nives.route` pour revenir au tracé classique.

## 0.54.1 — « La route elle-même » : un seul trait, lisse, posé sur la bonne chaussée

- Fini la recopie des morceaux de rue de la carte (coupés par tuile, voie par voie : le tracé sautait d'une chaussée à l'autre, faisait des marches et des angles, et perdait dégradé et halo). L'itinéraire reste une seule ligne lisse — dégradé des bouchons, couleur après l'étape, liseré, halo, flèches, chemin parcouru — mais :
  - **de la largeur de la route** telle que la carte la dessine (la largeur du style pour la route où roule la voiture) ;
  - **décalée sur la chaussée de droite** quand la carte dessine deux chaussées et que TomTom passe au milieu : un décalage mesuré tous les 6 m à l'écran, lissé sur une trentaine de mètres (valeur médiane, puis moyenne) ; il glisse, il ne saute pas. Les petits écarts (moins de 1,5 m) sont ignorés.

## 0.54.0 — La route elle-même, coloriée

- Réglages → Carte 3D → Route & noms → Épaisseur : **« la route elle-même »**. L'itinéraire n'est plus un trait posé sur la carte : Igor retrouve les routes que la carte dessine sous l'itinéraire et les redessine avec leur propre forme et leur propre largeur (celles du style), aux couleurs du trajet — bleu, orange et rouge des bouchons, couleur « après l'étape », gris du chemin parcouru, et le blanc des flèches aux virages, qui deviennent la route elle-même avec leur pointe.
- Boulevards à deux chaussées : le tracé de TomTom passe par le milieu (entre les deux) ; Igor prend la chaussée de droite, celle du sens de la voiture. D'une rue à l'autre, le dessin passe par le carrefour.
- Seulement ce qui est à l'écran, recalculé toutes les 1,5 s ; vu de loin (sous le zoom 13), le trait habituel. Avec « en transparence », la route coloriée se voit aussi à travers les bâtiments.

## 0.53.1 — Les flèches font partie du tracé

- Flèches de manœuvre : découpées dans la ligne même de la route (ses virages lissés), elles en ont exactement la largeur, le liseré (couleur du bord de la route) et les bouts arrondis — la route qui devient blanche au virage, plus un trait posé dessus. La pointe a le même liseré, coins arrondis, sans trait à la jonction. Une flèche s'arrête avant le virage suivant, et sa queue raccourcit à mesure que la voiture arrive dessus.

## 0.53.0 — Flèches sur la route, chemin parcouru, route vue à travers les bâtiments

- `igor-gps-card` : **flèches blanches sur le tracé** aux deux prochains virages (moins de 2 km), comme sur TomTom : la route avant le virage, la route après et une pointe dans le sens du départ (plus longue aux ronds-points). Une flèche disparaît dès que la voiture a passé le virage ; les « tout droit », départs et arrivées n'en ont pas. Leur largeur suit l'épaisseur de la route (« la chaussée » comprise).
- **Chemin parcouru** en guidage : c'est maintenant le dessin de l'itinéraire lui-même, de la largeur de la route et posé dessus (le bleu disparaît derrière la voiture), et plus la trace du GPS, qui zigzaguait quand la position sautait. Un recalcul repart du même trait. Réglages → Carte 3D → « Trajet déjà parcouru » : caché, pâle (gris) ou visible (couleur « après l'étape »). Hors guidage, la trace calée sur les routes reste comme avant.
- Place de la route : **« en transparence »**, nouveau choix et réglage de « Épuré » et « Réaliste » : la route est au sol, cachée par les bâtiments comme en vrai, mais on la devine à travers eux (copie pâle par-dessus) : la suite du chemin se voit toujours. Nouveau curseur « Route vue à travers les bâtiments » (15–80 %, 45 % par défaut).

## 0.52.9 — La route et le trafic de la largeur de la chaussée

- Réglages → Carte 3D → Route & noms → Épaisseur : **« la chaussée »** — la route prise, large d'une vraie chaussée (environ 9 m), qui grossit et maigrit avec le zoom comme la route elle-même ; le halo, le liseré et le filet suivent, le dégradé des bouchons aussi.
- Trafic sur toute la carte : **« sur la chaussée »** — chaque route teintée de son trafic sur toute sa largeur, adoucie, avec un halo, sous l'itinéraire et les noms (les données du trafic de TomTom, redessinées par Igor) ; « traits TomTom » garde les lignes d'origine, « aucun » les masque. « Réaliste » l'active.

## 0.52.8 — Moins de travail par image, le trafic au choix

- Réglages → Carte 3D → Route & noms : **Trafic sur toute la carte** (aucun / afficher). Les lignes vertes, orange et rouges du style TomTom sur chaque route sont masquées par défaut : l'itinéraire porte déjà ses ralentissements, en dégradé.
- Performance : **Lissage des bords** (auto / oui / non). Le lissage (MSAA) coûte cher sur un téléphone ; en « auto » il est coupé sur un écran très fin (2 pixels d'écran ou plus par pixel), dont la finesse suffit. Appliqué à la prochaine ouverture de la carte.
- Préréglage « Épuré » plus léger : sans ombres ni reflets (les ombres font dessiner chaque bâtiment deux fois), sans trafic sur toute la carte.

## 0.52.7 — La carte du téléphone reste nette

- `igor-gps-card`, mode fluide : quand la carte peine, il retire d'abord ce qui coûte cher et se voit peu — ombres et reflets des bâtiments, arbres, relief, textures — et ne touche à la netteté qu'en tout dernier, sans jamais descendre sous 1,5 pixel d'écran par pixel de carte. Avant, son premier geste était de baisser la netteté, jusqu'à 1 : la carte devenait floue. Le compteur d'images dit ce qui a été allégé.
- Netteté (Réglages → Carte 3D → Performance) : « maximale » prend toute la finesse de l'écran (jusqu'à 3, au lieu de 2), « normale » 2, « économe » 1,5 (au lieu de 1).

## 0.52.6 — La fenêtre Carte 3D en portrait

- Fenêtre Carte 3D sur un téléphone tenu droit (moins de 600 px de large) : plein écran, les préréglages sur deux lignes, chaque réglage sur sa ligne sans déborder sur le suivant. Vérifié à 412 × 915 (Pixel Fold fermé).

## 0.52.5 — Le téléphone règle sa carte comme l'autoradio

- `igor-gps-card` avec `settings:` : le bouton « Couches » devient « Carte » et ouvre la même fenêtre que Réglages → Carte 3D sur l'autoradio (préréglages, bâtiments, route et noms, repères, sol, lumière, caméra, performance) — un seul réglage pour les deux écrans, appliqué en direct. L'ancienne liste de points d'intérêt, sans effet sur la carte TomTom 3D, n'est plus proposée.

## 0.52.4 — La carte du téléphone plus légère

- `igor-gps-card` : la carte ne refait plus son travail à chaque changement d'état de la maison (la voiture en envoie plusieurs par seconde) — seulement quand l'une de ses propres entités change. Sur le banc : 20 changements sans rapport, 0 recalcul (20 avant).
- Réglages → Carte 3D → Performance : **Images par seconde** (30, 45 ou 60 ; 45 dans « Épuré », 30 dans « Économie ») et un **compteur d'images** en coin de carte, pour mesurer sur le téléphone.

## 0.52.3 — Les commandes vers Tasker passent par la voie directe, sans rien réécrire à la main

- **`nives.tasker_convert`** (administrateurs) : recense dans `automations.yaml` et `scripts.yaml` chaque étape qui envoie une commande à Tasker par `notify.ha_command` (Telegram) — aussi dans les « choisir », « si / alors / sinon », « répéter » — et la remplace par `script.tasker_envoyer` avec **le même message** : la voie directe d'abord (intent Android, accusé de réception), Telegram en secours. Par défaut elle ne fait que lister (`dry_run`). Pour de bon : une copie de chaque fichier d'abord (`….avant-tasker-AAAAMMJJ-HHMMSS`), puis les automatisations et les scripts rechargés. Une étape qui envoie aussi à d'autres entités n'est pas touchée, seulement nommée ; les autres fichiers YAML (paquets) qui citent l'entité sont listés, à changer à la main.

## 0.52.2 — Des repères d'arrivée et d'étape au choix

- `igor-gps-card` : cinq styles pour l'arrivée et pour les étapes, chacun réglable à part (Réglages → Carte 3D → Route & noms, ou `marker_dest` / `marker_stop`) — **épingle** (blanche, fin damier au cœur), **balise** (un faisceau de lumière qui monte, un anneau au sol), **anneau au sol** (couché sur la route), **damier** (carré noir et blanc aux coins arrondis), **drapeau** (l'ancien). L'arrivée porte une étiquette « Tours · 18:42 » tenue à jour ; les étapes sont numérotées, de la couleur « après l'étape ». Les préréglages : balise pour l'arrivée, épingle pour les étapes.

## 0.52.1 — La route en deux couleurs autour de l'étape

- `igor-gps-card` : avec une étape, la route est bleue jusqu'à elle puis cyan au-delà, comme Waze (`route_color`, `route_color_after` : bleu, cyan, violet, jaune, gris) ; les bouchons gardent leur orange ou leur rouge par-dessus. Réglages → Carte 3D → Route & noms : nouvelle ligne « Couleur après l'étape ».

## 0.52.0 — Télémétrie, maximums, départ lancé, défauts ignorés

- **`igor-telemetry-card`** (nouvelle) : le moteur comme un ingénieur piste. En haut, huit valeurs en direct (régime, vitesse et rapport, charge, turbo, débit d'air, puissance et couple estimés, rampe) ; au centre, toutes les courbes sur la dernière minute, sur le même axe de temps, passages de rapport en pointillés — remplies dès l'ouverture par l'historique de Home Assistant ; à droite, la courbe puissance / couple de votre moteur, construite seule à chaque pied au plancher (débit d'air → carburant → puissance, une estimation), sur la courbe d'usine en pointillés (`power_max`, `power_rpm`, `torque_max`, `torque_rpm`) ; en bas, chronos, températures, turbo, batterie, lambda, rampe. Sur 1024 × 600, la rangée du bas laisse sa place aux courbes.
- `igor-drive-card`, vue accélération : un **trait rouge au maximum** du compte-tours, du turbo, de la charge et de l'accélération, avec « max … » — il reste 5 s puis redescend doucement (`tune.hold_peak_s`). **Départ lancé** : chrono du point le plus lent avant la reprise (péage, rond-point) jusqu'à 100 km/h, en direct puis gardé ; depuis l'arrêt, c'est le 0 → 100.
- `igor-car-card`, rapport : le chiffre à droite dans sa propre case, le conseil au-dessus — vert « ▲ passez la 4e », orange « ▼ rétro. en 3e » (« ▲ la 4e » sur une colonne étroite) ; plus rien de coupé à 1024 px.
- `igor-diag-card` `ignored:` : « Ignorer ce code » range un défaut connu dans « connus · ignorés », en petit, avec sa date ; il ne met plus le moteur en rouge ; un nouveau code s'affiche en grand comme avant. Plusieurs défauts : la liste défile dans son cadre, un toucher en choisit un.
- `igor-messages-card` : tous les messages, qui défilent dans leur cadre (la page ne bouge pas).

## 0.51.0 — Plus de boutons radar / moteur / conso

- `igor-drive-card` : les boutons sous la vue du centre sont retirés — la vue change d'elle-même (radar à l'approche, moteur pied au plancher, sinon le trajet). `tabs: true` les remet.

## 0.50.9 — L'échéancier : toutes les pastilles sur la barre

- `igor-schedule-card` : deux échéances proches ne font plus monter une pastille au-dessus de la barre — elles s'écartent un peu, dans l'ordre, sur la barre. Les repères en kilomètres (« +42 400 km ») sont retirés : l'échelle donne plus de place à ce qui vient bientôt, un chiffre au milieu trompait ; les cases donnent les kilomètres exacts.

## 0.50.8 — Un échéancier plus net

- `igor-schedule-card` : une barre plus épaisse avec des pastilles numérotées dans l'ordre des échéances (deux trop proches : la suivante se dresse sur une petite tige), des repères « aujourd'hui », « +48 400 km », « +193 500 km » ; en dessous, une case par entretien, dans le même ordre, sa couleur d'état en haut — plus aucune étiquette écrite sur une autre.
- Carnet : le compteur se recalibre en tapant le kilométrage lu au compteur (Réglages → Compteur) ; la base est recalculée seule. Avant, la valeur tapée était la base, à laquelle s'ajoutait la distance déjà mesurée.

## 0.50.7 — « Reprendre le trajet » revient sur l'autoradio

- `igor-drive-card` `resume:` : quand la voiture repart moins de 8 h après un arrêt (`binary_sensor.voiture_reprise_proposee`, une minute), un grand bandeau vert « Reprendre le trajet » s'affiche au centre — l'heure de départ et les kilomètres du trajet précédent, une barre qui décompte la minute. Un toucher appuie sur `input_button.voiture_reprendre_le_trajet` : les deux trajets seront regroupés.
- Carnet (`livraison/voiture_carnet.yaml`) : le capteur de proposition, l'automatisation du bouton et la fusion des deux trajets à la fin (historique, résumé « au total ») sont rétablis — le capteur avait été remplacé par erreur par une copie du conseil de rapport.

## 0.50.6 — Panneau plus grand, rapport à sa place, vue moteur rééquilibrée, musique de Deezer, P1351 expliqué

- `igor-car-card` : le panneau de limitation aussi haut que les chiffres de la vitesse et centré sur eux ; au-dessus de la limite son chiffre passe en rouge, à plus de 5 km/h il clignote — plus de panneau rempli de rouge. Le rapport quitte la ligne de la vitesse pour une 3ᵉ case à côté de « moteur » et « batterie » (« passez la ▲ 4 » en vert, « rétrogradez ▼ 2 » en orange).
- `igor-drive-card` : la vue moteur trouve le juste milieu — accélération d'au moins 1,4 m/s² sur 3 s avec la charge à 75 % ou le turbo à 0,8 bar (60 % du temps), ou 2 m/s² sans ces capteurs. Un démarrage vif ou un coup de gaz bref ne l'ouvrent toujours pas.
- `igor-carmedia-card` : le titre, l'artiste et l'état lus d'abord dans la session du lecteur (`package`, Deezer) — une autre application gardait un vieux titre qui s'affichait à la place.
- `igor-messages-card` : liste vide, elle dit pourquoi — rien reçu du téléphone (le relais Tasker), ou la date du dernier message.
- `igor-diag-card` : P1351 expliqué (préchauffage, code PSA) au lieu de « code constructeur » ; « Demander à Igor » s'adresse à l'agent d'Igor (trouvé seul, ou `agent:`) et non à l'assistant de base qui répondait « Désolé, je n'ai pas compris » — réponse qui n'est plus gardée en mémoire. Les tests antipollution réussis ont leur ✓ en vert.

## 0.50.5 — « Annonces vocales » coupées : Igor se tait vraiment

- `igor-guide-card` `announcements:` : l'interrupteur des annonces vocales (Réglages → Notifications) coupe aussi ce qu'Igor dit de lui-même sur l'autoradio — « Le téléphone ne guide plus. Je reprends le guidage… » au passage en mode dégradé, et les annonces de la maison. Les indications de guidage (« dans 300 m, tournez à droite ») restent réglées par le bouton Voix.

## 0.50.4 — Le panneau de limitation à côté de la vitesse, la rue sous le guidage

- `igor-gps-card` `publish_ahead` : la limitation de la route (celle de son panneau) et le nom de la rue partent aussi vers l'autoradio, après les événements (qui cèdent la place les premiers si c'est trop long).
- `igor-car-card` : le panneau de limitation revient à côté de la vitesse, même sans `sensor` de limitation — d'abord celui de la carte du téléphone (`ahead:`), sinon le capteur `limit`, sinon demandé à TomTom d'après la position (`limit_from:`, toutes les 20 s ou 200 m). Au-dessus de la limite, son chiffre passe en rouge ; à plus de 5 km/h au-dessus, tout le panneau devient rouge et clignote.
- `igor-guide-card` (`big`) : sous le guidage, la rue où se trouve la voiture sur une plaque bleue, et la ville à côté — seulement s'il reste de la place, sinon elle n'apparaît pas.

## 0.50.3 — La frise allégée : seulement le prix des stations

- `igor-drive-card`, frise des 30 prochains km : plus de noms ni de distances sous les points (« Total Access », « ralenti », « +4 min », vitesse du radar, arrivée) — illisibles dès que les points se serraient. Seul le prix des stations reste écrit ; deux prix trop proches : le second s'efface, sa pastille reste. L'heure d'arrivée et la distance restent en tête de la frise.

## 0.50.2 — Le trajet sans conso moyenne en tête, le turbo calculé si besoin

- `igor-drive-card`, vue trajet : la conso moyenne est retirée de l'en-tête (distance, coût, éco) — elle doublait la consommation en direct juste en dessous, et son « L/100 » débordait sur la case voisine.
- `igor-drive-card` `map:` : sans capteur de turbo (`boost`), la pression du turbo est calculée depuis la pression absolue d'admission (kPa − 101,3) ; jamais affichée sous zéro.

## 0.50.1 — La vue moteur seulement pied au plancher, le rapport à côté de la vitesse

- `igor-drive-card` : la vue moteur ne s'ouvre plus sur un coup de gaz à l'arrêt, un démarrage vif ou une accélération franche. Il faut rouler (plus de 15 km/h), la charge moteur au plancher (85 % ou plus) les trois quarts des 3 dernières secondes — un passage de rapport ne l'interrompt pas — et la voiture qui prend au moins 2 m/s² (deux fois un démarrage ordinaire). Sans capteur de charge, une accélération plus forte encore. Réglable : `tune: { load_on, accel_on, window_s, min_kmh, boost_on }`.
- `igor-car-card` `gear:` et `advice:` : le rapport engagé dans une case à côté de la vitesse ; quand il faut changer, elle clignote — ▲5 en vert (« passez la 5e »), ▼3 en orange (« rétrogradez »).

## 0.50.0 — La carte 3D se règle depuis l'autoradio

- **`igor-settings-card` `map3d:`** : une tuile « Carte 3D » ouvre une grande fenêtre — 4 préréglages (Épuré, Réaliste, Lisible, Économie) et six onglets : Bâtiments (affichés, opacité, fenêtres, fenêtres allumées la nuit, couleur des murs, ombres, reflets, zoom d'apparition), Route et noms (place de la route : au sol, sous les noms ou par-dessus tout ; épaisseur, couleur, halo, trajet parcouru, bouchons en dégradé, en traits ou masqués, noms cachés par les bâtiments, taille des noms, lieux TomTom), Sol et nature (sol texturé, arbres des bois, arbres de rue, vent, relief, ombrage), Lumière (jour/nuit, seuil du soleil), Caméra (inclinaison, zoom, zoom selon la vitesse, place de la voiture), Performance (mode fluide, netteté). Chaque changement est enregistré dans un `input_text` (le préréglage, puis seulement ce qui en diffère).
- **`igor-gps-card` `settings:`** : la carte suit cet `input_text` et applique chaque changement en direct, sans recharger. Sans `settings`, rien ne change.

## 0.49.4 — La route toujours au-dessus du sol, des bouchons en dégradé, des bâtiments plus sobres

- **Bouchons en dégradé** (`igor-gps-card`) : la route elle-même passe du bleu à l'orange (ralenti) ou au rouge (bouchon) sur environ 200 m, puis revient au bleu — le halo lumineux, le liseré et le filet clair prennent la même couleur. Deux bouchons proches s'enchaînent sans repasser par le bleu. Si le moteur de carte refusait le dégradé, les bouchons reviennent tracés à part comme avant. `jam_gradient: false` : l'ancien tracé.
- `igor-gps-card` (`basemap: tomtom-3d` avec le SDK) : la route était dessinée sous le sol texturé et les bâtiments du SDK de TomTom, ajoutés après elle — elle disparaissait presque entièrement. Elle passe désormais au-dessus d'eux (et sous les noms de rues), y compris après chaque changement jour/nuit.
- Bâtiments plus sobres, comme dans la navigation de TomTom : façades lisses, sans fenêtres (`buildings_windows: true` pour les retrouver), et légèrement transparents (`buildings_opacity`, 0.85 par défaut) pour deviner la route derrière eux. `sdk_buildings` règle toujours n'importe quel autre réglage des bâtiments de TomTom.

## 0.49.3 — La réparation des capteurs en double fonctionne

- **`nives.car_fix_duplicates` répondait « Unknown error »** : l'action appelait sa fonction à travers l'objet de guidage au lieu du module. Corrigé, et un test vérifie désormais chaque appel de ce genre.

## 0.49.2 — Les réglages sur toute la largeur, le verrouillage choisi écran par écran

- `igor-settings-card` : les tuiles se partagent toute la largeur, alignées sur les boutons du dessous (elles s'entassaient à gauche, titres coupés sur l'autoradio).
- `igor-settings-card` : `screen_lock: true` ajoute la tuile « Cet écran » — « C'est l'autoradio » (verrouillé sans votre téléphone) ou « Écran libre » ; le choix ne vaut que pour l'appareil où il est fait, la tuile dit l'état de cet appareil. Elle remplace le bouton « Cet écran est l'autoradio ».
- Écran verrouillé par erreur (une tablette, un ordinateur) : un appui de 3 s sur le cadenas propose « Écran libre, ne plus verrouiller ».

## 0.49.1 — Plus de bandes grises entre les boutons du GPS, le CT à sa date

- `igor-guide-card` (rangée de boutons) : le fond du thème de Home Assistant n'apparaît plus entre les boutons (les bandes grises) ; seuls les boutons sont peints, en noir.
- `igor-buttons-card`, formulaires : un champ peut être une date (`type: date`, aujourd'hui par défaut, jamais dans le futur). Le carnet s'en sert pour le contrôle technique, saisi au jour où il a été passé (le suivant : deux ans après).
- `igor-buttons-card` : une option absente de la liste visée par `select` ne bloque plus l'action du bouton (le filtre à gasoil ne s'enregistrait pas avec une ancienne liste d'entretiens).

## 0.49.0 — L'autoradio verrouillé sans votre téléphone

- **`phone_lock`** (sur un `igor-wall`) : sur l'écran déclaré « autoradio » (ouvert une fois avec `?igor_autoradio`, bouton dans Réglages), Igor démarre **verrouillé** et se déverrouille seul dès que votre téléphone rejoint la voiture (`present` : Bluetooth ou carte sur le socle). Verrouillé : la vitesse, la limite, le moteur, la batterie, la météo, l'heure et les applications (Waze, Deezer, Radio, YouTube…) restent ; messages, appels, trajets, carnet, réglages et la voix d'Igor sont cachés. Pas de code : le téléphone est la clé.
- Une fois ouvert, un téléphone perdu ne referme pas l'écran avant 20 s (un raté du Bluetooth), ni tant que la voiture roule (5 min au plus). Les 45 premières secondes, « Connexion du téléphone… ».
- Sécurité : si l'entité `present` n'existe pas dans Home Assistant, rien n'est verrouillé (plutôt qu'un écran bloqué pour de bon). Le verrouillage ne s'active jamais sur un autre appareil que l'autoradio (le téléphone qui ouvre le même tableau de bord n'est pas concerné).
- Le mode maintenance n'est plus utilisé par la voiture (`maintenance: false` : l'écran l'oublie).

## 0.48.2 — Les boutons du GPS sur fond noir

- `igor-guide-card` (rangée de boutons) : fond sombre fixe, le même que la rangée d'applications en bas de l'écran — le thème de Home Assistant les peignait en gris.

## 0.48.1 — Réparer les capteurs de la voiture en double

- **`nives.car_fix_duplicates`** : quand le paquet de la voiture a été recollé avec une autre adresse d'adaptateur, Home Assistant crée un second jeu de capteurs (`sensor.peugeot_407_regime_moteur_2`…) qui reçoit les données, pendant que le tableau de bord lit les anciens, devenus orphelins. L'action supprime chaque orphelin et donne son nom au « _2 » : le tableau de bord retrouve ses mesures. Par défaut elle dit seulement ce qu'elle ferait (`dry_run`) ; elle ne touche jamais une paire dont les deux reçoivent encore. Testée sur la liste réelle des entités d'une installation.

## 0.48.0 — Tout tient sur l'écran de l'autoradio, l'itinéraire se choisit au centre

- **Petit écran** : rendu vérifié page par page à 1024 × 600 et 1280 × 720 avec le vrai tableau de bord. Le bloc vitesse se resserre sous 660 px de haut ; le bloc guidage, sous 300 px, garde la flèche, la distance, l'arrivée et le reste (la ligne « puis… », le trafic et la destination s'effacent) ; le centre, sous 250 px, montre les chiffres sans la courbe ; la frise est plus basse et ses étiquettes ne sont plus coupées.
- **Le choix de l'itinéraire au centre** (`igor-drive-card` : `routes`, `route_choice`, `destination`) : à la destination choisie, les itinéraires proposés (durée, nom, distance, péage, bouchons) remplissent le grand cadre central, un toucher en prend un ; sans choix, le premier est pris (compte à rebours affiché). Le téléphone ne les montre plus (`display_only` avec `publish_routes`).
- **`igor-settings-card`** : les réglages en tuiles (favoris, garage, notifications, compteur), chacune ouvrant sa fenêtre par-dessus la page — la page de l'autoradio ne défile pas, les listes empilées poussaient le reste hors d'atteinte.
- La météo revient dans la barre du haut.

## 0.47.1 — Le bloc guidage tient dans son cadre, les favoris sont les vôtres

- `igor-guide-card` (grand format) : plus rien ne déborde en bas — consigne sur une ligne, chiffres resserrés, « +2 min » au lieu de « 2 min de bouchons ».
- **Plus de vieille flèche** : quand la carte du téléphone tourne sans guider (son signe de vie le dit), l'autoradio n'affiche pas de guidage ; et la carte efface elle-même, au démarrage, une flèche laissée par un trajet précédent.
- `igor-phone-card` : un favori peut prendre son nom et son numéro dans Home Assistant (`name_entity`, `number`) — réglés sur la page Réglages ; un favori sans numéro n'apparaît pas (fini les exemples).
- Barre : bandeau « ⚠ hors connexion depuis 10:05 », assez court pour l'écran de l'autoradio.

## 0.47.0 — Corrections après le premier essai en voiture

- `igor-guide-card` : sans destination enregistrée, plus de guidage affiché — une vieille flèche laissée par la carte (« 500 m, tournez à droite », arrivée 00:58) n'apparaît plus ; le bloc propose de chercher une adresse.
- **La météo dans la barre du haut** (`bar: weather:`), à côté de l'heure, à la place de la ligne défilante : elle ne recouvre plus le pied du bloc guidage.
- **Carte du téléphone plus fluide** : netteté limitée à 2 pixels par point (le Fold en affiche près de 3), pas de fondu des étiquettes ; et un **mode fluide automatique** — les images par seconde sont comptées, et sous 24 pendant 4 s alors que la carte bouge, la scène s'allège d'un cran (netteté, arbres des bois, relief du sol, arbres de rue, textures) jusqu'à ce que ça redevienne fluide. `fluid: false` pour ne jamais alléger, `pixel_ratio:` pour la netteté.

## 0.46.0 — Jour et nuit, forêts en relief, relief du terrain

- **Jour et nuit automatiques** (SDK TomTom) : le style clair de conduite le jour, le sombre la nuit (fenêtres éclairées). Comme un GPS de voiture, la nuit commence dès que le soleil est bas : sous 3° au-dessus de l'horizon (`elevation` de `sun.sun`, réglable avec `night_elevation`), le jour revient un degré plus haut pour ne pas basculer sans cesse au seuil. La bascule se fait sans recharger la page ; le tracé, la trace et les arbres reviennent avec le nouveau style. `sdk_theme: day` ou `night` pour en garder un.
- **Les bois et les parcs en relief** : les arbres 3D du SDK (feuillus, conifères, buissons selon le terrain et la latitude), éclairés comme les bâtiments, au lieu d'une texture de feuillage à plat. Les bois sont ceux de la carte ; la place de chaque arbre dedans est calculée par le SDK. `sdk_trees: false` pour revenir à la texture.
- **Le relief du terrain** : collines et vallées en 3D avec leur ombrage, bâtiments, arbres et itinéraire posés dessus (module Terrain du SDK). `terrain: false` pour un sol plat.
- `debug: true` dit aussi combien d'arbres d'OpenStreetMap ont été reçus, et sur combien de carrés (ou combien sans réponse d'Overpass).
- Testé dans Chromium avec le SDK assemblé depuis npm et un faux serveur TomTom : passage jour → nuit à 2,5° puis maintien à 3,5°, couches d'Igor rétablies après chaque changement de style, module de relief initialisé, arbres OpenStreetMap comptés (190 sur 10 carrés).

## 0.45.0 — Le SDK TomTom sur le téléphone, et les vrais arbres

- **SDK TomTom pour JavaScript** (`basemap: tomtom-3d`, page en https) : la carte du téléphone est créée par le Maps SDK de TomTom, avec son module 3D — **bâtiments à façades**, fenêtres éclairées la nuit, ombres (`Buildings3D`) et **surfaces texturées** : eau, bois, champs, asphalte (`GLSurfaces`, sans ses arbres placés au hasard ni le vent qui redessine sans cesse). Il n'est pas livré avec Igor (sa licence n'est pas celle d'Igor) : le navigateur du téléphone le charge depuis esm.sh (`sdk_cdn:` pour un autre CDN). Ses requêtes passent par le relais TomTom d'Igor : la clé ne quitte pas Home Assistant. S'il ne se charge pas, ou si sa carte ne vient pas en 25 s, la carte repart d'elle-même avec MapLibre 6 seul (`sdk: false` pour s'en passer). `sdk_style:` choisit le style (par défaut `streetDarkDriving`).
- **Les monuments 3D** (Orbis 3D Landmarks : tour Eiffel, Colisée…) ne sont pas activés : TomTom les réserve aux clés qui en ont reçu le droit (accès anticipé privé).
- **Les arbres, les vrais** : ceux qu'OpenStreetMap recense un par un (`natural=tree`) et les alignements (`tree_row`, un arbre tous les 9 m le long de la ligne), en 3D — un tronc et une couronne arrondie en trois étages, à leur hauteur et à leur largeur quand la carte les donne. Lus par carrés d'environ 1,2 km autour de la voiture (Overpass), gardés pendant la séance. `trees: false` pour s'en passer.
- Testé dans Chromium : SDK assemblé depuis npm, faux serveur TomTom (style par le relais, bâtiments et surfaces du SDK créés), faux Overpass (317 couronnes dessinées dans une rue plantée) ; et la carte sans SDK, inchangée.

## 0.44.0 — La 3D de TomTom, le tracé et la flèche façon TomTom

- **MapLibre 6** pour la carte GPS : c'est la version pour laquelle les styles Orbis de TomTom sont écrits (le Maps SDK de TomTom l'exige). Servie par Igor avec les cartes, chargée en premier ; si l'appareil ne sait pas la charger, MapLibre 4.7.1 prend le relais comme avant.
- **Les bâtiments 3D de TomTom** : quand le style en a, ce sont les siens qui s'affichent, tels que TomTom les a dessinés (coins arrondis compris). Igor n'élève lui-même les bâtiments que pour un style qui n'a aucune couche 3D.
- **Le style de conduite sombre d'Orbis** (`basic_street-dark-driving`, version 0.6.0-0, celle du Maps SDK), puis les anciens styles en secours.
- **Le tracé** : un halo bleu doux, un bord bleu profond, un corps bleu vif et une fine ligne claire au milieu. **La voiture** : un chevron couché sur la route, éclairé d'un côté, une lueur au sol.
- Testé dans Chromium : la carte GPS complète sous MapLibre 6 (style 3D, itinéraire, bâtiments à l'écran), et le retour sur 4.7.1.

## 0.43.3 — Les bâtiments en 3D pour de bon, la carte jusqu'au bord

- `igor-gps-card` (`basemap: tomtom-3d`) : les bâtiments en relief sont maintenant construits par Igor à partir de ceux que TomTom dessine à plat — mêmes tuiles, mêmes contours, élevés à leur hauteur (`height` d'Orbis, `ground_height` pour ce qui ne touche pas le sol ; ceux marqués `extrude: false` restent plats). Les couches 3D du style, qui ne montraient rien, sont mises de côté. Visibles dès le zoom 14,5, éclairés, plus clairs en hauteur. Testé avec le moteur de carte (MapLibre) sur des bâtiments d'essai.
- `display_only` : la carte occupe tout l'écran, bord à bord, y compris la bande de l'appareil photo que Home Assistant laissait vide.
- `debug: true` dit aussi combien de bâtiments en relief sont à l'écran et quelles informations les tuiles donnent.

## 0.43.2 — La 3D bien visible sur le téléphone

- `igor-gps-card` (`basemap: tomtom-3d`) : les bâtiments en relief de TomTom sont pris en main au lieu d'être laissés tels quels — visibles dès le zoom 14,5 (une vue inclinée voit loin), opaques, éclairés de côté avec le pied plus sombre, et un peu plus clairs que le sol quand le style sombre les fondait dans la nuit. Si le style n'a pas de couche 3D, Igor élève lui-même les bâtiments (dès le zoom 14,5 aussi).
- `debug: true` : la bande de message dit comment le relief a été fait (couches 3D de TomTom, ou bâtiments élevés par Igor).

## 0.43.1 — Des changements doux, sans charger l'autoradio

- `igor-drive-card` : un vrai fondu enchaîné entre les vues — l'ancienne s'efface (0,2 s ; 0,12 s vers le radar, urgent), puis la nouvelle est dessinée et apparaît (0,25 s). Avant, la nouvelle vue s'affichait d'un coup puis clignotait.
- La frise « devant vous » monte doucement au début d'un guidage et redescend à la fin.
- `igor-guide-card` : le bloc qui change d'état (guidage, interrompu, mode dégradé, sans téléphone) apparaît en fondu ; une nouvelle flèche, elle, s'affiche tout de suite. Le bandeau « téléphone sur le socle » glisse depuis le haut et s'efface.
- Seuls l'opacité et un léger déplacement sont animés (le processeur graphique s'en charge, sans recalcul de la page) ; rien ne tourne quand rien ne change. `motion: false` sur une carte : plus aucune animation.

## 0.43.0 — Le mode dégradé : l'autoradio reprend le guidage

- **`igor-guide-card` · `relay`** — un trajet était en cours et la carte du téléphone se tait (retiré du socle, appli fermée, batterie vide) : au lieu de s'arrêter, l'autoradio reprend **la même destination** lui-même. Il redemande l'itinéraire à Igor (TomTom), suit la voiture sur son propre GPS (`relay: device_tracker.…`, l'appli Home Assistant de l'autoradio) et la fait avancer entre deux positions avec la vitesse OBD (`relay_speed`).
  - Bloc guidage en orange, étiquette « mode dégradé », distances « ≈ » arrondies, annonces plus tôt (« Dans 800 mètres, tournez à gauche », puis « Tournez à gauche »), « Continuer avec Waze » à portée de doigt ; « Le téléphone ne guide plus. Je reprends le guidage vers Maison. » au départ.
  - Hors de l'itinéraire : recalculé, au plus une fois par minute. Arrivée : « Vous êtes arrivé », le guidage s'arrête.
  - Coupure de Home Assistant pendant le mode dégradé : il continue (l'itinéraire est sur l'autoradio), la voiture avance à la vitesse connue jusqu'au retour des positions.
  - Le téléphone revient : sa carte reprend, « ✓ téléphone sur le socle · sa carte reprend le guidage vers Maison », le mode dégradé s'arrête de lui-même.
  - Jamais de nouvel itinéraire sans téléphone : seulement la suite d'un trajet déjà lancé.
- `igor-drive-card` : en mode dégradé, la frise montre les radars de la liste officielle le long de l'itinéraire, les bouchons et les péages (« radars : liste officielle · sans stations ») ; le radar s'affiche « ≈ ».
- Le signe de vie de la carte est vérifié toutes les 2 s (au lieu de 5).

## 0.42.1 — Les imprévus en route

- **Connexion perdue** : la barre d'Igor vérifie Home Assistant toutes les 10 s ; sans réponse, un bandeau rouge « connexion perdue · valeurs figées depuis 18:05 · reconnexion… » remplace la ligne du haut, et la dernière flèche du guidage est estompée (le téléphone continue de guider sur son écran). Tout revient seul avec le réseau.
- **Guidage interrompu, quelle qu'en soit la cause** : `igor-guide-card` suit le signe de vie de la carte du téléphone (`ahead`, son `publish_ahead`). Muette 20 s pendant un guidage (téléphone retiré, appli fermée, écran éteint, batterie vide), la dernière flèche n'est plus affichée : « Vers Maison », la raison, « Continuer avec Waze » sur la même destination, « reposez le téléphone : le guidage reprend ». Sans connexion, « Continuer avec Waze » ouvre le lien Waze directement.
- **La voix de secours** : si l'autoradio ne peut pas recevoir une annonce (Home Assistant injoignable), la carte du téléphone la dit elle-même — relié en Bluetooth, le son sort quand même dans la voiture.

## 0.42.0 — La frise sous la console, la vue moteur qui sait pourquoi

- **`igor-drive-card`** en deux étages :
  - **en haut**, ce que le moment demande : le radar, le moteur à la grosse accélération, sinon **le trajet en cours et sa conso** (distance, L/100, coût, score éco ; courbe des 15 dernières minutes à échelle fixe avec la moyenne en pointillé ; « maintenant 5,2 L/100 ») ; voiture arrêtée : le dernier trajet. Onglets radar · moteur · conso.
  - **en dessous, la frise « devant vous »**, en permanence pendant un guidage (aucune sans itinéraire) : les 30 prochains km ou ce qui reste. « Vous » est fixe à gauche, la route vient à vous : des tirets défilent à la vitesse de la voiture, les points glissent d'une seconde à l'autre (les distances sont prolongées avec la vitesse entre deux messages de la carte), le radar proche pulse, les bouchons et ralentissements colorent leur tronçon (rouge, orange). Étiquettes courtes : limite du radar, prix de la station, péage, retard du bouchon, heure d'arrivée.
- **Vue moteur** refaite : compte-tours et conseil de rapport à gauche ; turbo, charge et accélération en barres à droite ; moteur, admission, 0 → 100 en pied. Son titre dit pourquoi : **sortie de péage** (un péage passé il y a moins de 1,5 km, d'après la carte du téléphone), **démarrage**, **dépassement** ou **relance**.
- `igor-gps-card` (`publish_ahead`) : les péages (entrée et sortie de chaque tronçon payant, et celui qu'on vient de passer), la longueur et la gravité de chaque bouchon.

## 0.41.0 — La page Route qui suit la route

- **`igor-drive-card`** — le centre de l'autoradio change de lui-même selon la route, par priorité :
  - **radar** à moins de 1 km (500 m en ville) : grand panneau, distance, barre qui se vide ; vert à la limite ou en dessous, orange jusqu'à +5 km/h, rouge au-delà (« ralentissez de 13 km/h ») ; sans téléphone, d'après la liste officielle et la position de l'autoradio (« ≈ », moins précis) ;
  - **moteur** à la première grosse accélération (charge au plancher en accélérant, +15 km/h en 4 s, ou turbo à pleine pression — jamais le régime seul) : compte-tours, conseil de rapport, turbo, températures, charge, accélération en g ; tenu tant que dure l'effort lissé sur 6 s (les changements de rapport ne le ferment pas), au moins 20 s, fermé après 8 s de calme, pas rouvert avant 30 s sauf nouvelle forte accélération ;
  - **trajet** pendant un guidage : la frise des 30 prochains km (radars, stations les moins chères avec leur prix, bouchons, arrivée) ;
  - **conso** sinon : distance, L/100, coût, score éco, courbe de consommation instantanée, accélérations et freinages forts ;
  - **voiture arrêtée** : le dernier trajet et la prochaine échéance.
  Chaque vue reste au moins 8 s (radar et moteur exceptés) ; un toucher sur un onglet la fixe 60 s. Seuils réglables (`tune`). Testé en simulation : sortie de péage pied au plancher avec changements de rapport → moteur tenu jusqu'au retour au calme ; relances en ville et démarrage doux → rien.
- `igor-gps-card` : **`publish_ahead`** — le radar à portée et ce qui vient sur l'itinéraire (radars, 2 stations les moins chères avec prix, bouchons), toutes les 2 à 8 s : c'est aussi le signe de vie de la carte du téléphone.
- `igor-phone-card` : trois états — sur le socle, **dans la voiture** (Bluetooth seul, `nearby` : favoris et rappel « posez-le pour la carte »), absent ; batterie faible en orange sous 15 %.
- `igor-messages-card` : **`present`** — téléphone hors de la voiture : « les messages reviennent dès qu'il se connecte ».
- `igor-guide-card` : **guidage interrompu** (téléphone retiré en cours de trajet) — la destination, « Continuer avec Waze » (sur cette destination), « reposez le téléphone : le guidage reprend ».
- `igor-car-card` : **`limit`** — le panneau de limitation à côté de la vitesse, la vitesse en vert / orange / rouge.

## 0.40.7 — Finitions de l'autoradio

- `igor-schedule-card` (Carnet) : l'échéancier ne s'écrase plus à droite. L'échelle suit l'échéance la plus lointaine (racine carrée : ce qui arrive bientôt a plus de place), et les étiquettes trop proches prennent une autre rangée (dessous, dessus, plus loin dessous, plus loin dessus) au lieu de s'écrire l'une sur l'autre.
- Barre GPS : les boutons inactifs (téléphone absent) gardent le même fond, seuls l'icône et le texte s'estompent ; plus de fond gris derrière la rangée.
- `igor-messages-card` : le nom de l'application vient d'abord du paquet (WhatsApp, SMS, Telegram…), plus de « Android » ou « App ».
- Barre du haut : **`ticker: false`** retire la ligne défilante.

## 0.40.6 — Pas de vieux messages à l'écran

- `igor-messages-card` : **`max_age_h`** (12 h par défaut) — seuls les messages des dernières heures s'affichent ; ceux de l'ancien historique (ou sans date) ne reviennent plus. « Aucun message » quand rien de récent.

## 0.40.5 — Chaque mise à jour arrive vraiment sur les écrans

- Les deux scripts des pages (`igor-wall.js`, `igor-tablet.js`) sont servis par Igor lui-même sous `/nives_scripts/…`, en « no-cache » : à chaque chargement de page, l'écran demande à Home Assistant si le fichier a changé. L'application compagnon (web view Android) gardait sinon l'ancienne copie des jours entiers sous la même adresse, quels que soient les caches vidés — les nouveautés des 0.40.2 à 0.40.4 n'apparaissaient pas. Un dernier redémarrage complet de Home Assistant est nécessaire pour l'activer ; ensuite, plus jamais.

## 0.40.4 — L'autoradio lisible sur un écran étroit

- `igor-messages-card`, `igor-phone-card`, barre GPS de `igor-guide-card` : sur un écran étroit ou en grand texte (un Fold plié), les boutons ne gardent que leur icône et les noms reprennent la place (plus de « J… »). La carte GPS dit sa version (0.40.4) dans ses messages d'erreur.

## 0.40.3 — Sans téléphone, pas d'itinéraire proposé

- `igor-guide-card`, téléphone absent : le bloc ne répète plus « pas de téléphone » (la colonne Téléphone le dit) ; il montre **où est la voiture** — la rue et la ville (`address` : le capteur « Geocoded location » de l'autoradio).
- `igor-guide-card` : **`weather`** — la météo (icône, température, ciel, vent, humidité) au pied du bloc, dans tous les états : guidage, sans itinéraire, sans téléphone.
- `igor-phone-card` : téléphone absent, un seul bouton **Ouvrir Waze** (plus de « Vers Waze » : sans téléphone, aucune destination n'est choisie dans Igor).
- `igor-messages-card` : **les conversations seulement** (WhatsApp, SMS, Telegram, Signal, Messenger, Teams…) ont **Répondre** ; un appel manqué a Rappeler / SMS ; toutes les autres notifications (franceinfo, colis, applications) sont réunies sur une seule ligne discrète « N autres notifications », avec **Lire** seulement.
- `igor-guide-card` (option `phone`) : téléphone absent du socle, **aucun itinéraire n'est proposé** — Chercher, Maison, Stations et Étape sont grisés et inactifs, et le bloc de guidage affiche « Pas de téléphone sur le socle : pas d'itinéraire Igor » avec un grand bouton **Ouvrir Waze**. Le téléphone reposé, tout revient.
- `igor-guide-card` (autoradio) : une destination choisie sans guidage en retour au bout de 6 s affiche pourquoi, en orange : « posez le téléphone sur le socle : c'est sa carte qui calcule l'itinéraire » (option `phone`), ou « en attente de la carte du téléphone ».

## 0.40.2 — L'autoradio comme sur les croquis

- **`igor-messages-card`** — les messages façon CarPlay : l'icône de l'application, l'expéditeur, le nombre de messages, l'heure, et deux boutons, **Lire** (Igor le dit à voix haute, `say`) et **Répondre** (« J'arrive à 18:27 » avec l'heure du guidage, « Je conduis, je te rappelle », « OK 👍 », ou **Dicter à Igor**) ; jamais le texte à l'écran. Un appel manqué : **Rappeler** et **SMS**. Pendant un appel, un grand panneau au-dessus (Décrocher, Refuser, Refuser + « je conduis »). Les anciens relais Tasker « HA_NOTIF · %anapp|paquet|titre|texte » sont décodés.
- **`igor-phone-card`** — le téléphone sur le socle (batterie, 4 favoris en couleur, clavier, derniers appels) ou absent (cadre orange, **Ouvrir Waze**, **Vers Waze** avec la destination en cours).
- **`igor-arrival-card`** — le prochain rendez-vous, à l'heure (vert) ou en retard (orange), l'anniversaire du jour.
- `igor-guide-card` : la rangée de boutons GPS tient toujours en entier (Waze en bleu, Stop en rouge) ; sans itinéraire, la grande recherche, les favoris et les 3 dernières destinations choisies sur cet écran.

- Le choix de l'itinéraire sur l'autoradio — `igor-gps-card` : **`publish_routes: input_text.…`** et **`route_choice: input_text.…`** — quand plusieurs itinéraires sont possibles, la carte (le téléphone) les publie (« ms|min~distance~bouchons~libellé~péage~ZFE;… ») et applique le choix revenu (« ms|n »). Sans choix, le premier est pris au bout de 25 s (12 s sans autoradio).
- `igor-guide-card` : **`routes`** et **`route_choice`** — la grande carte de guidage de l'autoradio ouvre la liste des itinéraires (durée, distance, péage, ZFE, bouchons) dès que la carte les propose ; un toucher choisit.

## 0.40.1 — La carte déportée en plein écran

- La page d'une carte `display_only` s'affiche **sans la barre du haut de Home Assistant** (comme les murs `kiosk: true`) : la carte prend tout l'écran.

## 0.40.0 — Le téléphone, écran déporté de l'autoradio

- `igor-gps-card` : **`display_only: true`** — un second écran (le téléphone sous l'autoradio) : la carte seule, sans bouton, bandeau ni panneau. Le doigt agit toujours sur la carte : un lieu touché (y aller, en faire une étape), les prix d'une station, le choix entre les itinéraires.
- `igor-gps-card` : **`quality: max`** (pour un téléphone) — chaque pixel de l'écran, bords lissés, 60 images/s, fondu des noms, carte inclinable jusqu'à 75°, plus de tuiles gardées ; sur la carte 3D, un ciel de nuit à l'horizon, une lumière, et des bâtiments éclairés dont la teinte suit la hauteur.
- `igor-guide-card`, bouton **Stations** : chaque station avec le **prix du carburant** (flux officiel `nives.car_fuel`, rapproché à 150 m près ; `fuel_type: gazole` par défaut), **la moins chère d'abord** (en vert), ou « plus proche » (le détour) d'un toucher. Sans liste d'Igor (OpenStreetMap endormi) : les stations du flux seules, par prix.
- `igor-gps-card` : **`debug_pois: true`** — toucher la carte affiche 15 s ce que disent les points d'intérêt du fond sous le doigt (pour trouver la propriété qui marque les stations de TomTom).
- Carte 3D (`basemap: tomtom-3d`) : **les points d'intérêt de TomTom restent affichés** (commerces, pharmacies, parkings…) et Igor n'ajoute plus les siens (OpenStreetMap), sauf les radars et les stations-service. Les stations sont celles de TomTom : Igor accroche **le prix du flux officiel directement sur la pompe de TomTom** (la station du flux est rapprochée de la pompe dessinée, à 80 m près ; la propriété qui dit « carburant » est lue dans les tuiles elles-mêmes), sans logo ni icône en plus — une station, une marque. `base_pois: false` revient aux points d'intérêt d'Igor.
- `igor-gps-card` : **`voice_to: input_text.…`** — ce que dit le guidage part vers l'écran qui parle (« ms|type|texte ») au lieu de sortir de celui-ci.
- `igor-gps-card` : **`publish_turn: input_text.…`** — tout le guidage pour l'autoradio (« icône|distance|texte|puis|arrivée|reste|min|bouchons|destination »), tout de suite quand le virage change, sinon au plus toutes les 2 s ; vidé à la fin.
- `igor-guide-card` sur un autre écran que la carte : **`entity`** (le `publish_turn`), **`destination`** (où Chercher / Maison / Stop écrivent), **`position`**, **`favorites`**, **`voice`** (dit ici, voix d'Igor, par-dessus la musique), **`announce`** (les annonces de la maison), **`mute`** (un `input_boolean`), **`big: true`** (le grand panneau de l'autoradio). **`mode: buttons`** : la rangée des boutons GPS (`buttons: [search, home, work, fuel, stopover, voice, stop, waze]`), avec une fenêtre de recherche d'adresse (`nives.car_search`) et la liste des stations (`nives.car_nearby`) ; en guidage, une station ou une étape s'ajoute au trajet (`nives.car_stop`). **`waze`** ouvre Waze sur la destination en cours (`waze_notify: notify.mobile_app_…` de l'autoradio). Testé dans un navigateur : guidage affiché, Maison, Stop, recherche, stations, étape, voix.

## 0.39.10 — Carte 3D derrière un proxy https

- **Stations-service sans doublon** : une station qui porte son étiquette de prix (logo + prix du gazole, ou « rupture ») n'a plus en plus sa pastille ni son icône de pompe. Les stations sans prix connu gardent leur icône.
- **Points d'intérêt sans TomTom par défaut** : la carte demandait à TomTom une recherche par catégorie et par carré (jusqu'à 28 par carré), ce qui a épuisé le quota mensuel de recherche de la clé (2 500) — la recherche d'adresse et le bouton « Stations » en ont besoin. Les points d'intérêt viennent désormais d'OpenStreetMap ; `tomtom_pois: true` remet TomTom.
- Carte 3D du téléphone (`basemap: tomtom-3d`) : « Failed to fetch » sur chaque morceau de carte. Derrière un proxy inverse, Home Assistant voit ses requêtes en http et écrivait des adresses `http://` dans le style relayé ; la page étant en https, le navigateur les refusait. La carte ramène désormais toute adresse `/api/nives/…` de la même maison sur l'origine de la page, et le relais suit `X-Forwarded-Proto` quand le proxy l'envoie.

## 0.39.9 — Le relais TomTom répond enfin

- **Plus de téléchargement automatique de la carte hors ligne** : ni au démarrage de Home Assistant, ni chaque jour, ni à l'ouverture de la carte GPS. L'extrait France fait 4,5 Go, l'image n'a pas `osmium`, et chaque essai finissait en notification « Échec du téléchargement de la carte ». Le service `nives.car_map_update` reste disponible pour un téléchargement demandé à la main.
- Fond de carte TomTom (`basemap: tomtom`), carte 3D (`basemap: tomtom-3d`) et fond hors ligne raster : chaque demande finissait en **erreur 500 avant même d'appeler TomTom**. Home Assistant passe les morceaux de l'adresse (`z`, `x`, `y`, `path`) à la vue, qui ne les acceptait pas. Corrigé, avec un test qui vérifie toutes les vues à paramètres.

## 0.39.8 — Fond TomTom : le journal dit pourquoi

- Fond de carte TomTom (`basemap: tomtom`, `tomtom-3d`) : quand TomTom refuse, le journal de Home Assistant dit maintenant ce que TomTom a répondu pour chaque adresse essayée (code et début du message, la clé masquée), au plus une fois par minute. La carte reçoit une erreur 502 explicite au lieu de recopier le code de TomTom (une « 500 » qui faisait croire à une panne d'Igor).

## 0.39.7 — Fond de carte sans clé API

- `igor-gps-card` : CARTO exige désormais une clé API (chaque tuile affichait « API KEY REQUIRED »). Le fond de carte en ligne passe sur **Esri Dark Gray Canvas** : gratuit, sans clé. Le fond sombre et les noms sont deux couches d'images (aucun décodage vectoriel sur l'autoradio), sur le noir d'Igor, routes contrastées.
- Option de carte **`basemap: tomtom-3d`** (pour un téléphone) : la carte vectorielle de TomTom, relayée en entier par Home Assistant sous `/api/nives/tomtom/…` (style, données, polices, icônes ; la clé est ajoutée au passage et retirée des adresses renvoyées). Les bâtiments sont montés en relief à partir du zoom 15, avec la hauteur fournie par les données, sinon environ 3 étages. Les points d'intérêt propres à TomTom sont masqués : Igor garde les siens (prix, radars), sans doublons. Deux générations de style essayées (Orbis, puis TomTom Maps).
- Option de carte **`tiles:`** : votre propre fond raster avec votre clé dans l'adresse (ex. CARTO Dark Matter, Stadia Alidade Smooth Dark), `tiles_maxzoom` (20 par défaut), `tiles_attribution`. La clé reste dans votre dashboard.
- Option de carte **`basemap: tomtom`** : le fond sombre de TomTom (images PNG de 512 px), avec la **clé TomTom déjà saisie dans les options d'Igor** : Home Assistant relaie les images (`/api/nives/basemap/{z}/{x}/{y}.png`), la clé ne va jamais dans un dashboard. Les 600 dernières images restent en mémoire, le navigateur les garde une semaine. Trois adresses TomTom essayées dans l'ordre (Orbis v2, Orbis v1, TomTom Maps « night ») ; la première qui répond est gardée.
- Cartes hors ligne : le téléchargement du fond raster CARTO est désactivé (il n'aurait enregistré que l'image « API KEY REQUIRED »). Les styles hors ligne vectoriels `full` et `lite` ne changent pas.

## 0.39.6 — Le téléphone, écran compagnon de l'autoradio

- `igor-wall` : **`publish_tab: input_text.…`** — l'écran écrit la page qu'il montre (l'autoradio). **`follow:`** — l'écran ouvre la page correspondant à celle d'un autre (`entity`, `views` : page de l'autre → page de celui-ci), seulement quand la page voulue change ; `enabled` (un `input_boolean`) le coupe ; `call` (l'état du téléphone) ouvre une page dédiée pendant une sonnerie ou un appel, puis revient. Testé : changement d'onglet, appel, fin d'appel, suivi coupé, publication.
- `igor-gps-card` : **`publish_guide: input_text.…`** — le guidage écrit pour les autres écrans (« heure|km|min|destination »), à chaque changement, au plus toutes les 20 s, vidé à la fin du guidage.

## 0.39.5 — Téléphone en source GPS principale

- `igor-gps-card` : `fallback_after` (secondes, 4 par défaut) — combien de temps la source principale peut se taire avant que la source de secours porte la flèche. Un téléphone qui envoie sa position toutes les 5 s gardait sinon la flèche en aller-retour entre les deux sources.

## 0.39.4 — Fond de carte noir Igor

- Fond de carte en ligne assombri au noir d'Igor : un fond `#08090b` sous les tuiles (jamais de carré gris pendant un chargement), tuiles CARTO plus contrastées et désaturées — le fond devient noir, les routes restent lisibles.
- Boutons `controls: rail` dans la police monospace d'Igor.

## 0.39.3 — Carte de nouveau visible, voix par-dessus la musique, boutons autoradio

- **Fond de carte en ligne par défaut** (tuiles CARTO sombres, mises en cache par le navigateur). Depuis 0.38.98 la carte n'utilisait que la copie locale de ces tuiles, que le serveur devait d'abord télécharger pour toute la région (France jusqu'au zoom 14 : des centaines de milliers de tuiles, une par une) : la carte restait noire. Le coût de dessin est le même en ligne ou en local — le lag venait des POI (corrigé en 0.39.1). La copie locale reste utilisée quand elle est complète ; son téléchargement n'est plus automatique (`nives.car_map_update` avec `raster: true`). La base de POI hors ligne est conservée.
- Corrigé : un style de carte donné en objet faisait planter l'ouverture de la carte (`style.indexOf`).
- **Voix du guidage par Web Audio** : un élément `<audio>` prend le focus audio d'Android et met Deezer en pause ; Web Audio ne le prend pas, la voix passe par-dessus la musique. `voice_over_music: false` revient à l'ancien comportement. Le lecteur `<audio>` reste le secours tant que la page n'a pas été touchée (verrou des navigateurs).
- **`announce: input_text.…`** : les annonces de la maison (écrites par un script) sont dites par la carte avec la voix d'Igor, comme le guidage — plus de notification « TTS ».
- **`controls: rail`** (dashboard autoradio) : gros boutons écrits à droite (Recentrer, Nord, Étape pendant un guidage, Stations, Voix, Itinéraires) ; bandeau de manœuvre, barre d'arrivée, couches, plein écran et panneau de limite inconnue masqués (la colonne de guidage les montre). La carte GPS seule ne change pas.
- `igor-buttons-card` : un champ de formulaire peut être pré-rempli depuis un capteur (`from:`), par exemple le kilométrage d'un entretien.

## 0.39.2 — Dashboard voiture : nouvelles cartes Route, Moteur, Diagnostic, Carnet

Sept cartes légères pour l'autoradio (DOM et petits SVG, redessinées seulement quand leur valeur change, aucune bibliothèque), testées en 1280×720 et 1024×600 sans débordement :

- **`igor-guide-card`** (Route) : la prochaine manœuvre, la suivante, l'arrivée (heure, km, min, bouchons) et un bouton Stop pendant le guidage ; sans itinéraire, « Où allons-nous ? » compact (chercher, deux favoris). Elle dialogue avec `igor-gps-card` par des événements `igor-gps-guide` / `igor-gps-cmd`.
- **`igor-gear-card`** (Moteur) : compte-tours à aiguille avec zones, rapport engagé au centre, rangée 1–6 (actuel vert, conseillé orange/rouge), conseil, trois valeurs en pied.
- **`igor-live-card`** : les N dernières secondes de quelques capteurs, une bande chacun, gardées par l'écran (1 point/s, rien demandé à Home Assistant), avec le pic de la fenêtre.
- **`igor-gauge-card`** : une valeur sur un arc à zones (`warn`/`bad` ou `zones`).
- **`igor-diag-card`** (Diagnostic) : bilan « 5/7 », systèmes (voyant, codes, batterie, refroidissement, antipollution, turbo, liaison OBD), défaut en cours en grand avec l'explication d'Igor (demandée une fois par code et gardée par l'écran ; « Demander à Igor » la redemande), tests antipollution, Effacer / Relire.
- **`igor-schedule-card`** (Carnet) : les entretiens placés sur les 15 000 km à venir, les dates converties au rythme de conduite du mois, « à renseigner » en fin d'axe.
- **`igor-fuel-card`** : carburant par mois (statistiques du compteur mensuel), ce mois, derniers pleins, conso réelle et coût au km.
- **`igor-gps-card`** : `fullscreen_button: false` masque le bouton plein écran ; la carte publie son guidage pour la colonne.

## 0.39.1 — Carte GPS : fin du lag (mesuré)

Mesuré sur la vraie carte, processeur ralenti ×6 pour imiter l'autoradio, 400 POI, réglages du dashboard voiture :

| | avant | après |
|---|---|---|
| images/s affichées | 5,6 | 20,6 |
| réaction au doigt (déplacement → image) | 104 ms | 26 ms |
| retard de la boucle d'événements (médiane) | 194 ms | 107 ms |

- **Cause** : `refreshPois()` tournait à **chaque image** (événement `move` de la carte, qui suit la voiture en continu) : chaque POI reprojeté, toute la liste renvoyée à MapLibre (`setData`), toutes les icônes remises en page — même quand rien n'avait changé.
- Le rafraîchissement des POI pendant un mouvement est limité à 1 fois/s (immédiat à la fin d'un mouvement), la liste n'est renvoyée que si elle a changé, sans projection point par point.
- **Tous les POI restent affichés**, en deux couches : une pastille de la couleur de sa catégorie pour chacun (couche `circle`, quasi gratuite) et l'icône complète pour les 25 plus proches de la voiture (1,5 km) et tous les radars. Avec 2 000 POI : 16 images/s, 31 ms au doigt.
- Les touches sur un POI interrogent les deux couches.
- `pitch: 0` est enfin respecté pendant le suivi (il revenait toujours à 45°).

## 0.39.0 — GPS au GPS de l'autoradio, tous les POI, cases du mur réparées, veille sans écrans Browser Mod

- **Carte GPS — `local_gps: true`** : la flèche suit le GPS de l'écran lui-même (géolocalisation du navigateur, environ 1 fois/s, comme une appli de navigation) au lieu de l'aller-retour GPSLogger → Home Assistant → écran, qui arrivait avec plusieurs secondes de retard. La vitesse affichée vient aussi de ce GPS tant qu'il répond (l'OBD passe par Home Assistant et arrive en retard). Les traceurs restent la source de secours ; un écran à plus de 3 km de la voiture (un téléphone à la maison) est ignoré. Nécessite HTTPS et l'autorisation de localisation.
- **Tous les POI par défaut** (les 29 catégories de la base hors ligne, au lieu de 11). La mémoire des calques de l'écran repart de zéro (nouvelle clé) pour que les anciennes catégories masquées réapparaissent.
- **`igor-wall` : `- card:` sans `grow`** est maintenant déballé comme avec `grow: true` — ces cases affichaient « Erreur de configuration ».
- **Veille de la maison** : les entités Browser Mod (écrans de tablette / autoradio qui s'endorment) ne sont plus signalées « ne répond plus » (test ajouté).

## 0.38.99 — Vouvoiement dans le fil, GPS sans retour en mode lourd, MapLibre local, formulaires voiture

- **Fil de discussion : vouvoiement systématique** (`THREAD_STYLE`, `prompts.ts`) — Igor dit « vous » dans chaque réponse du fil, même si on lui écrit « tu » ou si un souvenir dit « tu ». La voix et Assist ne changent pas (test `prompts.modes.test.ts`).
- **Fil plus direct** : la réponse d'abord, plus de formule finale (« N'hésitez pas… », « Puis-je vous aider… ? »), une demande en plusieurs étapes menée jusqu'au bout dans la même réponse.
- **GPS — bug de lag corrigé** : une zone sans POI dans la base hors ligne (route de campagne) levait une erreur qui passait `offlineReady` à faux pour tout le trajet — 20 images/s au lieu de 8, accrochage à la route 5× plus fréquent, trafic TomTom et Overpass réactivés. Une zone vide est désormais une réponse normale (mise en cache comme telle) ; une vraie erreur bascule sur Overpass pour cette zone seulement.
- **MapLibre servi par Home Assistant** : la bibliothèque est intégrée à l'image (`frontend/vendor/`, tarball npm 4.7.1, SHA-256 vérifié au build) et chargée depuis `/nives_static/vendor/` ; unpkg reste en secours si la copie locale manque. La carte démarre sans internet.
- **POI / recherche hors ligne hors de la boucle de HA** : `car_map_pois`, `car_map_search` et `car_map_info` lisent SQLite dans l'exécuteur.
- **`igor-buttons-card` — formulaires** : un champ peut porter `key:` (valeur passée au service, ex. champs `km` / `litres` / `prix_litre` de `script.voiture_plein_fait`), `in_total: false` (exclu du total : le kilométrage n'est pas multiplié) ; `select: { entity, option }` choisit l'option d'un `input_select` avant le service (un bouton par entretien, un seul script) ; un formulaire sans champ sert de confirmation.
- **Exemple de vues** `nives/examples/voiture-moteur-entretien.yaml` : conseil de rapport coloré, jauges OBD dont la **pression turbo** (`sensor.voiture_pression_turbo`), courbes sur 1 h, « Plein fait » et un bouton par entretien.

## 0.38.98 — Carte 100 % hors ligne, auto-maintenue (plus de mode en ligne ni de bouton)

- **Téléchargement automatique au démarrage** : si aucune carte locale n'existe (install neuve, `/config` perdu), l'add-on lance tout seul la construction (extrait Geofabrik + POI SQLite + tuiles PMTiles + **raster CARTO dark z0–14**) à `homeassistant.start`; puis **toutes les 24 h** un `ensure()` vérifie l'âge de la source et applique les diffs quotidiens Geofabrik si besoin (no-op sinon). Échec = log + nouvel essai au tick suivant, jamais fatal. `nives.car_map_update` reste disponible en manuel.
- **Plus de bouton « Télécharger » ni de panneau** dans la carte GPS : à l'ouverture, si la carte manque, la carte appelle elle-même `car_map_update`; la progression s'affiche dans un **toast qui disparaît tout seul** (« Carte hors ligne · Téléchargement… — 42 % »), rafraîchi toutes les 3 s.
- **Mode en ligne retiré** : `styleUrl()` ne renvoie plus jamais CARTO en ligne — toujours le style raster local par défaut (`offline_style: full|lite` possibles). Tant que le téléchargement tourne, les tuiles manquantes laissent le fond noir, la carte se remplit au fil du téléchargement. Le trafic TomTom est coupé quand la carte hors ligne est active.
- **POI par défaut allégés** (conduite) : `fuel, charging, parking, rest, restaurant, toilets, hospital, pharmacy, atm, supermarket, car_repair` — la base SQLite locale reste **complète** (tous les kinds OSM), seules les couches dessinées sont réduites pour le petit CPU de l'autoradio; `pois:` dans la config de la carte permet d'en remettre.

## 0.38.96 — Fond de carte hors ligne 100 % raster (identique à l'en ligne, zéro lag)
## 0.38.95 — Carte hors ligne « lite » pour autoradio (CPU faible)

- Nouveau jeu de tuiles `tiles-lite.pmtiles` (routes + eau uniquement, **aucun texte**) + style `/api/nives/offline/style-lite.json` : la carte GPS l'utilise par défaut hors ligne (`offline_style: full` dans la config pour l'ancien style complet).
- Rendu encore allégé en mode hors ligne : fps 8, snap route 1 s, limites 3 s.
- Les POI restent servis par la base SQLite locale (marqueurs carte), zéro réseau.

## 0.38.94 — Perf carte hors ligne sur autoradio

- Style pmtiles allégé (pas de bâtiments, noms de routes dès z14 et grandes routes seulement, POI dès z15) : moins de tuiles à décoder sur le petit CPU.
- Carte GPS : pixelRatio 1, fps par défaut 12, snap route 600 ms et limites 2 s quand la carte hors ligne est active.
- `this.roads` reconnaît aussi la couche `roads` du style offline (le snap à la route refonctionne hors ligne).

## 0.38.93 — osmium export vérifié (message clair si binaire absent)

- Les appels `osmium export` passent par la vérification de binaire : plus de `[Errno 2]` brut, message explicite « rebuild l'image de l'add-on ».

## 0.38.92 — Message clair si osmium est absent (image non rebuildée)
## 0.38.91 — Reprise du téléchargement carte hors ligne

- Le téléchargement de l'extrait OSM **reprend là où il s'était arrêté** (fichier `.pbf.part` + en-tête `Range`), au lieu de tout recommencer à chaque lancement.
- La barre de progression est mise à jour **toutes les ~1 s avec les Mo reçus**, même quand le serveur ne donne pas la taille totale.
- Si l'add-on redémarre en plein téléchargement, l'état « en cours » est nettoyé au démarrage et marqué « interrompu » : plus de barre bloquée à 0 %.
- Rien n'est jamais supprimé : `region.osm.pbf`, `pois.db`, `tiles.pmtiles` et `state.json` restent dans `/config/nives_offline/`.

## 0.38.90 — Progression réelle du téléchargement de la carte hors ligne

- `offline.py` : la barre de progression démarre à 0 % dès le lancement (avant elle
  gardait l'ancienne valeur), et progresse maintenant sur les **octets reçus** même
  quand Geofabrik répond sans `Content-Length` (mode chunked) — avant, sur la France
  (4,5 Go, 10-20 min), elle restait bloquée à 0 % pendant tout le téléchargement.
  Taille estimée par région en secours ; `downloaded_bytes` exposé dans
  `nives.car_map_status`.
- `igor-wall.js` : le panneau affiche « Mo reçus » à côté du % pendant le téléchargement.

## 0.38.89 — Barre de progression du téléchargement carte hors ligne

- `nives/config.yaml` : `version: "0.38.88"` → `"0.38.89"` (chaque PR = +1, règle retenue).
- Barre de progression en temps réel (étape + %) dans le panneau « hors ligne » pendant le téléchargement, notification de fin/échec, POI surfaciques (bâtiments) conservés, message d'erreur affiché si la carte n'est pas prête.

## 0.38.88 — Bump de version (mise à jour de l'add-on visible dans Home Assistant)

- `nives/config.yaml` : `version: "0.38.87"` → `"0.38.88"` pour que HA propose la mise à jour de l'add-on (contenu 0.38.87 déjà mergé via PR #258).

## 0.38.87

- Panel: an artifact card (```html / ```svg / ```css block) is now a single large **"Ouvrir l'aperçu"** button that opens the render in the full-screen webview — the raw code is no longer dumped in the thread.
- Fix: a bare ```svg fence rendered black in the preview (the `<svg>` had no intrinsic size inside the flex wrapper) — the wrapper now stretches it to fill the frame.
- Service worker cache bumped to `igor-shell-v8`.


## 0.38.86

- Panel: static files (index.html, sw.js) are now served with `Cache-Control: no-store`, so a browser can no longer keep an old panel after an add-on update — the new index.html / service worker always loads on next open. Fixes "artifact Aperçu button still missing after update".

## 0.38.85 — Changelog deduplicated; version bump so the add-on update is visible

- The CHANGELOG had accumulated duplicate entries (0.38.82, 0.38.83 appeared twice, plus an old 0.11.4) — the merge of the 0.38.84 PR appended new entries without removing the older copies, which made it look like the changelog had not been touched. Duplicates are now removed; each version appears once, newest first.
- Add-on version bumped 0.38.84 → 0.38.85 in `nives/config.yaml` so the build workflow publishes a fresh image tag and Home Assistant offers the update (a published version is never overwritten).

## 0.38.84 — ```svg and ```css fences also get an Aperçu button

- The panel's artifact route now covers `svg` and `css` fences, not only `html`/`artifact` (this is why the first preview test showed plain code blocks for those languages). A bare SVG is wrapped in a minimal dark full-screen document, a bare CSS in a stub page that applies the rules, so the sandboxed preview shows something meaningful; the code shown and copied stays the raw fence content.
- Service worker shell bumped to `igor-shell-v7` so installed panels drop the cached page; add-on version 0.38.84 (a PR that touches `public/` MUST bump `version:` in `nives/config.yaml`, otherwise the build workflow never publishes the image — that was the 16:04 incident with 0.38.82).

## 0.38.83 — Thread code mode is a property of the thread, stored on the server

- The code/classic mode of a chat thread is no longer kept only in the browser's localStorage (which made threads flip back to classic after a HA restart or when switching client, PC to phone): it is persisted server-side, per thread and per user (`conversation_modes` table in SQLite, `codeMode` flag in the in-memory store).
- `GET /api/conversations` returns `codeMode` with each thread; `PATCH /api/conversations/:user/:id` accepts `{mode: "code" | null}`; `/api/chat` and `/api/chat/stream` persist the mode when a message arrives with `codeMode: true`, so a thread started in code mode stays code even on another device. Deleting a thread deletes its mode.
- Panel: opening a thread switches the Code/Igor tab to that thread's own mode (the localStorage is only a cache for a thread created milliseconds ago); the `</> code` badge in the thread list is now a button to toggle a thread between code and classic, persisted on the server.
- Regression tests: mode persisted via PATCH, via codeMode on chat, in-memory store, removed with the thread (4 new tests; suite: 1143 passed).

## 0.38.82 — HTML artifacts get an Aperçu button

- The panel's markdown renderer turns fenced `html` blocks into artifact cards with an **Aperçu** button; the modal renders the code live in a sandboxed iframe (`sandbox="allow-scripts"`, `srcdoc`), closes on X / backdrop / Esc and clears `srcdoc` so scripts and timers stop. Streaming-safe label while the block is not closed; copy button kept. Service worker shell bumped to `igor-shell-v6` so installed panels drop the cached old page, and the assistant prompt now knows it can emit openable HTML artifacts for visual sketches.

- The code/classic mode of a chat thread is no longer kept only in the browser's localStorage (which made threads flip back to classic after a HA restart or when switching client, PC to phone): it is persisted server-side, per thread and per user (`conversation_modes` table in SQLite, `codeMode` flag in the in-memory store).
- `GET /api/conversations` returns `codeMode` with each thread; `PATCH /api/conversations/:user/:id` accepts `{mode: "code" | null}`; `/api/chat` and `/api/chat/stream` persist the mode when a message arrives with `codeMode: true`, so a thread started in code mode stays code even on another device. Deleting a thread deletes its mode.
- Panel: opening a thread switches the Code/Igor tab to that thread's own mode (the localStorage is only a cache for a thread created milliseconds ago); the `</> code` badge in the thread list is now a button to toggle a thread between code and classic, persisted on the server.
- Regression tests: mode persisted via PATCH, via codeMode on chat, in-memory store, removed with the thread (4 new tests; suite: 1143 passed).

- The panel's markdown renderer turns fenced `html` blocks into artifact cards with an **Aperçu** button; the modal renders the code live in a sandboxed iframe (`sandbox="allow-scripts"`, `srcdoc`), closes on X / backdrop / Esc and clears `srcdoc` so scripts and timers stop. Streaming-safe label while the block is not closed; copy button kept. Service worker shell bumped to `igor-shell-v6` so installed panels drop the cached old page, and the assistant prompt now knows it can emit openable HTML artifacts for visual sketches.

## 0.38.81 — The POI always match the view, instantly

- **No signature early-return in `refreshPois()`.** The screen's box (bounds + 120 px, pixel test) is re-weighed at every call and the source is always `setData`'d, so a POI never lingers where it should have gone and never stays missing where it should be — the old `if (sig === this.poiShown) return;` was the "hard to refresh" bug.
- **`rebuildPois()` no longer forces `poiShown = null`**: squares arriving redraw on their own, without resetting the whole map.
- **Live refresh during the gesture**: `move` and `zoom` handlers join `moveend`/`zoomend`/`pitchend`, so during a pan or a pinch the icons appear and vanish in step with the finger instead of waiting for the gesture's end. Nothing is kept off-screen in memory: only what the view touches is drawn (the car's square is still always read), so the small radio CPU is not flooded.
- **The POI queue is led by the eye, not the car** (`poiTick`): squares are sorted by distance to the view's centre, so panning far from the vehicle loads the looked-at squares first instead of leaving the far view empty behind sixteen squares around the car. The car's square stays in the set (warnings read it).
- **A render cap on wide views**: below zoom 14 at most ~4 icons per 40 px screen cell are drawn (nearest to the view's centre first); at zoom 14+ the cap is off and every POI in the screen box is drawn. Nothing off-screen is ever kept or drawn.
- `GPS_CARD_VERSION` and the add-on version bumped to 0.38.81 so the kiosks drop the cached old script.

## 0.38.80 — Checked places are always on the map

- **No zoom gate on the POI any more.** Each kind used to carry a zoom threshold (`GPS_POI[kind].z`) weighed live in `refreshPois()`: below it the kind was hidden, and the whole view was re-weighed at every `moveend` with a signature carrying the zoom — the source of the flickering icons some saw. A checked layer is now drawn wherever the eye rests, at every zoom; only the screen box (bounds + 120 px) decides, and the re-render signature carries the ids alone (`igor-wall.js`).
- **The spread row is gone.** `spreadPois()` (piled places standing in a horizontal row via `icon-offset`/`slot`) is removed with the constant `GPS_POI_SPREAD`; every icon keeps its own place, `icon-allow-overlap: true` lets them pile naturally.
- **A tap on a POI names it.** The pick popup and the route/stop thumbnail no longer say « Ce point » when the tapped marker has no name: they take the marker's `label`, else its kind's name (« Pharmacies », « Cafés »…). « Ce point » remains only for a tap on the empty map (`igor-wall.js`, `mapPick`).
- `GPS_CARD_VERSION` bumped to 0.38.80 so the kiosks drop the cached old script.

## 0.38.79

- **Real Igor/Code separation (server-enforced).** The panel sends `codeMode` with each chat; a classic Igor thread (`codeMode: false`) never receives `run_on_sandbox`, `run_code`, `use_connector` or `write_config_file` — refused both in the offered tool list and in the handler (llm/tool-policy.ts). Code threads keep full access (sandbox, cross-thread project work).
- **UI:** the ⚡ icon is replaced by `</>` everywhere (thread badge, chat banner, executed-command lines).
- **UI:** in classic Igor mode, executed command blocks are no longer displayed (plain reply only — documents, tables, charts as usual). Code mode still shows every executed command.

# Changelog

## 0.38.78 — Carte hors ligne (style Organic Maps) + menu du mode

- Menu du mode : le sélecteur segmenté Classique/Code est remplacé par un menu déroulant sur le wordmark « Igor » (entrées **Igor** et **Code**, coche sur l'actif) ; en mode Code le wordmark lit « Code ». Styles en variables DA existantes.

- **Nouveau module `offline.py`** : télécharge l'extrait OSM d'une région (Geofabrik, mise à jour quotidienne par diffs), le découpe en **base POI SQLite** (`osmium tags-filter` → rtree + FTS5, tags wikidata/wikipedia conservés) et en **tuiles vectorielles PMTiles** (`tippecanoe`). Stocké sur le serveur HA dans `<config>/nives_offline`.
- **5 nouveaux services** `nives.car_map_status / car_map_update / car_map_pois / car_map_search / car_map_info` + 2 endpoints HTTP authentifiés `/api/nives/offline/tiles.pmtiles` (range requests, lu directement par MapLibre) et `/api/nives/offline/style.json` (style sombre maison).
- **Carte GPS** : si la carte hors ligne est prête, le style utilisé est le PMTiles local (mis en cache navigateur → fonctionne sans internet du tout) et les POI viennent de la base SQLite **avant** TomTom/Overpass ; bouton « hors ligne » dans la barre de la carte (état + téléchargement/mise à jour, comme les régions d'Organic Maps) ; recherche d'adresse complétée par la FTS5 locale (tolérante aux fautes, biaisée sur la position) ; **fiche POI au toucher** (adresse, horaires, tél., site) + **résumé Wikipédia** via l'API REST et lien « Ouvrir Wikipédia ».
- **Dockerfile** : ajout des paquets `osmium-tool` et `tippecanoe`.
- **Tests** : `nives/tests/test_offline.py` (7 tests, OK) — mapping tags→kinds, recherche FTS5, nearby rtree, pipeline osmium/tippecanoe sur un .osm synthétique.

## 0.38.76 — Every checked layer is drawn

- POI tile cache keyed by the active kinds: a tile cached with only fuel no longer hides the other checked layers for 30 days — each combination of layers gets its own cache entry (`igor-wall.js`).
- The `nives.car_pois` backend accepts up to 400 characters of `kinds`, so checking all 28 layers no longer fails validation silently (`__init__.py`).

## 0.38.75 — No more cut-off turns in the chat panel

- The panel's threads no longer stop mid-turn after 8 tool round-trips. `MAX_TOOL_ITERATIONS` used to force a final answer after 8 iterations in every mode, which cut long sandbox/dev sessions in the middle of a command chain. Threads (`mado-thread:*`) now run unlimited rounds — the panel has no client timeout to fall back on — while voice/Assist keeps the 8-round cap, so a spoken answer still ends quickly within Home Assistant's 120 s client timeout. Runaway protection is unchanged: SpokenGuard (`runaway.ts`) and the output caps (`usage.ts`) still stop a real loop in every mode.
- A dev-mode battery script (`server/src/home-mind-server/scripts/dev-battery.sh`) checks the sandbox environment end to end: 14 checks covering system, git, apt, node 22/npm, vitest, 25 back-to-back commands without a cut, and file writes.

## 0.38.74 — The data that arrives

- The map no longer freezes in the dense city. The search for the place already kept (two sources telling the same station within 40 m) walked the whole list place by place — a Paris square carries three thousand places, four squares meant millions of distances weighed at every square's arrival, and the small machine froze seconds at a time: a frozen screen neither adds nor drops its points, which looked like "the places stay" and "the new zone stays empty" at once. The near search runs on a grid of fifty-metre cells now: sixteen thousand places weighed in 31 ms where 1157 stood (37 times less), the same word said.
- An empty square is believed six hours, not a month. A silent moment of the network (TomTom's rate met, Overpass asleep) used to be written in the screen's store like a truth for thirty days — the square stayed empty a season. The empty square is asked again within six hours; what was read stays thirty days as before.
- TomTom's refusals are said, not swallowed. When every kind asked is refused, the square is said failed: the card reads OpenStreetMap itself instead of keeping nothing; when some kinds are refused, the square is asked again within the ten minutes (and such a half answer is not written to the store at all).
- The squares are asked two at a time, whatever the source: a burst of four squares à thirteen kinds met the key's own rate and came home with kinds missing.

## 0.38.73 — The bridge to the sandbox

- The sandbox options (host, port, user, key path, timeout) reach the server now: they were read in the add-on's panel and dropped on the floor, so every `run_on_sandbox` ran with a hardcoded user and a key path that exists nowhere.
- The image carries the SSH client at last: the command was called, the binary was not there, and the failure read as "the VM is probably off".
- A missing key file now says so, once, in the add-on's log, instead of hiding behind a generic connection error.

## 0.38.72 — The zoom judged live

- The places come back, and they leave when they must. The fault was maplibre's own law: a filter that reads the zoom is weighed when the square is loaded, not when the finger moves — so the places kept the zoom of their birth (squares caught far away kept their far law, and only the stations, whose gate is low, passed), and none was ever hidden again once shown. The zoom's law leaves the filter: it is judged live now, at each tick, on the true zoom of the instant — far, the shops and the leisure places stand down; near, they come back.
- The screen's law is judged in pixels now: the pitched map's bounding box lied (it holds the whole tilted screen, kilometres of land the eye never sees), so places well off the screen stayed drawn. Each place is projected on the screen itself — what falls outside, a hand's width (120 px) past the edges, is not drawn; what the eye sees, stays.
- The squares are queued by the car's distance now, not the view's centre: the tilted view's centre lies far ahead, pushed toward the horizon, and asked for squares the car will never read first.

## 0.38.71 — The screen's law

- The places obey the screen now, a video game's own law: a place the eye does not see is neither asked nor drawn — the view's rectangle (a quarter of itself wider, so the arrival stays fluid) is the only land the map reads, the car's own square excepted, and the squares the eye leaves are let go. Less network, less memory, the same map where it matters.
- The zoom has its word too: the road's furniture (stations, bornes, parkings, aires, hôpitaux, aéroports, parcs) stands from far away; the leisure places (hôtels, campings, musées, cinémas, zoos, plages, gares, toilettes) wait for the middle zooms; the shops (boulangeries, banques, postes, restaurants, cafés, pharmacies and their kind) only come when the streets are near.
- Places piled on the same pixels (an aire's café, toilets and fuel; a station and its lavage) stand in a row instead, centred on the pile's own place, and take their true seat back once the zoom parts them — the row rides with the map (screen pixels), the zoom re-sorts it. The names stand down: the tap's popup says who is who; the cameras keep their limit under the radar.
- The layers' word is kept by the house now: the panel's choice is written in Home Assistant itself (as the voice's is), so a screen reset, an emptied browser or an app closed elsewhere forgets nothing. The screen's own copy stays, for the instant read.

## 0.38.70 — The map stands up again

- Recentering gives the map back its tilt: the view the card takes when it holds the wheel again (by the button, or by itself once the finger's pause is gone) carries the pitch of the config with it — a map the finger laid flat does not stay flat for ever, it stands up again the moment the car comes back to its place. The finger's own flat or tilted map keeps its law while it holds the map; only the recentered view is the navigator's.

## 0.38.69 — The whole drawer, and the hand that sorts it

- Every place TomTom knows is a drawer of the map now: the hôtels, the campings, the boulangeries, the banques, the postes, the police, the attractions, the musées, the cinémas, the parcs d'attractions, the zoos, the plages, the gares, the aéroports and the locations de voitures join the thirteen already there — each its colour, its drawn icon (the bed, the tent, the loaf, the pediment, the envelope, the shield, the star, the letter, the clap, the wheel, the paw, the parasol, the train, the plane, the car) and its own ask, on TomTom's squares (their category codes, attested ones only — the lavage gains its number 9155) as on OpenStreetMap's. The new drawers stand shut by default: the road's usual places keep the map as it was.
- The layers' button is back, for the places only: a touch, and a small panel opens beside the buttons — one line a kind, its colour beside its name, the radars first. A touch on a line shows or hides its kind at once, and the word is kept by the screen itself (the panel's own memory), so the next drive reads the same map. The traffic, the incidents and the guidance keep their own law, nothing to switch there.

## 0.38.68 — The right drawer

- The TomTom asks carry their official category codes now: the restaurants ask for the fast foods too, the cafés, the supermarchés, the parkings (garage and open air) and the garages say their number where their words alone stood, and the pharmacies say the documented code (7326) where an undocumented one stood — a wrong number never answers an error, only an empty square, so only the codes known good stand there. The lavages and the toilettes keep their words alone: no number is known good for them.

## 0.38.67 — Every place of the road

- The map carries every place TomTom knows now: the pharmacies, the distributors (the banks' own too), the restaurants and the fast foods, the cafés, the supermarchés, the lavages and the garages join the stations, the bornes, the parkings, the aires, the toilettes and the hôpitaux — each its colour, its drawn icon (the cross, the euro, the fork and knife, the cup, the trolley, the drop, the wrench) and its name in the tap's window. All on by default, on the TomTom squares as on OpenStreetMap's (the queries and the reading know them all), and the backend serves every kind asked where it cut at six.

## 0.38.66 — The end of the road

- Arriving ends the guidance, at once: the banner and the word stay, but the route, the alternates, the destination (written empty in the house) and the recalculations are gone the moment the car reaches the point — no more fifteen seconds of grace during which slipping out of the thirty metres would have brought the guidance back to life. The flag is re-armed for the next trip the moment a new destination is set.

## 0.38.65 — The traffic on the line, the board that keeps its word

- The traffic lives on the itinerary now, and nowhere else: the raster flow over every street of the map is gone (layer, tile proxy, and the `TrafficTileView` that served it) — the route's own blue line turns orange where it slows, red where it is jammed, as before. The incidents (accidents, works, closures) stay on the map.
- The routes' board keeps its word: every way is offered again each time a destination is set — the fastest, the shortest (a new ask, TomTom's `routeType=shortest` through `nives.route`'s `route_type`), without motorways, without tolls, without the ZFE. Only after the first choice is made do the grey alternates keep their law: plainly faster, or as fast and plainly shorter, or silent.
- The Orbis serving machinery is retired with the map: the style and proxy views (`BasemapStyleView`, `BasemapProxyView`) and their helpers are gone — one base map, fetched straight from its home.

## 0.38.64 — The screen that decides

- The layers' panel is gone: no more button, no more switches. The card decides now, and decides once — every place of the house on the map by default (stations, bornes, parkings, aires, toilettes, hôpitaux), the radars always shown and each warned at its approach (the old « zones de danger » mode with it), the live traffic and its incidents drawn whenever TomTom answers. The traffic lights, that filled the towns in red, are off the map for good, query, icon and all.
- The TomTom Orbis base map is gone with the panel: the theme's CARTO map (or the card's own `style:`) is the only road again — one style, one fetch, nothing to swap mid-drive. The 3D buildings went with it (never on by default, never asked for), and the `nives.gps_layers` service that kept the panel's word in `.storage` is retired.
- The alternates mind their manners: an itinerary longer than the one already held is no longer drawn on the map, and the routes' board no longer offers a slower way — only plainly faster (half a minute at least), or as fast and plainly shorter (two per cent at least).
- The limit sign keeps its law, unchanged and now alone in its kind: the street's own limit from OpenStreetMap under the car, with or without an itinerary — the route's limit only speaks when the route is actually driven.

## 0.38.63 — The name, the finger, the hand, the banner, the bar

- The stations carry their enseigne now: the flux's own word for it (`pop`, the point of sale's usual name) is read and stands where the address stood — the ministry's paperwork no longer answers for the brand. A twin merged from two rows takes the name whichever row carried it.
- The long press survives the trembling finger: a held finger is never still, so a few pixels of tremble no longer cancel the ask — only a real move (more than eight) does. Choosing a route or a stop by holding the map works again, on the radio as on the phone.
- The map no longer fights the hand while rolling: while a finger rests on it, the fixes that follow the car hold their breath — the map stays where the hand put it until the finger lifts (or the recenter button brings the following back).
- Full screen, the guidance's banner steps aside: the bigger buttons (56 px) no longer hide its first words.
- Full screen, the Igor bar is back above the map: the inline top that lifts the card below the ticker now stands on the `ha-card` — the element that is actually fixed — where it was set on the host, which heard nothing.

## 0.38.62 — The whole board, the list that follows

- The stations' panel lists every station around the car now (15 asked, the schema's own ceiling raised to match), and the best stands on top — the backend's own mix: the least detour first, the nearest when the detours tie.
- Each station shows its whole board: every fuel a line (the nozzle's pictogram, the price with its €/L, or the flux's « rupture » / « rupture définitive », or « Non communiqué » when the declarant said nothing) — a station the flux ignores altogether says it once, not six times. The lines are small and right-aligned so six of them fit a row and nothing overflows.
- The panel left open follows the car: gone 400 m from where it last asked (never twice within ten seconds), it asks again — the list stays the stations around the car, not the ones around where it stood.

## 0.38.61 — The price over the pump, the finger that asks

- The gazole's price stands over its station now — a small tag the eye reads without a finger: the enseigne's logo when the card has one, the price, or the ministry's own "rupture" / "rupture définitive" when the tap is dry; a station nothing is known of stands bare. The tags follow the layers' button (all taken down when the fuel layer is off).
- The tap popup's fuel-price block is gone — the vignette says it all; tapping a station opens the same popup as every other point of interest: « Nouvel itinéraire » or « Ajouter une étape ».
- A plain tap on the empty map no longer opens anything; choosing a route or a stop by the finger asks a long press now (about 0.6 s) — the popup then names the spot « Ce point ».
- A new `compact: true` for the card standing small in a dashboard's view: the left buttons are hidden, and a tap anywhere on the card opens it full screen.
- Full screen keeps the Igor bar (the ticker with the hour and the date) above the map, and the left buttons come back bigger (56 px, their icons 28 px), aligned as they were.
## 0.38.60 — The word in its place

- "Prix indisponible" gives way to "Non communiqué" — the ministry's own register for a price no declarant sent, shorter, and the same voice as "rupture".
- The word stands in the panel's price column box now (the price's and the rupture's own), so it ends where they end instead of leaning against the button.

## 0.38.59 — The word that fits every case

- The stations' panel says "rupture" like the popup does — a station the flux declares dry had been thrown away by the panel's own filter, its column standing mute; it speaks now.
- A station whose price is simply not known says "Prix indisponible" — one professional word, no arithmetic of distances, in the popup as in the panel.

## 0.38.58 — One fuel a line, the trade's own word

- The tap popup's prices stand one fuel a line now — gazole first, all the same size (no fuel a favourite above the others), each with its own "€/L".
- "À sec" gives way to the trade's own word: "rupture", "rupture définitive" when the tap will not flow again — the ministry's vocabulary, in the popup and in the stations' panel.

## 0.38.57 — The dry taps say themselves

- A fuel the flux declares in rupture (its own `rupture_type`, temporaire or definitive) no longer hides behind "prix indisponibles": the pump's badge says "à sec" — "à sec (définitif)" when the tap will not flow again — in the tap popup and in the stations' panel.
- The fuel badges now carry the release in their address (`?v=`): a redrawn badge is no longer left standing in the kiosk browser's cache under the same URL — the nozzle some screens kept is gone for good.

## 0.38.56 — The second hand returns, the words on the badges

- The Ministry's stations draw on the map again, exactly as before 0.38.54: TomTom's squares alone had let motorway aires go (a BP, a Total, gone from the aires) — the flux's orphans are drawn once more, the square's word winning when both tell the same station. The tap-through and the instant prices come back with them.
- The fuels' pictograms become the pumps' own labels: a badge with the fuel's name in its regulated colours ("Gazole" black on yellow, "SP95" white on green, "SP98" white on coral, "E10" white on green with its blue lacing, "E85" green on yellow, "GPL" white on grey) — told by the words, not the colour alone.

## 0.38.55 — The fuels' colours

- The fuels' names give way to the pump's own nozzle in its regulated colour (the gazole's black turned amber so the card's night keeps it): in the tap popup, the nozzle stands beside the big figure and each other fuel keeps its nozzle beside its price; in the stations' panel, the nozzle stands before the gazole's price.
- One size everywhere (15 px), held on the text's line by flex; the full name stays in the tooltip; a pictogram that failed says its name instead — never an empty frame. Six hand-drawn SVGs shipped with the add-on, no request beyond the add-on.

## 0.38.54 — One hand on the map

- The map's fuel markers are TomTom's alone (Overpass still answers when TomTom sleeps): the Ministry's flux no longer draws any marker, so no more stations labelled by their address where the enseigne was missing. Nothing else moves — the prices are still the Ministry's, spoken at the click and in the stations' panel.
- The flux's instant cache and its tap-through (a station the flux knew but no marker showed) leave with the markers: a click on a station is a click on a drawn station.

## 0.38.53 — The prices that stood beyond the ask

- The stations' panel asked the flux's prices within 5 km while the stations it lists reach 15 km — in the open country, where the nearest station the ministry knows stands 7 km away, the price column stayed empty for ever. The panel now asks as far as it lists (15 km).
- The hundred stations the ask keeps are the hundred nearest now (the portal sorts by distance): a dense city holds more stations than an ask keeps, and an arbitrary hundred could leave the car's own neighbours out.

## 0.38.52 — One pin, the enseigne's word

- No station drawn twice: the fusion of the two hands widens to 150 m — TomTom's pin stands at the entrance, the ministry's geom at the middle of the parcel, and the gap between the two words is now folded into one marker, the square's, which carries the enseigne.
- The ministry's own doubles are folded in the reading: the same address within 100 m is one station, the prices of both kept. Two different addresses (a motorway's two aires, one a carriageway each) stand two hundred metres apart and both stay — no station forgotten.
- A station without an enseigne says its address now ("Aire de Fontaine Colette") instead of falling back to the town's name.

## 0.38.51 — The stations that stood off the Earth

- The root of the missing prices found at last: the flux's text `latitude`/`longitude` columns keep the old degrees-times-a-hundred-thousand ("4716719" for 47.16719°), and the reader took them first — every station of the flux stood at latitude four million, off the Earth, invisible on the map and never within reach of a tap. The portal's own geom is read first now, and a latitude above 90 betrays the old format and is brought back down.
- Read whole against the live flux: the stations around the car now stand where they stand, with their prices.

## 0.38.50 — The price that says how far it stands

- The price's reach widens: a station of the flux within 500 m of the tap (was 300 m) answers for its neighbour — TomTom's pin stands at the entrance, the ministry's geom at the middle of the parcel, and the gap between the two words was sometimes wider than the old reach.
- A station the flux does not know now says a state, not a breakdown: « prix inconnus · la plus proche du flux à 700 m » — near means a shifted pin, far means a station the ministry will never carry. The breakdown's words stay for the flux that does not answer.

## 0.38.49 — The body of the refusal

- The 400 is ours, not the portal's mood: the spare box ask compared a number against the flux's `latitude`/`longitude` columns — which are text, not numbers — and the portal refused it outright (`IncompatibleTypesInComparisonFilter`), everywhere, every time. The box now draws on the geom itself (`in_bbox`), as the portal accepts it.
- A refusal's body is read now, not guessed: the error carries the head of what the portal answered (its JSON names the clause, a gatekeeper's HTML names itself) — in the log and in the card's note.
- When both asks are refused, the error says both reasons: the box's refusal no longer buries the distance ask's.

## 0.38.48 — The stations from both hands

- The squares' stations (TomTom, Overpass) are markers again: the Ministry's flux, unreachable from some boxes, had left the map without a single station. The two sources now stand side by side — a station both tell (within 100 m) is drawn once, the square's word winning; the flux only adds what the squares never said.

## 0.38.47 — The reason behind the address

- The flux's failure said its address and nothing else — the portal's URL is exactly the hundred and twenty characters the log kept, the reason stood behind it, unseen. Now the log keeps it whole and the card receives the tail: « flux des prix injoignable (…answered 403) » says what the portal answered.
- A refused distance ask falls to the plain box before giving up (the box is cruder but it is an answer).

## 0.38.46 — The layer that slept for nothing

- A refusal of the flux is no longer taken for an empty country: the stations' ask is failed, believed a minute, asked again — one network's silence at startup no longer leaves the whole ride without stations.
- The stations' layer is woken once: an old state saved before the flux existed (or an old `pois:` line in the YAML) kept it off for nothing — the switch nobody had a reason to touch. Turned off after, it stays off.
- A tap near a station the flux knows answers with its prices even when no marker was drawn yet (within 50 m of the finger).
- The failures say which card says them (« · carte v0.38.46 ») and the layers' panel shows when the flux is down.

## 0.38.45 — The stations the State keeps

- The Ministry's stations are now drawn on the map themselves — always, with or without a route, even when Overpass sleeps and TomTom is silent: a 10 km ask around the car, asked again every 6 km, like the cameras. A tap on a marker opens the prices at once (the markers carry them; no ask at all).
- The map's squares no longer ask for fuel places: the flux is the stations' one source, so a place is never drawn twice. A square's own station still lends its brand (the flux says the prices, not the sign) when one stands within 100 m.
- The squares followed the eye: zooming or sliding a finger now fills the zone looked at, near the car or far — twelve squares at most, the closest first, and what is looked at is kept even when the car is elsewhere.

## 0.38.44 — The failure believed half a minute

- A price the flux would not give is remembered thirty seconds only, not ten minutes: one of the Raspberry's network silences no longer sticks « flux indisponible » to a station for ten minutes.
- A failure remembered says its own words again (« flux des prix injoignable… ») instead of the vague « prix indisponibles ».

## 0.38.43 — The search knows where the car is

- The stations' panel sends the card's own position with its ask: the search no longer depends on the tracker configured in the integration (« La position de la voiture »), which slept while the phone was driving — « position de la voiture inconnue » in the middle of a road is gone.
- A card whose map is still waking falls back on the trackers themselves (main, then fallback) instead of refusing with « Position inconnue ».

## 0.38.42 — The server's words kept

- When the stations' server answers and finds nothing, its own reason now stands in the panel (« recherche impossible pour l'instant (service OpenStreetMap occupé…) · carte v… »): the generic « pas d'internet ? » is kept only for a call that never came back — the server's words were swallowed before.

## 0.38.41 — The card that says which card it is

- When the stations' search or the place search fails, the note now carries the card's own release (« … · carte v0.38.41 »): a screen that kept an old script — the kiosk browsers do — says so itself, and « old » stops being a guess.

## 0.38.40 — The ask spelled the proven way

- The prices' ask now uses the portal's own distance function spelled exactly as the prix-carburant integration has proven it (`distance(geom, geom'POINT(lon lat)', Nkm)`, kilometres) — the box on the latitude/longitude columns stays as the spare. The 0.38.39 images carried the guess, not the fact; this one carries the fact.

## 0.38.39 — The prices that say why they are not

- The ask is spelled the way the prix-carburant integration — fifty contributors, many users — has proven it: `distance(geom, geom'POINT(lon lat)', Nkm)`, the portal's own distance function, kilometres. The plain box on the latitude/longitude columns stays behind as the spare ask. My own first spelling was a guess; theirs is a fact, and the prices should now come.
- When the prices still do not come, the card no longer shrugs (« prix indisponibles »): it says which of the three troubles it is — the Ministry's flux unreachable (with the reason it gave), no station of the flux in the coin, or the station unknown to the flux. Three silences, three words.
- The add-on's log tells the truth at every ask: the station count, or the portal's own error (`car_fuel:` lines).

## 0.38.38 — The brands' own marks

- The stations now wear their brand's mark: TotalEnergies, Esso, Shell, BP, Leclerc, Intermarché, Carrefour, Super U and thirty more — carried with the add-on (no ask outside, nothing to configure), shown in the stations' panel beside each row and in the tap-on-the-map prices popup beside the name. A brand nobody knows simply says nothing: no generic icon standing where a mark should be.
- The marks sit on a small light chip, so a dark logo keeps its face on the card's night.

## 0.38.37 — The button that falls back on the map's own places

- When the stations' search comes back empty or broken, the button now asks the map's own places (TomTom's category search, the same source that paints the squares) before it admits defeat — the list stands even with the route server and Overpass both silent, simply without the minutes of the detour.

## 0.38.36 — The list that survives a bad night

- The stations' button no longer dies with the free services: OSRM's route server or Overpass staying silent, the list is still given (TomTom's places, the prices), simply without the minutes of the detour — a list without figures beats no list. Only when every source is silent does it say so, with the reason.
- The fuel prices are asked with a plain box on the dataset's own latitude/longitude columns, instead of the portal's distance function whose spelling moves — the box cannot miss.
- The panel says what went wrong (« recherche impossible pour l'instant… ») instead of a generic « pas d'internet ? » when the server itself named the trouble.

## 0.38.35 — The stations' button, the prices of the pump

- A new button beside the destination's (the pump): a touch, and the panel lists the stations around, each with its gazole price at the right and the minutes it costs to reach — the detour it adds when a trip is under way, the ride otherwise. A touch on a row sends the car there or puts it on the way as a stop.
- The tap on a station of the map now says its prices: the gazole large, the other fuels in a whisper under it (SP98, SP95, E10, E85, GPLc). The prices come from the Ministry's own instant flux (data.economie.gouv.fr, free, without a key, ten minutes old); asked once and kept ten minutes; a station the flux does not know says « prix indisponibles ».
- The map's places now come from TomTom first (the same network as the roads, the brands, the stations that are truly there) when a key is set, OpenStreetMap's Overpass staying behind as the spare — the squares are read four at a time instead of two, and a square without places is remembered as empty, so a quiet country road does not ask again. The same squares kept 30 days, the same spare when the key is missing or TomTom stays silent.
- Two stations told twice (TomTom's square reaching into its neighbour's, an old cache returning) are one on the map: the same kind within 40 m is the same place.

## 0.38.34 — The dot that climbs the jam

- In the jam bar, the car's dot now lives on the jam's own scale: it enters at the foot of the bar when the jam begins and climbs to its top as the jam ends. It used to be nailed to the bottom of the bar for the whole jam — a gauge whose needle never moved.
- The red left in the bar is the jam still ahead; what the car has already crawled through turns back to blue behind the dot.
- The distance figure of the right column's warnings fits its tile again (24 figures instead of 30, 18 upright) — it used to spill over the frame.
- The top banner now stops where the right column begins: the jam bar and the warnings no longer bite into it.
- The map takes the finger for granted: the touch rules are said in the card's own style sheet, and the arrow (the car, at the screen's centre while guiding) is a picture, not a dead spot — a drag that starts on it moves the map.

## 0.38.33 — The GPS found again is the truth, the black map comes home alone

- The GPS found again far from where it was lost (a village left under a roof, a valley) is believed at once: the heading it kept was a memory, not a fact — the arrow now faces the new course and nothing holds it back on the road it left. It used to keep the car in the village for as long as the sky stayed closed.
- The spare position (the car's own) carries the arrow only while the primary is silent. The primary back and answering is the truth again — it used to have to buy its place back with a better accuracy than the spare's, and a phone back from a dead zone (25–40 m) could never pay: the arrow stayed on the spare for good.
- The CARTO base map comes back on every screen without a finger raised, once, marked: Orbis fails about every other load. Choosing Route after this update keeps.

## 0.38.32 — The hour at the flag

- The trip tells its hours. In the flag's panel, each stop shows the hour it is reached (the big figures' hand), the destination the arrival in the small muted one. In the arrival bar, when the trip has stops, the hour that stood there — the end's — becomes the next stop's, and the end's moves under it, smaller: « étape Maison · 14:32 », then « puis Dijon · arrivée 15:05 ». Without stops, nothing changed.
- The hours come from the stop's place along the route (it sits on it), its share of the way, the way's share of the time — the same share the arrival bar already uses; no extra call to anyone.

## 0.38.31 — The arrow that does not turn round, the point that cannot teleport

- No more abrupt U-turns at speed. TomTom reads a vehicle's heading for trucks only — for a car it plans the recalculation from the exact point, which can start by crossing over and going back (the sudden U-turn on a motorway). When driving faster than 10 km/h, the departure is now put a couple of seconds ahead (up to 80 m), where the car will actually be. The route read backwards is also refused above 10 km/h (it was above 3), and the arrow does not adopt a road's direction under 9 km/h — a car below that may be manoeuvring.
- No more teleporting. A fix that would need more than about 200 km/h between it and the last one (a network fix after a GPS gap, a reflection in a city canyon) is not believed: the arrow holds its estimate until a believable point comes — three strange ones in a row are believed (the truth has really moved).
- Fewer road jumps in town. Staying on the road taken counts for more (8 m of grace instead of 4, a 15-point premium instead of 10), and another road must be clearly nearer — by 12 m, not 6 — for 3 seconds before the arrow moves over.
## 0.38.30 — The map that comes back, the places that come with it

- The Igor (CARTO) base map is back in the layers' panel, next to Route (TomTom Orbis) — Orbis has been failing about every other load lately, and a map that answers beats a map that knows the jams. It is the default again for a fresh screen; a screen that had chosen Route keeps it (one touch on « Igor » in the layers to come back).
- The places are back with it: stations-service, bornes de recharge, parkings, aires de repos, toilettes, hôpitaux — drawn by the card from OpenStreetMap (Overpass) again, each with its colour and its toggle in the layers' panel.

## 0.38.29 — The arrow that keeps up, the word that never had to be said

- The incident pop ("Trafic coupé · 2,4 km", the yellow box at the top right) is gone: the jams live in the side bar, a closed road asks for its detour by itself, and the incidents stay drawn on the map. The radar and danger-zone warnings keep their place.
- The arrow no longer falls behind between two fixes. It used to advance 4 s past the last GPS point and then wait for the next one — with a phone reporting every 15–30 s, that was up to 200 m of lag. The estimate now goes on at the last known speed until the next fix: the OBD's when it answers (up to 3 min, the tunnel case), else the GPS's own (20 s at most — the fix, whenever it comes, stays the truth). An OBD sensor silent for 45 s is no longer believed.

## 0.38.28 — The toast that knows when the speed is there

- Portrait: the toast keeps the whole row again — centred as before — when the speed square is not on the card (`show_speed: false` and not fullscreen, the car's dashboard in its place). It steps to the square's right with the same 6 px gap only while the square is actually shown (the phone GPS, or the card fullscreen).

## 0.38.27 — The phone that stopped answering

- A GPS card with a `fallback_entity` now watches its primary: entity gone, or the arbitration driving on the fallback, and a band stands in the card — « téléphone introuvable · GPS de la voiture en secours » (or just « téléphone introuvable » when the fallback is dead too) — until the phone answers again. Said once when it happens: a toast of 5 s, and a spoken line of the alert kind (heard with the voice on « tout » or « alertes », silent when the voice is cut). Portrait, the band sits above the speed square; landscape, above the toast row.

## 0.38.26 — The portrait bottom, each in its place

- Portrait: the street name takes the whole width at the bottom; above it the speed becomes a true 72 px square, its figure centred inside, sitting 6 px above the bar — the same gap the top buttons keep; the toast sits at the square's right with the same 6 px, on the same row, and wraps upward when it is long. Guided, the eta bar takes the very bottom and the whole row climbs above it (a `guiding` class follows the eta's visibility). The head unit's landscape layout is untouched.

## 0.38.25 — The line breathes with the zoom

- The drawn lines follow the zoom now: thin on the overview (2.5 px, they no longer smother the map), road-wide at the zooms one drives at (7 px at zoom 16, 10 px at 18). The dark halo follows proportionally, the alternates, the trail and the incidents stay a step thinner than the chosen route. Pure paint: the GPU interpolates the width, nothing to download, nothing new to compute.

## 0.38.24 — The yellow word finds its own row

- Portrait: the toast (the yellow-edged word — « Déviation · route fermée », ZFE, voice mode) had the same row as the street name — it covered the street, and on the previous release the speed box too. It now has its own row above the speed box, and the road-closure pop rises above it. From the bottom: eta bar, street name, speed box, toast, popups.

## 0.38.23 — A speed box with room to breathe

- The fullscreen speed box appears at once (it waited for the next position read: parked, that could be forever).
- Portrait: the speed box is wider (three digits fit with room to spare, and it still grows with the figure) and climbs above the street-name row — nothing touches the eta bar any more, and the road-closure pop rises above the box. Landscape: the eta bar steps 132 px aside, clear of a three-digit speed.

## 0.38.22 — The speed that follows the fullscreen

- A GPS card set with `show_speed: false` (the car's dashboard) now shows its speed box when it takes the whole screen, and hides it again when it goes back to its place; the eta bar steps aside while the box is there. The phone GPS (`show_speed: true`) is unchanged — always shown.

## 0.38.21 — The wall that fills a phone held upright

- `stack_below: 0` now means what it says: the wall never switches to its stacked (scrolling) phone layout and fills the screen instead — the GPS card grows to the whole height, the buttons stay at the bottom. Before, the zero was swallowed by the default (760) and a phone's GPS stayed a third of the screen.

## 0.38.20 — The map fills the screen, and stands upright

- A new button on the GPS card: the map over the whole screen (the dashboard's bar and neighbours beneath it, the card's own panels, toasts and popups riding along), and the same button back to its place.
- The card held taller than wide (a phone in portrait) tightens itself: compact guidance banner, smaller speed cluster and limit sign lifted above the arrival bar, narrower alert column — so nothing sits on the map. Landscape (the head unit) never sees it.

## 0.38.19 — The finger that moves the map no longer turns the page

- The GPS card's map and the bar's sliding tab strip join the swipe exclusions (`no-swipe`): dragging the map moves the map, sliding the tab strip reaches the hidden tabs — neither changes the dashboard's page any more. The swipe between tabs keeps working everywhere else.

## 0.38.18 — The house said http, the phone wanted https

- The phone's grey map is explained at last: behind a proxy that ends the TLS (nginx + a WAF), Home Assistant sees plain http and writes its own proxy links in http:// inside the Orbis style. A page arrived in https refuses those links (mixed content) — the style came, its tiles never did, and every browser on the phone failed alike while the head unit (plain http on the LAN) worked. The card now rewrites any house link said in http back to its own origin before handing the style to MapLibre, whatever host the house believed it was.

## 0.38.17 — The wound gets a name

- The style is fetched by the card itself before the map is drawn, and a failure there is now said in plain words on the screen: the server unreachable (with the address the browser really uses — a phone may not come the same road as the head unit), an answer refused (401 session expired, 403), or something else answering in the style's place (a portal, a filter, a proxy). MapLibre's own failures on later requests (tiles, glyphs) now name the resource asked.

## 0.38.16 — The map says what ails it

- A grey map no longer keeps quiet: what went wrong (WebGL missing on the device, a style refused, tiles unreachable) is shown in the card's message band, instead of buried in the browser's console.
- The Orbis base map, its proxy and the traffic tiles open to every logged-in user: the TomTom key never leaves the house (the proxy adds it server-side), so the administrators-only gate guarded nothing the proxy had not already closed.

## 0.38.15 — The line that follows the road's curve

- TomTom's route points stand some ten metres apart, so on a bend the drawn line cut the curve the road makes. Each marked corner of the drawn line (the route, its jams, the alternatives) is replaced by a small arc that stays inside the two segments — the line hugs the road again. Only the drawing changes: the data, the sections' indexes, the bubbles are the search's own.

## 0.38.14 — The radar in the house's colours

- The radars' pin leaves the white disc for the house's own drawing: a dark rounded tile, the camera in a thin off-white line, one red spark — the red stays the alert's alone. Still drawn on the spot, nothing to host.

## 0.38.13 — The zone that swallowed the address

- The real thief was found: a Home Assistant zone whose name was merely CONTAINED in the request won before any search — a zone « Orléans » drove « 19 rue de Pathé à Orléans » to the town's middle, and « Porte d'Orléans » with it, for destinations and stops alike. A zone now wins only when the request IS the zone, the small words apart (« à Orléans », « vers la maison »); an address said reaches the search.
- The car's service calls leave a trace in Home Assistant's log: the query heard and the place chosen, so a next hunt takes minutes, not weeks.

## 0.38.12 — Settings the house keeps, a panel that offers everything, a place asked in its own words

- The layers' panel (the 3D buildings, the radars, the traffic) is kept by the house now, in its .storage: a head unit's browser that clears its own memory at each start finds its settings again. The cross of the map's place panel stands at the right, always.
- The « éviter » chips are no longer remembered from one trip to the next: opening the routes' panel offers everything again — the fastest, without motorways, without tolls, without the ZFE. What the driver chose for the trip under way is kept by the recalculations, nothing more.
- « Porte d'Orléans à Paris » asked the search in its own words: the place and its town go as « Porte d'Orléans, Paris » (a comma the search reads; a « à » it may swallow). And when the search understood only the town, the places come first in the question and the town last — « oui » and « la première » can no longer mean the middle of Paris. A place asked in several words that nothing answers is asked back, never taken in silence.

## 0.38.11 — A cross to close, a trip that stays, a place said word for word

- The map's place panel wears a small cross at its top: a tap on the map by mistake no longer traps the screen.
- The routes' panel closed without choosing keeps the trip as it was — only a destination asked for and not yet on the road is dropped.
- The place said wins, whole words and apostrophes apart: « Porte d'Orléans à Paris » goes to the Porte d'Orléans, not to the middle of Paris (« rte » hid inside « porte » and the query was read as a street). A street said with its town goes straight there; when the search understood only the town, the driver chooses — and nothing starts until he has.

## 0.38.10 — The low-emission zones, said and avoided

- The routes now know the ZFE: TomTom marks the low-emission stretches along the way, the choice's panel wears a red « ZFE » badge next to the « € » when a route crosses one (the grey bubbles too), a word warns when the car is about to enter one, and picking such a route says the vignette is required.
- A fourth choice, « Sans ZFE », computes the way that goes round the zones; the « Éviter ZFE » chip keeps them off this trip and the next ones. TomTom does not read the vignette's level — the badge says a zone is crossed, the driver knows what his Crit'Air allows.

## 0.38.9 — The choice again, and stops from the search

- The small map button no longer zooms out (the fingers do that): it brings the choice back — the panel of the routes, the best ways computed anew from where the car is, with the same 12 s before the fastest starts.
- Every row of the search's panel — the favourites, the earlier searches, the results — carries a small amber flag: it puts the place on the way as a stop, when a trip is under way.

## 0.38.8 — Bubbles that live on their grey line

- The alternates' bubbles no longer slide to the screen's edge: they stand on their grey route, and when the zoom takes that route off the screen the bubble goes with it — it comes back when the route comes back. While following, the bubble still sits on the readable part of the grey way, never over the car.
- A tap anywhere on the map asks what to do with the place: « Nouvel itinéraire » to go there, « Ajouter une étape » to put it on the way (when a trip is under way). The place's name comes from the map's own tiles — a station, a shop, a street — else the point stands for itself.

## 0.38.7 — Lights that stay seen

- The lights' band widens from 25 to 40 m: a light's OpenStreetMap node often sits back from the big crossroads it serves, and it was dropped from the map for that. Lights stay drawn all along the band (no direction rule — their tag is often wrong); the cameras keep the strict 25 m band with their direction check. And the map now weighs the eighty nearest points instead of forty, so a dense city keeps its lights on the line.

## 0.38.6 — One base map

- The TomTom Orbis map (« Route ») is the only base map: the layers' panel no longer chooses between it and the theme's CARTO one, and a screen that had picked another falls back on Orbis. The places (stations, parkings, toilets, hospitals, charging stations, rest areas) are no longer fetched from OpenStreetMap — the Orbis map draws its own — so Overpass is asked for the lights and the cameras only, and the old places kept on the screen are dropped. The lights' toggle stays; the radars, the danger zones, the live traffic and the 3D buildings too. A screen set with « traffic: false » (no TomTom key at all) keeps the theme's CARTO map.

## 0.38.5 — The place said, not the town

- A place said with its town (« Porte d'Orléans à Paris ») is no longer swallowed by the town: when the search answers with the town first while the query names a place, the named place wins (its name is the one said). A town asked alone (« va à Paris ») still goes to the town at once, and a numbered address still keeps its street result.
- The alternates' bubbles sit only on the part of the grey route that is its own — from where it leaves the blue route to where it comes back. On the way the two routes share, no bubble: nothing grey to read there. An alternate that never leaves the route shows no bubble at all.

## 0.38.4 — Radars that stay on my road

- The map draws only the cameras and lights of the road driven: the route while navigating, else the road under the car — never the road beside anymore. Three levels decide: on the way (15 m) the point is drawn; a little off it (15 to 25 m) a camera is drawn only when its OpenStreetMap direction really watches the car's way (the opposite carriageway's radar stays hidden), a light is drawn anyway (its direction tag is often wrong); beyond, another road, never drawn. The warnings (the spoken and shown alerts) follow the same rule — a radar is announced only when its camera watches the way.

## 0.38.3 — Alternates that read like Waze

- The alternates' bubbles sit on their grey route, where the driver reads them: away from the car while following (where the other route leaves, never over the car), at the middle of its route when the whole trip is on the screen. And the other choice never disappears: after taking the road without tolls, the one with tolls (or with motorways) stays greyed and comes back by itself when the alternates are rebuilt. A paying route says so with a small amber « € » — in the bubbles and in the choice of routes.

## 0.38.2 — Two base maps, and buildings that stand up

- The layers' panel keeps two base maps only — Igor (CARTO) and « Route » (TomTom Orbis) — and gains a « Bâtiments en 3D » switch: on the Orbis map the buildings stand up, their heights coming with the tiles already fetched (no extra request, but heavier to draw; off by default). A base map chosen before the others existed falls back on Route.

## 0.38.1 — Places that stay on the map

- The GPS card's places (fuel stations, parkings, toilets, hospitals, charging stations, rest areas, traffic lights) and the cameras no longer come and go. Overpass (OpenStreetMap's free service, often busy) is asked with a 20 s timeout — a hanging request used to stop every place from loading until the screen was reloaded —, two squares at once instead of one, the squares the car drives towards first, and a failure waits longer and longer (15 s to 4 min) instead of hammering the service.
- The squares read are kept on the screen for 30 days (IndexedDB), like the roads already were: a usual trip shows its places at once, without network, and a restart of the head unit no longer starts from an empty map.
- Cameras and traffic lights are drawn along the way or the route with a wider corridor (a radar beside the road, a light of the cross street one turns into), and a radar is drawn whatever its OpenStreetMap direction says — the tag is often wrong or absent, and valid cameras were left out. The warnings keep their strict rules; only the icons are generous.
- When Overpass does not answer, the layers' panel says so instead of leaving empty map.
- A spoken address (« 19 rue de Pathé à Orléans ») keeps its street result and never falls on the town alone; a street asked without its town (« va rue de Pathé ») is confirmed first when it exists in several towns. The stop's cross in the trip panel is centred again, the alternates' bubbles stay where the driver reads them (by the car, kept on the screen) and are recalculated at once when the whole trip is opened, and the Orbis « Route » base map loads again (its style name had one wrong character).

## 0.38.0 — A navigator you can read and hear

- **Igor's own voice** in `custom:igor-gps-card`: guidance is spoken by Igor's text-to-speech (made by the server, played on the screen, each sentence kept), with the browser's voice as a fallback. The voice button has three settings — everything (each turn), warnings only (cameras, jams, detours), nothing — kept by Home Assistant for the user, so it survives a restart of the screen. The first touch anywhere opens the sound (a browser rule); `tts_entity:` chooses another voice.
- **Warnings that leave the map in view**: a camera, a danger zone or an incident is a small tile under the limit sign, its distance in large figures; for a camera above the limit the card's frame flashes red, and turns green under it. No more banner across the map.
- **The way left as a bar** on the right when traffic slows ahead: the car at the bottom, the arrival at the top, orange and red where it slows, « bouchon · 6 min »; in a jam, the jam alone and « fin dans 4 min · 1,8 km ».
- **A closed road** is avoided with a word for a few seconds (« Déviation · route fermée », with « Annuler »), no alarm.
- **A choice of routes** after picking a destination by hand (with a TomTom key): the fastest, without motorways, without tolls — time, distance, jams, tolls and ferries — and what to keep off (motorways, tolls, ferries), kept for the next trips. Not touched for 12 seconds, the first one starts.
- From TomTom's route, at no extra request: the **limit of every stretch** of the way (shown at once, before OpenStreetMap), the **lanes to take** before a turn, and a word before a **toll** or a **ferry**. `nives.route` takes `avoid_types` and returns limits, lanes, tolls, tunnels, ferries.
- **Igor knows it is in the car**: a request from one of « The car's screen » users reaches Igor with where the car is and where it goes, and goes to the online model. No keyword: any way of saying « on va au 15 rue du Saucisson », « finalement on va rue du Papillon », « sans autoroute », « recalcule », « on arrive quand ? », « c'est quand le prochain péage ? » is understood, and Igor confirms « OK, on va à … » with the distance and the arrival time. A place asked by voice opens the same choice of routes as by hand (the first one starts by itself). New `nives.car_status`; `nives.car_go` takes `avoid` and `reroute`; Igor's tools `car_navigate` (avoid) and `car_trip_status`.
- **A phone as a second position** (`fallback_entity:`): the card takes, at each moment, the position that is recent and the more precise — the phone's while the head unit looks for its satellites or loses them, the head unit's once it is fresh and good — and says which in a word when it changes.
- **Icons twice as large** on the map, cameras larger still, drawn sharp.
- **The finger moves the map**: every touch holds it and restarts the wait before it follows the car again (`follow_pause`, 15 s); a new button shows the whole route for 20 seconds.
- Incidents are asked from TomTom every 5 minutes while driving (2,500 requests a month on the free plan).

## 0.37.8 — A head unit that keeps up for hours

- A wall follows the house at most every 250 ms (`refresh:`, 0 for every change): a car's sensors change dozens of times a second, and every change redrew every card. A small screen (a car's head unit) fell behind after a while, showing the speed and the position late.
- `custom:igor-gps-card` draws the map 20 times a second while the car moves (`fps:`) instead of at every screen frame, 3 times when it stands still, and not at all when nothing moved; a screen that cannot keep up is drawn less often (down to 6) and more again when it can. The movement is eased by time, so it looks the same at any rate. No label fade, at most 2 device pixels per pixel (`pixel_ratio:`), `buildings: false` for a map without its buildings. The card reads Home Assistant only when its own entities changed; the places are redrawn only when they change and kept lighter (12 km around the car); the trail is updated once a second and loses its oldest points one at a time.
- The limit sign no longer waits for a free service at each road: OpenStreetMap's roads are read by squares — the big roads (motorways, trunks, primaries) 7 km around and far ahead, every road in 800 m squares around the car and ahead of it — each read once, kept for the drive and stored on the screen for 30 days, so a usual trip shows its limits at once and without network. Where the map has no limit for a road, TomTom's is asked (`nives.car_limit`, a key in Igor's options; once per road, at most every 10 s).
- Speed cameras from three sources, merged (a camera known twice within 60 m is one): OpenStreetMap's cameras, OpenStreetMap's « enforcement » relations (many cameras are only mapped that way: speed, average speed, red light), and in France the Ministry of the Interior's own list of about 3,700 automatic cameras (`nives.car_cameras`, read once a week and kept; `cameras_official: false` to leave it out). The warning says the kind: « Radar fixe », « Radar tronçon », « Radar feu rouge » (amber, no speed), « Radar passage à niveau ». TomTom's public API has no cameras; its accidents, roadworks and closed roads are warned about as before.
- The address search goes through Igor (`nives.car_search`): with a TomTom key, TomTom's search (addresses with their numbers, shops, biased to where the car is), with results as you type; without, OpenStreetMap asked within about 60 km of the car first, then anywhere, nearest first (a street of the town you are in no longer comes after one 300 km away; a town asked by its name still comes first). « Emmène-moi à … » uses the same search.
- `custom:igor-carmedia-card`: `active:` takes several entities (any of them on is on), a lost link of less than 3 minutes changes nothing, and a title is hidden only when it is older than the 20 minutes before the car started — a Bluetooth hiccup of the OBD adapter no longer blanks the music until the next track.
- The chat threads no longer lock with the house's key: the key locks Assist, the voice and the screens; the thread panel, behind its Home Assistant login, always answers. Igor's options get « Lock the chat threads with the key too » (off by default) for those who want them locked as before.

## 0.37.7 — The town's limit, not the motorway's

- `custom:igor-gps-card`, the limit sign: off the roads it has read (a street not loaded yet, OpenStreetMap busy), the card no longer keeps showing the last road's limit as if it were this one's — the motorway's 130 carried into a town. The last limit seen is now carried, greyed, only along the same kind of road; a street with no sign in the map shows what such a street is in France, greyed as probable (50 in a residential street, 20 in a living street); otherwise the sign is barred. `speed_limit_entity` (a sensor polled every 15 s, reading any road within 20 m) is used only when it is less than 45 s old and the card knows no road under the car.
- A closed road on the route (from TomTom, the only source of closures) is avoided at once, without asking: « Route fermée · déviation » for 10 seconds and « Route fermée sur votre itinéraire, je vous dévie » spoken (`closure_ask: true` brings the question back).
- « Route déviée · nouvel itinéraire » stays on top for 10 seconds, long enough to be read, before the next instruction takes its place.
- A road named after its number (« A 10 ») shows the shield alone.

## 0.37.6 — The traffic on your route

- `custom:igor-gps-card`, the traffic is the route's own: no more green over the whole map; the route stays blue where it flows, turns orange where it slows and red where it is jammed (TomTom's traffic sections of the route), the arrival time counts the jams (« arrivée 21:05 · dont 6 min de bouchons ») and the route is asked again every 3 minutes while driving, so colours and time follow the traffic. The whole map's traffic stays one touch away in the layers list (« Trafic sur toute la carte », `traffic_map: true`).
- The instruction on top says what to do and how far (« 1,2 km · Prenez la sortie 14 »); the road's name, its numbers and « direction Fleury-les-Aubrais » come only when the turn is near — about 25 seconds ahead: 250 m in town, up to 1.5 km on a motorway.

## 0.37.5 — TomTom finds the places

- The car's services for the head unit's account without making it an administrator: Igor's options get « The car's screen (not administrators) »; the users chosen there may use the live traffic (incidents and the flow tiles), TomTom's routes and the guidance services (`nives.traffic`, `nives.route`, `nives.car_go`, `car_nearby`, `car_stop`); everything else stays for administrators. A screen whose account is refused says so in the layers list instead of « add a TomTom key ».
- With the TomTom key, « où est la station-service la plus proche ? » asks TomTom: along the route, its places (brands, a richer map of France) with the detour TomTom works out itself, up to 15 minutes; not guided, its places around the car. Without a key, or when TomTom does not answer or finds nothing, OpenStreetMap as before. The GPS card's dots, cameras, lights and limits stay on OpenStreetMap (free and unlimited; TomTom's free quota would not last a drive).
- `custom:igor-gps-card`: the third Overpass mirror (maps.mail.ru), whose certificate browsers refuse (« could not be loaded securely »), is replaced by overpass.kumi.systems.

## 0.37.4 — Igor drives the GPS

- **Igor guides the car.** Tell it « emmène-moi à la maison », « mets-moi un trajet pour la gare d'Orléans », « arrête le guidage »: the car's GPS card guides there (home and Home Assistant zones first, then the place nearest the car), and Igor says the distance and the arrival time. Ask « où est la station-service la plus proche ? » (or charging, a rest area, toilets, a hospital, a pharmacy, an ATM, a supermarket, a restaurant…): while guided, Igor looks along the route ahead and says, for the best place, how far along the way it is, whether it is on the route or a detour of a few minutes, and whether it is on the motorway (« aire de … »); then it asks whether to stop there. « Oui » adds it as a stop: the card guides there first (an amber flag), says « vous êtes arrivé à l'étape », then goes on to the destination. Set the car once in Igor's options (its position and the GPS card's destination input_text). New services `nives.car_go`, `nives.car_nearby`, `nives.car_stop` (administrators only), the tools `car_navigate`, `car_find_nearby`, `car_add_stop` for Igor (the local model too); `nives.route` takes stops.
- `custom:igor-history-card`: each line on its own scale (a speed and an engine speed, a turbo and a rail pressure no longer share one), each line's low and high written under the title in its colour, a line from zero only when it goes near zero (a battery's 12 to 14.4 V now fills the chart), thicker lines; a chart of three hours or less is drawn again every 30 seconds. `scale: shared` keeps one scale.
- `custom:igor-gps-card` believes a precise GPS: how far the arrow may be put on a road (or held on the route) now follows the accuracy the GPS gives — twice it plus 5 m, at least 10 to 12 m — instead of a fixed 45 to 50 m. At 5 m of accuracy, a service area 30 m beside the motorway is shown as the service area; at 150 m the car stays on the motorway. A new route comes after 5 s farther than that from it (25 m at least).
- In a tunnel (no fix for more than 4 s) while the car's own speed (`speed_entity`, the OBD) says it drives, the arrow goes on at that speed along the route when guided, else along the road it is on, for 3 minutes at most, with « gps perdu · position estimée » under the limit sign; a vague network position that agrees with the estimate does not pull it back (`dead_reckoning: false` to turn it off).
- `custom:igor-gps-card`: road shields as in France — a small cartouche (red for A and N, yellow for D, green for E), no longer stretched across the arrival bar; « sur la route » moved under the limit sign.
- `custom:igor-gps-card`, places: read square by square (about 3 km) over all the map shows around the car (6 km at most), the nearest first, one square a second, each kept for the drive: fuel stations, rest areas, hospitals, toilets, parkings fill the whole view, beside the road or not. Nothing is cut off any more (a city's hundreds of traffic lights could push the fuel stations out of the answer). Cameras and traffic lights show only on the car's way (ahead on its road, or on its route).
- Overpass, the free service behind it, is often busy: the card now moves on to a mirror when it does not answer.
- The limit sign follows the road at once: the roads ahead are read before the car gets there (a few hundred metres, more the faster), the road under the car is checked twice a second, and the card's own reading now comes before `speed_limit_entity` (a sensor polled every 15 s lagged behind at each change; it only fills in where the road says nothing).
- `custom:igor-carmedia-card`: new `active:` (the car's OBD link, such as `binary_sensor.voiture_en_ligne`): car off, « Pas de musique »; car on, only a title that changed since it started — the head unit's sensors kept the last track of the previous drive.

## 0.37.3 — What is on the road

- `custom:igor-gps-card` shows what is around the car, from OpenStreetMap (nothing to sign up for): traffic lights, fuel stations, rest areas by default; charging points, car parks, toilets and hospitals from the new layers button (kept by each screen; `pois:` sets the first choice). Asked again once the car has gone half the way to the edge, at most every 20 seconds.
- Speed cameras, worldwide, as a setting (`cameras:` or the layers button): **danger zones** (the default — 300 m in town, 2 km on roads, 4 km on motorways, without showing where the camera is, as French law requires), **cameras** (each one on the map and announced at 500 m, 1 km on fast roads, with its limit), or off. Only cameras ahead of the car (or on its route) and watching its way; the warning turns green below the limit and is spoken once.
- The limit sign never leaves: unknown here, a grey sign barred; where the map says nothing for a while, the last limit seen, greyed, for 2 km.
- The road where the car is, with its number in the French colours (A and N red, D yellow, E green), at the bottom; in the arrival bar when guided (`street_names: false` to hide it).
- Guidance reads the signs: « Prenez la sortie 12 », or « Prenez la sortie Porte Dauphine » when the exit has no number, with the roads' numbers and « direction Rouen, Caen » under the instruction, spoken too.
- The zoom goes by stages, as a navigator: closer in town, wider on roads, wider still on motorways; it closes in 20 seconds before a turn (250 m to 1 km) and a little before traffic lights.
- Live traffic, ready for a TomTom key: in Igor's options, a new « TomTom key » field (kept in Home Assistant only, never in a dashboard). With it, the card shows the traffic flow over the roads, closed roads (dashed red), roadworks, accidents and jams, and warns about a closed road 3 km ahead and other incidents 1.5 km ahead. New service `nives.traffic` (administrators only, answers `enabled: false` without a key) and a logged-in tile relay; answers are kept a minute to spare the free quota.
- With the key, guidance takes TomTom's route (`nives.route`), which knows the jams and goes round the closures it knows (OSRM stays the route without a key, or when TomTom does not answer). A closed road still on the route ahead brings up a question — « Route fermée sur votre itinéraire » with **Éviter** / **Ignorer**, said aloud too: Éviter asks for a new route around it.
- The house lock: `allowed_users` now recognises a user by their login, their display name, their id or their person (name or `person.…`), not only the display name; Igor's options get a « Still answered while the key is away » list to pick users from (no name to type); and a refusal says who was refused (« « Autoradio » n'est pas dans les utilisateurs autorisés », or that the request came without a user).

## 0.37.2 — A navigator that knows which way it faces

- `custom:igor-gps-card`: where the car faces is worked out as a navigator does, from the car's own speed (`speed_entity`): stopped, nothing changes; under 9 km/h the car may be manoeuvring or reversing, the arrow keeps facing the same way and may move back; driving, it follows the real movement — a line fitted through the last fixes (least squares, 4 to 15 s), weighed with the GPS's course when fast — and turns round only when the car has really moved the other way (two concordant clues above 15 km/h, three below). A single reversed course, GPS noise in traffic or a wrong start no longer turn the arrow round, and a wrong arrow is no longer stuck (the « never backwards » guard now applies only above 15 km/h). A course of exactly north is no longer ignored.
- `custom:igor-carmedia-card`: the title no longer sticks on an old track. The head unit's session sensor is updated for a play, a pause or the position while keeping an old title, so it always looked « newest »: now the source whose *title* changed last wins (the notification's from its last change, the session's from when it is seen changing).

## 0.37.1 — Intelligent Governance & Operations Relay

- The opening says what IGOR stands for: once the eye is open and the name in, « INTELLIGENT GOVERNANCE & OPERATIONS RELAY » is typed under it, initials in red, with a red cursor; the opening lasts 3.6 seconds (a touch still skips it).

## 0.37.0 — Igor opens its eye

- An opening, after Home Assistant's own logo: the first time an Igor wall shows after the app starts, Igor's eye opens over it — the pillar rises, the red ring draws itself, the pupil lights and beats twice, « IGOR » closes in below — and fades into the dashboard after 3 seconds. Once per session (a page reload does not replay it); a touch skips it; `intro: false` on a wall turns it off. Home Assistant's own start-up logo, in its app and while its interface loads, cannot be replaced.
- The bar's line with `speed: auto` no longer freezes on a page that was left during its pause (Home Assistant keeps a page aside, and its next turn was dropped for good): turns go on as soon as the page is back, on every page.
- `custom:igor-gps-card`: the bottom bar keeps each figure on one line with its unit (« 450 m », « 1 min »), then the arrival time and the place on two lines at most; it no longer breaks apart with large text.
- `custom:igor-car-card`: today's high and low line up.
- New `custom:igor-trips-card`: a car's log readable at a glance — the running or last trip in large figures (km, minutes, L/100, €, eco), the last trips in clean rows (empty ones left out, coloured consumption and eco), the records at the bottom.

## 0.36.9 — Read from the driver's seat

- `igor-wall` takes `text: big` (×1.3), `huge` (×1.45) or a factor: every letter of every Igor card on the wall grows, the GPS card's too, and thin figures get a little bolder; made for a car's head unit read from the driver's seat.
- `custom:igor-car-card` takes `weather:` (and `outside:`, a temperature sensor): outside, as in a car — the weather where the car is, its temperature, today's high and low, and the next four hours with the chance of rain, in the space under the engine and battery figures.

## 0.36.8 — The wall's button hears the room

- The wall's « parler » button (the Igor panel of the bar, `igor-assist-card`) goes through the ear in the room when igor-ear runs (0.4.1 or later): it says « Je vous écoute » and takes the next sentence with the microphone that already hears the room, instead of the satellite's own, which could hear nothing. New service `nives.listen` (any user) fires `igor_ear_listen`; igor-ear says it is there with `sensor.igor_ear`. Without it, the satellite listens as before.

## 0.36.7 — Silence is silence

- Igor no longer acts on what speech-to-text makes up from silence (« Sous-titrage ST' 501 », « Sous-titres réalisés par la communauté d'Amara.org », « Merci d'avoir regardé », « [Musique] », a lone « Merci »…): nothing is answered, said or done. Igor's speech-to-text drops them and never sends a recording without a voice; the conversation agent drops them whatever engine wrote them.

## 0.36.6 — One ambiance at a time

- Scenes: one is « appliquée » at a time, the one set last; it goes when another is set, when « Tout éteindre » is touched, when a mode (`input_boolean.mode_…`, Cinéma) is turned on, or when every light of the card is off. A scene that turns things off (« Tout éteindre »: its name, or the `mdi:power` icon, or `reset: true`) is never shown as applied. `ambiance: true` / `reset: true` on a tile when the guess is wrong.
- Media players always say whether they are on: « éteint », « en veille », or what they play or run. A Cast entity that says « off » while its device is on (a Shield, a speaker) is lit by its device's other entities (an Android TV remote, its other player) or by `power:` on the tile.
- A fan says « arrêté » or its speed, its icon crossed out when off and turning when on; a projector, a speaker, a TV the same (their « off » icons).
- A robot vacuum's tile follows every state of the Dreame and other integrations (sweeping, mopping, washing, charging…): it turns while it cleans, says what it does and its battery, and turns red when stuck; « Base » moves while it goes home.

## 0.36.5 — Room to read

- Lists scroll instead of cutting their last lines (journal, containers, news), with a thin bar in the wall's colours.
- A binary sensor no longer lights a tile in amber as if it were a switch (« Ligne J » on the wall): a sensor stays neutral, and turns red only when it reports a problem (problem, safety, smoke, gas, moisture, battery…).
- On a wide screen, the bar's tabs take at most half its width and scroll if needed, so the running ticker keeps its room with the big bar.
- Every tile is alive, whatever its entity: lit in its kind's colour with a small breathing light in its corner and a word on what it does — a media player as soon as it is on (its source or app, the title it plays, paused), a fan turning at its speed (« oscille »), a shutter's icon going up or down while it moves (its « Ouvrir », « Fermer », « Stop » and a vacuum's « Base » tiles too), a thermostat heating or cooling in its colour, a lock open, a door or a presence sensor, a scene just set (a few seconds), a script running, an alarm panel armed; a thing unavailable fades, dashed, « indisponible ». The same on every `igor-tiles-card`, on every dashboard (the Commandes pages of the phone, the PC and the wall are the tablet's tiles); the corner light on big tiles too.
- An alarm clock tile (`alarm:`) opens the alarm clock in front on a tap — its time, its days, on or off — instead of switching it; while it rings the window also has « Répéter » and « Arrêter ». `igor-alarm-card` opens the same window.
- `custom:igor-bank-card` budgets: every spending category is listed (`categories:` with its spent sensor and its budget `number`), budgets first, then « pas de budget · toucher pour en fixer un »; a tap opens the budget to set it. Totals and what is left per day stay at the top.

## 0.36.4 — The tablet keeps up

- Tiles no longer stay on an old state when a kiosk tablet stops handing the cards Home Assistant's updates (a light switched off stayed lit until the page was reloaded): every tile is redrawn on each update, and the tiles read Home Assistant's live state themselves every 2 seconds.
- The big status bar comes by itself on a tablet: a screen set up with `?igor_tablet`, or the « Igor (tablette) » / « Igor Journal (tablette) » themes (`igor-bar-size: big`). `size: normal` in the bar keeps it small.

## 0.36.3 — A tablet read from across the room

- The wall's bar takes `size: big`: taller, larger letters, bigger eye, clock and buttons, for a small tablet seen from afar.
- Light tiles: off is plainly off (a faint icon, no colour); on, the tile takes the bulb's colour, from its colour or, for a white bulb, its warmth (kelvin), with a soft glow.
- Tiles come alive: a media player is lit as soon as it is on (a projector on its menu, a console on its home screen), in violet, its icon beating while it plays, with what it plays or its source; a fan in cyan, its icon turning at its speed; a mode or switch in amber, gently glowing, « activé »; a light shows its brightness. Off, nothing moves.
- One shape everywhere, sharp: every card, tile, button, panel, label and window of Igor's cards follows one radius, `--igor-radius`, taken from the theme's card radius; the Igor themes set it to 3 px (the Igor Journal theme went from 6 px, dialogs from 8 px). Only dots stay round.

## 0.36.2 — A navigator that keeps to its route

- `custom:igor-gps-card`, guided: the arrow stays on the route as long as it is within what the GPS may be off (45 to 120 m), never on a parallel street, and glides along the route itself; a new route only after 5 seconds really off it. Not guided, a parallel road going the same way takes over only after being clearly nearer for 3 seconds (a turn still switches at once). The zoom follows the speed (farther out on fast roads) and comes closer before a turn (`auto_zoom: false` to keep it still). The bottom bar (distance, time, arrival) takes the whole width.
- `custom:igor-buttons-card`: `form:` asks a few numbers before the action, each prefilled with its last value and saved in its `input_number` (a fuel fill-up: litres and price per litre, with the total).
- `custom:igor-carmedia-card`: the title follows the track: the newest of the session sensor and the title read in the player's notification wins (the session sensor of a head unit can keep an old title).

## 0.36.1 — Notifications as Home Assistant writes them

- `custom:igor-notifications-card` shows Markdown: titles, bold, links (a link to a Home Assistant page opens it), lists and pictures, including a picture written into the text as image data (a robot vacuum's maintenance notice). Built as page elements, never as HTML; a picture only from a web address or as image data. A touch on a notification opens it whole.
- A page left and opened again showed nothing until something changed in the house (the phone's « Commandes » one time out of two): the tiles, news, DNS, map, Wi-Fi, network and talkers cards are drawn again as soon as they are back.
- A button can open another dashboard by its sidebar name: `dashboard: Ma banque` (`igor-buttons-card`, the bank card's `links`), its address looked up, so it no longer lands on the home page when the address is not the one guessed. A bar's `tap:` without a leading « / » is a page of the same dashboard.

## 0.36.0 — Home Assistant's notifications on the dashboards

- `custom:igor-notifications-card`: Home Assistant's notifications waiting (✕ clears one), and the ones it sent (the phone app, `notify.rappels`, Telegram) with their time, channel, links and position, so a notification lost on the way can still be read.
- The integration notes every `notify.*` and Telegram message as it goes out, the newest 200 kept on Home Assistant's disk; `nives.notifications` reads them, administrators only.
- `custom:igor-bank-card`: a bank integration's accounts, month, spending by category with budgets, budgets left, operations by day and one in detail, in Igor's style with nothing else to install. Bar items take `below: 0` to turn red under zero.
- `nives.trip_map`: a tracker's trip drawn on a dark map, written to the media folder for a Telegram photo after a drive (administrators).
- The network map shows the WireGuard peers in a « VPN » block: connected or not, the public address each one connects from, its country and operator, last contact and traffic (privilege `VPN: WireGuard: Status`). The docs now give hass-opnsense `VPN: WireGuard: Configuration`: with « Status » alone its WireGuard sensors stay unavailable.
- `custom:igor-gps-card` guides: an address or a favourite (the flag), or a destination written in an `input_text` from a phone; the route on the map, the next turn and its distance, kilometres, minutes and arrival time left, the turns spoken in French, a new route when the car leaves it, the arrival. A button mutes the voice. Every new button is an Igor button with its icon (the destination panel, the notifications' clear, the keypads' erase), no symbols. The limit sign reads OpenStreetMap itself (the road the car is on, its direction) when the limit sensor has nothing.
- A bar with `tabs: true` keeps its tabs at any width: they scroll sideways when they don't fit (an unfolded phone), the open one in sight, and the clock is never cut.
- The wall's bar shows a bell with the count of notifications waiting, and a red dot when something was sent since the screen last showed the list (administrators); `notifications: notifs` opens that page, `notifications: false` removes it.

## 0.35.2 — A pencil to edit the dashboard

- The wall's bar has a pencil, for administrators only, that puts the dashboard in edit mode: Home Assistant's top bar comes back, with « Terminé » and the raw configuration editor, even on a `kiosk` wall that hides it. `edit: false` in the bar removes it.
- `custom:igor-buttons-card`: a button with `edit: true` does the same, hidden for other accounts.

## 0.35.1 — The alarm on a security page, with its code

- `igor-security-card`: the alarm's state in large (ARMÉE, DÉSARMÉE, INTRUSION), « armer » in one tap, « désarmer » only with the disarm code on a keypad (through `nives.disarm`, five wrong codes and ten minutes), the camera active or private in one tap, and the camera's saved positions (its device's `select` with « preset » in its name, or `presets:`).
- `nives.unlock_screen` refuses the alarm's entities outright: the maintenance code only ever opens a screen, never the alarm.

## 0.35.0 — A maintenance lock for the car, Igor's bar on the phone

- Maintenance lock: a wall with `maintenance: input_boolean.x` makes its device remember that switch; while it is on, every page of Home Assistant on that device lies under a full-screen « MAINTENANCE » lock with a keypad (the car's head unit lent to a garage). It opens with the disarm code (`nives.unlock_screen`, same lockout as the alarm: five wrong codes, ten minutes; each wrong code fires `igor_security` and a notification) or with the switch turned off from another device. The last state is kept on the device, so the lock is up at once after a reload, even before Home Assistant answers. The keyboard reaches the keypad only.

- A wall's bar with `tabs: true` on a phone: the pages' tabs take the bar and scroll sideways (the open one brought into sight), the machines' line and the date give them the room, the clock shows the time alone; the bar stays on top while a stacked wall scrolls. With `kiosk: true`, the phone shows Igor's bar instead of Home Assistant's, as the wall, the PC and the car do.

## 0.34.1 — On the road, like a navigator

- `igor-gps-card`: the arrow is always on a road, moving or stopped (no more car park exception that left it in a building), within 50 m by default, or what the GPS says it may be off by (`gps_accuracy`, up to 150 m). Only roads a car drives on count: no railway, path, footway or cycleway. A road going the car's way, and the road already taken, win over a slightly nearer one, so a noisy fix no longer jumps to a side street.
- A car does not turn back on its road: while it drives, a fix behind the arrow holds it where it is instead of pulling it back, a heading reversed by one doubtful fix is ignored (three in a row, a real U-turn, are believed), the arrow never takes a way that starts by turning back, and the trail does not come back on itself. Stopped, the heading stays as it was.
- When a fix comes late and far, the arrow drives there along the roads instead of gliding across, and the trail follows the roads: between two points it takes the shortest way on the road network drawn on the map (joined across tile cuts and crossings); what cannot be followed on a road starts a new piece of trail rather than a line through the houses.

## 0.34.0 — The car's map on the road

- `igor-gps-card`: obd2mqtt's `voiture-gps-card` brought into Igor (it now comes with the add-on, no file to copy) in Igor's look: cyan arrow and trail, dark speed box. The arrow sits on the nearest road drawn on the map, within `snap` metres (20; 8 when stopped, so a car park stays a car park), and turns with it; between two fixes it goes on along the road for 4 seconds at most instead of 8 straight ahead, so a late or imprecise GPS no longer drives through houses. The trail follows the arrow as shown.

## 0.33.4 — The vacuum's button, the car without Home Assistant's bar

- A robot vacuum's tile no longer calls `vacuum.start_pause`, which Home Assistant removed (« Action vacuum.start_pause introuvable »): it starts the robot, or pauses it while it cleans. Tiles and buttons configured with `vacuum.start_pause` do the same. The tile's icon moves with the robot: turning while it cleans, rocking on its way home, breathing in pause, red when stuck.
- `igor-wall`: `kiosk: true` hides Home Assistant's top bar (its tabs, search and assistant buttons) on that wall's pages whatever the device's theme: the car's head unit no longer shows two rows of tabs.

## 0.33.3 — The alarm on the tablet, Igor's journal in Igor's look

- `igor-tiles-card`: a tile `{alarm: <device_id>}` is an alarm clock (Alarm Clocks integration), as the wall's alarm card finds it: its time always shown under the name, lit while on, « coupé » when off; a tap turns it on or off, and while it rings stops it (the tile blinks amber); a long press opens its time.
- Igor's journal (the full-screen history, from « Historique ») takes Igor's look: near-black, bone white, cyan answers, amber for what went online, red for failures, Igor's eye and name in its bar, days marked with the red square.

## 0.33.2 — The key locks the thread panel too

- While the key is away, Igor's thread panel refuses as Assist does (« Igor est verrouillé : la clé est absente. »): the integration sends the key entity and `allowed_users` to the server (`POST /api/security`, at start and every five minutes), which reads the key before each panel request (a key that cannot be read locks too). People in `allowed_users` are still answered, by their Home Assistant user name or id, from their phone at home or outside. The installed app (API key, no Home Assistant login) is not checked. Give the wall, the tablet and the desk screen an account of their own (DOCS.md, « The house key »).
- The panel shows the server's reason when a request is refused, instead of « HTTP 4xx ».

## 0.33.1 — A bar that scrolls only when it must

- The wall's bar takes `speed: auto`: still while everything fits on the line; longer, it goes round once (about 40 px a second), stops back at its start, waits `pause` seconds (10 by default), then again. Still for those who ask the system for less motion.

## 0.33.0 — Igor in the car

- `igor-car-card`: a car while it drives: the speed in large, the engine speed as a segmented bar that turns amber then red, the coolant and the battery in colour, the trip's distance, consumption and eco score; greyed with « hors ligne » when the car is away.
- `igor-carmedia-card`: the music of an Android head unit (the companion app's media session), title and artist, three large buttons that send `command_media`.
- `igor-buttons-card`: `tap_action` (any Home Assistant action: open an app with `url: app://…`, the voice assistant, a confirmed `perform-action`), `eye: true` (Igor's eye as the icon), `color`, `secondary`, `fill`; a lone big button lies flat as a band.
- `igor-wall`: `above:` and `below:` cards across the whole width; in the bar, `name:` after IGOR and `tabs: true` to keep the tabs on a narrow screen.
- `igor-facts-card`: `remaining: km` (« dans 800 km », « dépassé de 200 km »), `below_warn` and `below_bad`, `zero:` for a value not set yet, `more:` for the entity a tap opens, `size: big`.

## 0.32.3 — Buttons for a finger, the eye on the phone

- The « Igor » theme puts Igor's eye at the left of Home Assistant's top bar (`igor-header-logo`), as on the wall: on a phone or a PC, before the tabs. Not on the tablet theme (no top bar there) nor while editing.
- `igor-buttons-card` takes `size: big`: buttons the size of the giant tiles (a large icon, the name under it), three a row unless `columns` says, so a phone's settings and links are easy to touch.

## 0.32.2 — The network map on a phone, the Wi-Fi rows apart

- Network map on a phone: one toolbar row that scrolls, the map on most of the screen with the detail under it (the card scrolls, a tap brings the detail into sight), two fingers zoom. The internet starts hidden there (the world map shows it); shown, the map is laid out wider and fitted, so blocks keep room for their names. A network's gateway only shows beside its name where it fits.
- Wi-Fi neighbours: wider columns, so « canal 149 » no longer runs under the signal bars; on a phone the name on its own line, the rest under it. Wi-Fi clients: the rates column no longer spills onto the signal; hidden on a phone.
- DOCS.md: the exact OPNsense privilege names for Igor's key, which of them also allow changes, and what the OPNsense integration (CPU, gateways, WireGuard…) needs with « Granular Sync Options » instead of admin.

## 0.32.1 — Threads in Igor's look

- The threads panel (Igor's own page) takes the wall's look: dark, the eye in place of the bow tie, red marks on titles and the open thread. What you say sits in a bubble on the right; Igor's answer is structured text across the whole reading column, without a bubble.

## 0.32.0 — What the firewall lets through, and what it refuses

- The network map reads OPNsense's firewall log: what it refused shows as red dashes (the same way through OPNsense), a « refusé ×N » under each block concerned, and a « refusé par le pare-feu » list (who → whom, service, rule, how many times) in OPNsense's, a network's and a device's detail. A device only ever refused still gets its place. « refusé » in the toolbar shows or hides them. The key needs the « Firewall Log » privilege (DOCS.md); without it, the map says so under « à vérifier ».
- « matrice »: the networks against each other (and OPNsense, the internet): what passes (volume, services) in green, what was refused in red; a tap gives the pair's flows, refusals and the rules concerned.
- The firewall rules, when OPNsense's rules API answers (`firewall/filter/search_rule`, recent versions; « Firewall: Rules » privilege): a network's detail lists the rules that name it (pass in green, block in red, disabled ones faded).
- The world map zooms: the wheel, a drag to move, « − » « + », « Europe » and « monde »; the arcs keep their width at any zoom.
- The floating « ‹ mur » button is gone by default (it covered the screen); a theme that wants it sets `igor-back-button: "1"`.

## 0.31.4 — Igor speaks over the switches

- The tablet's live voice display is now a sheet over the lower half of the screen, the switches dimmed behind; a touch outside closes it, a touch on it keeps it up. Igor's eye says where it is: cyan and pulsing while it listens, amber while it works, bone white while it answers, red when done, grey for « nothing heard ». It shows your words, Igor's steps (local or online, with their times), its answer and what was done; the switch Igor acted on flashes cyan behind.
- One reference: Igor's turn (its number); the satellite only opens the sheet at once and says when Igor has finished speaking. Every step has a limit, so nothing stays on screen: 12 s listening with nothing heard (« Je n'ai rien entendu », 3 s), 20 s for the words, 45 s of thinking (« Igor met du temps… ») then 90 s, and 6 s after the answer was spoken (a thin bar empties). A finished turn never comes back when new words start, and a turn without a satellite (« None ») is followed like any other. The full-screen history is unchanged.
- The network map's « Arbre »: each network's name above its hub and its gateway under it, and every flow goes between the rows, along a bus, never across a name; in « Par VLAN » too, a flow leaves a device through the gap above its row.

## 0.31.3 — Dark fields

- The « Igor » and « Igor (tablette) » themes are now declared dark (`modes: dark`): Home Assistant took its light defaults for what the theme did not set, so forms (an add-on's options, settings) showed white fields. Their text fields, selects, checkboxes and radios now take the theme's colours. Reload the themes (or restart Home Assistant) after updating.

## 0.31.2 — The network map shows, the wall tidied

- The network map stayed blank inside a wall: the card used a property named `hidden` for the networks switched off, which is also every HTML element's own `hidden`, so the whole card was hidden. Renamed.
- The world map: a chosen country's arc no longer fills into a yellow crescent; it is outlined in amber.
- Igor's card (`igor-assist-card`) shows Igor's eye instead of the blue lens: red at rest, cyan and pulsing while it listens, amber while it thinks, grey when switched off.
- Giant tiles take `states: true` to show the state under the name (a wall's « commandes » page of aligned switches).
- `igor-talkers-card` `by: vlan`: the traffic per network (out, in, devices) instead of per device.
- `igor-dns-card` `blocked: true` starts on the blocked queries (« what AdGuard blocks »).

## 0.31.1 — A tablet of switches

- `igor-tiles-card` `size: giant`: wall switches for a tablet made of buttons. A big icon in the middle, the name small under it, no state text; the tiles fill the card's height (`columns:` sets how many across). `labels: false` leaves the names out.
- A tile can call a service on its entity instead of switching it: `service: cover.open_cover` (with `data`), lit while the entity is in the state given by `lit:` (`lit: open`). One cover or vacuum becomes several buttons (open, stop, close; clean, dock).

## 0.31.0 — The network, to look after it

- `igor-netmap-card` redone for maintenance. OPNsense on top; each network (VLAN) is a block with its gateway and device count, linked to OPNsense by a bus; the internet's operators on a trunk at the right. Flows go from a device along its block's edge, up the bus, through OPNsense and down to the other side, their width by traffic, with moving dots.
  - Toolbar: layouts **Par VLAN**, **Arbre** (OPNsense, its networks, their devices, read left to right) and **Libre**; zoom − / + / ajuster (and the wheel); one chip per network to show or hide it; internet and traffic on or off; a search that highlights and centres a device (Enter); « réinitialiser ».
  - A device, or a whole block by its header, moves with the finger or the mouse; the layout then becomes « Libre » and is remembered on that screen (`key:` to share it between pages). A drag on the background pans.
  - Side panel: OPNsense (the default) gives each network's traffic to the others, the traffic between networks with their services, and what to check (DHCP leases not readable, devices without a name); a network gives its gateway, devices by traffic and flows out; a device its addresses, network, Wi-Fi and connections; the internet its operators.
  - `nives.net_map` now lists the networks and the router's address on each (`vlans`), WAN left out.
- New `igor-talkers-card`: the busiest devices through the router, coloured by network, with a « schéma › » link (`more`).
- New `igor-wifi-scan-card` and admin-only service `nives.wifi_scan`: the Wi-Fi networks around, heard by each OpenWrt radio when « scanner » is pressed (a radio may pause a second or two): the channels in use per band, then each network's name, BSSID, band and channel, signal and security (open ones in red); the access points' own networks are left out. The rpcd ACL needs `scan` added to `iwinfo` (DOCS.md).
- `igor-map-card`: `big: true` for the middle of a page: the map takes the height, the top countries and the chosen country's detail float over it.
- `igor-dns-card` and `igor-wifi-card`: `more: /a-page` adds « tout le journal › » / « voisins › »; `rows` can go down to 5.
- The theme's swipe goes through the tabs only (a subview, reached by a button, is left out) and never starts on the network map, where a finger moves devices.
- The wall's status bar starts with Igor's eye and name, then the dashboard's pages as tabs, the one shown underlined in red (subviews and hidden views left out; `tabs: false` to remove them). A wall may have a bar without machines (`bar: {}`), for a tablet. Headings get a small red mark.

## 0.30.2 — Names everywhere, the map downloads

- The world map's IP databases failed to download (« Compressed file ended before the end-of-stream marker »): the file was cut at the first chunk received. Downloads (and the news feeds) now read the whole body. The map retries by itself within six hours, or at once after a restart.
- One inventory of the network for every card: OPNsense's DHCP leases and ARP table (read a minute at a time), Home Assistant's device trackers, and a new `names:` in the `nives:` block, by MAC or IP (`names: { "AA:BB:CC:DD:EE:FF": Téléviseur, 10.45.10.100: vm-docker }`), which wins over everything. The DNS card and the world map show those names instead of addresses, the Wi-Fi card instead of MACs.
- The network map says what it could not read (`notes`), e.g. DHCP leases refused by the key's privileges. More DHCP and ARP endpoints are tried (ISC `searchLease`, Dnsmasq, `getArp`).

## 0.30.1 — OpenWrt over plain http

- The Wi-Fi card no longer follows an access point's redirect from http to https (LuCI's `redirect_https`), which failed on port 443 when the access point has no certificate; it now says so: set `uhttpd.main.redirect_https` to `0` on the access point, or give the https address.

## 0.30.0 — The network map

- New `igor-netmap-card`: who talks to whom through the router, live. OPNsense in the middle, the house's devices around it coloured by network (VLAN), the internet's operators outside (Google, Cloudflare…, from the world map's IP databases; else one « internet »). A link's width follows its traffic and dots run along it from the side that opened the connection (`animate: false` keeps it still). A tap on a device shows its address, MAC, network, Wi-Fi network and signal, maker and connections with their services (https, dns, mqtt, smb…) and volume; without a choice, the biggest exchanges.
- New admin-only service `nives.net_map`: reads OPNsense's firewall states, ARP table and DHCP leases (Kea, ISC or Dnsmasq, whichever answers) with a key of its own under `opnsense:` in the `nives:` block. A state seen on both sides of the router (NAT, also behind an ISP box) counts once; the smaller operators fold into « internet ». Names come from DHCP, ARP, Home Assistant's device trackers and the OpenWrt access points. DOCS.md shows how to create the read-only key.
- Only what crosses the router is seen: between networks and to the internet.

## 0.29.0 — Who is on the Wi-Fi

- New `igor-wifi-card`: per Wi-Fi network of your OpenWrt access points, its band, channel and devices, each with its signal (four bars, green to red), link rates down and up and how long it has been connected. `names:` names devices by MAC, `ssids:` keeps only some networks; several access points are shown one under the other.
- New admin-only service `nives.wifi_clients`: reads each access point through ubus (`iwinfo` devices, info and assoclist, `luci-rpc` getHostHints) with a read-only rpcd login, re-logging when the session expires; client interfaces (a repeater's uplink) are left out. Names come from the access point, else from Home Assistant's device trackers by MAC.
- Access points go in the `nives:` block of `configuration.yaml` under `openwrt:` (`url`, `username`, `password`, optional `name` and `verify_ssl`). DOCS.md shows how to create the read-only login on OpenWrt.

## 0.28.0 — The world map

- New `igor-map-card`: where the house's connections go over the last `minutes` (15 by default). Each DNS answer is placed by country and named by its operator (Google, Amazon, Cloudflare…); an arc from home to each country, its width by the number of answers, flowing dashes (`animate: false` to keep it still). The list ranks the countries; a tap on a country or its line shows its devices, operators and domains, and without a choice the blocked queries per device.
- New admin-only service `nives.dns_map` (reads AdGuard Home's log like `nives.dns_log`, up to 3,000 lines). Addresses are located on the Home Assistant host with DB-IP's free « lite » databases (country and operator, about 18 MB, CC BY 4.0), downloaded into `.storage/nives_geo` on first use and refreshed monthly; nothing is sent anywhere to be located. The `maxminddb` reader is installed on first use too. The world outline comes from Natural Earth (public domain).
- Big networks answer from servers near the house: much stays in France even for a foreign service; the operator says who it is.

## 0.27.0 — DNS queries, live

- New `igor-dns-card`: AdGuard Home's DNS queries as they come, read every two seconds (`interval`) through Home Assistant's AdGuard integration (`nives.dns_log`, nothing more to configure). Each line: time, device, domain, response time or « cache »; blocked queries struck through in red with the reason and the rule, rewrites in cyan. A « bloquées » filter, a pause, a search, the chattiest devices as chips (a tap filters on one) and the last minute's rate and share blocked. Device names come from AdGuard, else from Home Assistant's device trackers (their `ip` attribute), else from the card's `names: { 192.168.1.20: nas }`; `hide: [in-addr.arpa]` leaves out noisy domains.
- `nives.dns_log` is for administrators only (the log is the house's browsing history) and keeps nothing. Restart Home Assistant after updating.

## 0.26.0 — Music on the wall

- New `igor-music-card`: what plays (cover, title, artist, progress), previous / play-pause / next, shuffle, volume, the choice of speaker (`players`), one-tap `favorites`, and with Music Assistant what comes next (`music_assistant.get_queue`) and a search whose results play on a tap (`music_assistant.search`, `music_assistant.play_media`). Works with any media player; the Music Assistant parts stay quiet without it.

## 0.25.0 — Igor's own look

- `igor-facts-card`: a row may count instead of showing one state, `{ name, count: [ids] }` → « 2 / 5 » lit (for a wall's « état » card without switches).
- Igor stands for **Intelligent Governance & Operations Relay**.
- New themes « Igor » and « Igor (tablette) »: near-black, bone white, cyan for data, amber for what is lit, the signal red for the selected page and errors; square corners, thin lines, no shadow; titles in Chakra Petch where the device has it, a monospace face elsewhere. « Igor Journal » stays.
- New logo, the eye: a monolith pierced by a red eye (integration brand, light and dark, and the add-on's icon and logo).
- While the key is away, `allowed_users` in the `nives:` block (names or ids) are still answered: the owner from a phone, never the wall, the tablet or a voice satellite (they carry no user).

## 0.24.1 — The locks in configuration.yaml

- The key, the alarm, the alarm in progress and the disarm code can also be set in `configuration.yaml` (Igor's options win when both are set):
  ```yaml
  nives:
    key_entity: binary_sensor.usb_key
    alarm_entity: input_boolean.alarm
    alarm_active_entity: binary_sensor.alarm_triggered
    disarm_code: !secret igor_disarm_code
  ```
  The code (4 to 12 digits) is hashed at start-up and never kept in memory as such.

## 0.24.0 — The house's locks

- Igor's options (Settings → Devices & services → Igor → Configure): the **key** (a binary sensor, e.g. a USB key's presence), the **alarm** (input_boolean, switch or alarm panel), the **alarm in progress** sensor and a **disarm code**. The code is never stored: only a salted PBKDF2 hash.
- While the key is away (off, unknown or unavailable), Igor refuses every request, spoken or typed, and fires an `igor_security` event.
- `nives.disarm` (code): turns the alarm off; five wrong codes in ten minutes refuse every try for ten minutes; each wrong code fires `igor_security` and a notification.
- Desk screen (igor-ear 0.4.0, `[screen] key_entity`, `alarm_entity`, `camera`): a guard window of its own, above the dashboard and not part of it, while the key is away (« VERROUILLÉ ») or the alarm goes off (« INTRUSION », red): the camera and a keypad that sends the code to `nives.disarm`. The kiosk's exit shortcut is off while it is up; if the window cannot show, swaylock locks the session. Rerun `ear/screen/install-vm.sh` (it installs swaylock).
- Wall tablet: two fixed pages, `/nives_static/verrou.html` and `/nives_static/alerte.html` (red, nothing to touch), for Home Assistant to load through the Fully Kiosk integration.

## 0.23.15 — The tablet shows the whole exchange

- A tablet tied to one satellite (`?igor_tablet=assist_satellite.…`) ignored every turn whose satellite is unknown (the voice sensor says `None`): it showed the name heard, then nothing. Such turns now show. And a quick local turn that goes from « heard » to « done » between two looks is shown whatever step the display last saw.

## 0.23.14 — No empty « transcription »

- With two Igor entries in Home Assistant (an old one left behind), the tablet followed the old entry's voice sensor: « heard » reached it, the turn itself only the working one, so the display stayed on « transcription ». The tablet and the wall cards now follow the voice sensor that moved last.
- When the name is heard and nothing reaches Igor within 15 s (30 s while it waits for an answer), the display says « rien reçu · sans suite » and leaves, instead of holding an empty « transcription » for two minutes.

## 0.23.13 — The tablet's live display, tidy

- The live display when the name is heard was broken by 0.23.8: the ear's line spread over the screen's width, everything sat at the bottom, and the bar and chips were not aligned with the words. It is now centred, the ear's line reads « oreille · nom entendu », a blinking cursor holds the place of your words while they are transcribed, and the time bar and chips line up under them.

## 0.23.12 — Dépêches that stay

- Dépêches: the feed is fetched twice before giving up (a site sometimes answers a busy page once), with a browser-like request; a failure shows the last good list instead of « Flux indisponible »; with nothing yet, the card tries again every 30 s instead of waiting ten minutes.

## 0.23.11 — The tablet's page repairs itself, surely

- The repair of a page drawn before the cards' script arrived looks deeper into the page, also notices a wall page with no wall drawn at all (whatever Home Assistant shows instead), and reloads after 3.5 s (at most every 30 s) instead of 7 s.

## 0.23.10 — Swipe between tabs

- Theme « Igor Journal »: a finger swipe left or right goes to a dashboard's next or previous tab (not on a slider, a map or a text field, nor while editing).

## 0.23.9 — The tablet's page repairs itself

- Theme « Igor Journal » (phone, PC, tablet): no « ☰ » button in the dashboards' top bar and no docked sidebar; the view tabs stay, and a wall's « Menu » button still opens the sidebar. Back with `?menu` in the address or while editing.
- A dashboard drawn before the cards' script arrived (a slow tablet: the whole page « Erreur de configuration ») repairs itself: its error cards are rebuilt once the script is here, and the page reloads if one remains (at most once a minute).

## 0.23.8 — A cleaner journal, whole names on the tiles

- Igor's journal (the tablet's history, its live display when the name is heard, and the walls' journal card): one row per exchange with the time, the words (two lines, a tap for all), Igor's answer under a rule, what was done as chips named as in the house (« Salon · éteint », not the entity id; a scene's timestamp reads « activée »), failures in red, the route (local, en ligne, échec) and the total time; the steps as one coloured time bar with a short legend, the full calls on a tap. The history opens on the day's four figures and filters (tout, actions, réponses, échecs), newest first.
- `igor-tiles-card`: a long name goes on two lines instead of being cut (« Projecteur »).

## 0.23.7 — A key wakes the desk screen

- Desk screen (igor-ear 0.3.4): asleep, a key or the mouse wakes it (swayidle in the kiosk session), and `sensor.igor_screen` follows the output's real state, however it was switched. After a minute without a key or the mouse, its `idle` attribute turns true, so an automation can put it back to sleep. Rerun `ear/screen/install-vm.sh` on Igor's machine (it installs swayidle).
- Igor's ear waits up to 90 s for whisper-server at start (it loads its model on the graphics card after the ear starts at boot) instead of staying on the CPU until the next restart; its service starts after whisper-server. Reinstall with `ear/install.sh` or copy `igor-ear.service` again.
- The walls' journal was empty with an old Igor entry left in Home Assistant (an add-on that is gone): `nives.journal` stopped at that entry's error. It now tries every entry until one answers.
- Wall bar: `tap: /a-page` opens that page (the homelab) on a tap instead of the machines' detail.
- `igor-tiles-card`: a last row short of tiles no longer leaves a hole; its last tile widens to the end.
- `igor-tiles-card`: a lit light's tile (border, icon and background) takes the light's colour; `invert`, `icon_off` and `text` for a tile lit while its entity is off (a camera's privacy switch: grey and crossed out while private).
- Tablet overlay: the steps' column is wider, so « destinataire » no longer runs into its detail.

## 0.23.6 — The keyboard switch, headlines, the wall's panels

- Wall bar: « igor » (top left) opens Igor's panel (the satellite, listening on or off, the graphics card, today's exchanges, the last conversations, buttons to open them, talk or stop listening); the clock (top right) opens a time panel (sunrise and sunset, week, chosen entities, a timer's 5/10/20/60 min buttons, the screen's sleep). Both under `bar: panels:`. The machines' detail now closes with its « fermer » only, no longer on any tap.
- `igor-assist-card`: a second press while Igor listens, thinks or answers cancels the conversation (the satellite's « satellite enabled » switch off for a moment, or `cancel_switch`).
- `igor-buttons-card`: `journal: true` opens Igor's conversations over the page, on any device.
- With the tablet theme, every other page (energy, history, lists, Igor's panel, another dashboard) shows a « ‹ mur » button in the bottom left corner that goes back to the wall.
- New `igor-facts-card`: a few states, one line each, coloured by `ok`, `warn`, `bad`; a row whose entity is missing is left out.
- Desk screen (igor-ear 0.3.3): a USB sound card counted as a keyboard (it declares its volume keys), so the keyboard never seemed to leave and the USB switch did not move the screen. Only a device with letter keys and a space bar counts now, on Igor's machine and on the PC (`igor-screen-pc`). The screen moves only after 3 seconds without the keyboard: a long USB link that drops it for a moment does not flip the screen. Pull the sources on both.
- With the tablet theme, Home Assistant's top bar is hidden only on pages that show an `igor-wall`: another dashboard opened from a wall button (one with several tabs) keeps its tabs.
- New `igor-news-card`: the newest headlines of an RSS or Atom feed (`url`), read by Home Assistant (`nives.news`, kept ten minutes) and refreshed every ten minutes; a tap opens the article on a PC. With `url: https://www.mediapart.fr/journal/fil-dactualites` it shows the AFP's dispatches as Mediapart publishes them (that page has no feed). Restart Home Assistant after updating.

## 0.23.5 — New cards reach every screen

- The cards' script kept the same address since 0.23.0, so browsers and the companion app could keep running an old copy: cards added since (`igor-tiles-card`, `igor-control-card`, `igor-clock-card`, `igor-alerts-card`…) showed « Custom element doesn't exist ». Each frontend script's address now carries a digest of its content, so any change is loaded fresh. Restart Home Assistant after updating.

## 0.23.4 — Fullscreen again, times as times

- The kiosk's Chromium is fullscreen again (its own bar showed): it leaves fullscreen only while a settings window is open, and igor-screen (igor-ear 0.3.2) puts it back once none is left, however it was closed.
- Wall cards: a time given as « 2026-11-01 18:31:50+01:00 » shows as « 18:31 »; small tiles no longer let their state run over the name; big tiles with smaller icons, beside the name; the weather card asks for the forecasts by the service when the subscription brings none.

## 0.23.3 — The desk screen stops reloading

- The kiosk page reloaded every few seconds: `kiosk.sh` outlived its session (logind keeps a closed session's processes), so each restart of greetd added one more; a second Chromium on the same profile hands its address to the one on screen, which reloads the page. `kiosk.sh` now runs once (a lock) and stops with its sway session. Rerun `ear/screen/install-vm.sh` on Igor's machine.

## 0.23.2 — A tablet and a phone

- Cards for a simple tablet page and a phone admin dashboard: `igor-tiles-card` (large buttons: scenes, lights, media…), `igor-control-card` (a device and its buttons), `igor-clock-card`, `igor-alerts-card` (what is wrong, first, with a summary); `igor-weather-card` without its clock (`clock: false`), `igor-assist-card` with a microphone button (`size: big`). The Proxmox and Docker cards fold into one column on a phone.
- Desk screen: the kiosk starts without the page's stored service worker, which could keep Home Assistant's old frontend after an update and reload the page endlessly. Rerun `ear/screen/install-vm.sh` on Igor's machine.

## 0.23.1 — The homelab page

- New wall cards for a second page of the desk screen: `igor-proxmox-card` (the node, each VM and container, storages, ZFS pools and disks, found from the Proxmox VE integration's devices), `igor-docker-manage-card` (Portainer's totals, clean-up, and each container's buttons, found by device so a button never acts on another container; recreate, stop and clean-up need a second press) and `igor-history-card` (sensors over the last hours).
- The status bar's detail can link to other pages (`links`); a wall with `home: false` is not the one the screen comes back to.
- Desk screen (`ear/screen/install-vm.sh`): greetd's fallback session is the kiosk too, so restarting greetd brings the dashboard back; before, it fell to a login prompt that looped into a black screen. The kiosk's Chromium now runs at low priority, capped near one core and 1.2 GB, drawn by the graphics card with at most two page processes, so Igor, Whisper and the sound keep the machine. Rerun the script on Igor's machine.

## 0.23.0 — The wall, reworked for the desk screen

- The journal was empty on the wall: voice exchanges are kept under the speaker's Home Assistant user, and the integration read its own. The server's `GET /api/journal` now returns the whole house's, which `nives.journal` reads (integration 0.1.20).
- New wall cards: `igor-weather-card` (now, hour by hour, days as temperature bars; the forecast stands in when the current state is unavailable), `igor-assist-card` (Igor's state, tap to talk, hold or pill to switch it), `igor-buttons-card` (a row of small buttons: a service, a page such as the settings, or the sidebar; with the tablet theme the screen comes back to the wall after 5 minutes untouched elsewhere), `igor-alarm-card` (an Alarm Clocks alarm on one line, its full card on tap) and `igor-mini-card` (a sensor and its 24 hours on one line).
- The network card shows the router's gateways and its busiest interfaces (`gateways: auto`, `interfaces: auto`); the Docker card leaves out removed containers and no longer overlaps its columns; the energy card keeps a small chart unless it is the one that grows; the status bar's detail is a table of the machines with the router and disks listed beside it (`side: true`).
- `nives.screen`: the desk screen's orders as a service any user can call (a dashboard button), where firing the `igor_screen` event needs an administrator.
- Igor Journal theme: Mushroom cards more compact (icons, text, spacing).

## 0.22.2 — The VM's settings from the dashboard

- igor-ear 0.3.1 (`ear/`): the desk screen's kiosk session now starts EasyEffects and Bluetooth's agent itself (what an XFCE session did), and `install-vm.sh` switches off the login manager in place (LightDM…) before enabling greetd. Home Assistant's `igor_screen` event takes `app` (`sound`, `equalizer`, `bluetooth`) to open pavucontrol, EasyEffects or Blueman over the dashboard, and `close`.

## 0.22.1 — Igor's desk screen

- igor-ear 0.3.0 (`ear/`, update it on its machine): Igor's machine can show the wall dashboard on its graphics card's output, on a monitor shared with your PC (`ear/screen/`). `install-vm.sh` sets up a kiosk session at boot (sway, Chromium full screen on the dashboard, no password with Home Assistant's trusted networks) and `run.sh screen`: the machine that loses the USB keyboard sends the monitor to the other input (DDC/CI), and Home Assistant's `igor_screen` event (`pc`, `dashboard`, `off`, `on`, `toggle`) switches it or puts it to sleep; its state is `sensor.igor_screen`. `install-pc.sh` gives the PC (Fedora Silverblue/secureblue or any GNOME) its keyboard watch and an **Igor** icon in the dock.
- Wall cards (integration 0.1.19): `?igor_theme=<theme>` in the address picks the theme for that device (a kiosk without a keyboard), and with the tablet theme Home Assistant's sidebar is hidden too.

## 0.22.0 — The wall dashboard

- Wall dashboard cards (integration 0.1.18): `custom:igor-wall` fills a tablet's screen exactly, columns of cards down to the bottom (`grow: true` for the card that takes the height left), under a one-line status bar that scrolls slowly through the machines (Proxmox host and VMs, Docker, router…, each figure amber or red past its threshold; a touch opens the detail of all). With it, cards in the theme's style: `igor-journal-card` (Igor's last exchanges and today's figures), `igor-docker-card` (Portainer's containers), `igor-net-card` (a router's traffic over the last hour), `igor-energy-card` (power hour by hour today) and `igor-camera-card` (a picture refreshed every few seconds). Written for old tablets: one animation, no timer under a second, history read once a minute.
- The floating **journal** button is gone: the journal card's « historique » opens the history, on any device.
- New theme **Igor Journal (tablette)**: the same without Home Assistant's top bar, for the tablet only; it comes back while editing (`?edit=1`) or with `?barre` in the address.
- igor-ear 0.2.5 (`ear/`, update it on its machine): sends its AMD graphics card's load, temperature and video memory to Home Assistant every 30 s (`sensor.igor_ear_gpu_*`, `[machine]` in its settings).

## 0.21.10 — Your cards in Igor's colours

- Igor Journal theme: the named colours cards use (Mushroom's `green`, `amber`, `blue`, `red`, `pink`, `yellow`…, tile cards too) now take Igor's palette in both modes, so an existing dashboard follows the theme without being edited.
- Wall tablet: a dashboard card can open the journal's history with the action `{action: fire-dom-event, igor_journal: true}` (integration 0.1.17). Restart Home Assistant once after updating.

## 0.21.9 — The Igor Journal theme, and the journal's history

- A Home Assistant theme in the style of the wall tablet's journal: dark grey, thin lines, small corners, a monospace face everywhere (the device's own, nothing downloaded), green for what is on, amber for warnings, Igor's blue as the accent, and a light version (Auto follows the device). The add-on installs it in `/config/themes/igor-journal.yaml` and reloads Home Assistant's themes; `configuration.yaml` needs `frontend: themes: !include_dir_merge_named themes` once (the add-on's log says when it is missing). Then Profile → Theme → Igor Journal.
- Wall tablet: a small **journal** button in a corner opens the history, Igor's last 100 spoken exchanges by day, each with your words, its steps (local or online, with their times), what was done and the answer. A new request takes the screen back. The server keeps the newest 1,000 exchanges in `voice-journal.jsonl` next to its database (GET `/api/journal/<user>`), and the integration (0.1.16) hands them to the tablet through a new `nives.journal` service. Restart Home Assistant once after updating.

## 0.21.8 — The tablet's journal

- Wall tablet: while Igor works it shows a plain terminal journal instead of the eye: your words, each step of the local model (the local model's time, each Home Assistant call with its entity, then "rien envoyé" or the online model and its time), each marked local or online, what was done, and Igor's answer as it is written. One solid background, no blur, no glow, nothing animated but a cursor: light enough for an old tablet. The tablet's microphone is no longer used.
- The server returns this trace with every local turn, and the integration (0.1.15) keeps it on the voice sensor (`trace` attribute, not recorded). Restart Home Assistant once after updating.

## 0.21.7 — A silent order is remembered as done

- An order the local model carried out in silence ("active la scène tamisée") is now kept in the conversation as done ("Scène tamisée activée."), though never said. Before, only the request was kept, unanswered: at the next spoken answer Mistral read it in the last exchanges and announced that the scene could not be activated. Mistral is also told to answer only the last message, never to come back to an earlier request.
- igor-ear 0.2.4 (`ear/`, update it on its machine): with `[media] when_media = "closed"` the ear reopens about 0.4 s after the sound stops (`sound_hold`, 0.3 s), and `[media] watch_source` reads the television where it comes in (the sound card's input), so only its signal counts.

## 0.21.6 — The eye, all the way through

- Wall tablet: Igor's eye replaces the bow tie in every phase (the bow tie stays, etched in the iris). Each phase has its own look: the iris opens at the name and breathes while Igor listens; it draws in to a bright point with one racing arc while the words are transcribed; it narrows and pulses, circled by two counter-turning arcs, while Igor thinks; it opens wide and pulses as it answers; it settles half open when done; it dims and flickers on an error.
- The iris follows the voice in the room while Igor listens to you and while it speaks, from the tablet's own microphone: a loudness measured in the browser, never recorded or sent, used only while the display shows (the microphone is let go a minute after). The tablet asks for microphone permission the first time; some browsers also need one touch on the screen. `?igor_tablet_mic=0` turns it off; without it the iris keeps its own animations. Integration 0.1.14.

## 0.21.5 — Igor's eye

- Wall tablet: while Igor listens (its name heard, or waiting for your answer), the bow tie gives way to Igor's eye, a black glass lens in a steel ring whose blue iris opens at its name, then breathes; the bow tie is etched in its centre. Thinking and answering keep the bow tie. Home Assistant loads the new display after the restart it asks for (integration 0.1.13).
- igor-ear 0.2.2 (`ear/`, update it on its machine): Igor no longer answers the end of its own words, heard when the ear reopened in a pause of its voice; the ear waits for 0.8 s of quiet, not 0.3 s, before reopening. A stricter ear while a television sounds is available as `[media] when_media = "strict"` (the name must be heard by Whisper; the listening windows take only an order, a question or a short answer); `"name"` keeps the behaviour it had.

## 0.21.4 — Faster spoken answers, a faster ear

- New option `voice_reply_model`: with the local model, the online model that words what Igor says aloud (answers, readings, confirmations). A smaller one (`mistral-medium-latest`, `mistral-small-latest`) answers sooner; the chat panel and everything else keep the main model. Empty = the main model, as before.
- igor-ear 0.2.0 (`ear/`, update it on its machine):
  - `[stt] server`: the name is heard by whisper.cpp's `whisper-server` on the machine's GPU, any GPU, AMD included, instead of faster-whisper on the CPU (it only knows NVIDIA cards).
  - Igor's answer is said a sentence at a time while it is still being written, instead of once whole.
  - The journal says how long Igor took to answer and when its first sentence went out; a silent order is no longer called "not for Igor"; `run.sh report` works again. The README advises Home Assistant's local address: a public name made each sentence leave the house, and cost one install 5 seconds a sentence.

## 0.21.3 — Silent orders stay silent

- An order the local model carries out without a word ("allume le salon") no longer makes Home Assistant say "I received your request but got no response.": the server marks the empty reply `silent`, and the integration (0.1.12) says nothing, as for a sentence not said to Igor. Restart Home Assistant once after updating so it loads the new integration.
- Training (`ear/tools/llm-train`): `train.sh` hands the model, `eval.json` and `train.log` straight to the VM (`runpodctl send`, step 7) and stops the pod only once they are received; a pod restarted without a GPU can come back empty. The card is checked with a real computation, and a broken rented machine (Error 802 on SXM cards, a PyTorch too old for Blackwell) is named as such.

## 0.21.2 — Scripts that answer, Shield, account numbers

- A script that returns something (Tasker scripts acknowledge every action) no longer makes the local model read its answer again once it has written its line: "mode avion" is one pass. The two-step calendar, written without a line on its first pass, still reads the converted dates.
- `local_llm_prompt.fr.txt`: the Shield scripts (launch an app, press a key), and the calendar script's `recipent` field as the script spells it.
- A name carrying a long number (an account number, a serial) counts as technical: it never appears in everyday examples.
- Phrasebook: a script with fields and no entity (`script.shield_lancer_app {"app": "netflix"}`) is read correctly.
- Phrasebook: your phrases win. A generated request with the same words as one of yours ("éteins tout") is dropped, so the model learns only your answer (`scene.eteindre`).

## 0.21.1 — The phone, the silent way

- Calls and texts with the silent local model: it finds the contact and hands over (`>demande`); Mistral reads the name, the number and, for a text, the proposed message back ("Jean Martin, sur son mobile au 06…, je l'appelle ?"); on "oui" the local model runs `script.appeler` or `script.envoyer_sms` with the confirmed number and text. "Non" leaves it there.
- The training set teaches these flows, the timer (`script.minuteur`, seconds, announced), the phone modes (plane, do not disturb, vibrate, ring, media) and the notifications, whenever the house has those scripts (made-up contacts).
- A ready `local_llm_prompt` for these scripts, technical and on one line: `ear/tools/llm-train/local_llm_prompt.fr.txt`.

## 0.21.0 — Your own words in the training set: aliases and a phrasebook

- The aliases you give a device for Assist (Settings → Voice assistants → Expose → the entity → Aliases) are now its preferred names in the training set: "aspirateur", "robot" on the Dreamebot, and the model learns to say it your way.
- Phrasebook: write your own phrases in `igor-phrases.txt` in Home Assistant's config folder, one per line, `phrase => action` (`passe l'aspirateur => vacuum.start vacuum.dreamebot`, `il fait combien dehors => get_state sensor.temperature_exterieure`, `qui a gagné le match => web`). Each one is trained three ways; a sixth is held out for the bench. Lines that cannot be read are listed in `phrases-erreurs.txt` in the zip.
- The zip lists the devices the training set knows in `appareils.txt` (id, name, room, aliases), to write the phrasebook from.
- The zip also holds `maison.json`, everything the training set is built from (devices, rooms, aliases, light capabilities, your `local_llm_prompt` rules, the scripts section), so it can be built elsewhere: `npx tsx src/train/build-from-house.ts maison.json [igor-phrases.txt] [out.zip]`.

## 0.20.1 — "Lance l'aspirateur", not "allume le Dreamebot"

- Training set: a device the house has only one of gets its everyday name too ("l'aspirateur", "le robot", "le chauffage", "la serrure", "la tondeuse", "le chauffe-eau"), and the vacuum starts, docks and stops in those words.
- A name Home Assistant built by repeating the device's ("Dreamebot L10 Prime Dreamebot L10 Prime") is said once.
- A name no one says whole (over 45 characters, or with brackets or a colon: "Météo-France forecast for city Paris (75)…", "Disk pve: Samsung SSD…") counts as technical: read when asked by its full name, never in the everyday examples.
- Scenes: "active / lance / déclenche la scène …", no more "mets l'ambiance éteindre". "Tablette" is feminine.

## 0.20.0 — The training set learns from real requests and real use

- Every request the local model handles is kept on the house's disk (`/data/local-turns.jsonl`, 5,000 newest): the words, the exchange before them, what it did and whether it worked. A request followed within two minutes by "non, l'autre…", "annule" or "c'est pas ça" marks the one before as corrected. Option `local_turn_log` (on by default).
- The training set replays the real requests that worked and stood, exactly as the model read them, twice each next to the generated ones; a sixth of them is held out in `test.jsonl`, the truest bench. Those that failed or were corrected are listed in `a-revoir.txt`, not trained on.
- Usage weighting: the devices a person switched over the last 30 days (Home Assistant's logbook, entries carrying a user, plus the voice requests) get more examples; a light used daily comes up about six times as often as one never touched.

## 0.19.2 — Faster training that stops by itself

- Training (`ear/tools/llm-train`): one epoch by default; Liger Kernel when it installs (the loss without the full logits, four examples per step on a 24 GB card); on RunPod the machine stops by itself a minute after the end, success or failure, with the model kept on its disk (`AUTO_STOP=0` to keep it running). `eval.json` lists, for each miss, the words, the expected answer and the model's.
- Training set: "la lumière du salon" now always means one light (room-wide orders say "les lumières", "toutes les lumières" or "tout"), and scenes are no longer called "mode …", which helpers like "Mode cinéma" use. The score counts `>web` and `>libre` alike: both hand the question to Mistral, which searches when it needs to.

## 0.19.1 — A training set that sounds like the house

- Entities whose name carries a machine id (`browser_mod_c8a993dd…`, `navbar 6926f9e4…`) are left out of the training set: nobody can say them. The add-on log says how many.
- Interface helpers (Material You, browser_mod, themes) count as technical: switched by their full name, never given a room's words.
- What is said every day comes up most: in orders and state questions, a light is picked 60 % of the time, a plain switch 30 %, a helper (`input_boolean`) 10 %; technical readings are fewer.
- Containers and stacks start and stop ("démarre le conteneur", "arrête la stack") instead of "allume". A state with no unit is asked as "quel est l'état de…", not "c'est combien".
- "Voiture — annonces vocales" is said without the dash; "voiture" is feminine.
- Training tools (`ear/tools/llm-train`): one example per step by default, so a 24 GB card no longer runs out of memory.

## 0.19.0 — The local model is the house, Mistral is Igor's voice

- The local model now decides whether Igor speaks. After acting, it writes one line: `-` (nothing to say), `>dire` (announce what was done), `>rep` (answer from what it read), `>web` (needs the internet), `>libre` (general knowledge, conversation) or `>demande` (something is missing). A plain order is carried out in silence by default; a failed order or a confirmation to ask is always said.
- Mistral gets a terse brief instead of the full tool results: the tag, `fait :` and `lu :` lines as entity=state, and the person's exact words, plus the last exchanges. Its instructions tell it how to read that brief and speak as Igor.
- The local model's prompt is now technical and minimal (the protocol in a few lines, short tool descriptions); its sampling is near-greedy (temperature 0.1), as it writes ids and JSON.
- `local_order_reply` now applies when the local model has nothing to say; its default is `silent`.
- Training set: built from the whole house by default (button "toute la maison", nothing to expose), or from the exposed entities only. Its size grows with the house (8 examples per device, 4,000 to 20,000), the zip is compressed and downloaded by the browser, nothing is kept on the server. Every example ends with the right line. Every entity can be driven: what is about a device rather than the house (diagnostic and configuration entities, hidden ones, batteries, signal, CPU load, indicator lights…) is read when asked and switched by its full name, and never takes a room's words ("la prise du salon") from a real device. Groups get the room's words, their members keep their own names. Readings the model was not trained on are searched for. More feminine nouns and accent-aware contractions in the examples and the short order sentences.
- With a tuned model (`local_llm_tuned`), turn off `tools_from_exposed` for it to drive every entity.

## 0.18.0 — A training set for a local model that knows the house

- The panel's Diagnostic page downloads a training set built from your house (`igor-local-dataset.zip`): a few thousand requests in French, each one exactly as Igor sends it to the local model, with the answer it should give. They cover orders (lights, brightness, white and colours as each light takes them, covers, heating, media, scenes, scripts, locks, vacuum), questions about a state, reminders and alerts, contacts, memories, follow-ups ("et la cuisine ?", "vas-y"), devices the house does not have, and "-" for everything that is not about the home. A held-out part (`test.jsonl`), phrased in ways training never sees, is for checking the trained model. The file describes your house: it stays with you.
- New option `local_llm_tuned`: for a local model fine-tuned on that set. Its prompt leaves out the room map and the light cheat sheet, which it has learned, so it is shorter and faster to read. Off by default.

## 0.17.0 — The local model acts, Mistral speaks only when there is something to say

- With the local model, a plain order whose outcome Home Assistant reports (lights, covers, thermostats, reminders) no longer calls Mistral: Igor says the short sentence built from the new states ("Lumière salon allumée.") at once, or nothing. Questions, general knowledge, news, web searches and scripts still go to Mistral, which answers.
- New option `local_order_reply`: `sentence` (default, the short sentence), `silent` (the order is carried out without a word) or `online` (Mistral words it, as in 0.16).

## 0.16.6 — Covers: turn_on and turn_off too

- "Ferme-les complètement" asked for cover `turn_off`, which Home Assistant refuses; it is now sent as `close_cover` (and `turn_on` as `open_cover`).
- `ear/tools/stt-bridge`: Whisper now gets the house's usual words as its initial prompt, which steers short commands ("ferme-les complètement" was heard as "ferme le lit complètement"). Run its install.sh again on the VM to apply.

## 0.16.5 — Service names fixed before Home Assistant sees them

- "Ouvre les volets à 10 %" failed: the model asked for cover `set_position` and `open`, which Home Assistant refuses (the real services are `set_cover_position` and `open_cover`). The server now maps such near-miss names to the real ones (covers, media players, thermostats, fans, lights, switches) before calling Home Assistant; a real service is never changed. This helps every model, local or online.
- With the local model, Mistral now always searches the web for results, prices, elections, releases and anything that changes over time, even when it thinks it knows: it had answered "who won the Ballon d'Or" from memory.

## 0.16.4 — The local model reads less at each request

- The local model now reads only the last exchange (enough for "vas-y" or "et la cuisine ?") instead of six messages, and today's date instead of the time to the minute: the part of its prompt it reads again at each request shrinks from about 450 to about 150 tokens, and the once-a-minute prewarm no longer has anything to read. Mistral, which answers, still gets the last six messages and the exact time.

## 0.16.3 — Mistral knows today's date

- With the local model, Mistral answered without knowing today's date: asked who won the Ballon d'Or "cette année", it searched the web for the wrong year and answered wrongly. It now gets the date and time with every request, and searches again when asked to check.

## 0.16.2 — Mistral searches the web itself

- With the local model, "qui a gagné le Ballon d'Or en 2026 ?" got "I don't have that information": the local model saw nothing about the house in it and did not search, and Mistral answered from what it knew. Mistral now runs the web search itself whenever its knowledge is not enough (news, anything recent), and never says it does not know without searching. Only the query leaves, as before. The local model no longer has the web search.
- The "was this said to Igor?" check (a sentence that names Igor in the middle) now runs on Mistral, which receives the sentence anyway: about half a second instead of up to 4 seconds while the local model was busy.

## 0.16.1 — The local model reads less

- A web search, a state read, a contact search, a reminder or an order now goes straight to Mistral with its results: the local model no longer reads them again first. A web search's results took it so long that no answer came. It reads results again only when a second action depends on them (a device search before the order, the calendar's date conversion).
- The list of what is on is no longer in the local model's prompt: it changed all the time and had to be read again at every request and every minute (about 650 tokens, 8 to 12 seconds). The local model reads a state when a request needs it.
- A request no longer waits behind a prewarm under way: the prewarm is stopped.
- The `[usage]` line names both models: the local one that acts and Mistral that answers.

## 0.16.0 — With the local model, Mistral answers everything

- The local model never speaks any more. It only acts and reads (turn on, read a temperature, find a contact, schedule a reminder), and writes a single "-" when nothing at home is concerned, which takes it a fraction of a second.
- Mistral Large then answers every request as Igor, from your exact sentence, the last exchanges (so "vas-y, allume" or "et la cuisine ?" are understood) and what the local model did or read for this request. It never receives the house's layout, the state of everything that is on, your memory or your contact list.
- A plain order no longer needs a second pass on the local model: once Home Assistant reports what changed, Mistral answers at once (the plain sentence, "Lumière salon allumée.", if it takes more than 4 seconds).
- **Memories**: Mistral does not see what Igor remembers. When an answer depends on it ("comment je m'appelle ?", a preference, a habit), the local model hands over just those memories with a new tool, and the server checks that each one is a memory Igor really holds before it leaves; anything else is dropped.
- The forced second try on the local model when it did not act (it ignored the obligation anyway, and cost about 1.7 s) is gone: Mistral says nothing was done and asks what is missing.

## 0.15.0 — The local model acts, Mistral speaks

- The local model no longer plays Igor: it gets a short working identity ("the home-control module of a voice assistant"), plus the new option `local_llm_prompt` for your working rules (phone scripts, contacts, calls, timers). Less to read, so faster. Your persona goes to Mistral only.
- When Mistral words a reply for the local model, it gets `custom_prompt` and one line of spoken style, not `custom_prompt_voice`, whose rules are for acting: about 600 tokens a reply instead of 1 500.

- With the local model, a plain order ("allume la lumière du salon") is carried out by the local model, which says nothing; Mistral Large then words the reply as Igor. Mistral receives only what was done ("Fait : Lumière salon allumée."), with the persona: never your sentence, the state of the house, the contacts or the conversation. If it does not answer within 4 seconds, Igor says the plain sentence ("Lumière salon allumée.").
- Questions about the house and contacts are still answered by the local model, which keeps that information at home. Scripts (timer, calls, SMS) are still worded by the local model too.
- The prompt is read ahead once a minute instead of every 15 seconds (and still right after each request), so the graphics card's fans spin up less often.
- `ear/tools/llm/install.sh` no longer forces the graphics card to its highest clocks, which kept its fans loud; run it again to put the card back on automatic clocks.

## 0.14.0 — Each request where it belongs

With the local model (`local_llm_url`), a spoken or typed Assist request now takes one of three paths:

- **A plain order** ("allume la lumière du salon"): the local model acts, and Igor says what Home Assistant reports it changed itself, at once and without a second model call: "Lumière salon allumée.", "Volets salon fermés.", "Chauffage chambre réglé sur 19 degrés.", "Rappel programmé pour mercredi 29 octobre à 19:00." Scripts (timer, calls, SMS…) and anything whose result must be read are still worded by the model.
- **The house, the phone, contacts**: the local model answers. Nothing leaves the house.
- **Conversation and general knowledge** ("pourquoi le ciel est bleu ?"): the local model hands the question, rewritten to stand alone with no name, number or detail of the home, to the main model (Mistral Large), which answers as Igor from that question and the persona alone. It never sees the home, the memory, the contacts or the conversation. About 1 500 tokens a question instead of 16 000.

## 0.13.0 — The local model reads ahead

- **Prewarm**: Igor has the local model read the next spoken request's prompt ahead of time (persona, tools, house, history, live state, the time), without your words, right after each answer and every 15 seconds. When you speak, only your sentence is left to read. A new minute or a device that changed only costs the end of the prompt, read while nobody speaks.
- The time given to the local model is to the minute, so the prompt read ahead matches the request's word for word.
- `ear/tools/llm/install.sh`: one slot again (requests follow each other, and the prewarm keeps the slot ready), 4 GB of prompt cache in memory, and the graphics card kept at its highest clocks (`igor-gpu-high`). Run it again on the VM to apply.

## 0.12.2 — The local model vouvoie and stops repeating itself

- On the local model, Igor answered three different questions with the same sentence, word for word, and switched to "tu" after being addressed with "tu".
  - It now uses the sampling Qwen recommends for answers without thinking, including a penalty on repeating itself.
  - A short reminder goes right before your words: always "vous", never repeat an earlier answer word for word, and ask to repeat a sentence that makes no sense (failed speech recognition).

## 0.12.1 — A short prompt for the local model

- On the audio VM's Radeon VII, reading a prompt slows down as it grows: 576 tokens per second at the start, 170 after 8 000, 94 after 16 000. Igor's full voice prompt (16 600 tokens) took four minutes. The local model now gets a short one:
  - the voice rules in one short block instead of the long spoken instructions;
  - nine tools instead of fourteen: devices, contacts, reminders, "préviens-moi quand", the web. Automations, a sensor's history, the cameras and forgetting a memory stay in chat threads, and Igor says so if asked by voice;
  - the last 6 messages of the conversation instead of 20.
- With the persona split into `custom_prompt` (short, common), `custom_prompt_voice` and `custom_prompt_thread`, the local prompt is about 6 000 tokens instead of 16 600.
- `ear/tools/llm/install.sh` now runs the model with two slots and a prompt cache in memory, so the start of the conversation's prompt is read once and kept, while what Igor learns from each answer is worked out in the other slot. Run it again on the VM to apply.

## 0.12.0 — Assist on the house's own model

- **New options `local_llm_url` and `local_llm_key`**: Assist and the voice answer with a model that runs at home (Qwen3 8B on the audio VM's graphics card, installed by `ear/tools/llm/install.sh`). On the bench it called the right tool 20 times out of 20 and spoke its answer about 2.3 s after the request.
  - Everything around the answer stays at home too: the "was this said to Igor?" check, the order check and what Igor learns for its memory. The search of old messages by meaning and the fast model, which would send your words online, are not used for these requests.
  - If the local model does not answer, Igor says so ("Le modèle local ne répond pas pour le moment"). The request is never sent to the online model instead.
  - Chat threads stay on the main model, as do requests with an image (the local model does not see).
  - Leave `local_llm_url` empty to keep Assist on the main model, as before.

## 0.11.15 — Spoken answers stay short

- A spoken (or typed Assist) answer could turn into a numbered list of several paragraphs, on a "why" question for instance: the persona's "two short sentences" sits thousands of words before the question, and the model forgot it.
  - The rule is now repeated right before your words, where the model heeds it best: two short sentences, no list.
  - As a safety net, a spoken answer stops after three whole sentences. It always ends on a finished sentence, never in the middle of one, and list numbers and bullets are no longer read out.
  - "Détaille", "explique-moi en détail", "les étapes", "liste-moi", and anything about an SMS or a message to read back, lift both.
  - Chat threads are not concerned.

## 0.11.14 — The house watch: your sensors, plain alerts, told once

- **Choose what is watched**: two new options. `watch_entities` (only these are watched, when filled) and `watch_exclude` (never these), comma-separated, with `*` for "anything" (`binary_sensor.car_*`, `sensor.*_processor_*`).
- **Plain alerts** (with `lean_mode`, the default): an alert is sent exactly as the check found it ("Fuite cuisine : humidité ou eau détecté(e) depuis 3 min."), no longer reworded by the model, which once turned a rain sensor where the car is parked into "it is raining inside the car". One model call less per alert. Safety classes are now said in words (humidité ou eau, fumée, gaz…) instead of "moisture".
- **Told once while it lasts** (with `lean_mode`): an alert is not sent again every hour while the sensor stays on; it comes back only after the sensor went back to normal and is triggered again.

## 0.11.13 — Lean requests; chat threads without memory

- **Lean requests** (new option `lean_mode`, on by default). After an audit of every step a request goes through, the ones that cost time without paying for it are switched off. They are all still in the add-on: `lean_mode: false` brings each of them back.
  - The memory is read simply instead of through Shodh's "smart" search, which took about 420 ms a request.
  - The voice no longer searches its old messages by meaning (two Mistral calls a request): it reads its whole stored conversation, its last 20 messages, instead of 12. Nothing it could find before is lost. Threads keep that search, and no longer wait for it to store a message.
  - What is left is read all at once rather than one step after another.
  - The fast model and the second model that checked whether a sentence was an order are no longer used. A sentence starting with an order verb is still checked, without an extra call.
  - Spoken answers no longer wait to rule out the "not for me" code, which nothing produces since 0.11.8.
  - Six tools of no use in a spoken answer are no longer sent with each voice request: long-term statistics, the services list, listing, changing and deleting automations, sending a notification. They stay in threads and typed Assist.
  - The morning briefing reads its last 2 messages instead of 20.
  - A `[timing]` line in the add-on log gives, for each request, how long each step took and when the first word came.
- **Chat threads without memory**: the new value `thread_memory: off`, now the default, gives each thread its own conversation and nothing else. A thread neither reads nor writes the memory, so nothing said in a thread reaches the voice any more, and the voice keeps its own memory. Asked to remember something, a thread says it stays in its conversation and that lasting memories are given by voice. If your configuration says `thread_memory: shared`, change it to `off` (or remove the line).

## 0.11.12 — Igor finds your contacts itself

- **Calling or texting someone**: Igor was handed the whole contact list and asked to read it, and on "appelle Jean Martin" it searched the house's devices instead, then said the contact did not exist although it was on the list it had just shown. A new tool, find_contact, has the add-on search the list itself: it runs your contacts script, finds the person whatever the spelling, accents or order of first and last name, and gives Igor only the matching contacts with their numbers. It also tells whose an unknown number is. The script is found by itself (the first exposed script with "contact" in its id that returns a result) or set with the new option `contacts_script`.

## 0.11.11 — Igor remembers only what you ask it to

- **Memory on request**: Igor used to learn by itself from almost every exchange, chat threads included, so its memory filled with whatever had been discussed, and that came back in unrelated spoken answers. It now remembers only what you ask it to remember in words ("retiens que…", "souviens-toi que…", "mémorise…", "n'oublie pas que…", "garde en mémoire…", "note que…"), and only that. "Rappelle-moi de…" stays a reminder and no longer touches the memory. Forgetting works as before ("oublie que…", confirmed first). The new option `memory_learning: auto` brings the old behaviour back.
- **Wipe the memory**: the memory page of the panel has a "Tout effacer" button (asks first). It now really erases everything: clearing used to stop after the first 100 memories.

## 0.11.10 — Thread answers appear as they are written; the whole morning briefing; no stop after a colon

- **Spoken answer stopping after a colon**: an answer like "Résultat : *Octopus Eco* est le moins cher" stopped at "Résultat :". The model's italics right after a colon were taken for an aside about itself ("*Je corrige :*"), which ends the reply. Only an italic opening a sentence (after a full stop, a question mark…) still does; after a colon it is emphasis and is simply not read.
- **Morning briefing cut off**: a scheduled answer was sent as one phone notification cut at 900 characters, so a full briefing always ended mid-sentence ("Maison : Tout est en ordre, mais la lumi…"). It is now sent whole, in as many notifications as needed (up to four of 1,500 characters, "☀️ Résumé du matin (1/2)", "(2/2)"), each cut between paragraphs or sentences. The full text is still in the "Résumé du matin" thread.
- A thread answer could look stuck, for example on "Je vous recommande donc :" just before a table. The server held written text back until the next full stop, to check it for loops, and a table has none: nothing more appeared until the whole answer was over. Written answers (threads and typed Assist) are now passed on as they come, and only watched for a loop. Spoken answers are unchanged.

## 0.11.9 — Chat threads no longer stop mid-answer, and read like a page

- **Easier to read**: in the chat panel, Igor's answers are no longer in a bubble. They take the whole width, like a page, in larger type (16.5 px, 16 px on a phone) with more space between lines, larger headings and full-width tables. Your own messages stay in a small blue bubble on the right. On a wide screen the text stays centred at a comfortable reading width.
- A written reply was cut as soon as one of its sentences came back word for word: the guard against loops, made for the voice, also ran in chat threads, where a table with two identical cells ("Bon rapport qualité-prix.") or a list with a step said twice is normal. The reply stopped mid-table, and that cut version was what was saved. In threads and typed Assist, only a real loop is cut now: three sentences copied again in the same order, never table rows or code. Spoken replies keep the stricter guard.
- A thread reply may now use 16,384 tokens whether or not it reasons first (8,192 before), and when it still reaches that limit Igor goes on by itself, up to three times, into the same message. This happens on the server, so it finishes even if you leave the page.

## 0.11.8 — Talked about, Igor really stays silent

- 0.11.6 asked the main model to answer a code word (NOT_FOR_ME) when a sentence from the always-on microphone talked about Igor rather than to it. Mistral did not keep to it: it often said instead, sometimes in English, that the sentence was not for it. Now a separate, very short call to the memory model (`extraction_model`, ministral-8b here) decides first, and can only answer yes or no. When the sentence was not said to Igor, the main model is never called: no answer, no voice, nothing kept or learned. Only spoken sentences where the name comes after their opening are checked ("c'est Igor qui a éteint", "éteins le salon, Igor"); "Igor, allume le salon" goes straight through, with no added wait. If the check fails or hesitates, Igor answers as before. Cost: a few hundred tokens on the small model, about a third of a second.
- The NOT_FOR_ME instruction is gone from the main prompt. If you added a NOT_FOR_ME sentence to your own `custom_prompt_voice`, remove it. A spoken reply that still contains the code anywhere is cut to silence.

## 0.11.7 — Spoken answers no longer stop mid-sentence

- 0.11.6 ended a spoken reply at its first asterisk, to stop the loops that open with an aside ("*Je corrige :*"). But the model also writes bold in Markdown ("Le numéro de **Jean Martin** est…"), so answers stopped at "Le numéro de" or "Je ne trouve". Bold, code marks and italics inside a sentence are now simply dropped from spoken replies (the voice no longer reads them either), and only an aside that opens a sentence still ends the reply.

## 0.11.6 — Igor knows your scripts; loops cut sooner; talked about, not to

- **Scripts**: the fields of a script are not in its entity's state, so Igor could see `script.minuteur` without knowing it takes a `recipient`, and it often called `script.turn_on` with the fields at the top level, which Home Assistant refuses. Every request now lists the scripts Igor may run (the exposed ones), with Home Assistant's own description of each and of its fields, and whether it returns a result. A call to `script.turn_on` on one script, or one naming `script.<name>` as the service, now runs that script itself with its fields: its result (a contact list, a converted timestamp) comes back to Igor.
- **Loops**: a spoken reply is now also cut when it says the same thing again in other words ("Le minuteur est lancé." then "Le minuteur est bien lancé."), and where it opens an aside about itself between asterisks ("*Je corrige :*").
- **Not said to Igor, no answer**: Igor itself now judges, with the whole conversation in view, whether a sentence from the always-on microphone was said to it. When it was clearly about it or between other people ("c'est Igor qui a éteint"), it answers nothing at all: no "je n'ai pas compris", nothing on the tablet (back to rest at once), and the sentence is not kept in the conversation or learned from. It costs no extra request: the sentence was going to Igor anyway.
- **igor-ear**: a sentence that talks about Igor rather than to it is ignored ("c'est Igor l'autre jour qui a fait ça", "demande à Igor", "Igor a encore éteint"); said to Igor, the name stands first, last or between commas, and an order is always taken. The voice detector is kept fresh (cleared after each sentence and every 3 s of silence): fed the room's noise without a break it drifted until "Igor" was no longer heard, half a minute to a minute after a start. A lone "Igor" written by Whisper with a word or two around it ("Je m'appelle Igor") now opens the 8 s to say the order. On the hub: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

## 0.11.5 — Chat threads that think only as much as needed

- Chat-panel threads now adapt reasoning to the request: greetings and simple home-state questions skip reasoning, everyday conversation uses low effort, and explicit analysis, debugging, comparison or substantial prompts keep the configured reasoning level. A reasoning level explicitly chosen for a request still takes precedence. The configured thread level is the ceiling, so complex requests retain the existing quality setting while routine turns can start and finish sooner.

## 0.11.4 — A spoken answer that loops is cut short

- On a plain command ("mets un minuteur de 30 minutes") the fast model sometimes looped: it answered, added an emoji, then wrote "--- *Je corrige :*" and the same answer again and again, all of it read aloud and shown on the tablet. A spoken reply is now passed on sentence by sentence: a sentence it already said, or a "---" rule, ends it there, before any of the repeat is heard. Emojis are left out of spoken replies (the voice read their names). Written replies and threads are unchanged.
- **igor-ear** (since 0.11.3): "Igor" said alone gets a short spoken question ("Oui, monsieur ?", about seventy of them, never twice in a row), then the next sentence is the order, without the name. Igor no longer hears its own voice: the ear stays closed until its reply has played and the speakers are quiet, and a sentence that starts with what it just said is dropped. A second ear for the name, Vosk, runs next to Whisper; the names are configurable (`[name] names`, for instance `["mado", "igor"]`). `[mode] name_alone = "satellite"` hands the order to the satellite itself. On the hub: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

- On a plain command ("mets un minuteur de 30 minutes") the fast model sometimes looped: it answered, added an emoji, then wrote "--- *Je corrige :*" and the same answer again and again, all of it read aloud and shown on the tablet. A spoken reply is now passed on sentence by sentence: a sentence it already said, or a "---" rule, ends it there, before any of the repeat is heard. Emojis are left out of spoken replies (the voice read their names). Written replies and threads are unchanged.
- **igor-ear** (since 0.11.3): "Igor" said alone gets a short spoken question ("Oui, monsieur ?", about seventy of them, never twice in a row), then the next sentence is the order, without the name. Igor no longer hears its own voice: the ear stays closed until its reply has played and the speakers are quiet, and a sentence that starts with what it just said is dropped. A second ear for the name, Vosk, runs next to Whisper; the names are configurable (`[name] names`, for instance `["mado", "igor"]`). `[mode] name_alone = "satellite"` hands the order to the satellite itself. On the hub: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

## 0.11.3 — "Igor" at the start or the end of the sentence

- "Igor" said first, then a short pause, was often lost by igor-ear: on its own the name lasts about a third of a second, and anything under 0.4 s was dropped as noise; the soft "I" was also cut by too short a lead-in. The minimum is now 0.25 s and 0.7 s before the voice is kept.
- "Éteins la lumière du salon… Igor": with a pause before the name, the order was a sentence already set aside. When the sentence just before (2 s at most) was a request and the one with the name holds none, igor-ear now sends both together.
- igor-ear gives the name a second chance: Whisper's small models often write it one letter off ("Igo", "Egor", "Igar"). Such a word at the start or the end of a sentence that is otherwise a request counts as "Igor"; "Hugo est passé hier" still does not.
- igor-ear brings a faint sentence up (to a peak of 0.6, at most 8 times) before transcribing it, so a voice from across the room is heard better without raising the microphone, which made close voices saturate.
- igor-ear can stay closed while the television or radio plays in the "name" mode too, not only the smart one: `[media] when_media = "closed"` (the sound settings move from `[smart]` to a new `[media]` section; the old place is still read). The answer to a question Igor has just asked is still heard.
- Igor is told that some voice requests come from an always-on microphone: the transcript can hold words said around the request, and it acts only on what is addressed to it.
- On the hub: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

## 0.11.2 — The tablet shows when Igor waits for your answer

- When Igor asks a question ("Tous les volets, ou seulement ceux du salon ?"), igor-ear already took the answer without the name for 8 seconds, but nothing said so. The tablet now shows the bow tie with "Je vous écoute…" for that time, the question and answer kept in view, and closes when the window ends. The same after "Igor" said alone. The listening time is `[mode] followup_seconds` in igor-ear (default 8); the `nives.heard` service takes a new `seconds` field.
- **igor-ear, smart mode** (`[mode] addressing = "smart"`): requests said without "Igor" are taken too, when a small AI on the hub (qwen2.5:3b in Ollama, nothing leaves the house) judges, with the sentences heard just before, that they are for Igor. While a television or radio listed in `[smart] media_players` plays with sound, sentences without the name are not judged. `[smart] act = false` (the default) only notes what it would have done. See `ear/README.md`.
- Home Assistant needs one restart after this update. On the hub: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

## 0.11.1 — The tablet shows at once that Igor heard you

- With igor-ear (no wake word), the wall tablet used to stay blank until the words had been transcribed and reached Igor, a few seconds after you stopped talking: you could not tell whether you had been heard. igor-ear now tells the integration the moment it hears "Igor" (new `nives.heard` service), and the tablet shows the bow tie with "Je vous ai entendu…" (or "Je vous écoute…" after the name alone). The **Igor Assist** sensor has a new state, `heard`, which goes back to idle after 30 seconds if nothing follows.
- igor-ear answers about a second sooner: a pause of 0.6 s now ends a sentence instead of 1.5 s (`[mode] join_gap`, raise it if you are cut off mid-sentence).
- Home Assistant needs one restart after this update to load the new integration files. On the hub: `git -C ~/MaDo pull && bash ~/MaDo/ear/install.sh && systemctl --user restart igor-ear`.

## 0.11.0 — MaDo becomes Igor

- **MaDo is now called Igor**, with the tagline *In Igor we trust*. The name changes everywhere it shows: the add-on and its panel, the chat app, the integration and its entities' device, the default persona ("You are Igor"; a Custom Prompt you wrote yourself is left as it is), the notifications, the wall tablet, the logo, and the listener in `ear/`, now **igor-ear**, which answers to "Igor". The bow tie and the colours stay.
- What you built is kept. The add-on keeps its identifier and image, so it updates in place with its memory, threads and settings. Existing entity ids (such as `sensor.mado_assist`) stay; Home Assistant shows the new names. A wall tablet switched on with `?mado_tablet=1` keeps its display (the new switch is `?igor_tablet=1`). Automations made before carry "MaDo: " in their name; when Igor renames one, "Igor: " takes the old prefix's place.
- **igor-ear**: running `bash ~/MaDo/ear/install.sh` moves mado-ear's program, settings and notes over (nothing is downloaded again) and starts igor-ear in its place if mado-ear was running. A settings file that still says `hotwords = "MaDo"` is read as "Igor". Whisper now uses beam search on a GPU, which keeps the name it listens for (`[stt] beam_size`).
- Some voice satellites report "listening" all the time (for instance when the wake word is handled by Home Assistant, which keeps the audio streaming). The wall tablet then showed "Je vous écoute…" for good, and the listener, which stays quiet while the satellite is busy, never heard anything again. A state held longer than any real exchange (listening 30 s, processing 90 s, responding 3 min) is now taken as stuck and ignored, on the tablet and in igor-ear; a real new exchange is followed as before.
- Home Assistant needs one restart after this update to load the new integration files. The integration's entry keeps the title it was given ("MaDo"); rename it under Settings → Devices & services if you like.

## 0.10.6 — Requests in a satellite's name

- A request that reaches MaDo through the Assist pipeline with a voice satellite's device (as mado-ear does when it hears "MaDo" without the wake word, see `ear/`) is now treated like the satellite's own: MaDo answers in its spoken style, and the wall tablet shows the exchange. A phone, which also sends its device, keeps the written style.
- Home Assistant needs one restart after this update to load the new integration files.

## 0.10.5 — MaDo on the wall tablet

- **Voice requests on a wall tablet**: on a tablet that shows Home Assistant (Fully Kiosk Browser, the app or a browser), each request to a voice satellite is shown full screen, in MaDo's style. The screen dims and the bow tie flaps with "Je vous écoute…" at the wake word. Your words appear once transcribed, then the butler phrases and timer while MaDo works, then the answer word by word with its action chips. It fades back to the dashboard after the answer; a tap closes it. A question from MaDo keeps the exchange on screen while the satellite listens for your answer.
- Switched on per device by opening Home Assistant once with `?mado_tablet=1` (or `?mado_tablet=assist_satellite.x` for one satellite); other devices are untouched.
- New **MaDo Assist** sensor (idle, thinking, answering, done), fed by the integration during voice requests. Its texts are not recorded in the history and are cleared three minutes after the answer. The integration options can turn the sensor and the display off.
- Home Assistant needs one restart after this update to load the new integration files.

## 0.10.4 — A square logo

- In the logo, "MAJORDOME DOMOTIQUE" ran past the end of "MaDo" on the right. It now starts and ends exactly where "MaDo" and its rule do, so the wordmark reads as one square block.

## 0.10.3 — The butler at work

- **Nothing in the thread while MaDo works**: the waiting bubble with its bow tie is gone. MaDo's bubble appears with the first words of the answer; until then everything happens bottom left.
- **What MaDo is doing, in its own words, with the time spent**: the bow tie, a butler's phrase and a timer ("Je fais le tour des pièces… · 8 s", then "· 1 min 05 s"). The phrases follow the request (an order, a question about the house, history, a reminder, an automation, a camera, a document, a photo, a file to make, memory), then what MaDo does (thinking: "Je pèse le pour et le contre…") and how long it takes ("Cela demande un peu de soin…" after 30 s, "Merci de votre patience…" after a minute). They change every five seconds, never twice the same in a row, with a short fade (none when the device asks for reduced motion).
- The line goes as soon as MaDo writes, and comes back if it then goes on with tools; at the end only the tools line (when there is one) is left. "Réflexion…" and its bow tie no longer stay under an answer that used no tool.

## 0.10.2 — The bow tie at work

- **Tools line on one line**: after an answer, the tools it used are grouped and named in French ("Outils : liste d'entités ×50 · action ×2 · rappel") instead of one name per call; fifty `get_entities` calls no longer cover the screen. The status line never wraps.
- **Animations in MaDo's style** (off when the device asks for reduced motion): a bow tie flaps while MaDo thinks, in the status line and in the waiting bubble; the band's bow-tie pattern drifts slowly and the bow tie straightens itself when the panel opens; new messages slide in and action chips pop in one after the other; the welcome bow tie floats; buttons give a little press, and the stop button pulses while an answer is being written.

## 0.10.1 — Centred welcome

- On the welcome screen, "— Majordome domotique —" sat off to the right under the logo: it kept the band's alignment. It is centred now.

## 0.10.0 — MaDo, Majordome Domotique

- **New identity.** MaDo stands for *Majordome Domotique*, and its symbol is the butler's bow tie: a white bow tie with folds and a light-blue knot on Home Assistant blue, framed by a double fine line (solid, then dotted), with a small sparkle. It is used in the add-on store, the integration, the panel and the installed app, and the sidebar shows the matching built-in icon `mdi:bow-tie`.
- **Panel in Home Assistant's own colours**: HA blue (#03A9F4) and HA's light and dark backgrounds, with finishing touches: a faint bow-tie pattern and a fine inner line in the top band, "MaDo" in a serif wordmark (Caladea, bundled under the SIL Open Font License) with "— Majordome domotique", outlined chips and cards, a double-lined composer, a blue edge on the open thread, fine rules in the sidebar. Light and dark still follow the device.
- **Renaming a thread on the phone**: the pencil next to each thread was hidden on touch screens (only the star and the cross showed). It is visible again, and the thread name in the top band shows a small pencil: tap it to rename.
- The custom `mado:` icon set of 0.9.8–0.9.9 never showed in the sidebar on a real Home Assistant; it is removed, and the integration no longer loads a script on every Home Assistant page.

## 0.9.9 — The sidebar icon shows up

- In 0.9.8 the sidebar could draw MaDo's entry before the icon set was loaded, and the icon then stayed empty. The icon set now redraws every `mado:` icon already on the page once it has loaded, and after each navigation.

## 0.9.8 — MaDo's icon in the sidebar

- The sidebar shows MaDo's own icon (the leaning house with its small network) instead of the generic brain. The companion integration registers an icon set `mado:` with Home Assistant's frontend, so `mado:logo` can also be used anywhere Home Assistant asks for an icon (dashboards, buttons). Right after a restart the icon can take a moment to appear, until the integration has loaded.

## 0.9.7 — The MaDo look in the panel

- **New panel theme**: a Home Assistant blue band at the top with "MaDo" in italics and the thread's name, white cards for MaDo's answers, blue bubbles for yours, rounded composer. **Light and dark follow the phone or computer** automatically. Same look on the phone and the laptop (thread list on the side).
- **Drawn icons everywhere instead of emojis**: composer (attach, photo, microphone, send / stop), header, sidebar tools, favourites, rename and delete, file links and attachments, chart enlarge, window titles, memory, reminders and diagnostic lists.
- **Copy button on every bubble**, yours and MaDo's, next to read aloud, edit and regenerate.
- **Action chips**: above an answer, what MaDo really did in the house: "Salon · éteint", "Volet · fermé", "Rappel · samedi 18 octobre à 07:00", "Volets du soir · créée". They come from the actions Home Assistant confirmed, never from the model's words, and stay with the message.

## 0.9.6 — MaDo's own look

- **New icon and logo**: a house with a small neural network inside, in Home Assistant blue, with "MaDo" in white italics. In the add-on store, the integration, the sidebar panel and the installed app.
- **Messages from the previous project removed**: when the AI provider has no credit left, MaDo now says so plainly (in French when you speak French) instead of pointing to a top-up site that has nothing to do with MaDo.
- New README and license header. The inherited code keeps its original copyright notice, as the AGPL requires.

## 0.9.5 — Orders recognised whatever the wording, and the real state in view

- **The live state of the house goes with every message.** Before each turn MaDo reads Home Assistant and hands the model the list of what is on, open or running right now (lights, switches, fans, covers, unlocked locks, media players, climate, vacuums). The model no longer takes its own earlier reply for the truth: "elles sont déjà éteintes" while the salon is lit is gone. The list is told to change nothing by itself: acting still takes a tool call. About a hundred tokens per message, placed after the history so the prompt cache is kept.
- **Orders are recognised by meaning, not by a word list.** 0.9.4 caught only orders opening with their verb ("éteins…"). Now an order verb anywhere counts ("je te demandais d'éteindre…", "ferme-les", "coupe la lumière"), and any other short message whose answer called no tool is checked by the fast model (or the main one): "was this a request to change something in the home?". If yes, the answer is held back and the order asked again on the main model with a tool call required, so "plonge la maison dans le noir" is carried out too. The check runs alongside the answer, so it adds no wait when the answer acted anyway, and a "no" releases the answer as soon as it is known.

## 0.9.4 — Orders are carried out, not just answered

- A plain order ("éteins toutes les lumières") answered without calling any tool did nothing, whatever the reply said: the fast model sometimes just replied "la lumière est éteinte". Such a reply is now held back, never spoken, and the order is asked again on the main model with a tool call required. If the provider refuses that, the first answer is kept as before.

## 0.9.3 — Security fixes

From a full security audit of the add-on. No backdoor was found; these close the weaknesses it did find.

- **API authentication always on.** The token used to be required only once the companion integration had confirmed it held it; until then (first start, after an update or a token rotation) the whole API was open to every other add-on, and to the internet if port 3100 was published. Now only Home Assistant Core may call without the token during that handoff. Requests are read only after authentication (1 MB at most outside the chat), and an address that keeps sending wrong tokens is shut out for 15 minutes.
- **Panel: files from replies can no longer run.** An HTML or SVG file made by a tool and shown as an image could run in the panel, which under Home Assistant shares HA's origin (and its session). Only real images are shown now; anything else is a download. The panel also gets a Content-Security-Policy.
- **Nobody there, no confirmation.** Scheduled tasks, the morning briefing and AI Task requests could preview a change in one run and "confirm" it in the next. They no longer get any tool that needs a person (automations, YAML writes, forgetting, scheduling, connectors). A retried change after a failed apply is only allowed for 2 minutes.
- **Sensitive actions need a yes:** unlocking or opening a lock, disarming an alarm, restarting Home Assistant, ADB commands, shell_command / python_script / pyscript / rest_command, recorder purges. Refused outright when nobody can confirm.
- **New option `config_edits`:** `off` (read only), `automations` (default) or `yaml`. Writing YAML files is now off unless you choose `yaml`.
- **YAML writes cannot add** shell_command, command_line, python_script, pyscript, rest_command, hassio actions, homeassistant.stop or login/proxy/file-access settings; a symlinked folder can no longer lead a write outside /config; secrets in multi-line values, lists and `{key: value}` maps are masked too.
- **Files:** an archive shares one 60 MB unpacking budget with everything inside it (no more nested zip bombs); a PDF is read for 20 seconds at most; two files are read at a time; a document's text cannot close its own block to pose as your words; generated spreadsheets keep formulas but not ones that reach outside (HYPERLINK, WEBSERVICE…), and CSV cells cannot start a formula.
- **Add-on:** `auth_api` removed (unused); Node.js is copied from the build image instead of a `curl | bash` installer; every downloaded file (Shodh, ONNX Runtime, the MiniLM model, s6-overlay, bashio) is checked against a pinned SHA-256; the integration is reinstalled whenever its installed files differ from what ships (not only on a version change), and replaced wholesale; base images are pinned by digest and the GitHub Actions by commit SHA (Dependabot keeps them current); a published image version is never overwritten; production mode, no stack traces; a debug line that printed environment variables is gone; the upstream project's referer headers are no longer sent to the AI provider.
- **The API token no longer sits in the config folder.** The integration now keeps the token in its own configuration and says so in its receipt; the add-on then deletes `/config/nives/.api_token` (it is written again only when a new token must be handed over).
- **New option `rotate_api_token`:** turn it on and restart the add-on to replace the token; it switches itself back off. Home Assistant Core keeps working with the old token until its next restart.
- `/api/admin/conversations` answers only the panel inside Home Assistant; text-to-speech is capped at 6000 characters; a newer request on a thread stops the one it supersedes.

## 0.9.2 — MaDo can edit your YAML

- write_config_file: MaDo can change the YAML of the configuration folder (scripts.yaml, configuration.yaml, packages…; never secrets.yaml). It shows the exact lines removed and added and writes only after your yes, what was shown and nothing else; a backup copy is offered, never required; Home Assistant's configuration check runs after the write and the previous content is put back if it fails; scripts, automations and scenes are reloaded. Masked secret values are restored from the file, and a file changed in the meantime is not overwritten.

## 0.9.1 — Notifications through Telegram

- The notification service option also takes a notify entity (`notify.telegram_bot_…`, what a Telegram bot set up from the UI creates) and `telegram_bot` / `telegram_bot:<chat id>`, besides notify services (`mobile_app_…`, `telegram`). A name that is neither a service nor an entity is reported instead of failing silently.
- Requests for reminders, timers and alerts ("mets-moi un rappel…", "lance un minuteur…") always go to the main model, never to the fast model, so the reminder is actually scheduled.

## 0.9.0 — Reminders on time, the house watch, reviewing automations

- Reminders: "dans 5 minutes", "demain à 15h", "dans 6 jours à 18h" are computed by the add-on (time zone and clock changes included), not by the model, and MaDo repeats the exact date with its weekday.
- notify_when: "préviens-moi quand la machine à laver a fini" or "quand quelqu'un rentre" watches an entity and notifies once (checked every 30 s, free).
- send_notification: MaDo can send something to your phone when you ask.
- House watch (option `house_watch`, off by default): plain checks every 5 minutes (leak, smoke, gas, alarm, doors and windows left open, jammed lock, low batteries, devices gone, extreme temperatures, failed automations, lights on with everyone out); only new findings go to the cheap model, which writes the notification or stays quiet. Quiet hours, daily cap, safety alarms always sent; alerts kept in the "Veille de la maison" thread. Optional daily useful tip (`watch_lively_time`).
- Dictation in the panel: ⏹ now puts the transcription in the message box to be read over and sent; ↑ while recording stops, transcribes and sends at once.
- Reviewing the configuration: get_config_item (an automation's, script's or scene's full config), get_automation_traces (recent runs, failures), read_config_file (YAML of the configuration folder, read-only, secrets masked), check_ha_config.

## 0.8.4 — Installable app, share to MaDo

- The chat panel is installable as an app (PWA): manifest, icons and a service worker. Served on its own HTTPS address through your reverse proxy, it installs from the browser and opens full screen, without Home Assistant around it. See "Installed app (PWA)" in the documentation.
- On Android, the installed app is in the **Share** menu: files (PDF, photos, Word, Excel, PowerPoint, OpenDocument, zip, text), links and text shared to MaDo open a new thread with them attached.
- 🔑 in the panel inside Home Assistant shows the API key to copy into the installed app.

## 0.8.3 — Charts and tables full screen

- ⛶ on a chart or a table of a reply opens it full screen. Charts are redrawn at the size of the screen (tall on a phone held upright, wide on a computer, again when the phone turns) with text at its normal size; ✕, Échap or a tap outside closes it.

## 0.8.2 — A cleaner message box

- The chat panel's message box is one rounded card: the text on top, and below it 📎, 📷, the model and thinking pickers as compact pills sized to their choice, 🎤 and a round send button (■ red while MaDo answers). It fits on one line on a phone too. The 🎤 no longer shows when speech-to-text is off.

## 0.8.1 — Model and thinking pickers, options in French

- Chat panel: two pickers above the message box choose, for each thread, the model (every chat model of your Mistral account, or "auto" for the add-on settings) and how much it thinks before answering. A new thread starts from the last choice; Assist keeps the add-on settings.
- Every option of the add-on is now explained in French when Home Assistant is set to French (`translations/fr.yaml`).

## 0.8.0 — Control, savings and a smarter home

- **Stop button**: while MaDo answers, Envoyer becomes ■ Arrêter. The model call is really cut (no more tokens billed) and what was already written stays in the thread, marked as interrupted.
- **Fast model for simple commands** (`fast_model`): plain commands and quick state questions go to a cheaper model without reasoning; everything else stays on the main model, and a failing fast model falls back to it.
- **Cameras**: "qu'est-ce qu'il y a devant la porte ?" — MaDo takes a snapshot from a Home Assistant camera (exposed to Assist), looks at it and answers; in a thread the picture is shown too.
- **Reminders and scheduled tasks**: "rappelle-moi de sortir les poubelles mardi à 19 h" (a notification, free), "chaque dimanche à 18 h, fais le bilan énergie de la semaine" (MaDo runs the request and sends the answer). Listed and cancelled from ⏰ in the panel or by asking. Sent to `notify_service` (your phone) or as a Home Assistant notification.
- **Morning briefing** (`daily_briefing_time`, `daily_briefing_prompt`): every day, weather, indoor temperatures, yesterday's consumption and anything unusual, as a notification and in a "Résumé du matin" thread.
- **Long-term statistics**: comparisons over months or years ("ma conso d'octobre par rapport à l'an dernier") from Home Assistant's statistics, much cheaper in tokens than raw history.
- **Panel**: 🧠 memory page (see, correct, add, forget what MaDo remembers), search across threads, edit the last question and regenerate the last answer, export a thread as PDF, Word or Markdown, and projects (📂 groups of threads with their own instructions).
- **💶 Cost counter**: estimated cost per day, per thread and per model over 30 days, from the tokens actually used (prices adjustable with `model_prices`).
- **🩺 Diagnostic**: checks Home Assistant, the memory, the Mistral key and the configured model names for free; optionally tests OCR and the voice (about 0.01 $).

## 0.7.1 — Titled threads, replies that survive leaving the page

- New threads get a real title from their first message ("Rempotage du ficus" rather than the first words of the question), written by a small call on the memory-extraction model (`extraction_model` when set) while the reply streams. Renaming a thread still wins, and later messages never change its title.
- A reply goes on when you leave the panel (another Home Assistant page, the phone app in the background): it always did on the server, but the panel lost it and showed the question unanswered until the next visit. The thread list now shows animated dots on every thread still being answered, and opening one follows the reply as it is written until it is stored.

## 0.7.0 — Mistral's tools, charts and tables

Mistral's own tools need a Mistral key: the dedicated one, or your chat key when the provider is Mistral. Charts, file reading (except PDFs) and file creation work without one.

- Charts in the chat panel: MaDo draws line, bar and pie charts from real data (a sensor's history, consumption per day…) right in its answer, with a legend, a tooltip on every point and a "Tableau" button that shows the numbers. Answers also render full Markdown: tables, headings, lists, quotes, links.
- Threads think before answering: Mistral Large 4's reasoning mode, "high" by default (new option `thread_reasoning`; "none" turns it off). "Réflexion…" shows while it thinks. Spoken Assist never thinks first, and the reasoning is never shown in the answer.
- New tools in threads: `run_code` (Python in Mistral's sandbox: exact calculations, statistics, charts as images) and `generate_image` (illustrations). Generated images are kept with the thread (in `/data/media`, the 500 most recent) and shown in the answer.
- Any file: 📎 now accepts every kind of file (up to 5 per message, 10 MB each), shown as a 📄 chip. Word, Excel (every sheet), PowerPoint, OpenDocument, text formats (CSV, JSON, Markdown, code…), PDFs that contain text and ZIP archives (with the files inside them) are read on the add-on itself, at no cost but the tokens of their text. Only a scanned PDF (pages that are pictures of text) needs Mistral OCR, billed per page: MaDo then stops and shows the page count and an estimated price ("≈ 0,048 $ for 12 pages"), and reads it only if you accept; "Envoyer sans le lire" sends the message without it. New option `ocr_price_per_1000_pages` (default 4 USD) for that estimate. A file's text is capped at 40,000 characters, and past the last 6 messages of a thread only its opening is re-sent with the history, so a document attached long ago stops costing tokens on every turn.
- MaDo creates files: Word (docx), PDF, Excel (xlsx, several sheets, formulas), CSV, Markdown, text, JSON, HTML, XML, calendar (ics), and ZIP archives of them, built on the add-on (no Mistral key needed). The answer carries a download link.
- `search_documents`: answers from your own documents in a Mistral library (manuals, invoices, contracts), in Assist and in threads. New option `mistral_library_ids`.
- `use_connector` (experimental): reaches the connectors set up in your Mistral account (mail, calendar, notes…) from a thread, asking before anything that sends, books or deletes. New option `mistral_connectors`.
- Favourite threads: ☆ on a thread in the list marks it as a favourite (★); favourites stay at the top of the list under their own heading.
- Voxtral voice: new option `text_to_speech: mistral` (and `tts_voice`) adds a 🔊 button under each reply in the panel and offers MaDo as a text-to-speech engine to Home Assistant's voice assistants.
- Memory extraction on Mistral uses JSON mode, so a fact is never lost to a reply that is not valid JSON.

## 0.6.0 — One memory for Assist and the threads

- What MaDo remembers about you is now shared between Assist and the chat-panel threads: tell the voice assistant who someone is, and a thread knows it, and the other way round. Each thread still keeps its own conversation; other threads and Assist conversations are never mixed into its history or its recall.
- New option `thread_memory`: `shared` (default) or `isolated`, which keeps the previous behaviour of one memory per thread. Facts that threads learned in isolated mode stay in their own memory and are not moved; they are removed when the thread is deleted.

## 0.5.1 — Voice answers no longer run out of room

- Fix spoken (and `assist_mode: voice`) answers ending in "MaDo ran out of room before it could write the answer": a reasoning model such as Mistral Large 4 spent the whole 500-token voice ceiling thinking, even on "who are you?". Voice turns now send `reasoning_effort: none` unless `reasoning_effort` is set in the add-on (an answer read out loud is wanted at once, and thinking is billed as output), and the voice ceiling is 2000 instead of 500. The ceiling is not a reservation: a short answer still costs only its own tokens, and the voice prompt is what keeps replies short.

## 0.5.0 — Fewer tokens per request

Every request re-sends its whole context on every model call of its tool loop, so whatever the context carries is paid several times. This release trims what it carries.

- Mistral prompt cache: requests now carry a stable `prompt_cache_key` (one per conversation style and memory bucket), which Mistral needs before it bills the repeated opening of the prompt (persona, instructions, tools, home layout, about 10k tokens) at its cached rate. If Mistral refuses the parameter, the call is retried once without it and the key is not sent again.
- Tool results are compact: no JSON indentation, and entity states lose what only Home Assistant's UI uses (icons, effect and source lists, the same colour in three colour spaces). A WLED strip goes from about 1,500 tokens to about 60. search_entities and get_entities return at most 25 entities and tell the model to narrow the query past that. Service responses (a script's output) pass through whole.
- Memory extraction sees the 25 existing facts closest to the turn instead of the whole bucket (up to 100, with ids), as compact JSON.
- Assist sends its last 12 messages instead of 20 (threads keep 20); semantic recall brings back 4 older messages instead of 6, never one that is already in the history.
- Remembered facts: 1,500 tokens per request instead of 3,000, most relevant first. New option `memory_token_limit` to change it.
- Photos from the panel are sent at 1024 px instead of 1600 (about 2,700 image tokens instead of 6,700).
- One `[usage]` line per request in the add-on log: model calls, prompt, cached and completion tokens summed over the whole tool loop, so the effect of each setting can be measured.

## 0.4.2 — The thread list on a phone

- On a phone the thread list could not be reached before a thread was open: the ☰ button lived in the conversation header, and the welcome screen had none. The header is now always there, with ☰ to show the list and ＋ for a new thread; the list opens by itself when the panel starts on a phone, and tapping the dimmed background or ✕ puts it away. Desktop is unchanged.

## 0.4.1 — A real viewfinder

- The 📷 button opens a viewfinder inside the chat panel (live preview, shutter, front/back switch) instead of a file picker. The `capture` hint it relied on is ignored by desktop browsers and some app webviews, which showed the same picker as 📎. The photo is taken at up to 1600 px and lands in the message like an attachment. Where the camera cannot be opened (permission refused, no camera), the file picker remains the fallback. The camera stops as soon as the photo is taken, the viewfinder is closed, or the app goes to the background.

## 0.4.0 — A prompt for each kind of conversation

- Three conversation styles instead of two. Voice Assist stays short and spoken, typed Assist stays plain text, and chat-panel threads get their own built-in instructions: a general-purpose assistant that still runs the home, with Markdown, code blocks and answers as long as the question needs.
- New add-on options `custom_prompt_voice` and `custom_prompt_thread`, appended to `custom_prompt` for that kind of conversation only, so shared rules (identity, contacts, confirmations) are written once and only the style differs. Existing installs keep exactly the persona they had.
- New option `assist_mode` (`auto` / `voice` / `text`). Home Assistant only marks satellite requests as spoken, so voice from the phone app used to get the typed style; `voice` treats every Assist request as spoken. Threads are never affected.
- When a custom persona is set, the built-in instructions now say that it wins on style (length, tone, language, preambles, what needs a confirmation), except for the confirm-first flows the tools enforce and honesty about what actually happened.
- Voice replies no longer read web addresses aloud: sources are named instead of linked.
- The built-in instructions' examples are now French instead of Slovenian (inherited from the upstream project).
- Images in chat threads: attach with 📎, take a photo with 📷 (opens the phone's camera in the Home Assistant app), paste, or drop onto the panel, then ask about it, or send the photo alone for "what is this?". Photos are shrunk to 1600 px JPEG in the browser before they leave. Images go to the model with the message but are not stored: the thread remembers what MaDo said about them. Needs a vision-capable model (Mistral Large/Medium/Small 3+, Claude, GPT-4o…).
- Mistral receives images in its documented form (`image_url` as a plain string); other providers keep the OpenAI form with `detail: "low"`. Images must be JPEG/PNG/WebP/GIF data URLs or https links.
- Rename a thread: ✎ next to it in the sidebar, or click its title. Names are kept server-side (`PATCH /api/conversations/:userId/:conversationId`) and removed with the thread.
- Microphone in chat threads (🎤): speak, tap ⏹, and the transcript is sent like a typed message (or added to what you were typing). Recorded in the browser, converted to 16 kHz WAV, transcribed by Mistral's Voxtral. New option `speech_to_text` (`auto` / `off`): on by default whenever a Mistral key is available (the web-search key, or the chat key with the Mistral provider). The button only shows when transcription is on; where the browser cannot record, the phone's recorder opens instead. With transcription on, MaDo also appears as a speech-to-text engine in Home Assistant's voice assistant settings.
- The chat panel is added to the Home Assistant sidebar automatically, once, on the first start of this version (Supervisor leaves "Show in sidebar" off for ingress add-ons). Switching it off again sticks.
- Fix the empty bubble above every answer in the panel: the server opens each model turn, the first one included, and the panel opened a new bubble for each. Errors now show in the answer bubble instead of an empty one.

## 0.3.2 — Code blocks with a copy button

- The thread panel shows code in assistant replies the way chat apps do: each ``` fenced block gets its own box with the language and a "Copier" button, and `inline code` is set in monospace. Rendering is built from DOM text nodes only, so a reply can never inject markup, and a block still being streamed already shows as code. The copy falls back to a textarea copy where Home Assistant's ingress frame refuses the clipboard API. Assist and voice are unchanged.

## 0.3.1 — Threads answer again

- Fix every panel thread failing with "Aucune réponse du serveur": a thread's memory bucket was named `<user>@mado-thread:<id>`, and Shodh rejects the `:` in a user_id (400 INVALID_INPUT). The bucket is now `<user>@mado-thread.<id>`, using only the characters Shodh accepts. Assist was not affected.

## 0.3.0 — Sealed threads, security hardening

- Panel threads are now fully sealed off. Each thread has its own long-term memory (facts learned there stay there), its semantic recall only searches that thread, and `forget_memory` only touches it; nothing from Assist or from the other threads reaches it, and nothing learned in a thread reaches them. Assist keeps one memory shared by every device. Before, only the short-term history was separate: facts and recall leaked both ways.
- Threads keep up to 500 messages instead of 20, so a long thread no longer forgets its own beginning; deleting a thread also deletes everything it memorised.

- Trust the ingress user header only from the Supervisor's ingress proxy (172.30.32.2). Port 3100 is unexposed on the host, but every other add-on on the hassio network could reach it and set X-Remote-User-Id itself, which skipped the API token entirely (0.2.1 regression).
- Validate every model-supplied id that ends up in a Home Assistant URL path (entity_id, service domain and name, automation config id). The base URL is http://supervisor/core, so an id with `..` segments carried the add-on's Supervisor token to the Supervisor API.
- Refuse the `hassio` domain and `homeassistant.stop`, from call_service and from automations the assistant writes (templated names included): the model reads untrusted web results and entity names, which must never be able to stop add-ons, write to their stdin, restore backups or shut the host down.
- A conversation id no longer opens another user's thread: history, the conversation endpoint and thread deletion only see the requesting user's own messages.
- Cap the size of chat requests (message, ids, custom prompt, image count), add `nosniff` / `no-referrer` headers and drop `X-Powered-By`, and create the add-on's secret files owner-only from the start.

## 0.2.2 — Threads actually get their own history

- Fix the empty thread sidebar: both chat engines (Anthropic and OpenAI-compatible) overrode the conversation id from the request with the shared Assist conversation, so panel messages were stored in the Assist history and no thread ever appeared.
- Honor only the mado-thread: prefix: thread ids coming from the panel get their own conversation, while Assist keeps the single shared conversation as before (Assist sends its own per-chat-log id, which must not fragment the shared history).
- Threads keep the rolling 20-message ceiling and stay exempt from the 24-hour cleanup; long-term memory remains shared across threads and Assist.

## 0.2.1 — The panel under ingress, without the API key

- Accept Home Assistant ingress requests in the API token middleware: the Supervisor stamps X-Remote-User-Id on the requests it proxies after the Home Assistant login, so the thread panel no longer shows the API key dialog behind ingress when token enforcement is on.
- Direct callers are unchanged: they still need the bearer token, and the add-on port stays unexposed by default, which is what keeps the ingress header trust sound.

## 0.2.0 — Thread panel

- Add a built-in multi-thread chat panel served by the add-on over Home Assistant ingress: create, open, and delete separate conversation threads like a chat app. The panel appears in the Home Assistant sidebar behind the Home Assistant login; the raw port 3100 stays unexposed by default.
- Segment short-term memory per thread: each web thread is its own conversation, while the shared Assist conversation is untouched. Long-term memory stays shared across all threads and Assist.
- Give conversations a sidebar title derived from the first user message, so threads are recognizable at a glance.
- Exempt web threads from the 24-hour conversation cleanup: only the shared Assist conversation keeps every message, while threads keep the rolling 20-message window.

## 0.1.5 — Timestamps are metadata, not speech

- Time-mark only the user's past messages in the conversation history; the assistant's own replies are sent unstamped, because stamped replies taught the model to open answers with "[09:12]".
- State explicitly in the written and voice system prompts, and in the semantic-recall header, that time markers are metadata about when something was said — never to be copied into a reply.

## 0.1.4 — Memory is not the present

- Timestamp every conversation-history message and every semantically recalled message sent to the model, so memories read as past events rather than the current state of the home.
- Add "MEMORY IS NOT THE PRESENT" rules to the written and voice system prompts: never assert device state from a memory, verify the live state with get_state / search_entities, and treat "do it again" as a fresh command to execute now.
- Recognize French transient-state and command-echo statements ("a été allumée", "actuellement", "vient d'être éteinte") as garbage facts; the periodic cleanup job purges them retroactively.

## 0.1.3 — Mistral BYOK chat provider

- Add `mistral` to the add-on's bring-your-own-key provider choices (port of upstream Nives PR #107).
- Map Mistral chat to the OpenAI-compatible client: official `https://api.mistral.ai/v1` endpoint with `mistral-small-latest` as the default model.
- Omit `stream_options` for Mistral, which rejects that OpenAI-specific request field.
- Treat HTTP 422 reasoning-parameter validation errors as unsupported and withhold non-`none` Thinking Effort values from Mistral endpoints.

## 0.1.1 – 0.1.2 — Shared conversation and Mistral content fixes

- Use one persistent conversation across Assist devices and days, with semantic recall (embeddings and cosine similarity) of older stored history (#2).
- Handle structured content blocks in streamed model responses and normalize them during fact extraction (#3).

## 0.1.0 — MaDo initial release

- Establish MaDo branding and Home Assistant add-on metadata.
- Default new installations to bring-your-own-key model configuration.
- Add optional Mistral native web search with source URLs and excerpts.
- Preserve Home Assistant tools, automation confirmation flow, persistent memory, and conversation history.
- Retain the AGPL-3.0 license and upstream copyright/attribution notices.

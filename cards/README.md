# Les cartes d'Igor

Toute l'interface d'Igor dans Home Assistant (le mur, Igor Explorer, l'autoradio, les cartes système…) est livrée en **un seul fichier**, `nives/rootfs/opt/nives/frontend/igor-wall.js`. Ce fichier est **fabriqué** : on ne le modifie jamais à la main. Ses sources sont ici, découpées par famille.

## Où est quoi

| Dossier | Contenu |
|---|---|
| `src/shared/` | `header.js` (l'en-tête et le style de base), `helpers.js` (les petits outils et la carte de base `IgorCard`), `history.js`, `small-cards.js`, `action-button.js`, `tablet.js` (outils communs à plusieurs cartes), `fleches.js` (les flèches de manœuvre et les voies d'Igor, croquis 78 : la copie en SVG de celles de l'application ; essais : `node cards/test/fleches.mjs`), `register.js` (l'enregistrement de toutes les cartes), `footer.js` |
| `src/wall/` | le mur (`igor-wall.js`, `status-bar.js`), ses cartes (journal, météo, réveil, horloge, musique, tuiles, boutons, banque, notifications, sécurité…) et ce qui tient à la page (barre du haut masquée, retour au mur, balayage entre onglets, thème dans l'adresse) |
| `src/map/` | Igor Explorer : `igor-gps-card.js` (la classe), `gps-config.js` (options, constantes, **`GPS_CARD_VERSION`**, chargement des moteurs de carte), `gps-theme.js` (l'apparence du croquis 59 : palette, Barlow, l'œil d'Igor, panneaux ; une feuille de style posée après celle de la carte), puis une partie par sujet (`gps-guidance.js`, `gps-places.js`, `gps-fond.js` (fond de carte et éclairage), les écrans du croquis 59 (`gps-dock.js` : la barre du bas, « 3D vue », la feuille Lieux ; `gps-horaires.js` : « Ouvert · ferme à 23 h » ; `gps-mes-lieux.js` : Garder et Mes lieux ; `gps-chercher.js` : Chercher et « Autour de vous » ; `gps-fiche.js` : la fiche d'un lieu et d'une gare ; `gps-guidage-vue.js` : la feuille et la barre du trajet en guidage ; `gps-trajets.js` : Mes trajets et le mode trajet), `gps-roads.js`, `gps-transit.js`, `gps-souvenirs.js`, `gps-walking.js`, `gps-around-*.js`…) ; `igor-mapbox-card.js` ; `map3d.js` (la fenêtre « Carte 3D ») |
| `src/car/` | l'autoradio : conduite, guidage, vue de carrefour, télémétrie, diagnostic, échéancier, carburant, trajets, messages, téléphone, réglages ; l'écran prêté (`maintenance-screen.js`) et l'écran verrouillé (`screen-lock.js`) |
| `src/system/` | Docker, Proxmox, réseau, schéma réseau, Wi-Fi, DNS, « le monde », alertes |

**La matière du mur** (croquis 175, « verre et relief ») : ses variables sont dans `src/wall/toile/toile-style.js` (`TOILE_VARS`), ses pièces communes (carte, tuile, verre allumé, verre flottant, boutons, creux, feuille, intertitre, fondu) dans `src/wall/toile/toile-matiere.js`, qui dit en tête comment un écran s'en sert. Aucune copie locale de ces pièces dans un écran. Essai : `node cards/test/toile-matiere.mjs`.

**Le gris du mur** (croquis 182, « gris B ») est neutre : `#202020`, bosse `#343434` → `#292929`, creux `#171717`. L'essai `test/toile-matiere.mjs` refuse un gris bleuté dans ces variables, ici et dans `mur-onglets.css` (les pages du site montrées par le mur).

**Les lueurs du fond du mur** (croquis 177) : `src/wall/toile/toile-lueurs.js`. La règle (les états de la maison → une lueur en haut, une en bas) est une fonction pure, `toileLueurs()` ; cinq calques fixes derrière le contenu, dont seule l'opacité change (transition CSS). Essai : `node cards/test/toile-lueurs.mjs`.

**Le réseau en blocs** (croquis 234 et 235) : `src/wall/toile/toile-reseau-blocs.js`, le module partagé par la page Machines du mur et la page Homelab du PC (`bureau/fenetre/assembler.mjs` l'y copie tel quel avec `toile-maquette.js`). Son contrat est en tête du fichier. La disposition, le chemin éclairé et la fiche d'un bloc sont des fonctions pures. Il ne doit rien appeler d'autre que `maquette`, ni écrire de style ou d'adresse en texte. Essai : `node cards/test/toile-reseau-blocs.mjs` (`CAPTURES=<dossier>` pour ranger les images ailleurs). Sur le mur, `toile-machines-blocs.js` le pose et montre ses fiches.

Une carte s'appelle comme son élément : `custom:igor-weather-card` est dans `src/wall/igor-weather-card.js`. Pour trouver la famille : `grep -rl "igor-weather-card" cards/src`.

**Ce qui reste gros** : `map/igor-gps-card.js`, `map/gps-core.js` et `map/gps-layers-igor-warnings.js` (1 800 à 2 600 lignes chacun). Ce sont chacun une seule instruction (une classe, ou un `Object.assign(IgorGpsCard.prototype, {…})`) : les couper davantage demande de modifier le code, ce qui se fera à part, avec ses tests.

## Modifier une carte

1. Modifier le morceau concerné dans `cards/src/` (voir « Où est quoi »).
2. Assembler : `node cards/build.mjs`
3. Vérifier : `node cards/build.mjs --check` et `node --check nives/rootfs/opt/nives/frontend/igor-wall.js`
4. Si possible, le banc d'essai : `node cards/test/banc.mjs`
5. Envoyer **les sources et le fichier assemblé ensemble**, dans le même commit.

L'intégration continue refuse une PR dont le fichier livré n'est pas exactement l'assemblage des sources.

## Comment ça s'assemble

`build.mjs` met bout à bout les morceaux cités dans `src/ordre.txt`, dans cet ordre, sans rien transformer : le fichier livré est, à l'octet près, la suite des morceaux. Aucune dépendance à installer, Node suffit.

- Toutes les cartes vivent dans **une seule grande fonction** : `shared/header.js` l'ouvre, `shared/footer.js` la ferme. Un morceau voit donc tout ce qui est écrit avant lui dans l'ordre (les outils communs, la carte de base `IgorCard`…). Il n'y a ni `import` ni `export`.
- **L'ordre compte.** Un nouveau morceau se place dans `ordre.txt` après ce dont il a besoin, et avant `shared/register.js` s'il définit une carte.
- **Un morceau = des instructions complètes** : on ne coupe pas une classe ou une fonction en deux. `build.mjs` le vérifie.
- Tout fichier `.js` de `src/` doit être cité dans `ordre.txt`, une seule fois. `build.mjs` le vérifie aussi.

## Ajouter une carte

1. Créer `src/<famille>/igor-<nom>-card.js` avec sa classe (elle étend en général `IgorCard`).
2. L'ajouter dans `src/ordre.txt`.
3. L'enregistrer dans `src/shared/register.js` : `define("igor-<nom>-card", Classe, "Igor · nom", "Ce qu'elle montre.")`.
4. L'ajouter dans `test/cartes-attendues.txt`.

## Le banc d'essai

`node cards/test/banc.mjs` charge le fichier livré dans Chromium (Playwright) et vérifie que :

- il se charge sans erreur ;
- les cartes enregistrées sont exactement celles de `test/cartes-attendues.txt`, dans le même ordre ;
- chaque carte se crée ;
- `igor-mapbox-card` et `igor-gps-card` (Igor Explorer) dessinent leur carte avec **le vrai moteur mapbox-gl**.
- dans Igor Explorer : les lieux sont les mêmes dans les deux thèmes (épingles d'Igor, étiquettes de lieux de Mapbox éteintes), l'ancienne palette du thème Igor (monochrome, sans réglage à l'essai), les zooms d'apparition, les pastilles des stations, le prix du carburant, le passage 2D/3D selon le zoom et son verrou, « Essayer la voix » et ses messages (avec le `site-hass.js` du site), le lieu touché (des faits envoyés au site, pas de bulle quand Igor n'a rien à dire, l'ancienne phrase sur un site sans la route ou dans Home Assistant) et Wikipédia par `place/wiki` (« Wikipédia (en anglais) » quand l'article n'existe pas en français).

Les données sont simulées : pas de jeton Mapbox, pas de tuiles (un style vide remplace celui de Mapbox), pas de Home Assistant, aucune requête vers l'extérieur. Le banc prouve que le fichier démarre et que le moteur de carte tourne ; il ne remplace pas un essai sur le vrai matériel (tablette, téléphone, autoradio).

Il lui faut `npm install` dans `cards/` (mapbox-gl, à la version que la carte demande, et maplibre-gl, celle que l'image installe) et Playwright avec Chromium. Les captures vont dans `test/sortie/` (non versionné).

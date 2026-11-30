# Les cartes d'Igor

Toute l'interface d'Igor dans Home Assistant (le mur, Igor Explorer, l'autoradio, les cartes système…) est livrée en **un seul fichier**, `nives/rootfs/opt/nives/frontend/igor-wall.js`. Ce fichier est **fabriqué** : on ne le modifie jamais à la main. Ses sources sont ici, découpées par famille.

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

Les données sont simulées : pas de jeton Mapbox, pas de tuiles (un style vide remplace celui de Mapbox), pas de Home Assistant, aucune requête vers l'extérieur. Le banc prouve que le fichier démarre et que le moteur de carte tourne ; il ne remplace pas un essai sur le vrai matériel (tablette, téléphone, autoradio).

Il lui faut `npm install` dans `cards/` (mapbox-gl, à la version que la carte demande) et Playwright avec Chromium. Les captures vont dans `test/sortie/` (non versionné).

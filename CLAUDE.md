# Igor — règles de travail (à lire en premier)

Ce fichier vaut pour toute session et tout assistant de code (Claude, Igor lui-même, une autre IA).
Les détails techniques de chaque partie sont dans `nives/CLAUDE.md` (add-on et intégration) et `server/CLAUDE.md` (serveur).

## Le projet en bref

Igor est l'assistant de la maison : une IA (un modèle local entraîné pour la domotique, Mistral pour le reste) avec une mémoire, présente partout. Elle est accessible par le fil de discussion, la voix (EAR), le téléphone, la carte, la voiture et le mur. Depuis la 0.69, le cœur d'Igor tourne sur sa propre machine (la même image, lancée par `standalone.sh`) ; l'add-on Home Assistant n'est plus que son « lien » : il installe l'intégration, qui s'appaire au cœur par un code. Le code est rangé ainsi :

| Dossier | Rôle |
|---|---|
| `server/` | le cœur d'Igor (TypeScript) : LLM, mémoire, outils, voix, tâches, préparation des données du modèle local |
| `nives/rootfs/opt/nives/` | l'intégration Home Assistant (Python) : conversation, voix, verrou, voiture, cartes, services |
| `cards/src/` | les cartes de l'interface, par famille : `shared/`, `wall/` (mur), `map/` (Igor Explorer), `car/` (autoradio), `system/` (voir `cards/README.md`) |
| `nives/rootfs/opt/nives/frontend/igor-wall.js` | le fichier de cartes livré, **fabriqué** par `node cards/build.mjs` : ne jamais le modifier à la main |
| `nives/tests/` | les tests Python (`python3 -m pytest -q nives/tests`) |
| `ear/` | l'oreille d'Igor (sans mot d'activation) et le kiosque du mur, sur la VM Hub |

**Une refonte de l'architecture est en cours de conception** (Home Assistant comme cerveau domotique, Igor dans sa propre VM, cartes découpées en modules, service `igor-geo`, VM IA, VM Hub, VM Sandbox). Sa version publique est `docs/ARCHITECTURE.md` ; le document complet (avec la description de la maison) vit hors de ce dépôt public, dans le dépôt privé de travail. Toute nouvelle fonctionnalité doit s'y ranger (voir « Ajouter une fonctionnalité »).

## Langue et ton

- **En français, toujours.** Les réponses, les messages de commit, les PR, le journal des changements et les textes de l'interface.
- **Vouvoyer l'utilisateur, toujours.**
- Faire **des choses simples et sûres**. Si l'on n'est pas sûr qu'une solution fonctionne, le dire, et proposer plutôt un test ou une solution plus simple.
- **Dire ce qui est testé et ce qui ne l'est pas** (banc d'essai, données simulées, vrai matériel).

## Secrets et vie privée (non négociable)

- **Ne jamais demander, afficher, écrire dans le code ni publier** une clé ou un jeton. Cela concerne : Mapbox, TomTom, HERE, CARTO, Cesium, Mistral, Foursquare, PRIM, SNCF, Météo-France, ntfy, le mot de passe d'application Nextcloud, les jetons Home Assistant. L'utilisateur les saisit lui-même dans la page « Réglages d'Igor » du site (les clés d'`igor-geo` dans les réglages de la carte). Le code les lit côté serveur ; ils ne vont jamais à la carte ni au navigateur.
- **Les webhooks de Tasker sont secrets** : ne jamais en écrire l'identifiant.
- Ne pas partager l'adresse e-mail ni d'information personnelle de l'utilisateur vers un service extérieur.
- **Ce dépôt est public** : aucune adresse interne, aucun nom d'appareil personnel, aucune configuration de la maison dans les fichiers versionnés. Les documents de travail (architecture, inventaire, croquis, configuration HA) vont dans le dépôt privé de travail, jamais ici. `livraison/` est local et non versionné : ce qu'on y met se perd avec le conteneur.

## Git et PR

- **Ne jamais fusionner dans `master`** : c'est l'utilisateur qui fusionne. **Jamais de force-push.**
- **Avant chaque envoi, vérifier l'état de la PR de la branche** (`gh api repos/Blend0963/Igor/pulls/<n>`). Si elle est fusionnée : nouvelle branche depuis `origin/master`, nouvelle version, nouvelle PR.
- Une modification = **la version augmentée** (`nives/config.yaml`, et `GPS_CARD_VERSION` dans `cards/src/map/gps-config.js` pour les cartes) et **son entrée dans `nives/CHANGELOG.md`**, en français et écrite pour l'utilisateur (ce qui change pour lui, pas le détail du code).
- **Les cartes** : modifier les morceaux de `cards/src/`, puis `node cards/build.mjs` ; envoyer les sources et le fichier assemblé dans le même commit.
- Avant d'envoyer : `node cards/build.mjs --check`, `node --check nives/rootfs/opt/nives/frontend/igor-wall.js` et `python3 -m pytest -q nives/tests`.

## Interface et cartes

- **Ne pas casser ce qui marche.**
- **L'autoradio** : respecter ses résolutions, 1024×600 et 1280×720.
- **La direction artistique est celle d'Igor** (polices Barlow et Rubik, palette d'Igor). Ne jamais copier l'apparence d'un jeu ou d'une marque existante, même sur demande d'« ambiance ».
- **Pas de Google Maps.** Fonds de carte : Mapbox (jeton dans les options), TomTom, la carte de secours d'Igor.
- Le logo et l'attribution de Mapbox sont masqués par choix de l'utilisateur (`hide_attribution`).
- Pas de chemin de notification pour Tasker.
- Tester les cartes sur le banc d'essai (`node cards/test/banc.mjs` : Playwright avec le vrai moteur `mapbox-gl`) quand c'est possible, captures à l'appui.

## Ajouter une fonctionnalité (y compris en cours de route)

Des fonctionnalités s'ajouteront au fil du temps, y compris des oublis. Pour chacune :

1. **La ranger dans l'architecture** : quelle brique la porte (cœur d'Igor, intégration HA, cartes, `igor-geo`, EAR et Hub, modèle local, infrastructure). Si elle n'entre dans aucune, le signaler au lieu de l'ajouter n'importe où.
2. **La noter dans le journal de bord** (dans le dépôt privé de travail) : ce qui est demandé, où elle va, ce qui reste à faire.
3. **La construire par gros morceaux** (décision de l'utilisateur, 2 décembre 2026) : une seule PR par gros morceau et par dépôt, et un seul déploiement à la fin, plutôt qu'une suite de petites PR. On garde les essais écrits d'abord et une relecture de sécurité indépendante sur l'ensemble avant la PR.
4. **Ne pas grossir les fichiers déjà énormes** quand c'est évitable : une nouvelle partie autonome va dans son propre module ou fichier.

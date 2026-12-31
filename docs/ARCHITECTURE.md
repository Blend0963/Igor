# Igor — l'architecture

La version publique : elle décrit le code et la direction prise, pas une maison en particulier. Aucune adresse, aucun nom d'appareil, aucun réglage personnel n'a sa place ici (voir `CLAUDE.md`).

Deux parties : **aujourd'hui** (ce qui est dans ce dépôt et qui tourne) et **la cible** (la refonte en cours). Toute nouvelle fonctionnalité se range dans une brique de la cible.

---

## 1. Les principes

1. **Home Assistant est le cerveau domotique, pas l'hébergeur de tout.** Il garde les appareils, les intégrations, les automatisations, les tableaux de bord. Le reste en sort.
2. **Igor est un seul assistant, avec plusieurs portes d'entrée.** Le fil de discussion, la voix de la maison, le téléphone, la carte, la voiture, le mur : tout parle au même cœur, avec la même mémoire et le même fil. Une porte d'entrée ne contient pas d'intelligence, elle transmet.
3. **Une brique = un rôle = un dossier.** On peut mettre à jour, redémarrer ou déboguer une brique sans toucher aux autres.
4. **Le plus local possible.** Le modèle local répond à ce qu'il sait faire ; le modèle distant seulement pour le reste, et rien de sensible n'y part sans raison.
5. **Lisible par n'importe quelle IA en cinq minutes.** `AGENTS.md` à la racine, un fichier d'explication par brique.
6. **Sécurisé par défaut.** Aucun secret dans le code ; chaque machine ne voit que ce dont elle a besoin.

---

## 2. Aujourd'hui

Tout est livré dans **un add-on Home Assistant** :

```
 Home Assistant
 ┌──────────────────────────────────────────────────────────────┐
 │  l'add-on Igor                                               │
 │  ┌────────────────────────┐   ┌───────────────────────────┐  │
 │  │ le cœur (server/)      │   │ la mémoire                │  │
 │  │ LLM, outils, voix,     │◄─►│                           │  │
 │  │ tâches                 │   └───────────────────────────┘  │
 │  └───────────▲────────────┘                                  │
 │              │                                               │
 │  ┌───────────┴────────────┐   ┌───────────────────────────┐  │
 │  │ l'intégration (nives/) │   │ les cartes (cards/)       │  │
 │  │ conversation, voix,    │◄─►│ mur, Igor Explorer,       │  │
 │  │ verrou, voiture, cartes│   │ autoradio, système        │  │
 │  └────────────────────────┘   └───────────────────────────┘  │
 └──────────────────────────────────────────────────────────────┘
        ▲
        │ Assist
 ┌──────┴─────────────────┐
 │ l'oreille (ear/)       │  sur une autre machine : écoute sans mot
 │ et le kiosque du mur   │  d'activation, écran du mur
 └────────────────────────┘
```

| Dossier | Brique | Langage | Tests |
|---|---|---|---|
| `server/` | le cœur d'Igor : LLM, mémoire, outils, voix, tâches, préparation des données du modèle local | TypeScript | `npm test` dans `server/src/home-mind-server` |
| `nives/rootfs/opt/nives/` | l'intégration Home Assistant : conversation, voix, verrou, voiture, services, et tout ce qui sert les cartes (lieux, sentiers, transports, souvenirs) | Python | `python3 -m pytest -q nives/tests` |
| `cards/` | les cartes de l'interface, en modules par famille, assemblées en un seul fichier | JavaScript | `node cards/build.mjs --check`, `node cards/test/banc.mjs` |
| `ear/` | l'oreille d'Igor et le kiosque du mur | Python, shell | — |
| `nives/` (le reste) | l'emballage de l'add-on : image, services, options, journal des changements | — | — |

### Les cartes

Une cinquantaine de cartes Lovelace, livrées en un seul fichier que Home Assistant charge sur chaque page. Les sources sont rangées par famille :

```
cards/src/
  shared/   l'en-tête, les outils communs, la carte de base, l'enregistrement des cartes
  wall/     le mur et ses cartes (météo, horloge, réveil, musique, journal, banque…)
  map/      Igor Explorer (igor-gps-card) et la carte Mapbox
  car/      l'autoradio : conduite, guidage, télémétrie, diagnostic, trajets, réglages
  system/   Docker, Proxmox, réseau, Wi-Fi, DNS, alertes
```

`cards/build.mjs` les met bout à bout, dans l'ordre de `cards/src/ordre.txt`, et écrit `nives/rootfs/opt/nives/frontend/igor-wall.js`. Ce fichier est fabriqué : on ne le modifie pas à la main. Le détail est dans `cards/README.md`.

---

## 3. La cible

Le cœur d'Igor quitte Home Assistant pour sa propre machine. Home Assistant garde une intégration mince, qui relaie.

```
                       ┌──────────────── Internet ────────────────┐
                       │   le modèle distant · les API de cartes  │
                       └───────────────▲──────────────────────────┘
                                       │ sortant seulement
  HOME ASSISTANT                 MACHINE IGOR (conteneurs)
  ┌───────────────────────┐      ┌─────────────────────────────────────┐
  │ Home Assistant        │◄────►│ igor-core   le cerveau : fil, outils,│
  │  + intégration Igor   │ API  │             routeur LLM, tâches      │
  │    (mince)            │      │ memory      la mémoire               │
  │  + cartes Igor        │      │ igor-geo    cartes, lieux, trajets,  │
  └───────────────────────┘      │             transports, souvenirs    │
           ▲                     └──────────────▲──────────────────────┘
           │ Assist                             │ API compatible OpenAI
  MACHINE HUB                    MACHINE IA
  ┌───────────────────────┐      ┌─────────────────────────────────────┐
  │ l'oreille, le son     │      │ le modèle local et son entraînement │
  └───────────────────────┘      └─────────────────────────────────────┘

  LE MUR : un petit ordinateur à côté de l'écran, un navigateur plein écran.
  L'ATELIER (sandbox) : une machine isolée où Igor teste du code. Elle n'a
  aucun secret et ne voit pas la maison.
```

### Les briques

| Brique | Rôle | D'où elle vient |
|---|---|---|
| `igor-core` | Le cerveau. Une seule API pour toutes les portes d'entrée (texte, voix, fils, mémoire, tâches). Le **fil unique** : chaque message entre dans le même fil, avec sa porte d'entrée et son contexte. Le **routeur LLM** : le modèle local d'abord pour la domotique, le modèle distant pour raisonner, chercher, écrire ; une règle écrite dit ce qui ne part jamais vers l'extérieur. Les outils et les tâches. | l'actuel `server/` |
| `memory` | La mémoire, dans son propre conteneur, ses données dans un volume à part : c'est elle qu'on sauvegarde en premier. Faits, préférences, souvenirs de conversation. | l'actuelle mémoire de l'add-on |
| `igor-geo` | Cartes et trajets : lieux, sentiers, lignes de transport, souvenirs, itinéraires, trafic, « Partir à l'heure ». Une petite API, ses bases dans un volume, ses clés dans ses secrets. | extrait de l'intégration `nives` |
| `ha-integration` | L'intégration Home Assistant, **mince** : agent de conversation, voix, capteurs, services, verrou, et un relais vers `igor-core` et `igor-geo` (les cartes continuent de parler à Home Assistant : un seul point d'entrée, une seule authentification). | l'actuelle `nives`, allégée |
| `cards` | L'interface, en modules par famille, assemblée en un fichier. | fait (voir §2) |
| `ear` et le hub | La voix et le son de la maison : l'écoute sans mot d'activation, le son, les priorités entre sources (alarme, appel, Igor qui parle, musique). | l'actuel `ear/` |
| `local-model` | Le modèle local : son service (API compatible OpenAI) et son entraînement. Les fichiers de modèle ne vont jamais dans Git. | l'actuel `train/` du serveur |
| `infra` | Ce qui fait tourner le reste : fiches des machines, fichiers compose, sauvegardes, runbooks. Sa partie propre à une maison reste hors de ce dépôt public. | à écrire |
| l'atelier (sandbox) | Là où Igor développe : il y exécute des commandes et teste du code, sans secret et sans accès à la maison. | à créer |

### Le site d'Igor et les applications

`igor-core` sert aussi **le site d'Igor** : la porte par laquelle les navigateurs (derrière un portail d'identité) et les applications Android (téléphone, tablette, autoradio) atteignent Igor et, à travers lui, la maison. Les applications ne parlent jamais à Home Assistant directement : chaque appareil est appairé, signe ses requêtes avec une clé qui ne le quitte pas, et son **rôle** dit ce qu'il lit, ce qu'il commande et ce qu'il reçoit. Le site est aussi le seul client d'`igor-geo`.

Depuis la 0.67 :

- **L'autoradio passe par le site.** L'application de la voiture lit le véhicule (OBD) et envoie ses mesures, ses trajets, ses défauts et les gestes du carnet d'entretien au site, qui les relaie à Home Assistant. Ce qui ne doit pas se perdre attend dans une file sur l'appareil et n'est fait qu'une fois (chaque élément a son identifiant). Seul un rôle marqué « véhicule » a ces routes ; le site ne garde rien du direct. À la fin d'un trajet, il range son relevé (une ligne par seconde, sans position), les codes vus et les moments notés, par personne et pour deux ans : c'est la santé de la voiture et le dossier du garagiste, fabriqué sur le téléphone.
- **Les mises à jour se lancent depuis l'application**, pour un appareil administrateur confirmé seulement, en deux temps : préparer (le site dit exactement ce qui sera installé et rend un jeton à usage unique), puis confirmer. Pour Home Assistant, le site appelle l'installation des mises à jour que l'appareil a vues. Pour Igor, il ne fait que **déposer une demande** (un identifiant et une version validée) dans un dossier partagé ; c'est un petit service de la machine, hors du conteneur, qui télécharge, redémarre, vérifie la santé et revient en arrière si besoin. Le site n'a ni Docker ni accès à la machine. Aucun autre chemin n'installe une mise à jour : ni les commandes ordinaires du site, ni un tour d'Igor venu d'un appareil.
- **Le lieu touché sur la carte** : la carte envoie des faits sur le lieu, jamais une consigne ; Igor calcule ce qu'il sait d'utile (horaires, prochains départs, prix du carburant, pluie…) et ne dit une phrase que s'il a quelque chose à dire.

Ce qui est propre à une maison (les entités du carnet, l'identifiant du relais, les rôles) vit dans des fichiers de données de la machine, jamais dans ce dépôt.

### Les étapes

Chacune est indépendante, testable et réversible.

| # | Étape | Résultat |
|---|---|---|
| 1 | Le dépôt lisible : `AGENTS.md`, ce document, les cartes en modules | **fait** ; rien ne change en service |
| 2 | Le cœur d'Igor et la mémoire dans leur propre machine ; l'add-on reste en secours, puis est retiré | Home Assistant et Igor indépendants |
| 3 | `igor-geo` extrait de l'intégration ; l'intégration devient mince | Home Assistant allégé |
| 4 | Le modèle local et le son sur deux machines distinctes ; le mur sur son propre petit ordinateur | un plantage du modèle ne coupe ni le son ni le mur |
| 5 | Le fil unique et le routeur LLM : toutes les portes d'entrée sur la même API | « un seul Igor, partout » |
| 6 | Secrets chiffrés, règles réseau, runbooks | sécurisé, restaurable, documenté |
| 7 | L'outil développeur d'Igor, branché sur l'atelier | Igor entretient le système lui-même |

---

## 4. Igor développeur : les garde-fous

À terme, Igor fait lui-même les modifications, dans son atelier. Les règles, non négociables :

1. **Igor ne fusionne jamais.** Il écrit sur une branche et ouvre une demande de fusion ; l'utilisateur relit et fusionne.
2. **L'atelier n'a aucun secret** : ni clé d'API, ni jeton, ni mot de passe. Les tests tournent sur des données simulées.
3. **L'atelier ne voit pas la maison** : un code mal écrit, ou un texte piégé lu sur le web, ne peut rien y faire.
4. **Les tests sont obligatoires** : pas de demande de fusion sans tests verts.
5. **Tout est tracé** : chaque commande lancée par Igor est journalisée.
6. **`AGENTS.md` et `CLAUDE.md` sont sa règle du jeu**, la même que pour tout assistant de code.

---

## 5. Où ranger une nouvelle fonctionnalité

| Elle concerne | Elle va dans | Aujourd'hui |
|---|---|---|
| Comprendre, répondre, se souvenir, un outil, une tâche | `igor-core` | `server/` |
| Un lieu, un trajet, un transport, un fond de carte, une donnée géographique | `igor-geo` | `nives/rootfs/opt/nives/` (modules de carte) |
| Une entité, un service, le verrou, la conversation dans Home Assistant | `ha-integration` | `nives/rootfs/opt/nives/` |
| Ce qu'on voit et touche | `cards` | `cards/src/<famille>/` |
| Écouter, parler, le son de la maison | `ear` et le hub | `ear/` |
| Le modèle local | `local-model` | `server/src/home-mind-server/src/train/` (préparation des données) |

Si elle n'entre dans aucune brique : le signaler, ne pas l'ajouter n'importe où.

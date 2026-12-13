# Les pièces d'Igor — contrat v1 (figé)

Une réponse d'Igor sur un écran (le mur, un fil du site, le téléphone, la tablette) peut porter, en plus de son
texte, une **composition** : des **pièces** (une météo, une question, des appareils, une carte…) et des
**boutons de suite**. Ce document est le contrat commun entre le cœur d'Igor et les écrans qui les dessinent.
Les exemples valides sont dans `server/src/home-mind-server/src/pieces/exemples/` (un par type construit),
vérifiés par un essai.

Principe : **le modèle choisit, le serveur remplit.** Le modèle ne désigne que des choses (`ref`) ; les valeurs
(`donnees`) sont lues par le serveur. Un bouton qui agit ne porte jamais une commande, seulement un **jeton**.

## 1. La composition

```
Composition = {
  v: 1,
  phrase: texte ≤ 300,            // ce qu'Igor dit ou affiche au-dessus des pièces
  pieces: PieceIgor[],            // 3 au plus sur le mur, 6 ailleurs
  suite: Bouton[],                // 4 au plus : les boutons sous la réponse
  question?: id d'une pièce       // la pièce « question » qui attend une réponse
}
```

Toutes les formes sont **strictes** : une clé inconnue fait refuser l'objet. Un texte trop long est coupé à sa
borne. Les textes sont nettoyés côté serveur (balises, caractères invisibles et de mise en sens retirés).

## 2. Une pièce

```
PieceIgor = {
  id: "p" + 10 lettres ou chiffres,
  type: un des types du § 4 (l'ancien nom "carte" est relu "vignette"),
  sorte: "native" | "composee" | "question",
  titre?: texte ≤ 60,
  ref: objet,                     // écrit par le modèle, relu type par type
  donnees: objet,                 // écrit par le serveur seulement
  boutons?: Bouton[] ≤ 4,
  vit_jusqua?: ms,                // les boutons ⚡ ou la question ne valent plus après
  cout?: { niveau: 1 | 2, centimes ≥ 0 }   // 1 : sans modèle ; 2 : composé par Igor
}
```

La **sorte** donne l'étiquette de la pièce : `native` (une pièce d'Igor remplie par le serveur, étiquette
verte), `composee` (faite des mots d'Igor : texte, tableau, graphique de valeurs, formulaire, recette ;
turquoise), `question` (ambre).

## 3. Les boutons

```
Bouton = {
  id: "b" + 1 à 16 lettres ou chiffres,
  libelle: texte ≤ 40,
  genre: "action" | "demande" | "local" | "ouvrir",
  jeton?: 22 caractères base64url,     // obligatoire pour "action"
  texte?: texte ≤ 200,                 // obligatoire pour "demande"
  cible?: objet de 6 clés au plus       // "local" et "ouvrir"
}
```

- **⚡ action** : touché, l'écran envoie `POST …/pieces/agir {jeton}` (§ 6). Rien d'autre.
- **✦ demande** : touché, l'écran envoie `texte` comme le message suivant de la personne.
- **local** : l'écran agit seul, sans le serveur (changer le lieu d'une météo : `cible.lieu`).
- **ouvrir** : l'écran ouvre une de ses vues (`cible.ecran`, par exemple `explorer`).

## 4. Les types de la v1

Construits (un résolveur remplit `donnees`) :

| type | sorte | `ref` | `donnees` |
|---|---|---|---|
| `meteo` | native | `{lieu: "maison" (défaut) \| "zone.<id>", quand?: "maintenant" \| "demain" \| "AAAA-MM-JJ"}` | `{etat: "ok" \| "indisponible", lieu: {id, nom}, meteo?, quand, lieux: [{id, nom}]}` |
| `explorer` | native | `{centre: "maison" (défaut) \| {recherche} \| {lieu}, calque?: "transports"}` | `{centre: {lat, lon} au centième \| null, zoom, maison, recherche?, lieu?, calque?}` |
| `appareils` | native | `{piece?: area_id, type?: domaine, entites?: [ids]}` | `{appareils: [{entite, nom, etat, domaine, jeton?}]}` (12 au plus, ceux que l'écran lit) |
| `commandes` | native | `{}` | `{lignes: [{entite, nom, service, avant?, apres?, ok}]}` ; bouton « Annuler » 30 s |
| `vignette` | native | `{id: "c<n>"}` (le catalogue des cartes du rôle) | `{config}` |
| `question` | question | `{question, choix: [{texte, detail?, valeur?}] 2..6, multiple?}` | `{}` |
| `formulaire` | composee | `{titre?, champs: [{nom, libelle, genre: choix \| nombre \| tuiles, options?, min?, max?, pas?, valeur?}] ≤ 4, action?}` | `{}` |
| `graphique-valeurs` | composee | `{type: line \| bar \| area \| stacked \| pie, title?, unit?, labels, series: [{name, data}]}` | `{}` |
| `texte` | composee | `{titre?, corps ≤ 1500}` | `{}` |
| `tableau` | composee | `{titre, colonnes ≤ 8, lignes ≤ 50}` | `{}` |
| `onglet` | native | `{onglet}` : un des 15 onglets du mur (`ONGLETS_MUR` : maison, homelab, explorer, musique, meteo, agenda, notes, rappels, fils, memoire, sante, sport, couts, reglages, pages) | `{onglet}` ; le mur ouvre la grande fenêtre de l'onglet (`window.igorMur.ouvrirOnglet`) au lieu d'une fenêtre de texte |
| `minuteur`, `calculatrice`, `camera`, `homelab`, `graphique`, `recette` | | voir `pieces/schema.ts` `REFS` ; `calculatrice` se calcule dans la page (petit analyseur, sans `eval`) | `{}` |

Déclarés, pas encore construits : `musique`, `bibliotheque`, `enceintes`, `morceau`, `agenda`, `taches`,
`courses`, `page` (https seulement), `suivi`, `passages`. Leur `ref` est déjà relu ; le serveur répond « Cette
pièce n'est pas encore disponible. » et l'écran montre « Cette pièce n'existe pas encore ici ».

Règles :
- **La météo est celle du lieu fixé par le serveur** (la maison par défaut, une zone de Home Assistant par sa
  position), lue par la météo d'Igor ; jamais une entité `weather.*` choisie par le modèle. Quand le service ne
  répond pas, `donnees.etat` vaut `indisponible` et l'écran montre « La météo ne répond pas » avec
  « Réessayer » (`GET …/pieces/meteo?lieu=`, sur le mur `…/toile/meteo?lieu=`).
- **Une carte est la vraie carte** (`explorer`) ; une pièce `texte` ou `tableau` faite de caractères de dessin
  (cadres, flèches, bloc de code) est refusée.

## 5. L'en-tête `X-Igor-Pieces`

Un écran annonce les types qu'il sait dessiner : `X-Igor-Pieces: meteo,question,appareils,…` (types connus
seulement, 40 au plus). Sans cet en-tête, le tour n'a aucun outil de pièce et la réponse n'a pas de
composition. Il est lu par `POST /toile/demander` (le mur), `POST …/igor/ask` (site et applications, tour écrit
ou dit à la voix) et `POST …/fils/:id/message`. Pour un tour dit à la voix (`voix: true`, ou l'autoradio) qui
revient avec une composition, `answer` est la `phrase` de la composition : la voix ne lit qu'elle. La composition revient dans `composition` (réponse de `/igor/ask`,
événement `fin` du flux d'un fil, et `messages[].composition` à la relecture d'un fil).

## 6. Les jetons d'action et `POST /pieces/agir`

Un jeton fait 128 bits, vit 2 minutes (30 s pour « Annuler »), en mémoire du cœur seulement ; il est lié à
l'acteur qui l'a reçu (la personne du site, l'appareil, le mur) et sert une fois, ou plusieurs pour un
bouton « répétable » (basculer un appareil).

`POST /site/api/pieces/agir`, `/site/app/pieces/agir`, `/site/app/mur/api/pieces/agir` — corps
`{jeton, confirme?: true}` (1 Ko). À chaque toucher, le serveur revérifie : l'acteur, la clé du mur (`on`), le
droit du rôle **recalculé maintenant**, puis, pour une action lourde (redémarrer ou arrêter une machine, couper
une interface ou une passerelle, supprimer ou désactiver une règle, une serrure, l'alarme, le portail, le
garage), répond `{ok: false, confirmer: "Ouvrir « … » ?"}` sans rien faire : l'écran pose la question et
renvoie le même jeton avec `confirme: true`.

**Jetons « avec valeur »** (feuille d'options du mur, 0.90.0 ; `pieces/agir-valeur.ts`) : délivrés par
`GET /site/app/mur/api/toile/options?e=<entité>`, jamais proposés au modèle, liés au mur, à l'entité, au service,
à la clé et aux bornes ; le corps devient `{jeton, valeur}`. Clés en liste fermée : `brightness_pct` 1-100,
`color_temp_kelvin` dans les bornes de l'entité, `rgb_color` 3 × 0-255, `percentage` 0-100, `preset_mode` parmi
ceux de l'entité, `position` 0-100, `volume_level` 0-1, `temperature` dans les bornes du thermostat. Valeur
absente sur un jeton à valeur, ou présente sur un autre : 400. Jamais sur une cible lourde.

**Commander le mur d'ailleurs** (0.90.0) : l'outil `mur_afficher` (propriétaire seul, chez lui, clé du mur en
place) publie sur le mur un onglet ou une pièce d'une liste fermée (jamais question, formulaire, fiche, commandes
ni vignette), vide le mur, éteint ou rallume son écran ; Igor dit pourquoi quand il ne peut pas.

Réponses : `{ok: true, message?, etats: [{entite, etat}]}` ; erreurs `{ok: false, error}` : 400 `requête
refusée`, 401, 403 (`not allowed`, `clé absente`), 404 `bouton périmé`, 429 `too soon` (30 par minute),
502 `maison injoignable`.

## 7. Rendu

- Tout texte venu du serveur est posé en **texte** (`textContent`), jamais en HTML.
- La taille suit la variable CSS `--igor-zoom` de l'écran.
- La direction artistique est celle d'Igor (Barlow, Rubik, sa palette) ; étiquettes : native en vert,
  composée en turquoise, question en ambre.
- Un type inconnu de l'écran : « Cette pièce n'existe pas encore ici ».
- Les blocs ```` ```chart ```` et ```` ```sondage ```` du texte restent acceptés ; le serveur les recopie aussi en
  pièces `graphique-valeurs` et `question` (un sondage de plus de 6 choix reste en texte).
- La question attend 1 minute : « la troisième », « oui », le nom d'un choix, dits ou tapés sur le même écran,
  y répondent.

## 8. Ajouter un type (autres équipes)

Côté cœur : déclarer le type et son `ref` dans `pieces/schema.ts` (`TYPES_PIECES`, `REFS`), écrire un
résolveur `async (ref, ctx) => Resolution` et l'enregistrer au démarrage par `enregistrerResolveur(type, …)`
(`pieces/resolveurs.ts`) ; une action ⚡ nouvelle s'enregistre par `enregistrerActionPiece(nom, {permis,
executer, cible?})` (`pieces/agir.ts`). Côté écran : un élément dans son propre fichier de
`cards/src/shared/pieces/` (cité dans `cards/src/ordre.txt` avant `shared/pieces/fabriquer.js`), puis
`IgorPieces.enregistrer(type, fabrique)` (dans `fabriquer.js`, ou de n'importe quel morceau chargé après lui) ;
`fabrique(piece, hass, ctx)` rend un élément, au mieux avec `setPiece(piece, ctx)`, `resume()` (le résumé de
l'écran donné au modèle), `etats(liste)` (les états relus après une action ⚡) et `local(cible)` (un bouton
« local »). `ctx` : `{agir: url, meteo(lieu): url, envoyer(texte), ouvrir?(cible)}`. Les types enregistrés partent
seuls dans `X-Igor-Pieces` sur le mur (`IgorPieces.types()`) ; le fil du site a sa liste (`PIECES_TYPES` dans
`public/site/fils.js`). Ajouter un exemple dans `pieces/exemples/` : `cards/test/pieces.mjs` dessine chacun.

## 9. Ce que dessinent les écrans (phase A)

- **Le mur** (`<igor-toile>`) : tous les types construits sauf `explorer` (repli, avec ses boutons) ; les
  pièces calculatrice, minuteur, tableau et texte gardent leur taille de mur.
- **Un fil du site** (`<igor-composition>`, paquet de cartes chargé à la demande) : `meteo`, `question`,
  `formulaire`, `texte`, `graphique-valeurs`, `commandes`, `appareils`, `recette`. Les boutons ✦ et la question
  ne répondent que dans la dernière réponse.
- L'ancien plan plat de la toile (`{type, …champs}`, `carte` avec `config`) reste lu.

# igor-geo

Les cartes et les trajets d'Igor, hors de Home Assistant (conception : dépôt privé de travail, `architecture/2026-12-03-igor-geo-explorer-socle.md`).

- Un serveur aiohttp (`python3 -m igor_geo`), derrière le site d'Igor : seul le site lui parle, avec un secret partagé (`X-Igor-Geo-Key`), le niveau du rôle (`X-Igor-Geo-Level` : `carte`, `tout`, `site`) et qui demande (`X-Igor-Geo-Who`) ; pour les lieux gardés (`/geo/saved`), la personne à qui ils sont (`X-Igor-Geo-Owner` : son nom en UTF-8 encodé en base64url, sans « = » ; l'utilisateur connecté au site, ou le propriétaire d'un appareil personnel, rôle avec `phone: "tout"`), pour qu'ils soient les mêmes sur le site et sur son téléphone. Les autres appareils (mur, autoradio) gardent leurs propres lieux (`device:<id>`) ; une clé de personne n'est jamais tirée de `X-Igor-Geo-Who`.
- Les adresses d'Explorer `/api/nives/*` deviennent `/geo/*` ; les services `nives.*` deviennent `POST /geo/call/<nom>`, avec les mêmes données et les mêmes réponses.
- Les modules purs de l'intégration (`nives/rootfs/opt/nives/*.py`, sans Home Assistant) sont importés depuis `/opt/nives` dans l'image.
- Données : `GEO_DATA` (`/data/geo` par défaut) : `geo.env` (les clés, droits 600, jamais versionné), `options.json` (position de la maison, plafond HERE…), les bases SQLite.
- Les styles de carte servis (TomTom 3D, carte de secours, cartes hors ligne) donnent des adresses sous le préfixe que le site indique dans `X-Igor-Geo-Base` (`/geo/` sinon) : un chemin (`/site/geo/`), complété par `X-Forwarded-Proto` et `X-Forwarded-Host` s'ils sont là, ou une adresse complète. MapLibre lit ces adresses dans ses « workers » : mieux vaut une adresse complète.
- Seul le jeton **public** Mapbox (`pk.`) est donné à la carte ; les autres clés ne sortent jamais.
- Itinéraire (`route`) : TomTom, sinon HERE, sinon Mapbox (le jeton secret s'il est là, sinon le jeton public, présenté avec l'adresse du site en `Referer` quand le site donne une adresse complète dans `X-Igor-Geo-Base`, pour un jeton restreint à cette adresse). Rien de tout cela : `{"enabled": false}`, et la carte prend OSRM.

- Les clés des services (`/geo/internal/keys`, niveau `site` seulement : le site les relaie depuis « Réglages d'Igor », après avoir vérifié le droit) : `GET` → `{"ok": true, "keys": [{"name", "label", "group", "set"}]}`, jamais une valeur ; `POST {"name", "value"}` (`null` ou `""` efface) → `{"ok": true, "name", "set"}`. Liste fermée (`KEY_INFO` dans `core.py`, celle de `cles-geo.sh`), valeur d'au plus 512 caractères sur une ligne, sans caractère de contrôle ni invisible, `mapbox_public_token` en `pk.`, `nextcloud_url` en https ; sinon 400 `{"ok": false, "error"}`. `geo.env` est réécrit sans toucher aux autres lignes (fichier temporaire en mode 600 puis renommage), puis relu à chaud. Le journal dit le nom de la clé et qui, jamais la valeur.

Essais : `python3 -m pytest -q geo/tests`.

# igor-geo

Les cartes et les trajets d'Igor, hors de Home Assistant (conception : dépôt privé de travail, `architecture/2026-12-03-igor-geo-explorer-socle.md`).

- Un serveur aiohttp (`python3 -m igor_geo`), derrière le site d'Igor : seul le site lui parle, avec un secret partagé (`X-Igor-Geo-Key`), le niveau du rôle (`X-Igor-Geo-Level` : `carte`, `tout`, `site`) et qui demande (`X-Igor-Geo-Who`).
- Les adresses d'Explorer `/api/nives/*` deviennent `/geo/*` ; les services `nives.*` deviennent `POST /geo/call/<nom>`, avec les mêmes données et les mêmes réponses.
- Les modules purs de l'intégration (`nives/rootfs/opt/nives/*.py`, sans Home Assistant) sont importés depuis `/opt/nives` dans l'image.
- Données : `GEO_DATA` (`/data/geo` par défaut) : `geo.env` (les clés, droits 600, jamais versionné), `options.json` (position de la maison, plafond HERE…), les bases SQLite.
- Seul le jeton **public** Mapbox (`pk.`) est donné à la carte ; les autres clés ne sortent jamais.

Essais : `python3 -m pytest -q geo/tests`.

"""igor-geo : les cartes et les trajets d'Igor, hors de Home Assistant.

Un petit serveur aiohttp, derrière le site d'Igor (seul à lui parler, avec un
secret partagé). Il reprend les adresses `/api/nives/*` et les services
`nives.*` d'Explorer sous `/geo/*` et `POST /geo/call/<nom>`. Les clés des
services extérieurs restent ici, jamais dans le navigateur ni l'application
(seul le jeton public Mapbox, `pk.`, est donné à la carte).
"""

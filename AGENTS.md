# Igor — pour tout assistant de code

**Les règles de travail sont dans [`CLAUDE.md`](CLAUDE.md). Lisez-le en premier, en entier** : il vaut pour toute session et tout assistant (Claude, Igor lui-même, une autre IA).

Ensuite, selon ce que vous touchez :

| Vous cherchez | Lisez |
|---|---|
| L'architecture : les briques, où va une nouvelle fonctionnalité | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Les cartes de l'interface (mur, Igor Explorer, autoradio, système) | [`cards/README.md`](cards/README.md), puis `cards/src/<famille>/` |
| L'add-on et l'intégration Home Assistant (Python) | [`nives/CLAUDE.md`](nives/CLAUDE.md), puis `nives/rootfs/opt/nives/` |
| Le cœur d'Igor (TypeScript) : LLM, mémoire, outils, voix, tâches | [`server/CLAUDE.md`](server/CLAUDE.md), puis `server/src/home-mind-server/` |
| L'oreille d'Igor et le kiosque du mur | `ear/` |
| Ce qui a changé, version par version | `nives/CHANGELOG.md` |

En trois lignes, ce qui ne se discute pas : **en français et en vouvoyant** ; **aucun secret ni détail de la maison dans ce dépôt public** ; **on ne fusionne jamais dans `master`**, c'est l'utilisateur qui fusionne.

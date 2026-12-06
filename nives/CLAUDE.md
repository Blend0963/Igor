# Igor contributor notes

Igor is an AI assistant for Home Assistant with persistent memory, conversation history, Home Assistant tools, and optional web search (Mistral). Since 0.69 its core runs on a machine of its own (the same image, `standalone.sh`); the add-on is only its « link »: it installs the integration and runs nothing else.

## Layout

- `nives/config.yaml`: Home Assistant add-on metadata. Its only option is `log_level` (no port, no ingress, no server option). The directory name is retained for compatibility with the inherited build layout.
- `nives/Dockerfile`: multi-stage image build for the Node.js server and Shodh memory service.
- `nives/rootfs/`: the add-on's s6 services (`install-integration`, the theme, `ha-restart`; `options-to-env.sh` only passes `log_level` and removes the old `/config/nives/.api_token` files), `usr/local/bin/standalone.sh` (the core on its own machine: Shodh, its watchdog — every 4 h, a Shodh above 512 MB is restarted alone — and the server; `IGOR_VERSION` exported), and the companion Home Assistant integration (`opt/nives/`).
- `server/src/home-mind-server/`: TypeScript API and LLM engine, Home Assistant tools, memory, and conversation history.
- `README.md` and `nives/DOCS.md`: user-facing documentation.

## Development

From `server/src/home-mind-server`:

```sh
npm ci
npm run build
npm test
```

The GitHub Actions workflow runs the server build and tests, then builds amd64 and aarch64 images. Images are published to `ghcr.io/blend0963/mado-{arch}` on pushes to the release branch's target branch and version tags.

## Configuration

The core's settings live in its own store (`/data/reglages.json`, keys in `/data/secrets/`, `server/.../settings/`), set on the site's « Réglages d'Igor » page; `/data/igor.env` only bootstraps (`HA_URL`, `HA_TOKEN`). Supported providers are Mistral, Anthropic, OpenAI (and compatible) and Ollama. Web search is Mistral's `web_search` (the Mistral key); Tavily is gone. Search results are untrusted source material.

The integration pairs with the core by a code (`POST /api/ha/pair`, contract K1): config flow steps `user` and `reconfigure` take `api_url` and `code`, keep `api_token` in the entry's data and keep the options on reconfigure. A 401 from the core raises a repair issue « Igor ne reconnaît pas Home Assistant : refaites l'appairage ». No token file, no `.ack`, no `hassio` discovery step, no memory merge any more.

The companion integration still uses the internal `nives` domain, directory, and discovery identifier for compatibility with the inherited integration layout. User-visible branding is Igor.

## Release checklist

1. Update `version` in `nives/config.yaml` and add a changelog entry.
2. Keep `server/src/home-mind-server/package.json` and its lockfile in sync.
3. Run `npm ci`, `npm run build`, and `npm test`.
4. Verify the add-on image namespace matches `nives/config.yaml` and `.github/workflows/build.yml`.
5. Preserve the AGPL-3.0 license and all required upstream copyright and attribution notices.

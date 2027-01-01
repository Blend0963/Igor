# Igor — Home Assistant add-on
# Bundles the Node.js conversation server + Shodh Memory (Rust) in one container
# Ubuntu 24.04 base required: Shodh needs glibc 2.38+

# -------------------------------------------------------------------
# Stage 1: Download Shodh binary for target architecture
# -------------------------------------------------------------------
# Base images pinned by digest (multi-arch index); Dependabot proposes updates.
FROM ubuntu:24.04@sha256:534baea6a22c03a63003dbc8dbe78fe34bc0d7e595d9a9dc9834884ff530eb55 AS shodh

ARG SHODH_VERSION=v0.2.0
# Every file downloaded into the image is checked against a pinned SHA-256:
# a re-tagged or tampered upstream release fails the build instead of
# shipping. Update a pin together with its version.
ARG SHODH_SHA256_X64="abf2e255355c46ef9333342cc4b58234e032bfe8c4cbbdef81c814cdf58182ed"
ARG SHODH_SHA256_ARM64="8db8765efdb5fb5ac4b9ef4fc014eac329dcfc343bd426fd6c0f7553893e7665"

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Detect architecture at build time (works with both legacy builder and BuildKit)
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && ARCH=$(uname -m) \
    && SHODH_ARCH=$(if [ "$ARCH" = "aarch64" ]; then echo "arm64"; else echo "x64"; fi) \
    && WANT=$(if [ "$ARCH" = "aarch64" ]; then echo "$SHODH_SHA256_ARM64"; else echo "$SHODH_SHA256_X64"; fi) \
    && curl -fsSL "https://github.com/varun29ankuS/shodh-memory/releases/download/${SHODH_VERSION}/shodh-memory-linux-${SHODH_ARCH}.tar.gz" \
       -o /tmp/shodh.tar.gz \
    && verify /tmp/shodh.tar.gz "$WANT" \
    && mkdir -p /tmp/shodh \
    && tar -xzf /tmp/shodh.tar.gz -C /tmp/shodh \
    && cp /tmp/shodh/shodh /usr/local/bin/shodh \
    && chmod +x /usr/local/bin/shodh \
    && rm -rf /tmp/shodh /tmp/shodh.tar.gz
# Pre-seed Shodh's ONNX Runtime cache with a correct libonnxruntime.so symlink.
# Shodh v0.2.0's first-boot download has a bug: it saves libonnxruntime_providers_shared.so
# (~14KB stub) over the main libonnxruntime.so slot, so dlopen panics with
# `expected OrtGetApiBase to be present in libonnxruntime`. Seeding the cache at build time
# with the correct v1.23.2 library + symlink (matching what ort 2.0-rc.11 expects) avoids
# the runtime download + panic cycle and makes first boot clean.
ARG ORT_VERSION=1.23.2
ARG ORT_SHA256_X64="1fa4dcaef22f6f7d5cd81b28c2800414350c10116f5fdd46a2160082551c5f9b"
ARG ORT_SHA256_AARCH64="7c63c73560ed76b1fac6cff8204ffe34fe180e70d6582b5332ec094810241e5c"
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && ARCH=$(uname -m) \
    && ORT_ARCH=$(if [ "$ARCH" = "aarch64" ]; then echo "aarch64"; else echo "x64"; fi) \
    && WANT=$(if [ "$ARCH" = "aarch64" ]; then echo "$ORT_SHA256_AARCH64"; else echo "$ORT_SHA256_X64"; fi) \
    && curl -fsSL "https://github.com/microsoft/onnxruntime/releases/download/v${ORT_VERSION}/onnxruntime-linux-${ORT_ARCH}-${ORT_VERSION}.tgz" \
       -o /tmp/ort.tgz \
    && verify /tmp/ort.tgz "$WANT" \
    && mkdir -p /tmp/ort /root/.cache/shodh-memory/onnxruntime \
    && tar -xzf /tmp/ort.tgz -C /tmp/ort --strip-components=1 \
    && cp /tmp/ort/lib/libonnxruntime.so.${ORT_VERSION} /root/.cache/shodh-memory/onnxruntime/ \
    && cp /tmp/ort/lib/libonnxruntime_providers_shared.so /root/.cache/shodh-memory/onnxruntime/ \
    && ln -s libonnxruntime.so.${ORT_VERSION} /root/.cache/shodh-memory/onnxruntime/libonnxruntime.so \
    && rm -rf /tmp/ort /tmp/ort.tgz

# Pre-download MiniLM-L6-v2 ONNX model (pinned commit, same URLs Shodh uses)
# Saves as model_quantized.onnx matching Shodh's expected filename
ARG MINILM_MODEL_SHA256="b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21"
ARG MINILM_TOKENIZER_SHA256="be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037"
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && mkdir -p /root/.cache/shodh-memory/models/minilm-l6 \
    && curl -fsSL "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/c9745ed1d9f207416be6d2e6f8de32d1f16199bf/onnx/model_quint8_avx2.onnx" \
       -o /root/.cache/shodh-memory/models/minilm-l6/model_quantized.onnx \
    && curl -fsSL "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/c9745ed1d9f207416be6d2e6f8de32d1f16199bf/tokenizer.json" \
       -o /root/.cache/shodh-memory/models/minilm-l6/tokenizer.json \
    && verify /root/.cache/shodh-memory/models/minilm-l6/model_quantized.onnx "$MINILM_MODEL_SHA256" \
    && verify /root/.cache/shodh-memory/models/minilm-l6/tokenizer.json "$MINILM_TOKENIZER_SHA256"

# -------------------------------------------------------------------
# Stage 2: Build the conversation server from vendored source
# -------------------------------------------------------------------
FROM node:22-bookworm-slim@sha256:c3de60bf2f9dd0ac6370e6117950ff62d6e339527e7472301c9c78a017978392 AS builder

WORKDIR /build

# Copy vendored server source (no external git clone needed)
# --ignore-scripts: better-sqlite3 13+ ships N-API prebuilds inside the package
# and needs no install script, but npm ci still invokes node-gyp for it
# (WiseLibs/better-sqlite3#1516) and this image carries no Python/toolchain.
# Nothing else in the tree needs an install script; the require() below fails
# the build if a future dependency ever does.
COPY server/src/home-mind-server/package*.json ./
RUN npm ci --ignore-scripts
COPY server/src/home-mind-server/src ./src
COPY server/src/home-mind-server/tsconfig.json ./
RUN npx tsc

# Production dependencies only
RUN rm -rf node_modules && npm ci --omit=dev --ignore-scripts \
    && node -e "require('better-sqlite3')(':memory:').prepare('select 1 as ok').get()"

# -------------------------------------------------------------------
# Stage 3: Runtime — Ubuntu 24.04 + s6-overlay + Node.js + Shodh
# -------------------------------------------------------------------
FROM ubuntu:24.04@sha256:534baea6a22c03a63003dbc8dbe78fe34bc0d7e595d9a9dc9834884ff530eb55

ARG S6_OVERLAY_VERSION=3.2.0.2
ARG S6_SHA256_NOARCH="6dbcde158a3e78b9bb141d7bcb5ccb421e563523babbe2c64470e76f4fd02dae"
ARG S6_SHA256_X86_64="59289456ab1761e277bd456a95e737c06b03ede99158beb24f12b165a904f478"
ARG S6_SHA256_AARCH64="8b22a2eaca4bf0b27a43d36e65c89d2701738f628d1abd0cea5569619f66f785"
ARG BASHIO_SHA256="d0f0c780c4badd103c00c572b1bf9645520d15a8a8070d6e3d64e35cb9f583aa"

# Prevent interactive prompts
ENV DEBIAN_FRONTEND=noninteractive
# Express and its dependencies run in production mode (no stack traces in answers).
ENV NODE_ENV=production
# The image's version (nives/config.yaml, given by the build), for /api/health in the VM;
# empty when unknown (the server then gives its package's version).
ARG IGOR_VERSION=""
ENV IGOR_VERSION=${IGOR_VERSION}

# Install base packages (xz-utils only for unpacking s6-overlay, removed after)
# osmium-tool + tippecanoe: the offline map's build chain (nives.car_map_update
# cuts the Geofabrik extract into POI with osmium, into vector tiles with
# tippecanoe; both in universe on noble).
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    xz-utils \
    jq \
    openssl \
    openssh-client \
    procps \
    libstdc++6 \
    osmium-tool \
    tippecanoe \
    python3 \
    python3-aiohttp \
    python3-cffi-backend \
    python3-voluptuous \
    && rm -rf /var/lib/apt/lists/*

# Install s6-overlay (detect architecture at build time), checked before unpacking
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && ARCH=$(uname -m) \
    && S6_ARCH=$(if [ "$ARCH" = "aarch64" ]; then echo "aarch64"; else echo "x86_64"; fi) \
    && WANT=$(if [ "$ARCH" = "aarch64" ]; then echo "$S6_SHA256_AARCH64"; else echo "$S6_SHA256_X86_64"; fi) \
    && curl -fsSL "https://github.com/just-containers/s6-overlay/releases/download/v${S6_OVERLAY_VERSION}/s6-overlay-noarch.tar.xz" -o /tmp/s6-noarch.tar.xz \
    && curl -fsSL "https://github.com/just-containers/s6-overlay/releases/download/v${S6_OVERLAY_VERSION}/s6-overlay-${S6_ARCH}.tar.xz" -o /tmp/s6-arch.tar.xz \
    && verify /tmp/s6-noarch.tar.xz "$S6_SHA256_NOARCH" \
    && verify /tmp/s6-arch.tar.xz "$WANT" \
    && tar -C / -Jxpf /tmp/s6-noarch.tar.xz \
    && tar -C / -Jxpf /tmp/s6-arch.tar.xz \
    && rm -f /tmp/s6-*.tar.xz \
    && apt-get purge -y --auto-remove xz-utils

# Node.js: the very binary the server was built and tested with in stage 2
# (same version, same ABI for better-sqlite3's prebuilt module), instead of a
# `curl | bash` installer. The version check fails the build if it cannot run.
COPY --from=builder /usr/local/bin/node /usr/local/bin/node
RUN node --version

# Install bashio (HA add-on helper library), checked before unpacking
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && curl -fsSL https://github.com/hassio-addons/bashio/archive/refs/tags/v0.16.2.tar.gz -o /tmp/bashio.tar.gz \
    && verify /tmp/bashio.tar.gz "$BASHIO_SHA256" \
    && tar -xzf /tmp/bashio.tar.gz \
    && mv bashio-0.16.2/lib /usr/lib/bashio \
    && ln -s /usr/lib/bashio/bashio /usr/bin/bashio \
    && rm -rf bashio-0.16.2 /tmp/bashio.tar.gz

# Copy Shodh binary and pre-downloaded MiniLM-L6-v2 model from stage 1.
# ONNX Runtime is NOT pre-shipped — see stage 1 note above.
COPY --from=shodh /usr/local/bin/shodh /usr/local/bin/shodh
COPY --from=shodh /root/.cache/shodh-memory /root/.cache/shodh-memory

# Copy built server from stage 2
WORKDIR /opt/nives
COPY --from=builder /build/dist ./dist
COPY --from=builder /build/node_modules ./node_modules
COPY --from=builder /build/package.json ./

# The thread panel: plain static files served by the server, no build step.
COPY server/src/home-mind-server/public ./public

# Copy s6-overlay service definitions and scripts
COPY nives/rootfs /

# igor-geo: the maps and trips service (python3 -m igor_geo), run as its own
# container from this same image on Igor's VM; it imports the integration's
# pure map modules from /opt/nives (GEO_NIVES_DIR). Not started in the add-on.
COPY geo/igor_geo /opt/igor-geo/igor_geo
ENV PYTHONPATH=/opt/igor-geo

# The intercom (python3 -m igor_interphone, started by the server for each door opening:
# server/.../src/interphone/lanceur.ts). Its libraries are pure Python wheels and one source
# archive, each pinned by checksum and unpacked without pip; `cryptography` is newer than
# Ubuntu's (the intercom library needs >= 42) and uses the system's cffi backend.
# aiphone-jo is an unofficial library (MIT): https://github.com/gclem/aiphone-jo-lib
ARG AIPHONE_JO_COMMIT=3c39d8eb4a48937937d56e150867a9207281a9f9
ARG AIPHONE_JO_SHA256="c54b68be95c6246d387717e62d0b9ada2a30c4ae84499ddf8182213b62c6cdf3"
ARG AIOMQTT_URL="https://files.pythonhosted.org/packages/01/9e/5089fa596220bf0dc73deeb23db27904e4b3504986caf08571f6f5cb84a8/aiomqtt-2.5.1-py3-none-any.whl"
ARG AIOMQTT_SHA256="fd58c3593160e4d475d90ce911cdfc4239cd64de96b0ba22edf6c86bd7afa278"
ARG PAHO_URL="https://files.pythonhosted.org/packages/bf/af/fea4b0ee14cee6149f18d180430a14be0963b9a4fbc7875421a7de75f831/paho_mqtt-2.2.0-py3-none-any.whl"
ARG PAHO_SHA256="3243630f7c2b05f71d1de8c6f59865eb04d3a59ae8c866e92377faed6753db4d"
ARG CRYPTO_URL_X86_64="https://files.pythonhosted.org/packages/80/8f/a699c0a3342b6768ea37952b741634fc60bf541ded9da81ab92daba1f41a/cryptography-51.0.1-cp311-abi3-manylinux_2_28_x86_64.whl"
ARG CRYPTO_SHA256_X86_64="da039a0be9bf0d9f45d9993dc73335791f254049fb0acedf83b8af86d6dd99d4"
ARG CRYPTO_URL_AARCH64="https://files.pythonhosted.org/packages/31/5f/e52f9ec2a834bf8ce6e33e186bed4fcfce784a62d2cdca8d6e7c297d71c9/cryptography-51.0.1-cp311-abi3-manylinux_2_28_aarch64.whl"
ARG CRYPTO_SHA256_AARCH64="ebbced27e4707c8871ba65533b3375a2686592f14a5e928d8006ecce8d548c95"
COPY interphone/igor_interphone /opt/igor-interphone/igor_interphone
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && ARCH=$(uname -m) \
    && CRYPTO_URL=$(if [ "$ARCH" = "aarch64" ]; then echo "$CRYPTO_URL_AARCH64"; else echo "$CRYPTO_URL_X86_64"; fi) \
    && CRYPTO_SHA=$(if [ "$ARCH" = "aarch64" ]; then echo "$CRYPTO_SHA256_AARCH64"; else echo "$CRYPTO_SHA256_X86_64"; fi) \
    && mkdir -p /opt/igor-interphone/vendor /tmp/interphone \
    && curl -fsSL "$AIOMQTT_URL" -o /tmp/interphone/aiomqtt.whl \
    && curl -fsSL "$PAHO_URL" -o /tmp/interphone/paho.whl \
    && curl -fsSL "$CRYPTO_URL" -o /tmp/interphone/cryptography.whl \
    && curl -fsSL "https://github.com/gclem/aiphone-jo-lib/archive/${AIPHONE_JO_COMMIT}.tar.gz" -o /tmp/interphone/lib.tar.gz \
    && verify /tmp/interphone/aiomqtt.whl "$AIOMQTT_SHA256" \
    && verify /tmp/interphone/paho.whl "$PAHO_SHA256" \
    && verify /tmp/interphone/cryptography.whl "$CRYPTO_SHA" \
    && verify /tmp/interphone/lib.tar.gz "$AIPHONE_JO_SHA256" \
    && for w in aiomqtt paho cryptography; do python3 -m zipfile -e "/tmp/interphone/$w.whl" /opt/igor-interphone/vendor; done \
    && tar -xzf /tmp/interphone/lib.tar.gz -C /tmp/interphone \
    && cp -r "/tmp/interphone/aiphone-jo-lib-${AIPHONE_JO_COMMIT}/src/aiphone_jo" /opt/igor-interphone/vendor/aiphone_jo \
    && cp "/tmp/interphone/aiphone-jo-lib-${AIPHONE_JO_COMMIT}/LICENSE" /opt/igor-interphone/vendor/aiphone_jo/LICENSE \
    && rm -rf /tmp/interphone \
    && PYTHONPATH=/opt/igor-interphone:/opt/igor-interphone/vendor python3 -c "import aiohttp, aiomqtt, cryptography, aiphone_jo, igor_interphone.__main__; from aiphone_jo import AiphoneJoClient, CloudCredentials, Output, get_room_info"

# MapLibre for the car's GPS card, served by Home Assistant with the cards
# (frontend/vendor/) so the map starts without internet; the card falls back
# to unpkg only if this copy is missing. npm tarball, checksum pinned.
ARG MAPLIBRE_VERSION=4.7.1
ARG MAPLIBRE_SHA256="7e8a778cff03abad64ae19674977058616e1cf7c3712cabd1c35461ae465f923"
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && curl -fsSL "https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-${MAPLIBRE_VERSION}.tgz" -o /tmp/maplibre.tgz \
    && verify /tmp/maplibre.tgz "$MAPLIBRE_SHA256" \
    && mkdir -p /opt/nives/frontend/vendor \
    && tar -xzf /tmp/maplibre.tgz -C /opt/nives/frontend/vendor --strip-components=2 package/dist/maplibre-gl.js package/dist/maplibre-gl.css \
    && rm -f /tmp/maplibre.tgz \
    && test -s /opt/nives/frontend/vendor/maplibre-gl.js

# MapLibre 6 (ES modules: the main file, its shared part and its worker, side
# by side) — the version TomTom's Orbis styles are written for, their 3D
# buildings included. The card loads it first and falls back to 4.7.1 above.
ARG MAPLIBRE6_VERSION=6.19.0
ARG MAPLIBRE6_SHA256="8a0648e7a1f3baf757f3a9d994c3fdc7383ea0ebfc52ce1e90f3e7264dc9a20f"
RUN verify() { got=$(sha256sum "$1" | cut -d' ' -f1); echo "sha256 $(basename "$1") $got"; [ -n "$2" ] && [ "$got" = "$2" ] || { echo "CHECKSUM MISMATCH for $1 (expected '$2')"; exit 1; }; } \
    && curl -fsSL "https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-${MAPLIBRE6_VERSION}.tgz" -o /tmp/maplibre6.tgz \
    && verify /tmp/maplibre6.tgz "$MAPLIBRE6_SHA256" \
    && mkdir -p /opt/nives/frontend/vendor/maplibre6 \
    && tar -xzf /tmp/maplibre6.tgz -C /opt/nives/frontend/vendor/maplibre6 --strip-components=2 package/dist/maplibre-gl.mjs package/dist/maplibre-gl-shared.mjs package/dist/maplibre-gl-worker.mjs package/dist/maplibre-gl.css \
    && rm -f /tmp/maplibre6.tgz \
    && test -s /opt/nives/frontend/vendor/maplibre6/maplibre-gl.mjs

# Ensure all scripts are executable
RUN find /etc/s6-overlay -name 'run' -exec chmod +x {} \; \
    && find /etc/s6-overlay -name 'finish' -exec chmod +x {} \; \
    && chmod +x /usr/local/bin/*.sh

# Persistent data volume (Shodh data, conversations, keys)
VOLUME ["/data"]

ENTRYPOINT ["/init"]

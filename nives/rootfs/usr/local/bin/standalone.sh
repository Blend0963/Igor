#!/usr/bin/env bash
# Igor outside Home Assistant: the same image, started without the add-on's
# supervisor. Used as the container's entrypoint on a machine of its own:
#
#   entrypoint: ["/usr/local/bin/standalone.sh"]
#   volumes:    a data directory on /data (memory, threads, tokens)
#   settings:   HA_URL, HA_TOKEN, and the model's settings (LLM_PROVIDER,
#               OPENAI_API_KEY, OPENAI_BASE_URL, LLM_MODEL, … as in
#               options-to-env.sh, which does this job inside the add-on),
#               given as the container's environment or written, one
#               NAME=value per line, in /data/igor.env
#
# It starts the memory (Shodh) beside the server, as the add-on does, and
# stops the container if either of them stops, so the restart policy brings
# both back together. Secrets are never printed.
set -euo pipefail
umask 077

DATA="${IGOR_DATA_DIR:-/data}"
SHODH_BIN="${IGOR_SHODH_BIN:-/usr/local/bin/shodh}"
SERVER_DIR="${IGOR_SERVER_DIR:-/opt/nives}"

# Settings may also come from a file kept with the data (owner-only), so that
# tokens need not be written in a compose file or typed in a web form.
if [ -f "$DATA/igor.env" ]; then
    set -a
    # shellcheck disable=SC1091
    . "$DATA/igor.env"
    set +a
fi

[ -n "${HA_URL:-}" ] || { echo "[igor] ERROR: HA_URL is required (the address of Home Assistant, e.g. http://homeassistant.local:8123)"; exit 1; }
[ -n "${HA_TOKEN:-}" ] || { echo "[igor] ERROR: HA_TOKEN is required (a long-lived token of the account Igor uses)"; exit 1; }

mkdir -p "$DATA/shodh"
[ -s "$DATA/.shodh_key" ] || openssl rand -hex 32 > "$DATA/.shodh_key"
if [ ! -s "$DATA/.api_token" ]; then
    openssl rand -hex 32 > "$DATA/.api_token"
    echo "[igor] A new API token was written to $DATA/.api_token (the Home Assistant integration needs it)"
fi
chmod 600 "$DATA/.shodh_key" "$DATA/.api_token"

export SHODH_URL="http://127.0.0.1:3030"
SHODH_API_KEY="$(cat "$DATA/.shodh_key")"; export SHODH_API_KEY
API_TOKEN="${API_TOKEN:-$(cat "$DATA/.api_token")}"; export API_TOKEN
export PORT="${PORT:-3100}"
export LLM_MODE="${LLM_MODE:-byok}"
export CONVERSATION_STORAGE="${CONVERSATION_STORAGE:-sqlite}"
export CONVERSATION_DB_PATH="${CONVERSATION_DB_PATH:-$DATA/conversations.db}"
export MEMORY_CLEANUP_INTERVAL_HOURS="${MEMORY_CLEANUP_INTERVAL_HOURS:-6}"

echo "[igor] Starting the memory (Shodh) on 127.0.0.1:3030…"
SHODH_API_KEYS="$SHODH_API_KEY" LD_LIBRARY_PATH="/usr/local/lib:${LD_LIBRARY_PATH:-}" SHODH_OFFLINE=true \
    "$SHODH_BIN" server --host 127.0.0.1 --port 3030 --storage "$DATA/shodh" --production &
SHODH_PID=$!

stop() {
    kill -TERM "${SERVER_PID:-}" "$SHODH_PID" 2>/dev/null || true
    wait 2>/dev/null || true
}
trap 'stop; exit 143' TERM INT

ready=""
for _ in $(seq 1 "${IGOR_SHODH_WAIT:-90}"); do
    if curl -sf "$SHODH_URL/health" > /dev/null 2>&1; then ready=1; break; fi
    kill -0 "$SHODH_PID" 2>/dev/null || break
    sleep 1
done
if [ -z "$ready" ]; then
    echo "[igor] ERROR: the memory did not start"
    stop
    exit 1
fi

echo "[igor] Starting the server on port $PORT…"
cd "$SERVER_DIR"
node dist/index.js &
SERVER_PID=$!

# Whichever stops first takes the other with it.
wait -n "$SHODH_PID" "$SERVER_PID" || true
echo "[igor] One of the two stopped; stopping the container"
stop
exit 1

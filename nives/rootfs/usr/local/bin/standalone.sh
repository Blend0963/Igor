#!/usr/bin/env bash
# Igor's core on a machine of its own: the same image as the add-on, started
# without the add-on's supervisor (the add-on is only Igor's « link » since
# 0.69: it installs the Home Assistant integration and runs nothing else).
# Used as the container's entrypoint:
#
#   entrypoint: ["/usr/local/bin/standalone.sh"]
#   volumes:    a data directory on /data (memory, threads, tokens)
#   settings:   HA_URL, HA_TOKEN, and the model's settings (LLM_PROVIDER,
#               OPENAI_API_KEY, OPENAI_BASE_URL, LLM_MODEL, …), given as the
#               container's environment or written, one NAME=value per line,
#               in /data/igor.env
#
# It starts the memory (Shodh) beside the server and keeps an eye on it: every
# 4 hours, a Shodh grown past 512 MB (its known leak) is restarted ALONE, the
# server keeps running; a Shodh that stops is started again the same way. If
# the server stops, or Shodh cannot be brought back, the container stops and
# its restart policy brings both back together. Secrets are never printed.
#
# Settings for tests only: IGOR_SHODH_PORT, IGOR_SHODH_CHECK_SEC,
# IGOR_SHODH_MAX_RSS_KB, IGOR_TICK_SEC.
set -euo pipefail
umask 077

DATA="${IGOR_DATA_DIR:-/data}"
SHODH_BIN="${IGOR_SHODH_BIN:-/usr/local/bin/shodh}"
SERVER_DIR="${IGOR_SERVER_DIR:-/opt/nives}"
SHODH_PORT="${IGOR_SHODH_PORT:-3030}"
CHECK_SEC="${IGOR_SHODH_CHECK_SEC:-14400}"   # 4 hours
MAX_RSS_KB="${IGOR_SHODH_MAX_RSS_KB:-524288}" # 512 MB
TICK="${IGOR_TICK_SEC:-2}"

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
    echo "[igor] A new API token was written to $DATA/.api_token"
fi
chmod 600 "$DATA/.shodh_key" "$DATA/.api_token"

export SHODH_URL="http://127.0.0.1:$SHODH_PORT"
SHODH_API_KEY="$(cat "$DATA/.shodh_key")"; export SHODH_API_KEY
API_TOKEN="${API_TOKEN:-$(cat "$DATA/.api_token")}"; export API_TOKEN
export PORT="${PORT:-3100}"
export LLM_MODE="${LLM_MODE:-byok}"
export CONVERSATION_STORAGE="${CONVERSATION_STORAGE:-sqlite}"
export CONVERSATION_DB_PATH="${CONVERSATION_DB_PATH:-$DATA/conversations.db}"
export MEMORY_CLEANUP_INTERVAL_HOURS="${MEMORY_CLEANUP_INTERVAL_HOURS:-6}"
# Igor on its own machine: no Supervisor in front, so Home Assistant's ingress
# is dormant (no address is trusted for it, /api/app-token does not exist).
export IGOR_AUTONOME=1
# The running version, for /api/health: the update service names the image
# it started (IGOR_IMAGE_VERSION). Left unset when unknown, so the server
# falls back to its own package version.
IGOR_VERSION="${IGOR_VERSION:-${IGOR_IMAGE_VERSION:-}}"
if [ -n "$IGOR_VERSION" ]; then export IGOR_VERSION; else unset IGOR_VERSION; fi

SHODH_PID=""
SERVER_PID=""

start_shodh() {
    SHODH_API_KEYS="$SHODH_API_KEY" LD_LIBRARY_PATH="/usr/local/lib:${LD_LIBRARY_PATH:-}" SHODH_OFFLINE=true \
        "$SHODH_BIN" server --host 127.0.0.1 --port "$SHODH_PORT" --storage "$DATA/shodh" --production &
    SHODH_PID=$!
}

# 0 once Shodh answers, 1 if it does not within IGOR_SHODH_WAIT seconds or stops.
shodh_ready() {
    for _ in $(seq 1 "${IGOR_SHODH_WAIT:-90}"); do
        if curl -sf "$SHODH_URL/health" > /dev/null 2>&1; then return 0; fi
        kill -0 "$SHODH_PID" 2>/dev/null || return 1
        sleep 1
    done
    return 1
}

stop() {
    # shellcheck disable=SC2086
    kill -TERM ${SERVER_PID:-} ${SHODH_PID:-} 2>/dev/null || true
    wait 2>/dev/null || true
}
trap 'stop; exit 143' TERM INT

# Stop the current Shodh (TERM, then KILL after 30 s) and reap it.
stop_shodh() {
    kill -TERM "$SHODH_PID" 2>/dev/null || true
    for _ in $(seq 1 30); do
        kill -0 "$SHODH_PID" 2>/dev/null || break
        sleep 1
    done
    kill -KILL "$SHODH_PID" 2>/dev/null || true
    wait "$SHODH_PID" 2>/dev/null || true
}

# Shodh alone, started again; the server is not touched. The container stops
# only if the memory cannot come back.
restart_shodh() {
    start_shodh
    if ! shodh_ready; then
        echo "[igor] ERROR: the memory (Shodh) did not start again; stopping the container"
        stop
        exit 1
    fi
    echo "[igor] The memory (Shodh) is back; the server kept running"
}

shodh_rss_kb() {
    awk '/^VmRSS:/ {print $2; found=1} END {if (!found) print 0}' "/proc/$SHODH_PID/status" 2>/dev/null || echo 0
}

echo "[igor] Starting the memory (Shodh) on 127.0.0.1:$SHODH_PORT…"
start_shodh
if ! shodh_ready; then
    echo "[igor] ERROR: the memory did not start"
    stop
    exit 1
fi

echo "[igor] Starting the server on port $PORT…"
cd "$SERVER_DIR"
node dist/index.js &
SERVER_PID=$!

last_check=$SECONDS
while true; do
    # A short sleep in the background, so TERM is handled at once.
    sleep "$TICK" & wait $! || true
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
        echo "[igor] The server stopped; stopping the container"
        stop
        exit 1
    fi
    if ! kill -0 "$SHODH_PID" 2>/dev/null; then
        wait "$SHODH_PID" 2>/dev/null || true
        echo "[igor] The memory (Shodh) stopped; restarting Shodh alone"
        restart_shodh
        continue
    fi
    if (( SECONDS - last_check >= CHECK_SEC )); then
        last_check=$SECONDS
        rss=$(shodh_rss_kb)
        if [ "${rss:-0}" -gt "$MAX_RSS_KB" ]; then
            echo "[igor] Watchdog: Shodh uses ${rss} kB (over ${MAX_RSS_KB} kB); restarting Shodh alone, the server keeps running"
            stop_shodh
            restart_shodh
        else
            echo "[igor] Watchdog: Shodh uses ${rss} kB, healthy"
        fi
    fi
done

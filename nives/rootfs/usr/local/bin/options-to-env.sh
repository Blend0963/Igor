#!/usr/bin/env bash
# The add-on's only option (log_level) as an environment variable for the s6
# services, written to /var/run/s6/container_environment/.
#
# Since 0.69 the add-on is Igor's « link »: it installs the integration into
# Home Assistant and runs nothing else. Igor's core (memory, server, its
# settings and keys) runs on its own machine from the same image, started by
# standalone.sh, which never reads this file. No token is made here any more:
# Home Assistant gets its own by pairing with the core (a code from Igor's
# site). The files earlier versions left in /config to hand the token over
# are removed: the old token there opened all of Igor's API.

set -eo pipefail

S6_ENV_DIR="${S6_ENV_DIR:-/var/run/s6/container_environment}"
OPTIONS="${IGOR_OPTIONS:-/data/options.json}"
CONFIG_DIR="${IGOR_CONFIG_DIR:-/config}"

umask 077

LOG_LEVEL=$(jq -r '.log_level // "info"' "$OPTIONS" 2>/dev/null || echo "info")
case "$LOG_LEVEL" in
    debug|info|warn|error) ;;
    *) LOG_LEVEL="info" ;;
esac
printf '%s' "$LOG_LEVEL" > "${S6_ENV_DIR}/LOG_LEVEL"

for leftover in "$CONFIG_DIR/nives/.api_token" "$CONFIG_DIR/nives/.api_token.ack"; do
    if [ -e "$leftover" ] || [ -L "$leftover" ]; then
        rm -f "$leftover" && echo "[init] Removed $(basename "$leftover") left in /config by an older version"
    fi
done

echo "[init] Igor's link: log level ${LOG_LEVEL}"

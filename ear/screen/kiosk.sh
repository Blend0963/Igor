#!/bin/bash
# Chromium in kiosk mode on the wall dashboard, restarted if it closes.
# The address is [screen] url in ~/.config/igor-ear/config.toml; the tablet
# theme (without Home Assistant's top bar) is asked for in the address, unless
# [screen] theme says another one or none ("").
CONF="${IGOR_EAR_CONFIG:-$HOME/.config/igor-ear/config.toml}"
PROFILE="$HOME/.local/share/igor-ear/chromium"
URL=$(python3 -c '
import sys, tomllib, urllib.parse
try:
    screen = tomllib.load(open(sys.argv[1], "rb")).get("screen", {})
except Exception:
    screen = {}
url = str(screen.get("url", ""))
# [screen] theme: the Home Assistant theme asked for in the address; "" for a
# page that is not Home Assistant (Igor s own site), which has its own.
theme = str(screen.get("theme", "Igor Journal (tablette)"))
if url and theme and "igor_theme=" not in url and not url.startswith("about:"):
    url += ("&" if "?" in url else "?") + "igor_theme=" + urllib.parse.quote(theme, safe="()")
print(url)
' "$CONF")
[ -n "$URL" ] || URL="about:blank"
mkdir -p "$PROFILE"
# One kiosk at a time, and none without its session: a kiosk left over
# from an earlier session (logind keeps a closed session's processes) would
# start a second Chromium on the same profile, which hands the address to
# the one on screen, which reloads the page, every few seconds.
exec 9>"$PROFILE/.kiosk.lock"
flock -n 9 || { echo "kiosk.sh: another kiosk is running" >&2; exit 0; }
alive() { [ -n "${SWAYSOCK:-}" ] && [ -S "$SWAYSOCK" ] && swaymsg -t get_version >/dev/null 2>&1; }
LIMIT=""
if systemd-run --user --scope --quiet true 2>/dev/null; then
    LIMIT="systemd-run --user --scope --quiet -p CPUQuota=110% -p MemoryHigh=900M -p MemoryMax=1200M"
fi
while alive; do
    # Home Assistant's frontend kept by the page's service worker can outlive
    # an update of Home Assistant: the page then reloads again and again on
    # the old one. Started without it (the frontend's files load anew).
    rm -rf "$PROFILE/Default/Service Worker" 2>/dev/null
    # A profile locked under another machine name (the machine was renamed):
    # Chromium would refuse to start and the screen would stay black.
    LOCK=$(readlink "$PROFILE/SingletonLock" 2>/dev/null)
    case "$LOCK" in ""|"$(hostname)"-*) ;; *) rm -f "$PROFILE"/Singleton* ;; esac
    # After a power cut Chromium would offer to restore the pages: told it closed cleanly.
    sed -i 's/"exit_type":"Crashed"/"exit_type":"Normal"/; s/"exited_cleanly":false/"exited_cleanly":true/' \
        "$PROFILE/Default/Preferences" 2>/dev/null
    # Igor, Whisper and the sound come first: Chromium runs at low priority,
    # capped near one core and 1.2 GB (a systemd scope; plain if there is none),
    # drawn by the graphics card, with few processes.
    $LIMIT nice -n 10 chromium --ozone-platform=wayland --kiosk --no-first-run --noerrdialogs \
        --disable-session-crashed-bubble --disable-infobars --password-store=basic \
        --disable-features=Translate --check-for-update-interval=31536000 \
        --ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy \
        --renderer-process-limit=2 --disable-background-networking --disable-sync \
        --disable-extensions --disable-component-update \
        --user-data-dir="$PROFILE" "$URL" 9>&-
    sleep 3
done

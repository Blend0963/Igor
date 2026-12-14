#!/bin/bash
# Install or update igor-ear for the current user. Run it as your normal
# user (not root) from a checkout of the Igor repository:
#   bash ~/MaDo/ear/install.sh
set -euo pipefail
if [ "$(id -u)" -eq 0 ]; then
    echo "Run this as your normal user, not root."
    exit 1
fi
HERE=$(cd "$(dirname "$0")" && pwd)
APP="$HOME/.local/share/igor-ear"
CONF="$HOME/.config/igor-ear"
STATE="$HOME/.local/state/igor-ear"

# Before the rename this was "mado-ear". Its program, settings and notes move
# over as they are, so nothing is downloaded again and the settings are kept.
WAS_RUNNING=no
if [ -f "$HOME/.config/systemd/user/mado-ear.service" ]; then
    echo "== Moving mado-ear to igor-ear"
    systemctl --user is-enabled --quiet mado-ear 2>/dev/null && WAS_RUNNING=yes
    systemctl --user disable --now mado-ear 2>/dev/null || true
    rm -f "$HOME/.config/systemd/user/mado-ear.service"
    systemctl --user daemon-reload
fi
for pair in "$HOME/.local/share/mado-ear:$APP" "$HOME/.config/mado-ear:$CONF" "$HOME/.local/state/mado-ear:$STATE"; do
    old=${pair%%:*}; new=${pair#*:}
    if [ -d "$old" ] && [ ! -e "$new" ]; then
        mkdir -p "$(dirname "$new")"
        mv "$old" "$new"
    fi
done
[ -f "$APP/venv/.mado-stack" ] && mv "$APP/venv/.mado-stack" "$APP/venv/.igor-stack"
rm -rf "$APP/mado_ear"

echo "== System packages (sudo)"
sudo apt-get install -y python3-venv pulseaudio-utils curl ffmpeg

echo "== Python environment in $APP/venv"
mkdir -p "$APP"
# /tmp is a RAM disk of half the memory on Debian 13: too small for the CUDA
# wheels (cuDNN alone unpacks to well over a gigabyte). Unpack on disk instead.
export TMPDIR="$APP/tmp"
mkdir -p "$TMPDIR"
trap 'rm -rf "$TMPDIR"' EXIT
# Which stack: a Maxwell GPU (compute capability below 6.0, like the GTX 960)
# needs CTranslate2 3.24 on Python 3.12 with CUDA 11; anything else gets the
# current one.
STACK=standard
CAP=$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader 2>/dev/null | head -1 || true)
if [ -n "$CAP" ] && awk -v c="$CAP" 'BEGIN { exit !(c < 6.0) }'; then
    STACK=maxwell
fi
echo "   GPU compute capability: ${CAP:-none}; stack: $STACK"
# A venv built for the other stack, or before stacks were recorded, is rebuilt.
if [ -d "$APP/venv" ] && [ "$(cat "$APP/venv/.igor-stack" 2>/dev/null)" != "$STACK" ]; then
    echo "   rebuilding the Python environment for the $STACK stack"
    rm -rf "$APP/venv"
fi

if [ "$STACK" = maxwell ]; then
    # uv brings its own Python 3.12, kept inside the app folder.
    [ -x "$APP/uv/bin/uv" ] || { python3 -m venv "$APP/uv" && "$APP/uv/bin/python" -m pip install --quiet uv; }
    export UV_PYTHON_INSTALL_DIR="$APP/python"
    [ -x "$APP/venv/bin/python" ] || "$APP/uv/bin/uv" venv --quiet --python 3.12 "$APP/venv"
    VIRTUAL_ENV="$APP/venv" "$APP/uv/bin/uv" pip install --quiet --no-cache -r "$HERE/requirements-maxwell.txt"
    VIRTUAL_ENV="$APP/venv" "$APP/uv/bin/uv" pip install --quiet --no-cache --no-deps "faster-whisper==1.2.1"
    # glibc 2.41 (Debian 13) will not load a library asking for an executable
    # stack, which libctranslate2 3.24 does without needing it.
    "$APP/venv/bin/python" "$HERE/clear_execstack.py" "$APP"/venv/lib/python3.12/site-packages/ctranslate2.libs/*.so*
    # Its wheel bundles only cuDNN's 8.1 core; take all of cuDNN from pip in
    # one version instead, or the first GPU computation crashes.
    "$APP/venv/bin/python" "$HERE/use_pip_cudnn.py" "$APP"/venv/lib/python3.12/site-packages/ctranslate2.libs/libctranslate2-*.so*
else
    [ -x "$APP/venv/bin/python" ] || python3 -m venv "$APP/venv"
    "$APP/venv/bin/python" -m pip install --quiet --upgrade pip
    "$APP/venv/bin/python" -m pip install --quiet --no-cache-dir -r "$HERE/requirements.txt"
    if [ -n "$CAP" ]; then
        echo "== NVIDIA GPU found: CUDA libraries"
        "$APP/venv/bin/python" -m pip install --quiet --no-cache-dir -r "$HERE/requirements-gpu.txt"
    fi
fi
echo "$STACK" > "$APP/venv/.igor-stack"

# The name spotter's French model (Vosk, 41 MB), checked before it is used.
VOSK_MODEL=vosk-model-small-fr-0.22
VOSK_SHA256=cabf6180e177eb9b3a9a9d43a437bd5e549f3a7d09525e5d69a3fed787be12ad
if [ ! -d "$APP/$VOSK_MODEL" ]; then
    echo "== Name spotter model ($VOSK_MODEL)"
    curl -fsSL -o "$TMPDIR/$VOSK_MODEL.zip" "https://alphacephei.com/vosk/models/$VOSK_MODEL.zip"
    echo "$VOSK_SHA256  $TMPDIR/$VOSK_MODEL.zip" | sha256sum -c --quiet
    "$APP/venv/bin/python" -m zipfile -e "$TMPDIR/$VOSK_MODEL.zip" "$APP/"
fi

echo "== Program"
rm -rf "$APP/igor_ear"
cp -r "$HERE/igor_ear" "$APP/"
# The wall agent's signed client and key (the direct route of the voice, igor_ear/direct.py).
rm -rf "$APP/igor_mur"
cp -r "$HERE/igor_mur" "$APP/"
install -m 755 "$HERE/run.sh" "$APP/run.sh"
mkdir -p "$CONF"
if [ ! -f "$CONF/config.toml" ]; then
    install -m 600 "$HERE/config.example.toml" "$CONF/config.toml"
    echo "   settings written to $CONF/config.toml"
fi
mkdir -p "$HOME/.config/systemd/user"
install -m 644 "$HERE/igor-ear.service" "$HOME/.config/systemd/user/igor-ear.service"
# The sound controls (`run.sh son`), installed but only started on request.
install -m 644 "$HERE/igor-sound.service" "$HOME/.config/systemd/user/igor-sound.service"
# Keep the user's services running without a login session.
sudo loginctl enable-linger "$USER"
systemctl --user daemon-reload

if [ "$WAS_RUNNING" = yes ]; then
    systemctl --user enable --now igor-ear
    echo "   igor-ear started in place of mado-ear"
fi

cat <<MSG

Installed. Next:
  1. Test:   $APP/run.sh bench          (speak during the 5 seconds)
  2. Start:  systemctl --user enable --now igor-ear
  3. Watch:  journalctl --user -u igor-ear -f
  4. Later:  $APP/run.sh report
MSG

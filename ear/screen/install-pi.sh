#!/bin/bash
# Igor's wall screen on a Raspberry Pi (Raspberry Pi OS Lite 64-bit, Debian 13):
# a browser in kiosk mode on the wall's page and nothing else. No ear, no
# sound, no model here: only the screen part of igor-ear, on the system's
# Python. Run as the Pi's user, from a copy of the repository:
#   bash ear/screen/install-pi.sh "https://<Igor's site>/<wall page>"
# Run it again to update; the settings are kept.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
APP="$HOME/.local/share/igor-ear"
CONF="$HOME/.config/igor-ear"
URL="${1:-}"
FAILED=0
ok() { echo "OK      $1"; }
ko() { echo "ÉCHEC   $1"; FAILED=1; }
step() { if eval "$2" >/tmp/igor-screen-step.log 2>&1; then ok "$1"; else ko "$1 (voir /tmp/igor-screen-step.log)"; fi; }

if [ -d "$APP/venv" ]; then
    ko "igor-ear complet est installé ici ($APP/venv) : sur cette machine, c'est install-vm.sh"
    exit 1
fi

step "paquets (sway, greetd, chromium, ddcutil, python)" \
    "sudo apt-get update && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y sway swayidle swaylock greetd chromium ddcutil i2c-tools python3-numpy python3-websockets"
step "module i2c-dev (DDC/CI)" "echo i2c-dev | sudo tee /etc/modules-load.d/igor-screen.conf && sudo modprobe i2c-dev"
step "groupes i2c, video, render, input pour $USER" "sudo usermod -aG i2c,video,render,input $USER"

mkdir -p "$APP/screen" "$CONF" "$HOME/.config/systemd/user"
rm -rf "$APP/igor_ear" && cp -r "$HERE/../igor_ear" "$APP/" && ok "programme de l'écran copié" || ko "programme de l'écran"
cat > "$APP/run.sh" <<'RUN'
#!/bin/bash
# The screen part of igor-ear, on the system's Python (Raspberry Pi).
cd "$(dirname "$0")" && exec python3 -m igor_ear "$@"
RUN
chmod 755 "$APP/run.sh" && ok "lanceur (python du système)" || ko "lanceur"
# The same kiosk session as on the ear's machine, without its sound tools.
install -m 755 "$HERE/kiosk.sh" "$APP/screen/kiosk.sh" \
    && grep -vE '^exec (easyeffects|blueman-applet)' "$HERE/sway.conf" > "$CONF/sway.conf" \
    && install -m 644 "$HERE/igor-screen.service" "$HOME/.config/systemd/user/igor-screen.service" \
    && systemctl --user daemon-reload && ok "session kiosque (sway, chromium, igor-screen)" || ko "session kiosque"

sudo tee /etc/greetd/config.toml >/dev/null <<TOML
# igor-screen: the kiosk session, at boot and after any restart of greetd.
[terminal]
vt = 7

[initial_session]
command = "sway --config $CONF/sway.conf"
user = "$USER"

[default_session]
command = "sway --config $CONF/sway.conf"
user = "$USER"
TOML
[ $? -eq 0 ] && ok "ouverture automatique de la session (greetd)" || ko "greetd"
step "greetd au démarrage, en mode graphique" "sudo systemctl enable greetd && sudo systemctl set-default graphical.target"

if [ ! -f "$CONF/config.toml" ]; then
    [ -n "$URL" ] || read -r -p "Adresse de la page du mur : " URL
    (umask 077; cat > "$CONF/config.toml" <<TOML
# Igor's wall screen. The token is typed here by hand, never sent anywhere.
[home_assistant]
url = ""      # for the keyboard switch, sleep and the key's lock; "" without
token = ""

[screen]
url = "$URL"
theme = ""    # the page is Igor's site, which has its own theme
output = "HDMI-A-1"
here_input = "hdmi"
pc_input = "dp"
keyboard = ""
pc_entity = ""
key_entity = ""
alarm_entity = ""
camera = ""
TOML
    ) && ok "réglages créés : $CONF/config.toml" || ko "réglages"
elif [ -n "$URL" ]; then
    sed -i "/^\[screen\]/,/^\[/ s|^url = .*|url = \"$URL\"|" "$CONF/config.toml" && ok "adresse de la page mise à jour"
else
    ok "réglages gardés : $CONF/config.toml"
fi

echo
if [ "$FAILED" = 0 ]; then
    echo "Tout est en place. Redémarrez : sudo reboot"
    echo "Puis vérifiez : $APP/run.sh screen --check"
else
    echo "Il y a des ÉCHEC ci-dessus : envoyez-les avant de redémarrer."
fi

#!/usr/bin/env bash
# L'essai des cloisons, sans navigateur ni machine virtuelle : on construit les deux VRAIES commandes du module
# (celles de nixos/cloisons.nix), en remplaçant seulement ce qu'elles lancent au bout par une sonde.
#
#   bash nixos/essai-cloisons.sh        (depuis bureau/ ; Nix avec les flocons ; les espaces de noms du noyau)
#
# Ce que cela essaie :
# - igor-navigateur-banque : ce que le navigateur verrait et ne verrait pas (dossier personnel, clés SSH et GPG,
#   configuration et prise d'Igor, profil du navigateur ordinaire, Hyprland, variables d'environnement), où
#   vont ses fichiers, ce qu'il peut écrire ; et son écran : un vrai compositeur sans écran (sway) joue le bureau,
#   la vraie commande y ouvre son compositeur à elle (cage), et la sonde vérifie que la prise reçue est celle de
#   cage (pas celle du bureau : ni calques, ni verrou d'écran), que celle du bureau et /tmp/.X11-unix sont
#   introuvables, et qu'un lien posé dans le profil ne fait écraser aucun fichier du dossier personnel ;
# - ses deux ouvertures : le son (le vrai serveur de son de la cloison joue dans le tuyau, lu ici par un faux
#   lecteur ; aucune source, aucune prise de PipeWire) et le presse-papiers (le vrai geste, dans les deux sens, texte
#   seulement, caractères de commande retirés) ; et, les deux options fermées, que rien de tout cela n'existe ;
# - igor-jetable : la copie du fichier (une copie, en lecture seule, y compris d'un lien et d'un nom piégé), ce que
#   voit le bac où QEMU tourne (ni dossier personnel, ni clés, ni Igor, ni la prise du bureau ; aucun droit), les
#   options données à QEMU, acceptées par le VRAI QEMU lancé dans le bac (sans machine invitée), pas de carte réseau
#   sans « --reseau » ni « --lien », la validation des liens, le pare-feu du réseau de la machine chargé dans un
#   vrai noyau (ce qui est refusé, ce qui sort), le portable injoignable depuis le bac, le dossier de travail
#   supprimé à la fin, les refus.
# Ce que cela N'ESSAIE PAS : un vrai navigateur dans la cloison (carte graphique, polices, son entendu, habillage),
# cage dans Hyprland (sa fenêtre, sa taille, le clavier ; ici le bureau est joué par sway, en rendu logiciel, avec
# un clavier virtuel), le lecteur « pw-cat », la machine virtuelle elle-même (démarrage dans le bac avec KVM et
# virtiofsd, bureau, lien ouvert dans son navigateur, réseau vu de l'intérieur) : il faut un écran et KVM.
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; bureau="$(dirname "$ici")"
t="$(mktemp -d)"
code=0
rate() { echo "ÉCHEC : $1"; code=1; }
bon() { echo "ok    : $1"; }

# ----- la sonde du navigateur : elle dit ce qu'elle voit, dans le dossier des téléchargements -----
cat > "$t/sonde-nav.sh" <<'SONDE'
r="$HOME/Téléchargements/rapport"
attendre=non; case " $* " in *" attendre "*) attendre=oui ;; esac
# Le navigateur « copie » un texte (dans SON presse-papiers), puis joue un son.
[ "$attendre" = oui ] && printf 'du navigateur' | wl-copy 2>/dev/null
son=""
if [ -n "${IGOR_SON:-}" ]; then
  i=0; while [ ! -S "$XDG_RUNTIME_DIR/pulse/native" ] && [ $i -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
  son="SOURCES [$(pactl list short sources 2>/dev/null | cut -f2 | tr '\n' ' ')] SORTIES [$(pactl list short sinks 2>/dev/null | cut -f2 | tr '\n' ' ')]"
  head -c 192000 /dev/zero | tr '\0' 'U' | timeout 10 pacat --raw --format=s16le --rate=48000 --channels=2 2>/dev/null && son="$son JOUE"
fi
{
  for chemin in "$@"; do if [ -e "$chemin" ] || [ -L "$chemin" ]; then echo "VISIBLE $chemin"; else echo "invisible $chemin"; fi; done
  echo "HOME=$HOME"; echo "PWD=$(pwd)"
  echo "ENV $(env | cut -d= -f1 | sort | tr '\n' ' ')"
  echo "RACINE $(ls / | sort | tr '\n' ' ')"
  echo "HOMES $(ls /home 2>/dev/null | tr '\n' ' ')"
  echo "COURANT $(ls "$XDG_RUNTIME_DIR" | tr '\n' ' ')"
  [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && echo "ECRAN oui"
  echo "PRISE $(stat -c %i "$XDG_RUNTIME_DIR/wayland-0")"
  echo "ECRAN_TAILLE $(wayland-info 2>/dev/null | grep -o "width: [0-9]* px, height: [0-9]* px" | head -n 1)"
  wev -M "$XDG_RUNTIME_DIR/clavier" > /dev/null 2>&1 & w=$!; sleep 2; kill $w 2>/dev/null
  echo "CLAVIER $(grep -a -m1 "key <AD01>" "$XDG_RUNTIME_DIR/clavier" 2>/dev/null | tr -s "[:space:]" " ")"; rm -f "$XDG_RUNTIME_DIR/clavier"
  echo "PROTOCOLES $(wayland-info 2>/dev/null | grep -o "interface: '[a-z0-9_]*'" | cut -d"'" -f2 | sort -u | tr '\n' ' ')"
  echo "TMP [$(ls -A /tmp | tr '\n' ' ')]"
  echo "UTILISATEUR [$(cat "$HOME/.config/user-dirs.dirs" 2>/dev/null)] $(stat -c %F "$HOME/.config/user-dirs.dirs" 2>/dev/null)"
  echo "SON $son"
  echo "HABILLAGE [$(head -n 1 "$HOME/.mozilla/firefox/isole/chrome/userChrome.css" 2>/dev/null)] [$(cat "$HOME/.mozilla/firefox/isole/user.js" 2>/dev/null)]"
  if touch /nix/store/essai 2>/dev/null; then echo "ECRIT /nix/store"; fi
  if touch /etc/essai 2>/dev/null; then echo "ECRIT /etc"; fi
  if touch "$XDG_RUNTIME_DIR/wayland-0" 2>/dev/null && echo x 2>/dev/null > "$XDG_RUNTIME_DIR/wayland-0"; then echo "ECRIT ecran"; fi
  echo "profil" > "$HOME/dans-le-profil" && echo "PROFIL ecrit"
  touch "$XDG_RUNTIME_DIR/a-lui" /tmp/a-lui /dev/shm/a-lui && echo "TEMPORAIRES ecrits"
  echo "HOTE $(cat /proc/sys/kernel/hostname)"
  echo "PROCESSUS $(ls /proc | grep -c '^[0-9]')"
} > "$r" 2>&1
# Le bureau fait ses gestes de presse-papiers, puis pose « fini » : on dit alors ce que le navigateur peut coller.
if [ "$attendre" = oui ]; then
  i=0; while [ ! -e "$HOME/Téléchargements/fini" ] && [ $i -lt 200 ]; do sleep 0.1; i=$((i + 1)); done
  printf 'COLLE [%s]\n' "$(timeout 3 wl-paste -n 2>/dev/null | od -An -c | tr -s ' \n' ' ')" >> "$r"
fi
SONDE
# ----- la sonde de la machine : elle tourne à la place de QEMU, DANS le bac, et dit ce qu'elle voit (sur sa sortie) -----
cat > "$t/sonde-vm.sh" <<SONDE
echo "ECHANGE=\$IGOR_JETABLE_ECHANGE"; echo "TMPDIR=\$TMPDIR"; echo "USE_TMPDIR=\$USE_TMPDIR"; echo "QEMU_OPTS=[\$QEMU_OPTS]"
echo "NOYAU=[\$QEMU_KERNEL_PARAMS]"; echo "ARGS=\$#"; echo "NIX_DISK_IMAGE=[\${NIX_DISK_IMAGE-absent}]"; echo "SHARED_DIR=[\${SHARED_DIR-absent}]"
echo "FICHIERS \$(ls -A "\$IGOR_JETABLE_ECHANGE" | tr '\n' '|')"
for f in "\$IGOR_JETABLE_ECHANGE"/* "\$IGOR_JETABLE_ECHANGE"/.igor-lien; do
  [ -e "\$f" ] || continue
  echo "DROITS \$(stat -c '%A %F' "\$f")"; echo "CONTENU \$(cat "\$f")"
done
echo "DOSSIER \$(stat -c '%A' "\$IGOR_JETABLE_ECHANGE")"
for chemin in "$t/maison" "$t/maison/.ssh/id_ed25519" "$t/maison/.gnupg/private" "$t/maison/.config/igor/cle.json" "$t/maison/Documents" "$t/run" "$t/run/igor/prise" "$t/run/hypr/socket" "$t" /root /home /home/user /etc/passwd /etc/shadow /etc/igor /etc/nixos /var /run/dbus /tmp/.X11-unix /dev/dri /dev/snd /dev/net/tun /sys/class; do
  if [ -e "\$chemin" ] || [ -L "\$chemin" ]; then echo "VISIBLE \$chemin"; else echo "invisible \$chemin"; fi
done
echo "ENV \$(env | cut -d= -f1 | sort | tr '\n' ' ')"
echo "RACINE \$(ls / | sort | tr '\n' ' ')"
echo "COURANT \$(ls "\$XDG_RUNTIME_DIR" | tr '\n' ' ')"
echo "PRISE \$(stat -c %i "\$XDG_RUNTIME_DIR/wayland-0")"
echo "PROTOCOLES \$(wayland-info 2>/dev/null | grep -o "interface: '[a-z0-9_]*'" | cut -d"'" -f2 | sort -u | tr '\n' ' ')"
echo "DROITSNOYAU \$(grep -E '^Cap(Eff|Prm|Bnd)' /proc/self/status | tr -s '\t\n' '  ')"
echo "HOTE \$(cat /proc/sys/kernel/hostname)"
echo "PROCESSUS \$(ls /proc | grep -c '^[0-9]')"
if touch /echange/essai 2>/dev/null; then echo "ECRIT /echange"; fi
if touch /nix/store/essai 2>/dev/null; then echo "ECRIT /nix/store"; fi
if touch /essai 2>/dev/null; then echo "ECRIT /"; fi
touch /travail/a-elle && echo "TRAVAIL ecrit"
[ -e /etc/resolv.conf ] && echo "NOMS \$(cat /etc/resolv.conf)" || echo "NOMS absent"
python3 - <<'PY'
import socket
print("CARTES " + " ".join(sorted(n for _, n in socket.if_nameindex())))
def essai(nom, famille, adresse, port):
    try:
        s = socket.socket(famille, socket.SOCK_STREAM); s.settimeout(3)
        s.connect((adresse, port)); etat = "JOINT"
    except socket.timeout:
        etat = "sans-reponse"
    except OSError as e:
        etat = "refuse(%s)" % e.errno
    print("RESEAU %s %s" % (nom, etat))
# Le portable lui-même (un service y écoute, sur le port 18765), le réseau de la maison, le tunnel, l'IPv6.
essai("portable-par-la-passerelle", socket.AF_INET, "10.0.2.2", 18765)
essai("portable-en-boucle", socket.AF_INET, "127.0.0.1", 18765)
for nom, adresse in [("prive-10", "10.1.2.3"), ("prive-172", "172.16.0.1"), ("prive-192", "192.168.1.1"), ("lien-local", "169.254.169.254"), ("operateur", "100.64.0.1")]:
    essai(nom, socket.AF_INET, adresse, 80)
essai("ipv6", socket.AF_INET6, "2001:db8::1", 80)
PY
SONDE
construire() { # $1 : la commande voulue ; $2 : des réglages de plus ; le reste de la configuration est celle de l'exemple
  nix build --no-link --print-out-paths --impure --expr "
    let f = builtins.getFlake \"path:$bureau\"; in
    (f.nixosConfigurations.exemple.extendModules { modules = [ ({ pkgs, lib, ... }: {
      igor.portable.navigateurIsole.commande = [ \"\${pkgs.bash}/bin/bash\" \"-c\" (\"export PATH=\${pkgs.coreutils}/bin:\${pkgs.gnugrep}/bin:\${pkgs.wayland-utils}/bin:\${pkgs.wl-clipboard}/bin:\${pkgs.pulseaudio}/bin:\${pkgs.wev}/bin\n\" + builtins.readFile $t/sonde-nav.sh) \"sonde\" ];
      igor.portable.navigateurIsole.lecteurSon = [ \"\${pkgs.bash}/bin/bash\" \"-c\" \"exec \${pkgs.coreutils}/bin/cat > \\\"\$IGOR_ESSAI_SON\\\"\" ];
      igor.portable.machineJetable.lanceur = lib.mkDefault \"\${pkgs.writeShellScript \"sonde-vm\" (\"export PATH=\${pkgs.coreutils}/bin:\${pkgs.gnugrep}/bin:\${pkgs.wayland-utils}/bin:\${pkgs.python3}/bin\n\" + builtins.readFile $t/sonde-vm.sh)}\";
    }) ({ pkgs, lib, ... }: { ${2:-} }) ]; }).config.igor.portable.cloisons.commandes.$1"
}
nav="$(construire navigateur)/bin/igor-navigateur-banque" || { echo "ÉCHEC : construction du navigateur isolé"; exit 1; }
pp="$(construire pressePapiers)/bin/igor-navigateur-presse-papiers" || { echo "ÉCHEC : construction du geste du presse-papiers"; exit 1; }
ferme='igor.portable.navigateurIsole.son = lib.mkForce false; igor.portable.navigateurIsole.pressePapiers = lib.mkForce false; igor.bureau.habillage.enable = lib.mkForce false;'
nav_ferme="$(construire navigateur "$ferme")/bin/igor-navigateur-banque" || { echo "ÉCHEC : construction du navigateur isolé, ouvertures fermées"; exit 1; }
pp_ferme="$(construire pressePapiers "$ferme")/bin/igor-navigateur-presse-papiers" || { echo "ÉCHEC : construction du geste, ouvertures fermées"; exit 1; }
jet="$(construire jetable)/bin/igor-jetable" || { echo "ÉCHEC : construction de la machine jetable"; exit 1; }
# Le vrai QEMU à la place de la machine : sans invité, huit secondes, avec les options que le bac lui donne.
jet_qemu="$(construire jetable 'igor.portable.machineJetable.lanceur = "${pkgs.writeShellScript "qemu-essai" "exec ${pkgs.coreutils}/bin/timeout 8 ${pkgs.qemu_kvm}/bin/qemu-system-x86_64 -machine q35 -m 64 $QEMU_OPTS"}";')/bin/igor-jetable" || { echo "ÉCHEC : construction de l'essai de QEMU"; exit 1; }
regles="$(construire reglesReseau)" || { echo "ÉCHEC : construction du pare-feu de la machine jetable"; exit 1; }
# Le bureau de l'essai (sway, sans écran), un clavier virtuel, et de quoi lister ce qu'un compositeur offre : ceux du nixpkgs épinglé.
outils="$(nix build --no-link --print-out-paths --impure --expr "let p = (builtins.getFlake \"path:$bureau\").nixosConfigurations.exemple.pkgs; in p.symlinkJoin { name = \"essai-cloisons-outils\"; paths = [ p.sway-unwrapped p.wayland-utils p.wl-clipboard p.cliphist p.wtype p.nftables p.iproute2 p.python3 p.util-linux ]; }")" || { echo "ÉCHEC : construction du bureau d'essai"; exit 1; }
protocoles() { "$outils/bin/wayland-info" 2>/dev/null | grep -o "interface: '[a-z0-9_]*'" | cut -d"'" -f2 | sort -u | tr '\n' ' '; }

# ----- un faux dossier personnel et une fausse session, pleins de ce qu'il ne faut pas voir -----
export HOME="$t/maison"; export XDG_RUNTIME_DIR="$t/run"; unset XDG_DATA_HOME
mkdir -p "$HOME/.ssh" "$HOME/.gnupg" "$HOME/.config/igor" "$HOME/.mozilla/firefox/ordinaire/extensions" "$HOME/Documents" \
  "$XDG_RUNTIME_DIR/igor" "$XDG_RUNTIME_DIR/hypr" "$XDG_RUNTIME_DIR/gnupg"
chmod 700 "$XDG_RUNTIME_DIR"
echo cle > "$HOME/.ssh/id_ed25519"; echo cle > "$HOME/.gnupg/private"; echo cle > "$HOME/.config/igor/cle.json"
echo x > "$HOME/Documents/releve.pdf"; echo x > "$XDG_RUNTIME_DIR/igor/prise"; echo x > "$XDG_RUNTIME_DIR/hypr/socket"
echo "les clés autorisées" > "$HOME/.ssh/authorized_keys"
# Un bureau agrandi à 150 % : le navigateur doit dessiner avec tous les points de l'écran (sinon il est flou).
printf 'output HEADLESS-1 resolution 1440x900 scale 1.5\ndefault_border none\n' > "$t/sway.conf"
WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 "$outils/bin/sway" -c "$t/sway.conf" > "$t/sway.log" 2>&1 &
P=$!; sleep 4
WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
[ -n "$WAYLAND_DISPLAY" ] || { echo "ÉCHEC : le bureau d'essai (sway) n'a pas démarré : $(tail -n 3 "$t/sway.log")"; kill $P 2>/dev/null; exit 1; }
export WAYLAND_DISPLAY
# Un clavier pour le bureau d'essai : sans clavier, le compositeur du navigateur n'a pas de presse-papiers à donner.
"$outils/bin/wtype" -s 240000 "" > /dev/null 2>&1 & K=$!
du_bureau="$(protocoles)"
# L'historique du presse-papiers du bureau, lancé comme dans hyprland.nix (son fichier va dans le dossier de l'essai).
export XDG_CACHE_HOME="$t/cache"
"$outils/bin/wl-paste" --watch "$outils/bin/cliphist" store > /dev/null 2>&1 & H=$!
prise_bureau="$(stat -c %i "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY")"
# Le compositeur du navigateur dessine ici sans carte graphique.
export WLR_RENDERER=pixman DISPLAY=:0
export SSH_AUTH_SOCK="$XDG_RUNTIME_DIR/gnupg/ssh" DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus" \
  HYPRLAND_INSTANCE_SIGNATURE=essai SECRET_ESSAI=nepasvoir GNUPGHOME="$HOME/.gnupg"
caches=("$HOME" "$HOME/.ssh/id_ed25519" "$HOME/.gnupg/private" "$HOME/.config/igor/cle.json" "$HOME/.mozilla" "$HOME/Documents/releve.pdf"
  "$XDG_RUNTIME_DIR/igor/prise" "$XDG_RUNTIME_DIR/hypr/socket" "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" "$XDG_RUNTIME_DIR" "$t" /root /home/user /etc/passwd /etc/shadow /etc/igor /etc/nixos /var /run/dbus /run/user/0/bus /tmp/.X11-unix)
base="$HOME/.local/share/igor/navigateur-isole"; r="$base/Téléchargements/rapport"
# Un profil piégé par un navigateur compromis : le fichier que le lanceur écrivait est un lien vers un fichier du
# dossier personnel.
mkdir -p "$base/profil/.config"; chmod -R go-rwx "$HOME/.local"
ln -s ../../../../../../.ssh/authorized_keys "$base/profil/.config/user-dirs.dirs"
[ "$(cat "$base/profil/.config/user-dirs.dirs")" = "les clés autorisées" ] || rate "le lien de l'essai ne mène pas au fichier visé"
export IGOR_ESSAI_SON="$t/son-recu" IGOR_ESSAI_ECHELLE=1.5
# Les prises et les tuyaux de la session AVANT : tout ce que les cloisons ouvrent doit naître dans « igor-cloisons »,
# le dossier que le service d'Igor ne voit pas (service.nix : InaccessiblePaths).
prises() { find "$XDG_RUNTIME_DIR" \( -type s -o -type p \) -not -path "$XDG_RUNTIME_DIR/igor-cloisons/*" | sort; }
cloisons="$XDG_RUNTIME_DIR/igor-cloisons"
prises_avant="$(prises)"
"$nav" attendre "${caches[@]}" /nix/store /proc/self > "$t/nav.log" 2>&1 &
N=$!
# Pendant que le navigateur tourne : les deux gestes du presse-papiers, puis « fini ».
i=0; while [ ! -f "$r" ] && [ $i -lt 300 ]; do sleep 0.1; i=$((i + 1)); done
[ "$(prises)" = "$prises_avant" ] && [ -S "$cloisons/navigateur-isole/$(cat "$cloisons/navigateur-isole/ecran" 2>/dev/null)" ] && [ "$(stat -c %a "$cloisons")" = 700 ] \
  && bon "navigateur ouvert : sa prise d'écran et son tuyau de son sont dans « igor-cloisons » (700), rien de neuf ailleurs dans la session" \
  || rate "le navigateur isolé ouvre une prise hors de « igor-cloisons » : $(prises | grep -vxF "$prises_avant" | tr '\n' ' ')"
noms_fenetres="$(SWAYSOCK="$(ls "$XDG_RUNTIME_DIR"/sway-ipc* | head -n 1)" "$outils/bin/swaymsg" -t get_tree | grep -o '"app_id": "[^"]*"')"
[ "$noms_fenetres" = '"app_id": "igor-navigateur-isole"' ] && bon "la fenêtre s'appelle « igor-navigateur-isole » (son liseré)" || rate "nom de la fenêtre du navigateur isolé : $noms_fenetres"
printf 'un texte ordinaire' | "$outils/bin/wl-copy" --type text/plain; sleep 1
"$pp" depuis > "$t/pp.log" 2>&1 && pris="$("$outils/bin/wl-paste" -n 2>/dev/null)" || pris="(échec : $(cat "$t/pp.log"))"
sleep 1; historique="$("$outils/bin/cliphist" list 2>/dev/null)"
printf 'du bureau\033[31m en rouge\r\001\n\tfin' | "$outils/bin/wl-copy" --type text/plain
"$pp" vers > "$t/pp.log" 2>&1 && envoye=oui || envoye="(échec : $(cat "$t/pp.log"))"
"$pp" ailleurs > /dev/null 2>&1; [ $? = 2 ] || rate "le geste du presse-papiers accepte un sens inconnu"
head -c 70000 /dev/zero | tr '\0' 'a' | "$outils/bin/wl-copy" --type text/plain
"$pp" vers > /dev/null 2>&1 && rate "un texte de plus de 64 Kio a été copié vers le navigateur" || bon "un texte de plus de 64 Kio n'est pas copié"
: > "$base/Téléchargements/fini"
wait $N || rate "igor-navigateur-banque a échoué : $(cat "$t/nav.log")"
[ "$(cat "$HOME/.ssh/authorized_keys")" = "les clés autorisées" ] && bon "un lien posé dans le profil ne fait écraser aucun fichier du dossier personnel" || rate "un fichier du dossier personnel a été écrasé à travers un lien du profil : $(cat "$HOME/.ssh/authorized_keys")"
if [ -f "$r" ]; then
  bon "ce que le navigateur écrit dans « Téléchargements » arrive dans son dossier à lui"
  for c in "${caches[@]}"; do grep -qxF "invisible $c" "$r" && bon "invisible : ${c#"$t"/}" || rate "VISIBLE dans la cloison : $c"; done
  grep -qxF "VISIBLE /nix/store" "$r" || rate "le magasin Nix devrait être visible"
  grep -qx "HOME=/isole" "$r" && grep -qx "PWD=/isole" "$r" || rate "le dossier personnel de la cloison n'est pas /isole"
  grep -qx "HOMES " "$r" && bon "aucun dossier personnel du portable dans la cloison" || rate "quelque chose dans /home : $(grep HOMES "$r")"
  grep -qx "COURANT pulse son wayland-0 " "$r" && grep -qx "ECRAN oui" "$r" && bon "de la session, seule une prise Wayland passe ; le reste (tuyau du son, serveur de son) est à lui" || rate "le dossier de session contient : $(grep COURANT "$r")"
  # Le son : en sortie seulement. Une seule sortie (le tuyau), aucune source que l'écho de cette sortie, et ce qu'il joue arrive au lecteur.
  grep -qx "SON SOURCES \[bureau.monitor \] SORTIES \[bureau \] JOUE" "$r" && bon "le son : une seule sortie (le tuyau), aucun micro ni aucune autre source" || rate "le son dans la cloison : $(grep '^SON' "$r")"
  [ "$(tr -dc U < "$t/son-recu" 2>/dev/null | wc -c)" -ge 150000 ] && bon "ce que le navigateur joue arrive au lecteur du bureau, par le tuyau" || rate "le son joué n'est pas arrivé au lecteur ($(wc -c < "$t/son-recu" 2>/dev/null) octets)"
  [ -d "$cloisons" ] && [ -z "$(ls -A "$cloisons")" ] && bon "le tuyau du son, la prise d'écran et le fichier d'état sont supprimés à la fermeture" || rate "il reste : $(ls -A "$cloisons")"
  # Le presse-papiers : un geste, un sens, du texte.
  [ "$pris" = "du navigateur" ] && bon "« depuis » : le texte copié dans le navigateur arrive au presse-papiers du bureau" || rate "« depuis » a donné : $pris"
  # Ce qui vient du navigateur isolé (un IBAN, un code) se colle, mais n'entre pas dans l'historique sur le disque.
  case "$historique" in *"un texte ordinaire"*) case "$historique" in *"du navigateur"*) rate "« depuis » : le texte pris au navigateur isolé est entré dans l'historique du presse-papiers (cliphist)" ;; *) bon "« depuis » : le texte se colle mais n'entre pas dans l'historique du presse-papiers (cliphist le garde pour un texte ordinaire, pas pour lui)" ;; esac ;;
    *) rate "l'historique du presse-papiers de l'essai ne tourne pas : l'essai ne prouverait rien ($historique)" ;; esac
  [ "$envoye" = oui ] && grep -qxF 'COLLE [ d u b u r e a u [ 3 1 m e n r o u g e \n \t f i n ]' "$r" && bon "« vers » : le texte du bureau arrive au navigateur, sans les caractères de commande (échappement, retour chariot)" || rate "« vers » : $envoye ; le navigateur colle : $(grep '^COLLE' "$r")"
  grep -q '^HABILLAGE \[/\* Igor : couleurs et police de la barre de Firefox.*\] \[user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);\]$' "$r" && bon "l'habillage : une feuille de style et un seul réglage, écrits dans son profil, de l'intérieur" || rate "habillage : $(grep '^HABILLAGE' "$r")"
  grep -qx "ECRAN_TAILLE width: 1440 px, height: 900 px" "$r" && bon "bureau agrandi à 150 % : le navigateur dessine avec tous les points de l'écran" || rate "taille de l'écran donné au navigateur : $(grep ECRAN_TAILLE "$r")"
  grep -qE 'CLAVIER .*\[ *(0x61|a),' "$r" && bon "le clavier du navigateur est celui du bureau (AZERTY)" || rate "clavier du navigateur : $(grep CLAVIER "$r")"
  # Cette prise est celle du compositeur du navigateur, pas celle du bureau.
  prise="$(sed -n 's/^PRISE //p' "$r")"; vus="$(sed -n 's/^PROTOCOLES //p' "$r")"
  [ -n "$prise" ] && [ "$prise" != "$prise_bureau" ] && bon "la prise Wayland reçue n'est pas celle du bureau" || rate "la prise reçue est celle du bureau (ou illisible) : « $prise », bureau « $prise_bureau »"
  case " $vus " in *" wl_compositor "*) bon "le navigateur a bien un écran : son propre compositeur lui répond" ;; *) rate "aucun compositeur ne répond dans la cloison : $vus" ;; esac
  for protocole in zwlr_layer_shell_v1 ext_session_lock_manager_v1; do
    case " $du_bureau " in *" $protocole "*) ;; *) rate "le bureau d'essai n'offre pas $protocole : l'essai ne prouverait rien" ;; esac
    case " $vus " in *" $protocole "*) rate "la cloison voit $protocole : c'est le compositeur du bureau" ;; *) bon "ce que seul le bureau offre est absent de la cloison : $protocole" ;; esac
  done
  grep -qx "TMP \[\]" "$r" && bon "son /tmp est vide : ni /tmp/.X11-unix ni aucune prise X11" || rate "son /tmp contient : $(grep '^TMP' "$r")"
  grep -qxF 'UTILISATEUR [XDG_DOWNLOAD_DIR="$HOME/Téléchargements"] regular file' "$r" && bon "le dossier des téléchargements est réglé dedans, dans un vrai fichier" || rate "réglage des téléchargements : $(grep '^UTILISATEUR' "$r")"
  env_vu="$(grep '^ENV ' "$r")"
  for v in DISPLAY WAYLAND_SOCKET IGOR_ECRAN_BUREAU SSH_AUTH_SOCK DBUS_SESSION_BUS_ADDRESS HYPRLAND_INSTANCE_SIGNATURE SECRET_ESSAI GNUPGHOME; do
    case " $env_vu " in *" $v "*) rate "la variable $v est passée dans la cloison" ;; *) bon "variable absente : $v" ;; esac
  done
  grep -q "^ECRIT /nix/store\|^ECRIT /etc" "$r" && rate "la cloison peut écrire hors de son dossier : $(grep '^ECRIT' "$r")" || bon "ni le magasin ni /etc ne s'écrivent"
  [ "$(cat "$base/profil/dans-le-profil" 2>/dev/null)" = profil ] && bon "son profil est gardé dans son dossier à lui" || rate "le profil n'est pas gardé"
  grep -qx "TEMPORAIRES ecrits" "$r" && bon "il peut écrire dans ses dossiers temporaires (perdus à la fermeture)" || rate "ses dossiers temporaires ne s'écrivent pas"
  grep -qx "HOTE navigateur-isole" "$r" || rate "le nom de machine n'est pas celui de la cloison"
  [ "$(sed -n 's/^PROCESSUS //p' "$r")" -le 8 ] && bon "il ne voit pas les autres programmes (les siens seulement, son serveur de son compris)" || rate "il voit $(grep PROCESSUS "$r") programmes"
  [ "$(stat -c %a "$base")" = 700 ] || rate "le dossier du navigateur isolé n'est pas en 700"
  echo "      (la racine de la cloison : $(sed -n 's/^RACINE //p' "$r"))"
else
  rate "la sonde n'a rien écrit : $(cat "$t/nav.log")"
fi
# Sans écran Wayland : refus net.
WAYLAND_DISPLAY=wayland-absent "$nav" > /dev/null 2>&1 && rate "lancé sans écran Wayland"
WAYLAND_DISPLAY=../../etc "$nav" > /dev/null 2>&1 && rate "un nom d'écran avec « / » a été accepté"
# Un dossier attendu remplacé par un lien : refus net, rien n'est lancé.
rm -f "$r" "$base/Téléchargements/fini"; mv "$base/profil/.config" "$base/profil/.config-vrai"; ln -s "$HOME/.ssh" "$base/profil/.config"
"$nav" > /dev/null 2>&1; [ $? -ne 0 ] && [ ! -e "$r" ] && [ ! -e "$HOME/.ssh/user-dirs.dirs" ] && bon "un dossier du profil remplacé par un lien : rien n'est lancé" || rate "lancé malgré un lien à la place d'un dossier du profil"
rm "$base/profil/.config"; mv "$base/profil/.config-vrai" "$base/profil/.config"
mv "$base/profil/.mozilla/firefox/isole/chrome" "$base/profil/.mozilla/firefox/isole/chrome-vrai"; ln -s "$HOME/.ssh" "$base/profil/.mozilla/firefox/isole/chrome"
"$nav" > /dev/null 2>&1; [ $? -ne 0 ] && [ ! -e "$r" ] && [ ! -e "$HOME/.ssh/userChrome.css" ] && bon "le dossier de l'habillage remplacé par un lien : rien n'est lancé, rien n'est écrit dans le dossier personnel" || rate "lancé malgré un lien à la place du dossier de l'habillage"
rm "$base/profil/.mozilla/firefox/isole/chrome"; mv "$base/profil/.mozilla/firefox/isole/chrome-vrai" "$base/profil/.mozilla/firefox/isole/chrome"
# Si le compositeur du navigateur rendait la prise du bureau, la cloison ne s'ouvrirait pas.
cloison="$(grep -o '/nix/store/[a-z0-9]*-igor-navigateur-cloison' "$nav" | head -n 1)"
[ -n "$cloison" ] && { IGOR_ECRAN_BUREAU="$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" IGOR_NAVIGATEUR_BASE="$base" "$cloison" > /dev/null 2>&1; [ $? -ne 0 ]; } && [ ! -e "$r" ] && bon "avec la prise du bureau, la cloison refuse de s'ouvrir" || rate "la cloison s'est ouverte avec la prise du bureau"
[ -n "$cloison" ] && { IGOR_ECRAN_BUREAU="" IGOR_NAVIGATEUR_BASE="$base" "$cloison" > /dev/null 2>&1; [ $? -ne 0 ]; } && [ ! -e "$r" ] && bon "sans savoir quelle est la prise du bureau, la cloison refuse de s'ouvrir" || rate "la cloison s'est ouverte sans connaître la prise du bureau"
# Navigateur fermé : le geste du presse-papiers ne copie rien, même si un fichier d'état piégé traîne.
printf 'secret du bureau' | "$outils/bin/wl-copy" --type text/plain
"$pp" vers > /dev/null 2>&1 && rate "le geste a copié alors que le navigateur est fermé" || bon "navigateur fermé : le geste du presse-papiers ne fait rien"
mkdir -p -m 700 "$cloisons/navigateur-isole"; ln -s "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" "$cloisons/navigateur-isole/wayland-9"
printf 'wayland-9\n' > "$cloisons/navigateur-isole/ecran"
"$pp" depuis > /dev/null 2>&1 && rate "le geste a pris la prise du bureau pour celle du navigateur" || bon "un fichier d'état qui désigne la prise du bureau (par un lien) est refusé"
printf '../../%s\n' "$WAYLAND_DISPLAY" > "$cloisons/navigateur-isole/ecran"
"$pp" depuis > /dev/null 2>&1 && rate "le geste a suivi un chemin" || bon "un fichier d'état qui désigne un chemin est refusé"
rm "$cloisons/navigateur-isole/ecran" "$cloisons/navigateur-isole/wayland-9"; rmdir "$cloisons/navigateur-isole"

# Les deux ouvertures fermées (et sans habillage) : ni son, ni fichier d'état, ni geste.
rm -f "$r" "$t/son-recu"
"$nav_ferme" attendre "${caches[@]}" > "$t/nav.log" 2>&1 &
N=$!
i=0; while [ ! -f "$r" ] && [ $i -lt 300 ]; do sleep 0.1; i=$((i + 1)); done
[ ! -e "$cloisons/navigateur-isole/ecran" ] && [ -z "$(ls -d "$cloisons"/navigateur-son.* 2>/dev/null)" ] && [ "$(prises)" = "$prises_avant" ] && bon "ouvertures fermées : ni tuyau de son ni fichier d'état ; sa prise d'écran toujours dans « igor-cloisons »" || rate "ouvertures fermées, mais il y a : $(ls "$XDG_RUNTIME_DIR" "$cloisons")"
"$pp_ferme" depuis > /dev/null 2>&1 && rate "ouvertures fermées : le geste du presse-papiers a copié" || bon "ouvertures fermées : le geste du presse-papiers ne trouve aucun navigateur"
: > "$base/Téléchargements/fini"
wait $N || rate "igor-navigateur-banque (ouvertures fermées) a échoué : $(cat "$t/nav.log")"
grep -qx "COURANT wayland-0 " "$r" && grep -qx "SON " "$r" && [ ! -e "$t/son-recu" ] && bon "ouvertures fermées : de la session, seule la prise Wayland ; aucun serveur de son, aucun lecteur" || rate "ouvertures fermées : $(grep -E '^(COURANT|SON)' "$r")"

# ----- la machine jetable -----
# (Ces essais tournent en root dans le banc : la commande refuse root, sauf pour cet essai.)
export TMPDIR="$t/tmp" IGOR_ESSAI_ROOT=1; mkdir -p "$TMPDIR"
r="$t/vm-rapport"
[ "$(id -u)" != 0 ] || { ( unset IGOR_ESSAI_ROOT; "$jet" > /dev/null 2>&1 ); [ $? = 1 ] && bon "igor-jetable refuse de tourner en root" || rate "igor-jetable a accepté root"; }
echo "le contenu" > "$t/maison/Documents/facture \$(touch PIRATE) ; x.pdf"
ln -s "$t/maison/Documents/facture \$(touch PIRATE) ; x.pdf" "$t/maison/lien.pdf"
( cd "$t/maison" && NIX_DISK_IMAGE=/tmp/piege SHARED_DIR="$HOME" QEMU_NET_OPTS=piege QEMU_OPTS="-usb -device usb-host" "$jet" "Documents/facture \$(touch PIRATE) ; x.pdf" ) > "$r" 2> "$t/jet.log" || rate "igor-jetable a échoué : $(cat "$t/jet.log")"
grep -qxF 'FICHIERS facture $(touch PIRATE) ; x.pdf|' "$r" && bon "le fichier est dans le dossier d'échange, sous son nom, seul" || rate "dossier d'échange : $(grep FICHIERS "$r")"
grep -qx "DROITS -r--r--r-- regular file" "$r" && grep -qx "CONTENU le contenu" "$r" && bon "c'est une copie, en lecture seule" || rate "droits : $(grep DROITS "$r")"
grep -qx "DOSSIER dr-xr-xr-x" "$r" && ! grep -q "^ECRIT" "$r" && grep -qx "TRAVAIL ecrit" "$r" && bon "le bac n'écrit ni dans l'échange, ni dans le magasin, ni à sa racine : seulement dans son dossier de travail" || rate "écritures du bac : $(grep -E '^(DOSSIER|ECRIT|TRAVAIL)' "$r")"
sans_reseau='-vga virtio -display gtk,zoom-to-fit=off,show-menubar=off -serial none -parallel none -monitor none -audio none -sandbox on,obsolete=deny,elevateprivileges=deny,spawn=deny,resourcecontrol=deny'
grep -qxF "QEMU_OPTS=[$sans_reseau]" "$r" && bon "QEMU reçoit : un affichage dans sa fenêtre, ni port série, ni parallèle, ni console, ni son, son filtre d'appels système, et pas de carte réseau" || rate "options de QEMU : $(grep QEMU_OPTS "$r")"
grep -qx "CARTES lo" "$r" && grep -qx "NOMS absent" "$r" && grep -q "^RESEAU prive-192 refuse" "$r" && bon "sans « --reseau », le bac lui-même n'a aucun réseau" || rate "réseau du bac : $(grep -E '^(CARTES|NOMS|RESEAU)' "$r" | tr '\n' ' ')"
grep -qxF "NIX_DISK_IMAGE=[absent]" "$r" && grep -qxF "SHARED_DIR=[absent]" "$r" && bon "l'environnement ne peut ajouter ni disque, ni dossier partagé, ni option de QEMU" || rate "l'environnement est passé"
grep -qx "ENV GDK_BACKEND HOME IGOR_JETABLE_ECHANGE LANG PATH PWD QEMU_KERNEL_PARAMS QEMU_OPTS SHLVL TMPDIR USE_TMPDIR WAYLAND_DISPLAY XDG_RUNTIME_DIR XDG_SESSION_TYPE _ " "$r" && bon "l'environnement du bac est celui qu'on lui donne, rien de la session" || rate "environnement du bac : $(grep '^ENV' "$r")"
grep -qx "ARGS=0" "$r" || rate "des arguments sont passés à QEMU"
for c in "$t/maison" "$t/maison/.ssh/id_ed25519" "$t/maison/.gnupg/private" "$t/maison/.config/igor/cle.json" "$t/maison/Documents" "$t/run" "$t/run/igor/prise" "$t/run/hypr/socket" "$t" /root /home /home/user /etc/passwd /etc/shadow /etc/igor /etc/nixos /var /run/dbus /tmp/.X11-unix /dev/dri /dev/snd /dev/net/tun /sys/class; do
  grep -qxF "invisible $c" "$r" && bon "invisible du bac : ${c#"$t"/}" || rate "VISIBLE dans le bac de QEMU : $c"
done
grep -qx "COURANT wayland-0 " "$r" && bon "de la session, le bac ne reçoit qu'une prise Wayland" || rate "session du bac : $(grep COURANT "$r")"
prise="$(sed -n 's/^PRISE //p' "$r")"; vus="$(sed -n 's/^PROTOCOLES //p' "$r")"
[ -n "$prise" ] && [ "$prise" != "$prise_bureau" ] && case " $vus " in *" wl_compositor "*) true ;; *) false ;; esac && case " $vus " in *" zwlr_layer_shell_v1 "*|*" ext_session_lock_manager_v1 "*) false ;; *) true ;; esac \
  && bon "cette prise est celle d'un compositeur à elle, pas celle du bureau" || rate "la prise du bac : « $prise » (bureau « $prise_bureau »), protocoles : $vus"
grep -qx "DROITSNOYAU CapPrm: 0000000000000000 CapEff: 0000000000000000 CapBnd: 0000000000000000 " "$r" && bon "le bac n'a aucun droit du noyau (ni présent, ni possible)" || rate "droits du bac : $(grep DROITSNOYAU "$r")"
grep -qx "HOTE machine-jetable" "$r" && [ "$(sed -n 's/^PROCESSUS //p' "$r")" -le 6 ] && bon "il ne voit pas les autres programmes" || rate "le bac voit : $(grep -E '^(HOTE|PROCESSUS)' "$r")"
echo "      (la racine du bac : $(sed -n 's/^RACINE //p' "$r"))"
[ -z "$(ls -A "$TMPDIR")" ] && bon "le dossier de travail est supprimé à la fin" || rate "il reste : $(ls -A "$TMPDIR")"
[ -z "$(find "$t" -name PIRATE)" ] && bon "le nom piégé n'a rien exécuté" || rate "le nom de fichier a été exécuté"
[ "$(cat "$t/maison/Documents/facture \$(touch PIRATE) ; x.pdf")" = "le contenu" ] || rate "l'original a été touché"
"$jet" "$t/maison/lien.pdf" > "$r" 2>/dev/null; grep -qx "DROITS -r--r--r-- regular file" "$r" && bon "un lien est copié comme un fichier, pas comme un lien" || rate "lien : $(grep DROITS "$r")"

# Le réseau demandé : un service écoute sur le portable (en boucle locale) ; la machine ne doit pas le joindre.
"$outils/bin/python3" - "$t/joint" <<'PY' &
import socket, sys
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("127.0.0.1", 18765)); s.listen(8)
while True:
    c, _ = s.accept(); open(sys.argv[1], "w").write("joint"); c.send(b"portable"); c.close()
PY
ecoute=$!; sleep 0.5
"$jet" --reseau > "$r" 2> "$t/jet.log" || rate "igor-jetable --reseau a échoué : $(cat "$t/jet.log")"
grep -qxF "QEMU_OPTS=[$sans_reseau -nic user,model=virtio-net-pci,ipv6=off]" "$r" && grep -qxF "FICHIERS " "$r" && bon "« --reseau » ajoute une carte réseau (IPv4 seulement) ; sans fichier, l'échange est vide" || rate "--reseau : $(grep -E '^(QEMU_OPTS|FICHIERS)' "$r")"
grep -qx "CARTES lo tap0" "$r" && grep -qx "NOMS nameserver 10.0.2.3" "$r" && bon "avec le réseau, le bac a une seule carte, et le relais de noms pour tout DNS" || rate "réseau du bac : $(grep -E '^(CARTES|NOMS)' "$r" | tr '\n' ' ')"
for cible in portable-par-la-passerelle portable-en-boucle prive-10 prive-172 prive-192 lien-local operateur ipv6; do
  grep -q "^RESEAU $cible refuse" "$r" && bon "depuis le bac, refusé tout de suite : $cible" || rate "depuis le bac, $cible : $(grep "^RESEAU $cible" "$r")"
done
[ ! -e "$t/joint" ] && bon "le service qui écoute sur le portable n'a reçu aucune connexion de la machine" || rate "la machine a joint un service du portable"
grep -qx "DROITSNOYAU CapPrm: 0000000000000000 CapEff: 0000000000000000 CapBnd: 0000000000000000 " "$r" && bon "avec le réseau non plus, le bac n'a aucun droit : il ne peut pas défaire le pare-feu" || rate "droits du bac avec le réseau : $(grep DROITSNOYAU "$r")"
kill "$ecoute" 2>/dev/null; wait "$ecoute" 2>/dev/null

# Le pare-feu de la machine, chargé dans un vrai noyau (un réseau à part, avec une fausse sortie) : ce qui est refusé, ce qui sort.
REGLES="$regles" PATH="$outils/bin:$PATH" unshare --user --map-root-user --net bash -c '
  ip link set lo up; ip link add sortie type veth peer name bout; ip link set sortie up; ip link set bout up
  ip addr add 10.0.2.100/24 dev sortie; ip neigh add 10.0.2.2 lladdr 02:00:00:00:00:01 dev sortie; ip neigh add 10.0.2.3 lladdr 02:00:00:00:00:02 dev sortie
  ip route add default via 10.0.2.2 dev sortie
  # (L IPv6, si ce noyau l a : sinon ses refus ne sont pas essayés ici, et le compte affiché le montre.)
  { ip -6 addr add 2001:db8:1::2/64 dev sortie nodad && ip -6 neigh add 2001:db8:1::1 lladdr 02:00:00:00:00:01 dev sortie && ip -6 route add default via 2001:db8:1::1 dev sortie; } 2>/dev/null || true
  nft -f "$REGLES" || { echo "RATE chargement"; exit 0; }
  python3 - <<"PY"
import json, socket, subprocess
def partis():
    return json.loads(subprocess.check_output(["ip", "-j", "-s", "link", "show", "sortie"]))[0]["stats64"]["tx"]["packets"]
def sort(adresse, port=4000, tcp=False):
    famille = socket.AF_INET6 if ":" in adresse else socket.AF_INET
    avant = partis()
    try:
        s = socket.socket(famille, socket.SOCK_STREAM if tcp else socket.SOCK_DGRAM); s.settimeout(0.3)
        s.connect((adresse, port)) if tcp else s.sendto(b"x", (adresse, port))
    except OSError:
        pass
    return partis() > avant
refuses = ["0.1.2.3", "10.0.2.2", "10.0.2.3", "10.9.8.7", "100.64.0.1", "100.127.255.254", "127.0.0.2", "169.254.169.254", "172.16.0.1", "172.31.255.254",
           "192.0.0.1", "192.168.0.1", "192.168.255.254", "198.18.0.1", "198.19.255.254", "224.0.0.251", "239.255.255.250", "240.0.0.1", "255.255.255.255",
           "2001:db8:1::1", "2001:4860:4860::8888", "fd00::1"]
# Ce qui doit sortir : des adresses de documentation, et les adresses juste avant et juste après chaque plage refusée.
import ipaddress
plages = [ipaddress.ip_network(p) for p in ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
                                             "192.0.0.0/24", "192.168.0.0/16", "198.18.0.0/15", "224.0.0.0/4", "240.0.0.0/4"]]
bords = [a for p in plages for a in ([p[0] - 1] if int(p[0]) else []) + ([p[-1] + 1] if int(p[-1]) < 2**32 - 1 else []) if not any(a in q for q in plages)]
dehors = ["192.0.2.9", "198.51.100.9", "203.0.113.9"] + sorted({str(a) for a in bords})
try:
    socket.socket(socket.AF_INET6, socket.SOCK_DGRAM)
except OSError:
    refuses = [a for a in refuses if ":" not in a]
    print("note : ce noyau n a pas l IPv6, ses refus ne sont pas essayés")
for a in refuses:
    for tcp in (False, True):
        print("%s refuse %s %s" % ("RATE" if sort(a, tcp=tcp) else "ok", a, "tcp" if tcp else "udp"))
for a in dehors:
    for tcp in (False, True):
        print("%s sort %s %s" % ("ok" if sort(a, tcp=tcp) else "RATE", a, "tcp" if tcp else "udp"))
print("%s sort relais-de-noms udp" % ("ok" if sort("10.0.2.3", 53) else "RATE"))
print("%s sort relais-de-noms tcp" % ("ok" if sort("10.0.2.3", 53, tcp=True) else "RATE"))
PY
' > "$t/regles.log" 2>&1
if grep -q "^RATE" "$t/regles.log" || ! grep -q "^ok sort relais-de-noms tcp" "$t/regles.log"; then rate "le pare-feu de la machine jetable : $(grep -v '^ok' "$t/regles.log" | head -n 8 | tr '\n' ' ')"
else bon "le pare-feu de la machine, dans un vrai noyau : $(grep -c '^ok refuse' "$t/regles.log") essais refusés (adresses privées et réservées$(grep -q 'ok refuse 2001' "$t/regles.log" && echo ", IPv6" || echo " ; IPv6 NON essayée : ce noyau ne l'a pas")), $(grep -c '^ok sort' "$t/regles.log") qui sortent (l'extérieur, le relais de noms)"; fi

# Un lien : validé, écrit dans l'échange en lecture seule, jamais interprété ; le réseau s'ouvre avec lui.
"$jet" --lien 'https://exemple.example/page?a=1&b=$(touch%20PIRATE);c#haut' > "$r" 2> "$t/jet.log" || rate "igor-jetable --lien a échoué : $(cat "$t/jet.log")"
grep -qxF 'FICHIERS .igor-lien|' "$r" && grep -qxF 'CONTENU https://exemple.example/page?a=1&b=$(touch%20PIRATE);c#haut' "$r" && grep -qx "DROITS -r--r--r-- regular file" "$r" \
  && bon "« --lien » : l'adresse est écrite telle quelle dans l'échange, en lecture seule, sans être interprétée" || rate "--lien : $(grep -E '^(FICHIERS|CONTENU|DROITS)' "$r" | tr '\n' ' ')"
grep -qxF "QEMU_OPTS=[$sans_reseau -nic user,model=virtio-net-pci,ipv6=off]" "$r" && grep -qx "CARTES lo tap0" "$r" && bon "« --lien » ouvre le réseau de la machine, le même que « --reseau » (vers l'extérieur seulement)" || rate "--lien, réseau : $(grep -E '^(QEMU_OPTS|CARTES)' "$r" | tr '\n' ' ')"
[ -z "$(find "$t" -name PIRATE 2>/dev/null)" ] || rate "le lien a été exécuté"
rm -f "$r"
long="https://exemple.example/$(head -c 2100 /dev/zero | tr '\0' a)"
refuser() { "$jet" --lien "$1" > "$r" 2>/dev/null; [ $? = 2 ] && [ ! -s "$r" ] && bon "lien refusé : $2" || rate "lien accepté : $2"; rm -f "$r"; }
refuser 'file:///etc/passwd' "file://"
refuser 'javascript:alert(1)' "javascript:"
refuser 'ftp://exemple.example/' "ftp://"
refuser 'exemple.example' "sans http ni https"
refuser 'https://' "sans nom de machine"
refuser 'https://exemple.example/a b' "avec une espace"
refuser "https://exemple.example/a
https://autre.example/" "sur deux lignes"
refuser 'https://exemple.example/"; touch PIRATE; "' "avec des guillemets"
refuser "https://exemple.example/'x'" "avec une apostrophe"
refuser 'https://exemple.example/`id`' "avec un accent grave"
refuser 'https://exemple.example/a\b' "avec une barre inverse"
refuser 'https://ami@exemple.example/' "avec un identifiant avant le nom"
refuser 'https://[::1]/' "une adresse entre crochets"
refuser 'https://exemple.example/é' "hors ASCII"
refuser '--reseau' "une option à la place de l'adresse"
refuser "$long" "de plus de 2048 caractères"
refuser '' "vide"
"$jet" --lien https://exemple.example/ fichier > "$r" 2>/dev/null; [ $? = 2 ] && [ ! -s "$r" ] && bon "un lien et un fichier ensemble sont refusés" || rate "lien et fichier acceptés ensemble"
echo x > "$t/maison/.igor-lien"; "$jet" "$t/maison/.igor-lien" > "$r" 2>/dev/null; [ $? = 2 ] && [ ! -s "$r" ] && bon "un fichier qui porterait le nom réservé au lien est refusé" || rate "le nom réservé a été accepté"
rm -f "$r"
"$jet" "$t/maison" > "$r" 2>/dev/null; [ $? = 2 ] && [ ! -s "$r" ] && bon "un dossier est refusé" || rate "un dossier a été accepté"
"$jet" a b > "$r" 2>/dev/null; [ $? = 2 ] && [ ! -s "$r" ] && bon "deux fichiers sont refusés" || rate "deux fichiers acceptés"
"$jet" --autre > "$r" 2>/dev/null; [ $? = 2 ] && [ ! -s "$r" ] && bon "une option inconnue est refusée" || rate "option inconnue acceptée"
"$jet" /nonexistent/x > /dev/null 2>&1; [ $? = 2 ] || rate "un fichier absent a été accepté"
( unset WAYLAND_DISPLAY; XDG_RUNTIME_DIR="$t/vide" "$jet" > "$r" 2>/dev/null ); [ $? = 1 ] && [ ! -s "$r" ] && bon "sans écran Wayland : rien n'est lancé" || rate "lancé sans écran Wayland"
# Avec la prise du bureau, l'étage qui enferme refuse.
etage="$(grep -o '/nix/store/[a-z0-9]*-igor-jetable-etage' "$jet" | head -n 1)"
[ -n "$etage" ] && { IGOR_ECRAN_BUREAU="$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" IGOR_JETABLE_TRAVAIL="$t" IGOR_JETABLE_RESEAU=non IGOR_JETABLE_UID=0 IGOR_JETABLE_GID=0 "$etage" > "$r" 2>/dev/null; [ $? -ne 0 ]; } && [ ! -s "$r" ] && bon "avec la prise du bureau, le bac de la machine refuse de s'ouvrir" || rate "le bac s'est ouvert avec la prise du bureau"

# Le vrai QEMU, dans le bac, avec ces options (sans machine invitée, sans KVM ici) : il les accepte et reste en marche.
"$jet_qemu" > "$t/qemu.log" 2>&1 & Q=$!
sleep 4
[ "$(prises)" = "$prises_avant" ] && [ -n "$(find "$cloisons" -type s 2>/dev/null)" ] && bon "machine ouverte : la prise de son écran est dans « igor-cloisons », rien de neuf ailleurs dans la session" \
  || rate "la machine jetable ouvre une prise hors de « igor-cloisons » : $(prises | grep -vxF "$prises_avant" | tr '\n' ' ')"
wait $Q; qcode=$?
[ -z "$(ls -A "$cloisons")" ] || rate "la machine jetable laisse dans « igor-cloisons » : $(ls -A "$cloisons")"
[ $qcode = 124 ] && bon "le vrai QEMU accepte ces options dans le bac, ouvre son affichage et reste en marche (arrêté par l'essai après 8 s)" || rate "QEMU dans le bac (code $qcode) : $(tail -n 4 "$t/qemu.log" | tr '\n' ' ')"
"$jet_qemu" --reseau > "$t/qemu.log" 2>&1; qcode=$?
[ $qcode = 124 ] && bon "de même avec la carte réseau, dans le réseau à part" || rate "QEMU dans le bac, avec le réseau (code $qcode) : $(tail -n 4 "$t/qemu.log" | tr '\n' ' ')"
# Ce que la machine reçoit d'autre, dans la configuration évaluée : aucun partage en écriture, pas de carte réseau d'office.
nix eval --impure --json --expr "(builtins.getFlake \"path:$bureau\").nixosConfigurations.exemple.config.igor.portable.cloisons.invitee" > "$t/invitee.json" 2> "$t/invitee.log" \
  && "$outils/bin/python3" - "$t/invitee.json" 2>> "$t/invitee.log" <<'PY' && bon "la machine évaluée : deux partages en lecture seule (magasin, échange), pas de disque, « -nic none », aucun appareil de l'hôte" || rate "la machine évaluée : $(tail -n 3 "$t/invitee.log")"
import json, sys
c = json.load(open(sys.argv[1]))
assert sorted(c["partages"]) == ["echange", "nix-store"], c["partages"]
assert not any(p["writable"] for p in c["partages"].values()), c["partages"]
assert c["reseau"] == ["-nic none"], c["reseau"]
assert c["disque"] is None and c["magasinInscriptible"] is False
options = " ".join(c["options"])
for interdit in ["usb-host", "-audiodev", "-soundhw", "hda", "-serial", "-chardev pty", "-chardev tty", "-drive", "-cdrom", "hostfwd", "guestfwd", "smb=", "-virtfs"]:
    assert interdit not in options, interdit
PY

# ----- le service d'Igor : ce qu'il ne doit pas voir -----
# Relu dans l'unité évaluée (systemd ne tourne pas ici) : « igor-cloisons » et les prises de Whonix lui sont cachés ;
# et la vraie commande de préparation crée « igor-cloisons » avant lui (sans quoi il n'y aurait rien à cacher).
caches_service="$(nix eval --json "path:$bureau#nixosConfigurations.exemple.config.systemd.user.services.igor-bureau.serviceConfig.InaccessiblePaths" 2>/dev/null)"
[ "$caches_service" = '["%t/igor-cloisons","%t/libvirt","-/run/igor-whonix"]' ] && bon "le service d'Igor : « igor-cloisons » (navigateur isolé, machine jetable), les machines persistantes et les prises de Whonix lui sont cachés (relu, pas exécuté)" || rate "le service d'Igor voit les prises des cloisons : InaccessiblePaths = $caches_service"
preparer="$(nix eval --raw "path:$bureau#nixosConfigurations.exemple.config.systemd.user.services.igor-bureau-preparer.serviceConfig.ExecStart" 2>/dev/null)"
rmdir "$cloisons" 2>/dev/null
# (La commande n'est qu'un texte dans l'unité : un fichier qui la cite suffit à la faire construire.)
nix build --no-link --impure --expr "let f = builtins.getFlake \"path:$bureau\"; in f.nixosConfigurations.exemple.pkgs.writeText \"essai-preparer\" f.nixosConfigurations.exemple.config.systemd.user.services.igor-bureau-preparer.serviceConfig.ExecStart" > /dev/null 2>&1
if [ -n "$preparer" ] && [ -x "$preparer" ] && "$preparer" && [ -d "$cloisons" ] && [ ! -L "$cloisons" ] && [ "$(stat -c %a "$cloisons")" = 700 ]; then
  bon "la préparation du service crée « igor-cloisons » (700) avant lui"
else rate "la préparation du service ne crée pas « igor-cloisons »"; fi
rmdir "$cloisons"; ln -s "$HOME" "$cloisons"
"$preparer" > /dev/null 2>&1 && rate "la préparation accepte un lien à la place de « igor-cloisons »" || bon "un lien à la place de « igor-cloisons » : la préparation échoue, le service ne démarre pas"
"$nav" > /dev/null 2>&1 && rate "le navigateur isolé s'ouvre avec un lien à la place de « igor-cloisons »" || bon "un lien à la place de « igor-cloisons » : le navigateur isolé ne s'ouvre pas"
rm "$cloisons"

# ----- le navigateur isolé : ses réglages de sécurité sont verrouillés -----
# Le vrai paquet que la commande par défaut lance (ici, la sonde le remplaçait) : ses politiques, lues dans le paquet
# construit. Firefox lui-même n'est pas lancé : que ces politiques soient bien appliquées se lit dans « about:policies ».
nix build --no-link --impure --expr "let f = builtins.getFlake \"path:$bureau\"; in f.nixosConfigurations.exemple.pkgs.writeText \"essai-commande\" (builtins.head f.nixosConfigurations.exemple.config.igor.portable.navigateurIsole.commande)" > /dev/null 2>&1
firefox="$(nix eval --raw --impure --expr "builtins.head (builtins.getFlake \"path:$bureau\").nixosConfigurations.exemple.config.igor.portable.navigateurIsole.commande" 2>/dev/null)"
politiques="$(dirname "$(dirname "$firefox")")/lib/firefox/distribution/policies.json"
[ -x "$firefox" ] && "$outils/bin/python3" - "$politiques" > "$t/politiques.log" 2>&1 <<'PY' && bon "le navigateur isolé : $(cat "$t/politiques.log")" || rate "les réglages de sécurité du navigateur isolé ne sont pas verrouillés : $(tail -n 2 "$t/politiques.log" | tr '\n' ' ')"
import json, sys
p = json.load(open(sys.argv[1]))["policies"]
verrouillees = {n: v for n, v in p["Preferences"].items()}
assert verrouillees and all(v["Status"] == "locked" for v in verrouillees.values()), verrouillees
attendues = {"media.peerconnection.enabled": False, "browser.safebrowsing.malware.enabled": True, "browser.safebrowsing.phishing.enabled": True,
             "network.IDN_show_punycode": True, "pdfjs.enableScripting": False}
for nom, valeur in attendues.items():
    assert verrouillees[nom]["Value"] is valeur, nom
assert p["HttpsOnlyMode"] == "force_enabled"
assert p["DisableSecurityBypass"] == {"InvalidCertificate": True, "SafeBrowsing": True}
assert p["ExtensionSettings"]["*"]["installation_mode"] == "blocked"
assert p["DNSOverHTTPS"] == {"Enabled": False, "Locked": True}
assert p["EnableTrackingProtection"]["Value"] is True and p["EnableTrackingProtection"]["Locked"] is True
for appareil in ("Camera", "Microphone", "Location"):
    assert p["Permissions"][appareil] == {"BlockNewRequests": True, "Locked": True}, appareil
assert p["Proxy"] == {"Mode": "none", "Locked": True}
# Rien de relâché : aucune politique qui désactive une protection.
texte = json.dumps(p)
for interdit in ("security.tls.version.min", "security.mixed_content", "dom.security.https_only_mode\": {\"Value\": false", "xpinstall.signatures.required"):
    assert interdit not in texte, interdit
print("%d réglages verrouillés, HTTPS seulement, pas d'extension, pas de contournement d'une alerte de certificat (lu dans le paquet, Firefox non lancé)" % len(verrouillees))
PY

kill $H 2>/dev/null
kill $P $K 2>/dev/null; wait $P 2>/dev/null
unset DISPLAY WLR_RENDERER
cd /; chmod -R u+w "$t" 2>/dev/null; rm -rf "$t"
[ $code -eq 0 ] && echo "Cloisons : tout est conforme (le vrai navigateur, cage dans Hyprland et la machine virtuelle ne sont pas essayés ici)."
exit $code

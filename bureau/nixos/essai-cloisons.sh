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
# - igor-jetable : la copie du fichier (une copie, en lecture seule, y compris d'un lien et d'un nom piégé),
#   pas de réseau sans « --reseau », le dossier de travail supprimé à la fin, les refus.
# Ce que cela N'ESSAIE PAS : un vrai navigateur dans la cloison (carte graphique, polices), cage dans Hyprland (sa
# fenêtre, sa taille, le clavier ; ici le bureau est joué par sway, en rendu logiciel), la machine
# virtuelle elle-même (démarrage, bureau, dossier d'échange vu de l'intérieur, absence de réseau vue de
# l'intérieur) : il faut un écran et KVM. (La machine a été démarrée une fois à la main, en émulation, jusqu'au
# fichier ouvert en lecture seule ; ce n'est pas un essai rejouable.)
set -u
ici="$(cd "$(dirname "$0")" && pwd)"; bureau="$(dirname "$ici")"
t="$(mktemp -d)"
code=0
rate() { echo "ÉCHEC : $1"; code=1; }
bon() { echo "ok    : $1"; }

# ----- la sonde du navigateur : elle dit ce qu'elle voit, dans le dossier des téléchargements -----
cat > "$t/sonde-nav.sh" <<'SONDE'
r="$HOME/Téléchargements/rapport"
{
  for chemin in "$@"; do if [ -e "$chemin" ] || [ -L "$chemin" ]; then echo "VISIBLE $chemin"; else echo "invisible $chemin"; fi; done
  echo "HOME=$HOME"; echo "PWD=$(pwd)"
  echo "ENV $(env | cut -d= -f1 | sort | tr '\n' ' ')"
  echo "RACINE $(ls / | sort | tr '\n' ' ')"
  echo "HOMES $(ls /home 2>/dev/null | tr '\n' ' ')"
  echo "COURANT $(ls "$XDG_RUNTIME_DIR" | tr '\n' ' ')"
  [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && echo "ECRAN oui"
  echo "PRISE $(stat -c %i "$XDG_RUNTIME_DIR/wayland-0")"
  echo "PROTOCOLES $(wayland-info 2>/dev/null | grep -o "interface: '[a-z0-9_]*'" | cut -d"'" -f2 | sort -u | tr '\n' ' ')"
  echo "TMP [$(ls -A /tmp | tr '\n' ' ')]"
  echo "UTILISATEUR [$(cat "$HOME/.config/user-dirs.dirs" 2>/dev/null)] $(stat -c %F "$HOME/.config/user-dirs.dirs" 2>/dev/null)"
  if touch /nix/store/essai 2>/dev/null; then echo "ECRIT /nix/store"; fi
  if touch /etc/essai 2>/dev/null; then echo "ECRIT /etc"; fi
  if touch "$XDG_RUNTIME_DIR/wayland-0" 2>/dev/null && echo x 2>/dev/null > "$XDG_RUNTIME_DIR/wayland-0"; then echo "ECRIT ecran"; fi
  echo "profil" > "$HOME/dans-le-profil" && echo "PROFIL ecrit"
  touch "$XDG_RUNTIME_DIR/a-lui" /tmp/a-lui /dev/shm/a-lui && echo "TEMPORAIRES ecrits"
  echo "HOTE $(cat /proc/sys/kernel/hostname)"
  echo "PROCESSUS $(ls /proc | grep -c '^[0-9]')"
} > "$r" 2>&1
SONDE
cat > "$t/sonde-vm.sh" <<'SONDE'
{
  echo "ECHANGE=$IGOR_JETABLE_ECHANGE"; echo "TMPDIR=$TMPDIR"; echo "USE_TMPDIR=$USE_TMPDIR"; echo "QEMU_OPTS=[$QEMU_OPTS]"
  echo "ARGS=$#"; echo "NIX_DISK_IMAGE=[${NIX_DISK_IMAGE-absent}]"; echo "SHARED_DIR=[${SHARED_DIR-absent}]"
  echo "FICHIERS $(ls -A "$IGOR_JETABLE_ECHANGE" | tr '\n' '|')"
  for f in "$IGOR_JETABLE_ECHANGE"/*; do
    [ -e "$f" ] || continue
    echo "DROITS $(stat -c '%A %F' "$f")"; echo "CONTENU $(cat "$f")"
  done
  echo "DOSSIER $(stat -c '%A' "$IGOR_JETABLE_ECHANGE") $(stat -c '%A' "$(dirname "$IGOR_JETABLE_ECHANGE")")"
} > "$IGOR_ESSAI_RAPPORT" 2>&1
SONDE
construire() { # $1 : la commande voulue ; le reste de la configuration est celle de l'exemple
  nix build --no-link --print-out-paths --impure --expr "
    let f = builtins.getFlake \"path:$bureau\"; in
    (f.nixosConfigurations.exemple.extendModules { modules = [ ({ pkgs, ... }: {
      igor.portable.navigateurIsole.commande = [ \"\${pkgs.bash}/bin/bash\" \"-c\" (\"export PATH=\${pkgs.coreutils}/bin:\${pkgs.gnugrep}/bin:\${pkgs.wayland-utils}/bin\n\" + builtins.readFile $t/sonde-nav.sh) \"sonde\" ];
      igor.portable.machineJetable.lanceur = \"\${pkgs.bash}/bin/bash \${pkgs.writeText \"sonde-vm\" (builtins.readFile $t/sonde-vm.sh)}\";
    }) ]; }).config.igor.portable.cloisons.commandes.$1"
}
nav="$(construire navigateur)/bin/igor-navigateur-banque" || { echo "ÉCHEC : construction du navigateur isolé"; exit 1; }
jet="$(construire jetable)/bin/igor-jetable" || { echo "ÉCHEC : construction de la machine jetable"; exit 1; }
# Le bureau de l'essai (sway, sans écran) et de quoi lister ce qu'un compositeur offre : ceux du nixpkgs épinglé.
outils="$(nix build --no-link --print-out-paths --impure --expr "let p = (builtins.getFlake \"path:$bureau\").nixosConfigurations.exemple.pkgs; in p.symlinkJoin { name = \"essai-cloisons-outils\"; paths = [ p.sway-unwrapped p.wayland-utils ]; }")" || { echo "ÉCHEC : construction du bureau d'essai"; exit 1; }
protocoles() { "$outils/bin/wayland-info" 2>/dev/null | grep -o "interface: '[a-z0-9_]*'" | cut -d"'" -f2 | sort -u | tr '\n' ' '; }

# ----- un faux dossier personnel et une fausse session, pleins de ce qu'il ne faut pas voir -----
export HOME="$t/maison"; export XDG_RUNTIME_DIR="$t/run"; unset XDG_DATA_HOME
mkdir -p "$HOME/.ssh" "$HOME/.gnupg" "$HOME/.config/igor" "$HOME/.mozilla/firefox/ordinaire/extensions" "$HOME/Documents" \
  "$XDG_RUNTIME_DIR/igor" "$XDG_RUNTIME_DIR/hypr" "$XDG_RUNTIME_DIR/gnupg"
chmod 700 "$XDG_RUNTIME_DIR"
echo cle > "$HOME/.ssh/id_ed25519"; echo cle > "$HOME/.gnupg/private"; echo cle > "$HOME/.config/igor/cle.json"
echo x > "$HOME/Documents/releve.pdf"; echo x > "$XDG_RUNTIME_DIR/igor/prise"; echo x > "$XDG_RUNTIME_DIR/hypr/socket"
echo "les clés autorisées" > "$HOME/.ssh/authorized_keys"
printf 'output HEADLESS-1 resolution 1280x720\n' > "$t/sway.conf"
WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 "$outils/bin/sway" -c "$t/sway.conf" > "$t/sway.log" 2>&1 &
P=$!; sleep 4
WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"
[ -n "$WAYLAND_DISPLAY" ] || { echo "ÉCHEC : le bureau d'essai (sway) n'a pas démarré : $(tail -n 3 "$t/sway.log")"; kill $P 2>/dev/null; exit 1; }
export WAYLAND_DISPLAY
du_bureau="$(protocoles)"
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
"$nav" "${caches[@]}" /nix/store /proc/self > "$t/nav.log" 2>&1 || rate "igor-navigateur-banque a échoué : $(cat "$t/nav.log")"
[ "$(cat "$HOME/.ssh/authorized_keys")" = "les clés autorisées" ] && bon "un lien posé dans le profil ne fait écraser aucun fichier du dossier personnel" || rate "un fichier du dossier personnel a été écrasé à travers un lien du profil : $(cat "$HOME/.ssh/authorized_keys")"
if [ -f "$r" ]; then
  bon "ce que le navigateur écrit dans « Téléchargements » arrive dans son dossier à lui"
  for c in "${caches[@]}"; do grep -qxF "invisible $c" "$r" && bon "invisible : ${c#"$t"/}" || rate "VISIBLE dans la cloison : $c"; done
  grep -qxF "VISIBLE /nix/store" "$r" || rate "le magasin Nix devrait être visible"
  grep -qx "HOME=/isole" "$r" && grep -qx "PWD=/isole" "$r" || rate "le dossier personnel de la cloison n'est pas /isole"
  grep -qx "HOMES " "$r" && bon "aucun dossier personnel du portable dans la cloison" || rate "quelque chose dans /home : $(grep HOMES "$r")"
  grep -qx "COURANT wayland-0 " "$r" && grep -qx "ECRAN oui" "$r" && bon "de la session, seule une prise Wayland passe" || rate "le dossier de session contient : $(grep COURANT "$r")"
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
  [ "$(sed -n 's/^PROCESSUS //p' "$r")" -le 5 ] && bon "il ne voit pas les autres programmes" || rate "il voit $(grep PROCESSUS "$r") programmes"
  [ "$(stat -c %a "$base")" = 700 ] || rate "le dossier du navigateur isolé n'est pas en 700"
  echo "      (la racine de la cloison : $(sed -n 's/^RACINE //p' "$r"))"
else
  rate "la sonde n'a rien écrit : $(cat "$t/nav.log")"
fi
# Sans écran Wayland : refus net.
WAYLAND_DISPLAY=wayland-absent "$nav" > /dev/null 2>&1 && rate "lancé sans écran Wayland"
WAYLAND_DISPLAY=../../etc "$nav" > /dev/null 2>&1 && rate "un nom d'écran avec « / » a été accepté"
# Un dossier attendu remplacé par un lien : refus net, rien n'est lancé.
rm -f "$r"; mv "$base/profil/.config" "$base/profil/.config-vrai"; ln -s "$HOME/.ssh" "$base/profil/.config"
"$nav" > /dev/null 2>&1; [ $? -ne 0 ] && [ ! -e "$r" ] && [ ! -e "$HOME/.ssh/user-dirs.dirs" ] && bon "un dossier du profil remplacé par un lien : rien n'est lancé" || rate "lancé malgré un lien à la place d'un dossier du profil"
rm "$base/profil/.config"; mv "$base/profil/.config-vrai" "$base/profil/.config"
# Si le compositeur du navigateur rendait la prise du bureau, la cloison ne s'ouvrirait pas.
cloison="$(grep -o '/nix/store/[a-z0-9]*-igor-navigateur-cloison' "$nav" | head -n 1)"
[ -n "$cloison" ] && { IGOR_ECRAN_BUREAU="$WAYLAND_DISPLAY" IGOR_NAVIGATEUR_BASE="$base" "$cloison" > /dev/null 2>&1; [ $? -ne 0 ]; } && [ ! -e "$r" ] && bon "avec la prise du bureau, la cloison refuse de s'ouvrir" || rate "la cloison s'est ouverte avec la prise du bureau"
kill $P 2>/dev/null; wait $P 2>/dev/null
unset DISPLAY WLR_RENDERER

# ----- la machine jetable -----
export IGOR_ESSAI_RAPPORT="$t/vm-rapport" TMPDIR="$t/tmp"; mkdir -p "$TMPDIR"
echo "le contenu" > "$t/maison/Documents/facture \$(touch PIRATE) ; x.pdf"
ln -s "$t/maison/Documents/facture \$(touch PIRATE) ; x.pdf" "$t/maison/lien.pdf"
( cd "$t/maison" && NIX_DISK_IMAGE=/tmp/piege SHARED_DIR="$HOME" QEMU_NET_OPTS=piege "$jet" "Documents/facture \$(touch PIRATE) ; x.pdf" ) > "$t/jet.log" 2>&1 || rate "igor-jetable a échoué : $(cat "$t/jet.log")"
r="$t/vm-rapport"
grep -qxF 'FICHIERS facture $(touch PIRATE) ; x.pdf|' "$r" && bon "le fichier est dans le dossier d'échange, sous son nom, seul" || rate "dossier d'échange : $(grep FICHIERS "$r")"
grep -qx "DROITS -r--r--r-- regular file" "$r" && grep -qx "CONTENU le contenu" "$r" && bon "c'est une copie, en lecture seule" || rate "droits : $(grep DROITS "$r")"
grep -qx "DOSSIER dr-xr-xr-x drwx------" "$r" && bon "le dossier d'échange est en lecture seule, dans un dossier privé" || rate "droits du dossier : $(grep DOSSIER "$r")"
grep -qxF "QEMU_OPTS=[]" "$r" && bon "pas de carte réseau demandée sans « --reseau »" || rate "options réseau : $(grep QEMU_OPTS "$r")"
grep -qxF "NIX_DISK_IMAGE=[absent]" "$r" && grep -qxF "SHARED_DIR=[absent]" "$r" && bon "l'environnement ne peut ajouter ni disque ni dossier partagé" || rate "l'environnement est passé"
grep -qx "ARGS=0" "$r" || rate "des arguments sont passés à QEMU"
[ -z "$(ls -A "$TMPDIR")" ] && bon "le dossier de travail est supprimé à la fin" || rate "il reste : $(ls -A "$TMPDIR")"
[ -z "$(find "$t" -name PIRATE)" ] && bon "le nom piégé n'a rien exécuté" || rate "le nom de fichier a été exécuté"
[ "$(cat "$t/maison/Documents/facture \$(touch PIRATE) ; x.pdf")" = "le contenu" ] || rate "l'original a été touché"
"$jet" "$t/maison/lien.pdf" > /dev/null 2>&1; grep -qx "DROITS -r--r--r-- regular file" "$r" && bon "un lien est copié comme un fichier, pas comme un lien" || rate "lien : $(grep DROITS "$r")"
"$jet" --reseau > "$t/jet.log" 2>&1; grep -qxF "QEMU_OPTS=[-nic user,model=virtio-net-pci]" "$r" && grep -qxF "FICHIERS " "$r" && bon "« --reseau » ajoute la carte réseau ; sans fichier, l'échange est vide" || rate "--reseau : $(cat "$r")"
rm -f "$r"
"$jet" "$t/maison" > /dev/null 2>&1; [ $? = 2 ] && [ ! -e "$r" ] && bon "un dossier est refusé" || rate "un dossier a été accepté"
"$jet" a b > /dev/null 2>&1; [ $? = 2 ] && [ ! -e "$r" ] && bon "deux fichiers sont refusés" || rate "deux fichiers acceptés"
"$jet" --autre > /dev/null 2>&1; [ $? = 2 ] && [ ! -e "$r" ] && bon "une option inconnue est refusée" || rate "option inconnue acceptée"
"$jet" /nonexistent/x > /dev/null 2>&1; [ $? = 2 ] || rate "un fichier absent a été accepté"

cd /; chmod -R u+w "$t" 2>/dev/null; rm -rf "$t"
[ $code -eq 0 ] && echo "Cloisons : tout est conforme (le vrai navigateur, cage dans Hyprland et la machine virtuelle ne sont pas essayés ici)."
exit $code

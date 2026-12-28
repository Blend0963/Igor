# Les cloisons : un navigateur isolé (pour la banque, par exemple) et une machine jetable (pour ouvrir un fichier ou
# un lien dont on se méfie). Des commandes locales, lancées par vous ; ni le service d'Igor ni le site ne les
# lancent, et aucun ordre à distance ne s'y ajoute.
#
# CE N'EST PAS QUBES. Le navigateur isolé partage le noyau et le réseau du portable, et s'affiche dans une fenêtre
# de votre bureau (par un compositeur à lui : il ne reçoit ni l'écran ni le presse-papiers du bureau) ; la machine
# jetable est une machine virtuelle ordinaire (QEMU), lancée par votre compte dans un bac. Ce que chacune promet
# exactement est écrit au-dessus de sa commande, et dans INSTALLER.md.
{ config, lib, pkgs, ... }:

let
  nav = config.igor.portable.navigateurIsole;
  jet = config.igor.portable.machineJetable;
  # L'échelle de l'écran où la fenêtre s'ouvre, dans « echelle » ; 1 dans le doute.
  lireEchelle = ''
    echelle="''${IGOR_ESSAI_ECHELLE:-$(LC_ALL=C ${pkgs.coreutils}/bin/timeout 2 ${hyprctl} monitors -j 2> /dev/null | ${pkgs.jq}/bin/jq -r '([.[] | select(.focused)] + .)[0].scale' 2> /dev/null)}" || echelle=1
    printf '%s\n' "$echelle" | LC_ALL=C ${pkgs.gnugrep}/bin/grep -Eqx '[1-4]([.][0-9]{1,9})?' && [ "$(printf '%s\n' "$echelle" | ${pkgs.coreutils}/bin/wc -l)" = 1 ] || echelle=1
  '';
  # Ce qui tourne DANS les cloisons, et rien d'autre : c'est cela, et cela seul, que cloisons-maj.nix renouvelle chaque
  # jour. Les commandes, cage, bubblewrap, slirp4netns et le pare-feu restent ceux du système (votre accord, igor-maj).
  interieurs = {
    navigateur = pkgs.writeShellScriptBin "igor-navigateur-interieur" ''exec ${dedans} ${lib.escapeShellArgs nav.commande} "$@"'';
    jetable = pkgs.writeShellScriptBin "igor-jetable-interieur" "exec ${lanceurVm}";
  };
  # Pose « interieur » : la version renouvelée si elle a été faite pour CE système, sinon celle du système.
  choisirInterieur = nom: let brut = interieurs.${nom}; programme = "igor-${nom}-interieur"; in ''
    interieur=${brut}/bin/${programme}
    ${lib.optionalString config.igor.portable.cloisons.majAutomatique ''
      neuf="$(${pkgs.coreutils}/bin/readlink ${config.igor.portable.cloisons.dossierMaj}/${baseNameOf (builtins.unsafeDiscardStringContext "${brut}")} 2> /dev/null)" || neuf=""
      if printf '%s\n' "$neuf" | LC_ALL=C ${pkgs.gnugrep}/bin/grep -Eqx '/nix/store/[0-9a-z]{32}-${programme}' && [ -x "$neuf/bin/${programme}" ]; then
        interieur="$neuf/bin/${programme}"
      fi
    ''}
  '';
  clavier = config.igor.bureau.clavier; # le navigateur isolé et la machine jetable ont le même clavier que le bureau
  cage = pkgs.callPackage ./cage { }; # retouché : il dessine à l'échelle de l'écran, et la fenêtre a un nom
  hyprctl = "${config.programs.hyprland.package}/bin/hyprctl";
  habillage = config.igor.bureau.habillage;
  habille = habillage.enable && nav.habillage;
  annoncer = "${pkgs.libnotify}/bin/notify-send";

  # LES RÉGLAGES DE SÉCURITÉ DU NAVIGATEUR ISOLÉ SONT VERROUILLÉS. Ce sont des « politiques » de Firefox, cuites dans
  # le paquet (lecture seule, dans le magasin Nix) : ni une page, ni une extension, ni un clic par mégarde dans les
  # préférences ne les change, et le profil (que le navigateur écrit) ne peut pas les défaire. Rien n'est relâché :
  # chaque ligne ferme ou fige une protection. (/etc/firefox n'entre pas dans la cloison : des politiques posées par
  # NixOS pour le navigateur de tous les jours ne s'appliqueraient pas ici ; celles-ci, si.)
  # Essayé : le paquet construit les contient (essai-cloisons.sh), et le vrai Firefox, lancé une fois sans écran,
  # les montre toutes actives et sans erreur dans « about:policies ». Non essayé : dans la cloison, sur le portable.
  politiquesNavigateur = {
    HttpsOnlyMode = "force_enabled"; # HTTPS seulement, sans exception possible
    DisableSecurityBypass = { InvalidCertificate = true; SafeBrowsing = true; }; # pas de « continuer quand même »
    ExtensionSettings."*".installation_mode = "blocked"; # aucune extension
    DNSOverHTTPS = { Enabled = false; Locked = true; }; # le DNS reste celui de la maison, par le tunnel
    Proxy = { Mode = "none"; Locked = true; }; # aucun relais qu'une page ou un réglage ferait poser
    EnableTrackingProtection = { Value = true; Locked = true; Cryptomining = true; Fingerprinting = true; };
    Permissions = {
      # Il n'y a ni caméra ni micro dans la cloison ; aucun site ne peut même le demander.
      Camera = { BlockNewRequests = true; Locked = true; };
      Microphone = { BlockNewRequests = true; Locked = true; };
      Location = { BlockNewRequests = true; Locked = true; };
    };
    DisableTelemetry = true;
    DisableFirefoxStudies = true; # pas d'expérience poussée à distance dans ce profil
    Preferences = lib.mapAttrs (_: Value: { inherit Value; Status = "locked"; }) {
      "media.peerconnection.enabled" = false; # pas de WebRTC (il montre les adresses locales)
      "browser.safebrowsing.malware.enabled" = true;
      "browser.safebrowsing.phishing.enabled" = true;
      "network.IDN_show_punycode" = true; # un nom de site maquillé s'affiche tel qu'il est
      "pdfjs.enableScripting" = false; # pas de script dans un PDF
    };
  };
  firefoxIsole = pkgs.firefox.override { extraPolicies = politiquesNavigateur; };

  # ----- le navigateur isolé -----
  # Bubblewrap, à la main : pas de programme privilégié (firejail en est un), et la liste de ce que le navigateur
  # voit tient en une page, ci-dessous. Tout ce qui n'y est pas n'existe pas pour lui.
  #
  # SON PROPRE ÉCRAN. Le navigateur ne reçoit pas la prise Wayland du bureau (Hyprland donne à tout programme qui la
  # tient un clavier virtuel, la capture de l'écran et le presse-papiers : un navigateur compromis taperait à votre
  # place dans un terminal). Il tourne dans un petit compositeur à lui, « cage », lancé HORS de la cloison : cage
  # est une fenêtre ordinaire de votre bureau, et seule SA prise entre dans la cloison. Le clavier virtuel, la
  # capture et le presse-papiers qu'un navigateur compromis y trouverait sont ceux de cage : sa propre fenêtre.
  #
  # Il voit : le magasin Nix (les logiciels, en lecture seule), son propre dossier (profil et téléchargements),
  # la prise de cage, la carte graphique, le réseau (le même que le reste du portable : par le tunnel).
  # Il ne voit pas : votre dossier personnel, ~/.ssh, ~/.gnupg, la configuration et la prise d'Igor, le profil du
  # navigateur de tous les jours (ni ses extensions), la prise Wayland du bureau, XWayland (ni DISPLAY, ni
  # /tmp/.X11-unix), le bus de session (D-Bus), Hyprland, PipeWire : ni micro, ni caméra, ni capture d'écran.
  #
  # DEUX OUVERTURES, chacune derrière une option (fermées par défaut dans le module, ouvertes dans l'exemple) :
  # - `son` : LE SON EN SORTIE SEULEMENT. La prise de PipeWire n'entre pas dans la cloison (elle donnerait le micro
  #   et la capture d'écran). Un petit serveur de son tourne DANS la cloison, avec une seule sortie : un tuyau
  #   (FIFO) à sens unique. Hors de la cloison, un lecteur (`pw-cat`) lit ce tuyau comme des échantillons bruts
  #   (48 kHz, 16 bits, stéréo : aucun format à décoder) et les joue. Rien ne revient par ce tuyau : il n'y a ni
  #   micro, ni caméra, ni liste des appareils de son du portable. Ce que cela rouvre : un navigateur compromis peut
  #   faire du bruit (jusqu'au volume réglé sur le portable), et ses échantillons sont lus par `pw-cat` hors cloison.
  # - `pressePapiers` : DU TEXTE, DANS UN SENS À LA FOIS, SUR UN GESTE DE VOUS. Aucune synchronisation : la
  #   commande `igor-navigateur-presse-papiers vers` copie une fois le texte du presse-papiers du bureau dans celui
  #   du navigateur ; `… depuis` fait l'inverse. Texte seulement (ni image ni fichier), 64 Kio au plus, caractères
  #   de commande retirés (sauf tabulation et retour à la ligne). Ce que cela rouvre : ce que vous envoyez « vers »
  #   est lisible du navigateur (ne l'envoyez que pour le coller) ; ce que vous prenez « depuis » a été choisi par le
  #   navigateur, donc peut-être par une page : relisez-le avant de le coller dans un terminal. Il est marqué
  #   « sensible » : l'historique du presse-papiers (cliphist) ne le garde pas (essayé). Le geste tourne hors
  #   de la cloison : il lit la prise de cage, dont la cloison écrit le nom dans un fichier d'état, à côté d'elle.
  #
  # LIMITES : même noyau (une faille du noyau en sort) ; même réseau, donc ce qui écoute sur le portable lui-même
  # et les prises « abstraites » restent joignables (Hyprland n'en ouvre pas pour XWayland : hyprland.nix le fixe) ;
  # cage et la carte graphique sont du code de plus face au navigateur ; le navigateur de tous les jours, lui,
  # n'est pas enfermé et peut lire le dossier du navigateur isolé.
  #
  # Deux temps : `igor-navigateur-banque` (hors cloison) vérifie, prépare le dossier et lance cage ; cage lance
  # `cloison`, qui ne reçoit que la prise de cage et s'enferme.
  #
  # OÙ VIVENT SES PRISES. La prise de cage (l'écran et le clavier du navigateur), le tuyau du son et le fichier
  # d'état du presse-papiers naissent dans « $XDG_RUNTIME_DIR/igor-cloisons » (700), jamais à la racine du dossier
  # de la session : c'est le dossier que le service d'Igor ne voit pas (service.nix). Cage y reçoit son propre
  # dossier de session ; la prise du bureau lui est donnée par son chemin complet. Ce que cela vaut : voir
  # service.nix (le service garde le bus de la session et la prise de Hyprland ; ce n'est pas un confinement).
  cloison = pkgs.writeShellScript "igor-navigateur-cloison" ''
    set -eu
    uid="$(${pkgs.coreutils}/bin/id -u)"
    base="$IGOR_NAVIGATEUR_BASE"
    courant="$XDG_RUNTIME_DIR"
    ecran="''${WAYLAND_DISPLAY:-}"
    # La prise reçue doit être celle de cage : jamais celle du bureau, jamais un chemin.
    case "$ecran" in ""|*/*) echo "igor-navigateur-banque : le compositeur du navigateur n'a pas donné d'écran." >&2; exit 1 ;; esac
    # IGOR_ECRAN_BUREAU : le chemin complet de la prise du bureau.
    case "''${IGOR_ECRAN_BUREAU:-}" in /*) ;; *) echo "igor-navigateur-banque : la prise du bureau n'est pas connue ; rien n'est lancé." >&2; exit 1 ;; esac
    [ -S "$IGOR_ECRAN_BUREAU" ] && [ -S "$courant/$ecran" ] && [ ! "$courant/$ecran" -ef "$IGOR_ECRAN_BUREAU" ] \
      || { echo "igor-navigateur-banque : l'écran reçu est celui du bureau ; rien n'est lancé." >&2; exit 1; }
    ${lib.optionalString nav.pressePapiers ''
      # Pour le geste du presse-papiers (hors cloison) : le nom de la prise de cage, dans un dossier de la session.
      if [ -n "''${IGOR_NAVIGATEUR_ETAT:-}" ] && [ -d "$IGOR_NAVIGATEUR_ETAT" ] && [ ! -L "$IGOR_NAVIGATEUR_ETAT" ]; then
        printf '%s\n' "$ecran" > "$IGOR_NAVIGATEUR_ETAT/ecran"
      fi
    ''}
    # Le son : seul le tuyau entre dans la cloison (jamais la prise de PipeWire).
    son="''${IGOR_NAVIGATEUR_SON:-}"
    if [ -n "$son" ] && [ ! -p "$son" ]; then son=""; fi
    ${choisirInterieur "navigateur"}
    exec ${lib.getExe pkgs.bubblewrap} \
      --unshare-all --share-net --die-with-parent --new-session --clearenv \
      --hostname navigateur-isole \
      --proc /proc --dev /dev --tmpfs /tmp --tmpfs /dev/shm \
      --ro-bind /nix/store /nix/store \
      --ro-bind-try /run/current-system/sw /run/current-system/sw \
      --ro-bind-try /run/opengl-driver /run/opengl-driver \
      --ro-bind-try /bin/sh /bin/sh \
      --ro-bind-try /usr/bin/env /usr/bin/env \
      --ro-bind-try /etc/fonts /etc/fonts \
      --ro-bind-try /etc/ssl /etc/ssl \
      --ro-bind-try /etc/static/ssl /etc/static/ssl \
      --ro-bind-try /etc/resolv.conf /etc/resolv.conf \
      --ro-bind-try /etc/hosts /etc/hosts \
      --ro-bind-try /etc/localtime /etc/localtime \
      --ro-bind-try /etc/zoneinfo /etc/zoneinfo \
      --dev-bind-try /dev/dri /dev/dri \
      --ro-bind-try /sys/dev/char /sys/dev/char \
      --ro-bind-try /sys/devices/pci0000:00 /sys/devices/pci0000:00 \
      --ro-bind-try /sys/devices/system/cpu /sys/devices/system/cpu \
      --perms 0700 --tmpfs "/run/user/$uid" \
      --ro-bind "$courant/$ecran" "/run/user/$uid/wayland-0" \
      ''${son:+--bind "$son" "/run/user/$uid/son" --setenv IGOR_SON 1} \
      --bind "$base/profil" /isole \
      --bind "$base/Téléchargements" /isole/Téléchargements \
      --remount-ro / \
      --chdir /isole \
      --setenv HOME /isole \
      --setenv USER isole \
      --setenv PATH /run/current-system/sw/bin \
      --setenv XDG_RUNTIME_DIR "/run/user/$uid" \
      --setenv WAYLAND_DISPLAY wayland-0 \
      --setenv XDG_SESSION_TYPE wayland \
      --setenv MOZ_ENABLE_WAYLAND 1 \
      --setenv NIXOS_OZONE_WL 1 \
      --setenv XDG_DATA_DIRS /run/current-system/sw/share \
      --setenv LOCALE_ARCHIVE /run/current-system/sw/lib/locale/locale-archive \
      --setenv LANG "''${LANG:-fr_FR.UTF-8}" \
      --setenv XCURSOR_SIZE "''${XCURSOR_SIZE:-24}" \
      -- "$interieur" "$@"
  '';
  # Le premier programme DANS la cloison : il range les téléchargements dans le seul dossier prévu pour eux, puis
  # devient le navigateur. Ce fichier s'écrit ici, dedans, et jamais avant d'entrer : le profil appartient au
  # navigateur, qui a pu y poser un lien vers un fichier de votre dossier personnel ; vu d'ici, un tel lien ne
  # mène nulle part.
  dedans = pkgs.writeShellScript "igor-navigateur-dedans" ''
    ${pkgs.coreutils}/bin/mkdir -p "$HOME/.config" 2>/dev/null \
      && ${pkgs.coreutils}/bin/rm -f "$HOME/.config/user-dirs.dirs" 2>/dev/null \
      && printf 'XDG_DOWNLOAD_DIR="$HOME/Téléchargements"\n' > "$HOME/.config/user-dirs.dirs" 2>/dev/null || true
    # Son profil, à un endroit connu : il garde ses sessions d'une fois sur l'autre.
    profil="$HOME/.mozilla/firefox/isole"
    ${pkgs.coreutils}/bin/mkdir -p "$profil" 2>/dev/null || true
    ${lib.optionalString habille ''
      # L'habillage d'Igor : deux feuilles de style locales (du magasin Nix), recopiées dans SON profil, d'ici. Aucun
      # accès de plus : ni extension, ni thème tiers, ni réglage de sécurité.
      if ${pkgs.coreutils}/bin/mkdir -p "$profil/chrome" 2>/dev/null; then
        ${pkgs.coreutils}/bin/rm -f "$profil/chrome/userChrome.css" "$profil/chrome/userContent.css" 2>/dev/null
        ${pkgs.coreutils}/bin/cp ${habillage.fichiers.userChrome} "$profil/chrome/userChrome.css" 2>/dev/null || true
        ${pkgs.coreutils}/bin/cp ${habillage.fichiers.userContent} "$profil/chrome/userContent.css" 2>/dev/null || true
        ${pkgs.gnugrep}/bin/grep -qs 'toolkit.legacyUserProfileCustomizations.stylesheets' "$profil/user.js" \
          || printf 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);\n' >> "$profil/user.js" 2>/dev/null || true
      fi
    ''}
    ${lib.optionalString nav.son ''
      # Le son, en sortie seulement : un serveur de son à lui, dont la seule sortie est le tuyau reçu. Aucune
      # source (ni micro ni caméra) : il n'y en a pas dans la cloison.
      if [ -n "''${IGOR_SON:-}" ] && [ -p "$XDG_RUNTIME_DIR/son" ]; then
        ${pkgs.pulseaudio}/bin/pulseaudio -n --daemonize=no --exit-idle-time=-1 --use-pid-file=no \
          --realtime=no --high-priority=no --disallow-module-loading --log-target=null \
          -L "module-pipe-sink file=$XDG_RUNTIME_DIR/son sink_name=bureau format=s16le rate=48000 channels=2" \
          -L "module-native-protocol-unix" > /dev/null 2>&1 &
      fi
    ''}
    exec "$@"
  '';
  navigateur = pkgs.writeShellScriptBin "igor-navigateur-banque" ''
    set -eu
    uid="$(id -u)"
    base="''${XDG_DATA_HOME:-$HOME/.local/share}/igor/navigateur-isole"
    courant="''${XDG_RUNTIME_DIR:-/run/user/$uid}"
    ecran="''${WAYLAND_DISPLAY:-wayland-0}"
    case "$ecran" in */*) echo "igor-navigateur-banque : écran Wayland inattendu." >&2; exit 1 ;; esac
    [ -S "$courant/$ecran" ] || { echo "igor-navigateur-banque : pas d'écran Wayland (à lancer depuis le bureau)." >&2; exit 1; }
    ${config.igor.portable.cloisons.avertirMaj}
    umask 077
    mkdir -p "$base/profil" "$base/Téléchargements"
    # Rien n'est écrit dans le profil depuis l'extérieur. Et un profil où le navigateur aurait remplacé un dossier
    # attendu par un lien n'est pas lancé.
    for attendu in "$base" "$base/profil" "$base/Téléchargements" "$base/profil/Téléchargements" "$base/profil/.config" \
      "$base/profil/.mozilla" "$base/profil/.mozilla/firefox" "$base/profil/.mozilla/firefox/isole" "$base/profil/.mozilla/firefox/isole/chrome"; do
      if [ -L "$attendu" ]; then echo "igor-navigateur-banque : « $attendu » est un lien : rien n'est lancé (supprimez-le)." >&2; exit 1; fi
    done

    # Ce qui ne vit que le temps de cette fenêtre : le dossier de session de cage (sa prise, et le fichier d'état
    # du presse-papiers) et le tuyau du son. Tout dans « igor-cloisons », que le service d'Igor ne voit pas.
    cloisons="$courant/igor-cloisons"
    travail=""; lecteur=""; etat="$cloisons/navigateur-isole"
    if [ -L "$cloisons" ] || [ -L "$etat" ]; then echo "igor-navigateur-banque : « $cloisons » ou « $etat » est un lien : rien n'est lancé." >&2; exit 1; fi
    ${pkgs.coreutils}/bin/mkdir -p -m 700 "$cloisons" "$etat"
    fin() {
      [ -z "$lecteur" ] || kill "$lecteur" 2>/dev/null || true
      [ -z "$travail" ] || ${pkgs.coreutils}/bin/rm -rf -- "$travail"
      ${pkgs.coreutils}/bin/rm -f -- "$etat/ecran"; ${pkgs.coreutils}/bin/rmdir -- "$etat" 2>/dev/null || true
    }
    trap fin EXIT
    trap 'exit 130' INT TERM HUP
    son=""
    ${lib.optionalString nav.son ''
      travail="$(${pkgs.coreutils}/bin/mktemp -d "$cloisons/navigateur-son.XXXXXXXX")"
      son="$travail/son"
      ${pkgs.coreutils}/bin/mkfifo -m 600 "$son"
      # Le lecteur, HORS de la cloison : il ne fait que lire le tuyau et jouer des échantillons bruts.
      ( exec ${lib.escapeShellArgs nav.lecteurSon} < "$son" > /dev/null 2>&1 ) &
      lecteur=$!
    ''}
    ${pkgs.coreutils}/bin/rm -f -- "$etat/ecran"

    # Le compositeur du navigateur : une fenêtre de votre bureau. Lui parle au bureau (dont la prise lui est donnée
    # par son chemin complet) ; le navigateur ne parle qu'à lui. Son dossier de session est « $etat » : sa prise y naît.
    # Il dessine à l'échelle de l'écran où il s'ouvre (sinon le bureau étire l'image, et tout est flou). 1 dans le doute.
    ${lireEchelle}
    code=0
    ${pkgs.coreutils}/bin/env -u DISPLAY -u WAYLAND_SOCKET \
      IGOR_ECHELLE="$echelle" IGOR_NOM_FENETRE=igor-navigateur-isole \
      XKB_DEFAULT_LAYOUT=${lib.escapeShellArg clavier.disposition} XKB_DEFAULT_VARIANT=${lib.escapeShellArg clavier.variante} \
      WLR_BACKENDS=wayland XDG_RUNTIME_DIR="$etat" WAYLAND_DISPLAY="$courant/$ecran" \
      IGOR_ECRAN_BUREAU="$courant/$ecran" IGOR_NAVIGATEUR_BASE="$base" IGOR_NAVIGATEUR_SON="$son" IGOR_NAVIGATEUR_ETAT="$etat" \
      ${lib.getExe cage} -d -- ${cloison} "$@" || code=$?
    exit "$code"
  '';

  # Le geste du presse-papiers : une fois, dans un sens, du texte. Il tourne hors de la cloison, sous votre compte.
  pressePapiers = pkgs.writeShellScriptBin "igor-navigateur-presse-papiers" ''
    set -eu
    export LC_ALL=C
    max=65536
    dire() { echo "igor-navigateur-presse-papiers : $1" >&2; ${annoncer} -a Igor "Navigateur isolé" "$1" 2>/dev/null || true; }
    sens="''${1:-}"
    case "$sens" in vers|depuis) ;; *) echo "usage : igor-navigateur-presse-papiers vers|depuis" >&2; exit 2 ;; esac
    [ $# -eq 1 ] || { echo "usage : igor-navigateur-presse-papiers vers|depuis" >&2; exit 2; }
    uid="$(${pkgs.coreutils}/bin/id -u)"
    courant="''${XDG_RUNTIME_DIR:-/run/user/$uid}"
    bureau="''${WAYLAND_DISPLAY:-}"
    etat="$courant/igor-cloisons/navigateur-isole"
    case "$bureau" in ""|*/*) dire "pas d'écran Wayland."; exit 1 ;; esac
    if [ -L "$courant/igor-cloisons" ] || [ -L "$etat" ] || [ -L "$etat/ecran" ] || [ ! -f "$etat/ecran" ]; then dire "Le navigateur isolé n'est pas ouvert."; exit 1; fi
    IFS= read -r isole < "$etat/ecran" || true
    case "$isole" in ""|*/*|*[!A-Za-z0-9._-]*) dire "Le navigateur isolé n'est pas ouvert."; exit 1 ;; esac
    # La prise du navigateur : dans SON dossier, une vraie prise (pas un lien), et pas celle du bureau.
    if [ -L "$etat/$isole" ] || [ ! -S "$etat/$isole" ] || [ "$etat/$isole" -ef "$courant/$bureau" ]; then
      dire "Le navigateur isolé n'est pas ouvert."; exit 1
    fi
    isole="$etat/$isole"
    t="$(${pkgs.coreutils}/bin/mktemp "$courant/igor-presse-papiers.XXXXXXXX")"
    trap '${pkgs.coreutils}/bin/rm -f -- "$t"' EXIT
    lire() { # $1 : la prise à lire. Du texte seulement, borné, sans caractère de commande ; jamais interprété.
      WAYLAND_DISPLAY="$1" ${pkgs.coreutils}/bin/timeout 5 ${pkgs.wl-clipboard}/bin/wl-paste --no-newline --type text 2>/dev/null \
        | ${pkgs.coreutils}/bin/head -c "$((max + 1))" | ${pkgs.coreutils}/bin/tr -d '\000-\010\013-\037\177' > "$t" || true
    }
    if [ "$sens" = vers ]; then source="$bureau"; cible="$isole"; quoi="vers le navigateur isolé"
    else source="$isole"; cible="$bureau"; quoi="du navigateur isolé vers le bureau"; fi
    lire "$source"
    taille="$(${pkgs.coreutils}/bin/stat -c %s "$t")"
    if [ "$taille" -eq 0 ]; then dire "Pas de texte à copier."; exit 1; fi
    if [ "$taille" -gt "$max" ]; then dire "Texte trop long (64 Kio au plus) : rien n'est copié."; exit 1; fi
    # Ce qui vient du navigateur isolé (un IBAN, un code de la banque) est marqué « sensible » : l'historique du
    # presse-papiers du bureau (cliphist, sur le disque) ne le garde pas. Il se colle comme d'habitude.
    sensible=""; [ "$sens" != depuis ] || sensible="--sensitive"
    WAYLAND_DISPLAY="$cible" ${pkgs.coreutils}/bin/timeout 5 ${pkgs.wl-clipboard}/bin/wl-copy $sensible --type 'text/plain;charset=utf-8' < "$t" \
      || { dire "La copie a échoué."; exit 1; }
    ${annoncer} -a Igor "Navigateur isolé" "Texte copié $quoi ($taille octets)." 2>/dev/null || true
  '';
  pressePapiersBureau = sens: nom: pkgs.makeDesktopItem {
    name = "igor-navigateur-presse-papiers-${sens}";
    desktopName = nom;
    genericName = "presse-papiers du navigateur isolé";
    comment = "Copie une fois le texte du presse-papiers, dans ce sens seulement";
    exec = "igor-navigateur-presse-papiers ${sens}";
    icon = "edit-paste";
    categories = [ "Utility" ];
  };
  navigateurBureau = pkgs.makeDesktopItem {
    name = "igor-navigateur-isole";
    desktopName = "Navigateur isolé";
    genericName = "navigateur enfermé, sans accès à vos fichiers";
    comment = "Un navigateur à part, dans sa propre fenêtre : son profil, ses téléchargements, rien d'autre";
    exec = "igor-navigateur-banque";
    icon = "web-browser";
    categories = [ "Network" ];
  };

  # ----- la machine jetable -----
  # Une petite machine NixOS construite par Nix, lancée par QEMU (KVM). Ses promesses :
  # - rien ne survit : pas de disque, la racine est en mémoire ; à l'arrêt, tout est perdu ;
  # - ses logiciels sont lus dans le magasin Nix du portable, en lecture seule (elle voit donc quels logiciels le
  #   portable a, jamais vos fichiers : c'est une raison de plus de ne jamais mettre un secret dans /nix/store) ;
  # - pas de carte réseau, sauf si vous le demandez (`--reseau`, ou `--lien` pour visiter une adresse) ;
  # - aucun partage de votre dossier personnel ; le fichier donné est COPIÉ dans un dossier d'échange que la machine
  #   ne peut que lire ; rien ne revient vers le portable (ni fichier, ni presse-papiers, ni son).
  #
  # QEMU EST ENFERMÉ ET RÉDUIT. Jamais en root. Tout ce qui sert la machine (QEMU, et les petits serveurs de fichiers
  # « virtiofsd » qui lui donnent le magasin et le dossier d'échange) tourne dans un bac (bubblewrap, comme le
  # navigateur isolé), qui ne voit que : le magasin Nix (lecture seule), le dossier d'échange (lecture seule), un
  # dossier de travail jetable, /dev/kvm, et la prise d'un compositeur à lui (« cage », comme pour le navigateur :
  # jamais la prise Wayland du bureau). Il ne voit ni votre dossier personnel, ni vos clés, ni la configuration et
  # la prise d'Igor, ni le bus de session, ni PipeWire, ni la carte graphique. QEMU reçoit en plus `-sandbox on`
  # (filtre d'appels système : pas de nouveau programme, pas de changement de privilèges). Périphériques virtuels :
  # pas de port série ni parallèle, pas de console de commande (« monitor »), pas de son, pas de disque, aucun
  # partage en écriture, aucun appareil USB du portable (il reste un contrôleur USB VIRTUEL, pour le pointeur de la
  # souris : rien de l'hôte n'y est relié), pas de carte réseau sans `--reseau` ni `--lien`.
  #
  # LE RÉSEAU, QUAND IL EST DEMANDÉ, NE VA QUE VERS L'EXTÉRIEUR. Le bac est alors lancé dans un réseau à part (un
  # espace de noms réseau à vous, sans droit particulier), relié au portable par « slirp4netns » : les connexions de
  # la machine sortent comme celles d'un programme ordinaire de votre compte, donc par le coupe-circuit et le tunnel.
  # Dans ce réseau à part, un pare-feu (nftables), chargé AVANT QEMU et hors de sa portée (le bac n'a aucun droit
  # sur ce réseau), refuse : 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12,
  # 192.0.0.0/24, 192.168.0.0/16, 198.18.0.0/15, 224.0.0.0/4, 240.0.0.0/4, et toute l'IPv6 ; plus
  # `igor.portable.machineJetable.plagesInterdites`. Seule exception : le relais de noms de slirp4netns (10.0.2.3,
  # port 53). Le portable lui-même n'est pas joignable (`--disable-host-loopback`, et son adresse vue de la machine
  # est dans une plage refusée). Donc ni le portable, ni le réseau de la maison, ni les adresses du tunnel.
  # Ce qui reste : les noms sont résolus par le DNS de la maison (un nom interne peut être demandé ; son adresse,
  # elle, est refusée) ; un service de la maison publié sur une adresse PUBLIQUE reste joignable, comme de partout.
  #
  # LIMITES : une faille de QEMU, de virtiofsd ou de KVM donne le bac, pas votre session ; il faut encore sortir du
  # bac (même noyau : une faille du noyau en sort). Le trafic de la machine sort PAR LE TUNNEL de la maison quand il
  # est monté : le site visité voit l'adresse de la maison.
  # Le navigateur de la machine jetable : Mullvad Browser (celui du projet Tor, sans Tor). Tous ses utilisateurs se
  # ressemblent, ce que l'on veut pour un lien douteux ; il ne garde rien d'une fois sur l'autre, comme la machine.
  # Fermer le navigateur éteint la machine : rien d'autre n'y tourne.
  #
  # LA NETTETÉ : QEMU montre les points de la machine un pour un (jamais étirés) ; la machine prend la taille de sa
  # fenêtre et l'échelle de l'écran où elle s'ouvre (dite au démarrage par « igor.echelle= »).
  invitee = pkgs.nixos ({ modulesPath, pkgs, lib, ... }: {
    imports = [ "${modulesPath}/virtualisation/qemu-vm.nix" ];

    networking.hostName = "jetable";
    system.stateVersion = lib.trivial.release;
    documentation.enable = false;
    boot.loader.grub.enable = false;
    boot.kernelParams = [ "quiet" ];

    virtualisation = {
      diskImage = null; # pas de disque : la racine est en mémoire
      writableStore = false; # le magasin est lu, jamais écrit
      graphics = true;
      memorySize = jet.memoire;
      cores = jet.coeurs;
      # Pas de carte réseau. (« --reseau » et « --lien » en ajoutent une au lancement.)
      qemu.networkingOptions = lib.mkForce [ "-nic none" ];
      # Seulement deux dossiers passent, tous deux en lecture seule : le magasin Nix et le dossier d'échange.
      # (Par défaut, NixOS ajoute deux dossiers d'échange inscriptibles : on les retire.)
      sharedDirectories = lib.mkForce {
        nix-store = { source = builtins.storeDir; target = "/nix/.ro-store"; };
        echange = { source = ''"$IGOR_JETABLE_ECHANGE"''; target = "/echange"; };
      };
    };

    # Un compte sans mot de passe ni droit d'administrateur, ouvert tout seul sur un bureau minimal.
    users.users.jetable = { isNormalUser = true; description = "Machine jetable"; };
    security.sudo.enable = false;
    security.polkit.enable = true; # le compte peut éteindre SA machine (à la fermeture du navigateur), rien de plus
    hardware.graphics.enable = true;
    # Le bureau attend que la carte graphique soit confiée à la session (logind) : ouvert trop tôt, il échoue, et après
    # cinq échecs rapprochés systemd renonce : la fenêtre resterait noire. Au bout d'une minute, on essaie quand même.
    systemd.services.greetd.preStart = ''
      until [ "$(${pkgs.systemd}/bin/loginctl show-seat seat0 -P CanGraphical 2>/dev/null)" = yes ] || [ "$SECONDS" -ge 60 ]; do sleep 0.1; done
    '';
    systemd.services.greetd.serviceConfig.TimeoutStartSec = 180;
    services.greetd = {
      enable = true;
      settings.default_session = {
        user = "jetable";
        # Rendu logiciel (pas besoin d'accélération) ; et l'on n'attend pas le clavier ni la souris pour démarrer :
        # ils sont reconnus dès qu'ils se présentent.
        command = "${pkgs.coreutils}/bin/env WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 XKB_DEFAULT_LAYOUT=${lib.escapeShellArg clavier.disposition} XKB_DEFAULT_VARIANT=${lib.escapeShellArg clavier.variante} ${pkgs.labwc}/bin/labwc -s ${pkgs.writeShellScript "jetable-accueil" ''
          export PATH=${lib.makeBinPath [ pkgs.coreutils pkgs.gnugrep pkgs.gnused pkgs.wlr-randr ]}:"$PATH"
          param() { sed -n "s/^\(.* \)\{0,1\}igor[.]$1=\([0-9.]*\)\( .*\)\{0,1\}$/\2/p" /proc/cmdline; }
          echelle="$(param echelle)"; case "$echelle" in [1-4]|[1-4].[0-9]*) ;; *) echelle=1 ;; esac
          # La taille de la fenêtre, suivie quand elle change (la carte virtuelle l'annonce).
          ( vu=""
            while sleep 0.5; do
              for c in /sys/class/drm/card*-*; do [ "$(cat "$c/status" 2>/dev/null)" = connected ] && break; done
              taille="$(head -n 1 "$c/modes" 2>/dev/null)"; [ -n "$taille" ] && [ "$taille" != "$vu" ] || continue
              sortie="$(basename "$c")"
              wlr-randr --output "''${sortie#card*-}" --custom-mode "$taille" --scale "$echelle" > /dev/null 2>&1 && vu="$taille"
            done ) &
          naviguer() { ${lib.getExe pkgs.mullvad-browser} "$@" || true; exec ${pkgs.systemd}/bin/systemctl poweroff; }
          # Un lien à visiter : relu et revérifié ici, donné tel quel au navigateur (jamais à un interpréteur).
          if [ -f /echange/${fichierLien} ]; then
            lien=""; IFS= read -r lien < /echange/${fichierLien} || true
            if [ "''${#lien}" -le ${toString longueurLien} ] && printf '%s\n' "$lien" | LC_ALL=C ${pkgs.gnugrep}/bin/grep -Eqx -e ${lib.escapeShellArg motifLien} \
              && [ "$(printf '%s\n' "$lien" | ${pkgs.coreutils}/bin/wc -l)" = 1 ]; then
              naviguer "$lien"
            fi
            exit 1
          fi
          # Le dossier d'échange ; s'il ne contient qu'un fichier, il s'ouvre aussi.
          set -- /echange/*
          # Une machine avec Internet et sans fichier : le navigateur, tout de suite.
          if [ "$(param reseau)" = 1 ] && [ ! -e "$1" ]; then naviguer; fi
          ${pkgs.pcmanfm}/bin/pcmanfm /echange &
          if [ "$#" = 1 ] && [ -f "$1" ]; then ${pkgs.xdg-utils}/bin/xdg-open "$1" & fi
          wait
        ''}";
      };
    };
    environment.systemPackages = [ pkgs.pcmanfm pkgs.zathura pkgs.imv pkgs.mousepad pkgs.xdg-utils pkgs.foot pkgs.mullvad-browser ] ++ jet.paquets pkgs;
    xdg.mime.defaultApplications = {
      "application/pdf" = "org.pwmt.zathura.desktop";
      "image/png" = "imv.desktop";
      "image/jpeg" = "imv.desktop";
      "image/gif" = "imv.desktop";
      "image/webp" = "imv.desktop";
      "text/plain" = "org.xfce.mousepad.desktop";
      "text/html" = "mullvad-browser.desktop";
    };
    fonts.packages = [ pkgs.dejavu_fonts ];
    networking.firewall.enable = true;
    i18n.defaultLocale = "fr_FR.UTF-8";
  });
  lanceurVm = if jet.lanceur != null then jet.lanceur else "${invitee.vm}/bin/run-jetable-vm";

  # Un lien : http ou https, un nom de machine ordinaire (pas d'identifiant « nom@ », pas d'adresse entre crochets),
  # des caractères d'adresse seulement (ni espace, ni guillemet, ni apostrophe, ni barre inverse), une ligne.
  fichierLien = ".igor-lien";
  longueurLien = 2048;
  motifLien = "https?://[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?(:[0-9]{1,5})?([/?#][]A-Za-z0-9._~:/?#@!$&()*+,;=%[-]*)?";

  # Ce que QEMU reçoit toujours : le moins de périphériques possible, et son propre filtre d'appels système.
  optionsQemu = "-vga virtio -display gtk,zoom-to-fit=off,show-menubar=off -serial none -parallel none -monitor none -audio none -sandbox on,obsolete=deny,elevateprivileges=deny,spawn=deny,resourcecontrol=deny";
  carteReseau = "-nic user,model=virtio-net-pci,ipv6=off";

  # Les destinations refusées à la machine jetable (IPv4 ; toute l'IPv6 l'est aussi).
  plagesInterdites = config.igor.portable.cloisons.plagesReservees ++ jet.plagesInterdites;
  reglesReseau = pkgs.writeText "igor-jetable.nft" ''
    table inet igor_jetable {
      chain sortie {
        type filter hook output priority filter; policy drop;
        # Le réseau à part se parle à lui-même (rien n'y écoute ; c'est aussi par là que reviennent les refus).
        oifname "lo" accept
        # Le relais de noms de slirp4netns, et lui seul, dans les plages privées.
        ip daddr 10.0.2.3 meta l4proto { tcp, udp } th dport 53 accept
        # Ni le portable, ni le réseau de la maison, ni le tunnel, ni aucune adresse privée ou réservée.
        ip daddr { ${lib.concatStringsSep ", " plagesInterdites} } counter reject with icmpx type admin-prohibited
        # Le reste de l'IPv4 : l'extérieur.
        meta nfproto ipv4 accept
        # Toute l'IPv6.
        counter reject with icmpx type admin-prohibited
      }
      chain transit {
        type filter hook forward priority filter; policy drop;
      }
    }
  '';

  # Le bac : ce que QEMU et ses serveurs de fichiers voient. Lancé par « etage », dans cage ; avec le réseau, il
  # hérite du réseau à part déjà filtré, sur lequel il n'a aucun droit (il vit dans son propre espace d'utilisateur).
  bac = pkgs.writeShellScript "igor-jetable-bac" ''
    set -eu
    t="$IGOR_JETABLE_TRAVAIL"
    courant="$XDG_RUNTIME_DIR"
    ecran="''${WAYLAND_DISPLAY:-}"
    if [ "$IGOR_JETABLE_RESEAU" = oui ]; then
      reseau=""; options="${optionsQemu} ${carteReseau}"; noms="$t/resolv.conf"
    else
      reseau="--unshare-net"; options="${optionsQemu}"; noms=""
    fi
    ${choisirInterieur "jetable"}
    exec ${lib.getExe pkgs.bubblewrap} \
      --unshare-user --unshare-ipc --unshare-pid --unshare-uts --unshare-cgroup-try $reseau \
      --uid "$IGOR_JETABLE_UID" --gid "$IGOR_JETABLE_GID" \
      --die-with-parent --new-session --clearenv --cap-drop ALL \
      --hostname machine-jetable \
      --proc /proc --dev /dev --tmpfs /tmp --tmpfs /dev/shm \
      --dev-bind-try /dev/kvm /dev/kvm \
      --ro-bind /nix/store /nix/store \
      --ro-bind-try /etc/fonts /etc/fonts \
      ''${noms:+--ro-bind "$noms" /etc/resolv.conf} \
      --perms 0700 --tmpfs "/run/user/$IGOR_JETABLE_UID" \
      --ro-bind "$courant/$ecran" "/run/user/$IGOR_JETABLE_UID/wayland-0" \
      --ro-bind "$t/echange" /echange \
      --bind "$t/vm" /travail \
      --remount-ro / \
      --chdir /travail \
      --setenv HOME /travail \
      --setenv PATH ${pkgs.coreutils}/bin \
      --setenv XDG_RUNTIME_DIR "/run/user/$IGOR_JETABLE_UID" \
      --setenv WAYLAND_DISPLAY wayland-0 \
      --setenv XDG_SESSION_TYPE wayland \
      --setenv GDK_BACKEND wayland \
      --setenv LANG "''${LANG:-fr_FR.UTF-8}" \
      --setenv TMPDIR /travail \
      --setenv USE_TMPDIR 1 \
      --setenv IGOR_JETABLE_ECHANGE /echange \
      --setenv QEMU_OPTS "$options" \
      --setenv QEMU_KERNEL_PARAMS "igor.echelle=$IGOR_ECHELLE igor.reseau=$([ "$IGOR_JETABLE_RESEAU" = oui ] && echo 1 || echo 0)" \
      -- "$interieur"
  '';
  # Dans le réseau à part (où ce programme a tous les droits, et le bac aucun) : attendre que slirp4netns ait
  # branché le réseau, charger le pare-feu, puis seulement lancer le bac. Si le pare-feu ne se charge pas : rien.
  dansLeReseau = pkgs.writeShellScript "igor-jetable-reseau" ''
    set -eu
    t="$IGOR_JETABLE_TRAVAIL"
    echo ici > "$t/ns"
    pret=""; read -r pret < "$t/pret" || true
    [ "$pret" = 1 ] || { echo "igor-jetable : le réseau de la machine n'a pas pu être préparé ; rien n'est lancé." >&2; exit 1; }
    ${pkgs.nftables}/bin/nft -f ${reglesReseau} \
      || { echo "igor-jetable : le pare-feu de la machine ne se charge pas ; rien n'est lancé." >&2; exit 1; }
    exec ${bac}
  '';
  # Lancé par cage (hors du bac) : il ne reçoit que la prise de cage, prépare le réseau s'il est demandé, et enferme.
  etage = pkgs.writeShellScript "igor-jetable-etage" ''
    set -eu
    t="$IGOR_JETABLE_TRAVAIL"
    courant="$XDG_RUNTIME_DIR"
    ecran="''${WAYLAND_DISPLAY:-}"
    case "$ecran" in ""|*/*) echo "igor-jetable : le compositeur de la machine n'a pas donné d'écran." >&2; exit 1 ;; esac
    case "''${IGOR_ECRAN_BUREAU:-}" in /*) ;; *) echo "igor-jetable : la prise du bureau n'est pas connue ; rien n'est lancé." >&2; exit 1 ;; esac
    [ -S "$IGOR_ECRAN_BUREAU" ] && [ -S "$courant/$ecran" ] && [ ! "$courant/$ecran" -ef "$IGOR_ECRAN_BUREAU" ] \
      || { echo "igor-jetable : l'écran reçu est celui du bureau ; rien n'est lancé." >&2; exit 1; }
    [ "$IGOR_JETABLE_RESEAU" = oui ] || exec ${bac}

    ${pkgs.coreutils}/bin/mkfifo -m 600 "$t/ns" "$t/pret"
    # Le relais de noms : celui de slirp4netns, qui demande au DNS du portable (celui de la maison, par le tunnel).
    printf 'nameserver 10.0.2.3\n' > "$t/resolv.conf"
    ${pkgs.util-linux}/bin/unshare --user --map-root-user --net -- ${dansLeReseau} &
    dedans=$!
    relais=""
    trap 'kill "$dedans" 2>/dev/null || true; [ -z "$relais" ] || kill "$relais" 2>/dev/null || true' EXIT
    trap 'exit 130' INT TERM HUP
    # On attend que le réseau à part existe, puis on y branche slirp4netns : sans accès au portable lui-même.
    read -r _ < "$t/ns" || true
    ${lib.getExe pkgs.slirp4netns} --configure --mtu=65520 --disable-host-loopback --ready-fd=3 "$dedans" tap0 3> "$t/pret" > /dev/null 2>&1 &
    relais=$!
    code=0
    wait "$dedans" || code=$?
    exit "$code"
  '';

  jetable = pkgs.writeShellScriptBin "igor-jetable" ''
    set -eu
    usage() { echo "usage : igor-jetable [--reseau] [fichier]" >&2; echo "        igor-jetable --lien https://…" >&2; exit 2; }
    lien_valide() { # une adresse http(s), bornée, d'une seule ligne ; elle n'est jamais donnée à un interpréteur
      [ "''${#1}" -le ${toString longueurLien} ] || return 1
      [ "$(printf '%s\n' "$1" | ${pkgs.coreutils}/bin/wc -l)" = 1 ] || return 1
      printf '%s\n' "$1" | LC_ALL=C ${pkgs.gnugrep}/bin/grep -Eqx -e ${lib.escapeShellArg motifLien}
    }
    reseau=non; lien=""; avecLien=non
    while [ $# -gt 0 ]; do
      case "$1" in
        --reseau) reseau=oui; shift ;;
        --lien) [ $# -ge 2 ] || usage; lien="$2"; avecLien=oui; shift 2 ;;
        --) shift; break ;;
        -*) usage ;;
        *) break ;;
      esac
    done
    if [ "$avecLien" = oui ]; then
      [ $# -eq 0 ] || usage
      lien_valide "$lien" || { echo "igor-jetable : ce lien n'est pas une adresse http ou https acceptable ; rien n'est lancé." >&2; exit 2; }
      reseau=oui
    fi
    [ $# -le 1 ] || usage
    if [ $# = 1 ] && [ ! -f "$1" ]; then echo "igor-jetable : « $1 » n'est pas un fichier." >&2; exit 2; fi
    if [ $# = 1 ] && [ "$(${pkgs.coreutils}/bin/basename -- "$1")" = ${fichierLien} ]; then echo "igor-jetable : ce nom de fichier est réservé." >&2; exit 2; fi
    [ "$(${pkgs.coreutils}/bin/id -u)" != 0 ] || [ -n "''${IGOR_ESSAI_ROOT:-}" ] || { echo "igor-jetable : jamais en root." >&2; exit 1; }

    uid="$(${pkgs.coreutils}/bin/id -u)"
    courant="''${XDG_RUNTIME_DIR:-/run/user/$uid}"
    ecran="''${WAYLAND_DISPLAY:-wayland-0}"
    case "$ecran" in */*) echo "igor-jetable : écran Wayland inattendu." >&2; exit 1 ;; esac
    [ -S "$courant/$ecran" ] || { echo "igor-jetable : pas d'écran Wayland (à lancer depuis le bureau)." >&2; exit 1; }

    # Un dossier à nous seuls, supprimé à la fin : l'échange (une copie, en lecture seule) et le nécessaire de QEMU.
    umask 077
    t="$(${pkgs.coreutils}/bin/mktemp -d "''${TMPDIR:-/tmp}/igor-jetable.XXXXXXXX")"
    # Le dossier de session du compositeur de la machine (sa prise : l'écran et le clavier de la machine) : dans
    # « igor-cloisons », que le service d'Igor ne voit pas (service.nix), jamais à la racine de la session.
    cloisons="$courant/igor-cloisons"; session=""
    fin() {
      ${pkgs.coreutils}/bin/chmod -R u+w -- "$t" 2>/dev/null || true; ${pkgs.coreutils}/bin/rm -rf -- "$t"
      [ -z "$session" ] || ${pkgs.coreutils}/bin/rm -rf -- "$session"
    }
    trap fin EXIT
    if [ -L "$cloisons" ]; then echo "igor-jetable : « $cloisons » est un lien : rien n'est lancé." >&2; exit 1; fi
    ${pkgs.coreutils}/bin/mkdir -p -m 700 "$cloisons"
    session="$(${pkgs.coreutils}/bin/mktemp -d "$cloisons/jetable.XXXXXXXX")"
    if [ "$reseau" = oui ]; then : > "$session/reseau"; fi      # « igor-machines » dit laquelle est ouverte
    ${pkgs.coreutils}/bin/mkdir "$t/echange" "$t/vm"
    if [ $# = 1 ]; then
      # Une COPIE (jamais l'original, jamais un lien), que même ce compte ne peut plus modifier.
      ${pkgs.coreutils}/bin/cp --dereference --no-preserve=mode,ownership -- "$1" "$t/echange/"
    fi
    if [ "$avecLien" = oui ]; then printf '%s\n' "$lien" > "$t/echange/${fichierLien}"; fi
    # Lisible de la machine quel que soit son compte, modifiable par personne ; le dossier parent reste à nous seuls.
    ${pkgs.coreutils}/bin/chmod -R a+rX,a-w -- "$t/echange"

    ${config.igor.portable.cloisons.avertirMaj}
    [ -w /dev/kvm ] || echo "igor-jetable : pas d'accélération (KVM) : la machine sera très lente." >&2
    if [ "$reseau" = oui ]; then
      echo "igor-jetable : réseau ouvert pour cette machine, vers l'extérieur seulement (ni le portable, ni la maison)." >&2
    fi
    ${lireEchelle}
    # Rien de l'environnement ne passe : le bac repart d'un environnement vide. cage est le compositeur de la machine.
    ${pkgs.coreutils}/bin/env -u DISPLAY -u WAYLAND_SOCKET IGOR_NOM_FENETRE=igor-machine-jetable IGOR_ECHELLE="$echelle" IGOR_POINTS=1 \
      WLR_BACKENDS=wayland XDG_RUNTIME_DIR="$session" WAYLAND_DISPLAY="$courant/$ecran" \
      IGOR_ECRAN_BUREAU="$courant/$ecran" IGOR_JETABLE_TRAVAIL="$t" IGOR_JETABLE_RESEAU="$reseau" \
      IGOR_JETABLE_UID="$uid" IGOR_JETABLE_GID="$(${pkgs.coreutils}/bin/id -g)" \
      ${lib.getExe cage} -d -- ${etage} &
    machine=$!
    # Si l'on nous arrête, la machine s'arrête aussi ; le dossier n'est supprimé qu'une fois la machine éteinte.
    trap 'kill "$machine" 2>/dev/null || true' INT TERM HUP
    etat=0
    wait "$machine" || etat=$?
    wait "$machine" 2>/dev/null || true
    exit "$etat"
  '';
  # Pour le lanceur : le lien donné, sinon celui du presse-papiers (copiez le lien, puis lancez).
  jetableLien = pkgs.writeShellScriptBin "igor-jetable-lien" ''
    set -eu
    lien="''${1:-}"
    if [ -z "$lien" ]; then
      lien="$(${pkgs.coreutils}/bin/timeout 5 ${pkgs.wl-clipboard}/bin/wl-paste --no-newline --type text 2>/dev/null | ${pkgs.coreutils}/bin/head -c ${toString (longueurLien + 1)} | ${pkgs.coreutils}/bin/tr -d '\000')" || lien=""
    fi
    code=0
    ${jetable}/bin/igor-jetable --lien "$lien" || code=$?
    if [ "$code" = 2 ]; then
      ${annoncer} -a Igor "Machine jetable" "Pas de lien http ou https à ouvrir : copiez d'abord le lien, puis relancez." 2>/dev/null || true
    fi
    exit "$code"
  '';
  jetableBureau = pkgs.makeDesktopItem {
    name = "igor-jetable";
    desktopName = "Ouvrir dans une machine jetable";
    genericName = "machine sans réseau, où rien ne survit";
    comment = "Ouvre un fichier dans une machine virtuelle jetable, sans réseau";
    exec = "igor-jetable %f";
    icon = "computer";
    categories = [ "Utility" ];
    mimeTypes = [ "application/pdf" "application/octet-stream" "image/png" "image/jpeg" "text/plain" "application/zip" ];
  };
  jetableLienBureau = pkgs.makeDesktopItem {
    name = "igor-jetable-lien";
    desktopName = "Ouvrir un lien dans une machine jetable";
    genericName = "machine où rien ne survit, réseau vers l'extérieur seulement";
    comment = "Ouvre le lien donné (ou celui du presse-papiers) dans une machine virtuelle jetable";
    exec = "igor-jetable-lien %u";
    icon = "computer";
    categories = [ "Network" ];
    mimeTypes = [ "x-scheme-handler/http" "x-scheme-handler/https" ];
  };
in
{
  options.igor.portable = {
    navigateurIsole = {
      enable = lib.mkEnableOption "le navigateur isolé (`igor-navigateur-banque`) : un navigateur enfermé, sans accès à vos fichiers";
      commande = lib.mkOption {
        type = lib.types.listOf lib.types.str;
        default = [ "${firefoxIsole}/bin/firefox" "--no-remote" "--profile" "/isole/.mozilla/firefox/isole" ];
        defaultText = lib.literalExpression ''[ "''${firefox aux réglages de sécurité verrouillés}/bin/firefox" "--no-remote" "--profile" "/isole/.mozilla/firefox/isole" ]'';
        description = ''
          Le navigateur lancé dans la cloison, et ses arguments. Par défaut : Firefox, avec ses réglages de sécurité
          verrouillés (HTTPS seulement, aucune extension, pas de contournement d'une alerte de certificat ; voir
          cloisons.nix). Un autre navigateur mis ici n'a PAS ces verrous. Son profil est neuf et à lui : rien n'est
          partagé avec le navigateur de tous les jours (ni extensions, ni mots de passe, ni historique).
          Il le garde d'une fois sur l'autre (ses sessions restent ouvertes), dans
          `~/.local/share/igor/navigateur-isole/profil/`.
        '';
      };
      son = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Le son du navigateur isolé, EN SORTIE SEULEMENT : un tuyau à sens unique vers un lecteur du bureau. Ni
          micro, ni caméra, ni la prise de PipeWire. Ce que cela rouvre : il peut faire du bruit.
        '';
      };
      pressePapiers = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Le copier-coller avec le bureau, par un geste : `igor-navigateur-presse-papiers vers` (du bureau vers le
          navigateur) ou `depuis` (l'inverse). Du texte seulement, une fois, dans un sens ; rien n'est synchronisé.
        '';
      };
      habillage = lib.mkOption {
        type = lib.types.bool;
        default = true;
        description = "Le navigateur isolé porte l'habillage d'Igor (si `igor.bureau.habillage.enable`) : une feuille de style locale, rien de plus.";
      };
      lecteurSon = lib.mkOption {
        type = lib.types.listOf lib.types.str;
        internal = true;
        default = [ "${pkgs.pipewire}/bin/pw-cat" "--playback" "--raw" "--format=s16" "--rate=48000" "--channels=2" "--media-role=Music" "-" ];
        description = "Ce qui lit le tuyau du son hors de la cloison (remplacé dans les essais).";
      };
    };

    machineJetable = {
      enable = lib.mkEnableOption "la machine jetable (`igor-jetable`) : une machine virtuelle enfermée, sans réseau par défaut, où rien ne survit";
      memoire = lib.mkOption {
        type = lib.types.ints.between 1024 65536;
        default = 2048;
        description = "La mémoire de la machine jetable, en Mio (sa racine y vit aussi : rien n'est écrit sur disque).";
      };
      coeurs = lib.mkOption {
        type = lib.types.ints.between 1 64;
        default = 2;
        description = "Le nombre de cœurs de la machine jetable.";
      };
      paquets = lib.mkOption {
        type = lib.types.functionTo (lib.types.listOf lib.types.package);
        default = _: [ ];
        defaultText = lib.literalExpression "pkgs: [ ]";
        example = lib.literalExpression "pkgs: [ pkgs.libreoffice ]";
        description = "Des logiciels en plus dans la machine jetable (elle a déjà de quoi lire PDF, images et textes).";
      };
      plagesInterdites = lib.mkOption {
        type = lib.types.listOf (lib.types.strMatching "[0-9]{1,3}(\\.[0-9]{1,3}){3}(/[0-9]{1,2})?");
        default = [ ];
        example = [ "203.0.113.0/24" ];
        description = ''
          Des plages IPv4 de plus que la machine jetable ne doit jamais joindre (un réseau de la maison qui aurait
          des adresses publiques, par exemple). Les plages privées et réservées, et toute l'IPv6, le sont déjà.
        '';
      };
      lanceur = lib.mkOption {
        type = lib.types.nullOr lib.types.str;
        default = null;
        internal = true;
        description = "Ce que `igor-jetable` lance à la place de la machine (pour les essais seulement).";
      };
    };

    cloisons.plagesReservees = lib.mkOption {
      internal = true;
      readOnly = true;
      type = lib.types.listOf lib.types.str;
      default = [
        "0.0.0.0/8" "10.0.0.0/8" "100.64.0.0/10" "127.0.0.0/8" "169.254.0.0/16" "172.16.0.0/12"
        "192.0.0.0/24" "192.168.0.0/16" "198.18.0.0/15" "224.0.0.0/4" "240.0.0.0/4"
      ];
      description = "Tout ce qui n'est pas une adresse publique d'Internet (IPv4) : une seule liste, pour la machine jetable et pour Whonix.";
    };
    cloisons.invitee = lib.mkOption {
      internal = true;
      type = lib.types.attrs;
      default = { };
      description = "Ce que la machine jetable reçoit de QEMU, d'après sa configuration évaluée (pour les essais).";
    };
    cloisons.interieurs = lib.mkOption {
      internal = true;
      type = lib.types.attrsOf lib.types.package;
      default = { };
      description = "Ce qui tourne dans les cloisons : la seule chose que la mise à jour quotidienne renouvelle.";
    };
    cloisons.commandes = lib.mkOption {
      internal = true;
      type = lib.types.attrsOf lib.types.package;
      default = { };
      description = "Les commandes des cloisons (pour les essais).";
    };
  };

  config = lib.mkMerge [
    { igor.portable.cloisons.interieurs = interieurs; }
    { igor.portable.cloisons.commandes = { inherit navigateur jetable pressePapiers jetableLien reglesReseau; }; }
    {
      igor.portable.cloisons.invitee = {
        partages = lib.mapAttrs (_: p: { inherit (p) source target writable; }) invitee.config.virtualisation.sharedDirectories;
        reseau = invitee.config.virtualisation.qemu.networkingOptions;
        options = invitee.config.virtualisation.qemu.options;
        disque = invitee.config.virtualisation.diskImage;
        magasinInscriptible = invitee.config.virtualisation.writableStore;
      };
    }
    (lib.mkIf nav.enable {
      environment.systemPackages = [ navigateur navigateurBureau ]
        ++ lib.optionals nav.pressePapiers [
          pressePapiers
          (pressePapiersBureau "vers" "Coller dans le navigateur isolé (copier le texte du bureau vers lui)")
          (pressePapiersBureau "depuis" "Copier depuis le navigateur isolé (son texte vers le bureau)")
        ];
    })
    (lib.mkIf jet.enable {
      environment.systemPackages = [ jetable jetableBureau jetableLien jetableLienBureau ];
      assertions = [{
        assertion = pkgs.stdenv.hostPlatform.isx86_64 || pkgs.stdenv.hostPlatform.isAarch64;
        message = "igor.portable.machineJetable : seulement sur x86_64 et aarch64.";
      }];
    })
  ];
}

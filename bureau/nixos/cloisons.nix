# Les cloisons : un navigateur isolé (pour la banque, par exemple) et une machine jetable (pour ouvrir un fichier
# dont on se méfie). Deux commandes locales, lancées par vous ; ni le service d'Igor ni le site ne les lancent, et
# aucun ordre à distance ne s'y ajoute.
#
# CE N'EST PAS QUBES. Le navigateur isolé partage le noyau et le réseau du portable, et s'affiche dans une fenêtre
# de votre bureau (par un compositeur à lui : il ne reçoit ni l'écran ni le presse-papiers du bureau) ; la machine
# jetable est une machine virtuelle ordinaire (QEMU), lancée par votre compte. Ce que chacune promet exactement est
# écrit au-dessus de sa commande, et dans INSTALLER.md.
{ config, lib, pkgs, ... }:

let
  nav = config.igor.portable.navigateurIsole;
  jet = config.igor.portable.machineJetable;
  clavier = config.igor.bureau.clavier; # la machine jetable a le même clavier que le bureau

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
  # /tmp/.X11-unix), le bus de session (D-Bus), Hyprland, PipeWire : ni son, ni micro, ni caméra (choix : la banque
  # n'en a pas besoin, et PipeWire ouvrirait le micro et la capture d'écran).
  # LIMITES : même noyau (une faille du noyau en sort) ; même réseau, donc ce qui écoute sur le portable lui-même
  # et les prises « abstraites » restent joignables (Hyprland n'en ouvre pas pour XWayland : hyprland.nix le fixe) ;
  # cage et la carte graphique sont du code de plus face au navigateur ; pas de copier-coller entre le bureau et ce
  # navigateur (c'est le prix de la séparation) ; pas de son ; le navigateur de tous les jours, lui, n'est pas
  # enfermé et peut lire le dossier du navigateur isolé.
  #
  # Deux temps : `igor-navigateur-banque` (hors cloison) vérifie, prépare le dossier et lance cage ; cage lance
  # `cloison`, qui ne reçoit que la prise de cage et s'enferme.
  cloison = pkgs.writeShellScript "igor-navigateur-cloison" ''
    set -eu
    uid="$(${pkgs.coreutils}/bin/id -u)"
    base="$IGOR_NAVIGATEUR_BASE"
    courant="$XDG_RUNTIME_DIR"
    ecran="''${WAYLAND_DISPLAY:-}"
    # La prise reçue doit être celle de cage : jamais celle du bureau, jamais un chemin.
    case "$ecran" in ""|*/*) echo "igor-navigateur-banque : le compositeur du navigateur n'a pas donné d'écran." >&2; exit 1 ;; esac
    [ "$ecran" != "$IGOR_ECRAN_BUREAU" ] && [ -S "$courant/$ecran" ] && [ ! "$courant/$ecran" -ef "$courant/$IGOR_ECRAN_BUREAU" ] \
      || { echo "igor-navigateur-banque : l'écran reçu est celui du bureau ; rien n'est lancé." >&2; exit 1; }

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
      -- ${dedans} ${lib.escapeShellArgs nav.commande} "$@"
  '';
  # Le premier programme DANS la cloison : il range les téléchargements dans le seul dossier prévu pour eux, puis
  # devient le navigateur. Ce fichier s'écrit ici, dedans, et jamais avant d'entrer : le profil appartient au
  # navigateur, qui a pu y poser un lien vers un fichier de votre dossier personnel ; vu d'ici, un tel lien ne
  # mène nulle part.
  dedans = pkgs.writeShellScript "igor-navigateur-dedans" ''
    ${pkgs.coreutils}/bin/mkdir -p "$HOME/.config" 2>/dev/null \
      && ${pkgs.coreutils}/bin/rm -f "$HOME/.config/user-dirs.dirs" 2>/dev/null \
      && printf 'XDG_DOWNLOAD_DIR="$HOME/Téléchargements"\n' > "$HOME/.config/user-dirs.dirs" 2>/dev/null || true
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
    umask 077
    mkdir -p "$base/profil" "$base/Téléchargements"
    # Rien n'est écrit dans le profil depuis l'extérieur. Et un profil où le navigateur aurait remplacé un dossier
    # attendu par un lien n'est pas lancé.
    for attendu in "$base" "$base/profil" "$base/Téléchargements" "$base/profil/Téléchargements" "$base/profil/.config"; do
      if [ -L "$attendu" ]; then echo "igor-navigateur-banque : « $attendu » est un lien : rien n'est lancé (supprimez-le)." >&2; exit 1; fi
    done

    # Le compositeur du navigateur : une fenêtre de votre bureau. Lui parle au bureau ; le navigateur ne parle qu'à lui.
    exec ${pkgs.coreutils}/bin/env -u DISPLAY -u WAYLAND_SOCKET \
      WLR_BACKENDS=wayland XDG_RUNTIME_DIR="$courant" WAYLAND_DISPLAY="$ecran" \
      IGOR_ECRAN_BUREAU="$ecran" IGOR_NAVIGATEUR_BASE="$base" \
      ${lib.getExe pkgs.cage} -d -- ${cloison} "$@"
  '';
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
  # - pas de réseau, sauf si vous le demandez (`--reseau`) ;
  # - aucun partage de votre dossier personnel ; le fichier donné est COPIÉ dans un dossier d'échange que la machine
  #   ne peut que lire ; rien ne revient vers le portable (ni fichier, ni presse-papiers, ni son).
  # LIMITES : QEMU tourne sous votre compte, sans autre enfermement : une faille de QEMU ou de KVM donne votre
  # session. Avec `--reseau`, la machine joint Internet (par le tunnel, comme le portable) et aussi ce qui écoute
  # sur le portable lui-même.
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
      # Pas de carte réseau. (« --reseau » en ajoute une au lancement.)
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
    hardware.graphics.enable = true;
    services.greetd = {
      enable = true;
      settings.default_session = {
        user = "jetable";
        # Rendu logiciel (pas besoin d'accélération) ; et l'on n'attend pas le clavier ni la souris pour démarrer :
        # ils sont reconnus dès qu'ils se présentent.
        command = "${pkgs.coreutils}/bin/env WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 XKB_DEFAULT_LAYOUT=${lib.escapeShellArg clavier.disposition} XKB_DEFAULT_VARIANT=${lib.escapeShellArg clavier.variante} ${pkgs.labwc}/bin/labwc -s ${pkgs.writeShellScript "jetable-accueil" ''
          # Le dossier d'échange ; s'il ne contient qu'un fichier, il s'ouvre aussi.
          set -- /echange/*
          ${pkgs.pcmanfm}/bin/pcmanfm /echange &
          if [ "$#" = 1 ] && [ -f "$1" ]; then ${pkgs.xdg-utils}/bin/xdg-open "$1" & fi
          wait
        ''}";
      };
    };
    environment.systemPackages = [ pkgs.pcmanfm pkgs.zathura pkgs.imv pkgs.mousepad pkgs.xdg-utils pkgs.foot ] ++ jet.paquets pkgs;
    xdg.mime.defaultApplications = {
      "application/pdf" = "org.pwmt.zathura.desktop";
      "image/png" = "imv.desktop";
      "image/jpeg" = "imv.desktop";
      "image/gif" = "imv.desktop";
      "image/webp" = "imv.desktop";
      "text/plain" = "org.xfce.mousepad.desktop";
    };
    fonts.packages = [ pkgs.dejavu_fonts ];
    networking.firewall.enable = true;
    i18n.defaultLocale = "fr_FR.UTF-8";
  });
  lanceurVm = if jet.lanceur != null then jet.lanceur else "${invitee.vm}/bin/run-jetable-vm";

  jetable = pkgs.writeShellScriptBin "igor-jetable" ''
    set -eu
    usage() { echo "usage : igor-jetable [--reseau] [fichier]" >&2; exit 2; }
    reseau=non
    while [ $# -gt 0 ]; do
      case "$1" in
        --reseau) reseau=oui; shift ;;
        --) shift; break ;;
        -*) usage ;;
        *) break ;;
      esac
    done
    [ $# -le 1 ] || usage
    if [ $# = 1 ] && [ ! -f "$1" ]; then echo "igor-jetable : « $1 » n'est pas un fichier." >&2; exit 2; fi

    # Un dossier à nous seuls, supprimé à la fin : l'échange (une copie, en lecture seule) et le nécessaire de QEMU.
    umask 077
    t="$(${pkgs.coreutils}/bin/mktemp -d "''${TMPDIR:-/tmp}/igor-jetable.XXXXXXXX")"
    fin() { ${pkgs.coreutils}/bin/chmod -R u+w -- "$t" 2>/dev/null || true; ${pkgs.coreutils}/bin/rm -rf -- "$t"; }
    trap fin EXIT
    ${pkgs.coreutils}/bin/mkdir "$t/echange" "$t/vm"
    if [ $# = 1 ]; then
      # Une COPIE (jamais l'original, jamais un lien), que même ce compte ne peut plus modifier.
      ${pkgs.coreutils}/bin/cp --dereference --no-preserve=mode,ownership -- "$1" "$t/echange/"
    fi
    # Lisible de la machine quel que soit son compte, modifiable par personne ; le dossier parent reste à nous seuls.
    ${pkgs.coreutils}/bin/chmod -R a+rX,a-w -- "$t/echange"

    [ -w /dev/kvm ] || echo "igor-jetable : pas d'accélération (KVM) : la machine sera très lente." >&2
    options=""
    if [ "$reseau" = oui ]; then
      options="-nic user,model=virtio-net-pci"
      echo "igor-jetable : réseau ouvert pour cette machine (demandé par --reseau)." >&2
    fi
    # Rien de l'environnement ne doit changer ce que la machine reçoit.
    ${pkgs.coreutils}/bin/env -u NIX_DISK_IMAGE -u SHARED_DIR -u QEMU_KERNEL_PARAMS -u QEMU_NET_OPTS -u NIX_EFI_VARS \
      TMPDIR="$t/vm" USE_TMPDIR=1 IGOR_JETABLE_ECHANGE="$t/echange" QEMU_OPTS="$options" \
      ${lanceurVm} &
    machine=$!
    # Si l'on nous arrête, la machine s'arrête aussi ; le dossier n'est supprimé qu'une fois la machine éteinte.
    trap 'kill "$machine" 2>/dev/null || true' INT TERM HUP
    etat=0
    wait "$machine" || etat=$?
    wait "$machine" 2>/dev/null || true
    exit "$etat"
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
in
{
  options.igor.portable = {
    navigateurIsole = {
      enable = lib.mkEnableOption "le navigateur isolé (`igor-navigateur-banque`) : un navigateur enfermé, sans accès à vos fichiers";
      commande = lib.mkOption {
        type = lib.types.listOf lib.types.str;
        default = [ "${pkgs.firefox}/bin/firefox" "--no-remote" ];
        defaultText = lib.literalExpression ''[ "''${pkgs.firefox}/bin/firefox" "--no-remote" ]'';
        description = ''
          Le navigateur lancé dans la cloison, et ses arguments. Son profil est neuf et à lui : rien n'est
          partagé avec le navigateur de tous les jours (ni extensions, ni mots de passe, ni historique).
        '';
      };
    };

    machineJetable = {
      enable = lib.mkEnableOption "la machine jetable (`igor-jetable`) : une machine virtuelle sans réseau où rien ne survit";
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
      lanceur = lib.mkOption {
        type = lib.types.nullOr lib.types.str;
        default = null;
        internal = true;
        description = "Ce que `igor-jetable` lance à la place de la machine (pour les essais seulement).";
      };
    };

    cloisons.commandes = lib.mkOption {
      internal = true;
      type = lib.types.attrsOf lib.types.package;
      default = { };
      description = "Les commandes des cloisons (pour les essais).";
    };
  };

  config = lib.mkMerge [
    { igor.portable.cloisons.commandes = { inherit navigateur jetable; }; }
    (lib.mkIf nav.enable {
      environment.systemPackages = [ navigateur navigateurBureau ];
    })
    (lib.mkIf jet.enable {
      environment.systemPackages = [ jetable jetableBureau ];
      assertions = [{
        assertion = pkgs.stdenv.hostPlatform.isx86_64 || pkgs.stdenv.hostPlatform.isAarch64;
        message = "igor.portable.machineJetable : seulement sur x86_64 et aarch64.";
      }];
    })
  ];
}

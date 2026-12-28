# Les machines du portable, d'un geste : le lanceur (Super, ou Super + O pour ne voir qu'elles), le clic droit sur un
# fichier (Fichiers) ou sur un lien (Firefox), et les machines PERSISTANTES (GNOME Boxes : le système de votre choix).
#
# Les machines persistantes tournent sous votre compte : ni service en root, ni groupe « libvirtd », ni pont réseau. Leur
# trafic est celui d'un programme ordinaire de votre session : il passe par le tunnel et son coupe-circuit. Contrairement
# à la machine jetable, elles ne sont PAS enfermées dans un bac et leur réseau n'est pas filtré : elles joignent Internet,
# et aussi ce que le portable joint (la maison, par le tunnel). Voir INSTALLER.md, « Les cloisons ».
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.portable.machines;
  p = config.igor.portable;
  bureau = config.igor.bureau;
  qemu = pkgs.qemu_kvm;

  installees = lib.optional p.machineJetable.enable "jetable" ++ lib.optional p.whonix.enable "tor"
    ++ lib.optional p.navigateurIsole.enable "banque" ++ lib.optional cfg.enable "boxes";

  # Ce que la mise à jour automatique renouvelle (cloisons-maj.nix), pour en dire l'état ; vide : elle n'est pas activée.
  suivies = lib.optionals p.cloisons.majAutomatique (map (x: baseNameOf (builtins.unsafeDiscardStringContext "${x}"))
    (lib.optional p.machineJetable.enable p.cloisons.interieurs.jetable ++ lib.optional p.navigateurIsole.enable p.cloisons.interieurs.navigateur));

  # Lancé du lanceur, de Fichiers ou de Firefox : les commandes des machines sont celles du système.
  commande = pkgs.writeShellScriptBin "igor-machines" ''
    export IGOR_MACHINES=${lib.escapeShellArg (lib.concatStringsSep " " installees)}
    export IGOR_MACHINES_SUIVIES=${lib.escapeShellArg (lib.concatStringsSep " " suivies)}
    export PATH=/run/current-system/sw/bin:${lib.makeBinPath [ pkgs.libnotify pkgs.zenity ]}:"$PATH"
    exec ${pkgs.python3}/bin/python3 -I ${builtins.path { path = ./machines/igor-machines.py; name = "igor-machines.py"; }} "$@"
  '';

  clicDroitFichiers = pkgs.runCommand "igor-nautilus-jetable" { } ''
    mkdir -p "$out/share/nautilus-python/extensions"
    substitute ${./machines/nautilus-igor.py} "$out/share/nautilus-python/extensions/igor-jetable.py" --subst-var-by commande ${commande}/bin/igor-machines
  '';
  # Les greffons de Fichiers : les siens (propriétés des images…), et celui qui lit les greffons en Python.
  greffons = pkgs.symlinkJoin { name = "igor-nautilus-greffons"; paths = map (x: "${x}/lib/nautilus/extensions-4") [ pkgs.nautilus pkgs.nautilus-python ]; };
  clicDroitLiens = pkgs.runCommand "firefox-igor.js" { } ''
    substitute ${./machines/firefox-igor.js} "$out" --subst-var-by commande ${commande}/bin/igor-machines
  '';

  # Les micrologiciels (UEFI) que libvirt propose, par un chemin qui ne change pas d'une version à l'autre : il est
  # recopié dans chaque machine, et un chemin du magasin Nix finirait par disparaître.
  micrologiciels = pkgs.runCommand "igor-micrologiciels" { } ''
    mkdir "$out"
    for f in ${qemu}/share/qemu/firmware/*.json; do sed 's|${qemu}/share/qemu|/etc/igor/qemu|g' "$f" > "$out/$(basename "$f")"; done
  '';
in
{
  options.igor.portable.machines = {
    enable = lib.mkEnableOption "les machines persistantes (GNOME Boxes) : le système de votre choix, gardé d'une fois sur l'autre";
    commande = lib.mkOption {
      internal = true;
      type = lib.types.nullOr lib.types.package;
      default = null;
      description = "La commande `igor-machines` (le lanceur, les clics droits), si au moins une sorte de machine est installée.";
    };
    greffonsFichiers = lib.mkOption {
      internal = true;
      type = lib.types.attrsOf lib.types.package;
      default = { };
      description = "Les morceaux du clic droit (pour les essais).";
    };
  };

  config = lib.mkMerge [
    (lib.mkIf (installees != [ ]) {
      igor.portable.machines.commande = commande;
      environment.systemPackages = [ commande ];
    })
    (lib.mkIf cfg.enable {
      # QEMU sur le chemin du système : libvirt écrit ce chemin (stable) dans chaque machine. swtpm : la puce TPM que
      # demande Windows 11.
      environment.systemPackages = [ pkgs.gnome-boxes qemu pkgs.swtpm ];
      environment.etc."igor/qemu".source = "${qemu}/share/qemu";
      environment.etc."qemu/firmware".source = micrologiciels;
      programs.dconf.enable = true;
    })
    (lib.mkIf (p.machineJetable.enable && bureau.enable) {
      igor.portable.machines.greffonsFichiers = { inherit clicDroitFichiers greffons clicDroitLiens; };
      environment.systemPackages = [ clicDroitFichiers ];
      environment.pathsToLink = [ "/share/nautilus-python/extensions" ];
      environment.sessionVariables.NAUTILUS_4_EXTENSION_DIR = lib.mkDefault "${greffons}";
      programs.firefox.autoConfigFiles = lib.mkIf bureau.applications.firefox [ "${clicDroitLiens}" ];
    })
  ];
}

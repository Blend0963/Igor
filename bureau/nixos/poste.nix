# Le terminal des machines de la maison : « igor-poste », un service de votre session, À PART du service d'Igor.
#
# Il ouvre de vrais terminaux (ssh, tmux), liste et copie des fichiers par SFTP. On les voit dans la fenêtre « Homelab »
# (`igor-fenetre homelab`, Super + Maj + Entrée). Il n'a aucun lien avec le site d'Igor. Dans l'autre sens, le service d'Igor (service.nix) ne voit ni sa prise, ni ses connexions, ni vos
# clés, ni la liste des machines. Seule cette fenêtre parle aux deux : la prise vérifie quel programme l'appelle.
#
# CE N'EST PAS UNE CLOISON : l'onglet « Local » est un terminal ordinaire, avec tous les droits de votre compte ; le
# service n'est donc pas enfermé. Un programme hostile qui tourne déjà sous votre compte n'a pas besoin de lui : vos clés
# et vos terminaux lui sont déjà ouverts. Une phrase secrète sur la clé SSH reste la bonne protection.
#
# Les clés privées ne sont jamais lues ici : c'est ssh qui s'en sert, dans ~/.ssh ou par l'agent de votre session.
{ config, lib, pkgs, ... }:

let
  inherit (lib) mkOption types;
  cfg = config.igor.poste;
  machine = types.submodule {
    options = {
      nom = mkOption { type = types.strMatching "[a-z0-9][a-z0-9-]{0,39}"; example = "serveur-1"; description = "Le nom court, celui que la page Homelab emploie (minuscules, chiffres, tirets)."; };
      titre = mkOption { type = types.nullOr (types.strMatching "[^\n]{1,40}"); default = null; description = "Le nom montré à l'écran (sinon : `nom`)."; };
      adresse = mkOption { type = types.strMatching "[A-Za-z0-9]([A-Za-z0-9.-]{0,252}[A-Za-z0-9])?|[0-9A-Fa-f:]{2,45}"; description = "L'adresse ou le nom d'hôte (une IPv6 sous sa forme courte, `2001:db8::7` : c'est celle que ssh cherche)."; };
      utilisateur = mkOption { type = types.strMatching "[A-Za-z_][A-Za-z0-9_.-]{0,31}"; description = "Le compte sur la machine."; };
      port = mkOption { type = types.port; default = 22; description = "Le port de ssh."; };
      genre = mkOption { type = types.enum [ "linux" "freebsd" ]; default = "linux"; description = "`freebsd` pour OPNsense."; };
      cle = mkOption { type = types.nullOr (types.strMatching "(~|/)[A-Za-z0-9_./@+-]{1,200}"); default = null; example = "~/.ssh/id_ed25519"; description = "Le CHEMIN de la clé à présenter (jamais son contenu). `null` : celles que ssh essaie d'ordinaire."; };
      cleHote = mkOption { type = types.nullOr (types.strMatching "(ssh|ecdsa|sk)-[A-Za-z0-9@.-]+ [A-Za-z0-9+/=]+"); default = null; example = "ssh-ed25519 AAAA…"; description = "La clé PUBLIQUE de la machine (/etc/ssh/ssh_host_ed25519_key.pub). Donnée ici, aucune empreinte n'est à accepter à l'écran."; };
      web = mkOption {
        type = types.nullOr (types.submodule {
          options = {
            port = mkOption { type = types.port; example = 8006; description = "Le port de sa page web."; };
            https = mkOption { type = types.bool; default = true; description = "`false` : sans chiffrement."; };
          };
        });
        default = null;
        example = { port = 8006; };
        description = "Sa page web, que « Interface web » ouvre dans votre navigateur.";
      };
      igor = mkOption { type = types.nullOr (types.strMatching "[A-Za-z0-9_.:-]{1,64}"); default = null; description = "L'identifiant de cette machine chez Igor, s'il ne la reconnaît pas à son nom ou à son adresse."; };
      editeur = mkOption { type = types.nullOr (types.strMatching "[a-z][a-z0-9-]{0,19}"); default = null; example = "vim"; description = "L'éditeur ouvert par « Modifier » (sinon nano ; `ee` sous FreeBSD)."; };
      suivi = mkOption { type = types.nullOr types.bool; default = null; description = "Poser le suivi de `cd` en se connectant (bash ; rien n'est écrit sur la machine). `null` : oui sous Linux, non sous FreeBSD."; };
    };
  };
  liste = pkgs.writeText "igor-machines.json" (builtins.toJSON (map
    (m: lib.filterAttrs (n: v: v != null && n != "cleHote") m)
    cfg.machines));
  # Le code, bibliothèque standard de Python seulement.
  code = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [ (lib.fileset.fileFilter (f: f.hasExt "py") ../igor_poste) ../igor_bureau/__init__.py ../igor_bureau/texte.py ];
  };
  # Les profils de NixOS : c'est là que xdg-open trouve votre navigateur (son programme, et sa fiche .desktop). Un service de
  # session ne les a pas d'office. Après les outils ci-dessus, qui gardent la priorité.
  profils = suite: lib.concatMapStringsSep ":" (p: p + suite) [ "/etc/profiles/per-user/${config.igor.bureau.utilisateur}" "/run/current-system/sw" ];
  agent =
    if config.programs.ssh.startAgent then "%t/ssh-agent"
    else if config.services.gnome.gcr-ssh-agent.enable then "%t/gcr/ssh"
    else null;
in
{
  options.igor.poste = {
    enable = mkOption {
      type = types.bool;
      default = config.igor.bureau.enable;
      defaultText = lib.literalExpression "config.igor.bureau.enable";
      description = "Les terminaux des machines de la maison, dans la fenêtre « Homelab » (igor-poste). `false` : la fenêtre reste, sans terminal.";
    };
    machines = mkOption {
      type = types.listOf machine;
      default = [ ];
      description = ''
        Les machines connues d'avance. D'autres s'ajoutent à l'écran (« Ajouter une machine ») : elles sont alors dans
        ~/.config/igor/poste/machines.json. À nom égal, celle d'ici l'emporte.
      '';
    };
    commande = mkOption {
      internal = true;
      type = types.package;
      description = "igor-poste service, avec ses outils.";
      default = pkgs.writeShellScriptBin "igor-poste" ''
        export PATH='${lib.makeBinPath [ pkgs.tmux pkgs.openssh pkgs.wl-clipboard pkgs.xdg-utils pkgs.zenity pkgs.coreutils pkgs.bashInteractive ]}'":$PATH:${profils "/bin"}"
        export XDG_DATA_DIRS="''${XDG_DATA_DIRS:+$XDG_DATA_DIRS:}${profils "/share"}"
        exec ${pkgs.python3}/bin/python3 -I -c 'import sys; sys.path.insert(0, "${code}"); from igor_poste.__main__ import main; sys.exit(main())' "$@"
      '';
    };
  };

  config = lib.mkIf (config.igor.bureau.enable && cfg.enable) {
    assertions = [
      { assertion = lib.allUnique (map (m: m.nom) cfg.machines); message = "igor.poste.machines : deux machines portent le même nom."; }
      { assertion = !lib.any (m: m.nom == "local") cfg.machines; message = "igor.poste.machines : « local » est le nom de l'onglet du PC lui-même."; }
      { assertion = lib.length cfg.machines <= 60; message = "igor.poste.machines : 60 machines au plus."; }
    ];
    programs.ssh.knownHosts = lib.listToAttrs (map
      (m: lib.nameValuePair "igor-${m.nom}" {
        hostNames = [ (lib.toLower (if m.port == 22 then m.adresse else "[${m.adresse}]:${toString m.port}")) ];
        publicKey = m.cleHote;
      })
      (lib.filter (m: m.cleHote != null) cfg.machines));

    systemd.user.services.igor-poste = {
      description = "Igor sur le PC (terminal des machines : ssh, tmux, fichiers)";
      unitConfig.ConditionUser = config.igor.bureau.utilisateur;
      wantedBy = [ "graphical-session.target" ];
      # La session graphique repart : lui aussi, sinon il garderait l'écran d'avant (le choix d'un fichier, le presse-papiers et
      # le navigateur ne s'ouvriraient plus). Les terminaux n'en souffrent pas : voir KillMode.
      partOf = [ "graphical-session.target" ];
      after = [ "graphical-session.target" "igor-bureau-preparer.service" ];
      wants = [ "igor-bureau-preparer.service" ];
      serviceConfig = {
        ExecStart = "${cfg.commande}/bin/igor-poste service";
        Restart = "always";
        RestartSec = 3;
        # Les terminaux (le serveur tmux) survivent au service : une mise à jour ne coupe pas ce qui tourne.
        KillMode = "process";
        LimitCORE = 0;
        Environment = [
          "IGOR_POSTE_MACHINES=${liste}"
          # Le seul programme que la prise écoute : l'interprète de la fenêtre « Homelab » (celui de fenetre.nix, tel que
          # le noyau le voit une fois l'enveloppe « withPackages » passée), lancé sur « -m igor_fenetre homelab ».
          "IGOR_POSTE_FENETRE=${pkgs.python3.interpreter}"
        ] ++ lib.optional (agent != null) "SSH_AUTH_SOCK=${agent}";
      };
    };
  };
}

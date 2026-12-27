# L'habillage : les couleurs et les polices d'Igor pour le terminal (foot), les fichiers (Nautilus, par GTK et
# libadwaita) et Firefox. Les valeurs sont celles de la surcouche (surcouche/Theme.qml).
#
# LA RÈGLE : uniquement des couleurs, des polices et des feuilles de style LOCALES (dans le magasin Nix). Rien n'est
# téléchargé à l'exécution, aucune extension ni aucun thème tiers n'est installé, aucun réglage de sécurité n'est
# touché. L'apparence est celle d'Igor : elle ne copie celle d'aucune marque.
#
# Rien ici n'a été VU à l'écran : la configuration de foot, comme le
# reste (Nautilus, Firefox), n'est qu'évaluée. Si un détail gêne : `igor.bureau.habillage.enable = false;`.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  hab = cfg.habillage;

  # Les jetons de Theme.qml (sans le « # »).
  c = {
    fond = "202020"; bosseHaut = "343434"; bosseBas = "292929"; creux = "171717";
    texte = "ece7de"; doux = "a29c92"; muet = "6f6a62";
    rouge = "e5323b"; rougeClair = "ff5a63";
    ambre = "e2a94a"; ambreClair = "f0bd63";
    vert = "7fc79a"; vertClair = "9fcf9a";
    # Trois teintes de plus pour le terminal (bleu, mauve, turquoise), assourdies comme le reste de la palette.
    bleu = "8fa3b8"; bleuClair = "a9bdd1"; mauve = "b89ab0"; mauveClair = "d0b6c9"; eau = "8fbfb8"; eauClair = "a9d4cd";
  };
  police = "Barlow";
  chiffres = "Rubik";
  chasseFixe = "Noto Sans Mono"; # Barlow et Rubik ne sont pas à chasse fixe : un terminal en a besoin

  # ----- GTK 4 / libadwaita (Nautilus) : les couleurs nommées de libadwaita, rien d'autre -----
  gtkCss = pkgs.writeText "igor-gtk.css" ''
    /* Igor : couleurs seulement. Posé par la configuration du portable (igor.bureau.habillage). */
    @define-color window_bg_color #${c.fond};
    @define-color window_fg_color #${c.texte};
    @define-color view_bg_color #${c.creux};
    @define-color view_fg_color #${c.texte};
    @define-color headerbar_bg_color #${c.fond};
    @define-color headerbar_fg_color #${c.texte};
    @define-color headerbar_backdrop_color #${c.fond};
    @define-color sidebar_bg_color #${c.bosseBas};
    @define-color sidebar_fg_color #${c.texte};
    @define-color sidebar_backdrop_color #${c.bosseBas};
    @define-color card_bg_color rgba(255, 255, 255, 0.055);
    @define-color card_fg_color #${c.texte};
    /* les menus, en verre fumé : Hyprland floute derrière (« popups », hyprland.nix) */
    @define-color popover_bg_color rgba(28, 28, 28, 0.76);
    @define-color popover_fg_color #${c.texte};
    @define-color dialog_bg_color #${c.bosseBas};
    @define-color dialog_fg_color #${c.texte};
    @define-color accent_bg_color #${c.muet};
    @define-color accent_fg_color #${c.texte};
    @define-color accent_color #${c.doux};
    @define-color destructive_bg_color #${c.rouge};
    @define-color destructive_color #${c.rougeClair};
    @define-color warning_color #${c.ambre};
    @define-color success_color #${c.vert};
  '';

  # ----- Firefox : la barre, les onglets et le champ d'adresse ; rien d'autre -----
  userChrome = pkgs.writeText "igor-userChrome.css" ''
    /* Igor : couleurs et police de la barre de Firefox. Feuille locale, posée par la configuration du portable. */
    :root {
      --lwt-accent-color: #${c.fond} !important;
      --lwt-text-color: #${c.texte} !important;
      --toolbar-bgcolor: #${c.bosseBas} !important;
      --toolbar-color: #${c.texte} !important;
      --toolbar-field-background-color: #${c.creux} !important;
      --toolbar-field-color: #${c.texte} !important;
      --toolbar-field-border-color: rgba(255, 255, 255, 0.075) !important;
      --toolbar-field-focus-background-color: #${c.creux} !important;
      --toolbar-field-focus-color: #${c.texte} !important;
      --toolbar-field-focus-border-color: #${c.ambre} !important;
      --tab-selected-bgcolor: #${c.bosseHaut} !important;
      --tab-selected-textcolor: #${c.texte} !important;
      --arrowpanel-background: #${c.bosseBas} !important;
      --arrowpanel-color: #${c.texte} !important;
      --arrowpanel-border-color: rgba(255, 255, 255, 0.075) !important;
      --focus-outline-color: #${c.ambre} !important;
      --tab-border-radius: 10px !important;
      --toolbarbutton-border-radius: 10px !important;
    }
    #navigator-toolbox {
      background-color: #${c.fond} !important;
      color: #${c.texte} !important;
      border-bottom: 1px solid rgba(255, 255, 255, 0.075) !important;
      font-family: "${police}", sans-serif !important;
    }
    #nav-bar, #PersonalToolbar {
      background-color: #${c.bosseBas} !important;
      color: #${c.texte} !important;
    }
    .tabbrowser-tab:not([selected]) .tab-label { color: #${c.doux} !important; }
    .urlbar-background { border-radius: 12px !important; }
  '';

  # Pose la feuille dans chaque profil de Firefox de ce compte, sans jamais rien remplacer.
  poserFirefox = pkgs.writeShellScriptBin "igor-habillage-firefox" ''
    set -u
    racine="$HOME/.mozilla/firefox"
    [ -d "$racine" ] || exit 0
    for profil in "$racine"/*/; do
      profil="''${profil%/}"
      [ -f "$profil/prefs.js" ] || [ -f "$profil/times.json" ] || continue
      if [ -L "$profil" ] || [ -L "$profil/chrome" ]; then continue; fi
      ${pkgs.coreutils}/bin/mkdir -p "$profil/chrome" || continue
      # Une feuille déjà là (la vôtre, ou celle-ci) n'est jamais remplacée.
      if [ ! -e "$profil/chrome/userChrome.css" ] && [ ! -L "$profil/chrome/userChrome.css" ]; then
        ${pkgs.coreutils}/bin/ln -s /etc/igor/habillage/userChrome.css "$profil/chrome/userChrome.css" || true
      fi
    done
    exit 0
  '';
in
{
  options.igor.bureau.habillage = {
    enable = lib.mkEnableOption "l'habillage d'Igor pour le terminal, les fichiers et Firefox (couleurs, polices, feuilles de style locales)";
    fichiers = lib.mkOption {
      internal = true;
      type = lib.types.attrsOf lib.types.path;
      default = { };
      description = "Les feuilles de style de l'habillage (pour le navigateur isolé et les essais).";
    };
  };

  config = lib.mkMerge [
    { igor.bureau.habillage.fichiers = { inherit gtkCss userChrome; }; }

    (lib.mkIf (cfg.enable && hab.enable) {
      fonts.fontconfig.defaultFonts.monospace = lib.mkDefault [ chasseFixe ];
      environment.etc."igor/habillage/gtk.css".source = gtkCss;
      environment.etc."igor/habillage/userChrome.css".source = userChrome;

      # ----- foot : la palette d'Igor, des marges, pas de transparence -----
      programs.foot = lib.mkIf (lib.getName cfg.terminal == "foot") {
        enable = true;
        settings = {
          main = {
            font = "${chasseFixe}:size=11";
            pad = "14x12";
          };
          colors-dark = {
            alpha = "1.0";
            cursor = "${c.fond} ${c.ambre}";
            background = c.fond;
            foreground = c.texte;
            selection-background = c.bosseHaut;
            selection-foreground = c.texte;
            regular0 = c.creux; regular1 = c.rouge; regular2 = c.vert; regular3 = c.ambre;
            regular4 = c.bleu; regular5 = c.mauve; regular6 = c.eau; regular7 = c.doux;
            bright0 = c.muet; bright1 = c.rougeClair; bright2 = c.vertClair; bright3 = c.ambreClair;
            bright4 = c.bleuClair; bright5 = c.mauveClair; bright6 = c.eauClair; bright7 = c.texte;
          };
        };
      };

      # ----- GTK et libadwaita : sombre, accent neutre, les polices d'Igor -----
      programs.dconf.enable = true;
      programs.dconf.profiles.user.databases = [{
        settings."org/gnome/desktop/interface" = {
          color-scheme = "prefer-dark";
          accent-color = "slate";
          font-name = "${police} 11";
          document-font-name = "${police} 11";
          monospace-font-name = "${chasseFixe} 11";
          icon-theme = "Adwaita";
          cursor-theme = "Adwaita";
          cursor-size = lib.gvariant.mkInt32 24;
        };
        # Pas de boutons dans les barres de titre (fermer, agrandir) : les fenêtres se ferment au clavier
        # (Super + Q) et se rangent toutes seules.
        settings."org/gnome/desktop/wm/preferences".button-layout = ":";
      }];
      # Le pointeur : la flèche noire classique, la même partout (Hyprland, GTK, Qt, logiciels X11).
      environment.sessionVariables = { XCURSOR_THEME = "Adwaita"; XCURSOR_SIZE = "24"; };
      # Les pictogrammes des logiciels GTK (dossiers, boutons) et de quoi lire leurs dessins vectoriels : sans eux,
      # Nautilus affiche un carré flou « image manquante » à la place de chaque pictogramme.
      environment.systemPackages = [ pkgs.adwaita-icon-theme pkgs.hicolor-icon-theme ];
      programs.gdk-pixbuf.modulePackages = [ pkgs.librsvg ];
      environment.etc."xdg/gtk-3.0/settings.ini".text = ''
        [Settings]
        gtk-application-prefer-dark-theme=true
        gtk-font-name=${police} 11
        gtk-icon-theme-name=Adwaita
        gtk-cursor-theme-name=Adwaita
        gtk-cursor-theme-size=24
        gtk-decoration-layout=:
      '';
      # GTK 4 ne lit sa feuille que dans le dossier de l'utilisateur : un lien y est posé s'il n'y a rien (jamais
      # à la place d'une feuille à vous).
      systemd.user.tmpfiles.users.${cfg.utilisateur}.rules = [
        "d %h/.config/gtk-4.0 0700 - - -"
        "L %h/.config/gtk-4.0/gtk.css - - - - /etc/igor/habillage/gtk.css"
      ];
    })

    # ----- Firefox : une feuille « userChrome.css », et le réglage qui la fait lire. Rien d'autre. -----
    (lib.mkIf (cfg.enable && hab.enable && cfg.applications.firefox) {
      programs.firefox.preferences."toolkit.legacyUserProfileCustomizations.stylesheets" = true;
      environment.systemPackages = [ poserFirefox ];
      systemd.user.services.igor-habillage-firefox = {
        description = "Pose la feuille de style d'Igor dans les profils de Firefox (sans rien remplacer)";
        unitConfig.ConditionUser = cfg.utilisateur;
        wantedBy = [ "default.target" ];
        serviceConfig = { Type = "oneshot"; ExecStart = "${poserFirefox}/bin/igor-habillage-firefox"; NoNewPrivileges = true; };
      };
      # Au premier lancement de Firefox, son profil vient d'être créé : la feuille y est posée aussitôt (elle se
      # voit au lancement suivant).
      systemd.user.paths.igor-habillage-firefox = {
        unitConfig.ConditionUser = cfg.utilisateur;
        wantedBy = [ "default.target" ];
        pathConfig.PathChanged = "%h/.mozilla/firefox";
      };
    })
  ];
}

# L'habillage : les couleurs et les polices d'Igor pour le terminal (foot), les fichiers (Nautilus, par GTK et
# libadwaita) et Firefox. Les valeurs sont celles de la surcouche (surcouche/Theme.qml).
#
# LA RÈGLE : uniquement des couleurs, des polices et des feuilles de style LOCALES (dans le magasin Nix). Rien n'est
# téléchargé à l'exécution, aucune extension ni aucun thème tiers n'est installé, aucun réglage de sécurité n'est
# touché. L'apparence est celle d'Igor : elle ne copie celle d'aucune marque.
#
# Les noms des variables de Firefox sont ceux de SA version (relevés dans son « omni.ja ») ; Firefox les renomme parfois :
# « nixos/essai-habillage.sh » dit lesquelles n'existent plus. Nautilus n'a pas été vu à l'écran. Si un détail gêne : `igor.bureau.habillage.enable = false;`.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  hab = cfg.habillage;

  # Les jetons de Theme.qml (sans le « # »).
  c = {
    fond = "202020"; bosseHaut = "404040"; bosseBas = "333333"; creux = "171717";
    # Le mat des fenêtres (croquis 223) : barres, pages d'Igor et terminal, une seule surface unie ; ce qui est posé
    # dessus (champ, onglet choisi, menu) est à peine plus clair. Ni contour, ni relief. Le mat est plus clair que le plus
    # clair du fond d'écran, même assombri (fenêtre sans la main) : c'est ce qui détache une fenêtre du fond.
    mat = "272727"; pose = "353535"; menu = "303030";
    surAmbre = "1a1408";
    texte = "ece7de"; doux = "a29c92"; muet = "8a847a";
    rouge = "e5323b"; rougeClair = "ff6b73";
    ambre = "e2a94a"; ambreClair = "f0bd63";
    vert = "7fc79a"; vertClair = "9fcf9a";
    # Trois teintes de plus pour le terminal (bleu, mauve, turquoise), assourdies comme le reste de la palette.
    bleu = "8fa3b8"; bleuClair = "a9bdd1"; mauve = "b89ab0"; mauveClair = "d0b6c9"; eau = "8fbfb8"; eauClair = "a9d4cd";
  };
  police = "Barlow";
  chiffres = "Rubik";
  chasseFixe = "Noto Sans Mono"; # Barlow et Rubik ne sont pas à chasse fixe : un terminal en a besoin

  # ----- GTK 4 / libadwaita (Nautilus) : les couleurs nommées de libadwaita -----
  gtkCss = pkgs.writeText "igor-gtk.css" ''
    /* Igor : les couleurs, et pas de liseré clair autour des fenêtres. Posé par la configuration du portable (igor.bureau.habillage). */
    @define-color window_bg_color #${c.mat};
    @define-color window_fg_color #${c.texte};
    @define-color view_bg_color #${c.mat};
    @define-color view_fg_color #${c.texte};
    @define-color headerbar_bg_color #${c.mat};
    @define-color headerbar_fg_color #${c.texte};
    @define-color headerbar_backdrop_color #${c.mat};
    @define-color sidebar_bg_color #${c.mat};
    @define-color sidebar_fg_color #${c.texte};
    @define-color sidebar_backdrop_color #${c.mat};
    @define-color card_bg_color rgba(255, 255, 255, 0.055);
    @define-color card_fg_color #${c.texte};
    /* les menus : pleins, à peine plus clairs que la fenêtre */
    @define-color popover_bg_color #${c.menu};
    @define-color popover_fg_color #${c.texte};
    @define-color dialog_bg_color #${c.menu};
    @define-color dialog_fg_color #${c.texte};
    @define-color accent_bg_color #${c.ambre};
    @define-color accent_fg_color #${c.surAmbre};
    @define-color accent_color #${c.ambreClair};
    @define-color destructive_bg_color #${c.rouge};
    @define-color destructive_color #${c.rougeClair};
    @define-color warning_color #${c.ambre};
    @define-color success_color #${c.vert};
    /* le liseré clair que libadwaita dessine autour d'une fenêtre sombre */
    window.csd, window.solid-csd { outline: none; }
  '';

  # ----- Firefox -----
  # Les couleurs de Firefox 162 sont des variables (« design tokens ») : on ne change qu'elles. Son accent est violet en
  # sombre ; le voici ambre, avec un texte sombre dessus. Les mêmes valeurs servent à la barre (userChrome.css) et aux
  # pages de Firefox lui-même (userContent.css).
  jetonsFirefox = ''
      /* l'accent : boutons principaux, liens, cases, anneau de saisie */
      --color-accent-primary: #${c.ambre} !important;
      --color-accent-primary-hover: #${c.ambreClair} !important;
      --color-accent-primary-active: #${c.ambreClair} !important;
      --color-accent-primary-selected: #${c.ambre} !important;
      --color-accent-attention: #${c.ambre} !important;
      --button-text-color-primary: #${c.surAmbre} !important;
      --button-background-color-primary-disabled: #${c.muet} !important;
      --text-color-accent-primary-selected: #${c.surAmbre} !important;
      --table-header-text-color: #${c.surAmbre} !important;
      --icon-color-accent-primary-desaturated: #${c.doux} !important;
      --link-color: #${c.ambreClair} !important;
      --link-color-hover: #${c.ambre} !important;
      --link-color-active: #${c.ambre} !important;
      --focus-outline-color: #${c.ambre} !important;
      /* les surfaces : mates, sans contour */
      --background-color-canvas: #${c.mat} !important;
      --background-color-box: #${c.menu} !important;
      --background-color-box-info: #${c.pose} !important;
      --background-color-information: #${c.pose} !important;
      --background-color-list-item-hover: rgba(236, 231, 222, 0.08) !important;
      --text-color: #${c.texte} !important;
      --button-text-color: #${c.texte} !important;
      --button-background-color: rgba(236, 231, 222, 0.08) !important;
      --button-background-color-hover: rgba(236, 231, 222, 0.14) !important;
      --button-background-color-active: rgba(236, 231, 222, 0.2) !important;
      --button-background-color-ghost: transparent !important;
      --button-border-color: transparent !important;
      --border-color: #${c.bosseHaut} !important;
      --border-color-deemphasized: #${c.bosseHaut} !important;
      --border-color-interactive: #${c.muet} !important;   /* les cases à cocher : leur bord doit se voir */
      --input-border-color: transparent !important;
      --input-background-color: #${c.pose} !important;
      --popup-border-color: transparent !important;
      --card-border-color: transparent !important;
      --info-bar-border-color: transparent !important;
  '';

  userChrome = pkgs.writeText "igor-userChrome.css" ''
    /* Igor : couleurs et police de la barre de Firefox. Feuille locale, posée par la configuration du portable. */
    :root {
    ${jetonsFirefox}
      /* la fenêtre, les onglets et la barre : une seule surface */
      --lwt-accent-color: #${c.mat} !important;
      --toolbox-background-color: #${c.mat} !important;
      --toolbox-background-color-inactive: #${c.mat} !important;
      --toolbox-background-gradient: image(transparent) !important;
      --toolbox-text-color: #${c.doux} !important;
      --toolbox-text-color-inactive: #${c.doux} !important;
      --toolbar-background-color: #${c.mat} !important;
      --toolbar-text-color: #${c.texte} !important;
      --toolbar-field-background-color: #${c.pose} !important;
      --toolbar-field-background-color-focus: #${c.pose} !important;
      --toolbar-field-text-color: #${c.texte} !important;
      --toolbar-field-text-color-focus: #${c.texte} !important;
      --toolbar-field-border-color: transparent !important;
      --toolbar-field-border-color-focus: transparent !important;
      --toolbarbutton-icon-fill: #${c.texte} !important;
      --toolbarbutton-icon-fill-attention: #${c.ambre} !important;
      --toolbarbutton-icon-fill-attention-text: #${c.surAmbre} !important;
      --toolbarbutton-background-color-hover: rgba(236, 231, 222, 0.08) !important;
      --toolbarbutton-background-color-active: rgba(236, 231, 222, 0.14) !important;
      --chrome-content-separator-color: transparent !important;
      --tabs-navbar-separator-color: transparent !important;
      /* l'onglet choisi : un peu plus clair, sans le liseré violet et orange */
      --tab-background-color-hover: rgba(236, 231, 222, 0.06) !important;
      --tab-background-color-selected: #${c.pose} !important;
      --tab-text-color-selected: #${c.texte} !important;
      --tab-border-color-selected: transparent !important;
      --tab-border-color-selected-leading: transparent !important;
      --tab-border-color-selected-trailing: transparent !important;
      --tab-icon-fill-loading: #${c.ambre} !important;
      --tab-box-shadow-selected: none !important;
      /* les menus et les panneaux */
      --panel-background-color: #${c.menu} !important;
      --panel-text-color: #${c.texte} !important;
      --panel-separator-color: rgba(236, 231, 222, 0.08) !important;
      --sidebar-background-color: #${c.mat} !important;
      --sidebar-text-color: #${c.texte} !important;
      --sidebar-border-color: transparent !important;
      --urlbarview-background-color-hover: rgba(236, 231, 222, 0.06) !important;
      --urlbarview-background-color-selected: rgba(236, 231, 222, 0.1) !important;
      --urlbarview-text-color-selected: #${c.texte} !important;
      --urlbarview-text-color-action: #${c.ambreClair} !important;
      --urlbarview-text-color-secondary: #${c.doux} !important;
      --urlbarview-separator-color: transparent !important;
    }
    #navigator-toolbox {
      border-bottom: none !important;
      font-family: "${police}", sans-serif !important;
    }
  '';

  # Les pages de Firefox (réglages, modules, nouvel onglet, erreurs…), nommées une à une : aucune page d'un site n'est
  # touchée (ni « about:blank » ni « about:srcdoc », que les sites emploient).
  pagesFirefox = [ "home" "newtab" "welcome" "privatebrowsing" "preferences" "settings" "addons" "config" "policies" "support" "logins"
                   "profiles" "processes" "performance" "protections" "downloads" "neterror" "certerror" "httpsonlyerror"
                   "blocked" "tabcrashed" "sessionrestore" "welcomeback" "reader" ];
  userContent = pkgs.writeText "igor-userContent.css" ''
    /* Igor : couleurs des pages de Firefox lui-même (about:…), jamais celles d'un site. Feuille locale. */
    @-moz-document ${lib.concatMapStringsSep ", " (p: ''url-prefix("about:${p}")'') pagesFirefox} {
      :root {
      ${jetonsFirefox}
      }
    }
  '';

  # Pose les deux feuilles dans chaque profil de Firefox de ce compte, sans jamais rien remplacer.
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
      for feuille in userChrome.css userContent.css; do
        if [ ! -e "$profil/chrome/$feuille" ] && [ ! -L "$profil/chrome/$feuille" ]; then
          ${pkgs.coreutils}/bin/ln -s "/etc/igor/habillage/$feuille" "$profil/chrome/$feuille" || true
        fi
      done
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
    { igor.bureau.habillage.fichiers = { inherit gtkCss userChrome userContent; }; }

    (lib.mkIf (cfg.enable && hab.enable) {
      fonts.fontconfig.defaultFonts.monospace = lib.mkDefault [ chasseFixe ];
      environment.etc."igor/habillage/gtk.css".source = gtkCss;
      environment.etc."igor/habillage/userChrome.css".source = userChrome;
      environment.etc."igor/habillage/userContent.css".source = userContent;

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
            cursor = "${c.mat} ${c.ambre}";
            background = c.mat;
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

      # ----- GTK et libadwaita : sombre, accent ambre, les polices d'Igor -----
      programs.dconf.enable = true;
      programs.dconf.profiles.user.databases = [{
        settings."org/gnome/desktop/interface" = {
          color-scheme = "prefer-dark";
          accent-color = "yellow"; # le plus proche de l'ambre d'Igor (la feuille ci-dessus donne le vrai)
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

    # ----- Firefox : ses deux feuilles, et le réglage qui les fait lire. Rien d'autre. -----
    (lib.mkIf (cfg.enable && hab.enable && cfg.applications.firefox) {
      programs.firefox.preferences."toolkit.legacyUserProfileCustomizations.stylesheets" = true;
      environment.systemPackages = [ poserFirefox ];
      systemd.user.services.igor-habillage-firefox = {
        description = "Pose les feuilles de style d'Igor dans les profils de Firefox (sans rien remplacer)";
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

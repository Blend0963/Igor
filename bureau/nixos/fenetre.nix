# La fenêtre « Maison » d'Igor : la commande « igor-fenetre », son moteur web, sa cloison.
#
# CE QUE C'EST : une fenêtre ordinaire (Super + M) qui montre la maquette de la maison, la même que celle du mur, et
# permet d'allumer, d'éteindre, de régler. Le code est dans bureau/fenetre/ : un petit hôte (Python, Qt WebEngine) et
# une page EMBARQUÉE, copiée ici dans le magasin Nix. Elle ne parle qu'au service d'Igor de la session, par sa prise.
#
# CE QUI L'ENFERME (bureau/fenetre/igor-fenetre.sh, le gabarit rempli ci-dessous) : bubblewrap. Dedans, ni réseau
# (pas même la boucle locale), ni dossier personnel, ni clés, ni bus de session ; le magasin en lecture seule, la
# prise du service, l'affichage Wayland, la carte graphique. Le bac à sable de Chromium reste actif à l'intérieur,
# et l'hôte refuse de démarrer si on tente de le couper.
#
# LA FENÊTRE « IGOR » (Super + G, `igor.bureau.pages.enable`) : la même commande, le même moteur, lancée par
# « igor-fenetre pages ». Ses pages (Fils, Mémoire, Agenda, Notes, Rappels, Bourse, Actualités, Retrouver mon
# téléphone, Coûts, Réglages en lecture) sont embarquées de la même façon (bureau/fenetre/page/pages/). Elle a sa
# propre cloison : du service, elle ne voit que la prise des pages, jamais celle de la fenêtre Maison ni l'entière.
#
# LA FENÊTRE « EXPLORER » (Super + X, `igor.bureau.explorer.enable`) : la même commande, « igor-fenetre explorer », la carte
# de Mapbox. SEULE fenêtre qui joint le dehors, et deux adresses seulement (api.mapbox.com, events.mapbox.com) : sa
# cloison n'a pas de réseau non plus ; elle reçoit la PORTE du service d'Igor (bureau/igor_bureau/porte.py), qui ne mène
# que là, écran ouvert. Le programme de la carte (mapbox-gl) est pris ici, haché, et embarqué ; il n'est pas dans le dépôt.
# Mapbox voit les zones regardées et l'adresse Internet du PC, comme avec le téléphone.
#
# LA FENÊTRE « HOMELAB » (Super + Maj + Entrée sur son terminal, la colonne, ou le lanceur) : la même commande,
# « igor-fenetre homelab ». Du service, elle ne voit que SA prise ; et, seule, celle du service des terminaux
# (nixos/poste.nix). Son terminal est un vrai composant de Qt (QTermWidget, fenetre/terminal/), posé sur la page : la
# page n'en voit ni n'en écrit un octet. Elle n'a pas de réseau : c'est igor-poste, dehors, qui lance ssh.
#
# LA QUESTION DU SERVICE (« igor-question ») : supprimer un fil et tout effacer la mémoire ne se confirment PAS dans
# la fenêtre « Igor ». C'est le service d'Igor qui pose la question, en lançant lui-même ce petit programme (une
# boîte de dialogue Qt, sans moteur web), HORS de la cloison de la fenêtre : ni la page ni son hôte ne peuvent y
# répondre. Le service le trouve par IGOR_QUESTION (nixos/service.nix). Sans la fenêtre « Igor », il n'est pas posé.
#
# LE POIDS : Qt WebEngine pèse environ 0,9 Go sur le disque. `igor.bureau.maison.enable = false` l'évite : la
# surcouche garde alors ses pastilles et son volet, sans la fenêtre.
#
# ESSAYÉ (bureau/fenetre/banc/banc.sh, compositeur sans écran, compte sans droits) : la fenêtre dans cette même
# cloison, le bac à sable de Chromium actif, une page hostile qui ne sort pas, une seule fenêtre, l'écran verrouillé.
# De même pour la fenêtre « Igor » (bureau/fenetre/banc/banc-pages.sh).
# La question du service : partie 7 de banc-pages.sh (le vrai service, la vraie boîte de dialogue, un clic du compositeur).
# NON ESSAYÉ ICI : la construction de ce paquet par Nix (seulement son évaluation), la carte graphique d'un vrai
# portable à travers la cloison (les trois lignes « dri » et « /sys » du gabarit), Hyprland lui-même, et la question
# lancée depuis l'unité systemd durcie du service (son enfermement s'applique aussi au programme qu'il lance).
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;

  # Le code de l'hôte, et la page : deux dossiers du dépôt copiés tels quels (ni les essais, ni le banc).
  code = builtins.path {
    path = ../fenetre;
    name = "igor-fenetre-code";
    filter = chemin: type:
      let relatif = lib.removePrefix (toString ../fenetre + "/") (toString chemin); in
      relatif == "igor_fenetre" || (lib.hasPrefix "igor_fenetre/" relatif && (lib.hasSuffix ".py" relatif));
  };
  page = builtins.path { path = ../fenetre/page; name = "igor-fenetre-page"; };

  # Le programme de la carte, publié par Mapbox (sa licence demande un compte Mapbox) : deux fichiers, version et empreinte figées.
  mapbox = pkgs.runCommand "igor-mapbox-gl-3.36.0" {
    src = pkgs.fetchurl {
      url = "https://registry.npmjs.org/mapbox-gl/-/mapbox-gl-3.36.0.tgz";
      hash = "sha512-hW22K2W+rMsxf2Xbs0RjgpDSC5mmQ2QRQGOVIsEff37wL9g7W0X3aIIPeVAWV/QEbOm/haxTv0mJW+SMDMa+Pw==";
    };
  } ''
    mkdir "$out"
    tar -xzf "$src" -C "$out" --strip-components=2 package/dist/mapbox-gl.js package/dist/mapbox-gl.css
  '';

  python = pkgs.python3.withPackages (p: [ p.pyside6 ]);
  # Le composant du terminal, compilé avec la même Qt que PySide6.
  terminal = pkgs.callPackage ../fenetre/terminal/paquet.nix { };
  # Les polices de la page : Barlow et Rubik, JetBrains Mono (le terminal), plus Noto pour les signes qu'elles n'ont pas. Rien d'autre n'est lu.
  polices = pkgs.makeFontsConf { fontDirectories = [ pkgs.barlow pkgs.rubik pkgs.jetbrains-mono pkgs.noto-fonts ]; };

  gabarit = builtins.readFile ../fenetre/igor-fenetre.sh;
  commande = pkgs.writeTextFile {
    name = "igor-fenetre";
    executable = true;
    destination = "/bin/igor-fenetre";
    text = builtins.replaceStrings
      [ "#!/bin/sh" "@chemin@" "@bwrap@" "@python@" "@paquet@" "@page@" "@polices@" "@mapbox@" "@terminal@" " @plus@" ]
      [ "#!${pkgs.runtimeShell}" "${pkgs.coreutils}/bin" (lib.getExe pkgs.bubblewrap) "${python}/bin/python3" "${code}" "${page}" "${polices}" (if cfg.explorer.enable then "${mapbox}" else "") (if config.igor.poste.enable then "${terminal}" else "") "" ]
      gabarit;
    checkPhase = ''
      ${pkgs.stdenv.shellDryRun} "$target"
      if grep -q '@[a-z]*@' "$target"; then echo "igor-fenetre : un mot du gabarit n'a pas été rempli" >&2; exit 1; fi
      if grep -q -- 'no-sandbox\|DISABLE_SANDBOX' "$target"; then echo "igor-fenetre : le bac à sable ne se coupe pas" >&2; exit 1; fi
    '';
    meta.mainProgram = "igor-fenetre";
  };

  # La question native du service. Pas de cloison ici : c'est le service (déjà enfermé par son unité) qui la lance,
  # avec un environnement réduit à l'affichage. Elle ne reçoit qu'un mot (fil ou memoire) et une ligne sur son entrée.
  question = pkgs.writeShellScript "igor-question" ''
    export PYTHONPATH=${code} PYTHONDONTWRITEBYTECODE=1 FONTCONFIG_FILE=${polices} QT_QPA_PLATFORM=wayland
    exec ${python}/bin/python3 -P -m igor_fenetre.question "$@"
  '';
in
{
  options.igor.bureau.maison = {
    enable = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        La fenêtre « Maison » (Super + M) : la maquette de la maison sur le PC. Elle ajoute un moteur web embarqué
        (Qt WebEngine, environ 0,9 Go sur le disque), enfermé sans réseau ni dossier personnel. `false` : pas de
        fenêtre, pas de moteur web ; les pastilles et le volet de la surcouche restent.
      '';
    };
    permissions = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Les permissions de Hyprland pour la fenêtre « Maison » : son programme ne peut ni capturer l'écran ni lire la
        position du pointeur. Tout le reste garde le comportement d'avant (captures par Impr, partage d'écran,
        verrouillage). `false` : Hyprland ne tient aucune permission, comme avant la 0.112.0. Non essayé sur un vrai
        Hyprland (seulement accepté par « Hyprland --verify-config ») : si une capture d'écran se met à demander
        une confirmation ou rend une image noire, mettez `false` et signalez-le.
      '';
    };
    binaires = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      readOnly = true;
      internal = true;
      description = "Les programmes de la fenêtre tels que Hyprland les voit (expressions régulières sur leur chemin réel).";
    };
    commande = lib.mkOption {
      type = lib.types.nullOr lib.types.package;
      readOnly = true;
      internal = true;
      description = "La commande « igor-fenetre » (ou rien si la fenêtre est éteinte) : pour Hyprland et la surcouche.";
    };
  };

  options.igor.bureau.pages.enable = lib.mkOption {
    type = lib.types.bool;
    default = true;
    description = ''
      La fenêtre « Igor » (Super + G) : les pages d'Igor sans navigateur (fils, mémoire, agenda, notes, rappels,
      bourse, actualités, téléphone, coûts, réglages en lecture). Elle se sert du moteur web de la fenêtre « Maison »
      et n'existe donc que si `igor.bureau.maison.enable` est vrai. `false` : pas de raccourci, pas de fenêtre.
    '';
  };

  options.igor.bureau.explorer.enable = lib.mkOption {
    type = lib.types.bool;
    default = true;
    description = ''
      La fenêtre « Explorer » (Super + X) : la carte de Mapbox en relief, la recherche, les lieux, le trajet, l'envoi au
      téléphone. C'est la seule fenêtre d'Igor qui joint le dehors : deux adresses de Mapbox, par le service d'Igor, et
      rien d'autre. Mapbox voit les zones regardées. Elle se sert du moteur web de la fenêtre « Maison ». `false` : pas de
      raccourci, et la commande refuse de l'ouvrir.
    '';
  };

  options.igor.bureau.pages.question = lib.mkOption {
    type = lib.types.nullOr lib.types.path;
    readOnly = true;
    internal = true;
    description = "Le programme de la question native du service (ou rien sans la fenêtre « Igor ») : pour l'unité du service.";
  };

  config = {
    igor.bureau.maison.commande = if cfg.enable && cfg.maison.enable then commande else null;
    igor.bureau.pages.question = if cfg.enable && cfg.maison.enable && cfg.pages.enable then question else null;
    # L'interprète réel (celui que lance l'enveloppe « withPackages » : c'est lui que Hyprland voit) et le moteur web.
    igor.bureau.maison.binaires = [ (lib.escapeRegex pkgs.python3.interpreter) ".*/libexec/QtWebEngineProcess" ];
    environment.systemPackages = lib.mkIf (cfg.enable && cfg.maison.enable) ([ commande ]
      # « igor-explorer » : la même commande fixe, en un mot ; la surcouche y voit qu'Explorer est installé.
      ++ lib.optional cfg.explorer.enable (pkgs.writeShellScriptBin "igor-explorer" "exec ${commande}/bin/igor-fenetre explorer"));
  };
}

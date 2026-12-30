# Le verrouillage et la veille : hyprlock et hypridle, ceux du système.
# Igor n'y ajoute qu'une apparence et une ligne de texte lue dans un fichier. Si ce fichier manque, si le
# service d'Igor est arrêté ou si la commande échoue, l'écran se verrouille et se déverrouille pareil.
{ config, lib, pkgs, ... }:

let
  cfg = config.igor.bureau;
  empreinte = config.igor.portable.empreinte;
  hyprlock = lib.getExe config.programs.hyprlock.package;
  hypridle = lib.getExe config.services.hypridle.package;
  hyprctl = "${config.programs.hyprland.package}/bin/hyprctl";
  systemctl = "${config.systemd.package}/bin/systemctl";
  loginctl = "${config.systemd.package}/bin/loginctl";
  musique = "${cfg.outils.verrouMusique}/bin/igor-musique-verrou";
  touche = "${cfg.outils.toucheMusique}/bin/igor-musique-touche verrou";
  ligne = "${cfg.outils.ligneVerrou}/bin/igor-ligne-verrou";

  # Le fond d'écran d'Igor, celui que la surcouche pose sur le bureau : la même image pour tous, rien de vous. Elle est
  # copiée dans le magasin Nix ; si elle manque du dossier, ou si hyprlock ne peut pas la lire, une couleur unie.
  relief = ../surcouche/fond/relief.jpg;
  leRelief = builtins.path { path = relief; name = "igor-relief.jpg"; };
  avecFond = builtins.pathExists relief;
  # La première image de l'écran verrouillé est la bonne : « verrouiller » dit à hyprlock, par trois variables, ce que la musique
  # montre à cet instant. Relire ensuite ne sert qu'aux changements (auparavant tout naissait vide, et attendait la relecture).
  fond = lib.optionalString avecFond "path = $IGOR_VERROU_FOND";
  # Avec la musique : la pochette, floue et assombrie, puis de nouveau ce fond-ci (nixos/musique/igor-musique-verrou.sh).
  fondMusique = lib.optionalString avecFond ''
    reload_time = 2
      reload_cmd = ${musique} fond ${leRelief}
      crossfade_time = 1.0'';

  # --- hyprlock : l'heure, la date, le champ du mot de passe (croquis 227) ---
  # hyprlock compte en pixels de l'écran, sans tenir compte de son échelle : à 200 %, tout serait deux fois trop petit. Il y a
  # donc un fichier par échelle ; `verrouiller` choisit celui de l'écran actif, et garde celui à 100 % au moindre doute.
  # Les pièces en relief (croquis 227) sont des images, ombres comprises : 28 points de marge tout autour.
  echelles = [ 100 125 150 175 200 250 300 ];
  nomConf = e: if e == 100 then "igor/hyprlock.conf" else "igor/hyprlock-${toString e}.conf";
  pieces = ../surcouche/fond/verrou;
  lesPieces = builtins.path { path = pieces; name = "igor-verrou"; filter = chemin: _: !lib.hasSuffix ".cjs" chemin; };
  hyprlockConf = echelle: let
    n = v: toString (builtins.floor (v * echelle / 100.0 + 0.5));
    piece = { nom, cote, x, y, h ? "center", v ? "center", clic ? null }: lib.optionalString (builtins.pathExists pieces) ''
      image {
        monitor =
        path = ${lesPieces}/${nom}.png
        size = ${n (cote + 56)}
        rounding = 0
        border_size = 0
        position = ${n x}, ${n y}
        halign = ${h}
        valign = ${v}
        ${lib.optionalString (clic != null) "onclick = ${clic}"}
      }
    '';
    # --- la musique (croquis 239) : le titre, la pochette, trois commandes, tant qu'il y en a ---
    # hyprlock ne parle ni au service ni au réseau : il relit toutes les 2 secondes ce que « igor-musique-verrou » lui montre,
    # et un bouton n'est que la touche multimédia correspondante. Sans musique : images transparentes, textes vides, boutons
    # sans effet. Rien de tout cela ne touche au mot de passe, ni à l'empreinte.
    bas = -226;
    image = { quoi, depart, cote, x, y, rond ? 0, plan }: ''
      image {
        monitor =
        path = ${depart}
        reload_time = 2
        reload_cmd = ${musique} ${quoi}
        size = ${n cote}
        rounding = ${n rond}
        border_size = 0
        position = ${n x}, ${n y}
        halign = center
        valign = center
        zindex = ${toString plan}
      }
    '';
    texte = { quoi, couleur, taille, y }: ''
      label {
        monitor =
        text = cmd[update:2000] ${musique} ${quoi}
        color = ${couleur}
        font_size = ${n taille}
        font_family = Barlow
        position = ${n 74}, ${n y}
        halign = center
        valign = center
        zindex = 3
      }
    '';
    bouton = { geste, cote, x }: ''
      shape {
        monitor =
        size = ${n cote}, ${n cote}
        rounding = -1
        color = rgba(00000000)
        border_size = 0
        position = ${n x}, ${n (bas - 36)}
        halign = center
        valign = center
        zindex = 4
        onclick = ${touche} ${geste}
      }
    '';
    laMusique = lib.optionalString (builtins.pathExists (pieces + "/vide.png")) (
      image { quoi = "carte"; depart = "$IGOR_VERROU_CARTE"; cote = 220; x = 0; y = bas; plan = 1; }
      + image { quoi = "pochette"; depart = "$IGOR_VERROU_POCHETTE"; cote = 120; x = -198; y = bas; rond = 22; plan = 2; }
      + texte { quoi = "titre"; couleur = "$clair"; taille = 16.5; y = bas + 48; }
      + texte { quoi = "artiste"; couleur = "$terne"; taille = 11.25; y = bas + 20; }
      + bouton { geste = "precedent"; cote = 42; x = 3; }
      + bouton { geste = "basculer"; cote = 56; x = 74; }
      + bouton { geste = "suivant"; cote = 42; x = 145; }
    );
  in ''
    # Fabriqué par le module NixOS d'Igor.
    $clair = rgb(ece7de)
    $terne = rgb(b5afa5)

    general {
      hide_cursor = false
      ignore_empty_input = true
    }

    ${lib.optionalString empreinte ''
      # L'empreinte est lue par hyprlock lui-même (par fprintd), en même temps que le mot de passe au clavier.
      # hyprlock a ses propres rappels d'empreinte codés en anglais et non traduisibles (« Please retry fingerprint
      # scan », « Fingerprint did not match »…). Ils ne s'affichent QUE si un libellé réclame ces jetons (FPRINTPROMPT, FAIL) :
      # Igor n'en met aucun. Tout le texte vu reste donc français et maîtrisé : le champ (placeholder_text), le rond
      # d'empreinte dessous, et l'échec par fail_text. Ces deux lignes ne servent que de repli, jamais montré ici.
      auth {
        fingerprint {
          enabled = true
          ready_message = Empreinte ou mot de passe
          present_message = Lecture de l'empreinte…
        }
      }
    ''}
    background {
      monitor =
      color = rgb(121212)
      ${fond}
      ${fondMusique}
    }

    # L'heure
    label {
      monitor =
      text = $TIME
      color = $clair
      font_size = ${n 99}
      font_family = Barlow
      position = 0, ${n 194}
      halign = center
      valign = center
    }

    # La date
    label {
      monitor =
      text = cmd[update:60000] ${pkgs.coreutils}/bin/date +"%A %-d %B" | ${pkgs.gnused}/bin/sed 's/./\U&/'
      color = rgb(d8d2c7)
      font_size = ${n 15.75}
      font_family = Barlow
      position = 0, ${n 106}
      halign = center
      valign = center
    }

    ${piece { nom = "champ"; cote = 56; x = -35; y = -9; }}
    ${piece { nom = "ouvrir"; cote = 56; x = 177; y = -9; clic = "${pkgs.wtype}/bin/wtype -k Return"; }}
    ${lib.optionalString empreinte (piece { nom = "empreinte"; cote = 64; x = 0; y = -103; })}
    # La veille, et rien d'autre : elle ne fait rien perdre. Redémarrer ou éteindre demande une session ouverte (hyprlock ne sait pas confirmer).
    ${piece { nom = "veille"; cote = 44; x = -30; y = 6; h = "right"; v = "bottom"; clic = "${systemctl} suspend"; }}

    # Le mot de passe, posé dans le champ en creux
    input-field {
      monitor =
      size = ${n 338}, ${n 54}
      rounding = -1
      # Au repos, le bord ne se voit pas. Il ne sert qu'à répondre (ambre : on vérifie ; rouge : ce n'est pas ça).
      outline_thickness = ${n 2}
      outer_color = rgba(00000000)
      inner_color = ${if builtins.pathExists pieces then "rgba(00000000)" else "rgb(272727)"}
      font_color = $clair
      check_color = rgb(e2a94a)
      fail_color = rgb(e5323b)
      fade_on_empty = false
      dots_size = 0.2
      dots_spacing = 0.5
      font_family = Barlow
      # Au repos, le champ guide (gris discret) ; pendant la vérification, un mot calme ; à l'échec — mauvaise
      # empreinte comme mauvais mot de passe, c'est le même champ —, une phrase sobre en rouge clair. Rien d'anglais.
      placeholder_text = <span foreground="##b5afa5">${if empreinte then "Empreinte ou mot de passe" else "Mot de passe"}</span>
      check_text = <span foreground="##b5afa5">Vérification…</span>
      fail_text = <span foreground="##ff6b73">Non reconnu</span>
      position = ${n (-35)}, ${n (-9)}
      halign = center
      valign = center
    }

    ${laMusique}
    # La ligne d'Igor : le champ « ligne » de $XDG_RUNTIME_DIR/igor/etat.json. Vide si tout va bien, ou si le fichier manque.
    label {
      monitor =
      text = cmd[update:10000] ${ligne}
      color = $terne
      font_size = ${n 11}
      font_family = Barlow
      position = 0, ${n 24}
      halign = center
      valign = bottom
    }
  '';

  # Verrouiller, une seule fois : hyprlock n'est pas relancé s'il tourne déjà POUR CE COMPTE. Un programme du même
  # nom lancé par un autre compte ne compte pas (il empêcherait sinon tout verrouillage). Un programme de votre
  # propre session nommé « hyprlock » le peut encore : il n'y a pas de parade simple, et il peut déjà bien plus.
  # « Rester actif » (la tasse de la barre) s'éteint au passage, à part et sans jamais retarder ni empêcher le verrouillage.
  verrouiller = pkgs.writeShellScript "igor-verrouiller" ''
    ${pkgs.coreutils}/bin/timeout 5 ${cfg.outils.surcouche}/bin/igor-surcouche finEveil > /dev/null 2>&1 &
    ${pkgs.procps}/bin/pgrep -u "$(${pkgs.coreutils}/bin/id -u)" -x '\.?hyprlock(-wrap.*)?' > /dev/null && exit 0
    # Une demande d'autorisation restée ouverte est annulée : le doigt posé pour déverrouiller ne doit pas la valider.
    # L'agent de secours aussi (« try-restart » ne lance jamais une unité arrêtée).
    ${pkgs.coreutils}/bin/timeout 5 systemctl --user --no-block try-restart ${lib.concatStringsSep " " (lib.unique [ cfg.agent "hyprpolkitagent.service" ])} > /dev/null 2>&1 &
    conf=/etc/igor/hyprlock.conf
    echelle="$(${pkgs.coreutils}/bin/timeout 1 ${hyprctl} monitors -j 2> /dev/null | ${pkgs.jq}/bin/jq -r '([.[] | select(.focused)] + .)[0].scale * 100 | round' 2> /dev/null)" || echelle=100
    case "$echelle" in ""|*[!0-9]*|?????*) echelle=100 ;; esac
    for e in ${toString (lib.tail echelles)}; do
      if [ "$echelle" -ge "$e" ] && [ -r "/etc/igor/hyprlock-$e.conf" ]; then conf="/etc/igor/hyprlock-$e.conf"; fi
    done
    # Ce que la musique montre à cet instant, pour la première image : deux secondes au plus (une seule si la pochette se
    # prépare encore), et au moindre doute l'écran de toujours.
    export IGOR_VERROU_FOND=${if avecFond then "${leRelief}" else "${lesPieces}/vide.png"} IGOR_VERROU_CARTE=${lesPieces}/vide.png IGOR_VERROU_POCHETTE=${lesPieces}/vide.png
    { read -r carte; read -r pochette; read -r fond; } <<< "$(${pkgs.coreutils}/bin/timeout -k 0.2 1.8 ${musique} depart "$IGOR_VERROU_FOND" 2> /dev/null)" || true
    if [ -r "$carte" ] && [ -r "$pochette" ] && [ -r "$fond" ]; then
      IGOR_VERROU_CARTE="$carte" IGOR_VERROU_POCHETTE="$pochette" IGOR_VERROU_FOND="$fond"
    fi
    exec ${hyprlock} --config "$conf"
  '';

  # --- hypridle : verrouiller avant la veille, verrouiller sans activité, éteindre l'écran ---
  hypridleConf = ''
    # Fabriqué par le module NixOS d'Igor.
    general {
      # « loginctl lock-session » (Super + L, le service d'Igor, la veille) arrive ici : une seule serrure.
      lock_cmd = ${verrouiller}
      # Le capot qui se ferme, la veille : l'écran est verrouillé avant que la machine ne s'endorme.
      # « inhibit_sleep = 3 » : hypridle retient la mise en veille jusqu'à ce que Hyprland annonce l'écran
      # verrouillé (lu dans le code de hypridle 0.1.8, la version empaquetée). C'est une retenue, pas un blocage :
      # logind attend au plus « InhibitDelayMaxSec » (10 secondes ici), puis endort la machine quoi qu'il arrive.
      inhibit_sleep = 3
      before_sleep_cmd = ${loginctl} lock-session
      after_sleep_cmd = ${hyprctl} dispatch 'hl.dsp.dpms({action = "on"})'
    }

    listener {
      timeout = ${toString cfg.veille.verrouillage}
      on-timeout = ${loginctl} lock-session
    }

    listener {
      timeout = ${toString (cfg.veille.verrouillage + 30)}
      on-timeout = ${hyprctl} dispatch 'hl.dsp.dpms({action = "off"})'
      on-resume = ${hyprctl} dispatch 'hl.dsp.dpms({action = "on"})'
    }
    ${lib.optionalString (cfg.veille.suspension != null) ''

      listener {
        timeout = ${toString cfg.veille.suspension}
        on-timeout = ${systemctl} suspend
      }
    ''}
  '';
in
{
  config = lib.mkIf cfg.enable {
    # Allume hyprlock, sa porte PAM, et hypridle (qui démarre avec la session graphique).
    programs.hyprlock.enable = true;
    services.hypridle.enable = true;

    # Le temps laissé à l'écran de verrouillage pour apparaître avant la veille (5 secondes par défaut).
    services.logind.settings.Login.InhibitDelayMaxSec = lib.mkDefault 10;

    environment.etc = lib.listToAttrs (map (e: lib.nameValuePair (nomConf e) { text = hyprlockConf e; }) echelles)
      // { "igor/hypridle.conf".text = hypridleConf; };

    # À chaque morceau, sa pochette est refaite d'avance pour l'écran verrouillé : une à deux secondes de calcul, hors du service
    # d'Igor et sans réseau. Si cette unité manque, « verrouiller » et hyprlock la demandent eux-mêmes, un peu plus tard.
    systemd.user.paths.igor-verrou-pochette = {
      description = "Igor sur le PC : un autre morceau";
      unitConfig.ConditionUser = cfg.utilisateur;
      wantedBy = [ "default.target" ];
      pathConfig.PathChanged = "%t/igor/musique/titre";
    };
    systemd.user.services.igor-verrou-pochette = {
      description = "Igor sur le PC : la pochette de l'écran verrouillé";
      unitConfig = { ConditionUser = cfg.utilisateur; StartLimitIntervalSec = 0; };
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${musique} preparer";
        TimeoutStartSec = 15;
        NoNewPrivileges = true;
        UMask = "0077";
        LimitCORE = 0;
        Nice = 10;
        MemoryMax = "256M";
        RestrictAddressFamilies = "none";
        SystemCallArchitectures = "native";
        SystemCallFilter = [ "@system-service" "~@privileged" ];
      };
    };

    # hypridle lit la configuration du module plutôt qu'un fichier du dossier personnel.
    systemd.user.services.hypridle.serviceConfig.ExecStart = [
      "" # efface la commande d'origine de l'unité
      "${hypridle} --config /etc/igor/hypridle.conf"
    ];

    assertions = [
      {
        assertion = cfg.veille.suspension == null || cfg.veille.suspension > cfg.veille.verrouillage;
        message = "igor.bureau.veille.suspension doit être plus grand que igor.bureau.veille.verrouillage.";
      }
    ];
  };
}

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
  ligne = "${cfg.outils.ligneVerrou}/bin/igor-ligne-verrou";

  # Le fond d'écran d'Igor, celui que la surcouche pose sur le bureau : la même image pour tous, rien de vous. Elle est
  # copiée dans le magasin Nix ; si elle manque du dossier, ou si hyprlock ne peut pas la lire, une couleur unie.
  relief = ../surcouche/fond/relief.jpg;
  fond = lib.optionalString (builtins.pathExists relief)
    "path = ${builtins.path { path = relief; name = "igor-relief.jpg"; }}";

  # --- hyprlock : l'heure, la date, le champ du mot de passe, la ligne d'Igor ---
  hyprlockConf = ''
    # Fabriqué par le module NixOS d'Igor.
    $clair = rgb(ece7de)
    $terne = rgb(8f8a82)

    general {
      hide_cursor = true
      ignore_empty_input = true
    }

    ${lib.optionalString empreinte ''
      # L'empreinte est lue par hyprlock lui-même (par fprintd), en même temps que le mot de passe au clavier.
      # hyprlock a ses propres rappels d'empreinte codés en anglais et non traduisibles (« Please retry fingerprint
      # scan », « Fingerprint did not match »…). Ils ne s'affichent QUE si un libellé réclame ces jetons (FPRINTPROMPT, FAIL) :
      # Igor n'en met aucun. Tout le texte vu reste donc français et maîtrisé — le guidage par le champ
      # (placeholder_text), l'échec par fail_text. Ces deux lignes ne servent que de repli, jamais montré ici.
      auth {
        fingerprint {
          enabled = true
          ready_message = Votre empreinte, ou votre mot de passe
          present_message = Lecture de l'empreinte…
        }
      }
    ''}
    background {
      monitor =
      color = rgb(121212)
      ${fond}
    }

    # L'heure
    label {
      monitor =
      text = $TIME
      color = $clair
      font_size = 120
      font_family = Barlow Light
      position = 0, 260
      halign = center
      valign = center
    }

    # La date
    label {
      monitor =
      text = cmd[update:60000] date +"%A %-d %B"
      color = $terne
      font_size = 20
      font_family = Barlow
      position = 0, 130
      halign = center
      valign = center
    }

    # Le mot de passe
    input-field {
      monitor =
      size = 420, 64
      rounding = 32
      # Au repos, le bord a la couleur du champ : on ne le voit pas. Il ne sert qu'à répondre (ambre : on vérifie ;
      # rouge : ce n'est pas ça).
      outline_thickness = 2
      outer_color = rgb(272727)
      inner_color = rgb(272727)
      font_color = $clair
      check_color = rgb(e2a94a)
      fail_color = rgb(e5323b)
      fade_on_empty = false
      dots_size = 0.22
      dots_spacing = 0.5
      font_family = Rubik
      # Au repos, le champ guide (gris discret) ; pendant la vérification, un mot calme ; à l'échec — mauvaise
      # empreinte comme mauvais mot de passe, c'est le même champ —, une phrase sobre en rouge clair. Rien d'anglais.
      placeholder_text = <span foreground="##8f8a82">${if empreinte then "Votre empreinte, ou votre mot de passe" else "Mot de passe"}</span>
      check_text = <span foreground="##8f8a82">Vérification…</span>
      fail_text = <span foreground="##ff6b73">Non reconnu, réessayez</span>
      position = 0, -20
      halign = center
      valign = center
    }

    # La ligne d'Igor : le champ « ligne » de $XDG_RUNTIME_DIR/igor/etat.json. Vide si le fichier manque.
    label {
      monitor =
      text = cmd[update:10000] ${ligne}
      color = $terne
      font_size = 14
      font_family = Rubik
      position = 0, 60
      halign = center
      valign = bottom
    }
  '';

  # Verrouiller, une seule fois : hyprlock n'est pas relancé s'il tourne déjà POUR CE COMPTE. Un programme du même
  # nom lancé par un autre compte ne compte pas (il empêcherait sinon tout verrouillage). Un programme de votre
  # propre session nommé « hyprlock » le peut encore : il n'y a pas de parade simple, et il peut déjà bien plus.
  # « Éveil » (la tasse de la barre) s'éteint au passage, à part et sans jamais retarder ni empêcher le verrouillage.
  verrouiller = pkgs.writeShellScript "igor-verrouiller" ''
    ${pkgs.coreutils}/bin/timeout 5 ${cfg.outils.surcouche}/bin/igor-surcouche finEveil > /dev/null 2>&1 &
    ${pkgs.procps}/bin/pgrep -u "$(${pkgs.coreutils}/bin/id -u)" -x '\.?hyprlock(-wrap.*)?' > /dev/null && exit 0
    exec ${hyprlock} --config /etc/igor/hyprlock.conf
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

    environment.etc."igor/hyprlock.conf".text = hyprlockConf;
    environment.etc."igor/hypridle.conf".text = hypridleConf;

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

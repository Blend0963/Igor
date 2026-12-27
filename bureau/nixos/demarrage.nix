# Le déverrouillage du disque chiffré au démarrage : trois voies, essayées dans cet ordre.
#
#   1. À LA MAISON, sans rien taper : la puce du portable (TPM) ET le serveur Tang de la maison, joint PAR CÂBLE.
#      Il faut les deux (partage de secret Clevis « sss », seuil 2) : le disque sorti du portable ne s'ouvre pas,
#      le portable hors de la maison non plus.
#   2. AILLEURS : une clé FIDO2 branchée sur le portable, avec son code et un toucher.
#   3. SECOURS : le mot de passe du disque. Ce module ne le retire jamais et n'offre aucune commande pour le faire.
#
# Rien de secret ici ni dans l'initrd : les trois voies sont des emplacements de l'en-tête LUKS du disque, que
# vous inscrivez vous-même sur le portable (voir DEMARRAGE.md). La configuration ne porte que le nom du disque
# et l'adresse du serveur Tang, que vous écrivez dans votre fichier local.
#
# POURQUOI UN PETIT SERVICE À NOUS, et pas seulement les options de NixOS :
#   - « boot.initrd.clevis.devices » déchiffre un fichier et le donne à systemd-cryptsetup comme fichier de clé ;
#     or, dès que « fido2-device=auto » est dans crypttab, systemd-cryptsetup essaie la clé FIDO2 AVANT le fichier
#     de clé (lu dans son code, version 262) : à la maison, il attendrait la clé trente secondes ;
#   - « boot.initrd.clevisLuksAskpass » ne répond qu'à une demande de mot de passe, qui n'arrive qu'après
#     l'attente de la clé FIDO2 : même défaut.
#   Ici, un service passe AVANT systemd-cryptsetup et ouvre le volume par « clevis luks unlock » ; systemd-cryptsetup
#   trouve alors le volume déjà ouvert et ne demande rien (« Volume … already active », lu dans son code). Si la
#   maison ne répond pas, le service s'arrête sans erreur et systemd-cryptsetup fait son travail ordinaire :
#   clé FIDO2, puis mot de passe. Les programmes de Clevis sont ceux que « boot.initrd.clevis » de NixOS met
#   dans l'initrd ; nous n'y ajoutons que ceux qu'il faut pour lire l'en-tête du disque.
#
# FERMER LA PORTE DERRIÈRE SOI : la part de la puce est liée au registre 7 (l'état du démarrage sécurisé) ET au
# registre 15, qui doit être vierge. Dès que la voie de la maison a servi ou échoué, et avant toute demande de clé
# ou de mot de passe, un second service écrit dans le registre 15 (une écriture ne se défait qu'en redémarrant) et
# coupe le réseau de l'initrd. Après cela, plus rien ne peut reprendre la part de la puce jusqu'au prochain
# démarrage : ni le système lancé, ni un autre système à qui l'initrd passerait la main sur un faux disque.
#
# CE QUI N'EST PAS ESSAYÉ : rien de ce fichier n'a démarré une machine, ni vraie ni émulée. Voir DEMARRAGE.md,
# « Ce qui est essayé ».
{ config, lib, pkgs, utils, options, ... }:

let
  inherit (lib) mkOption mkEnableOption types;
  cfg = config.igor.portable.demarrage;
  maison = cfg.enable && cfg.maison.enable;
  cleFido = cfg.enable && cfg.cleFido.enable;

  disques = lib.unique ([ cfg.disque ] ++ cfg.autresDisques);
  connus = lib.filter (n: config.boot.initrd.luks.devices ? ${n}) disques;
  peripherique = n: config.boot.initrd.luks.devices.${n}.device;

  clevis = config.boot.initrd.clevis.package;

  registres = map lib.toInt (lib.splitString "," cfg.maison.pcr);
  lanzaboote = (options.boot ? lanzaboote) && config.boot.lanzaboote.enable;
  # L'adresse du serveur Tang doit être une adresse de réseau local (ou de cette machine, pour les essais).
  adresseLocale = cfg.maison.adresse != null
    && builtins.match "http://(10\\.|127\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.).*" cfg.maison.adresse != null;

  # Ce que Clevis demande : la puce ET Tang ; il faut les deux (« t » = 2). La puce est liée aux registres « pcr »
  # tels qu'ils sont à l'inscription, et au registre 15 VIERGE : « pcr_digest » donne à Clevis les valeurs
  # attendues, calculées par la commande d'inscription (à ce moment-là le registre 15 est déjà écrit).
  reglageClevis = builtins.toJSON {
    t = 2;
    pins = {
      tpm2 = { pcr_bank = "sha256"; pcr_ids = "${cfg.maison.pcr},15"; pcr_digest = "@EMPREINTE@"; };
      tang = { url = cfg.maison.adresse; };
    };
  };

  # « La porte fermée derrière soi » : une écriture dans le registre 15, puis le réseau de l'initrd coupé.
  fermer = pkgs.writeShellScript "igor-demarrage-fermer" ''
    set -u
    export TPM2TOOLS_TCTI="''${TPM2TOOLS_TCTI:-device:/dev/tpmrm0}"
    if ${pkgs.tpm2-tools}/bin/tpm2_pcrextend 15:sha256=${builtins.hashString "sha256" "igor-demarrage : la voie de la maison est fermée"}; then
      echo "Igor : la voie de la maison est fermée jusqu'au prochain démarrage."
    else
      echo "Igor : ATTENTION, le registre 15 de la puce n'a pas pu être écrit : la voie de la maison n'est pas refermée pour ce démarrage."
    fi
    # Le réseau de l'initrd ne sert plus : les interfaces câblées sont baissées, puis systemd-networkd arrêté
    # (il retire alors adresses et routes). Un échec ici ne gêne pas le démarrage.
    motif=${lib.escapeShellArg cfg.maison.interface}
    for f in /sys/class/net/*; do
      nom="''${f##*/}"
      # shellcheck disable=SC2254
      case "$nom" in $motif) networkctl down "$nom" >/dev/null 2>&1 || true ;; esac
    done
    systemctl --no-block stop systemd-networkd.socket systemd-networkd-varlink.socket systemd-networkd-varlink-metrics.socket systemd-networkd-resolve-hook.socket systemd-networkd.service >/dev/null 2>&1 || true
    exit 0
  '';

  # La voie de la maison, dans l'initrd. Arguments : le périphérique chiffré, le nom du volume.
  # Il sort toujours sans erreur : ne pas être à la maison n'est pas une panne.
  ouvrir = pkgs.writeShellScript "igor-demarrage-maison" ''
    set -u
    peripherique="$1"; volume="$2"
    adresse=${lib.escapeShellArg cfg.maison.adresse}
    motif=${lib.escapeShellArg cfg.maison.interface}
    fin=$((SECONDS + ${toString cfg.maison.delai}))
    sansCable=$((SECONDS + ${toString (lib.min cfg.maison.attenteCable cfg.maison.delai)}))

    cable() { # un câble branché sur une interface du bon nom ?
      local f nom
      for f in /sys/class/net/*/carrier; do
        nom="''${f%/carrier}"; nom="''${nom##*/}"
        # shellcheck disable=SC2254
        case "$nom" in $motif) ;; *) continue ;; esac
        [ "$(cat "$f" 2>/dev/null)" = 1 ] && return 0
      done
      return 1
    }

    while [ "$SECONDS" -lt "$fin" ]; do
      if [ -e "$peripherique" ] && curl --silent --fail --noproxy '*' --output /dev/null --connect-timeout 2 --max-time 3 "$adresse/adv"; then
        # Tang a répondu : on laisse à Clevis le temps de finir (la puce, puis le calcul de la clé), même en fin de délai.
        reste=$((fin - SECONDS)); [ "$reste" -ge 8 ] || reste=8
        if timeout "$reste" clevis luks unlock -d "$peripherique" -n "$volume"; then
          echo "Igor : $volume est ouvert par la maison (la puce du portable et le serveur de la maison)."
        else
          echo "Igor : le serveur de la maison répond, mais $volume ne s'ouvre pas par cette voie (pas encore inscrite, ou la puce a changé d'état : voir DEMARRAGE.md). Clé FIDO2 ou mot de passe."
        fi
        exit 0
      fi
      if [ "$SECONDS" -ge "$sansCable" ] && ! cable; then
        echo "Igor : pas de câble réseau, donc pas à la maison. Clé FIDO2 ou mot de passe."
        exit 0
      fi
      sleep 1
    done
    echo "Igor : le serveur de la maison ne répond pas. Clé FIDO2 ou mot de passe."
    exit 0
  '';

  # La commande du portable, pour inscrire et essayer les voies sans recopier de longues lignes.
  commande = pkgs.writeShellApplication {
    name = "igor-demarrage";
    runtimeInputs = [ pkgs.cryptsetup pkgs.clevis pkgs.curl pkgs.systemd pkgs.coreutils pkgs.gnugrep pkgs.gnused pkgs.tpm2-tools pkgs.jose ];
    text = ''
      disques=(${lib.concatMapStringsSep " " (n: lib.escapeShellArg "${n}=${peripherique n}") connus})
      adresse=${lib.escapeShellArg (if cfg.maison.adresse == null then "" else cfg.maison.adresse)}
      reglage=${lib.escapeShellArg (if maison then reglageClevis else "")}
      registres=${lib.escapeShellArg cfg.maison.pcr}
      variables=${lib.escapeShellArg cfg.variablesEfi}
      exiger=${if cfg.maison.exigerDemarrageSecurise then "1" else "0"}

      aide() {
        cat <<'FIN'
      igor-demarrage : les voies de déverrouillage du disque (voir DEMARRAGE.md). À lancer avec sudo.

        igor-demarrage etat      ce qui est inscrit sur chaque disque (ne change rien)
        igor-demarrage maison           inscrire la voie de la maison (la puce du portable ET le serveur Tang)
        igor-demarrage cle              inscrire une clé FIDO2 (à refaire pour la clé de secours)
        igor-demarrage essayer          ce que l'on peut vérifier de la voie de la maison sans redémarrer
        igor-demarrage retirer-maison   retirer la voie de la maison du disque (elle seule)
        igor-demarrage mot-de-passe     vérifier que le mot de passe du disque ouvre toujours (n'ouvre rien)

      Le mot de passe du disque vous est demandé pour inscrire une voie. Aucune de ces commandes ne peut
      effacer le mot de passe du disque.
      FIN
      }
      racine() { [ "$(id -u)" = 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }; }
      luks2() { cryptsetup isLuks --type luks2 "$1" || { echo "$1 n'est pas un volume LUKS2 : ces voies ne s'y inscrivent pas (voir DEMARRAGE.md)." >&2; exit 1; }; }
      tang() {
        [ -n "$reglage" ] || { echo "La voie de la maison n'est pas activée (igor.portable.demarrage.maison.enable)." >&2; exit 1; }
        curl --silent --fail --noproxy '*' --output /dev/null --max-time 5 "$adresse/adv" \
          || { echo "Le serveur Tang ($adresse) ne répond pas : êtes-vous à la maison, sur le câble, la preuve de présence en place ? Portable allumé, le coupe-circuit ne laisse joindre cette adresse que si elle est dans igor.tunnel.reseauLocal (voir DEMARRAGE.md)." >&2; exit 1; }
      }

      # Un octet d'une variable EFI (après ses quatre octets d'attributs) ; vide si elle n'existe pas.
      efi() { [ -r "$variables/$1-8be4df61-93ca-11d2-aa0d-00e098032b2c" ] && od -An -tu1 -j4 -N1 "$variables/$1-8be4df61-93ca-11d2-aa0d-00e098032b2c" | tr -d ' \n' || true; }
      demarrage_securise() {
        if [ "$(efi SecureBoot)" = 1 ] && [ "$(efi SetupMode)" = 0 ]; then return 0; fi
        if [ "$exiger" = 1 ]; then
          cat >&2 <<'FIN'
      REFUSÉ : le démarrage sécurisé (Secure Boot) n'est pas allumé sur ce portable, ou il est en mode d'installation
      des clés. Sans lui, la part de la puce ne prouve rien : quiconque tient le portable cinq minutes peut la
      prendre pour toujours. Mettez d'abord en place le démarrage sécurisé avec vos propres clés et un mot de
      passe sur le BIOS (DEMARRAGE.md, « Le démarrage sécurisé »), redémarrez, puis relancez cette commande.
      FIN
          exit 1
        fi
        echo "ATTENTION : démarrage sécurisé éteint, et vous avez choisi de ne pas l'exiger. La voie de la maison ne protège alors presque rien (DEMARRAGE.md)." >&2
      }

      case "''${1:-}" in
        etat)
          racine
          for d in "''${disques[@]}"; do
            echo "=== ''${d%%=*} (''${d#*=}) ==="
            cryptsetup luksDump "''${d#*=}" | grep -E '^(Version|Keyslots|Tokens):|^ +[0-9]+: |^[\t ]+Keyslot:' || true
            echo "--- voie de la maison (Clevis) ---"
            clevis luks list -d "''${d#*=}" || true
          done
          ;;
        maison)
          racine; demarrage_securise; tang
          [ -n "''${TPM2TOOLS_TCTI:-}" ] || [ -e /dev/tpmrm0 ] || { echo "La puce du portable (TPM 2) est introuvable : vérifiez qu'elle est activée dans le BIOS." >&2; exit 1; }
          # Les valeurs attendues au démarrage : les registres choisis tels qu'ils sont maintenant, et le 15 vierge.
          travail="$(mktemp -d)"; trap 'rm -rf "$travail"' EXIT
          tpm2_pcrread -Q "sha256:$registres" -o "$travail/pcr" || { echo "Lecture des registres de la puce impossible." >&2; exit 1; }
          head -c 32 /dev/zero >> "$travail/pcr"
          empreinte="$(jose b64 enc -I "$travail/pcr")"
          for d in "''${disques[@]}"; do
            luks2 "''${d#*=}"
            echo "=== ''${d%%=*} : comparez l'empreinte affichée avec celle du serveur Tang avant de répondre « y » ==="
            clevis luks bind -d "''${d#*=}" sss "''${reglage/@EMPREINTE@/$empreinte}"
          done
          echo "Inscrit. La seule preuve est un redémarrage à la maison, câble branché : une fois le système lancé, la voie est fermée exprès."
          ;;
        cle)
          racine
          for d in "''${disques[@]}"; do
            luks2 "''${d#*=}"
            echo "=== ''${d%%=*} : le code de la clé, puis un toucher ==="
            systemd-cryptenroll --fido2-device=auto --fido2-with-client-pin=yes --fido2-with-user-presence=yes "''${d#*=}"
          done
          ;;
        essayer)
          racine; tang
          echo "Le serveur Tang répond."
          for d in "''${disques[@]}"; do
            if clevis luks list -d "''${d#*=}" | grep -q ': sss '; then
              echo "''${d%%=*} : la voie de la maison est inscrite."
            else
              echo "''${d%%=*} : aucune voie de la maison inscrite." >&2
            fi
          done
          echo "On ne peut pas aller plus loin sans redémarrer : la part de la puce est fermée dès la fin du démarrage (registre 15). Redémarrez à la maison, câble branché."
          ;;
        retirer-maison)
          racine
          for d in "''${disques[@]}"; do
            while read -r emplacement; do
              [ -n "$emplacement" ] || continue
              # « clevis luks unbind » refuse un emplacement qui n'est pas à Clevis : le mot de passe ne risque rien.
              clevis luks unbind -f -d "''${d#*=}" -s "$emplacement" && echo "''${d%%=*} : la voie de la maison (emplacement $emplacement) est retirée."
            done < <(clevis luks list -d "''${d#*=}" | sed -n 's/^\([0-9][0-9]*\): sss .*/\1/p')
          done
          echo "Vérifiez maintenant : sudo igor-demarrage mot-de-passe"
          ;;
        mot-de-passe)
          racine
          for d in "''${disques[@]}"; do
            echo "=== ''${d%%=*} : tapez le mot de passe du disque ==="
            if cryptsetup open --test-passphrase --disable-external-tokens "''${d#*=}"; then
              echo "''${d%%=*} : le mot de passe ouvre toujours ce volume."
            else
              echo "''${d%%=*} : CE MOT DE PASSE N'OUVRE PAS ce volume. Ne redémarrez pas avant d'avoir compris." >&2; exit 1
            fi
          done
          ;;
        *) aide ;;
      esac
    '';
  };
in
{
  options.igor.portable.demarrage = {
    enable = mkEnableOption "le déverrouillage du disque chiffré au démarrage par la maison ou par une clé FIDO2 (voir DEMARRAGE.md)";

    disque = mkOption {
      type = types.str;
      example = "luks-01234567-89ab-cdef-0123-456789abcdef";
      description = ''
        Le nom du volume chiffré, tel que l'installateur l'a écrit dans `hardware-configuration.nix`
        (`boot.initrd.luks.devices."CE-NOM"`). `lsblk` le montre aussi, sous la partition chiffrée.
      '';
    };

    autresDisques = mkOption {
      type = types.listOf types.str;
      default = [ ];
      description = ''
        Les autres volumes chiffrés ouverts au démarrage (une partition d'échange chiffrée, par exemple) :
        sans cela, celui-là demanderait encore le mot de passe. Chaque voie s'inscrit sur chacun.
      '';
    };

    maison = {
      enable = mkEnableOption "le déverrouillage automatique à la maison (la puce du portable et le serveur Tang, par câble)";

      adresse = mkOption {
        # En chiffres, exprès : avec un nom, le portable demanderait ce nom au DNS de n'importe quel réseau câblé
        # où il démarre. En « http » : c'est le protocole de Tang, qui ne fait rien passer d'utile à un écouteur.
        type = types.nullOr (types.strMatching "http://[0-9]{1,3}(\\.[0-9]{1,3}){3}(:[0-9]{1,5})?");
        default = null;
        example = "http://192.168.1.10:7500";
        description = ''
          L'adresse du serveur Tang de la maison, en chiffres (une adresse de réseau local), sans barre finale. Pas de valeur par défaut :
          c'est vous qui l'écrivez, dans votre fichier local. Ce n'est pas un secret, mais c'est une adresse de
          votre maison : elle n'a rien à faire dans un dépôt public.
        '';
      };

      interface = mkOption {
        type = types.strMatching "[A-Za-z0-9*?_.-]{1,15}";
        default = "en*";
        example = "enp195s0f3u1";
        description = ''
          Le nom de l'interface câblée (les jokers `*` et `?` sont permis). Seules les interfaces Ethernet sont
          configurées dans l'initrd, jamais le Wi-Fi : il faudrait y écrire son mot de passe en clair.
        '';
      };

      pilotes = mkOption {
        type = types.listOf types.str;
        default = [ "r8152" ];
        description = ''
          Les pilotes du noyau à mettre dans l'initrd pour la prise réseau. Par défaut : `r8152`, celui de la
          carte Ethernet du Framework. Pour connaître le vôtre, câble branché :
          `ls -l /sys/class/net/*/device/driver`. N'y mettez pas `cdc_ether` ni `cdc_ncm` sans besoin : un
          téléphone en partage de connexion USB passerait pour un câble.
        '';
      };

      delai = mkOption {
        type = types.ints.between 3 60;
        default = 12;
        description = ''
          Secondes laissées à la maison pour répondre, au plus. Passé ce délai : la clé FIDO2, puis le mot de
          passe.
        '';
      };

      attenteCable = mkOption {
        type = types.ints.between 1 60;
        default = 5;
        description = ''
          Secondes au bout desquelles, si aucun câble n'est vu branché, on n'attend plus la maison. À augmenter
          si, à la maison, le portable demande la clé alors que le câble est branché (une prise USB lente à
          s'annoncer) ; le prix est le même nombre de secondes à chaque démarrage hors de la maison.
        '';
      };

      pcr = mkOption {
        type = types.strMatching "[0-9]{1,2}(,[0-9]{1,2})*";
        default = "7";
        description = ''
          Les registres de la puce (PCR) auxquels la voie de la maison est liée, au moment où vous l'inscrivez,
          en ordre croissant, de 0 à 14. Le registre 15 (« la porte fermée derrière soi ») s'y ajoute toujours.
          `7` : l'état du démarrage sécurisé (Secure Boot) et ses clés ; il ne change pas quand NixOS est
          reconstruit. Ne pas y ajouter 0, 2, 4, 9, 11 ou 12 sans savoir : ils changent à chaque mise à jour du
          micrologiciel ou du système, et la voie de la maison tomberait à chaque fois.
        '';
      };

      exigerDemarrageSecurise = mkOption {
        type = types.bool;
        default = true;
        description = ''
          La voie de la maison exige le démarrage sécurisé avec vos propres clés : le système refuse de se
          construire sans `igor.portable.demarrage.demarrageSecurise.enable` (ou lanzaboote mis en place par
          vous), et `igor-demarrage maison` refuse d'inscrire tant que le démarrage sécurisé n'est pas allumé
          sur le portable. `false` lève ces deux refus : la part de la puce ne vaut alors que « cette carte
          mère est là », et cinq minutes seul avec le portable suffisent à la prendre pour toujours
          (DEMARRAGE.md).
        '';
      };
    };

    demarrageSecurise.enable = mkEnableOption ''
      le démarrage sécurisé avec vos propres clés, par lanzaboote, à la place de systemd-boot. À n'activer
      qu'en suivant DEMARRAGE.md (« Le démarrage sécurisé ») : les clés doivent exister avant (`sbctl create-keys`)'';

    variablesEfi = mkOption {
      internal = true;
      type = types.strMatching "/.+";
      default = "/sys/firmware/efi/efivars";
      description = "Où lire les variables EFI (ne change que dans les essais).";
    };

    cleFido = {
      enable = mkEnableOption "le déverrouillage par une clé FIDO2 branchée sur le portable (code de la clé et toucher)";

      attente = mkOption {
        type = types.ints.between 5 300;
        default = 30;
        description = ''
          Secondes pendant lesquelles le démarrage attend que vous branchiez la clé, avant de demander le mot
          de passe. Tant qu'aucune clé n'est inscrite sur le disque, il n'attend pas.
        '';
      };
    };

    commandes = mkOption {
      internal = true;
      type = types.attrsOf types.package;
      default = { };
      description = "Les petites commandes du démarrage (pour les essais).";
    };
  };

  config = lib.mkIf cfg.enable (lib.mkMerge [
    {
      assertions = [
        {
          assertion = connus == disques;
          message = ''
            igor.portable.demarrage : volume chiffré inconnu (${lib.concatStringsSep ", " (lib.subtractLists connus disques)}).
            Les noms connus sont ceux de boot.initrd.luks.devices : ${lib.concatStringsSep ", " (lib.attrNames config.boot.initrd.luks.devices)}.
          '';
        }
      ];

      igor.portable.demarrage.commandes = { inherit commande; } // lib.optionalAttrs maison { inherit ouvrir fermer; };
      # Sur le portable : « sudo igor-demarrage … », et « fido2-token » pour regarder ce que sait faire une clé.
      environment.systemPackages = [ commande ] ++ lib.optional cleFido pkgs.libfido2;
    }

    # --- Le démarrage sécurisé avec vos clés (lanzaboote, apporté par le flake d'Igor) ---
    (lib.mkIf cfg.demarrageSecurise.enable (
      if options.boot ? lanzaboote then {
        # lanzaboote remplace systemd-boot (il en garde le menu, la limite de versions et « editor »).
        boot.loader.systemd-boot.enable = lib.mkForce false;
        boot.lanzaboote = { enable = true; pkiBundle = lib.mkDefault "/var/lib/sbctl"; };
        environment.systemPackages = [ pkgs.sbctl ];
      } else {
        assertions = [{
          assertion = false;
          message = "igor.portable.demarrage.demarrageSecurise : le module de lanzaboote est absent (il vient avec le flake d'Igor, « nixosModules.default » ou « lib.machine »).";
        }];
      }
    ))

    # --- Voie 2 : la clé FIDO2 ---
    # systemd-cryptsetup cherche dans l'en-tête du disque une clé inscrite par « systemd-cryptenroll » ; s'il n'y en
    # a pas, ou si elle n'est pas branchée à temps, il demande le mot de passe (voie 3).
    (lib.mkIf cleFido {
      # (Sur « disques » et non sur les volumes connus : on ne peut pas lire la liste que l'on est en train d'écrire.
      # Un nom inconnu donne alors l'erreur de NixOS « …devices.NOM.device … is not defined ».)
      boot.initrd.luks.devices = lib.genAttrs disques (_: {
        crypttabExtraOpts = [ "fido2-device=auto" "token-timeout=${toString cfg.cleFido.attente}s" ];
      });
      assertions = [{
        assertion = config.boot.initrd.systemd.fido2.enable;
        message = "igor.portable.demarrage.cleFido demande boot.initrd.systemd.fido2.enable (vrai par défaut).";
      }];
    })

    # --- Voie 1 : la maison ---
    (lib.mkIf maison {
      assertions = [
        {
          assertion = cfg.maison.adresse != null;
          message = "igor.portable.demarrage.maison : écrivez l'adresse de votre serveur Tang dans igor.portable.demarrage.maison.adresse (dans votre fichier local).";
        }
        {
          # Une console d'administrateur sans mot de passe dans l'initrd, avec un disque qui s'ouvre tout seul :
          # ce serait donner le disque à qui provoque une panne de démarrage.
          assertion = config.boot.initrd.systemd.emergencyAccess == false || config.boot.initrd.systemd.emergencyAccess == null;
          message = "igor.portable.demarrage.maison : boot.initrd.systemd.emergencyAccess doit rester fermé (le disque s'ouvre sans personne).";
        }
        {
          assertion = config.boot.initrd.systemd.tpm2.enable;
          message = "igor.portable.demarrage.maison demande boot.initrd.systemd.tpm2.enable (vrai par défaut) : la puce du portable fait partie de la voie.";
        }
        {
          assertion = !cfg.maison.exigerDemarrageSecurise || lanzaboote;
          message = ''
            igor.portable.demarrage.maison : la voie de la maison exige le démarrage sécurisé avec vos propres clés.
            Suivez DEMARRAGE.md (« Le démarrage sécurisé »), puis écrivez igor.portable.demarrage.demarrageSecurise.enable = true.
            (Cette vérification ne voit que la configuration : c'est « igor-demarrage maison » qui vérifie, sur le
            portable, que le démarrage sécurisé est réellement allumé.)
          '';
        }
        {
          # Avec un autre chargeur (GRUB…), « editor = false » ne ferme rien : une touche au menu, un mot ajouté à
          # la ligne de démarrage, et c'est une console d'administrateur sur le disque que la maison vient d'ouvrir.
          assertion = config.boot.loader.systemd-boot.enable || lanzaboote;
          message = "igor.portable.demarrage.maison : il faut systemd-boot ou lanzaboote comme chargeur de démarrage (avec un autre, la ligne de démarrage reste modifiable par quiconque).";
        }
        {
          assertion = registres == lib.sort lib.lessThan (lib.unique registres) && lib.all (r: r <= 14) registres;
          message = "igor.portable.demarrage.maison.pcr : des registres de 0 à 14, en ordre croissant, sans doublon (le 15 est ajouté d'office).";
        }
        {
          # Ce service du système écrirait dans le registre 7 pendant l'initrd : la valeur inscrite ne serait jamais retrouvée.
          assertion = !config.boot.initrd.systemd.tpm2.pcrosseparator.enable;
          message = "igor.portable.demarrage.maison ne s'accorde pas avec boot.initrd.systemd.tpm2.pcrosseparator.enable.";
        }
        {
          assertion = cfg.maison.adresse == null || adresseLocale;
          message = "igor.portable.demarrage.maison.adresse : ce doit être une adresse de réseau local (10.x, 172.16 à 172.31, 192.168.x), pas une adresse d'Internet.";
        }
      ];

      # Sans cela, n'importe qui peut ajouter « init=/bin/sh » à la ligne de démarrage et obtenir une console
      # d'administrateur sur un disque que la maison vient d'ouvrir. (Avec lanzaboote, la ligne est signée.)
      boot.loader.systemd-boot.editor = false;

      # Les programmes de Clevis dans l'initrd, par l'option de NixOS (clevis, curl, jose, les outils de la puce).
      # Aucun « devices » : pas de fichier de clé dans l'initrd, tout est dans l'en-tête du disque.
      boot.initrd.clevis.enable = true;
      boot.initrd.systemd.storePaths = [
        # Ce que « clevis luks unlock » appelle en plus pour lire l'en-tête et ouvrir le volume.
        ouvrir
        fermer
        "${pkgs.tpm2-tools}/bin/tpm2_pcrextend"
        "${clevis}/bin/clevis-luks-unlock"
        "${clevis}/bin/clevis-luks-common-functions"
        "${clevis}/bin/clevis-decrypt"
        "${clevis}/bin/clevis-decrypt-sss"
        "${clevis}/bin/clevis-decrypt-tang"
        "${clevis}/bin/clevis-decrypt-tpm2"
        "${lib.getBin pkgs.cryptsetup}/bin/cryptsetup"
        "${pkgs.luksmeta}/bin/luksmeta"
        "${pkgs.coreutils}/bin"
        "${pkgs.gnused}/bin/sed"
        "${pkgs.gnugrep}/bin/grep"
      ];

      # Le réseau de l'initrd : le câble seulement, une adresse par DHCP en IPv4, et rien d'autre. Le portable
      # ne donne pas son nom, n'écoute ni annonce rien, ne résout aucun nom.
      boot.initrd.availableKernelModules = cfg.maison.pilotes;
      boot.initrd.systemd.network = {
        enable = true;
        networks."10-igor-demarrage" = {
          matchConfig = { Name = cfg.maison.interface; Type = "ether"; };
          networkConfig = {
            DHCP = "ipv4";
            IPv6AcceptRA = false;
            LinkLocalAddressing = "no";
            LLMNR = false;
            MulticastDNS = false;
            LLDP = false;
            EmitLLDP = false;
          };
          dhcpV4Config = {
            SendHostname = false;
            UseHostname = false;
            UseDNS = false;
            UseNTP = false;
            UseDomains = false;
            ClientIdentifier = "mac";
          };
          linkConfig.RequiredForOnline = "no";
        };
      };
      boot.initrd.services.resolved.enable = false;
      # Rien de ce réseau ne survit à l'initrd : les adresses et les routes sont retirées avant de passer la main
      # au système (qui, lui, a son coupe-circuit). NixOS met alors « KeepConfiguration=no » sur nos interfaces.
      boot.initrd.network.flushBeforeStage2 = true;

      boot.initrd.systemd.services = lib.listToAttrs (map
        (n:
          let cryptsetup = "systemd-cryptsetup@${utils.escapeSystemdPath n}.service"; in
          lib.nameValuePair "igor-demarrage-maison-${utils.escapeSystemdPath n}" {
            description = "Igor : ouvrir ${n} par la maison (puce du portable et serveur Tang)";
            # Tiré par systemd-cryptsetup, et avant lui. « wantedBy » et non « requiredBy » : si ce service
            # échoue ou dépasse son délai, systemd-cryptsetup démarre quand même.
            wantedBy = [ cryptsetup ];
            before = [ cryptsetup "shutdown.target" ];
            after = [ "systemd-modules-load.service" "tpm2.target" ];
            conflicts = [ "shutdown.target" ];
            unitConfig.DefaultDependencies = false;
            serviceConfig = {
              Type = "oneshot";
              RemainAfterExit = true;
              ExecStart = "${ouvrir} ${lib.escapeShellArg (peripherique n)} ${lib.escapeShellArg n}";
              # Le pire cas : la sonde (3 s) lancée à la dernière seconde, puis les 8 s laissées à Clevis.
              TimeoutStartSec = cfg.maison.delai + 15;
              StandardOutput = "journal+console";
              StandardError = "journal+console";
            };
          })
        connus) // {
        # Après TOUTES les tentatives (réussies, échouées ou coupées par leur délai), et avant que
        # systemd-cryptsetup ne demande la clé FIDO2 ou le mot de passe.
        igor-demarrage-fermer = {
          description = "Igor : fermer la voie de la maison (registre 15 de la puce) et couper le réseau de l'initrd";
          wantedBy = map (n: "systemd-cryptsetup@${utils.escapeSystemdPath n}.service") connus;
          before = map (n: "systemd-cryptsetup@${utils.escapeSystemdPath n}.service") connus ++ [ "shutdown.target" ];
          after = map (n: "igor-demarrage-maison-${utils.escapeSystemdPath n}.service") connus ++ [ "tpm2.target" ];
          conflicts = [ "shutdown.target" ];
          unitConfig.DefaultDependencies = false;
          serviceConfig = {
            Type = "oneshot";
            RemainAfterExit = true;
            ExecStart = "${fermer}";
            TimeoutStartSec = 20;
            StandardOutput = "journal+console";
            StandardError = "journal+console";
          };
        };
      };
    })
  ]);
}

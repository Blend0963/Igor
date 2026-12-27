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

  # Ce que Clevis demande : la puce (liée aux registres « pcr ») ET Tang ; il faut les deux (« t » = 2).
  reglageClevis = builtins.toJSON {
    t = 2;
    pins = {
      tpm2 = { pcr_bank = "sha256"; pcr_ids = cfg.maison.pcr; };
      tang = { url = cfg.maison.adresse; };
    };
  };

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
    runtimeInputs = [ pkgs.cryptsetup pkgs.clevis pkgs.curl pkgs.systemd pkgs.coreutils pkgs.gnugrep pkgs.gnused ];
    text = ''
      disques=(${lib.concatMapStringsSep " " (n: lib.escapeShellArg "${n}=${peripherique n}") connus})
      adresse=${lib.escapeShellArg (if cfg.maison.adresse == null then "" else cfg.maison.adresse)}
      reglage=${lib.escapeShellArg (if maison then reglageClevis else "")}

      aide() {
        cat <<'FIN'
      igor-demarrage : les voies de déverrouillage du disque (voir DEMARRAGE.md). À lancer avec sudo.

        igor-demarrage etat      ce qui est inscrit sur chaque disque (ne change rien)
        igor-demarrage maison    inscrire la voie de la maison (la puce du portable ET le serveur Tang)
        igor-demarrage cle       inscrire une clé FIDO2 (à refaire pour la clé de secours)
        igor-demarrage essayer   essayer la voie de la maison, sans rien ouvrir ni changer

      Le mot de passe du disque vous est demandé pour inscrire une voie. Cette commande ne retire jamais rien.
      FIN
      }
      racine() { [ "$(id -u)" = 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }; }
      luks2() { cryptsetup isLuks --type luks2 "$1" || { echo "$1 n'est pas un volume LUKS2 : ces voies ne s'y inscrivent pas (voir DEMARRAGE.md)." >&2; exit 1; }; }
      tang() {
        [ -n "$reglage" ] || { echo "La voie de la maison n'est pas activée (igor.portable.demarrage.maison.enable)." >&2; exit 1; }
        curl --silent --fail --noproxy '*' --output /dev/null --max-time 5 "$adresse/adv" \
          || { echo "Le serveur Tang ($adresse) ne répond pas : êtes-vous à la maison, sur le câble, la preuve de présence en place ? Portable allumé, le coupe-circuit ne laisse joindre cette adresse que si elle est dans igor.tunnel.reseauLocal (voir DEMARRAGE.md)." >&2; exit 1; }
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
          racine; tang
          [ -e /dev/tpmrm0 ] || { echo "La puce du portable (TPM 2) est introuvable : vérifiez qu'elle est activée dans le BIOS." >&2; exit 1; }
          for d in "''${disques[@]}"; do
            luks2 "''${d#*=}"
            echo "=== ''${d%%=*} : comparez l'empreinte affichée avec celle du serveur Tang avant de répondre « y » ==="
            clevis luks bind -d "''${d#*=}" sss "$reglage"
          done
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
          for d in "''${disques[@]}"; do
            trouve=0
            while read -r emplacement; do
              [ -n "$emplacement" ] || continue
              trouve=1
              if clevis luks unlock -d "''${d#*=}" -t "$emplacement"; then
                echo "''${d%%=*} : l'emplacement $emplacement s'ouvre par la maison."
              else
                echo "''${d%%=*} : l'emplacement $emplacement NE s'ouvre PAS par la maison." >&2
              fi
            done < <(clevis luks list -d "''${d#*=}" | sed -n 's/^\([0-9][0-9]*\):.*/\1/p')
            [ "$trouve" = 1 ] || echo "''${d%%=*} : aucune voie de la maison inscrite." >&2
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
        example = "http://192.0.2.10:7500";
        description = ''
          L'adresse du serveur Tang de la maison, en chiffres, sans barre finale. Pas de valeur par défaut :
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
        default = [ "r8152" "cdc_ncm" "cdc_ether" "ax88179_178a" ];
        description = ''
          Les pilotes du noyau à mettre dans l'initrd pour la prise réseau. Par défaut : ceux des adaptateurs
          USB les plus courants (`r8152` est celui de la carte Ethernet du Framework). Pour connaître le vôtre,
          câble branché : `ls -l /sys/class/net/*/device/driver`.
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
          Les registres de la puce (PCR) auxquels la voie de la maison est liée, au moment où vous l'inscrivez.
          `7` : l'état du démarrage sécurisé (Secure Boot) et ses clés ; il ne change pas quand NixOS est
          reconstruit. Ne pas y ajouter 0, 2, 4, 9, 11 ou 12 sans savoir : ils changent à chaque mise à jour du
          micrologiciel ou du système, et la voie de la maison tomberait à chaque fois.
        '';
      };

      exigerDemarrageSecurise = mkOption {
        type = types.bool;
        default = false;
        description = ''
          Refuse de construire le système tant que le démarrage sécurisé avec vos propres clés (lanzaboote)
          n'est pas en place dans votre configuration. Sans lui, le registre 7 ne prouve presque rien : voir
          DEMARRAGE.md. Le module n'installe pas lanzaboote à votre place.
        '';
      };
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

      igor.portable.demarrage.commandes = { inherit commande; } // lib.optionalAttrs maison { inherit ouvrir; };
      # Sur le portable : « sudo igor-demarrage … », et « fido2-token » pour regarder ce que sait faire une clé.
      environment.systemPackages = [ commande ] ++ lib.optional cleFido pkgs.libfido2;
    }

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
          assertion = !cfg.maison.exigerDemarrageSecurise || ((options.boot ? lanzaboote) && config.boot.lanzaboote.enable);
          message = "igor.portable.demarrage.maison.exigerDemarrageSecurise : lanzaboote n'est pas en place (boot.lanzaboote.enable). Voir DEMARRAGE.md.";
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
              TimeoutStartSec = cfg.maison.delai + 10;
              StandardOutput = "journal+console";
              StandardError = "journal+console";
            };
          })
        connus);
    })
  ]);
}

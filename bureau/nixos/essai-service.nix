# L'essai du service d'Igor sous un VRAI systemd : une machine NixOS entière, le vrai service.nix, enfermement compris.
# Il existe parce que l'enfermement empêchait le service de démarrer (jusqu'à la 0.119.0) sans qu'aucun autre essai le voie.
#   nix build --impure -f nixos/essai-service.nix --arg pkgs 'import (builtins.getFlake (toString ./.)).inputs.nixpkgs { system = "x86_64-linux"; }' -o /tmp/essai-service && /tmp/essai-service/bin/nixos-test-driver
# Environ une minute avec KVM, quatre sans. Aucun réseau, aucun vrai site : la clé et l'appairage sont inventés.
{ pkgs }:
(pkgs.testers.runNixOSTest {
  name = "igor-service";
  nodes.machine = { lib, pkgs, ... }: {
    imports = [ ./service.nix ];
    options.igor.bureau = lib.genAttrs [ "enable" "utilisateur" "piece" "wifiMaison" "durcissement" "pages" ] (_: lib.mkOption { type = lib.types.anything; });
    config = {
      igor.bureau = { enable = true; utilisateur = "user"; piece = null; wifiMaison = [ ]; durcissement = true; pages.question = null; };
      users.users.user = { isNormalUser = true; linger = true; uid = 1000; };
      environment.systemPackages = [ pkgs.openssl ];
      # La réponse à voix haute, dans le même enfermement : un vrai PipeWire (sans carte son : une sortie factice), et le
      # vrai parole.py lancé à la place du service.
      services.pipewire = {
        enable = true; pulse.enable = true;
        extraConfig.pipewire."90-factice"."context.objects" = [{
          factory = "adapter";
          args = { "factory.name" = "support.null-audio-sink"; "node.name" = "factice"; "media.class" = "Audio/Sink"; "audio.position" = "FL,FR"; };
        }];
      };
      environment.etc."essai-voix.conf".text =
        let
          son = pkgs.runCommand "son.mp3" { nativeBuildInputs = [ pkgs.lame pkgs.python3 ]; } ''
            python3 -c "import wave; w = wave.open('a.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(bytes(64000))"
            lame --quiet a.wav $out
          '';
          code = lib.fileset.toSource { root = ../.; fileset = ../igor_bureau; };
          essai = pkgs.writeText "voix.py" ''
            import sys, threading, time
            sys.path.insert(0, "${code}")
            from igor_bureau.parole import jouer
            t = time.monotonic()
            r = jouer(open("${son}", "rb").read(), threading.Event())
            print("VOIX", r, "entier" if 1.5 < time.monotonic() - t < 30 else "duree", flush=True)
            time.sleep(600)
          '';
        in ''
          [Service]
          Environment=PATH=${pkgs.pipewire}/bin
          ExecStart=
          ExecStart=${pkgs.python3}/bin/python3 ${essai}
        '';
      virtualisation.memorySize = 1000;
    };
  };
  testScript = ''
    machine.wait_for_unit("multi-user.target", timeout=500)
    u = "runuser -u user -- env XDG_RUNTIME_DIR=/run/user/1000 HOME=/home/user "
    x = "/run/user/1000"
    machine.wait_until_succeeds("test -d /home/user/.config/igor", timeout=120)
    machine.succeed(u + "sh -c 'umask 077; cd ~/.config/igor; openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out cle.pem; printf \"{\\\"hote\\\":\\\"igor.exemple\\\",\\\"deviceId\\\":\\\"0123456789abcdef01234567\\\"}\" > appareil.json; mkdir ~/secret'")
    machine.succeed("systemctl --user --machine=user@.host restart igor-bureau")
    for prise in ["prise", "fenetre/prise", "pages/prise"]:
        machine.wait_until_succeeds(f"test -S {x}/igor/{prise}", timeout=120)
    machine.succeed(u + "igor etat | grep -q 'Ce PC'")
    # Ce que voit le service : sa session, jamais les prises des cloisons ni le dossier personnel.
    machine.succeed(u + f"touch {x}/igor-cloisons/prise {x}/libvirt/prise {x}/igor-poste/prise")
    pid = machine.succeed(u + "systemctl --user show -p MainPID --value igor-bureau").strip()
    dedans = u + f"nsenter -t {pid} -U -m --preserve-credentials "
    machine.succeed(dedans + f"test -S {x}/bus", dedans + f"touch {x}/igor/x /home/user/.config/igor/x")
    machine.fail(dedans + f"ls {x}/igor-cloisons/prise")
    machine.fail(dedans + f"ls {x}/libvirt/prise")
    machine.fail(dedans + f"ls {x}/igor-poste/prise")
    machine.fail(dedans + "ls /home/user/secret")
    machine.fail(dedans + "touch /var/tmp/../x")
    # Igor à voix haute, sous le même enfermement.
    machine.succeed("mkdir -p /run/systemd/user/igor-bureau.service.d && cp /etc/essai-voix.conf /run/systemd/user/igor-bureau.service.d/essai.conf")
    machine.succeed("systemctl --user --machine=user@.host daemon-reload", "systemctl --user --machine=user@.host restart igor-bureau")
    machine.wait_until_succeeds("journalctl -b | grep -q 'VOIX True entier'", timeout=120)
  '';
}).driver

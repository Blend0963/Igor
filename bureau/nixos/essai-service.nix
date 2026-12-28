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
    machine.succeed(u + f"touch {x}/igor-cloisons/prise {x}/libvirt/prise")
    pid = machine.succeed(u + "systemctl --user show -p MainPID --value igor-bureau").strip()
    dedans = u + f"nsenter -t {pid} -U -m --preserve-credentials "
    machine.succeed(dedans + f"test -S {x}/bus", dedans + f"touch {x}/igor/x /home/user/.config/igor/x")
    machine.fail(dedans + f"ls {x}/igor-cloisons/prise")
    machine.fail(dedans + f"ls {x}/libvirt/prise")
    machine.fail(dedans + "ls /home/user/secret")
    machine.fail(dedans + "touch /var/tmp/../x")
  '';
}).driver

# L'encart « empreinte ou mot de passe », sous un VRAI polkit et un vrai PAM : le vrai module autorisation.nix, la vraie
# surcouche, un compositeur sans écran. On tape un mauvais mot de passe, le bon, Échap ; puis on tue l'encart.
#   nix build --impure -f nixos/essai-autorisation.nix --arg pkgs 'import (builtins.getFlake (toString ./.)).inputs.nixpkgs { system = "x86_64-linux"; }' -o /tmp/essai-auto && /tmp/essai-auto/bin/nixos-test-driver -o /tmp
# Quelques minutes sans KVM. Aucun lecteur d'empreintes ici : le doigt reste à essayer sur le portable.
{ pkgs }:
(pkgs.testers.runNixOSTest {
  name = "igor-autorisation";
  nodes.machine = { lib, pkgs, ... }: {
    imports = [ ./autorisation.nix ];
    options.igor = {
      bureau = lib.genAttrs [ "enable" "utilisateur" "surcouche" ] (_: lib.mkOption { type = lib.types.anything; });
      tunnel.enable = lib.mkOption { type = lib.types.bool; };
    };
    config = {
      igor = { bureau = { enable = true; utilisateur = "moi"; surcouche = ../surcouche; }; tunnel.enable = true; };
      users.users.moi = { isNormalUser = true; uid = 1000; password = "motjuste"; extraGroups = [ "wheel" ]; };
      services.getty.autologinUser = "moi";
      security.polkit.enable = true;
      fonts.packages = [ pkgs.barlow pkgs.rubik ];
      environment.systemPackages = [ pkgs.sway pkgs.wtype pkgs.grim ];
      # systemd et systemctl n'attendent polkit que 25 secondes chacun : trop court pour cette machine sans KVM, où tout est lent.
      systemd.settings.Manager.ManagerEnvironment = lib.mkForce "PATH=${lib.makeBinPath [ pkgs.e2fsprogs pkgs.util-linux ]} SYSTEMD_BUS_TIMEOUT=180s";
      systemd.services.igor-tunnel-pause.serviceConfig.ExecStart = "${pkgs.coreutils}/bin/sleep infinity";
      systemd.user.services.sway = {
        environment = { WLR_BACKENDS = "headless"; WLR_RENDERER = "pixman"; WLR_LIBINPUT_NO_DEVICES = "1"; };
        serviceConfig.ExecStart = "${lib.getExe pkgs.sway} -c ${pkgs.writeText "sway.conf" "output HEADLESS-1 resolution 1280x720\n"}";
      };
      virtualisation = { memorySize = 1500; cores = 2; };
    };
  };
  testScript = ''
    machine.wait_for_unit("multi-user.target", timeout=600)
    machine.wait_until_succeeds("loginctl list-sessions | grep tty1", timeout=300)
    env = "XDG_RUNTIME_DIR=/run/user/1000 WAYLAND_DISPLAY=wayland-1 "
    u = "setpriv --reuid 1000 --regid 100 --init-groups env HOME=/home/moi " + env
    machine.succeed(u + "systemctl --user start sway")
    machine.wait_until_succeeds("test -S /run/user/1000/wayland-1", timeout=120)
    machine.succeed(u + "systemctl --user set-environment WAYLAND_DISPLAY=wayland-1 QT_QUICK_BACKEND=software QT_QPA_PLATFORM=wayland IGOR_SANS_ANIMATION=1")
    machine.succeed(u + "systemctl --user start igor-autorisation")
    machine.sleep(15)      # sans polkit, l'encart s'arrête en échec au bout de 10 s
    machine.succeed(u + "systemctl --user is-active igor-autorisation")

    def demander():
        machine.succeed(u + "systemd-run --user --collect --unit=demande --setenv=SYSTEMD_BUS_TIMEOUT=180s /run/current-system/sw/bin/systemctl start igor-tunnel-pause")
    def image(nom):
        machine.succeed(u + "grim /tmp/" + nom)
        machine.copy_from_machine("/tmp/" + nom)
    def tape(*a):
        machine.succeed(u + "wtype -s 2000 -d 60 " + " ".join(a))      # sans l'attente, la première lettre se perd

    # Le mauvais mot de passe ne donne rien, l'encart reste ; le bon ouvre.
    demander(); machine.sleep(12); image("1-demande.png")
    tape("faux", "-k", "Return"); machine.sleep(10); image("2-faux.png")
    machine.fail("systemctl is-active igor-tunnel-pause")
    machine.succeed(u + "systemctl --user is-active demande")
    tape("motjuste", "-k", "Return")
    machine.wait_until_succeeds("systemctl is-active igor-tunnel-pause", timeout=60)
    machine.sleep(3); image("3-apres.png")
    # Échap : refusé, et rien n'est fait.
    machine.succeed("systemctl stop igor-tunnel-pause")
    demander(); machine.sleep(10); tape("-k", "Escape")
    machine.wait_until_fails(u + "systemctl --user is-active demande", timeout=60)
    machine.fail("systemctl is-active igor-tunnel-pause")
    # Aucun mot de passe dans un journal, ni dans le dossier de session.
    machine.fail("journalctl -b | grep -v nixos-test | grep -q motjuste")
    machine.fail("grep -rqs motjuste /run/user/1000/quickshell")
    # L'encart tué : l'agent de secours prend la place.
    machine.succeed(u + "systemctl --user kill -s KILL igor-autorisation")
    machine.wait_until_succeeds(u + "systemctl --user is-active hyprpolkitagent", timeout=60)
    print("ESSAI REUSSI")
  '';
}).driver

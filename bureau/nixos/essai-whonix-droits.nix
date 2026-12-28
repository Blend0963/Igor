# Le droit d'allumer, d'éteindre et de redémarrer la passerelle Whonix sans mot de passe, sous un VRAI systemd et un vrai
# polkit : la vraie règle et la vraie commande « igor-whonix » du module, sur des unités factices.
#   nix build --impure -f nixos/essai-whonix-droits.nix --arg flake 'builtins.getFlake (toString ./.)' -o /tmp/essai-droits && /tmp/essai-droits/bin/nixos-test-driver
# Il existe parce que l'arrêt de plusieurs unités d'un coup était refusé (jusqu'à la 0.119.1).
{ flake }:
let
  pkgs = import flake.inputs.nixpkgs { system = "x86_64-linux"; };
  vrai = (flake.nixosConfigurations.exemple.extendModules { modules = [ { igor.portable.whonix.enable = true; } ]; }).config;
  compte = vrai.igor.bureau.utilisateur;
  whonix = pkgs.lib.findFirst (p: (p.name or "") == "igor-whonix") null vrai.environment.systemPackages;
in
(pkgs.testers.runNixOSTest {
  name = "igor-whonix-droits";
  nodes.machine = { pkgs, ... }: {
    users.users.${compte} = { isNormalUser = true; uid = 1000; password = "x"; };
    services.getty.autologinUser = compte;
    environment.systemPackages = [ whonix ];
    security.polkit = { enable = true; extraConfig = vrai.security.polkit.extraConfig; };
    systemd.services = pkgs.lib.genAttrs [ "igor-whonix-passerelle" "igor-whonix-poste-1" "igor-whonix-modele" "autre" ]
      (_: { serviceConfig.ExecStart = "${pkgs.coreutils}/bin/sleep infinity"; });
  };
  testScript = ''
    machine.wait_for_unit("multi-user.target", timeout=600)
    machine.wait_until_succeeds("loginctl list-sessions | grep tty1", timeout=600)
    machine.succeed("d=$(grep -o '/[^ ]*/passerelle.qcow2' ${whonix}/bin/igor-whonix | head -1); mkdir -p $(dirname $d); touch $d")
    # Comme la surcouche : depuis la session du compte, sans terminal ni demande de mot de passe possible.
    moi = "XDG_RUNTIME_DIR=/run/user/1000 setpriv --reuid 1000 --regid 100 --init-groups systemd-run --user --wait --pipe -- /run/current-system/sw/bin/"
    p, j = "igor-whonix-passerelle.service", "igor-whonix-poste-1.service"
    def tourne(u): return machine.succeed(f"systemctl show -P MainPID {u}").strip()
    machine.succeed(moi + "igor-whonix demarrer", f"systemctl is-active {p}")
    machine.succeed(moi + f"systemctl start {j}")
    avant = tourne(p)
    machine.succeed(moi + "igor-whonix redemarrer", f"systemctl is-active {p}")
    assert tourne(p) != avant, "la passerelle n'a pas redémarré"
    machine.fail(f"systemctl is-active {j}")
    machine.succeed(moi + "igor-whonix arreter")
    machine.fail(f"systemctl is-active {p}")
    # Rien d'autre ne s'ouvre.
    for refuse in ["start igor-whonix-modele.service", "start autre.service", f"mask {p}"]:
        machine.fail(moi + "systemctl --no-ask-password " + refuse)
    print("ESSAI REUSSI")
  '';
}).driver

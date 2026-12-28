# Ce que Hyprland fait de certaines fenêtres : le liseré de couleur de ce qui est isolé, la netteté des logiciels X11,
# et le copier-coller du navigateur isolé au clavier. Rend un morceau de la configuration (inclus par hyprland.nix).
{ config, lib, pkgs }:

let
  p = config.igor.portable;
  q = builtins.toJSON;
  hyprctl = "${config.programs.hyprland.package}/bin/hyprctl";

  # Le liseré : une couleur par sorte de cloison. C'est le bureau qui le dessine, autour de la fenêtre : ce qui tourne
  # dedans ne peut ni l'enlever ni en changer. Le nom des fenêtres vient de même du dehors (cage, la visionneuse).
  # Il ne prouve rien dans l'autre sens : un programme de votre session peut prendre l'un de ces noms.
  liseres =
    lib.optional p.navigateurIsole.enable { nom = "navigateur-isole"; classe = "igor-navigateur-isole"; couleur = "9fcf9a"; }
    ++ lib.optional p.machineJetable.enable { nom = "machine-jetable"; classe = "igor-machine-jetable"; couleur = "e5323b"; }
    ++ lib.optional p.whonix.enable { nom = "whonix"; classe = "[.]?(remote-viewer|virt-viewer)(-wrapped)?"; couleur = "f0bd63"; }
    ++ lib.optional p.machines.enable { nom = "machines"; classe = "(org[.]gnome[.]Boxes|gnome-boxes)"; couleur = "ece7de"; };
  epaisseur = 3;

  # Les logiciels X11 dessinent avec tous les points de l'écran (« force_zero_scaling », plus bas) ; ceci leur dit de
  # combien agrandir. La plupart (Chromium, Electron, Qt) le lisent en
  # s'ouvrant ; GTK n'agrandit que ses textes. Plusieurs écrans : le plus agrandi.
  echelleX11 = pkgs.writeShellScript "igor-x11-echelle" ''
    export LC_ALL=C
    [ -n "''${DISPLAY:-}" ] || exit 0
    ppp="$(${pkgs.coreutils}/bin/timeout 5 ${hyprctl} monitors -j 2> /dev/null | ${pkgs.jq}/bin/jq -r '[.[].scale | numbers] | max * 96 | round' 2> /dev/null)" || exit 0
    case "$ppp" in ""|*[!0-9]*|?????*) exit 0 ;; esac
    [ "$ppp" -ge 96 ] && [ "$ppp" -le 384 ] || exit 0
    printf 'Xft.dpi: %s\n' "$ppp" | ${pkgs.coreutils}/bin/timeout 10 ${pkgs.xrdb}/bin/xrdb -merge -nocpp -
  '';
in
''
  ---------------------------------------------------------------- ce qui est isolé porte un liseré de couleur
  ${lib.concatMapStrings (l: ''
  sur("liseré (${l.nom})", function()
    hl.window_rule({ name = "igor-lisere-${l.nom}", match = { class = "^${l.classe}$" }, border_size = ${toString epaisseur}, border_color = "rgb(${l.couleur})" })
  end)
  '') liseres}
  ${lib.optionalString config.igor.bureau.x11Net ''
  ---------------------------------------------------------------- les logiciels X11 nets sur un écran agrandi
  sur("logiciels X11 nets", function()
    hl.config({ xwayland = { force_zero_scaling = true } })
    hl.on("hyprland.start", function() hl.exec_cmd(${q "${echelleX11}"}) end)
    hl.on("monitor.layout_changed", function() hl.exec_cmd(${q "${echelleX11}"}) end)
  end)
  ''}
  ${lib.optionalString (p.navigateurIsole.enable && p.navigateurIsole.pressePapiers) ''
  ---------------------------------------------------------------- le copier-coller du navigateur isolé
  -- Un seul raccourci, toujours vers « l'autre côté » : depuis le navigateur isolé vers le bureau, sinon l'inverse.
  hl.bind("SUPER + SHIFT + C", function()
    local ok, f = pcall(hl.get_active_window)
    if not ok or not f then -- dans le doute, rien ne part
      hl.exec_cmd(${q "${pkgs.libnotify}/bin/notify-send -a Igor 'Navigateur isolé' 'Rien de copié : cliquez avant dans une fenêtre.'"})
    elseif f.class == "igor-navigateur-isole" then
      hl.exec_cmd(${q "${p.cloisons.commandes.pressePapiers}/bin/igor-navigateur-presse-papiers depuis"})
    else
      hl.exec_cmd(${q "${p.cloisons.commandes.pressePapiers}/bin/igor-navigateur-presse-papiers vers"})
    end
  end)
  ''}
''

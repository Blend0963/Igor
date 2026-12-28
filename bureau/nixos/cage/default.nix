# « cage », le petit compositeur du navigateur isolé (cloisons.nix), qui sait dessiner à l'échelle de l'écran.
#
# Tel quel, wlroots dessine toujours une fenêtre à l'échelle 1 : sur un écran agrandi (1,5 par exemple), le bureau
# étire l'image et tout est flou. La retouche (deux petits fichiers .patch, à côté) lit IGOR_ECHELLE : la fenêtre est
# dessinée avec assez de points, et le bureau la montre à sa taille. Sans IGOR_ECHELLE, rien ne change.
# IGOR_POINTS : la fenêtre a toujours assez de points, mais ce qu'elle montre n'est pas prévenu de l'agrandissement
# (la machine jetable : QEMU montre les points de la machine un pour un, et c'est la machine qui agrandit).
# IGOR_NOM_FENETRE : le nom de la fenêtre pour le bureau (« wlroots » sinon).
#
# Écrite pour wlroots 0.20. Avec une autre version, la construction s'arrête : sans la retouche, la fenêtre perdrait son
# nom, donc son liseré, et le raccourci de copier-coller partirait toujours dans le même sens.
{ lib, cage, wlroots_0_20 ? null }:
let
  wlroots = wlroots_0_20.overrideAttrs (o: { patches = (o.patches or [ ]) ++ [ ./wlroots-echelle.patch ]; });
in
if wlroots_0_20 == null || !((cage.override.__functionArgs or { }) ? wlroots_0_20) then
  throw "bureau/nixos/cage : cage n'utilise plus wlroots 0.20, les retouches sont à refaire pour la nouvelle version."
else (cage.override { wlroots_0_20 = wlroots; }).overrideAttrs (o: { patches = (o.patches or [ ]) ++ [ ./cage-echelle.patch ]; })

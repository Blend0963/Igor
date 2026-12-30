# igor-terminal : le petit pont C vers QTermWidget, et ses couleurs. Compilé avec la même Qt que le reste de la fenêtre.
{ stdenv, qt6, lxqt }:
stdenv.mkDerivation {
  name = "igor-terminal-1";
  src = builtins.path { path = ./.; name = "igor-terminal-source"; };
  buildInputs = [ qt6.qtbase lxqt.qtermwidget ];
  dontWrapQtApps = true;
  buildPhase = ''
    runHook preBuild
    $CXX -std=c++20 -O2 -Wall -Wextra -Werror=return-type -shared -fPIC igor_terminal.cpp -o libigor-terminal.so \
      -I${qt6.qtbase}/include/QtCore -I${qt6.qtbase}/include/QtGui -I${qt6.qtbase}/include/QtWidgets \
      -I${qt6.qtbase}/include -I${lxqt.qtermwidget}/include/qtermwidget6 \
      -L${lxqt.qtermwidget}/lib -L${qt6.qtbase}/lib -lqtermwidget6 -lQt6Widgets -lQt6Gui -lQt6Core
    runHook postBuild
  '';
  installPhase = ''
    install -Dm444 libigor-terminal.so $out/lib/libigor-terminal.so
    install -Dm444 Igor.colorscheme $out/couleurs/Igor.colorscheme
  '';
}

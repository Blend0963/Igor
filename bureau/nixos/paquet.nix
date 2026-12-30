# Le paquet du service : le code Python de bureau/igor_bureau, tel quel.
# Les outils qu'il appelle sont mis dans son PATH ; s'il en manque un, la valeur manque, le service continue.
{ lib, python3Packages, libnotify, iw, pipewire, pulseaudio, systemd, zenity, mpv, mpvScripts }:

python3Packages.buildPythonApplication {
  pname = "igor-bureau";
  version = "0.1.0";
  pyproject = true;

  # Seulement le code et sa description : ni les essais, ni le module NixOS, ni la surcouche.
  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [ ../pyproject.toml ../igor_bureau ];
  };

  build-system = [ python3Packages.setuptools ];
  dependencies = [ python3Packages.cryptography ];

  makeWrapperArgs = [
    "--prefix" "PATH" ":"
    (lib.makeBinPath [
      libnotify # notify-send : montrer les notifications d'Igor
      iw # le Wi-Fi de la maison
      pulseaudio # pactl : savoir si le micro sert (parle à PipeWire)
      pipewire # pw-play : Igor à voix haute (parole.py)
      zenity # le choix d'un fichier à joindre (igor-bureau joindre)
      systemd # loginctl : verrouiller la session, lire son état
      mpv # ce PC est une enceinte de la maison : il joue le son que lui envoie Igor (enceinte_mpv.py)
    ])
    # Les commandes multimédia du bureau (MPRIS) pour ce lecteur-là.
    "--set" "IGOR_MPV_MPRIS" "${mpvScripts.mpris}/share/mpv/scripts/mpris.so"
  ];

  # Les essais se lancent depuis le dépôt (python3 -m pytest -q bureau/tests), pas pendant la construction.
  doCheck = false;
  # On importe aussi un sous-paquet : si l'empaquetage oubliait « igor_bureau.pages », la construction échouerait
  # ici au lieu de laisser le service planter au démarrage (ModuleNotFoundError à l'appairage).
  pythonImportsCheck = [ "igor_bureau" "igor_bureau.pages" ];

  meta = {
    description = "Igor sur le PC : le service de session, la commande igor et l'appairage";
    mainProgram = "igor";
    platforms = lib.platforms.linux;
  };
}

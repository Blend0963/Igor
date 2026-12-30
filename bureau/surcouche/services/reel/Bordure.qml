import QtQuick
import Quickshell

// La bordure de la fenêtre active, par « igor-bordure » (nixos/outils.nix) : six chiffres, ou « rendre ». Le programme garde ce qu'il
// a trouvé avant d'y toucher et le remet ; s'il n'y a rien à rendre, il ne fait rien (donc sans risque au démarrage, après un arrêt brutal).
Item {
    id: bordure
    property string couleur: ""
    function _dire() { Quickshell.execDetached(["igor-bordure", /^[0-9a-f]{6}$/.test(couleur) ? couleur : "rendre"]); }
    onCouleurChanged: retard.restart()
    Timer { id: retard; interval: 250; onTriggered: bordure._dire() }
    Component.onCompleted: _dire()
    Component.onDestruction: Quickshell.execDetached(["igor-bordure", "rendre"])
}

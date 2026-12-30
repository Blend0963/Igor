import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// Le fond d'écran d'Igor : le relief gris très sombre du croquis 223, sous toutes les fenêtres.
PanelWindow {
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    color: "#0e0e0e"
    mask: Region {}
    WlrLayershell.namespace: "igor-fond"
    WlrLayershell.layer: WlrLayer.Background
    Image {
        anchors.fill: parent
        source: "relief.jpg"
        fillMode: Image.PreserveAspectCrop
        sourceSize.width: 2880
        asynchronous: true
        smooth: true
    }
    // Au banc : une couleur unie à la place (IGOR_BANC_FOND), pour voir le verre devant une page blanche.
    Rectangle { anchors.fill: parent; visible: Theme.demo && (Quickshell.env("IGOR_BANC_FOND") || "") !== ""; color: visible ? "#" + Quickshell.env("IGOR_BANC_FOND") : "transparent" }
}

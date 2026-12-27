import QtQuick
import Quickshell
import Quickshell.Wayland

// Le fond d'écran d'Igor : le relief gris très sombre du croquis 223, sous toutes les fenêtres.
PanelWindow {
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    color: "#141414"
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
}

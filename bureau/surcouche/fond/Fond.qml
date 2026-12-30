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
    // Le bureau animé (croquis 239), éteint d'origine : par-dessus le fond, sous les fenêtres, un halo et le spectre à la couleur de la
    // pochette. Éteint, il ne reste rien, ni dessin ni calcul.
    Loader {
        anchors.fill: parent
        active: Musique.bureauAnime || opacity > 0.001
        opacity: Musique.bureauAnime ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.lent * 2 } }
        sourceComponent: Component { Item {
            component Halo: Rectangle {
                property color teinte: Musique.couleur
                Behavior on teinte { ColorAnimation { duration: Theme.lent * 3 } }
                gradient: Gradient { GradientStop { position: 0; color: "transparent" } GradientStop { position: 1; color: Qt.rgba(teinte.r, teinte.g, teinte.b, 0.34) } }
            }
            Halo { anchors.bottom: parent.bottom; width: parent.width; height: Math.min(520, parent.height * 0.6) }
            Barres {
                anchors.bottom: parent.bottom
                x: 4; width: parent.width - 8; height: Math.min(380, parent.height * 0.42)
                nombre: 96; large: true; opacity: 0.85
                bas: Musique.couleur; haut: "#22ffffff"
            }
        } }
    }
    // Au banc : une couleur unie à la place (IGOR_BANC_FOND), pour voir le verre devant une page blanche.
    Rectangle { anchors.fill: parent; visible: Theme.demo && (Quickshell.env("IGOR_BANC_FOND") || "") !== ""; color: visible ? "#" + Quickshell.env("IGOR_BANC_FOND") : "transparent" }
}

import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// L'indicateur du bas de l'écran : il apparaît quand le volume ou la luminosité change, puis s'efface seul.
// Il ne prend ni le clavier ni les clics.
PanelWindow {
    id: fenetre
    readonly property bool montre: Bureau.indicVisible
    readonly property bool volume: Bureau.indicGenre === "volume"
    readonly property real valeur: volume ? (Audio.muet ? 0 : Audio.volume) : Math.max(0, Ecran.luminosite)

    anchors { bottom: true }
    margins.bottom: 22
    implicitWidth: 300 + 96
    implicitHeight: 56 + 96
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    visible: montre || pilule.opacity > 0.001
    mask: Region {}
    WlrLayershell.namespace: "igor-indicateur"
    WlrLayershell.layer: WlrLayer.Overlay

    Item {
        id: pilule
        x: 48; y: 48
        width: 300; height: 56
        opacity: fenetre.montre ? 1 : 0
        property real decalage: fenetre.montre ? 0 : 12
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on decalage { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
        transform: Translate { y: pilule.decalage }

        Matiere { anchors.fill: parent; genre: "notif"; relief: "fort"; rayon: 28; contour: Qt.rgba(1, 1, 1, 0.12) }
        Icone { id: picto; x: 20; anchors.verticalCenter: parent.verticalCenter; taille: 20; couleur: Theme.texte; nom: !fenetre.volume ? "soleil" : Audio.muet ? "sonCoupe" : "son" }
        Jauge {
            anchors.left: picto.right; anchors.leftMargin: 14
            anchors.right: chiffre.left; anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            epaisseur: 8
            couleur: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.8)
            part: fenetre.valeur
        }
        Texte {
            id: chiffre
            anchors.right: parent.right; anchors.rightMargin: 20
            anchors.verticalCenter: parent.verticalCenter
            width: 44; horizontalAlignment: Text.AlignRight
            text: fenetre.volume && Audio.muet ? "muet" : Math.round(fenetre.valeur * 100) + " %"
            font.family: Theme.chiffres; font.pixelSize: 13; font.weight: Font.Medium
        }
    }
}

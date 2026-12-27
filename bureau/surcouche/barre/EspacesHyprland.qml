import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.services

// Les espaces de travail : le seul endroit de la surcouche qui parle à Hyprland. Chargé seulement quand
// Hyprland tourne (voir Barre.qml) ; ailleurs, c'est EspacesInertes.qml.
Row {
    id: espaces
    property string ecran: ""          // le nom de l'écran de cette barre
    spacing: 7

    // Les panneaux s'ouvrent sur l'écran qui a le clavier.
    Binding { target: Bureau; property: "ecran"; value: Hyprland.focusedMonitor ? Hyprland.focusedMonitor.name : "" }

    Repeater {
        model: Hyprland.workspaces.values.filter(e => e.id > 0 && (!e.monitor || e.monitor.name === espaces.ecran))
        Item {
            id: point
            required property var modelData
            anchors.verticalCenter: parent.verticalCenter
            width: forme.width; height: 20
            Rectangle {
                id: forme
                anchors.verticalCenter: parent.verticalCenter
                width: point.modelData.active ? 22 : 7; height: 7; radius: 3.5
                color: point.modelData.active ? Theme.texte : point.modelData.urgent ? Theme.rouge : zone.containsMouse ? Theme.doux : Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.34)
                Behavior on width { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
                Behavior on color { ColorAnimation { duration: Theme.court } }
            }
            MouseArea { id: zone; anchors.fill: parent; anchors.margins: -3; hoverEnabled: true; onClicked: point.modelData.activate() }
        }
    }
}

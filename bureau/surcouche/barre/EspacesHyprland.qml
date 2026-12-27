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
    spacing: 6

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
                width: point.modelData.active ? 26 : 8; height: 8; radius: 4
                color: point.modelData.active ? Theme.texte : point.modelData.urgent ? Theme.rouge : zone.containsMouse ? Theme.doux : Theme.muet
                Behavior on width { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
                Behavior on color { ColorAnimation { duration: Theme.court } }
            }
            MouseArea { id: zone; anchors.fill: parent; anchors.margins: -3; hoverEnabled: true; onClicked: point.modelData.activate() }
        }
    }
}

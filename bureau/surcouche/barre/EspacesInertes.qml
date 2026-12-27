import QtQuick
import qs
import qs.services

// Le repli hors de Hyprland : rien à montrer (ou les points fictifs du croquis, en démonstration).
Row {
    spacing: 6
    visible: Theme.demo
    Repeater {
        model: Theme.demo ? Demo.espaces : []
        Rectangle {
            required property bool modelData
            anchors.verticalCenter: parent.verticalCenter
            width: modelData ? 26 : 8; height: 8; radius: 4
            color: modelData ? Theme.texte : Theme.muet
        }
    }
}

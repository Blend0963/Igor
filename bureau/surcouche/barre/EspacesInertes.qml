import QtQuick
import qs
import qs.services

// Le repli hors de Hyprland : rien à montrer (ou les points fictifs du croquis, en démonstration).
Row {
    spacing: 7
    visible: Theme.demo
    Repeater {
        model: Theme.demo ? Demo.espaces : []
        Rectangle {
            required property bool modelData
            anchors.verticalCenter: parent.verticalCenter
            width: modelData ? 22 : 7; height: 7; radius: 3.5
            color: modelData ? Theme.texte : Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.34)
        }
    }
}

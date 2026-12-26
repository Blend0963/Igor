import QtQuick
import qs

// Une pastille de la barre : un pictogramme et quelques mots. ton : "" (doux), "ambre", "vert", "clair".
Item {
    id: pastille
    property string icone: ""
    property string texte: ""
    property string ton: ""
    signal active()

    readonly property color _couleur: ton === "ambre" ? Theme.ambreClair : ton === "vert" ? Theme.vertClair : ton === "clair" ? Theme.texte : Theme.doux
    height: 30
    width: rang.width + 22
    opacity: zone.pressed ? 0.7 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }

    Rectangle {
        anchors.fill: parent
        radius: 15
        visible: pastille.ton === "ambre" || zone.containsMouse
        color: pastille.ton === "ambre" ? Qt.rgba(226 / 255, 169 / 255, 74 / 255, 0.14) : Qt.rgba(1, 1, 1, 0.05)
        border.width: pastille.ton === "ambre" ? 1 : 0
        border.color: Qt.rgba(226 / 255, 169 / 255, 74 / 255, 0.35)
        antialiasing: true
    }
    Row {
        id: rang
        anchors.centerIn: parent
        spacing: 7
        Icone { nom: pastille.icone; taille: 15; couleur: pastille._couleur; anchors.verticalCenter: parent.verticalCenter }
        Texte {
            text: pastille.texte
            color: pastille._couleur
            font.family: Theme.chiffres
            font.pixelSize: 13
            font.weight: Font.Medium
            anchors.verticalCenter: parent.verticalCenter
        }
    }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: pastille.active() }
}

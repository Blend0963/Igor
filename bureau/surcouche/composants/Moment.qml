import QtQuick
import qs

// Une chose datée : l'heure (et la fin dessous), un trait de couleur, un titre et une ligne de détail.
Item {
    id: moment
    property string de: ""
    property string a: ""
    property string titre: ""
    property string detail: ""
    property color couleur: Theme.ambre
    height: 62
    Column {
        anchors.verticalCenter: parent.verticalCenter
        width: 62
        Texte { width: parent.width; text: moment.de; font.pixelSize: 15; font.weight: Font.Medium }
        Texte { visible: text !== ""; width: parent.width; text: moment.a; color: Theme.doux; font.pixelSize: 14 }
    }
    Rectangle { x: 70; anchors.verticalCenter: parent.verticalCenter; width: 3; height: 38; radius: 1.5; antialiasing: true; color: moment.couleur }
    Column {
        x: 87; width: parent.width - x
        anchors.verticalCenter: parent.verticalCenter
        Texte { width: parent.width; text: moment.titre; font.pixelSize: 16; font.weight: Font.Medium }
        Texte { visible: text !== ""; width: parent.width; text: moment.detail; color: Theme.doux; font.pixelSize: 14 }
    }
}

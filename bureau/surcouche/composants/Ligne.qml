import QtQuick
import qs

// Une ligne de carte : un point d'état facultatif, un titre, un détail dessous, et à droite un texte ou
// n'importe quel objet (bouton, interrupteur). Un filet la sépare de la précédente.
Item {
    id: ligne
    property string titre: ""
    property string detail: ""
    property string droite: ""
    property string point: ""          // "", "vert", "ambre", "eteint"
    property bool filet: true
    default property alias contenu: fin.data

    implicitHeight: Math.max(42, textes.height + 12)
    height: implicitHeight
    Rectangle { visible: ligne.filet; width: parent.width; height: 1; color: Theme.ligne }
    Rectangle {
        id: pt
        visible: ligne.point !== ""
        width: 9; height: 9; radius: 4.5
        anchors.verticalCenter: parent.verticalCenter
        color: ligne.point === "vert" ? Theme.vert : ligne.point === "ambre" ? Theme.ambre : Theme.muet
    }
    Column {
        id: textes
        anchors.left: parent.left
        anchors.leftMargin: pt.visible ? 23 : 0
        anchors.right: fin.left
        anchors.rightMargin: 10
        anchors.verticalCenter: parent.verticalCenter
        Texte { width: parent.width; text: ligne.titre; font.weight: Font.Medium }
        Texte { width: parent.width; text: ligne.detail; color: Theme.doux; font.pixelSize: 13.5; visible: text !== "" }
    }
    Row {
        id: fin
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8
        Texte { visible: ligne.droite !== ""; text: ligne.droite; color: Theme.doux; font.pixelSize: 13.5; anchors.verticalCenter: parent.verticalCenter }
    }
}

import QtQuick
import qs

// Une zone d'un panneau (croquis 227) : un titre, un mot à droite, et son contenu dessous.
Item {
    id: zone
    property string titre: ""
    property string droite: ""
    property real bord: 20
    readonly property real tete: 50
    readonly property real place: height - 2 * bord - tete          // la hauteur offerte au contenu
    property alias aDroite: fin.data
    default property alias contenu: interieur.data
    Matiere { anchors.fill: parent; genre: "zone"; rayon: 24 }
    Texte { x: zone.bord; y: zone.bord; height: 36; verticalAlignment: Text.AlignVCenter; width: zone.width - 2 * zone.bord - fin.width - 10; text: zone.titre; font.pixelSize: 19; font.weight: Font.Medium }
    Row {
        id: fin
        anchors.right: parent.right; anchors.rightMargin: zone.bord
        y: zone.bord; height: 36
        spacing: 10
        Texte { visible: text !== ""; anchors.verticalCenter: parent.verticalCenter; text: zone.droite; color: Theme.doux; font.pixelSize: 15 }
    }
    Item { id: interieur; x: zone.bord; y: zone.bord + zone.tete; width: zone.width - 2 * zone.bord; height: zone.place }
}

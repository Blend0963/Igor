import QtQuick
import qs

// Une tuile : un pictogramme, un nom, un état. Allumée, elle prend l'ambre.
//   enLigne : pictogramme à gauche du texte (réglages rapides) ; sinon au-dessus (volet).
Item {
    id: tuile
    property string icone: ""
    property string nom: ""
    property string detail: ""
    property bool allumee: false
    property bool enLigne: false
    property bool inerte: false       // montre un état, ne se presse pas
    signal active()

    height: enLigne ? 64 : 78
    scale: zone.pressed && !inerte ? 0.975 : 1
    Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }

    Matiere {
        anchors.fill: parent
        genre: tuile.allumee ? "ambre" : "bosse"
        rayon: Theme.rayonTuile
        enfonce: zone.pressed && !tuile.inerte ? 1 : 0
    }
    Rectangle {
        anchors.fill: parent
        radius: Theme.rayonTuile
        color: "white"
        opacity: zone.containsMouse && !tuile.inerte ? 0.035 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.court } }
    }
    Icone {
        id: picto
        nom: tuile.icone
        taille: 20
        couleur: tuile.allumee ? Theme.ambreClair : Theme.doux
        x: 14
        y: tuile.enLigne ? (tuile.height - height) / 2 : 12
    }
    Column {
        x: tuile.enLigne ? 46 : 14
        width: tuile.width - x - 10
        y: tuile.enLigne ? (tuile.height - height) / 2 : tuile.height - height - 9
        spacing: tuile.enLigne ? 1 : 0
        Texte { width: parent.width; text: tuile.nom; font.pixelSize: 14.5; font.weight: Font.Medium; color: tuile.allumee ? Theme.ambreClair : Theme.texte }
        Texte { width: parent.width; text: tuile.detail; font.pixelSize: tuile.enLigne ? 12.5 : 13; color: tuile.allumee && !tuile.enLigne ? Theme.ambreClair : Theme.doux; visible: text !== "" }
    }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: if (!tuile.inerte) tuile.active() }
}

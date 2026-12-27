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
    property bool attend: false       // une action est en cours : la tuile pâlit
    property bool choisie: false      // sa glissière est montrée sous la rangée
    signal active()
    signal appuiLong()                // appui maintenu ou clic droit

    property bool grande: false       // un nom long : il tient sur deux lignes, la tuile est plus haute
    height: enLigne ? 64 : grande ? 96 : 78
    opacity: attend ? 0.6 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }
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
        Texte {
            width: parent.width; text: tuile.nom; font.pixelSize: 14; font.weight: Font.Medium; color: tuile.allumee ? Theme.ambreClair : Theme.texte
            wrapMode: tuile.grande ? Text.WordWrap : Text.NoWrap; maximumLineCount: tuile.grande ? 2 : 1; lineHeight: tuile.grande ? 0.95 : 1
        }
        Texte { width: parent.width; text: tuile.detail; font.pixelSize: tuile.enLigne ? 12 : 13; color: tuile.allumee && !tuile.enLigne ? Theme.ambreClair : Theme.doux; visible: text !== "" }
    }
    Rectangle {
        visible: tuile.choisie
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom; anchors.bottomMargin: -7
        width: 18; height: 3; radius: 1.5
        color: tuile.allumee ? Theme.ambreClair : Theme.doux
    }
    MouseArea {
        id: zone
        property bool long_: false
        anchors.fill: parent; hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onPressed: long_ = false
        onPressAndHold: if (!tuile.inerte) { long_ = true; tuile.appuiLong(); }
        onClicked: mouse => {
            if (tuile.inerte || long_) return;
            if (mouse.button === Qt.RightButton) tuile.appuiLong(); else tuile.active();
        }
    }
}

import QtQuick
import qs

// Une tuile de la pièce (volet) : un pictogramme et un interrupteur, un nom, un état. Allumée, elle prend l'ambre de la maison.
Item {
    id: tuile
    property string icone: ""
    property string nom: ""
    property string detail: ""
    property bool allumee: false
    property bool inerte: false       // montre un état, ne se presse pas
    property bool attend: false       // une action est en cours : la tuile pâlit
    property bool choisie: false      // sa glissière est montrée sous la rangée
    property bool grande: false       // un nom long : il tient sur deux lignes, la tuile est plus haute
    signal active()
    signal appuiLong()                // appui maintenu ou clic droit

    readonly property color encre: Theme.texte
    height: grande ? 128 : 112
    opacity: attend ? 0.55 : 1
    scale: zone.pressed && !inerte ? 0.98 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }
    Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }

    Matiere { anchors.fill: parent; genre: tuile.allumee ? "ambreDoux" : ""; rayon: Theme.rayonTuile; survol: zone.containsMouse && !tuile.inerte; presse: zone.pressed && !tuile.inerte }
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
    Icone { nom: tuile.icone; taille: 22; trait: 1.5; couleur: tuile.allumee ? Theme.ambreClair : tuile.encre; x: 13; y: 14 }
    Interrupteur { visible: !tuile.inerte; anchors.right: parent.right; anchors.rightMargin: 12; y: 13; allume: tuile.allumee; actif: true; onBascule: tuile.active() }
    Column {
        x: 14
        width: tuile.width - 24
        y: tuile.height - height - 12
        Texte {
            width: parent.width; text: tuile.nom; font.pixelSize: 15; font.weight: Font.Medium; color: tuile.encre
            wrapMode: tuile.grande ? Text.WordWrap : Text.NoWrap; maximumLineCount: tuile.grande ? 2 : 1; lineHeight: tuile.grande ? 0.95 : 1
        }
        Texte { width: parent.width; text: tuile.detail; font.pixelSize: 14; color: Theme.doux; visible: text !== "" }
    }
    Rectangle {
        opacity: tuile.choisie ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.moyen } }
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom; anchors.bottomMargin: -7
        width: 18; height: 3; radius: 1.5
        color: tuile.allumee ? Theme.ambre : Theme.doux
    }
}

import QtQuick
import qs
import qs.composants
import qs.services

// Ce qui joue, dans la barre : la pochette, quatre barres de spectre, le titre. Absente sans musique. Clic du milieu : pause ; molette : rien.
Item {
    id: pastille
    property real place: 400               // la largeur libre, jusqu'aux signes de droite
    signal active()
    readonly property bool presente: Musique.present
    property real _ouverte: presente ? 1 : 0
    property string _titre: ""             // le dernier titre, gardé le temps de se refermer
    readonly property string _nouveau: Musique.titre
    on_NouveauChanged: if (_nouveau !== "") _titre = _nouveau
    Behavior on _ouverte { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
    height: 30
    width: Math.round(_ouverte * (rang.width + 17))
    visible: _ouverte > 0.001 && place > 60
    opacity: _ouverte * (zone.pressed ? 0.6 : Musique.joue ? 1 : 0.7)
    clip: _ouverte < 1

    Matiere { anchors.fill: parent; genre: "rien"; rayon: 15; survol: zone.containsMouse || Musique.ouverte }
    Row {
        id: rang
        x: 4
        anchors.verticalCenter: parent.verticalCenter
        spacing: 10
        Pochette { width: 22; height: 22; rayon: 7; source: Musique.pochette; anchors.verticalCenter: parent.verticalCenter }
        Barres { width: 22; height: 16; anchors.verticalCenter: parent.verticalCenter }
        Texte { text: pastille._titre; width: Math.min(implicitWidth, 210, Math.max(0, pastille.place - 82)); visible: width > 24; font.pixelSize: 14; anchors.verticalCenter: parent.verticalCenter }
    }
    MouseArea {
        id: zone
        anchors.fill: parent; hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
        onClicked: mouse => { if (mouse.button === Qt.LeftButton) pastille.active(); else Musique.basculer(); }
    }
}

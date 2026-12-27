import QtQuick
import qs

// Un signe de la barre : un pictogramme, et quelques mots seulement quand il y a quelque chose à dire.
// ton : "" (clair), "ambre", "vert", "rouge".
Item {
    id: pastille
    property string icone: ""
    property string fond: ""          // un second pictogramme, pâle, dessous (les arcs éteints du signal)
    property string texte: ""
    property string ton: ""
    property bool eteint: false
    signal active()
    signal autre()      // clic du milieu ou clic droit
    signal molette(real sens)

    readonly property color _couleur: ton === "rouge" ? Theme.rougeClair : ton === "ambre" ? Theme.ambreClair : ton === "vert" ? Theme.vert : Theme.texte
    height: 30
    width: rang.width + 14
    opacity: zone.pressed ? 0.6 : eteint ? 0.45 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }

    Matiere { anchors.fill: parent; genre: "rien"; rayon: 15; survol: zone.containsMouse }
    Row {
        id: rang
        anchors.centerIn: parent
        spacing: 7
        Item {
            width: 19; height: 19
            anchors.verticalCenter: parent.verticalCenter
            Icone { taille: 19; nom: pastille.fond; couleur: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.3) }
            Icone { taille: 19; nom: pastille.icone; couleur: pastille._couleur }
        }
        Texte { visible: text !== ""; text: pastille.texte; color: pastille._couleur; font.pixelSize: 14; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
    }
    MouseArea {
        id: zone; anchors.fill: parent; hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        onClicked: mouse => { if (mouse.button === Qt.LeftButton) pastille.active(); else pastille.autre(); }
        onWheel: wheel => { if (wheel.angleDelta.y !== 0) pastille.molette(wheel.angleDelta.y > 0 ? 1 : -1); }
    }
}

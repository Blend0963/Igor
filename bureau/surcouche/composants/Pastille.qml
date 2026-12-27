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
    property bool souffle: false      // son signe respire tant que quelque chose est en cours (jamais sans fin)
    property bool presente: true      // elle s'ouvre et se referme dans la barre au lieu de surgir
    signal active()
    signal autre()      // clic du milieu ou clic droit
    signal molette(real sens)

    readonly property color _couleur: ton === "rouge" ? Theme.rougeClair : ton === "ambre" ? Theme.ambreClair : ton === "vert" ? Theme.vert : Theme.texte
    height: 30
    width: presente ? rang.width + 14 : 0
    visible: presente || opacity > 0.001
    clip: width < rang.width + 14        // seulement le temps de s'ouvrir, ou de changer de mots
    opacity: !presente ? 0 : zone.pressed ? 0.6 : eteint ? 0.45 : 1
    Behavior on width { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
    Behavior on opacity { NumberAnimation { duration: Theme.court } }

    Matiere { anchors.fill: parent; genre: "rien"; rayon: 15; survol: zone.containsMouse }
    Row {
        id: rang
        x: 7
        anchors.verticalCenter: parent.verticalCenter
        spacing: 7
        Item {
            id: signe
            width: 19; height: 19
            anchors.verticalCenter: parent.verticalCenter
            SequentialAnimation on opacity {
                running: pastille.souffle && pastille.visible && Theme.animations; loops: Animation.Infinite
                onRunningChanged: if (!running) signe.opacity = 1
                NumberAnimation { to: 0.35; duration: 800; easing.type: Easing.InOutSine }
                NumberAnimation { to: 1; duration: 800; easing.type: Easing.InOutSine }
            }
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

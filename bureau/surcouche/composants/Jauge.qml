import QtQuick
import qs

// Une jauge fine : montre une part (0 à 1), ne se règle pas.
Item {
    id: jauge
    property real part: 0
    property real epaisseur: 8
    property color couleur: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.85)
    height: epaisseur
    Matiere { anchors.fill: parent; genre: "creux"; petit: true; rayon: height / 2 }
    Rectangle {
        height: parent.height
        radius: height / 2
        color: jauge.couleur
        width: Math.max(height, parent.width * Math.max(0, Math.min(1, jauge.part)))
        visible: jauge.part > 0
        Behavior on width { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
    }
}

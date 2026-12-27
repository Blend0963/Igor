import QtQuick
import qs

// Un panneau de verre qui apparaît par un court glissement avec fondu, et repart de même.
Item {
    id: panneau
    property bool ouvert: false
    property real rayon: Theme.rayonPanneau
    property real bord: 20
    property real glisse: -14          // d'où il vient, en points (négatif : du haut)
    property string genre: "verre"
    default property alias contenu: interieur.data
    readonly property alias interieur: interieur

    opacity: ouvert ? 1 : 0
    visible: opacity > 0.001
    property real decalage: ouvert ? 0 : glisse
    Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
    Behavior on decalage { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
    transform: Translate { y: panneau.decalage }

    Matiere { anchors.fill: parent; genre: panneau.genre; relief: "panneau"; rayon: panneau.rayon; contour: Qt.rgba(1, 1, 1, 0.11) }
    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onWheel: wheel => wheel.accepted = true }   // un clic dans le panneau ne le ferme pas
    Item { id: interieur; anchors.fill: parent; anchors.margins: panneau.bord }
}

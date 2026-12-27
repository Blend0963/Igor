import QtQuick
import qs

// Un interrupteur : allumé, il devient clair, comme les ronds des réglages.
Item {
    id: inter
    property bool allume: false
    property bool actif: true
    signal bascule()
    width: 40
    height: 22
    opacity: actif ? 1 : 0.4
    Rectangle {
        anchors.fill: parent
        radius: 11
        color: inter.allume ? Theme.plein : Theme.aplatFort
        Behavior on color { ColorAnimation { duration: Theme.moyen } }
    }
    Rectangle {
        y: 2
        x: inter.allume ? 20 : 2
        width: zone.pressed ? 20 : 18
        height: 18
        radius: 9
        color: inter.allume ? Theme.surPlein : Theme.texte
        Behavior on x { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on width { NumberAnimation { duration: Theme.court } }
    }
    MouseArea { id: zone; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; enabled: inter.actif; onClicked: inter.bascule() }
}

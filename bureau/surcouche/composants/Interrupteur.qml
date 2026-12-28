import QtQuick
import qs
import qs.relief

// Un interrupteur : une gorge et une bille en relief ; allumé, la gorge prend l'ambre.
Item {
    id: inter
    property bool allume: false
    property bool actif: true
    signal bascule()
    width: 42
    height: 25
    opacity: actif ? 1 : 0.4
    Relief {
        anchors.fill: parent
        rayon: 12.5; grain: 0.8; gorge: 1
        haute: inter.allume ? "#c98f33" : "#3d000000"
        basse: inter.allume ? "#e9b356" : "#3d000000"
        Behavior on haute { ColorAnimation { duration: Theme.moyen } }
        Behavior on basse { ColorAnimation { duration: Theme.moyen } }
    }
    Relief {
        y: 3
        x: inter.allume ? inter.width - width - 3 : 3
        width: zone.pressed ? 21 : 19
        height: 19
        rayon: 9.5; grain: 0.45; bosse: 1
        haute: inter.allume ? "#38342c" : "#fffaf0"
        basse: inter.allume ? "#15130e" : "#cfc9bd"
        Behavior on x { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on width { NumberAnimation { duration: Theme.court } }
        Behavior on haute { ColorAnimation { duration: Theme.moyen } }
        Behavior on basse { ColorAnimation { duration: Theme.moyen } }
    }
    MouseArea { id: zone; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; enabled: inter.actif; onClicked: inter.bascule() }
}

import QtQuick
import qs

// Les points des espaces de travail. Chaque espace a sa place fixe, qui s'ouvre et se referme en douceur : la liste n'est
// jamais redessinée d'un bloc (c'est ce qui faisait clignoter les points quand un espace naissait ou disparaissait).
//   etats : { numéro: { actif, urgent } }, seulement les espaces qui existent
Row {
    id: points
    property var etats: ({})
    property int places: 20
    signal choisi(int numero)

    Repeater {
        model: points.places
        Item {
            id: point
            required property int index
            readonly property int numero: index + 1
            readonly property var etat: points.etats[numero] || null
            readonly property bool actif: etat !== null && etat.actif
            readonly property bool urgent: etat !== null && etat.urgent
            // Un espace naissant passe par des états incomplets : il ne s'en va qu'après un court instant d'absence.
            property bool la: false
            onEtatChanged: suivre()
            Component.onCompleted: suivre()
            function suivre() { if (etat !== null) { depart.stop(); la = true; } else if (la && !depart.running) depart.start(); }
            Timer { id: depart; interval: 120; onTriggered: point.la = false }

            anchors.verticalCenter: parent.verticalCenter
            height: 20
            width: !la ? 0 : (actif ? 22 : 7) + 7          // le point et l'écart qui le suit
            opacity: la ? 1 : 0
            visible: la || opacity > 0.001
            Behavior on width { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
            Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
            Rectangle {
                anchors.verticalCenter: parent.verticalCenter
                width: Math.max(0, parent.width - 7); height: Math.min(7, width); radius: height / 2
                antialiasing: true
                color: point.actif ? Theme.texte : point.urgent ? Theme.rouge : zone.containsMouse ? Theme.doux : Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.34)
                Behavior on color { ColorAnimation { duration: Theme.moyen } }
            }
            MouseArea { id: zone; anchors.fill: parent; anchors.leftMargin: -3; anchors.rightMargin: 4; hoverEnabled: true; enabled: point.la; onClicked: points.choisi(point.numero) }
        }
    }
}

import QtQuick
import qs

// La pile de la barre (croquis 223) : une pilule qui se remplit, le chiffre dedans. En charge, elle est verte et un éclair
// tient à côté du chiffre, à l'intérieur. Ambre sous 20 %, rouge d'Igor sous 10 %.
// Elle a la hauteur du dessin des pictogrammes voisins (14 points) : ni plus grosse, ni plus lourde qu'eux.
Item {
    id: pile
    property int niveau: 0              // 0 à 100
    property bool enCharge: false
    readonly property real haut: 14
    readonly property real rayon: 4.5
    property real corps: enCharge ? 35 : niveau >= 100 ? 28 : 25
    Behavior on corps { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
    property color plein: enCharge ? Theme.vert : niveau < 10 ? Theme.rouge : niveau < 20 ? Theme.ambre : Theme.plein
    Behavior on plein { ColorAnimation { duration: Theme.long_ } }
    // Le chiffre se lit sur les deux parties : sombre sur le plein, clair sur le vide.
    readonly property real _bord: Math.round(corps * Math.max(0.06, Math.min(1, niveau / 100)))
    width: corps + 3.5
    height: haut

    Rectangle { width: pile.corps; height: pile.haut; radius: pile.rayon; color: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.30); antialiasing: true }
    Item { width: pile._bord; height: pile.haut; clip: true; Rectangle { width: pile.corps; height: pile.haut; radius: pile.rayon; color: pile.plein; antialiasing: true } }
    Item { x: pile.corps + 1.2; width: 2; height: pile.haut; clip: true; Rectangle { x: -3; y: (pile.haut - 5) / 2; width: 5; height: 5; radius: 2.5; color: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.45); antialiasing: true } }
    component Dedans: Item {
        id: dedans
        property color encre: "#161514"
        width: pile.corps; height: pile.haut
        Row {
            anchors.centerIn: parent
            spacing: 2
            Text { text: pile.niveau; textFormat: Text.PlainText; color: dedans.encre; font.family: Theme.chiffres; font.pixelSize: 10; font.weight: Font.DemiBold; anchors.verticalCenter: parent.verticalCenter }
            Image {
                visible: pile.enCharge
                width: 7; height: 9.33; sourceSize: Qt.size(27, 36)
                anchors.verticalCenter: parent.verticalCenter
                source: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 12'><path d='M5.600.8L1 6.800h3.200L3.200 11.200 7.900 5.100H4.700z' fill='" + dedans.encre + "' stroke='" + dedans.encre + "' stroke-width='.6' stroke-linejoin='round'/></svg>")
            }
        }
    }
    Item { x: pile._bord; width: pile.corps - x; height: pile.haut; clip: true; Dedans { x: -parent.x; encre: "#ffffff" } }
    Item { width: pile._bord; height: pile.haut; clip: true; Dedans { encre: pile.niveau < 10 && !pile.enCharge ? "#ffffff" : "#161514" } }
}

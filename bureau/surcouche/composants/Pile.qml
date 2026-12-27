import QtQuick
import qs

// La pile de la barre : un contour, une borne, et un remplissage qui suit le niveau. Un éclair quand elle charge.
// Dessinée ici, à la palette d'Igor : ambre sous 20 %, rouge d'Igor sous 10 %.
Item {
    id: pile
    property int niveau: 0              // 0 à 100
    property bool enCharge: false
    readonly property real part: Math.max(0, Math.min(1, niveau / 100))
    readonly property color ton: niveau < 10 ? Theme.rouge : niveau < 20 ? Theme.ambre : enCharge ? Theme.vert : Theme.texte
    readonly property color trait: niveau < 10 ? Theme.rougeClair : niveau < 20 ? Theme.ambreClair : Theme.texte

    width: 29
    height: 14

    // le corps
    Rectangle {
        id: corps
        width: 25; height: 14
        radius: 4
        color: "transparent"
        border.width: 1.5
        border.color: pile.trait
        opacity: 0.9
        antialiasing: true
    }
    // la borne
    Rectangle {
        x: 26; y: 4.5
        width: 2.5; height: 5
        radius: 1.2
        color: pile.trait
        opacity: 0.9
        antialiasing: true
    }
    // le niveau (au moins un trait visible, pour qu'une pile presque vide ne paraisse pas absente)
    Rectangle {
        x: 3; y: 3
        height: 8
        width: Math.max(2, Math.round(19 * pile.part))
        radius: 1.8
        color: pile.ton
        antialiasing: true
    }
    // l'éclair, par-dessus, cerné de la couleur du fond pour rester lisible sur le niveau
    Image {
        visible: pile.enCharge
        x: 5.5; y: -2
        width: 14; height: 18
        sourceSize: Qt.size(42, 54)
        smooth: true
        source: !pile.enCharge ? "" : "data:image/svg+xml;utf8," + encodeURIComponent(
            "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 18'><path d='M8.2 1.5L2.6 10h3.6l-1 6.5L11.4 8H7.6z' fill='#ece7de' stroke='#202020' stroke-width='1.4' stroke-linejoin='round'/></svg>")
    }
}

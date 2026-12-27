import QtQuick
import qs

// Des mots qui sortent d'une icône (à leur gauche), puis qu'elle ravale : collés au bord droit d'une fenêtre qui s'ouvre et
// se referme. `sortie` va de 0 (rentrés) à 1 (dehors) ; ce qui est autour peut s'y accorder.
Item {
    id: bulle
    property bool dehors: false
    property string texte: ""                 // gardé par celui qui l'emploie le temps de rentrer
    property color couleur: Theme.texte
    property real largeurMax: 10000
    property real sortie: dehors ? 1 : 0
    Behavior on sortie { NumberAnimation { duration: Theme.long_ * 1.6; easing.type: bulle.dehors ? Easing.OutCubic : Easing.InCubic } }
    width: sortie * (mots.width + 7); height: 30
    visible: width > 0.5
    clip: sortie < 1
    Texte {
        id: mots
        anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
        width: Math.min(implicitWidth, bulle.largeurMax)
        text: bulle.texte; color: bulle.couleur; font.pixelSize: 14; font.weight: Font.Medium
        opacity: Math.min(1, bulle.sortie * 1.4)
        scale: 0.6 + 0.4 * bulle.sortie; transformOrigin: Item.Left
    }
}

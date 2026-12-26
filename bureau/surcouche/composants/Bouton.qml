import QtQuick
import qs

// Un bouton en pilule. ton : "" (bosse), "or" (l'action proposée), "rouge" (confirmation).
Item {
    id: bouton
    property string texte: ""
    property string ton: ""
    property bool actif: true
    property real hauteur: 32
    property bool plein: false         // occupe toute la largeur donnée, texte centré
    signal active()

    height: hauteur
    width: plein ? 0 : libelle.implicitWidth + 28
    opacity: actif ? 1 : 0.45
    scale: zone.pressed ? 0.97 : 1
    Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }

    Matiere {
        anchors.fill: parent
        genre: bouton.ton === "or" ? "or" : "bosse"
        rayon: bouton.hauteur / 2
        enfonce: zone.pressed ? 1 : 0
        contour: bouton.ton === "rouge" ? Qt.rgba(229 / 255, 50 / 255, 59 / 255, 0.7) : "transparent"
    }
    Rectangle {
        anchors.fill: parent
        radius: height / 2
        color: "white"
        opacity: zone.containsMouse ? 0.05 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.court } }
    }
    Texte {
        id: libelle
        anchors.centerIn: parent
        width: Math.min(implicitWidth, bouton.width - 12)
        text: bouton.texte
        font.pixelSize: bouton.plein ? 12.5 : 13.5
        font.weight: Font.Medium
        color: bouton.ton === "or" ? Theme.surAmbre : bouton.ton === "rouge" ? Theme.rougeClair : Theme.texte
    }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; enabled: bouton.actif; onClicked: bouton.active() }
}

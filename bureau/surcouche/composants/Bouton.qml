import QtQuick
import qs

// Un bouton en pilule. ton : "" (ordinaire), "or" (l'action proposée), "rouge" (confirmation) ; petit : dans une ligne.
Item {
    id: bouton
    property string texte: ""
    property string ton: ""
    property bool actif: true
    property bool petit: false
    property real hauteur: petit ? 36 : 40
    readonly property alias survole: zone.containsMouse
    signal active()

    height: hauteur
    width: libelle.implicitWidth + (petit ? 30 : 38)
    opacity: actif ? 1 : 0.45
    Behavior on opacity { NumberAnimation { duration: Theme.court } }
    scale: zone.pressed ? 0.95 : 1
    Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }

    Matiere { anchors.fill: parent; genre: bouton.ton === "or" ? "ambre" : bouton.ton === "rouge" ? "danger" : ""; rayon: bouton.hauteur / 2; survol: zone.containsMouse; presse: zone.pressed }
    Texte {
        id: libelle
        anchors.centerIn: parent
        width: Math.min(implicitWidth, bouton.width - 12)
        text: bouton.texte
        font.pixelSize: 14
        font.weight: Font.Medium
        color: bouton.ton === "or" ? Theme.surAmbre : bouton.ton === "rouge" ? Theme.surDanger : Theme.texte
    }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; enabled: bouton.actif; onClicked: bouton.active() }
}

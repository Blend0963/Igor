import QtQuick
import qs

// Une ligne de liste : un pictogramme, un nom (et une précision dessous), un état à droite, ou ce qu'on y pose (un bouton,
// un interrupteur). Choisie, elle est en creux.
Item {
    id: ligne
    property string icone: ""
    property string fond: ""          // un second pictogramme, pâle, dessous (les arcs éteints du signal)
    property string nom: ""
    property string etat: ""
    property string iconeDroite: ""
    property bool choisie: false
    property bool attend: false
    property bool inerte: false       // montre un état, ne se presse pas
    property string detail: ""
    property string image: ""         // l'image d'une application, à la place du pictogramme
    property bool oeil: false         // « Demander à Igor »
    property bool allumee: false      // l'appareil est en marche : son pictogramme prend l'ambre
    property color couleurEtat: Theme.doux
    default property alias contenu: fin.data
    signal active()
    signal survol()
    height: 52
    opacity: attend ? 0.55 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }
    Matiere { anchors.fill: parent; genre: ligne.choisie ? "creux" : "rien"; rayon: 18 }
    Rectangle { anchors.fill: parent; radius: 18; color: "white"; opacity: zone.containsMouse && !ligne.choisie && !ligne.inerte ? 0.05 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
    Matiere { x: 10; anchors.verticalCenter: parent.verticalCenter; width: 34; height: 34; rayon: 11; petit: true; visible: ligne.image === "" && !ligne.oeil }
    Image { x: 11; anchors.verticalCenter: parent.verticalCenter; width: 32; height: 32; sourceSize: Qt.size(64, 64); visible: ligne.image !== ""; source: ligne.image; asynchronous: true }
    Oeil { x: 17; anchors.verticalCenter: parent.verticalCenter; taille: 20; visible: ligne.oeil }
    Icone { x: 17; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: ligne.fond; couleur: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.18) }
    Icone { x: 17; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: ligne.image !== "" || ligne.oeil ? "" : ligne.icone; couleur: ligne.allumee ? Theme.ambreClair : Theme.texte }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onPositionChanged: ligne.survol(); onClicked: if (!ligne.inerte) ligne.active() }
    Column {
        x: 58; anchors.verticalCenter: parent.verticalCenter
        width: parent.width - x - fin.width - 22
        Texte { width: parent.width; text: ligne.nom; font.pixelSize: 15; font.weight: Font.Medium }
        Texte { visible: text !== ""; width: parent.width; text: ligne.detail; color: Theme.doux; font.pixelSize: 13 }
    }
    Row {
        id: fin
        anchors.right: parent.right; anchors.rightMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        spacing: 12
        Texte { visible: text !== ""; text: ligne.etat; font.pixelSize: 14; color: ligne.couleurEtat; anchors.verticalCenter: parent.verticalCenter }
        Icone { visible: ligne.iconeDroite !== ""; nom: ligne.iconeDroite; taille: 15; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
    }
}

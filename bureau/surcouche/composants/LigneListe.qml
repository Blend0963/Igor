import QtQuick
import qs

// Une ligne de liste (réseaux, appareils) : un pictogramme, un nom, un état à droite. Choisie, elle est en creux.
Item {
    id: ligne
    property string icone: ""
    property string fond: ""          // un second pictogramme, pâle, dessous (les arcs éteints du signal)
    property string nom: ""
    property string etat: ""
    property string iconeDroite: ""
    property bool choisie: false
    property bool attend: false
    signal active()
    height: 52
    opacity: attend ? 0.55 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }
    Matiere { anchors.fill: parent; genre: ligne.choisie ? "creux" : "rien"; rayon: 18 }
    Rectangle { anchors.fill: parent; radius: 18; color: "white"; opacity: zone.containsMouse && !ligne.choisie ? 0.05 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
    Matiere { x: 10; anchors.verticalCenter: parent.verticalCenter; width: 34; height: 34; rayon: 11; petit: true }
    Icone { x: 17; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: ligne.fond; couleur: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.18) }
    Icone { x: 17; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: ligne.icone; couleur: Theme.texte }
    Texte {
        x: 58; anchors.verticalCenter: parent.verticalCenter
        width: parent.width - x - fin.width - 22
        text: ligne.nom; textFormat: Text.PlainText; elide: Text.ElideRight
        font.pixelSize: 15; font.weight: Font.Medium; color: Theme.texte
    }
    Row {
        id: fin
        anchors.right: parent.right; anchors.rightMargin: 16
        anchors.verticalCenter: parent.verticalCenter
        spacing: 8
        Texte { text: ligne.etat; font.pixelSize: 14; color: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
        Icone { nom: ligne.iconeDroite; taille: 15; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
    }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: ligne.active() }
}

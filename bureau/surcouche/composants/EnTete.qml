import QtQuick
import qs

// Le haut d'une page : « ‹ Son », et à droite ce qu'on y pose (un interrupteur, un état).
Item {
    id: entete
    property string titre: ""
    default property alias contenu: fin.data
    signal retour()
    height: 48
    Matiere { x: -6; anchors.verticalCenter: parent.verticalCenter; width: mots.x + mots.width + 22; height: 40; genre: "rien"; rayon: 20; survol: zone.containsMouse; presse: zone.pressed }
    Icone { x: 2; anchors.verticalCenter: parent.verticalCenter; nom: "retour"; taille: 20; couleur: Theme.doux }
    Texte { id: mots; x: 32; anchors.verticalCenter: parent.verticalCenter; text: entete.titre; font.pixelSize: 19; font.weight: Font.Medium }
    MouseArea { id: zone; width: mots.x + mots.width + 16; height: parent.height; hoverEnabled: true; onClicked: entete.retour() }
    Row { id: fin; anchors.right: parent.right; anchors.rightMargin: 4; anchors.verticalCenter: parent.verticalCenter; spacing: 10 }
}

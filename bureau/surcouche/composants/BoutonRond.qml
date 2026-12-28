import QtQuick
import qs

// Un bouton rond en relief, avec un pictogramme.
Item {
    id: bouton
    property string icone: ""
    property string ton: ""           // "", "or", "rouge"
    property bool actif: true
    readonly property alias survol: zone.containsMouse
    signal active()
    width: 44; height: 44
    opacity: actif ? 1 : 0.45
    scale: zone.pressed ? 0.94 : 1
    Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
    Matiere { anchors.fill: parent; rayon: width / 2; genre: bouton.ton === "or" ? "ambre" : bouton.ton === "rouge" ? "danger" : ""; survol: zone.containsMouse; presse: zone.pressed }
    Icone { anchors.centerIn: parent; taille: Math.round(bouton.width * 0.45); nom: bouton.icone; couleur: bouton.ton === "or" ? Theme.surAmbre : bouton.ton === "rouge" ? Theme.surDanger : Theme.texte }
    MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; enabled: bouton.actif; onClicked: bouton.active() }
}

import QtQuick
import qs

// Un réglage rapide : un bouton rond, son nom et son état dessous (croquis 223). Le rond bascule ; quand il y a une liste
// (`liste`), un appui sur le nom, ou un clic droit, l'ouvre.
Item {
    id: rond
    property string icone: ""
    property string nom: ""
    property string detail: ""
    property bool allume: false
    property bool maison: false        // allumé, c'est la maison : ambre
    property bool inerte: false        // montre un état, ne se presse pas
    property bool liste: false
    signal active()
    signal ouvre()
    height: 58 + 8 + noms.height

    Matiere {
        id: bouton
        width: 58; height: 58; rayon: 29
        anchors.horizontalCenter: parent.horizontalCenter
        genre: !rond.allume ? "" : rond.maison ? "ambre" : "plein"
        survol: zone.containsMouse && !rond.inerte
        presse: zone.pressed && !rond.inerte
        scale: presse ? 0.94 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
        Icone { anchors.centerIn: parent; taille: 24; trait: 1.5; nom: rond.icone; couleur: !rond.allume ? Theme.texte : rond.maison ? Theme.surAmbre : Theme.surPlein }
        MouseArea {
            id: zone
            anchors.fill: parent; hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onClicked: mouse => { if (mouse.button === Qt.RightButton && rond.liste) rond.ouvre(); else if (!rond.inerte) rond.active(); }
        }
    }
    Column {
        id: noms
        y: 66
        width: parent.width
        spacing: 1
        Item {
            width: parent.width; height: nom.height
            // Mesuré à part : la largeur propre d'un texte qui passe à la ligne dépend de celle qu'on lui donne.
            TextMetrics { id: mesure; font: nom.font; text: rond.nom }
            Texte {
                id: nom
                x: Math.round((parent.width - width - (rond.liste ? 12 : 0)) / 2)
                width: Math.min(Math.ceil(mesure.advanceWidth) + 2, parent.width - (rond.liste ? 14 : 0))
                text: rond.nom; font.pixelSize: 14; font.weight: Font.Medium
                wrapMode: Text.WordWrap; maximumLineCount: rond.liste ? 1 : 2; horizontalAlignment: Text.AlignHCenter; lineHeight: 0.95
            }
            Icone { visible: rond.liste; x: nom.x + nom.width + 1; anchors.verticalCenter: nom.verticalCenter; anchors.verticalCenterOffset: 1; taille: 12; trait: 2; nom: "chevron"; couleur: zoneNom.containsMouse ? Theme.texte : Theme.doux }
        }
        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: rond.detail; color: Theme.doux; font.pixelSize: 12 }
    }
    MouseArea { id: zoneNom; y: 60; width: parent.width; height: parent.height - 60; hoverEnabled: true; enabled: rond.liste; onClicked: rond.ouvre() }
}

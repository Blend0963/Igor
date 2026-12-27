import QtQuick
import qs
import qs.composants
import qs.services

// Le son : d'où il sort (haut-parleurs, casque, écran HDMI) et le micro qui écoute. Un appui choisit.
FocusScope {
    id: page
    signal retour()
    height: colonne.height
    Keys.onEscapePressed: retour()

    Column {
        id: colonne
        width: parent.width
        spacing: 2
        Item {
            width: parent.width; height: 40
            Item {
                width: 36; height: 36; anchors.verticalCenter: parent.verticalCenter
                Matiere { anchors.fill: parent; genre: "rien"; rayon: 18; survol: zoneRetour.containsMouse; presse: zoneRetour.pressed }
                Icone { anchors.centerIn: parent; nom: "retour"; taille: 20; couleur: Theme.texte }
                MouseArea { id: zoneRetour; anchors.fill: parent; hoverEnabled: true; onClicked: page.retour() }
            }
            Texte { x: 44; anchors.verticalCenter: parent.verticalCenter; text: "Son"; font.pixelSize: 17; font.weight: Font.DemiBold }
        }
        Etiquette { text: "Le son sort par"; leftPadding: 12; topPadding: 6; bottomPadding: 2 }
        Repeater {
            model: Audio.sorties
            LigneListe { required property var modelData; width: colonne.width; icone: "enceinte"; nom: modelData.nom; choisie: modelData.courant; iconeDroite: modelData.courant ? "coche" : ""; onActive: Audio.choisirSortie(modelData.id) }
        }
        Etiquette { text: "Le micro"; leftPadding: 12; topPadding: 10; bottomPadding: 2 }
        Repeater {
            model: Audio.entrees
            LigneListe { required property var modelData; width: colonne.width; icone: "micro"; nom: modelData.nom; choisie: modelData.courant; iconeDroite: modelData.courant ? "coche" : ""; onActive: Audio.choisirEntree(modelData.id) }
        }
        Texte { visible: Audio.entrees.length === 0; text: "Aucun micro."; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; bottomPadding: 6 }
    }
}

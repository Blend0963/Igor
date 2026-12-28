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
        EnTete {
            width: parent.width; titre: "Son"; onRetour: page.retour()
        }
        Glissiere { visible: Audio.pret; width: parent.width; icone: Audio.icone; valeur: Audio.muet ? 0 : Audio.volume; onRegle: v => Audio.regler(v) }
        Etiquette { text: "Sortie"; leftPadding: 12; topPadding: 14; bottomPadding: 4 }
        Repeater {
            model: Audio.sorties
            LigneListe { required property var modelData; width: colonne.width; icone: "enceinte"; nom: modelData.nom; choisie: modelData.courant; iconeDroite: modelData.courant ? "coche" : ""; onActive: Audio.choisirSortie(modelData.id) }
        }
        Etiquette { text: "Entrée"; leftPadding: 12; topPadding: 14; bottomPadding: 4 }
        Repeater {
            model: Audio.entrees
            LigneListe { required property var modelData; width: colonne.width; icone: "micro"; nom: modelData.nom; choisie: modelData.courant; iconeDroite: modelData.courant ? "coche" : ""; onActive: Audio.choisirEntree(modelData.id) }
        }
        Texte { visible: Audio.entrees.length === 0; text: "Aucun micro"; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; bottomPadding: 6 }
    }
}

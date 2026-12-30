import QtQuick
import qs
import qs.composants
import qs.services

// Une commande proposée. « Écrire » la pose à l'invite, sans l'envoyer.
Item {
    id: carte
    property var etape: ({ commande: "", modifie: true })
    readonly property bool faite: Poste.faite(etape)
    height: commande.height + 66
    Matiere { anchors.fill: parent; genre: "creux"; rayon: 18 }
    Texte { id: commande; x: 14; y: 12; width: parent.width - 28; text: carte.etape.commande; font.family: Theme.mono; font.pixelSize: 13; wrapMode: Text.Wrap; elide: Text.ElideNone }
    Texte { x: 14; anchors.verticalCenter: bouton.verticalCenter; text: carte.faite ? "Exécutée" : carte.etape.modifie ? "Modifie" : "Lecture"; color: carte.faite ? Theme.vertClair : carte.etape.modifie ? Theme.ambreClair : Theme.doux; font.pixelSize: 13 }
    Bouton { id: bouton; anchors.right: parent.right; anchors.rightMargin: 12; anchors.bottom: parent.bottom; anchors.bottomMargin: 10; petit: true; hauteur: 34; texte: "Écrire"; onActive: Poste.ecrire(carte.etape.commande, true) }
}

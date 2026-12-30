import QtQuick
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// Un fichier : son début s'il est lisible, et ce qu'on peut en faire. « Modifier » et « Supprimer » écrivent la commande.
Item {
    id: colonne
    readonly property var f: Poste.choisi
    Tete {
        x: 18; y: 16; width: parent.width - 36
        titre: colonne.f ? colonne.f.nom : ""
        sous: !colonne.f ? "" : [Regles.taille(colonne.f.taille), colonne.f.date ? Qt.formatDateTime(new Date(colonne.f.date * 1000), "dd/MM/yyyy HH:mm") : ""].filter(x => x !== "").join(", ")
        fermable: true; onFerme: Poste.droite = "machine"
    }
    Item {
        x: 14; y: 72; width: parent.width - 28; height: gestes.y - y - 12
        Matiere { anchors.fill: parent; genre: "creux"; rayon: 18 }
        Texte { anchors.centerIn: parent; visible: Poste.apercu !== null && Poste.apercu.texte === null; text: Poste.apercu && Poste.apercu.erreur ? Poste.apercu.erreur : "Aperçu impossible"; color: Theme.doux }
        Flickable {
            id: vue
            anchors.fill: parent; anchors.margins: 12
            contentHeight: brut.height
            boundsBehavior: Flickable.StopAtBounds
            Elan { vue: vue }
            Bords { vue: vue }
            Texte { id: brut; width: vue.width; text: Poste.apercu && Poste.apercu.texte !== null ? Poste.apercu.texte + (Poste.apercu.tronque ? "\n[…]" : "") : ""; font.family: Theme.mono; font.pixelSize: 12; wrapMode: Text.WrapAnywhere; elide: Text.ElideNone }
        }
    }
    Flow {
        id: gestes
        x: 14; width: parent.width - 28
        anchors.bottom: parent.bottom; anchors.bottomMargin: 16
        spacing: 10
        Bouton { petit: true; hauteur: 34; visible: !Poste.local; texte: "Télécharger"; actif: Poste.transfert === null; onActive: Poste.telecharger() }
        Bouton { petit: true; hauteur: 34; texte: "Modifier"; onActive: Poste.editer() }
        Bouton { petit: true; hauteur: 34; texte: "Supprimer"; onActive: Poste.supprimer() }
    }
}

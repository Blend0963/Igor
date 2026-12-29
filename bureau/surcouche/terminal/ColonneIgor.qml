import QtQuick
import qs
import qs.composants
import qs.services

// Igor à côté du terminal. Il n'a aucun accès aux machines : il lit ce qu'on lui joint, et propose des commandes à écrire.
Item {
    id: colonne
    Tete { id: tete; x: 18; y: 16; width: parent.width - 36; oeil: true; titre: "Igor"; sous: "Aucun accès aux machines"; fermable: true; onFerme: Poste.droite = "machine" }
    Defile {
        id: vue
        y: 66; width: parent.width; height: bas.y - y - 8
        onContentHeightChanged: Qt.callLater(() => { vue.contentY = Math.max(0, vue.contentHeight - vue.height); })
        Repeater {
            model: Poste.tours
            Column {
                id: tour
                required property var modelData
                required property int index
                width: parent.width
                spacing: 10
                Item {
                    visible: tour.modelData.moi
                    anchors.right: parent.right
                    width: Math.min(parent.width - 24, dit.implicitWidth + 28); height: dit.height + 18
                    Matiere { anchors.fill: parent; rayon: 16; petit: true }
                    Texte { id: dit; x: 14; y: 9; width: Math.min(implicitWidth, tour.width - 24 - 28); text: tour.modelData.moi ? tour.modelData.texte : ""; wrapMode: Text.Wrap; elide: Text.ElideNone }
                }
                Loader { width: parent.width; active: !!tour.modelData.sortie; visible: active; sourceComponent: Sortie { sortie: tour.modelData.sortie } }
                Texte { visible: !tour.modelData.moi && text !== ""; width: parent.width; text: tour.modelData.moi ? "" : tour.modelData.texte; color: tour.modelData.erreur ? Theme.rougeClair : Theme.texte; wrapMode: Text.Wrap; elide: Text.ElideNone; lineHeight: 1.15 }
                Repeater {
                    model: tour.modelData.etapes
                    Etape { required property var modelData; etape: modelData; width: tour.width }
                }
                Bouton {
                    visible: tour.modelData.etapes.length > 1
                    petit: true; hauteur: 34; texte: "Enregistrer la procédure"
                    onActive: { var q = tour.index > 0 ? Poste.tours[tour.index - 1].texte : "Procédure"; Poste.garderProcedure(q, tour.modelData.etapes); }
                }
            }
        }
        Texte { visible: Poste.attend; text: "Réponse en cours"; color: Theme.doux; font.pixelSize: 13 }
    }
    Column {
        id: bas
        x: 14; width: parent.width - 28
        anchors.bottom: parent.bottom; anchors.bottomMargin: 14
        spacing: 10
        Sortie { visible: Poste.sortie !== null; width: parent.width; sortie: Poste.sortie; retirable: true }
        Row {
            spacing: 10
            Bouton { petit: true; hauteur: 34; texte: "Joindre la sortie"; actif: Poste.sortie === null && Poste.actif !== null && Poste.actif.derniere !== null; onActive: Poste.joindre() }
            Bouton { petit: true; hauteur: 34; texte: "Procédures"; onActive: Poste.lireProcedures() }
        }
        Champ { id: champ; width: parent.width; invite: "Demander à Igor"; actif: !Poste.attend; onValide: t => { Poste.demanderAIgor(t); vider(); } }
    }
    Component.onCompleted: champ.prendre()
}

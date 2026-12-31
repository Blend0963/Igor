import QtQuick
import qs
import qs.composants
import qs.services

// La liste des appareils Bluetooth (croquis 220) : ceux qui sont reliés, les miens, les nouveaux trouvés par la
// recherche. Un appui relie (ou appaire d'abord) ; un appui sur un appareil relié le coupe.
FocusScope {
    id: liste
    signal retour()
    property bool posee: false          // rien ne glisse avant que la page soit en place
    Timer { running: true; interval: 400; onTriggered: liste.posee = true }
    height: colonne.height
    Keys.onEscapePressed: retour()
    readonly property var relies: Reseau.btAppareils.filter(a => a.relie)
    readonly property var miens: Reseau.btAppareils.filter(a => !a.relie && a.appaire)
    readonly property var nouveaux: Reseau.btAppareils.filter(a => !a.relie && !a.appaire)

    Column {
        id: colonne
        width: parent.width
        spacing: 4
        move: Transition { enabled: liste.posee; NumberAnimation { property: "y"; duration: Theme.long_; easing.type: Theme.courbe } }
        EnTete {
            width: parent.width; titre: "Bluetooth"; onRetour: liste.retour()
            Interrupteur { anchors.verticalCenter: parent.verticalCenter; allume: Reseau.bluetooth; onBascule: Reseau.basculerBluetooth() }
        }
        Texte { visible: !Reseau.bluetooth; width: parent.width; text: "Bluetooth désactivé"; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; topPadding: 6; bottomPadding: 6 }
        Repeater {
            model: liste.relies
            LigneListe {
                width: colonne.width; choisie: true; icone: modelData.icone; nom: modelData.nom
                etat: modelData.pile >= 0 ? "Connecté · " + modelData.pile + " %" : "Connecté"
                onActive: Reseau.btCouper(modelData.adresse)
            }
        }
        Flickable {
            id: defilant
            Elan { vue: defilant }
            Bords { vue: defilant }
            width: parent.width
            height: Math.min(contentHeight, 330)
            contentHeight: suite.height
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: suite
                width: parent.width
                spacing: 2
                Etiquette { visible: liste.miens.length > 0; text: "Appareils enregistrés"; leftPadding: 12; topPadding: 8; bottomPadding: 2 }
                Repeater {
                    model: liste.miens
                    LigneListe { width: suite.width; icone: modelData.icone; nom: modelData.nom; etat: "Connecter"; onActive: Reseau.btRelier(modelData.adresse) }
                }
                Etiquette { visible: Reseau.bluetooth; text: Reseau.btCherche ? "Recherche…" : "Appareils disponibles"; leftPadding: 12; topPadding: 8; bottomPadding: 2 }
                Repeater {
                    model: liste.nouveaux
                    LigneListe { width: suite.width; icone: modelData.icone; nom: modelData.nom; etat: modelData.enCours ? "Appairage…" : "Appairer"; attend: modelData.enCours; onActive: Reseau.btRelier(modelData.adresse) }
                }
                Texte { visible: Reseau.bluetooth && liste.nouveaux.length === 0; width: parent.width; text: "Aucun appareil détecté"; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; topPadding: 2; bottomPadding: 6 }
            }
        }
        Row {
            visible: Reseau.bluetooth
            topPadding: 8; leftPadding: 4
            spacing: 8
            Bouton { id: chercher; texte: Reseau.btCherche ? "Arrêter la recherche" : "Rechercher"; onActive: Reseau.btChercher(!Reseau.btCherche) }
            Bouton { visible: liste.relies.length > 0; largeurMax: colonne.width - 8 - chercher.width - 8; texte: "Supprimer"; nom: (liste.relies.length > 0 ? liste.relies[0].nom : ""); onActive: Reseau.btOublier(liste.relies[0].adresse) }
        }
    }
}

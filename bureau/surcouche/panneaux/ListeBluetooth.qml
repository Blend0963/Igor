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
        Item {
            width: parent.width; height: 40
            Item {
                width: 36; height: 36; anchors.verticalCenter: parent.verticalCenter
                Matiere { anchors.fill: parent; genre: "rien"; rayon: 18; survol: zoneRetour.containsMouse; presse: zoneRetour.pressed }
                Icone { anchors.centerIn: parent; nom: "retour"; taille: 20; couleur: Theme.texte }
                MouseArea { id: zoneRetour; anchors.fill: parent; hoverEnabled: true; onClicked: liste.retour() }
            }
            Texte { x: 44; anchors.verticalCenter: parent.verticalCenter; text: "Bluetooth"; font.pixelSize: 17; font.weight: Font.DemiBold }
            Interrupteur { anchors.right: parent.right; anchors.rightMargin: 4; anchors.verticalCenter: parent.verticalCenter; allume: Reseau.bluetooth; onBascule: Reseau.basculerBluetooth() }
        }
        Texte { visible: !Reseau.bluetooth; width: parent.width; text: "Le Bluetooth est éteint."; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; topPadding: 6; bottomPadding: 6 }
        Repeater {
            model: liste.relies
            LigneListe {
                width: colonne.width; choisie: true; icone: modelData.icone; nom: modelData.nom
                etat: modelData.pile >= 0 ? "relié · " + modelData.pile + " %" : "relié"
                onActive: Reseau.btCouper(modelData.adresse)
            }
        }
        Flickable {
            width: parent.width
            height: Math.min(contentHeight, 330)
            contentHeight: suite.height
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: suite
                width: parent.width
                spacing: 2
                Etiquette { visible: liste.miens.length > 0; text: "Mes appareils"; leftPadding: 12; topPadding: 8; bottomPadding: 2 }
                Repeater {
                    model: liste.miens
                    LigneListe { width: suite.width; icone: modelData.icone; nom: modelData.nom; etat: "relier"; onActive: Reseau.btRelier(modelData.adresse) }
                }
                Etiquette { visible: Reseau.bluetooth; text: Reseau.btCherche ? "Nouveaux · recherche en cours…" : "Nouveaux"; leftPadding: 12; topPadding: 8; bottomPadding: 2 }
                Repeater {
                    model: liste.nouveaux
                    LigneListe { width: suite.width; icone: modelData.icone; nom: modelData.nom; etat: modelData.enCours ? "appairage…" : "appairer"; attend: modelData.enCours; onActive: Reseau.btRelier(modelData.adresse) }
                }
                Texte { visible: Reseau.bluetooth && liste.nouveaux.length === 0; width: parent.width; text: Reseau.btCherche ? "Mettez l'appareil en mode appairage." : "Aucun nouvel appareil."; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; topPadding: 2; bottomPadding: 6 }
            }
        }
        Row {
            visible: Reseau.bluetooth
            topPadding: 8; leftPadding: 4
            spacing: 8
            Bouton { texte: Reseau.btCherche ? "Arrêter la recherche" : "Chercher"; onActive: Reseau.btChercher(!Reseau.btCherche) }
            Bouton { visible: liste.relies.length > 0; texte: "Oublier « " + (liste.relies.length > 0 ? liste.relies[0].nom : "") + " »"; onActive: Reseau.btOublier(liste.relies[0].adresse) }
        }
    }
}

import QtQuick
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// Les machines de la liste : un clic ouvre leur terminal, ou y revient. La charge n'est montrée que si elle est relevée.
Cadre {
    id: cadre
    readonly property var ton: ({ vert: Theme.vert, ambre: Theme.ambre, rouge: Theme.rougeClair })
    Texte { x: 18; y: 17; text: "Machines"; font.pixelSize: 18; font.weight: Font.Medium }
    BoutonRond { anchors.right: parent.right; anchors.rightMargin: 14; y: 13; width: 34; height: 34; icone: "plus"; actif: Poste.etat !== null; onActive: Poste.remplir({}) }
    Defile {
        y: 56; width: parent.width; height: parent.height - y
        bord: 8; espace: 2
        Repeater {
            model: [{ nom: "local", titre: "Local" }].concat(Poste.machines)
            Item {
                id: ligne
                required property var modelData
                readonly property var onglet: Poste.ongletDe(modelData.nom)
                readonly property var etat: Regles.lien(onglet)
                readonly property var cpu: onglet && onglet.releve ? onglet.releve.cpu : null
                width: parent.width; height: mot.text !== "" ? 54 : 42
                Matiere { anchors.fill: parent; genre: ligne.modelData.nom === Poste.nom ? "creux" : "rien"; rayon: 16 }
                Rectangle { anchors.fill: parent; radius: 16; color: "white"; opacity: zone.containsMouse && ligne.modelData.nom !== Poste.nom ? 0.05 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
                Rectangle { x: 13; anchors.verticalCenter: parent.verticalCenter; width: 7; height: 7; radius: 4; color: ligne.onglet ? cadre.ton[ligne.etat.ton] || Theme.muet : "transparent"; border.width: ligne.onglet ? 0 : 1; border.color: Theme.muet }
                Column {
                    x: 32; anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - x - 12 - (charge.text !== "" ? charge.width + 8 : 0)
                    Texte { width: parent.width; text: ligne.modelData.titre; font.weight: Font.Medium }
                    Texte { id: mot; visible: text !== ""; width: parent.width; text: ligne.etat.ton === "vert" ? "" : ligne.etat.mot; color: Theme.doux; font.pixelSize: 12 }
                }
                Texte { id: charge; anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: typeof ligne.cpu === "number" ? ligne.cpu + " %" : ""; color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
                MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: Poste.ouvrir(ligne.modelData.nom) }
            }
        }
        Texte { visible: Poste.etat !== null && Poste.etat.erreurs.length > 0; x: 12; width: parent.width - 24; text: "Liste des machines illisible"; color: Theme.ambreClair; font.pixelSize: 13; wrapMode: Text.Wrap }
    }
}

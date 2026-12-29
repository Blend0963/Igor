import QtQuick
import qs
import qs.composants
import qs.services

// Les procédures enregistrées : des suites de commandes, chacune à écrire puis à envoyer soi-même.
Item {
    id: colonne
    property string ouverte: Theme.demo && Poste.procedures && Poste.procedures.length ? Poste.procedures[0].id : ""
    Tete { x: 18; y: 16; width: parent.width - 36; titre: "Procédures"; fermable: true; onFerme: Poste.droite = "igor" }
    Texte { anchors.centerIn: parent; visible: Poste.procedures !== null && Poste.procedures.length === 0; text: "Aucune procédure enregistrée"; color: Theme.doux }
    Defile {
        y: 60; width: parent.width; height: parent.height - y
        Repeater {
            model: Poste.procedures || []
            Column {
                id: une
                required property var modelData
                readonly property bool depliee: colonne.ouverte === modelData.id
                width: parent.width
                spacing: 10
                Item {
                    width: parent.width; height: 42
                    Texte { anchors.verticalCenter: parent.verticalCenter; width: parent.width - 30; text: une.modelData.nom; font.weight: Font.Medium }
                    Icone { anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; nom: "chevron"; taille: 15; couleur: Theme.doux; rotation: une.depliee ? 90 : 0; Behavior on rotation { NumberAnimation { duration: Theme.court } } }
                    MouseArea { anchors.fill: parent; onClicked: colonne.ouverte = une.depliee ? "" : une.modelData.id }
                }
                Repeater { model: une.depliee ? une.modelData.etapes : []; Etape { required property var modelData; etape: modelData; width: une.width } }
                Bouton { visible: une.depliee; petit: true; hauteur: 34; texte: "Supprimer la procédure"; onActive: Poste.retirerProcedure(une.modelData.id) }
            }
        }
    }
}

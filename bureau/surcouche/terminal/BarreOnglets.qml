import QtQuick
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// Les onglets : « Local », puis une machine par onglet. À droite : Igor, deux terminaux côte à côte, revenir au bureau.
Item {
    id: barre
    readonly property var ton: ({ vert: Theme.vert, ambre: Theme.ambre, rouge: Theme.rougeClair })
    readonly property var disposition: Regles.onglets(Poste.onglets, Poste.nom, outils.x - 20, 92)
    Row {
        x: 10
        anchors.verticalCenter: parent.verticalCenter
        Repeater {
            model: barre.disposition.vus
            Item {
                id: onglet
                required property var modelData
                readonly property bool enVue: modelData.nom === Poste.nom
                readonly property bool aCote: Poste.deux !== null && modelData.nom === Poste.deux.nom
                readonly property bool fermable: enVue && modelData.nom !== "local"
                width: Math.min(barre.disposition.large, nom.implicitWidth + nom.x + (fermable ? 40 : 18)); height: 36
                Matiere { anchors.fill: parent; genre: onglet.enVue ? "" : "rien"; rayon: 18; petit: true; survol: zone.containsMouse }
                Rectangle {
                    id: point
                    visible: onglet.modelData.nom !== "local"
                    x: 15; anchors.verticalCenter: parent.verticalCenter
                    width: 7; height: 7; radius: 4
                    color: barre.ton[Regles.lien(onglet.modelData).ton] || Theme.muet
                    Behavior on color { ColorAnimation { duration: Theme.moyen } }
                }
                Texte {
                    id: nom
                    x: point.visible ? 30 : 17; anchors.verticalCenter: parent.verticalCenter
                    width: Math.min(implicitWidth, onglet.width - x - (onglet.fermable ? 34 : 12))
                    text: onglet.modelData.titre
                    font.pixelSize: 14; font.weight: onglet.enVue ? Font.Medium : Font.Normal
                    color: onglet.enVue || onglet.aCote ? Theme.texte : Theme.doux
                }
                MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; acceptedButtons: Qt.LeftButton | Qt.MiddleButton; onClicked: e => { if (e.button === Qt.LeftButton) Poste.ouvrir(onglet.modelData.nom); else if (onglet.modelData.nom !== "local") Poste.fermer(onglet.modelData.nom); } }
                Item {
                    visible: onglet.fermable
                    anchors.right: parent.right; anchors.rightMargin: 6; anchors.verticalCenter: parent.verticalCenter
                    width: 26; height: 26
                    Icone { anchors.centerIn: parent; nom: "croix"; taille: 13; couleur: croix.containsMouse ? Theme.texte : Theme.doux }
                    MouseArea { id: croix; anchors.fill: parent; hoverEnabled: true; onClicked: Poste.fermer(onglet.modelData.nom) }
                }
            }
        }
        Texte { visible: barre.disposition.reste > 0; anchors.verticalCenter: parent.verticalCenter; leftPadding: 8; text: "+ " + barre.disposition.reste; color: Theme.doux; font.pixelSize: 13 }
    }
    Row {
        id: outils
        anchors.right: parent.right; anchors.rightMargin: 10
        anchors.verticalCenter: parent.verticalCenter
        spacing: 10
        Item {
            visible: Poste.deux !== null
            anchors.verticalCenter: parent.verticalCenter
            width: ensemble.implicitWidth + 30; height: 34
            readonly property bool oui: Poste.etat !== null && Poste.etat.ensemble
            Matiere { anchors.fill: parent; genre: parent.oui ? "ambre" : ""; rayon: 17; petit: true; survol: zoneEnsemble.containsMouse; presse: zoneEnsemble.pressed }
            Texte { id: ensemble; anchors.centerIn: parent; text: "Écrire dans les deux"; font.pixelSize: 14; color: parent.oui ? Theme.surAmbre : Theme.texte }
            MouseArea { id: zoneEnsemble; anchors.fill: parent; hoverEnabled: true; onClicked: Poste.ensemble() }
        }
        Item {
            anchors.verticalCenter: parent.verticalCenter
            width: 82; height: 34
            readonly property bool oui: ["igor", "procedures"].indexOf(Poste.droite) >= 0
            Matiere { anchors.fill: parent; genre: parent.oui ? "creux" : ""; rayon: 17; petit: true; survol: zoneIgor.containsMouse; presse: zoneIgor.pressed }
            Oeil { x: 13; anchors.verticalCenter: parent.verticalCenter; taille: 16; pense: Poste.attend }
            Texte { x: 37; anchors.verticalCenter: parent.verticalCenter; text: "Igor"; font.pixelSize: 14; font.weight: Font.Medium }
            MouseArea { id: zoneIgor; anchors.fill: parent; hoverEnabled: true; onClicked: Poste.droite = parent.oui ? "machine" : "igor" }
        }
        BoutonRond { width: 34; height: 34; anchors.verticalCenter: parent.verticalCenter; icone: "colonnes"; actif: Poste.divisible; onActive: Poste.diviser() }
        BoutonRond { width: 34; height: 34; anchors.verticalCenter: parent.verticalCenter; icone: "retour"; onActive: Poste.retour() }
    }
}

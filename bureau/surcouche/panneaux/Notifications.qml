import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// Les notifications qui surgissent, en haut à droite, à la matière d'Igor. Leur texte est celui d'autres
// programmes : toujours montré en texte brut. Un clic droit (ou la croix) referme ; elles s'effacent seules.
PanelWindow {
    id: fenetre
    readonly property int bord: 40          // la place des ombres

    anchors { top: true; right: true }
    margins.top: 60 - bord - (Theme.barreHaut + Theme.barreHauteur)
    margins.right: 14 - bord
    implicitWidth: 380 + 2 * bord
    implicitHeight: Math.max(1, Math.min(liste.contentHeight, (screen ? screen.height : 900) - 120)) + 2 * bord
    color: "transparent"
    visible: Notifs.surgies.length > 0 || liste.count > 0
    mask: Region { item: liste }
    WlrLayershell.namespace: "igor-notifications"
    WlrLayershell.layer: WlrLayer.Overlay

    ListView {
        id: liste
        x: fenetre.bord; y: fenetre.bord
        width: 380
        height: parent.height - 2 * fenetre.bord
        spacing: 10
        interactive: false
        model: ScriptModel { values: Notifs.surgies }

        add: Transition {
            ParallelAnimation {
                NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Theme.moyen; easing.type: Theme.courbe }
                NumberAnimation { property: "x"; from: 24; to: 0; duration: Theme.long_; easing.type: Theme.courbe }
            }
        }
        remove: Transition {
            ParallelAnimation {
                NumberAnimation { property: "opacity"; to: 0; duration: Theme.moyen; easing.type: Theme.courbe }
                NumberAnimation { property: "x"; to: 24; duration: Theme.moyen; easing.type: Theme.courbe }
            }
        }
        displaced: Transition { NumberAnimation { property: "y"; duration: Theme.moyen; easing.type: Theme.courbe } }

        delegate: Item {
            id: carte
            required property var modelData
            readonly property var actions: modelData.actions || []
            width: liste.width
            height: contenu.height + 28

            // Elle s'efface seule (sauf les urgentes) ; elle reste dans le volet.
            Timer {
                running: !Theme.demo && carte.modelData.urgency !== 2 && !zone.containsMouse
                interval: carte.modelData.expireTimeout > 0 ? Math.max(3000, Math.min(30000, carte.modelData.expireTimeout * 1000)) : 7000
                onTriggered: Notifs.retirer(carte.modelData)
            }

            Matiere { anchors.fill: parent; genre: "notif"; relief: "fort"; rayon: 22; contour: Qt.rgba(1, 1, 1, 0.11) }
            MouseArea {
                id: zone
                anchors.fill: parent
                hoverEnabled: true
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onClicked: mouse => { if (mouse.button === Qt.RightButton) Notifs.fermer(carte.modelData); else Notifs.retirer(carte.modelData); }
            }
            Column {
                id: contenu
                x: 16; y: 14
                width: parent.width - 32
                spacing: 6
                Row {
                    spacing: 8
                    Icone { taille: 14; nom: carte.modelData.picto || "cloche"; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
                    Etiquette { text: carte.modelData.appName || "Notification"; width: Math.min(implicitWidth, contenu.width - 50) }
                }
                Texte { visible: text !== ""; width: parent.width; text: carte.modelData.summary || ""; font.weight: Font.Medium; wrapMode: Text.Wrap; maximumLineCount: 2 }
                Texte { visible: text !== ""; width: parent.width; text: carte.modelData.body || ""; wrapMode: Text.Wrap; maximumLineCount: 5; lineHeight: 1.2 }
                Item { visible: carte.actions.length > 0; width: 1; height: 2 }
                Flow {
                    visible: carte.actions.length > 0
                    width: parent.width
                    spacing: 8
                    Repeater {
                        model: carte.actions
                        Bouton {
                            required property var modelData
                            required property int index
                            texte: modelData.text
                            ton: carte.modelData.actionOr === true && index === 0 ? "or" : ""
                            onActive: { modelData.invoke(); Notifs.retirer(carte.modelData); }
                        }
                    }
                }
            }
            Item {
                anchors.right: parent.right; anchors.rightMargin: 10; y: 8
                width: 22; height: 22
                opacity: zone.containsMouse || croix.containsMouse ? 1 : 0
                Behavior on opacity { NumberAnimation { duration: Theme.court } }
                Icone { anchors.centerIn: parent; nom: "croix"; taille: 12; couleur: croix.containsMouse ? Theme.texte : Theme.doux }
                MouseArea { id: croix; anchors.fill: parent; hoverEnabled: true; onClicked: Notifs.fermer(carte.modelData) }
            }
        }
    }
}

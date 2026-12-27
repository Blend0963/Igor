import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services
import qs.verre

// Les notifications qui surgissent, en haut à droite, chacune sur sa feuille de verre (croquis 223). Leur texte est celui d'autres
// programmes : toujours montré en texte brut. Un clic droit (ou la croix) referme ; elles s'effacent seules.
// Un panneau ouvert les fait patienter : jamais de verre sur du verre, et elles reviennent dès qu'il se referme.
PanelWindow {
    id: fenetre
    readonly property int bord: 60          // la place des ombres
    readonly property bool patientent: Bureau.panneau !== ""

    anchors { top: true; right: true }
    margins.top: Theme.sousBarre - bord
    margins.right: Theme.marge - bord
    exclusionMode: ExclusionMode.Ignore
    implicitWidth: 388 + 2 * bord
    implicitHeight: Math.max(1, Math.min(liste.contentHeight, (screen ? screen.height : 900) - 120)) + 2 * bord
    color: "transparent"
    visible: Notifs.surgies.length > 0 || liste.count > 0
    mask: Region { item: fenetre.patientent ? null : liste }
    WlrLayershell.namespace: "igor-notifications"
    WlrLayershell.layer: WlrLayer.Overlay

    ListView {
        id: liste
        x: fenetre.bord; y: fenetre.bord
        width: 388
        height: parent.height - 2 * fenetre.bord
        spacing: 12
        opacity: fenetre.patientent ? 0 : 1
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
            height: Math.max(40, contenu.height) + 28

            // Elle s'efface seule (sauf les urgentes) ; elle reste dans le volet.
            Timer {
                running: !Theme.demo && carte.modelData.urgency !== 2 && !zone.containsMouse && !fenetre.patientent
                interval: carte.modelData.expireTimeout > 0 ? Math.max(3000, Math.min(30000, carte.modelData.expireTimeout * 1000)) : 7000
                onTriggered: Notifs.retirer(carte.modelData)
            }

            Verre { anchors.fill: parent; rayon: 26 }
            MouseArea {
                id: zone
                anchors.fill: parent
                hoverEnabled: true
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onClicked: mouse => { if (mouse.button === Qt.RightButton) Notifs.fermer(carte.modelData); else Notifs.retirer(carte.modelData); }
            }
            Rectangle {
                x: 16; y: carte.actions.length > 0 || contenu.height > 60 ? 16 : (parent.height - height) / 2
                width: 40; height: 40; radius: 20
                antialiasing: true
                color: Qt.rgba(226 / 255, 169 / 255, 74 / 255, 0.2)
                Icone { anchors.centerIn: parent; taille: 22; nom: carte.modelData.picto || "cloche"; couleur: Theme.ambreClair }
            }
            Column {
                id: contenu
                x: 70
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - x - 18
                spacing: 2
                Texte { id: qui; width: parent.width - 28; text: carte.modelData.appName || "Notification"; color: Theme.doux; font.pixelSize: 12 }
                Texte { visible: text !== ""; width: parent.width; text: carte.modelData.summary || ""; font.pixelSize: 16; font.weight: Font.DemiBold; wrapMode: Text.Wrap; maximumLineCount: 2 }
                Texte { visible: text !== ""; width: parent.width; text: carte.modelData.body || ""; font.pixelSize: 14; wrapMode: Text.Wrap; maximumLineCount: 5; lineHeight: 1.15 }
                Item { visible: carte.actions.length > 0; width: 1; height: 8 }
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
                anchors.right: parent.right; anchors.rightMargin: 10; y: 10
                width: 26; height: 26
                opacity: zone.containsMouse || croix.containsMouse ? 1 : 0
                Behavior on opacity { NumberAnimation { duration: Theme.court } }
                Icone { anchors.centerIn: parent; nom: "croix"; taille: 14; couleur: croix.containsMouse ? Theme.texte : Theme.doux }
                MouseArea { id: croix; anchors.fill: parent; hoverEnabled: true; onClicked: Notifs.fermer(carte.modelData) }
            }
        }
    }
}

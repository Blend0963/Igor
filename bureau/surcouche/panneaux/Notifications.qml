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
    readonly property int ecart: 12
    readonly property bool patientent: Bureau.panneau !== ""
    // Rien n'arrive avant que la fenêtre soit vraiment à l'écran : sinon la première notification manque son entrée.
    property bool prete: false
    onVisibleChanged: if (!visible) prete = false
    Timer { running: fenetre.visible && !fenetre.prete; interval: 60; onTriggered: fenetre.prete = true }

    anchors { top: true; right: true }
    margins.top: Theme.sousBarre - bord
    margins.right: Theme.marge - bord
    exclusionMode: ExclusionMode.Ignore
    implicitWidth: 388 + 2 * bord
    // Toute la hauteur, vide et traversée par les clics : la fenêtre ne change pas de taille pendant que les feuilles bougent.
    implicitHeight: (screen ? screen.height : 900) - 120 + 2 * bord
    color: "transparent"
    visible: Notifs.cartes.length > 0       // jusqu'à ce que la dernière soit sortie
    mask: Region { item: fenetre.patientent ? null : liste }
    WlrLayershell.namespace: "igor-notifications"
    WlrLayershell.layer: WlrLayer.Overlay

    Column {
        id: liste
        x: fenetre.bord; y: fenetre.bord
        width: 388
        opacity: fenetre.patientent ? 0 : 1
        Behavior on opacity { enabled: !fenetre.patientent; NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }     // (effacées d'un coup, revenues en douceur)

        Repeater {
            model: ScriptModel { values: Notifs.cartes }

            // Une seule valeur, `presence`, mène tout. À l'arrivée : la place s'ouvre, puis la feuille entre par le bord droit.
            // Au départ, l'inverse : elle sort par la droite, puis les autres remontent.
            delegate: Item {
                id: place
                required property var modelData
                property real presence: fenetre.prete && !modelData.part ? 1 : 0
                Behavior on presence { NumberAnimation { duration: Theme.lent; easing.type: Easing.InOutQuad } }
                readonly property real ouverte: Math.min(1, presence / 0.4)
                readonly property real entree: Math.max(0, (presence - 0.25) / 0.75)
                readonly property bool finie: modelData.part && presence < 0.001
                onFinieChanged: if (finie) Qt.callLater(Notifs.finie, modelData)
                Component.onCompleted: if (finie) Qt.callLater(Notifs.finie, modelData)
                width: liste.width
                height: (carte.height + fenetre.ecart) * ouverte

                Item {
                    id: carte
                    readonly property var modelData: place.modelData
                    width: parent.width
                    height: Math.max(40, contenu.height) + 28
                    x: (1 - place.entree) * (width + Theme.marge)
                    opacity: Math.min(1, place.entree * 2)
                    enabled: !modelData.part

                    // Elle s'efface seule (sauf les urgentes) ; elle reste dans le volet.
                    Timer {
                        running: !Theme.demo && !carte.modelData.part && !carte.modelData.urgente && !zone.containsMouse && !fenetre.patientent
                        interval: carte.modelData.duree > 0 ? Math.max(3000, Math.min(30000, carte.modelData.duree * 1000)) : 7000
                        onTriggered: Notifs.retirer(carte.modelData.n)
                    }

                    Verre { anchors.fill: parent; rayon: 26 }
                    MouseArea {
                        id: zone
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        onClicked: mouse => { if (mouse.button === Qt.RightButton) Notifs.fermer(carte.modelData.n); else Notifs.cliquer(carte.modelData); }
                    }
                    Rectangle {
                        x: 16; y: carte.modelData.gestes.length > 0 || contenu.height > 60 ? 16 : (parent.height - height) / 2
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
                        Texte { id: qui; width: parent.width - 28; text: carte.modelData.qui || "Notification"; color: Theme.doux; font.pixelSize: 12 }
                        Texte { visible: text !== ""; width: parent.width; text: carte.modelData.titre; font.pixelSize: 16; font.weight: Font.DemiBold; wrapMode: Text.Wrap; maximumLineCount: 2 }
                        Texte { visible: text !== ""; width: parent.width; text: carte.modelData.corps; font.pixelSize: 14; wrapMode: Text.Wrap; maximumLineCount: 5; lineHeight: 1.15 }
                        Item { visible: carte.modelData.gestes.length > 0; width: 1; height: 8 }
                        Flow {
                            visible: carte.modelData.gestes.length > 0
                            width: parent.width
                            spacing: 8
                            Repeater {
                                model: carte.modelData.gestes
                                Bouton {
                                    required property var modelData
                                    required property int index
                                    texte: modelData.texte
                                    ton: carte.modelData.actionOr && index === 0 ? "or" : ""
                                    onActive: Notifs.agir(carte.modelData, modelData.rang)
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
                        MouseArea { id: croix; anchors.fill: parent; hoverEnabled: true; onClicked: Notifs.fermer(carte.modelData.n) }
                    }
                }
            }
        }
    }
}

import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// Le calque des panneaux : une seule fenêtre par écran, au-dessus de tout, qui n'existe que le temps d'un
// panneau. Un clic à côté ou Échap referme. Elle ne garde le clavier que tant qu'un panneau est ouvert.
PanelWindow {
    id: calque
    property int rang: 0
    readonly property string nomEcran: screen ? screen.name : ""
    readonly property string voulu: Bureau.porte(nomEcran, rang) ? Bureau.panneau : ""
    readonly property bool sombre: voulu === "lanceur" || voulu === "aide"

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    visible: voulu !== "" || volet.visible || rapide.visible || lanceur.visible || aide.visible || heure.visible || voile.opacity > 0.001
    WlrLayershell.namespace: "igor-panneaux"
    WlrLayershell.layer: WlrLayer.Overlay
    // La fenêtre n'existe que le temps d'un panneau : elle prend le clavier tant qu'elle est là, pas plus.
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

    Rectangle {
        id: voile
        anchors.fill: parent
        color: "black"
        opacity: calque.sombre ? 0.5 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
    }
    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onClicked: Bureau.fermer() }

    FocusScope {
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: Bureau.fermer()

        Volet {
            id: volet
            ouvert: calque.voulu === "volet"
            anchors.right: parent.right; anchors.rightMargin: Theme.marge
            y: Theme.sousBarre
            width: 400
            // à la hauteur de son contenu, jusqu'au bas de l'écran ; toute la hauteur pour une conversation
            height: Math.min(parent.height - Theme.sousBarre - Theme.marge, conversation ? 100000 : hauteurVoulue)
        }
        Rapide {
            id: rapide
            ouvert: calque.voulu === "rapide"
            anchors.right: parent.right; anchors.rightMargin: Theme.marge
            y: Theme.sousBarre
            width: 420
        }
        Lanceur {
            id: lanceur
            ouvert: calque.voulu === "lanceur"
            anchors.horizontalCenter: parent.horizontalCenter
            y: 150
            width: 680
            hauteurMax: parent.height - 150 - 58 - 2 * bord - 4 - 40
        }
        Heure {
            id: heure
            ouvert: calque.voulu === "heure"
            anchors.horizontalCenter: parent.horizontalCenter
            y: Theme.sousBarre
            width: Math.min(820, parent.width - 2 * Theme.marge)
        }
        Aide {
            id: aide
            ouvert: calque.voulu === "aide"
            anchors.horizontalCenter: parent.horizontalCenter
            y: 76
            width: Math.min(1180, parent.width - 40)
        }
    }
}

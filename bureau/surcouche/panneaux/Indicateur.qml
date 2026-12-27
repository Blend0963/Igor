import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services
import qs.verre

// L'indicateur du bas de l'écran : il apparaît quand le volume ou la luminosité change, puis s'efface seul.
// Il ne prend ni le clavier ni les clics. Un panneau ouvert le remplace (les mêmes glissières y sont).
PanelWindow {
    id: fenetre
    readonly property bool montre: Bureau.indicVisible
    readonly property bool volume: Bureau.indicGenre === "volume"
    readonly property real valeur: volume ? (Audio.muet ? 0 : Audio.volume) : Math.max(0, Ecran.luminosite)

    anchors { bottom: true }
    margins.bottom: 0
    implicitWidth: 260 + 120
    implicitHeight: 46 + 120
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    visible: Bureau.panneau === "" && (montre || pilule.opacity > 0.001)
    mask: Region {}
    WlrLayershell.namespace: "igor-indicateur"
    WlrLayershell.layer: WlrLayer.Overlay

    Item {
        id: pilule
        x: 60; y: 60
        width: 260; height: 46
        opacity: fenetre.montre ? 1 : 0
        property real decalage: fenetre.montre ? 0 : 12
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on decalage { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
        transform: Translate { y: pilule.decalage }

        Verre { anchors.fill: parent; rayon: 23 }
        Glissiere {
            anchors.fill: parent; anchors.margins: 5
            height: 36
            icone: !fenetre.volume ? "soleil" : Audio.muet ? "sonCoupe" : "son"
            valeur: fenetre.valeur
        }
    }
}

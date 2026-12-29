import QtQuick
import Quickshell
import qs

// Les bords de ce qui défile : le contenu s'y efface en douceur au lieu d'être coupé net, seulement du côté où il y a une
// suite (comme dans les fenêtres d'Igor). Quand tout tient, rien n'est coupé, pas même une ombre. À poser à côté d'Elan :
//     Flickable { id: liste; Bords { vue: liste } }
// La liste ne met pas « clip » elle-même, et va si possible jusqu'au bord du verre.
QtObject {
    id: bords
    required property Flickable vue
    property bool deborde: vue.contentHeight > vue.height + 1
    property real longueur: 34
    readonly property bool sansCarte: vue.GraphicsInfo.api === GraphicsInfo.Software      // sans nuanceur : coupé net
    readonly property real avant: Math.max(0, vue.contentY - vue.originY)
    readonly property real apres: Math.max(0, vue.originY + vue.contentHeight - vue.contentY - vue.height)
    property Component effet: Component {
        ShaderEffect {
            fragmentShader: "../bords/bords.frag.qsb"
            property real hauteur: bords.vue.height
            property real haut: Math.min(bords.longueur, bords.avant)
            property real bas: Math.min(bords.longueur, bords.apres)
        }
    }
    // Le banc d'essai regarde une liste à mi-course : IGOR_DEMO_DEFILE, de 0 à 1.
    readonly property real _demo: Theme.demo ? parseFloat(Quickshell.env("IGOR_DEMO_DEFILE") || "0") : 0
    property Timer _aller: Timer { running: bords._demo > 0; interval: 2500; onTriggered: bords.vue.contentY = bords.vue.originY + bords._demo * Math.max(0, bords.vue.contentHeight - bords.vue.height) }
    Component.onCompleted: {
        vue.clip = Qt.binding(() => bords.deborde && bords.sansCarte);
        vue.layer.effect = effet;
        vue.layer.enabled = Qt.binding(() => bords.deborde && !bords.sansCarte);
    }
}

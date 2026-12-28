import QtQuick
import qs

// Igor parle : cinq traits fins qui montent et descendent comme une voix. Le mouvement est dessiné (trois ondes lentes
// superposées, jamais deux fois le même dessin d'affilée), il ne mesure pas le son. Il naît et s'éteint en douceur ;
// sans animation, les traits restent posés.
Item {
    id: onde
    property bool active: false
    property color couleur: Theme.ambreClair
    property real elan: active ? 1 : 0
    Behavior on elan { NumberAnimation { duration: Theme.lent; easing.type: Easing.InOutSine } }
    property real temps: 0
    readonly property var hauteurs: [0.55, 0.85, 1, 0.8, 0.5]
    width: 27; height: 18
    visible: elan > 0.01

    FrameAnimation { running: onde.visible && Theme.animations; onTriggered: onde.temps += Math.min(frameTime, 0.05) }
    Repeater {
        model: 5
        Rectangle {
            required property int index
            readonly property real vif: !Theme.animations ? 0.6
                : 0.5 + 0.25 * Math.sin(onde.temps * 7.1 + index * 1.3) + 0.15 * Math.sin(onde.temps * 4.3 - index * 2.1) + 0.1 * Math.sin(onde.temps * 11.7 + index * 0.7)
            x: index * 6; width: 3; radius: 1.5
            height: 3 + (onde.height - 3) * onde.hauteurs[index] * vif * onde.elan
            y: (onde.height - height) / 2
            color: onde.couleur
            opacity: 0.35 + 0.65 * onde.elan
            antialiasing: true
        }
    }
}

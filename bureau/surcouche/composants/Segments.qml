import QtQuick
import qs

// Un choix entre quelques mots, dans une gorge ; le choisi est en relief et glisse d'une place à l'autre.
Item {
    id: segments
    property var choix: []
    property int courant: 0
    signal choisi(int rang)
    height: 38

    Matiere { anchors.fill: parent; genre: "creux"; rayon: 18 }
    Item {
        id: fond
        anchors.fill: parent
        anchors.margins: 4
        readonly property real pas: (width - 6 * (segments.choix.length - 1)) / Math.max(1, segments.choix.length)
        Matiere {
            visible: segments.courant >= 0 && segments.courant < segments.choix.length
            genre: "bosse"; rayon: 14
            width: fond.pas; height: fond.height
            x: Math.max(0, segments.courant) * (fond.pas + 6)
            Behavior on x { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        }
        Repeater {
            model: segments.choix
            Item {
                required property int index
                required property string modelData
                x: index * (fond.pas + 6); width: fond.pas; height: fond.height
                Texte {
                    anchors.centerIn: parent
                    text: parent.modelData
                    font.pixelSize: 13; font.weight: Font.Medium
                    color: parent.index === segments.courant ? Theme.texte : zone.containsMouse ? Theme.texte : Theme.doux
                    Behavior on color { ColorAnimation { duration: Theme.court } }
                }
                MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: segments.choisi(parent.index) }
            }
        }
    }
}

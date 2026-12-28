import QtQuick
import qs

// Un choix entre quelques mots, dans une pilule ; le choisi est clair, en relief, et glisse d'une place à l'autre.
Item {
    id: segments
    property var choix: []
    property int courant: 0
    signal choisi(int rang)
    height: 44

    Matiere { anchors.fill: parent; genre: "creux"; rayon: 22 }
    Item {
        id: fond
        anchors.fill: parent
        anchors.margins: 4
        readonly property real pas: width / Math.max(1, segments.choix.length)
        Matiere {
            visible: segments.courant >= 0 && segments.courant < segments.choix.length
            genre: "plein"; rayon: 18; petit: true
            width: fond.pas; height: fond.height
            x: Math.max(0, segments.courant) * fond.pas
            Behavior on x { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        }
        Repeater {
            model: segments.choix
            Item {
                required property int index
                required property string modelData
                x: index * fond.pas; width: fond.pas; height: fond.height
                Texte {
                    anchors.centerIn: parent
                    text: parent.modelData
                    font.pixelSize: 14; font.weight: Font.Medium
                    color: parent.index === segments.courant ? Theme.surPlein : zone.containsMouse ? Theme.texte : Theme.doux
                    Behavior on color { ColorAnimation { duration: Theme.moyen } }
                }
                MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: segments.choisi(parent.index) }
            }
        }
    }
}

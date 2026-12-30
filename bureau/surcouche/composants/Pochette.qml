import QtQuick
import QtQuick.Effects
import qs

// Une pochette aux coins arrondis, avec son ombre ; sans image, une note de musique en creux.
Item {
    id: pochette
    property string source: ""
    property real rayon: 10
    property bool ombre: false
    readonly property bool sansCarte: GraphicsInfo.api === GraphicsInfo.Software
    Matiere { anchors.fill: parent; genre: ""; rayon: pochette.rayon; petit: !pochette.ombre; visible: pochette.ombre || image.status !== Image.Ready }
    Icone { anchors.centerIn: parent; visible: image.status !== Image.Ready; nom: "musique"; taille: parent.width * 0.42; couleur: Theme.doux }
    Image { id: image; anchors.fill: parent; source: pochette.source; sourceSize: Qt.size(pochette.width * 2, pochette.height * 2); fillMode: Image.PreserveAspectCrop; asynchronous: true; smooth: true; mipmap: true; visible: pochette.sansCarte }
    Rectangle { id: forme; anchors.fill: parent; radius: pochette.rayon; layer.enabled: true; visible: false; antialiasing: true }
    MultiEffect {
        anchors.fill: parent
        visible: !pochette.sansCarte && image.status === Image.Ready
        source: image
        maskEnabled: true; maskSource: forme; maskThresholdMin: 0.5; maskSpreadAtMin: 1
    }
}

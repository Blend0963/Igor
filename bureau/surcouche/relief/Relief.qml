import QtQuick

// Une forme en relief : une bosse, une gorge, ou rien des deux. Sans carte graphique, un simple dégradé.
Item {
    id: relief
    property real rayon: 18
    property color haute: "transparent"
    property color basse: haute
    property real bosse: 0
    property real gorge: 0
    property real grain: 1
    readonly property bool sansCarte: GraphicsInfo.api === GraphicsInfo.Software

    Rectangle {
        anchors.fill: parent
        visible: relief.sansCarte
        radius: relief.rayon
        antialiasing: true
        gradient: Gradient { GradientStop { position: 0; color: relief.haute } GradientStop { position: 1; color: relief.basse } }
    }
    ShaderEffect {
        readonly property real marge: 20
        x: -marge; y: -marge
        width: relief.width + 2 * marge; height: relief.height + 2 * marge
        visible: !relief.sansCarte && relief.width > 0 && relief.height > 0
        blending: true
        fragmentShader: "relief.frag.qsb"
        property real rayon: relief.rayon
        property size taille: Qt.size(relief.width, relief.height)
        property color haute: relief.haute
        property color basse: relief.basse
        property real bosse: relief.bosse
        property real gorge: relief.gorge
        property real grain: relief.grain
    }
}

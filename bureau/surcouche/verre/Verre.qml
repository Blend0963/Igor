import QtQuick
import qs

// Une feuille de verre liquide (croquis 223). `copie` : l'image de l'écran à dévier (CopieEcran) ; sans elle, une simple
// teinte translucide, que Hyprland floute derrière. Sans carte graphique, un aplat sombre.
Item {
    id: verre
    property Item copie: null
    property real rayon: 34
    property real tranche: 26
    property real force: 53
    property point origine: Qt.point(0, 0)      // le coin de la feuille dans l'écran
    readonly property bool sansCarte: GraphicsInfo.api === GraphicsInfo.Software
    readonly property bool liquide: copie !== null && copie.prete && !sansCarte

    Rectangle { anchors.fill: parent; visible: verre.sansCarte; radius: verre.rayon; color: Theme.verreSombre }
    ShaderEffect {
        readonly property real marge: 60
        x: -marge; y: -marge
        width: verre.width + 2 * marge; height: verre.height + 2 * marge
        visible: !verre.sansCarte
        blending: true
        fragmentShader: "verre.frag.qsb"
        property var source: verre.liquide ? verre.copie.image : null
        property size taille: Qt.size(verre.width, verre.height)
        property point origine: verre.origine
        property size ecran: verre.copie ? Qt.size(verre.copie.width, verre.copie.height) : Qt.size(1, 1)
        property real rayon: verre.rayon
        property real tranche: verre.tranche
        property real force: verre.force
        property real teinte: 0.44
        property real image: verre.liquide ? 1 : 0
        property real seul: verre.copie ? 0.80 : 0.68
    }
}

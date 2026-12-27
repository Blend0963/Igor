import QtQuick
import QtQuick.Effects
import Quickshell.Wayland
import qs

// L'image de l'écran que le verre dévie. Elle est prise UNE fois, juste avant qu'un panneau s'ouvre, floutée, gardée dans la
// mémoire de la carte graphique. À la fermeture, la capture est coupée (plus aucune image prise) ; la dernière image floutée
// reste dans les textures de la carte graphique jusqu'à être réécrite à la prochaine ouverture ou détruite avec le calque —
// jamais affichée ni écrite sur disque ni envoyée. Rien ne tourne en continu. Ce qui bouge sous un panneau ouvert reste donc
// figé dans le verre, le temps de ce panneau.
Item {
    id: copie
    property var ecran: null           // l'écran à copier (ShellScreen)
    property bool voulue: false
    readonly property bool possible: Theme.verreLiquide && GraphicsInfo.api !== GraphicsInfo.Software
    readonly property bool prete: voulue && vue.hasContent
    readonly property alias image: flou
    // Le contenu n'est jamais montré tel quel : seul le verre s'en sert.
    ScreencopyView {
        id: vue
        anchors.fill: parent
        captureSource: copie.voulue && copie.possible ? copie.ecran : null
        live: false
        paintCursor: false
        visible: false
    }
    ShaderEffectSource {
        id: petite                     // au quart : le flou coûte seize fois moins, et cela ne se voit pas
        anchors.fill: parent
        visible: false
        sourceItem: vue
        textureSize: Qt.size(Math.max(1, copie.width / 2), Math.max(1, copie.height / 2))
    }
    MultiEffect {
        id: adouci
        anchors.fill: parent
        visible: false
        source: petite
        autoPaddingEnabled: false
        blurEnabled: true
        blurMax: 48
        blur: 0.9
    }
    ShaderEffectSource {
        id: flou
        anchors.fill: parent
        visible: false
        sourceItem: adouci
        textureSize: petite.textureSize
    }
}

import QtQuick
import qs

// Un signe de la barre : un pictogramme. Quand il a quelque chose de nouveau à dire, quelques mots en sortent à sa droite,
// le temps de les lire, puis l'icône les ravale ; il ne reste que sa couleur. Le pointeur dessus les fait ressortir.
// ton : "" (clair), "ambre", "vert", "rouge".
Item {
    id: pastille
    property string icone: ""
    property string fond: ""          // un second pictogramme, pâle, dessous (les arcs éteints du signal)
    property string texte: ""
    property string ton: ""
    property bool eteint: false
    property bool souffle: false      // son signe respire tant que quelque chose est en cours (jamais sans fin)
    property bool presente: true      // elle s'ouvre et se referme dans la barre au lieu de surgir
    property bool tenu: false         // les mots restent (une question posée, le micro ouvert)
    property int lecture: 4500        // combien de temps ils restent dehors
    property bool _parle: false
    property string _mots: ""         // les derniers mots, gardés le temps de rentrer
    readonly property bool _dehors: texte !== "" && (_parle || tenu || zone.containsMouse)
    function _dire() { if (texte === "" || !presente) { _parle = false; return; } _mots = texte; _parle = true; silence.restart(); }
    onTexteChanged: _dire()
    onPresenteChanged: _dire()
    Component.onCompleted: _dire()
    Timer { id: silence; interval: pastille.lecture; onTriggered: pastille._parle = false }
    signal active()
    signal autre()      // clic du milieu ou clic droit
    signal molette(real sens)

    readonly property color _couleur: ton === "rouge" ? Theme.rougeClair : ton === "ambre" ? Theme.ambreClair : ton === "vert" ? Theme.vert : Theme.texte
    height: 30
    property real _ouverte: presente ? 1 : 0
    width: _ouverte * (rang.width + 14)
    visible: presente || opacity > 0.001
    clip: _ouverte < 1        // seulement le temps de s'ouvrir
    opacity: !presente ? 0 : zone.pressed ? 0.6 : eteint ? 0.45 : 1
    Behavior on _ouverte { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
    Behavior on opacity { NumberAnimation { duration: Theme.court } }

    Matiere { anchors.fill: parent; genre: "rien"; rayon: 15; survol: zone.containsMouse }
    Row {
        id: rang
        x: 7
        anchors.verticalCenter: parent.verticalCenter
        Item {
            id: signe
            width: 19; height: 19
            anchors.verticalCenter: parent.verticalCenter
            SequentialAnimation on opacity {
                running: pastille.souffle && pastille.visible && Theme.animations; loops: Animation.Infinite
                onRunningChanged: if (!running) signe.opacity = 1
                NumberAnimation { to: 0.35; duration: 800; easing.type: Easing.InOutSine }
                NumberAnimation { to: 1; duration: 800; easing.type: Easing.InOutSine }
            }
            Icone { taille: 19; nom: pastille.fond; couleur: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.3) }
            Icone { taille: 19; nom: pastille.icone; couleur: pastille._couleur }
        }
        // Les mots, collés au bord droit d'une fenêtre qui s'ouvre et se referme : ils sortent de l'icône, puis y rentrent.
        Item {
            id: bulle
            property real sortie: pastille._dehors ? 1 : 0
            Behavior on sortie { NumberAnimation { duration: Theme.long_ * 1.6; easing.type: pastille._dehors ? Easing.OutCubic : Easing.InCubic } }
            width: sortie * (mots.implicitWidth + 7); height: 30
            visible: width > 0.5
            clip: sortie < 1
            anchors.verticalCenter: parent.verticalCenter
            Texte {
                id: mots
                anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                width: implicitWidth
                text: pastille._mots; color: pastille._couleur; font.pixelSize: 14; font.weight: Font.Medium
                opacity: Math.min(1, bulle.sortie * 1.4)
                scale: 0.6 + 0.4 * bulle.sortie; transformOrigin: Item.Left
            }
        }
    }
    MouseArea {
        id: zone; anchors.fill: parent; hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        onClicked: mouse => { if (mouse.button === Qt.LeftButton) pastille.active(); else pastille.autre(); }
        onWheel: wheel => { if (wheel.angleDelta.y !== 0) pastille.molette(wheel.angleDelta.y > 0 ? 1 : -1); }
    }
}

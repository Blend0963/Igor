import QtQuick
import QtQuick.Shapes
import qs

// Une tuile : un pictogramme, un nom, un état. Allumée, elle prend l'ambre.
//   enLigne : pictogramme à gauche du texte (réglages rapides) ; sinon au-dessus (volet).
Item {
    id: tuile
    property string icone: ""
    property string nom: ""
    property string detail: ""
    property bool allumee: false
    property bool enLigne: false
    property bool inerte: false       // montre un état, ne se presse pas
    property bool attend: false       // une action est en cours : la tuile pâlit
    property bool choisie: false      // sa glissière est montrée sous la rangée
    property bool fleche: false       // une flèche à droite, qui ouvre une liste (Wi-Fi, Bluetooth)
    signal ouvre()
    signal active()
    signal appuiLong()                // appui maintenu ou clic droit

    property bool grande: false       // un nom long : il tient sur deux lignes, la tuile est plus haute
    height: enLigne ? 64 : grande ? 96 : 78
    opacity: attend ? 0.6 : 1
    Behavior on opacity { NumberAnimation { duration: Theme.court } }
    scale: zone.pressed && !inerte ? 0.975 : 1
    Behavior on scale { NumberAnimation { duration: Theme.moyen; easing.type: Easing.OutBack; easing.overshoot: 2.2 } }
    // l'arrivée en cascade : chaque tuile monte à sa place un peu après la précédente
    property int rang: 0
    property bool montre: true
    property real descente: montre ? 0 : 12
    Behavior on descente {
        enabled: tuile.montre && Theme.animations
        SequentialAnimation {
            PauseAnimation { duration: tuile.rang * 20 }
            NumberAnimation { duration: Theme.long_; easing.type: Easing.OutBack; easing.overshoot: 1.2 }
        }
    }
    transform: Translate { y: tuile.descente }

    Matiere {
        anchors.fill: parent
        genre: tuile.allumee ? "ambre" : "bosse"
        rayon: Theme.rayonTuile
        enfonce: zone.pressed && !tuile.inerte ? 1 : 0
    }
    Rectangle {
        anchors.fill: parent
        radius: Theme.rayonTuile
        color: "white"
        opacity: (zone.containsMouse || zoneFleche.containsMouse) && !tuile.inerte ? 0.035 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.court } }
    }
    // le reflet qui suit le pointeur, coupé net aux bords arrondis de la tuile
    Shape {
        id: reflet
        readonly property bool vu: (zone.containsMouse || zoneFleche.containsMouse) && !tuile.inerte
        readonly property real px: zoneFleche.containsMouse ? zoneFleche.x + zoneFleche.mouseX : zone.mouseX
        readonly property real py: zoneFleche.containsMouse ? zoneFleche.mouseY : zone.mouseY
        anchors.fill: parent
        opacity: vu ? 1 : 0
        visible: opacity > 0.001
        Behavior on opacity { NumberAnimation { duration: Theme.moyen } }
        ShapePath {
            strokeWidth: -1
            fillGradient: RadialGradient {
                centerX: reflet.px; centerY: reflet.py; focalX: reflet.px; focalY: reflet.py; centerRadius: 90
                GradientStop { position: 0; color: tuile.allumee ? "#33f0bd62" : "#1effffff" }
                GradientStop { position: 1; color: tuile.allumee ? "#00f0bd62" : "#00ffffff" }
            }
            PathRectangle { width: tuile.width; height: tuile.height; radius: Theme.rayonTuile }
        }
    }
    Icone {
        id: picto
        nom: tuile.icone
        taille: 20
        couleur: tuile.allumee ? Theme.ambreClair : Theme.doux
        x: 14
        y: tuile.enLigne ? (tuile.height - height) / 2 : 12
    }
    Column {
        x: tuile.enLigne ? 46 : 14
        width: tuile.width - x - (tuile.fleche ? 44 : 10)
        y: tuile.enLigne ? (tuile.height - height) / 2 : tuile.height - height - 9
        spacing: tuile.enLigne ? 1 : 0
        Texte {
            width: parent.width; text: tuile.nom; font.pixelSize: 14; font.weight: Font.Medium; color: tuile.allumee ? Theme.ambreClair : Theme.texte
            wrapMode: tuile.grande ? Text.WordWrap : Text.NoWrap; maximumLineCount: tuile.grande ? 2 : 1; lineHeight: tuile.grande ? 0.95 : 1
        }
        Texte { width: parent.width; text: tuile.detail; font.pixelSize: tuile.enLigne ? 12 : 13; color: tuile.allumee && !tuile.enLigne ? Theme.ambreClair : Theme.doux; visible: text !== "" }
    }
    Rectangle {
        visible: tuile.choisie
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom; anchors.bottomMargin: -7
        width: 18; height: 3; radius: 1.5
        color: tuile.allumee ? Theme.ambreClair : Theme.doux
    }
    MouseArea {
        id: zone
        property bool long_: false
        anchors.fill: parent; hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onPressed: long_ = false
        onPressAndHold: if (!tuile.inerte) { long_ = true; tuile.appuiLong(); }
        onClicked: mouse => {
            if (tuile.inerte || long_) return;
            if (mouse.button === Qt.RightButton) tuile.appuiLong(); else tuile.active();
        }
    }
    // la flèche : un filet, un chevron, et sa propre zone (le corps de la tuile garde son geste)
    Rectangle {
        visible: tuile.fleche
        x: tuile.width - 40; y: 12
        width: 1; height: tuile.height - 24
        color: tuile.allumee ? Qt.rgba(226 / 255, 169 / 255, 74 / 255, 0.32) : Theme.ligne
    }
    Icone {
        visible: tuile.fleche
        nom: "chevron"; taille: 16
        couleur: tuile.allumee ? Theme.ambreClair : Theme.doux
        x: tuile.width - 28 + (zoneFleche.containsMouse ? 2 : 0)
        y: (tuile.height - height) / 2
        Behavior on x { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
    }
    MouseArea {
        id: zoneFleche
        visible: tuile.fleche
        x: tuile.width - 40; width: 40; height: tuile.height
        hoverEnabled: true
        onClicked: tuile.ouvre()
    }
}

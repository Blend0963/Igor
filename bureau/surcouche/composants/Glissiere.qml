import QtQuick
import qs

// Une glissière : pictogramme, piste, valeur en pour cent. Elle suit le doigt sans à-coup et ne dit `regle`
// qu'à l'utilisateur (jamais quand la valeur change d'ailleurs).
Item {
    id: glissiere
    property string icone: ""
    property real valeur: 0            // 0 à 1, donnée par le service
    property bool active: true
    signal regle(real valeur)

    readonly property real _montree: zone.pressed ? zone.visee : valeur
    height: 34
    opacity: active ? 1 : 0.4

    Icone { id: picto; nom: glissiere.icone; taille: 18; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
    Item {
        id: piste
        anchors.left: picto.right; anchors.leftMargin: 12
        anchors.right: chiffre.left; anchors.rightMargin: 12
        anchors.verticalCenter: parent.verticalCenter
        height: 8
        Rectangle { anchors.fill: parent; radius: 4; color: Theme.creux; border.width: 1; border.color: Qt.rgba(0, 0, 0, 0.35) }
        Rectangle {
            height: parent.height
            radius: 4
            color: Theme.jauge
            width: Math.max(8, parent.width * Math.max(0, Math.min(1, glissiere._montree)))
            visible: glissiere._montree > 0.001
            Behavior on width { enabled: !zone.pressed; NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
        }
    }
    Texte {
        id: chiffre
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        width: 42
        horizontalAlignment: Text.AlignRight
        text: Math.round(glissiere._montree * 100) + " %"
        color: Theme.doux
        font.family: Theme.chiffres
        font.pixelSize: 12.5
        font.weight: Font.Medium
    }
    MouseArea {
        id: zone
        property real visee: 0
        anchors.fill: piste
        anchors.margins: -12
        enabled: glissiere.active
        preventStealing: true
        function viser(x) { visee = Math.max(0, Math.min(1, (x - 12) / piste.width)); glissiere.regle(visee); }
        onPressed: mouse => viser(mouse.x)
        onPositionChanged: mouse => { if (pressed) viser(mouse.x); }
        onWheel: wheel => glissiere.regle(Math.max(0, Math.min(1, glissiere.valeur + (wheel.angleDelta.y > 0 ? 0.05 : -0.05))))
    }
}

import QtQuick
import qs

// Une glissière : une pilule épaisse que l'on remplit, le pictogramme dedans, la valeur à droite. Elle suit le doigt sans
// à-coup et ne dit `regle` qu'à l'utilisateur (jamais quand la valeur change d'ailleurs).
Item {
    id: glissiere
    property string icone: ""
    property real valeur: 0            // 0 à 1, donnée par le service
    property bool active: true
    property color couleur: Theme.plein
    signal regle(real valeur)

    readonly property real _montree: Math.max(0, Math.min(1, zone.pressed ? zone.visee : valeur))
    property real _pleine: _montree * width
    Behavior on _pleine { enabled: !zone.pressed; NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
    height: 46
    opacity: active ? 1 : 0.4

    Matiere { anchors.fill: parent; rayon: height / 2; survol: zone.containsMouse }
    // Le remplissage a la rondeur de la pilule à gauche et un bord droit net : une pilule entière, vue par une fenêtre.
    Item {
        width: Math.round(glissiere._pleine); height: parent.height
        clip: true
        Rectangle { width: glissiere.width; height: glissiere.height; radius: height / 2; color: glissiere.couleur; antialiasing: true }
    }
    component Dessus: Item {
        id: dessus
        property color encre: Theme.texte
        property color encreDouce: Theme.doux
        width: glissiere.width; height: glissiere.height
        Icone { x: 16; anchors.verticalCenter: parent.verticalCenter; nom: glissiere.icone; taille: 21; couleur: dessus.encre }
        Texte { anchors.right: parent.right; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter; text: Math.round(glissiere._montree * 100); color: dessus.encreDouce; font.family: Theme.chiffres; font.pixelSize: 14; font.weight: Font.Medium }
    }
    // Clair sur sombre, sombre sur clair : l'encre change exactement là où passe le bord du remplissage.
    Item { x: Math.round(glissiere._pleine); width: glissiere.width - x; height: parent.height; clip: true; Dessus { x: -parent.x } }
    Item { width: Math.round(glissiere._pleine); height: parent.height; clip: true; Dessus { encre: Theme.surPlein; encreDouce: Theme.surPlein } }
    MouseArea {
        id: zone
        property real visee: 0
        anchors.fill: parent
        hoverEnabled: true
        enabled: glissiere.active
        preventStealing: true
        function viser(x) { visee = Math.max(0, Math.min(1, x / width)); glissiere.regle(visee); }
        onPressed: mouse => viser(mouse.x)
        onPositionChanged: mouse => { if (pressed) viser(mouse.x); }
        onWheel: wheel => glissiere.regle(Math.max(0, Math.min(1, glissiere.valeur + (wheel.angleDelta.y > 0 ? 0.05 : -0.05))))
    }
}

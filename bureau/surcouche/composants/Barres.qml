import QtQuick
import qs
import qs.services

// Un spectre : des barres arrondies posées sur une ligne. Les hauteurs viennent d'un seul endroit (Spectre), qui se repose quand
// aucune n'est à l'écran.
Item {
    id: barres
    property int nombre: 4
    property bool large: false
    property color bas: Theme.violetSombre
    property color haut: "#d9c6f8"
    property real pleine: 0.6             // la part de la barre dans sa place
    readonly property bool _vue: visible && opacity > 0
    property bool _compte: false
    function _compter(vue) { if (vue === _compte) return; _compte = vue; Spectre.regards += vue ? 1 : -1; }
    on_VueChanged: _compter(_vue)
    Component.onCompleted: _compter(_vue)
    Component.onDestruction: _compter(false)
    Repeater {
        model: barres.nombre
        Rectangle {
            required property int index
            readonly property real place: barres.width / barres.nombre
            x: index * place + (place - width) / 2
            width: Math.max(1.5, place * barres.pleine)
            height: Math.max(width, barres.height * Spectre.hauteur(index, barres.nombre, barres.large))
            y: barres.height - height
            radius: Math.min(width / 2, 4)
            antialiasing: true
            gradient: Gradient { GradientStop { position: 0; color: barres.haut } GradientStop { position: 1; color: barres.bas } }
        }
    }
}

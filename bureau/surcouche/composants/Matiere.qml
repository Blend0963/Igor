import QtQuick
import qs

// Un aplat arrondi, rien d'autre : ni bosse, ni creux, ni dégradé, ni contour (croquis 223).
//   genre : "" (bouton, tuile), "doux" (bloc, champ), "fort" (le choisi), "plein" (allumé), "ambre" (la maison, l'action
//   proposée), "rouge" (confirmer), "rien"
Rectangle {
    id: matiere
    property string genre: ""
    property alias rayon: matiere.radius
    property bool survol: false
    property bool presse: false
    radius: 18
    antialiasing: true
    color: genre === "plein" ? Theme.plein : genre === "ambre" ? Theme.ambre : genre === "rouge" ? Theme.rouge
        : genre === "doux" ? Theme.aplatDoux : genre === "fort" ? Theme.aplatFort : genre === "rien" ? Qt.rgba(1, 1, 1, 0) : Theme.aplat
    Behavior on color { ColorAnimation { duration: Theme.moyen } }
    Rectangle {
        anchors.fill: parent
        radius: parent.radius
        antialiasing: true
        color: "white"
        opacity: matiere.presse ? 0.12 : matiere.survol ? 0.06 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.court } }
    }
}
